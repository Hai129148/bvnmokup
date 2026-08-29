# Data Model

The persistence layer (`src/dataverse.ts`) is written against the target Dataverse schema, not against the mockup's convenience. Everything below is the schema the Power Platform implementation should create; the mockup stores exactly these rows in `localStorage` under `schemaVersion: 2`.

Publisher prefix: `bvnv2_`. Evidence files live in a SharePoint document library named `lib_Evidence`, with one metadata row per file in `bvnv2_evidence`.

## 1. Entity relationship diagrams

The inspection records and everything attached to them. `bvnv2_inspection` also self-references twice: once for the counterpart record of the same unit and round, and once for the record of the previous round.

```mermaid
erDiagram
  bvnv2_orderworksession ||--o{ bvnv2_inspection : "R1 records"
  bvnv2_inspection ||--o| bvnv2_inspection : "pair, round"
  bvnv2_inspection ||--o{ bvnv2_inspectionresult : "results"
  bvnv2_inspection ||--o{ bvnv2_evidence : "evidence"
  bvnv2_inspectionresult ||--o{ bvnv2_evidence : "point photos"
  bvnv2_evidence ||--|| lib_Evidence : "file"
```

The workflow records that reference them:

```mermaid
erDiagram
  bvnv2_inspection ||--o{ bvnv2_ngcase : "NG pair"
  bvnv2_inspection ||--o{ bvnv2_notification : "about"
  bvnv2_ngcase ||--o{ bvnv2_notification : "about"
  bvnv2_inspection ||--o{ bvnv2_approvalassignmentaudit : "transfers"
```

Master data and configuration around them:

```mermaid
erDiagram
  bvnv2_checklisttemplate ||--o{ bvnv2_checklistitem : "points"
  bvnv2_checklisttemplate ||--o{ bvnv2_inspection : "snapshot"
  bvnv2_checklisttemplate ||--o{ bvnv2_orderworksession : "snapshot"
  bvnv2_userprofile ||--o{ bvnv2_inspection : "inspector"
  bvnv2_userprofile ||--o{ bvnv2_inspection : "approver"
  bvnv2_userprofile ||--o{ bvnv2_userprofile : "supervises"
  bvnv2_userprofile ||--o{ bvnv2_orderworksession : "owns"
  bvnv2_line ||--o{ bvnv2_userprofile : "line"
  bvnv2_shift ||--o{ bvnv2_userprofile : "shift"
  bvnv2_appconfig ||--o{ bvnv2_samplingrule : "per type"
```

## 2. Table catalogue

| Table | Purpose | Row volume driver |
| --- | --- | --- |
| `bvnv2_inspection` | One inspection record: one unit, one kind (Operator or QA), one round | 2 rows per unit per round |
| `bvnv2_inspectionresult` | One result per checklist point of a record | points x inspection rows |
| `bvnv2_evidence` | Metadata for each evidence file | photos per record |
| `lib_Evidence` | The photo and signature files themselves (SharePoint) | photos per record |
| `bvnv2_checklisttemplate` | Versioned checklist per product type | small |
| `bvnv2_checklistitem` | Points of a template version | template x points |
| `bvnv2_orderworksession` | A user's working session over one Production Order | orders x roles |
| `bvnv2_ngcase` | A quality case for one unit and round | non-conforming units |
| `bvnv2_notification` | Per-recipient workflow notifications | events x recipients |
| `bvnv2_approvalassignmentaudit` | Append-only log of approver reassignment | rare |
| `bvnv2_userprofile` | Application users, role, supervisor, line, shift | staff count |
| `bvnv2_line`, `bvnv2_shift` | Assignment catalogues | small |
| `bvnv2_appconfig` | Singleton configuration row | exactly 1 |
| `bvnv2_samplingrule` | QA sampling rule per product type | exactly 3 |

## 3. bvnv2_inspection

The central table. Source: `BvnInspectionRecord`, `src/dataverse.ts:206`.

| Column | Type | Notes |
| --- | --- | --- |
| `bvnv2_inspectionid` | Unique identifier | Primary key |
| `bvnv2_inspectionno` | Text | Human-readable code, e.g. `OP-2026-0101`. Primary name column |
| `bvnv2_inspectiontype` | Choice | `Operator` or `QA` — the **kind** of record, not the user's role |
| `bvnv2_unitserial` | Text | Serial of the physical unit |
| `bvnv2_unitserialnorm` | Text | Upper-cased, trimmed; used for delegable equality and `StartsWith` |
| `bvnv2_stage` | Choice | `Production` or `Warehouse` |
| `bvnv2_templateid` | Lookup | Template version this record was created from — frozen at creation |
| `bvnv2_orderworksessionid` | Lookup | The R1 order session. Empty for re-inspection rounds and legacy rows |
| `bvnv2_partid` / `bvnv2_partidnorm` | Text | Part No. and its normalised form |
| `bvnv2_partdescription` / `bvnv2_partdescriptionnorm` | Text | Kept as **own columns**, not only inside the snapshot, because Reports searches by description and `StartsWith` on a concatenated snapshot would silently match nothing |
| `bvnv2_partsnapshot` | Text | Verbatim header snapshot for audit only; never used for filtering |
| `bvnv2_ponumber` / `bvnv2_ponumbernorm` | Text | Production Order |
| `bvnv2_poquantity` | Whole number | Quantity of the whole PO |
| `bvnv2_producttype` | Choice | `GearBox` / `Motor` / `GearMotor` |
| `bvnv2_line`, `bvnv2_shift` | Text | Codes captured from the inspector at creation |
| `bvnv2_inspectorid` | Lookup | The Operator or QA who owns the record |
| `bvnv2_operatorsignedat`, `bvnv2_submittedat` | Date and time | Inspector signature and submission |
| `bvnv2_islocked` | Yes/No | True once submitted; the record is read-only for the inspector |
| `bvnv2_cancelledby/at/reason` | Lookup, Date, Text | Draft cancellation by the owner |
| `bvnv2_voidedby/at/reason` | Lookup, Date, Text | Voiding of a submitted record |
| `bvnv2_inspectionuniquekey` | Text | **Alternate key.** `PO\|SERIAL\|KIND\|Rn`. See section 8 |
| `bvnv2_issampled`, `bvnv2_samplingseed` | Yes/No, Text | QA sampling marker and provenance of the selection |
| `bvnv2_linkedinspectionid` | Lookup | The counterpart record of the same unit and round |
| `bvnv2_crosscheckoutcome` | Choice | `Pending`, `Matched`, `MatchedFail`, `Mismatched` |
| `bvnv2_crosscheckat` | Date and time | When the pair was first compared. Immutable afterwards |
| `bvnv2_approverid` | Lookup | Supervisor who must countersign this record |
| `bvnv2_supervisorsignedat` | Date and time | Supervisor confirmation |
| `bvnv2_mismatchpoints` | Text | Comma-separated point numbers that differ |
| `bvnv2_ngstatus` | Choice | `None`, `PendingSignatures`, `Open`, `Closed` |
| `bvnv2_ngnote`, `bvnv2_ngclosedat` | Text, Date | Generated NG explanation and closure time |
| `bvnv2_reinspectionof` | Lookup | Previous round record |
| `bvnv2_reinspectionround` | Whole number | 1 for the first pass |
| `bvnv2_islatestround` | Yes/No | Latest round for this unit and kind |
| `bvnv2_islatestoperationalround` | Yes/No | Drives operational lists |
| `bvnv2_islatestcompletedqualityround` | Yes/No | Drives KPI reporting: latest round where both records are signed **and** both Supervisors confirmed |
| `statuscode` | Choice | `Draft`, `Cancelled`, `Voided`, `Submitted`, `CrossCheckFailed`, `PendingSupervisorConfirmation`, `ShipmentOK` |
| `createdon`, `modifiedon` | Date and time | Standard |

The three `islatest*` flags exist because Power Fx cannot delegate a per-group maximum. They are computed on write in the mockup (`toDataverseSnapshot`) and should be maintained by a plug-in in Dataverse.

## 4. bvnv2_inspectionresult

| Column | Type | Notes |
| --- | --- | --- |
| `bvnv2_inspectionresultid` | Unique identifier | Primary key |
| `bvnv2_inspectionid` | Lookup | Parent record |
| `bvnv2_pointno` | Whole number | Position in the template |
| `bvnv2_pointcode` | Text | Stable point code, e.g. `GB-11`. **The cross-check matches on this**, not on the number |
| `bvnv2_result` | Choice | `Pass`, `Fail`, or empty when not yet answered |
| `bvnv2_note` | Text | Mandatory when the result is `Fail` |
| `bvnv2_checkedat` | Date and time | When the point was answered |
| `bvnv2_photocount` | Whole number | Denormalised count for list screens |

## 5. Evidence: lib_Evidence and bvnv2_evidence

Files live in SharePoint; Dataverse holds the metadata so that queries, permissions and audit stay inside the platform.

`bvnv2_evidence` columns: `bvnv2_evidenceid`, `bvnv2_evidencecode`, `bvnv2_fileid`, `bvnv2_filepath`, `bvnv2_filename`, `bvnv2_contenthash`, `bvnv2_evidencetype`, `bvnv2_syncstatus`, `bvnv2_isactive`, `bvnv2_uploadedat`, `bvnv2_mimetype`, `bvnv2_sizebytes`, `bvnv2_evidencekey`, `bvnv2_inspectionid`, `bvnv2_inspectionresultid`, `bvnv2_pointcode`, `bvnv2_inspectionno`, `bvnv2_capturedby`.

`lib_Evidence` columns: `InspectionId`, `InspectionNo`, `PointNo`, `PointCode`, `Round`, `CapturedBy`, `CapturedAt`, `IsActive`, `FileName`, `EvidenceType`.

| `EvidenceType` | Meaning |
| --- | --- |
| `ChecklistPhoto` | Photo on a point whose result is `Pass` but which requires a photo |
| `FailPhoto` | Photo on a failed point — mandatory, at least one |
| `ProductOverview` | Overall photo of the finished product — at least one per submission |
| `TemplateIllustration` | Reference image attached to a checklist point definition |
| *(no signature types)* | Confirmation is a button press, not an image (FR-08). Who confirmed and when live on `bvnv2_inspection` — `bvnv2_inspectorid`/`bvnv2_submittedat` and `bvnv2_approverid`/`bvnv2_supervisorsignedat` — so no evidence row is created |

`bvnv2_syncstatus` (`Pending`, `Uploading`, `Synced`, `Error`) exists because a shop-floor device uploads over an unreliable network. `evidenceQueueBlockReason()` (`src/domain.ts:13`) blocks submission while anything is `Pending`, `Uploading` or in `Error`.

Deleted evidence is **never removed**: `bvnv2_isactive` is set to false. Inactive evidence is not rehydrated into the UI but stays queryable for audit (`archiveRemovedEvidence`, `src/storeLogic.ts:65`).

## 6. bvnv2_orderworksession

Snapshot of one PO as a user works through it. Prevents header drift between consecutive units of the same order.

| Column | Notes |
| --- | --- |
| `bvnv2_orderworksessionid`, `bvnv2_sessioncode` | Key and name |
| `bvnv2_userprofileid`, `bvnv2_role` | Owner and whether it is the Operator or the QA session |
| `bvnv2_producttype`, `bvnv2_ponumber`, `bvnv2_ponumbernorm`, `bvnv2_poquantity` | Order identity |
| `bvnv2_partid`, `bvnv2_partidnorm`, `bvnv2_partdescription`, `bvnv2_customer` | Locked product header |
| `bvnv2_checklisttemplateid`, `bvnv2_templateversion` | Template snapshot taken when the session opened |
| `bvnv2_qasamplingrate`, `bvnv2_qatarget` | QA sampling snapshot; later configuration changes do not alter a running session |
| `statuscode` | `Active` (1), `Cancelled` (2), `Paused` (3), `Completed` (4) |

A session is identified by `user + role + PO + Part No.` (`orderSessionKey`, `src/store.tsx`). A PO may carry several Part Nos., and each `PO + Part No.` line has its own Quantity and sampling target (FR-10).

The business key of an inspection is unaffected: a Serial stays unique **within the PO**, so `bvnv2_inspectionuniquekey` remains `PO | SERIAL | KIND | Rn`. Because a mistyped Part No. would create a new order line, the Part No. field offers the values already recorded on the PO rather than being typed free-hand.

## 7. bvnv2_ngcase, bvnv2_notification, bvnv2_approvalassignmentaudit

**`bvnv2_ngcase`** — `bvnv2_ngcaseno`, `bvnv2_unitserial(+norm)`, `bvnv2_ponumber(+norm)`, `bvnv2_inspectionid`, `bvnv2_operatorinspectionid`, `bvnv2_qainspectionid`, `bvnv2_round`, `bvnv2_reason`, `bvnv2_comparisonoutcome`, `bvnv2_mismatchpoints`, `bvnv2_description`, `bvnv2_ownerid`, `bvnv2_resolvedat`, `bvnv2_resolvedround`, `bvnv2_resolutionoperatorinspectionid`, `bvnv2_resolutionqainspectionid`, `statuscode`.

**`bvnv2_notification`** — `bvnv2_eventkey` (alternate key, prevents duplicates), `bvnv2_recipientid`, `bvnv2_type`, `bvnv2_severity`, `bvnv2_title`, `bvnv2_message`, `bvnv2_target`, `bvnv2_inspectionid`, `bvnv2_ngcaseid`, `bvnv2_sourceid`, `bvnv2_ponumber(+norm)`, `bvnv2_unitserial(+norm)`, `bvnv2_inspectionno`, `bvnv2_round`, `bvnv2_readat`, `bvnv2_resolvedat`.

The application object has a single polymorphic `recordId` pointing at either an inspection or an NG case. Dataverse has no such column type outside the built-in Customer and Owner relationships, so the table splits it into **two explicit lookups**; `bvnv2_target` is reduced to a navigation hint telling the Canvas App which screen to open (`src/dataverse.ts:142`).

**`bvnv2_approvalassignmentaudit`** — append-only: `bvnv2_inspectionid`, `bvnv2_fromsupervisorid`, `bvnv2_tosupervisorid`, `bvnv2_transferredbyid`, `bvnv2_reason`, `createdon`. Written whenever an Administrator moves a pending record to a different Supervisor.

## 8. Keys and uniqueness

**Business key of an inspection**: `PO | SERIAL | KIND | Rn`, upper-cased and trimmed (`inspectionUniqueKey`, `src/domain.ts:574`). Implemented as a Dataverse alternate key on `bvnv2_inspectionuniquekey`.

A Dataverse alternate key applies to every row, including cancelled ones, but the business rule only counts *active* rows: after cancelling a draft, the user must be able to create the same PO + Serial + Kind + Round again. The mapping layer resolves this by suffixing the key of a cancelled or voided row with `|VOID:<recordid>`, which releases the business key while keeping the audit row (`buildInspectionUniqueKey`, `src/dataverse.ts:294`).

Other unique constraints:

| Key | Table | Enforced by |
| --- | --- | --- |
| `bvnv2_eventkey` | `bvnv2_notification` | Alternate key; format `type:sourceId:recipientId:Rn` |
| `bvnv2_configkey` | `bvnv2_appconfig` | Alternate key with a constant value — enforces the singleton row |
| `bvnv2_producttype` | `bvnv2_samplingrule` | Alternate key — exactly one rule per product type |
| `bvnv2_checklistitemkey` | `bvnv2_checklistitem` | Point code unique inside a template version |
| `bvnv2_employeecodenorm` | `bvnv2_userprofile` | Employee code unique |
| Line code, shift code | `bvnv2_line`, `bvnv2_shift` | Unique, case-insensitive |

## 9. Choice sets

| Choice set | Values |
| --- | --- |
| Role | Operator 1, QA 2, SupervisorOperator 3, SupervisorQA 4, QualityManager 5, Admin 6 |
| Product type | GearBox 1, Motor 2, GearMotor 3 |
| Template status | Draft 1, Active 2, Archived 3, Retired 4 |
| Order session role | Operator 1, QA 2 |
| Order session status | Active 1, Cancelled 2, Paused 3, Completed 4 |
| NG status | PendingSignatures 1, Resolved 2, Open 3 |
| NG reason | Mismatch 1, Fail 2, Both 3 |
| NG comparison outcome | Mismatch 1, ProductFail 2, MismatchAndFail 3 |
| Notification type | SupervisorConfirmationRequested 1, SupervisorConfirmationOverdue 2, NgOpened 3, ReinspectionRequested 4, ShipmentOK 5 |
| Notification severity | info 1, warning 2, critical 3, success 4 |
| Notification target | approval 1, ng 2, inspection 3, qa-inspection 4, history 5 |
| Active status (catalogues) | Active 1, Inactive 2 |

> **NG status numbering is not in lifecycle order, and that is a Dataverse constraint rather than a choice.** A new table is created with `statuscode` 1 = Active (state 0) and 2 = Inactive (state 1), and value 2 is the default status of the inactive state, so it can neither be deleted nor moved to the active state. The closed status (`Resolved`) therefore has to take value 2, and `Open` takes 3 (`src/dataverse.ts:96`).

## 10. Delegation columns

Every column used for filtering or searching has a normalised twin (`*norm`) holding the upper-cased, trimmed value. Power Fx can delegate `=` and `StartsWith` against a plain column but not against `Upper(Trim(column))`, and an undelegable filter silently returns only the first page. The rule the code follows (`matchesSearchPrefix`, `src/domain.ts:498`) is: **search is `StartsWith` per column, never `Contains` over a concatenated string.**

Normalised columns present: `bvnv2_unitserialnorm`, `bvnv2_partidnorm`, `bvnv2_partdescriptionnorm`, `bvnv2_ponumbernorm` (on inspection, order session, NG case and notification as applicable), `bvnv2_employeecodenorm`.

## 11. Configuration defaults

`bvnv2_appconfig` (one row) and `bvnv2_samplingrule` (three rows) ship with:

| Setting | Default |
| --- | --- |
| QA sampling — GearBox | enabled, 100 % |
| QA sampling — Motor | enabled, 10 % |
| QA sampling — GearMotor | enabled, 100 % |
| `bvnv2_maxphotos` (per point) | 3 |
| `bvnv2_maxoverallphotos` | 6 |
| `bvnv2_templateversion` | `v1.2` |
| `bvnv2_approvalescalationhours` | 8 |

Source: `src/data.ts:77`. When the configuration row is missing entirely, the reader degrades to these defaults rather than to zero, because zero would silently mean "no photos allowed, no escalation" (`src/dataverse.ts:1078`).
