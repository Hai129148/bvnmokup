# App Logic — Administration, Configuration and Catalogues

The Administration screen covers users, production lines, shifts, application configuration, and the transfer of records waiting on an absent Supervisor. Every operation follows the same shape: validate referential integrity and lifecycle first, write only if everything holds, and return a message rather than throwing.

## 1. Users

| Field | Rules |
| --- | --- |
| Employee code | Unique, case-insensitive; stored upper-cased; the sign-in identifier |
| Name | Required |
| Email | Required, unique, stored lower-cased; the notification address |
| Password | At least six characters (mockup only — replaced by Entra ID) |
| Role | One of the six |
| Supervisor | Required for Operator and QA, and must be an **active supervisor of the matching role** |
| Line, shift | Must exist and be active |
| Active | Users are locked and unlocked, never deleted |

### Lifecycle guards

```mermaid
flowchart TB
  subgraph ADM[Administrator]
    A1[Lock user or change role]
  end
  subgraph SYS[System]
    B1{Records pending signature?}
    B2[Refuse: transfer them first]
    B3{Staff still assigned?}
    B4[Refuse: reassign staff]
    B5{Line or shift inactive?}
    B6[Refuse: fix assignment]
    B7[Apply the change]
  end
  subgraph OUT[Result]
    C1[Transfer, then retry]
    C2[Locked or role changed]
  end
  A1 --> B1
  B1 -- yes --> B2 --> C1 --> A1
  B1 -- no --> B3
  B3 -- yes --> B4 --> C1
  B3 -- no --> B5
  B5 -- yes --> B6
  B5 -- no --> B7 --> C2
```

Messages:

- `Không thể khóa <id>: còn phiếu chờ xác nhận. Hãy chuyển người xác nhận trước.`
- `Không thể khóa <id>: vẫn còn nhân viên đang được phân công.`
- `Không thể kích hoạt <id>: Line hoặc Shift đã ngừng sử dụng.`
- `Cần chọn Supervisor Operator đang hoạt động.` (or Supervisor QA)

A user editing their own record stays signed in with the updated data; `changeOwnPassword` verifies the current password and enforces the same minimum length.

## 2. Transferring a pending confirmation

The one place where administration touches live workflow. It exists because a Supervisor can be absent while records wait, and because signatures cannot be delegated.

```mermaid
sequenceDiagram
  autonumber
  actor Admin as Administrator
  participant Store
  participant Rules
  participant Data
  participant Notify
  actor NewSup as Replacement Supervisor
  Admin->>Store: transferPendingApproval(recordId, newSupervisorId, reason)
  Store->>Store: caller is an Administrator, reason not empty
  Store->>Rules: validatePendingApprovalTransfer(record, replacement)
  alt refused
    Rules-->>Store: reason
    Store-->>Admin: message, nothing written
  else allowed
    Store->>Data: approverId = replacement
    Store->>Data: append an audit row — from, to, by, reason, timestamp
    Store->>Notify: resolve the outgoing request, raise a new one
    Notify-->>NewSup: confirmation requested
    Store-->>Admin: success
  end
```

Conditions: the record must be signed by its inspector and not yet countersigned; it must not be cancelled, voided or shipped; the replacement must be active and hold the **matching** supervisor role; and it must not already be the current approver.

The audit table `bvnv2_approvalassignmentaudit` is append-only, which is what allows an auditor to answer "why did someone other than the assigned Supervisor sign this record".

## 3. Lines and shifts

Both catalogues behave identically:

| Operation | Rules |
| --- | --- |
| Add | Code and name required; code unique, case-insensitive, stored upper-cased. Shifts also require start and end times |
| Edit | Same validation. **Renaming a code updates every assigned user**, and the signed-in user's own assignment if affected |
| Deactivate | Refused while any user is still assigned, listing them: `Không thể ngừng Line L03: còn N người dùng hoạt động (OP001, QA001). Hãy chuyển Line cho họ trước.` |
| Restore | Always allowed |

Nothing is deleted. Historical records keep the code they were created with, so deactivating a line never rewrites the past.

The seed data ships 12 lines (`L01`-`L12`) and 3 shifts (`S1` 06:00-14:00, `S2` 14:00-22:00, `S3` 22:00-06:00).

## 4. Configuration

One configuration object, stored as the singleton `bvnv2_appconfig` row plus three `bvnv2_samplingrule` rows.

| Setting | Default | Effect | Normalisation |
| --- | --- | --- | --- |
| QA sampling per product type | GearBox 100 %, Motor 10 %, GearMotor 100 %, all enabled | Target `ceil(quantity x rate / 100)` | Rate clamped to 0-100; a zero rate disables the rule |
| Maximum photos per point | 3 | Enforced by `validateResults` | At least 1 |
| Maximum overall photos | 6 | Enforced by `validateResults` | At least 1 |
| Template version label | `v1.2` | Display only | Defaults if empty |
| Confirmation escalation | 8 hours | Raises the overdue notification | Defaults if absent |

`updateConfig` always writes through the normaliser, so the stored configuration can never express a state the rules cannot honour — no zero photo allowance, no rate above 100, no enabled rule with a zero rate.

Two timing rules:

- A disabled product type disappears from the QA screens entirely, filtered at the product-type step rather than refused later.
- Changing a sampling rate affects **new** order sessions only. Sessions already open keep their snapshotted target, so an order in progress cannot have its goalposts moved.

## 5. Which screens the Administrator has

Templates and Administration, and nothing else. No dashboard, no history, no reports, and therefore no access to inspection data. The separation is deliberate: the person who defines what is inspected cannot see or influence what was recorded.

Two consequences that come up in practice:

- The Administrator **cannot cancel another user's draft**. A draft belongs to its owner, and only the owner releases it. There is no administrative draft-release function.
- The Administrator **cannot sign for a Supervisor**. The transfer function is the sanctioned alternative.

## 6. Dataverse notes

| Concern | Implementation |
| --- | --- |
| Users | `bvnv2_userprofile`; the password columns disappear with Entra ID |
| Supervisor link | Self-referencing lookup, validated by role |
| Lines and shifts | `bvnv2_line`, `bvnv2_shift`; `statuscode` Active 1 / Inactive 2 |
| Rename cascade | Plug-in updating assigned users, or a lookup instead of a code |
| Configuration | Singleton row enforced by an alternate key on `bvnv2_configkey` |
| Sampling rules | One row per product type, alternate key on `bvnv2_producttype` |
| Transfer audit | `bvnv2_approvalassignmentaudit`, append-only, no update or delete privilege |
| Lifecycle guards | Plug-ins, so the checks cannot be bypassed from a client |
