# Notifications and Events

Notifications are the only asynchronous channel in the system. They are per-recipient rows, deduplicated by a deterministic event key, and they are never deleted — a handled notification is marked resolved so that the audit trail survives.

Source: `src/notifications.ts`, `deriveOverdueNotifications` in `src/storeLogic.ts`, and the emission points in `src/store.tsx`.

## 1. Event catalogue

| Type | Severity | Raised when | Recipients | Opens |
| --- | --- | --- | --- | --- |
| `SupervisorConfirmationRequested` | warning | An inspector signs and submits a record | The assigned Supervisor | Confirmations |
| `SupervisorConfirmationOverdue` | critical | A submitted record is still unconfirmed after `approvalEscalationHours` (default 8) | The assigned Supervisor | Confirmations |
| `NgOpened` | critical | An NG case becomes actionable — both records countersigned and non-conformity confirmed | Operator, QA, and both Supervisors of the pair | NG task |
| `ReinspectionRequested` | warning | A new round is requested | The inspector concerned | NG task |
| `ShipmentOK` | success | Defined in the model but **not pushed to the bell** | — | History |

`ShipmentOK` is deliberately filtered out during normalisation (`src/notifications.ts:191`): it is a terminal state to look up in History, not an action anyone has to take.

## 2. Message structure

`createWorkflowNotification()` builds every notification the same way, so the bell, the notification page and the audit trail always read alike.

- **Title** — for example `Phiếu QA QA-2026-0064 chờ xác nhận`, or `Sản phẩm GBX-260819-108 đã Shipment OK`.
- **Message** — a fixed prefix followed by the detail: `<PO> · <Serial> · Phiếu <code> · R<round> · <detail>`. The detail defaults per type (`Đã gửi, chờ Supervisor xác nhận`, `Chờ Supervisor xác nhận quá N giờ`, `Có sai khác hoặc điểm Fail cần kiểm tra lại`, …) and is replaced by the generated NG explanation when one exists.
- **Target** — a navigation hint only: `approval` for the two confirmation types, `ng` for NG and re-inspection, `history` otherwise. The record itself is always in `recordId`.

Because the prefix always carries PO, Serial, record code and round, a recipient can identify the unit without opening the notification.

## 3. Deduplication: the event key

```text
eventKey = "<type>:<sourceId>:<recipientId>:R<round>"
```

`sourceId` is the NG case for NG events and the inspection for confirmation events. The key is the primary defence against duplicate work items: the same event, for the same recipient, in the same round, can only exist once. It is stored in `bvnv2_notification.bvnv2_eventkey` as an **alternate key**, and every insertion path filters against existing keys before writing (`pushNotifications`, `src/store.tsx:984`).

The round is part of the key on purpose: each re-inspection round is a genuinely new task and must notify again.

## 4. Lifecycle

A notification has three states, derived from two timestamps rather than stored as a status:

| State | Condition | Meaning |
| --- | --- | --- |
| Unread | no `readAt` | Bell counts it |
| Read | `readAt` set | Seen, still outstanding |
| Resolved | `resolvedAt` set | The underlying work is done; kept for audit |

Resolution happens automatically, not by the user tidying up:

- When a Supervisor signs, every confirmation notification for that record is marked read **and** resolved (`resolveInspectionApprovalNotifications`).
- When a record is voided, its unresolved notifications are resolved at the same moment.
- When an Administrator transfers a pending record, the outgoing Supervisor's request is resolved and a fresh one is created for the new approver.

Recipients only ever see their own rows: the store filters notifications by `recipientId` before exposing them (`src/store.tsx:1010`). The list is capped at 200 rows.

## 5. Emission and escalation

```mermaid
sequenceDiagram
  autonumber
  actor Inspector
  participant Store
  participant Notify
  participant Supervisor
  participant Clock as Scheduled check
  Inspector->>Store: submit signed record
  Store->>Notify: SupervisorConfirmationRequested
  Notify-->>Supervisor: bell item, warning
  loop every state change
    Clock->>Store: deriveOverdueNotifications(inspections, config)
    alt still unconfirmed after N hours
      Store->>Notify: SupervisorConfirmationOverdue (once per record and recipient)
      Notify-->>Supervisor: bell item, critical
    end
  end
  Supervisor->>Store: sign confirmation
  Store->>Notify: mark request and overdue read + resolved
```

In the mockup the escalation check runs as an effect whenever inspections or the escalation setting change (`src/store.tsx:958`). In Power Platform it becomes a **scheduled Power Automate flow** running the same predicate: signed by the inspector, an approver assigned, not yet countersigned, status not `ShipmentOK`/`Voided`/`Cancelled`, and older than `bvnv2_approvalescalationhours`.

## 6. NG notifications

`NgOpened` is emitted from `reconcileSubmittedPair` only when the non-conformity is confirmed **and** both Supervisors have signed. That ordering is the rule the whole workflow rests on: the system records the internal conclusion as soon as both inspections are in, but it does not create work for anyone until both confirmations exist.

Recipients are the distinct set of: the Operator, the QA, the Operator's Supervisor and the QA's Supervisor. The message body carries the generated NG description, prefixed with `Tái kiểm R<n>:` from round 2 onwards.

## 7. Migration of stored notifications

`normalizeNotifications()` rebuilds every stored row on load, which serves both legacy data and integrity:

| Legacy value | Mapped to |
| --- | --- |
| `ApprovalRequested` | `SupervisorConfirmationRequested` |
| `Overdue` with target `approval` | `SupervisorConfirmationOverdue` |
| `Rejected` | `ReinspectionRequested` |
| `ShipmentOK` | dropped — not a bell item |

Rows are also discarded when they no longer describe reality: the referenced inspection is gone, the record was never signed, it is now cancelled, voided or shipped, or the recipient is no longer the record's approver. Survivors are rebuilt through `createWorkflowNotification` so their title, message and target follow the current format, then collapsed by event key with the read and resolved timestamps merged, keeping the newest row.

The practical effect: an approver reassignment or a voided record cannot leave a stale work item in someone's bell.

## 8. Power Platform implementation notes

| Concern | Implementation |
| --- | --- |
| Storage | `bvnv2_notification`, one row per recipient |
| Deduplication | Alternate key on `bvnv2_eventkey`; upsert instead of create |
| Polymorphic target | Two explicit lookups, `bvnv2_inspectionid` and `bvnv2_ngcaseid`; `bvnv2_target` only selects the screen to navigate to |
| Emission | Plug-in or flow on submit, on supervisor signature and on NG transition — same predicates as `reconcileSubmittedPair` |
| Escalation | Scheduled flow implementing `deriveOverdueNotifications` |
| Resolution | Plug-in on supervisor signature, void and approver transfer |
| Bell count | Rows for the current user with no `bvnv2_readat` |
| Retention | Never delete; resolved rows stay for audit |
