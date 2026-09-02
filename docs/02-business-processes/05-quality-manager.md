# Business Process — Quality Manager

## 1. Role in one paragraph

The Quality Manager reads. They audit the quality outcome of the plant across orders, product types, lines and time, analyse which checklist points fail most often, and export the evidence for management and customers. The Quality Manager signs nothing, edits nothing and handles no NG cases — the role is deliberately read-only so that oversight cannot be confused with participation.

## 2. Responsibilities and boundaries

| Does | Does not |
| --- | --- |
| Monitor failure and NG rates across the plant | Sign or confirm any record |
| Investigate an individual unit's full history | Edit inspection content or reopen a record |
| Identify the checklist points that fail most often | Publish or change checklist versions |
| Track confirmation backlogs and overdue items | Handle or close NG cases |
| Export CSV and print PDF reports | Manage users, lines, shifts or configuration |

The Quality Manager has two screens only: **Dashboard** and **Reports**. There is no History menu, because the reporting screen already searches the full record set, and no administration access of any kind.

## 3. What the figures mean

The distinction that governs every number on these screens is between a **provisional** and a **confirmed** result.

| Term | Definition |
| --- | --- |
| Product unit | One physical item: Production Order + Serial |
| Completed unit | Both the Operator and the QA record of a round are signed by their inspectors |
| Confirmed unit | A completed unit whose **both** Supervisors have also signed |
| Latest round | The newest round for a unit; earlier rounds stay in history but do not count twice |

**KPIs are computed from confirmed units of the latest round only.** A completed but unconfirmed pair is shown separately as a provisional figure, so the headline numbers cannot drift as signatures trickle in. A draft round 2 never erases the conclusion already reached in round 1 — the previous conclusion stands until the new round is itself complete.

| Dashboard figure | Definition |
| --- | --- |
| Phiếu đã gửi (submitted records) | Records signed by their inspector within the filter |
| Tỷ lệ điểm Fail (point failure rate) | Failed point results divided by all evaluated point results, over confirmed latest-round units |
| Tỷ lệ NG (NG rate) | Units with an NG case divided by units with a completed QA inspection |
| Chờ Supervisor xác nhận (awaiting confirmation) | Submitted records with no Supervisor signature yet |
| Quá hạn (overdue) | Of those, the ones older than the escalation threshold |
| Chất lượng theo loại (quality by product type) | The same rates broken down by GearBox, Motor and GearMotor |
| Trạng thái hồ sơ (record status mix) | Distribution across the record statuses |

Failures are counted **once per unit, round and point**, even when the Operator and QA both recorded the same failure. Without that rule the Pareto analysis would double-count every agreed defect.

## 4. Swimlane — an audit cycle

```mermaid
flowchart TB
  subgraph SYS[System]
    A1[Confirmed latest-round units]
    A2[Failure rate, NG rate, backlog]
    A3[Rank failures per point]
  end
  subgraph QM[Quality Manager]
    B1[Set the filters]
    B2[Read the KPI panel]
    B3{Anything out of line?}
    B4[Drill into unit or point]
    B5[Export CSV or print PDF]
    B6[Raise it outside the system]
  end
  subgraph OTH[Other roles]
    C1[Admin revises the checklist]
    C2[Supervisors clear the backlog]
    C3[Operator and QA re-inspect]
  end
  B1 --> A1
  A1 --> A2 --> B2
  A1 --> A3 --> B2
  B2 --> B3
  B3 -- no --> B1
  B3 -- yes --> B4 --> B5 --> B6
  B6 --> C1
  B6 --> C2
  B6 --> C3
```

## 5. Sequence — from a KPI to an individual unit

```mermaid
sequenceDiagram
  autonumber
  actor QM as Quality Manager
  participant UI
  participant Store
  participant Rules
  participant Data
  QM->>UI: apply filters — period, product type, line, Part No.
  UI->>Store: read inspections, NG cases, checklist items
  Store->>Rules: latestConfirmedProductQualityUnits(records)
  Rules-->>UI: confirmed units of the latest round
  UI->>Rules: countUniqueFailuresByChecklistItem(records)
  Rules-->>UI: failures per point, counted once per unit and round
  UI-->>QM: failure rate, NG rate, backlog, ranking by point
  QM->>UI: open a unit from the list
  UI->>Data: read every round of that Production Order and Serial
  Data-->>QM: round by round, results, evidence, signatures, NG history
  QM->>UI: export CSV or print PDF
  UI-->>QM: file for the current filter
```

## 6. Filters and export

Both screens share the same filter set: date range, machine or Part No., product type, production line, and record status. Search is by **prefix on each field separately** — Serial, Part No. and description — which is what keeps the query delegable against a large Dataverse table. A search that matched the middle of a concatenated string would silently return partial results.

Export produces the current filtered set as CSV, and the reporting view is laid out for printing to PDF. Export is available to the Quality Manager and to both Supervisor roles; the Supervisor export is scoped to their own records and carries the confirmation columns.

## 7. Investigating a unit

Opening a unit gives the full chain for that Production Order and Serial: every round, both records of each round, all point results, notes and photographs, the overall product photos, the inspector and Supervisor signatures with timestamps, and the NG history including how and when a case was closed.

Nothing in this view is editable. Evidence that was removed from a submitted record is retained as inactive and remains part of the audit trail rather than disappearing.

## 8. What the Quality Manager cannot do, and why

| Restriction | Reason |
| --- | --- |
| Cannot sign or confirm | Confirmation attests that a specific inspector did the work; only that inspector's own supervisor can attest to it |
| Cannot edit templates | Checklist content is master data owned by the Administrator, and a mid-flight change would break comparability |
| Cannot handle NG cases | NG is resolved by re-inspection performed by the original roles, not by a decision from above |
| Cannot edit records | The audit trail is only worth something if the auditor cannot alter it |

Findings therefore leave the system as reports and are acted upon by the roles that own the corresponding step.
