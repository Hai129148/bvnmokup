# Business Process — Operator

## 1. Role in one paragraph

The Operator inspects **every unit** of a Production Order against the active checklist for its product type, records a Pass or Fail for each point with evidence for every failure, photographs the finished product, signs and submits. The Operator never sees QA's answers and never approves anything: the record is a statement of what this person observed on this unit.

## 2. Responsibilities and boundaries

| Does | Does not |
| --- | --- |
| Inspect every unit of the order, up to the PO quantity | Exceed the PO quantity |
| Record Pass or Fail on every required point | Leave a point unanswered on submission |
| Write a note and attach at least one photo for every Fail | Report a failure without evidence |
| Take at least one overall photo of the product | Submit without an overall photo |
| Confirm personally and submit | Confirm for anyone else, or edit after submitting |
| Cancel their own draft when it was started in error | See or influence the QA record |
| Perform a full re-inspection round after repair | Edit a previous round |

## 3. Entry points

| Situation | Where the Operator starts |
| --- | --- |
| A new order | Inspection screen, choose product type, then a new order |
| An order already in progress | Inspection screen, choose the order to continue |
| A draft left open | Dashboard or History, reopen the draft |
| A re-inspection after repair | Dashboard or History task, opened from the NG case |

## 4. Swimlane — opening a unit

```mermaid
flowchart TB
  subgraph OP[Operator]
    A1[Choose product type]
    A2[Order: continue or new]
    A3[Enter or scan Serial]
    A4[Start the checklist]
  end
  subgraph SYS[System]
    B1{PO already known?}
    B2[Inherit and lock header]
    B3{Serial free?}
    B4[Reserve slot, autosave]
  end
  A1 --> A2 --> B1
  B1 -- yes --> B2 --> A3
  B1 -- no --> A3
  A3 --> B3
  B3 -- taken --> A3
  B3 -- free --> B4 --> A4
```

## 5. Swimlane — inspecting and submitting

```mermaid
flowchart TB
  subgraph OP[Operator]
    A4[Answer each point]
    A5[Fail: note + photos]
    A6[Overall product photo]
    A7[Sign and submit]
    A9[Next Serial]
  end
  subgraph SYS[System]
    B5{Complete with evidence?}
    B6[Lock record, Submitted]
    B7[Notify Supervisor]
    B8[Keep order session open]
  end
  subgraph SUP[Supervisor Operator]
    C1[Confirmation request]
  end
  A4 -- Fail --> A5 --> A4
  A4 -- all answered --> A6 --> A7 --> B5
  B5 -- incomplete --> A4
  B5 -- complete --> B6 --> B7 --> C1
  B6 --> B8 --> A9 --> A4
```

## 6. Sequence — submitting a record

```mermaid
sequenceDiagram
  autonumber
  actor Operator
  participant UI
  participant Store
  participant Rules
  participant Data
  participant Notify
  Operator->>UI: complete the checklist and sign
  UI->>Store: submitInspection(record, signer)
  Store->>Store: still a Draft, owned by this Operator, storage healthy
  Store->>Rules: validateInspectionOrderSession, unique key, PO quantity
  Store->>Rules: validateResults(points, photo limits, overall photo)
  alt any rule rejects
    Rules-->>Store: first message
    Store-->>UI: message shown, nothing written
  else all rules pass
    Store->>Rules: findAssignedSupervisor(operator)
    alt no active Supervisor Operator
      Store-->>UI: "chưa được gán Supervisor đang hoạt động"
    else supervisor found
      Store->>Data: status Submitted, signedAt, approverId
      Store->>Rules: findInspectionCounterpart (QA record of this round)
      opt QA record already submitted
        Store->>Rules: cross-check the pair
        Store->>Data: record the conclusion, create or update the NG case
      end
      Store->>Notify: confirmation requested to the Supervisor
      Store-->>UI: success, return to Serial entry
    end
  end
```

## 7. Rules the Operator meets in practice

| Situation | What happens |
| --- | --- |
| Entering a PO that already has records | The Part No. field lists the Part Nos. already on that PO. Choosing one inherits and locks its description, customer and quantity; entering a different Part No. starts a new order line |
| Entering a Serial that already has an Operator record for this round | Refused; the Operator reopens the existing record or uses a different Serial |
| Marking a point Fail | The note field and photo area appear. Both are mandatory |
| Changing a verdict from Fail to Pass, or the reverse | The note and photos of the previous verdict are cleared, because evidence for one verdict is not evidence for the other. Pressing the same verdict again changes nothing |
| Attaching more than 3 photos to a point, or more than 6 overall | Refused; the limits are configurable by the Administrator |
| Submitting with a point unanswered | Refused, naming the point |
| Submitting without an overall photo | Refused |
| Photos still uploading or an upload failed | Submission is blocked until the queue is clear |
| Reaching the order line's quantity | No further Operator record can be submitted for that `PO + Part No.` line |
| Leaving the screen mid-inspection | The draft is autosaved and keeps its slot; nothing is lost |
| Cancelling the draft | The slot is released immediately and unsent photos are deleted. Only the owner can cancel |
| After submitting | The record is read-only. Corrections require voiding, and only before a Supervisor has signed |

## 8. Working through an order

The order session is what makes a long order practical. After submitting one unit, the Operator is returned to Serial entry with the whole header intact — the same PO, Part No., customer, quantity and checklist version — so only the Serial changes.

Several orders can be open at once. Choosing a product type leads to a list of orders in progress, from which the Operator can continue one, reopen its draft, or start a new order. Progress is tracked as completed and reserved serials against the PO quantity.

The checklist version is fixed when the order session starts. If the Administrator publishes a new version mid-order, running orders keep the version they began with; the new one applies to orders started afterwards.

## 9. Re-inspection after repair

When an NG case becomes visible, the Operator opens the re-inspection task from the Dashboard or History. The new round:

- is a **blank** record — nothing is copied from the previous round;
- covers the **entire** checklist, not only the points that failed, because a repair can disturb something that previously passed;
- inherits the product identity (PO, Serial, Part No.) but takes the **re-inspector's own** line and shift;
- requires a fresh signature and a fresh Supervisor confirmation.

The previous round is never modified. QA independently performs its own new round on the same unit.

## 10. What the Operator sees

| Screen | Contents |
| --- | --- |
| Dashboard | Own drafts, own submitted records, records awaiting confirmation, re-inspection tasks |
| Inspection | Product type, order selection, Serial entry, the checklist editor |
| History | Own Operator records only, read-only, searchable and filterable |

Drafts are visible only to their owner. The Operator has no access to QA records, to other Operators' records, to reports or to any administrative screen.
