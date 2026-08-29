# App Logic — Dashboard, History, Reports and Metrics

Four read-only surfaces share one rule set: every figure is derived from the same aggregation functions in `src/domain.ts`, and every search is delegable. What changes between them is the scope and the audience.

| Surface | Audience | Purpose |
| --- | --- | --- |
| Dashboard | All operational roles | What do I have to do now |
| Notifications | Supervisors | Work items pushed to me |
| History | Operator, QA, Supervisors, Quality Manager | Look up a record |
| Reports | Quality Manager, Supervisors | Analyse and export |

## 1. Metric definitions

Everything on these screens rests on four definitions, and mixing them up is the usual source of two screens disagreeing.

| Term | Definition | Function |
| --- | --- | --- |
| Product unit | One physical item: `PO + Serial` | `inspectionProductKey` |
| Quality unit | Both records of one round, submitted by their inspectors | `buildProductQualityUnits` |
| Latest round | Newest round per unit and kind, excluding cancelled and voided | `latestRoundInspections` |
| Confirmed unit | A quality unit whose **both** Supervisors have also confirmed | `latestConfirmedProductQualityUnits` |

Rules that follow from them:

- **KPIs use confirmed units of the latest round only.** A pair submitted by its inspectors but not yet confirmed by both Supervisors is provisional and is reported separately, so headline figures do not drift as confirmations arrive.
- **A draft round 2 does not erase the round 1 conclusion.** `latestCompletedProductQualityUnits` keeps the last completed round until the new one is itself complete.
- **A unit passes** only when the two records share a template, cover the same point codes, answer every point, contain no `Fail`, and have no mismatch.
- **Failures are counted once per unit, round and point**, even when both inspectors recorded the same failure — otherwise the Pareto analysis doubles every agreed defect.

## 2. Dashboard

The dashboard is composed per role from the same underlying collections.

| Role | Shows |
| --- | --- |
| Operator | Own drafts, own submitted records, records awaiting confirmation, re-inspection tasks, recent work, a primary action button leading to the inspection screen |
| QA | The same, plus sampling progress per order |
| Supervisor Operator / QA | Records awaiting their confirmation (`Chờ xác nhận`), confirmed (`Đã xác nhận`), open NG cases in their scope (`NG đang mở`), records with no counterpart (`Chờ phiếu đối ứng`) |
| Quality Manager | Plant-wide audit panel: submitted records, point failure rate, NG rate, confirmation backlog, overdue, records awaiting a counterpart, quality by product type, record status mix, recent records |

Every tile is a link that carries a preset into the destination screen — `history-filter:PendingSupervisor`, `history-filter:ShipmentOK`, an NG case id, a record id — so a number on the dashboard always resolves to the list behind it.

Supervisor figures are scoped by `canSupervisorHandleInspection`, the same function the confirmation queue uses, which is what keeps the count on the dashboard equal to the length of the queue.

**Chờ phiếu đối ứng** comes from `findInspectionsAwaitingCounterpart`: records signed by their inspector that have no counterpart, either because one has not arrived or because a same-unit record differs on product type or template and therefore cannot pair (FR-12). Without this tile such a record would wait indefinitely with nothing on screen to show it.

## 3. History

Read-only search over the records the user may see (`canViewInspectionInHistory`):

| Role | Scope |
| --- | --- |
| Operator | Own Operator records |
| QA | Own QA records |
| Supervisor | Records assigned to them **and already countersigned** |
| Quality Manager | Everything |

Filters: text search, status, product type, date. Presets arrive from dashboard tiles. Opening a record shows the full chain for the unit — every round, both records, results, notes, photos, overall photos, who confirmed and when, and NG history. Nothing is editable, and evidence archived as inactive stays part of the trail.

## 4. Reports

```mermaid
flowchart TB
  subgraph USR[Quality Manager or Supervisor]
    A1[Set the filters]
    A2[Read the aggregates]
    A3[Drill into a unit or point]
    A4[Export CSV or print PDF]
  end
  subgraph SYS[System]
    B1[Scope by role]
    B2["Latest rounds: record list"]
    B3["Confirmed units: KPI base"]
    B4["Unique failures per point"]
    B5[Filter NG cases alike]
    B6[Build the export]
  end
  A1 --> B1 --> B2
  B1 --> B3
  B3 --> B4
  B1 --> B5
  B2 --> A2
  B3 --> A2
  B4 --> A2
  B5 --> A2
  A2 --> A3 --> A4 --> B6
```

The record list and the KPI base are deliberately different collections: the list answers "which records exist in this period", the KPIs answer "what was the confirmed quality outcome". Using one for both would either count unconfirmed pairs in the KPI or hide submitted records from the list.

Dates are matched on a metric date derived per record, so a filter behaves consistently across records submitted and confirmed on different days.

## 5. Search and delegation

All searching uses `matchesSearchPrefix`: **`StartsWith` on each field separately** — Serial, Part No., description — never `Contains` over a concatenated string.

```mermaid
sequenceDiagram
  autonumber
  actor User
  participant UI
  participant Rules
  participant Data
  User->>UI: type "GBX-2608" into machine or Part No.
  UI->>Rules: matchesSearchPrefix(query, serial, partId, partDescription)
  Rules->>Data: StartsWith(bvnv2_unitserialnorm, "GBX-2608") or StartsWith(bvnv2_partidnorm, ...)
  Note over Rules,Data: delegable — the filter runs in Dataverse
  Data-->>UI: complete result set
```

Concatenating fields and testing `Contains` would be undelegable: Power Fx would fetch only the first page and filter locally, returning **incomplete results with no error**. That is why the schema carries `*norm` columns and why the search is prefix-based.

## 6. Export

| Export | Available to | Columns |
| --- | --- | --- |
| Standard CSV | Quality Manager | Record code, Serial, product, Part No., round, kind, status |
| Supervisor CSV | Both Supervisor roles | Record code, Serial, product, Part No., kind, inspector, supervisor, submission time, confirmation time |
| PDF | Quality Manager, Supervisors | The reporting view, printed |

CSV is written with a UTF-8 byte-order mark so Vietnamese text opens correctly in Excel, quotes every field, and doubles embedded quotes. The file name carries the export date. The export always reflects the **current filter**, not the whole table.

## 7. Notifications screen

The list of the signed-in user's notifications, newest first, with severity, unread state, and a link to the record or NG case. Individual and bulk mark-as-read are available; resolution is automatic when the underlying work is done, so a user never has to tidy up a handled item. The bell in the shell shows the unread count.

## 8. Dataverse notes

| Concern | Implementation |
| --- | --- |
| Latest round | `bvnv2_islatestround`, maintained by a plug-in — a per-group maximum is not delegable |
| KPI base | `bvnv2_islatestcompletedqualityround` |
| Failure ranking | Aggregate over `bvnv2_inspectionresult`, distinct per unit, round and point |
| Search | `StartsWith` against `*norm` columns |
| Role scoping | Dataverse ownership and team scoping, mirroring `canViewInspectionInHistory` |
| Export | Power Fx collection to CSV, or a Power Automate flow for larger sets |
| Dashboard tiles | Views filtered by the same predicates, so tile counts equal list lengths |
