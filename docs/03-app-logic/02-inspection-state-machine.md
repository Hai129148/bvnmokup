# App Logic — Inspection State Machine

## 1. The seven statuses

An inspection record is one role's inspection of one unit in one round. Its status is a single value from `InspectionStatus` (`src/types.ts:8`).

| Status | Meaning | Who can still act |
| --- | --- | --- |
| `Draft` | Being filled in. Visible only to its owner. Holds the business key and, for QA, a sampling slot | Owner: edit, submit, cancel |
| `Cancelled` | The owner abandoned the draft. Photos and signatures deleted, key released | Nobody |
| `Voided` | A submitted record was invalidated. **Evidence kept**, operational slot released | Nobody |
| `Submitted` | Signed by the inspector, waiting for the counterpart record of the same round | Assigned Supervisor: confirm |
| `PendingSupervisorConfirmation` | The pair has been compared; one or both Supervisor signatures are missing | Assigned Supervisors: confirm |
| `CrossCheckFailed` | Both Supervisors have signed and the pair is non-conforming | Inspectors: open the next round from the NG case |
| `ShipmentOK` | Terminal. Identical results, all Pass, both confirmations | Nobody |

## 2. State diagram

```mermaid
stateDiagram-v2
  [*] --> Draft: create
  Draft --> Draft: autosave
  Draft --> Cancelled: cancel (owner)
  Draft --> Submitted: sign and submit
  Submitted --> Voided: void (before signatures)
  Submitted --> PendingSupervisorConfirmation: pair compared
  PendingSupervisorConfirmation --> Voided: void (before signatures)
  PendingSupervisorConfirmation --> PendingSupervisorConfirmation: first signature
  PendingSupervisorConfirmation --> ShipmentOK: both signed, all Pass
  PendingSupervisorConfirmation --> CrossCheckFailed: both signed, NG
  CrossCheckFailed --> CrossCheckFailed: next round is new records
  Cancelled --> [*]
  Voided --> [*]
  ShipmentOK --> [*]
```

A record never leaves `CrossCheckFailed`: the next round is a **new pair of records**, and the failed round stays exactly as it was submitted.

## 3. Transitions in detail

| Transition | Operation | Preconditions | Side effects |
| --- | --- | --- | --- |
| create to `Draft` | `createInspection`, `createQaInspection` | Correct role; order session snapshot matches; PO consistent; counterpart agrees on product type, Part No. and template; business key free; Operator within PO quantity; QA sampling enabled | Reserves the key; creates or resumes the order session |
| `Draft` to `Draft` | `saveInspection` | Still a draft, owned by the caller, session and PO consistency hold | Archives evidence removed from a previously submitted record; updates `updatedAt` |
| `Draft` to `Cancelled` | `cancelDraft` | Owner only, still a draft | Deletes unsent photos and signatures; releases the key and the sampling slot; refreshes order progress |
| `Draft` to `Submitted` | `submitInspection`, `completeQa` | Storage healthy; caller is the owner with the matching role; no duplicate key; PO quantity not exceeded; `validateResults` clean; signature present; active Supervisor assigned | Sets `signedAt`, `signedBy`, `approverId`; notifies the Supervisor; runs the cross-check if the counterpart is already submitted |
| `Submitted` or `PendingSupervisorConfirmation` to `Voided` | `voidInspection` | Owner only; reason required; refused once either Supervisor of the pair has signed | Keeps all evidence; resolves the record's notifications; drops a `PendingSignatures` NG case that referenced it; releases the operational slot |
| to `PendingSupervisorConfirmation` | automatic, in `reconcileSubmittedPair` | Both records of the round submitted | Links the pair; stamps the cross-check time once; creates or updates the NG case |
| to `ShipmentOK` | automatic | Both signed, both confirmed, conforming, all Pass | Closes the NG case with the resolving round and records |
| to `CrossCheckFailed` | automatic | Both signed, both confirmed, non-conforming | NG case becomes `Open`; notifies all four parties |

## 4. Cancelled versus Voided

The distinction is often the first thing a reader gets wrong, and it matters for audit.

| | `Cancelled` | `Voided` |
| --- | --- | --- |
| Applies to | A draft | A submitted record |
| Evidence | Deleted — it was never submitted | **Kept** — it was submitted and must remain explicable |
| Business key | Released | Released |
| Allowed until | Any time, by the owner | Only before either Supervisor of the pair has signed |
| Reason required | No (a default is recorded) | Yes |
| NG effect | None | A `PendingSignatures` case referencing it is dropped |

Both are released from the Dataverse alternate key by the `|VOID:<id>` suffix on `bvnv2_inspectionuniquekey`, which keeps the audit row while freeing the business key.

## 5. Draft reservation

A draft holds two things:

1. **The business key** `PO + Serial + Kind + Round`, so nobody else can create the same record;
2. **For QA, a slot against the sampling target**, so the same unit is not counted twice.

They are held until the owner cancels. There is **no time-based expiry** — an earlier version of the model had one and it was removed, with the migration converting the old `DraftExpired` status back to `Draft`. A draft disappearing under an inspector who is halfway through a unit is worse than a slot held too long.

Cancellation releases both immediately, in the same operation that deletes the unsent photos.

## 6. Statuses of a pair

Both records of a round move together once they have been compared, which is what makes the pair the real unit of work:

```mermaid
sequenceDiagram
  autonumber
  participant OpRec as Operator record
  participant Store
  participant QaRec as QA record
  OpRec->>Store: submitted (status Submitted)
  Note over Store: waiting for the counterpart
  QaRec->>Store: submitted (status Submitted)
  Store->>Store: reconcileSubmittedPair
  Store->>OpRec: PendingSupervisorConfirmation
  Store->>QaRec: PendingSupervisorConfirmation
  Note over Store: conclusion recorded, NG case Pending Signatures if non-conforming
  Store->>Store: first Supervisor signs — statuses unchanged
  Store->>Store: second Supervisor signs
  alt conforming and all Pass
    Store->>OpRec: ShipmentOK
    Store->>QaRec: ShipmentOK
  else non-conforming
    Store->>OpRec: CrossCheckFailed
    Store->>QaRec: CrossCheckFailed
  end
```

A record whose counterpart never arrives stays `Submitted` indefinitely. That is intentional: it is visible as an incomplete order, and it is the reason the sampling progress figures show reserved as well as completed serials.

## 7. Rounds

The round number is part of the record's identity, and every round is a full pair:

- round 1 is created from an order session;
- round *n+1* is created from an open NG case, only when the previous round's two records were both confirmed;
- the new round number is `max(previous operator round, previous QA round) + 1`, so both records of a round always share it;
- creating a round 2 draft does **not** change the quality conclusion of round 1 — reporting keeps the last *completed* round until the new one is itself complete;
- previous rounds are immutable.

## 8. Status labels in the interface

Labels come from `statusLabel` (`src/App.tsx:106`) and describe the record's position in the workflow rather than restating the status name:

| Status | Vietnamese label used on screen |
| --- | --- |
| `Draft` | Bản nháp |
| `Cancelled` | Đã hủy |
| `Voided` | Đã vô hiệu |
| `Submitted` | Chờ đối ứng — waiting for the counterpart record |
| `CrossCheckFailed` | NG đang mở |
| `PendingSupervisorConfirmation` | Đã đối chiếu · Chờ Supervisor |
| `ShipmentOK` | Shipment OK |

The interface also renders a workflow indicator beside the status showing which of the two inspector signatures and which of the two Supervisor confirmations exist, because "pending confirmation" alone does not tell an inspector who is being waited on.
