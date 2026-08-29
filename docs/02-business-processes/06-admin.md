# Business Process — Administrator

## 1. Role in one paragraph

The Administrator owns the master data the inspection process runs on: checklist templates and their versions, users and their roles, supervisor assignments, production lines, shifts, and the application configuration. The Administrator has **no access to inspection data at all** — no dashboard, no history, no reports — so the person who defines what is inspected can never quietly influence what was recorded.

## 2. Responsibilities and boundaries

| Does | Does not |
| --- | --- |
| Create, edit and publish checklist versions | Inspect or confirm anything |
| Add users, set roles, assign supervisors, lines and shifts | View inspection records, dashboards or reports |
| Lock and unlock accounts | Handle NG cases |
| Maintain lines and shifts | Release or delete another user's draft |
| Set QA sampling per product type, photo limits and the escalation threshold | Change a published checklist version |
| Transfer records pending an absent Supervisor's confirmation | Confirm in that Supervisor's place |

The Administrator has two screens: **Checklist Templates** and **Administration**. The landing screen is Checklist Templates.

## 3. Checklist versioning

A template exists per product type and moves through `Draft` to `Active` to `Archived`.

| Action | Rule |
| --- | --- |
| Create a version | Copied from an existing version; the version label must be unique for that product type; only one `Draft` per product type at a time |
| Edit points | Only in a `Draft`. Code and Vietnamese name are mandatory; point codes are unique within the version |
| Delete a version | Only a `Draft` |
| Publish | Requires at least one active point, every active point with a code and Vietnamese name, and no duplicate codes. Publishing archives the previously active version |
| Archived version | Read-only, kept because in-flight records still reference it |

Two consequences matter to the shop floor:

- **Records keep the version they started with.** An order session snapshots its checklist version, so publishing a new version mid-order does not change a running order or an open draft. New orders pick up the new version.
- **The point count is never assumed.** The application uses the active template's points; "16 Point" is the current content, not a constraint.

## 4. Swimlane — publishing a checklist version

```mermaid
flowchart TB
  subgraph ADM[Administrator]
    A1[Create a new version]
    A2[Edit, add or remove points]
    A3[Request publication]
    A4[Fix what was reported]
  end
  subgraph SYS[System]
    B1[Copy points into a Draft]
    B2{Validation passes?}
    B3[Archive previous Active]
    B4[Mark new version Active]
    B5[New orders use it]
    B6[Running orders keep theirs]
  end
  subgraph FLOOR[Operator and QA]
    C1[Start a new order]
    C2[Continue an order]
  end
  A1 --> B1 --> A2 --> A3 --> B2
  B2 -- rejected --> A4 --> A3
  B2 -- accepted --> B3 --> B4
  B4 --> B5 --> C1
  B4 --> B6 --> C2
```

## 5. Sequence — transferring a pending confirmation

The one place where the Administrator touches live workflow, and it exists because a Supervisor can be absent while records wait.

```mermaid
sequenceDiagram
  autonumber
  actor Admin as Administrator
  participant UI
  participant Store
  participant Rules
  participant Data
  participant Notify
  actor NewSup as Replacement Supervisor
  Admin->>UI: choose the pending record and a replacement, give a reason
  UI->>Store: transferPendingApproval(recordId, newSupervisorId, reason)
  Store->>Store: caller is an Administrator, reason not empty
  Store->>Rules: validatePendingApprovalTransfer(record, replacement)
  alt already confirmed, cancelled, shipped, or the replacement is invalid or locked
    Rules-->>Store: refuse
    Store-->>UI: message, nothing written
  else allowed
    Store->>Data: approverId = replacement
    Store->>Data: append an approval assignment audit row (from, to, by, reason)
    Store->>Notify: resolve the previous request, raise a new one
    Notify-->>NewSup: confirmation requested
    Store-->>UI: success
  end
```

The replacement must hold the **matching** supervisor role: an Operator record can only move to another Supervisor Operator, a QA record to another Supervisor QA. Every transfer is recorded in an append-only audit table.

## 6. Users, lines and shifts

The guards exist to prevent dangling assignments, and they read as refusals in the UI:

| Attempt | Result |
| --- | --- |
| Lock a user who still has records awaiting their confirmation | Refused: `Không thể khóa <id>: còn phiếu chờ xác nhận. Hãy chuyển người xác nhận trước.` |
| Change the role of a Supervisor with pending records | Refused for the same reason |
| Lock a Supervisor who still has staff assigned | Refused |
| Reactivate a user onto an inactive line or shift | Refused |
| Add an Operator without an active Supervisor Operator | Refused; likewise QA without an active Supervisor QA |
| Duplicate employee code or email | Refused |
| Password shorter than six characters | Refused |
| Deactivate a line or shift still in use | Refused, listing the users concerned |
| Rename a line or shift code | Allowed; assigned users are updated with it |

Lines and shifts are **deactivated, never deleted**, and can be restored. Historical records keep the code they were created with.

## 7. Configuration

| Setting | Default | Effect |
| --- | --- | --- |
| QA sampling — GearBox | enabled, 100 % | Sampling target `ceil(quantity x rate)` |
| QA sampling — Motor | enabled, 10 % | |
| QA sampling — GearMotor | enabled, 100 % | |
| Maximum photos per point | 3 | Enforced on submission |
| Maximum overall photos | 6 | At least one is always required |
| Confirmation escalation | 8 hours | Raises a critical overdue notification |

A product type that is disabled, or set to a zero rate, disappears from the QA screens entirely. Changing a rate affects **new** order sessions only; sessions already open keep the target they snapshotted, so a running order cannot have its goalposts moved.

## 8. What the Administrator deliberately cannot do

| Restriction | Reason |
| --- | --- |
| No inspection data | Separation of duties: master data and inspection records are owned by different people |
| Cannot cancel another user's draft | A draft belongs to its owner; only the owner releases it |
| Cannot edit a published version | Comparability of records depends on the version being immutable |
| Cannot confirm for a Supervisor | Confirmations are personal; the transfer function is the sanctioned alternative |

## 9. Recurring tasks

| Trigger | Action |
| --- | --- |
| Checklist content changes | Create a draft version, edit, publish; running orders finish on the old version |
| New staff member | Create the user, set the role, assign an active supervisor of the matching role, line and shift |
| Staff leaves or changes role | Transfer any pending confirmations first, then change or lock the account |
| Supervisor absent | Transfer their pending records with a reason |
| New line or shift | Add it, then assign users |
| Sampling policy changes | Update the rate; running orders keep their snapshot |
| Confirmation backlog | Adjust the escalation threshold, or address the cause with the Supervisors |
