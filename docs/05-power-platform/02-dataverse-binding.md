# Dataverse Binding Sheet

A copy-paste reference for wiring the Canvas App and flows to Dataverse: logical names,
choice integers, alternate keys, and the delegation rules that decide whether a screen
returns correct results.

This is **not** a re-explanation of the data model.
[../01-technical/02-data-model.md](../01-technical/02-data-model.md) holds the ERD,
relationships and rationale. This document holds the values you paste into formulas.

Source of truth is `src/dataverse.ts`.

## 0. Prefix, and a discrepancy

The publisher prefix is **`bvnv2_`**.

The root `README.md` still refers to `bvn_inspection`, `bvn_ngcase` and so on — an older
prefix from before the schema was revised. **`bvnv2_` is correct**; the README is stale.
`docs/01-technical/02-data-model.md` and `src/dataverse.ts` both use `bvnv2_`.

Tables:

| Table | Purpose |
| --- | --- |
| `bvnv2_inspection` | One inspection record, one role, one unit, one round |
| `bvnv2_inspectionresult` | One checklist point result within an inspection |
| `bvnv2_evidence` | Metadata for a file stored in SharePoint |
| `bvnv2_checklisttemplate` | Versioned template |
| `bvnv2_checklistitem` | One point of a template |
| `bvnv2_orderworksession` | Per-user, per-role working session over one PO |
| `bvnv2_ngcase` | Non-conformity case |
| `bvnv2_notification` | Workflow notification |
| `bvnv2_approvalassignmentaudit` | Signer-transfer audit trail |
| `bvnv2_userprofile` | Application user, role, line, shift |
| `bvnv2_line` | Production line catalogue |
| `bvnv2_shift` | Work shift catalogue |
| `bvnv2_appconfig` | Singleton configuration row |
| `bvnv2_samplingrule` | Per-product-type QA sampling rule |
| `lib_Evidence` | SharePoint document library holding the actual files |

## 1. Choices — integer values are a contract

> `src/dataverse.ts:29-33`: *"Giá trị số là hợp đồng với Dataverse — KHÔNG đổi số sau khi
> đã tạo bảng thật, chỉ được thêm giá trị mới."*
> (The integers are a contract with Dataverse — do not change a number after the real
> table exists; only add new values.)

### `bvnv2_role` — 6 values

| Value | Name | Vietnamese label |
| --- | --- | --- |
| 1 | `Operator` | Nhân viên kiểm tra |
| 2 | `QA` | QA |
| 3 | `SupervisorOperator` | Giám sát Operator |
| 4 | `SupervisorQA` | Giám sát QA |
| 5 | `QualityManager` | Quản lý chất lượng |
| 6 | `Admin` | Quản trị viên |

The two Supervisor roles are **separate roles**, not one role with two scopes.

### `bvnv2_producttype` — 3 values

| Value | Name |
| --- | --- |
| 1 | `GearBox` |
| 2 | `Motor` |
| 3 | `GearMotor` |

### Inspection `statuscode` — 7 values

| Name | Vietnamese label | Meaning |
| --- | --- | --- |
| `Draft` | Bản nháp | Editable, holds the business key |
| `Cancelled` | Đã hủy | Draft withdrawn, key released |
| `Voided` | Đã vô hiệu | Submitted record invalidated, key released |
| `Submitted` | Chờ đối ứng | Signed, awaiting the counterpart |
| `CrossCheckFailed` | NG đang mở | Cross-check produced an NG |
| `PendingSupervisorConfirmation` | Đã đối chiếu · Chờ Supervisor | Matched, awaiting signatures |
| `ShipmentOK` | Shipment OK | Terminal — released |

`ResultValue` on a point is `Pass` or `Fail` **only**. There is no third value; an
unanswered point is simply not yet filled in, represented as `null`. Do not model
"N/A" as a choice value.

### `bvnv2_crosscheckoutcome` — 4 values

`Pending` · `Matched` · `MatchedFail` · `Mismatched`

`MatchedFail` is the one that catches people out: both inspectors agree, and they agree
the unit failed. That still opens an NG (rule 4).

### `bvnv2_ngstatus` on the inspection — 4 values

`None` · `PendingSignatures` · `Open` · `Closed`

### NG case `statuscode` — read the note before creating the table

| Value | Name |
| --- | --- |
| 1 | `PendingSignatures` |
| 2 | `Resolved` |
| 3 | `Open` |

**The numbering is not a mistake and not a design choice.** `src/dataverse.ts:95-101`
records the constraint:

> *"Thứ tự số KHÔNG theo vòng đời nghiệp vụ, và đó là ràng buộc của Dataverse chứ không
> phải lựa chọn. Bảng mới luôn sinh sẵn statuscode 1 = Active (state 0) và 2 = Inactive
> (state 1), trong đó value 2 là 'Default Status' của state 1 nên KHÔNG xóa và KHÔNG
> chuyển sang state 0 được."*

Every new Dataverse table is created with `statuscode` 1 = Active (statecode 0) and
2 = Inactive (statecode 1). Value 2 is the **default status for the Inactive state**: it
cannot be deleted and cannot be moved to the Active state. So the closed status
(`Resolved`) is forced onto value 2, and `Open` takes 3.

The same constraint applies to `bvnv2_orderworksession` — `Cancelled` is 2 for exactly
this reason:

| Value | Name |
| --- | --- |
| 1 | `Active` |
| 2 | `Cancelled` |
| 3 | `Paused` |
| 4 | `Completed` |

**Never reorder these to look tidy.** Anywhere you branch on lifecycle order, branch on
the name, never on `value < n`.

### NG reason and comparison outcome — 3 values each

| Value | `bvnv2_reason` | `bvnv2_comparisonoutcome` |
| --- | --- | --- |
| 1 | `Mismatch` | `Mismatch` |
| 2 | `Fail` | `ProductFail` |
| 3 | `Both` | `MismatchAndFail` |

### Template `statuscode` — 4 values

| Value | Name |
| --- | --- |
| 1 | `Draft` |
| 2 | `Active` |
| 3 | `Archived` |
| 4 | `Retired` |

### Order session role — 2 values

`1 = Operator`, `2 = QA`. A session belongs to one role; a Supervisor never has one.

### Notification type — 5 values

| Value | Name | Vietnamese | Severity |
| --- | --- | --- | --- |
| 1 | `SupervisorConfirmationRequested` | Chờ xác nhận | `warning` |
| 2 | `SupervisorConfirmationOverdue` | Xác nhận quá hạn | `critical` |
| 3 | `NgOpened` | NG mới | `critical` |
| 4 | `ReinspectionRequested` | Kiểm tra lại | `warning` |
| 5 | `ShipmentOK` | Shipment OK | `success` |

The type → severity mapping is fixed (`src/notifications.ts:17-23`). Do not let a flow
choose a severity independently.

### Notification severity — 4 values

`1 = info` · `2 = warning` · `3 = critical` · `4 = success`

### `bvnv2_target` — 5 values, navigation only

| Value | Name |
| --- | --- |
| 1 | `approval` |
| 2 | `ng` |
| 3 | `inspection` |
| 4 | `qa-inspection` |
| 5 | `history` |

> `src/dataverse.ts:141-145`: *"`bvnv2_target` CHỈ dùng để điều hướng màn hình trong
> Canvas App. Nó không thay thế lookup: bản ghi đích luôn nằm ở `bvnv2_inspectionid`
> hoặc `bvnv2_ngcaseid`."*

Navigate on `bvnv2_target`; fetch on the lookup. Never derive one from the other.

The mockup deliberately avoids a polymorphic lookup here — two explicit nullable lookups
(`bvnv2_inspectionid`, `bvnv2_ngcaseid`) instead of one customer/regarding column. Keep
that: polymorphic lookups are painful to filter and worse to delegate.

### Notification lifecycle `statuscode` — 3 values

`1 = Unread` · `2 = Resolved` · `3 = Read`

Derived from `bvnv2_readat` / `bvnv2_resolvedat`, and `Resolved` is 2 for the same
default-status reason as above. A resolved notification stays for traceability but no
longer demands action.

### Catalogue `statuscode` — 2 values

`1 = Active` · `2 = Inactive`. Used by `bvnv2_line`, `bvnv2_shift`, `bvnv2_userprofile`,
`bvnv2_checklistitem`, `bvnv2_evidence`.

`statecode`: `0 = Active`, `1 = Inactive` (`src/dataverse.ts:46-47`).

## 2. `bvnv2_inspection`

Primary name: `bvnv2_inspectionno`. Primary key: `bvnv2_inspectionid`.

| Column | Type | Notes |
| --- | --- | --- |
| `bvnv2_inspectionno` | Text | e.g. `OP-2026-0104`, `QA-2026-0062` |
| `bvnv2_inspectiontype` | Choice | `Operator` / `QA` — **the record kind, not the user's role** |
| `bvnv2_unitserial` | Text | e.g. `GBX-260824-101` |
| `bvnv2_unitserialnorm` | Text | **Delegation column** |
| `bvnv2_stage` | Choice | `Production` / `Warehouse` |
| `bvnv2_templateid` | Lookup | → `bvnv2_checklisttemplate` |
| `bvnv2_orderworksessionid` | Lookup | → `bvnv2_orderworksession`; empty on old data and re-inspection rounds |
| `bvnv2_partid` | Text | e.g. `GB-120-PL-STD` |
| `bvnv2_partidnorm` | Text | **Delegation column** |
| `bvnv2_partdescription` | Text | Own column — see below |
| `bvnv2_partdescriptionnorm` | Text | **Delegation column** |
| `bvnv2_partsnapshot` | Text | Audit snapshot. **Not for filtering** |
| `bvnv2_ponumber` | Text | e.g. `PO-GB-2026-301` |
| `bvnv2_ponumbernorm` | Text | **Delegation column** |
| `bvnv2_poquantity` | Whole number | Applies to the whole PO |
| `bvnv2_producttype` | Choice | |
| `bvnv2_line`, `bvnv2_shift` | Text | Codes, e.g. `L03`, `S1` |
| `bvnv2_inspectorid` | Lookup | → `bvnv2_userprofile` |
| `bvnv2_operatorsignedat`, `bvnv2_submittedat` | DateTime | |
| `bvnv2_islocked` | Yes/No | |
| `bvnv2_cancelledby/at`, `bvnv2_cancelreason` | Lookup / DateTime / Text | |
| `bvnv2_voidedby/at`, `bvnv2_voidreason` | Lookup / DateTime / Text | |
| `bvnv2_inspectionuniquekey` | Text | **Alternate key** — see §3 |
| `bvnv2_issampled` | Yes/No | |
| `bvnv2_samplingseed` | Text | |
| `bvnv2_linkedinspectionid` | Lookup | → the counterpart record |
| `bvnv2_crosscheckoutcome` | Choice | |
| `bvnv2_crosscheckat` | DateTime | Set when both records exist |
| `bvnv2_approverid` | Lookup | → `bvnv2_userprofile` |
| `bvnv2_supervisorsignedat` | DateTime | |
| `bvnv2_mismatchpoints` | Text | Comma-separated point numbers |
| `bvnv2_ngstatus` | Choice | |
| `bvnv2_ngnote` | Text | |
| `bvnv2_ngclosedat` | DateTime | |
| `bvnv2_reinspectionof` | Lookup | → the previous round |
| `bvnv2_reinspectionround` | Whole number | R1, R2, … |
| `bvnv2_islatestround` | Yes/No | **Precomputed — see §4** |
| `bvnv2_islatestoperationalround` | Yes/No | **Precomputed** |
| `bvnv2_islatestcompletedqualityround` | Yes/No | **Precomputed** |
| `statuscode` | Choice | The 7 inspection statuses |
| `createdon`, `modifiedon` | DateTime | System |

### Why `bvnv2_partdescription` is its own column

`src/dataverse.ts:220-225` explains, and it is a delegation lesson worth internalising:

> *"Mô tả sản phẩm tách thành cột riêng, KHÔNG chỉ nằm trong `bvnv2_partsnapshot`. Màn
> hình Báo cáo và Dashboard QM cho tìm theo mô tả; `StartsWith` trên chuỗi ghép của
> snapshot không bao giờ khớp phần nằm giữa, nên nếu thiếu cột này thì ô tìm kiếm sẽ im
> lặng không trả kết quả nào theo mô tả."*

A concatenated snapshot cannot be searched with a delegable operator, because the value
you want sits in the middle of the string. Without a dedicated column the search box
returns nothing — **silently**. Any field a user can search needs its own column.

## 3. Alternate keys

### `bvnv2_inspectionuniquekey`

Format: `PONORM|SERIALNORM|Kind|R{round}` — e.g. `PO-GB-2026-301|GBX-260824-101|Operator|R1`.

This is the draft reservation. A draft holds the key until its owner cancels it; there is
no time-based expiry.

**Cancelled and Voided rows get a `|VOID:<recordid>` suffix.** `src/dataverse.ts:286-293`:

> *"Alternate key `bvnv2_inspectionuniquekey` áp cho MỌI dòng, kể cả dòng đã hủy.
> `hasActiveInspectionUniqueKey` (domain.ts) lại cố tình bỏ qua Cancelled/Voided, nên nếu
> ghi khóa gốc cho dòng đã hủy thì người dùng sẽ không bao giờ lập lại được phiếu cùng
> PO+Serial+Role+Round sau khi hủy nháp."*

A Dataverse alternate key applies to **every** row including inactive ones, so a cancelled
draft would keep the key reserved forever and the operator could never re-create that
unit. The suffix releases the business key while keeping the audit row.

`buildInspectionUniqueKey()` (`src/dataverse.ts:294`) is the reference implementation.
`isReleasedInspectionUniqueKey()` tests for the suffix.

**When porting:** this logic must live server-side — a plug-in or a flow that stamps the
column on create and on status change. A Canvas `Patch()` that forgets the suffix
permanently blocks a serial, and the failure is silent until an operator complains.

### `bvnv2_notificationeventkey`

Format: `type:sourceId:recipientId:R{round}` (`notificationEventKey`,
`src/notifications.ts:25-32`). This is the **deduplication key** — the same event for the
same recipient in the same round must not produce two notifications. Enforce it as an
alternate key so a retried flow run cannot double-notify.

### `bvnv2_checklistitemkey`

Format: `templateId|pointNo`.

### `bvnv2_evidencekey`, `bvnv2_configkey`

`bvnv2_configkey` is a singleton key — `bvnv2_appconfig` is a one-row table and the key
guarantees it stays that way.

## 4. Delegation — the rules that decide correctness

Dataverse delegation failures do not raise errors. They return **incomplete results
silently**. Every rule below exists because getting it wrong produces an app that looks
fine and is wrong.

### Normalised columns

Six `*norm` columns exist so that comparison is a plain `=` or `StartsWith`, not a
function call:

`bvnv2_ponumbernorm` · `bvnv2_unitserialnorm` · `bvnv2_partidnorm` ·
`bvnv2_partdescriptionnorm` · `bvnv2_employeecodenorm` · and the same pair on
`bvnv2_orderworksession` and `bvnv2_ngcase`.

Normalisation is `value.trim().toLocaleUpperCase("vi-VN")`
(`normalizeBusinessValue`, `src/domain.ts:509-511`).

**`Upper()` and `Trim()` are not delegable.** `Filter(Inspections, Upper(bvnv2_ponumber) = x)`
pulls the table local and filters in memory. Always compare against the `*norm` column
with an already-normalised search value:

```powerfx
// Correct — delegable
Filter('Inspections', StartsWith(bvnv2_ponumbernorm, Upper(Trim(txtHistSearch.Value))))

// Wrong — the Upper() is on the column, not the input
Filter('Inspections', StartsWith(Upper(bvnv2_ponumber), txtHistSearch.Value))
```

Normalise the **input**, never the column. The input is one value evaluated locally; the
column is a million rows.

### Search is `StartsWith` per field, never `Contains` on a concatenation

`src/domain.ts:490-497` states the rule and the consequence:

> *"Đây là dạng duy nhất delegable trên Dataverse: `StartsWith(cột, giá trị)`. Ghép nhiều
> trường thành một chuỗi rồi kiểm tra 'chứa' không có cột tương ứng để lọc, nên Power Fx
> buộc phải kéo dữ liệu về máy rồi lọc cục bộ — với bảng lớn sẽ trả kết quả THIẾU mà
> không báo lỗi."*

`matchesSearchPrefix()` (`src/domain.ts:498`) is the reference: test `StartsWith` against
each field separately and `Or` the results.

```powerfx
Filter('Inspections',
    StartsWith(bvnv2_ponumbernorm,          varSearch)
 Or StartsWith(bvnv2_unitserialnorm,        varSearch)
 Or StartsWith(bvnv2_partidnorm,            varSearch)
 Or StartsWith(bvnv2_partdescriptionnorm,   varSearch))
```

`Or` of delegable predicates is itself delegable. `Contains`/`in` on text is **not**
delegable against Dataverse.

### Precomputed booleans instead of derived comparisons

`bvnv2_islatestround`, `bvnv2_islatestoperationalround` and
`bvnv2_islatestcompletedqualityround` exist because "is this the newest round for this
unit" is a per-group maximum, and there is no delegable way to express that in Power Fx.

Filter on the boolean. Never compute the latest round client-side and compare.

These columns must be maintained server-side whenever a round is created or completed —
a plug-in or a flow, not the app.

### Delegable vs not, against Dataverse

| Delegable | Not delegable |
| --- | --- |
| `=`, `<>`, `<`, `<=`, `>`, `>=` | `Upper()`, `Lower()`, `Trim()` on a column |
| `StartsWith` | `Contains`, `in` (on text) |
| `And`, `Or`, `Not` | `Search()` across many columns |
| `Filter`, `LookUp`, `Sort`, `SortByColumns` | `CountRows` on an unfiltered large table |
| `Sum`, `Average`, `Min`, `Max` (single column) | `GroupBy`, `AddColumns` before filtering |
| Choice `=` a value | `If()` inside the filter predicate |

**Order matters.** Filter first, then add columns or group. `AddColumns()` before
`Filter()` forces the whole table local.

### The delegation limit is not a page size

The default is **500 rows** (raisable to 2000 in app settings). It is the number of rows
Power Fx will pull when it cannot delegate. Raising it treats the symptom.

The screens that will hit it first: `history` (largest table, most filters), `reports`
(aggregations across a date range), and the QM dashboard.

For `reports`, do not aggregate in Power Fx at all. Pre-aggregate server-side and read the
result — see
[04-power-automate-guide.md](04-power-automate-guide.md) §Reporting.

## 5. `bvnv2_inspectionresult`

| Column | Type | Notes |
| --- | --- | --- |
| `bvnv2_inspectionresultid` | GUID | |
| `bvnv2_inspectionid` | Lookup | → `bvnv2_inspection` |
| `bvnv2_pointno` | Whole number | |
| `bvnv2_pointcode` | Text | |
| `bvnv2_result` | Choice | `Pass` / `Fail` / null |
| `bvnv2_note` | Text | Required when `Fail` |
| `bvnv2_checkedat` | DateTime | |
| `bvnv2_photocount` | Whole number | Denormalised count |

`bvnv2_photocount` is denormalised on purpose: validating "a Fail has at least one photo"
by counting related evidence rows is a per-row related query, which is neither delegable
nor fast in a gallery. Maintain it whenever evidence is added or archived.

**Row volume warning.** One inspection produces ~16 result rows, and each unit produces
two inspections. A 100-unit PO is ~3,200 result rows. This is the table most likely to
surprise you on volume — never bind a gallery to it unfiltered.

## 6. `bvnv2_evidence` and `lib_Evidence`

Files live in the SharePoint library `lib_Evidence`; metadata lives in Dataverse.

| `bvnv2_evidence` column | Notes |
| --- | --- |
| `bvnv2_evidencecode` | Primary name |
| `bvnv2_fileid`, `bvnv2_filepath`, `bvnv2_filename` | SharePoint pointers |
| `bvnv2_contenthash` | Deduplication |
| `bvnv2_evidencetype` | Choice — 7 values, below |
| `bvnv2_syncstatus` | `Pending` / `Uploading` / `Synced` / `Error` |
| `bvnv2_isactive` | Soft delete |
| `bvnv2_uploadedat`, `bvnv2_mimetype`, `bvnv2_sizebytes` | |
| `bvnv2_evidencekey` | Alternate key |
| `bvnv2_inspectionid`, `bvnv2_inspectionresultid` | Lookups |
| `bvnv2_pointcode`, `bvnv2_inspectionno`, `bvnv2_capturedby` | Denormalised for display |

`EvidenceType` — 4 values: `ChecklistPhoto` · `FailPhoto` · `ProductOverview` ·
`TemplateIllustration`.

**There is no signature evidence type** (FR-08). A confirmation is a button press recorded
as `bvnv2_inspectorid`/`bvnv2_submittedat` and
`bvnv2_approverid`/`bvnv2_supervisorsignedat` on the inspection row — it produces no file
and no evidence row. Overall product photos use `ProductOverview` and are distinct from
per-point photos.

`lib_Evidence` columns: `InspectionId`, `InspectionNo`, `PointNo`, `PointCode`, `Round`,
`CapturedBy`, `CapturedAt`, `IsActive`, `FileName`, `EvidenceType`.

**Evidence is archived, never deleted.** `bvnv2_isactive = false` plus an
`bvnv2_inspection.inactiveEvidence` archive entry. Archived evidence does not hydrate into
the UI but stays for audit.

`bvnv2_syncstatus` exists because upload is asynchronous and can fail. The app must render
`Pending` / `Uploading` / `Error` states — see
[04-power-automate-guide.md](04-power-automate-guide.md) §Evidence upload.

## 7. Remaining tables

### `bvnv2_checklisttemplate`

`bvnv2_templatecode` (primary name) · `bvnv2_name` · `bvnv2_producttype` (choice) ·
`bvnv2_version` · `bvnv2_basedontemplateid` · `bvnv2_changenote` ·
`bvnv2_createdbyuserid` · `bvnv2_publishedat` · `bvnv2_publishedbyuserid` · `statuscode`.

### `bvnv2_checklistitem`

`bvnv2_pointcode` (primary name) · `bvnv2_checklisttemplateid` (lookup) ·
`bvnv2_pointno` · `bvnv2_namevi` · `bvnv2_nameen` · `bvnv2_photorequired` ·
`bvnv2_isrequired` · `bvnv2_description` · `bvnv2_illustrationimage` ·
`bvnv2_checklistitemkey` (alternate key, `templateId|pointNo`) · `statuscode`.

**The app never hard-codes 16 points.** It reads the active template's point count. No
formula may assume `CountRows(...) = 16`.

### `bvnv2_orderworksession`

`bvnv2_sessioncode` (primary name) · `bvnv2_userprofileid` · `bvnv2_role` (choice) ·
`bvnv2_producttype` · `bvnv2_ponumber` + `bvnv2_ponumbernorm` · `bvnv2_poquantity` ·
`bvnv2_partid` + `bvnv2_partidnorm` · `bvnv2_partdescription` · `bvnv2_customer` ·
`bvnv2_checklisttemplateid` · `bvnv2_templateversion` · `bvnv2_qasamplingrate` ·
`bvnv2_qatarget` · `statuscode`.

The last three are **snapshots taken when the session opens**. They deliberately do not
follow later configuration changes, so consecutive units of one order cannot drift.
Read them from the session, never from `bvnv2_appconfig`, once a session exists.

### `bvnv2_ngcase`

`bvnv2_ngcaseno` (primary name) · `bvnv2_unitserial` + norm · `bvnv2_ponumber` + norm ·
`bvnv2_inspectionid` · `bvnv2_operatorinspectionid` · `bvnv2_qainspectionid` ·
`bvnv2_round` · `bvnv2_reason` (choice) · `bvnv2_comparisonoutcome` (choice) ·
`bvnv2_mismatchpoints` (comma-separated) · `bvnv2_description` · `bvnv2_ownerid` ·
`bvnv2_resolvedat` · `bvnv2_resolvedround` · `bvnv2_resolutionoperatorinspectionid` ·
`bvnv2_resolutionqainspectionid` · `statuscode`.

### `bvnv2_notification`

`bvnv2_eventkey` (alternate key) · `bvnv2_recipientid` (lookup) · `bvnv2_type` ·
`bvnv2_severity` · `bvnv2_title` · `bvnv2_message` · `bvnv2_target` (choice, navigation
only) · `bvnv2_inspectionid` / `bvnv2_ngcaseid` (two explicit lookups, not polymorphic) ·
`bvnv2_sourceid` (text fragment of the event key, **not** a relationship) ·
`bvnv2_ponumber` + norm · `bvnv2_unitserial` + norm · `bvnv2_inspectionno` ·
`bvnv2_round` · `bvnv2_readat` · `bvnv2_resolvedat` · `statecode` · `statuscode`.

### `bvnv2_approvalassignmentaudit`

`bvnv2_auditcode` (primary name) · `bvnv2_inspectionid` · `bvnv2_fromsupervisorid` ·
`bvnv2_tosupervisorid` · `bvnv2_transferredbyid` · `bvnv2_reason`.

Append-only. Never update or delete a row here.

### `bvnv2_userprofile`

`bvnv2_employeecode` (primary name, e.g. `OP001`) + `bvnv2_employeecodenorm` ·
`bvnv2_fullname` · `bvnv2_email` · `bvnv2_password` · `bvnv2_avatar` · `bvnv2_role`
(choice) · `bvnv2_supervisorid` (lookup, self-referencing) · `bvnv2_linecode` +
`bvnv2_lineid` · `bvnv2_shiftcode` + `bvnv2_shiftid` · `statuscode`.

**`bvnv2_password` must not exist in the real build.** It is a mockup affordance for the
demo login. Canvas Apps authenticate through Entra ID; resolve the profile by
`bvnv2_email = User().Email` and delete the column. Storing a password in a Dataverse text
column readable by every app user is a genuine security defect, not a porting detail.

### `bvnv2_line`, `bvnv2_shift`

`bvnv2_linecode` / `bvnv2_shiftcode` (primary name) · `bvnv2_name` ·
`bvnv2_description` (line) · `bvnv2_starttime` / `bvnv2_endtime` (shift) · `statuscode`.

Both carry a code **and** a lookup on `bvnv2_userprofile` and `bvnv2_inspection`. Filter
on the code (delegable text `=`); display through the lookup.

### `bvnv2_appconfig` — singleton

`bvnv2_name` (primary name, `"BVN Inspection App Config"`) · `bvnv2_configkey`
(alternate key, singleton) · `bvnv2_maxphotos` · `bvnv2_maxoverallphotos` ·
`bvnv2_templateversion` · `bvnv2_approvalescalationhours`.

Defaults (`src/data.ts:77-87`): `maxPhotos: 3`, `maxOverallPhotos: 6`,
`templateVersion: 'v1.2'`, `approvalEscalationHours: 8`.

### `bvnv2_samplingrule`

One row per product type, `bvnv2_appconfigid` lookup back to the singleton.

| Product type | Enabled | Rate |
| --- | --- | --- |
| GearBox | true | 100% |
| Motor | true | 10% |
| GearMotor | true | 100% |

Sampling target = `ceil(Quantity × rate%)`, snapshotted onto the order session at R1.

## 8. Security roles

Map the six application roles onto Dataverse security roles. The application role in
`bvnv2_userprofile.bvnv2_role` drives **navigation**; the Dataverse security role drives
**access**. Both are required — a Canvas `Visible` binding is not a security boundary.

| Application role | Needs |
| --- | --- |
| Operator | Create/Read/Write own `bvnv2_inspection` (kind Operator); Read catalogues |
| QA | Same, kind QA |
| SupervisorOperator | Read team inspections; Write `bvnv2_supervisorsignedat` only |
| SupervisorQA | Same, QA side |
| QualityManager | Read across the org; no Write on operational tables |
| Admin | Write on catalogues, templates, config; **no** Write on inspections |

Record-level visibility rules are in
[../01-technical/04-security-and-rbac.md](../01-technical/04-security-and-rbac.md).

Two constraints the schema depends on:

- **Rule 1 — neither inspector sees the other's answers.** Business-unit or owner-based
  scoping cannot express this on its own, because both records belong to the same team.
  Filtering `bvnv2_inspectionresult` by the parent's `bvnv2_inspectiontype` and the
  current user is the app-level control; back it with a plug-in on Retrieve if the data
  is genuinely sensitive.
- **Rule 6 — an NG case is invisible until both Supervisors have signed.** Enforce in the
  data source filter and in `OnVisible`. A hidden control still fetches.
