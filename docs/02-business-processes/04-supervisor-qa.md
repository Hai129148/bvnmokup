# Business Process — Supervisor QA

## 1. Role in one paragraph

The Supervisor QA confirms, by pressing the confirm button in the app, that **their own QA Inspector actually performed** the inspection recorded in a submitted QA record. Like the Supervisor Operator, this attests to the work having been done by that person — it is not an approval of the product, and it never extends to Operator records.

## 2. Why this is a separate role

Supervisor Operator and Supervisor QA are two distinct roles rather than one role with two scopes. The reason is the same one that makes the whole process work: the confirmation certifies that a specific inspector did the work, so it has to come from that inspector's own line management. Production supervision confirms production inspection; quality supervision confirms quality inspection.

BRD §3 exists precisely so the two confirmations can be applied independently. Each is a button press in the app recording identity and timestamp (FR-08, FR-15).

Consequences:

- Neither Supervisor can confirm the other's records, and neither appears in the other's queue.
- A unit's outcome needs **both** confirmations, from two different people in two different reporting lines.
- Locking or reassigning one Supervisor does not affect the other's queue.

## 3. Scope

A Supervisor QA sees and confirms only records that satisfy all of:

- the record is of kind **QA**;
- the record's approver is **this** Supervisor;
- the QA Inspector has already signed and submitted it.

Drafts are never visible, and Operator records never appear. The same rule drives the dashboard, the queue, history, NG visibility and reports.

## 4. Swimlane — confirming a QA record

```mermaid
flowchart TB
  subgraph QA[QA Inspector]
    A1[Confirms and submits]
  end
  subgraph SYS[System]
    B1[Assign the approver]
    B2[Notify Supervisor]
    B3{Overdue?}
    B4[Overdue alert]
    B5{Operator record in?}
    B6[Cross-check]
    B7{Sup. Operator confirmed too?}
    B8[Shipment OK or NG]
  end
  subgraph SUPQA[Supervisor QA]
    C1[Open the queue]
    C2[Review evidence]
    C3[Press confirm]
  end
  A1 --> B1 --> B2 --> C1
  B2 --> B3
  B3 -- yes --> B4 --> C1
  C1 --> C2 --> C3 --> B5
  B5 -- yes --> B6 --> B7
  B5 -- no --> B7
  B7 -- not yet --> C1
  B7 -- yes --> B8
```

## 5. Sequence — the second confirmation completing a unit

The sequence below shows the common case where the Supervisor QA confirms last, which is the moment the unit's outcome becomes visible to everyone.

```mermaid
sequenceDiagram
  autonumber
  actor SupQa as Supervisor QA
  participant UI
  participant Store
  participant Rules
  participant Data
  participant Notify
  actor Others as Operator, QA and Supervisor Operator
  SupQa->>UI: open the QA record and press confirm
  UI->>Store: signSupervisor(qaRecordId, signerId)
  Store->>Rules: canSupervisorSign — kind QA, assigned to this signer, submitted, not yet confirmed
  alt refused
    Store-->>UI: message, nothing written
  else allowed
    Store->>Data: supervisorSignedAt, approverId
    Store->>Rules: cross-check the Operator and QA pair of this round
    alt identical, all Pass, and both Supervisors confirmed
      Store->>Data: unit becomes Shipment OK
      Store->>Data: close the NG case of the previous round if there was one
    else non-conforming and both Supervisors confirmed
      Store->>Data: NG case becomes Open
      Store->>Notify: NG opened
      Notify-->>Others: re-inspection is now actionable
    end
    Store->>Notify: mark the confirmation request read and resolved
    Store-->>UI: success
  end
```

## 6. Rules met in practice

| Situation | What happens |
| --- | --- |
| An Operator record appears in the queue | It cannot — the queue is filtered to QA records assigned to this Supervisor |
| Confirming a record assigned to another Supervisor QA | Refused: `Phiếu này được phân công cho Supervisor khác.` |
| Confirming on behalf of someone else | Refused |
| The QA record is unsubmitted, already confirmed, cancelled, voided or shipped | Refused |
| Dialog dismissed without confirming | Nothing is written |
| Storage error present | Signing is blocked |
| The QA record recorded failures | Confirming does not change the verdict; it makes the conclusion actionable once both signatures exist |
| Beyond the escalation threshold, 8 hours by default | A critical overdue notification is raised |
| Absence | An Administrator transfers the pending QA records to another **Supervisor QA**, with a reason and an audit row |
| Pending records outstanding | The Supervisor cannot be locked or have their role changed until they are transferred |

## 7. Relationship to the QA sampling target

The Supervisor QA does not set or police the sampling rate — that is the Administrator's configuration and the QA Inspector's execution. What the Supervisor QA sees on the dashboard is the consequence: orders whose QA records are submitted but unconfirmed, and orders where the sample is incomplete.

QA is allowed to inspect more units than the minimum. Over-sampling is never a quality problem and needs no supervisory action.

## 8. What the Supervisor QA sees

| Screen | Contents |
| --- | --- |
| Dashboard | QA records awaiting their confirmation, overdue items, NG cases in their scope |
| Confirmations | The confirmation queue: submitted QA records assigned to them |
| Notifications | Confirmation requests, overdue warnings, NG openings |
| History | QA records they have confirmed, read-only, with CSV export |

As with the Supervisor Operator, there is no NG menu, no ability to edit inspection content, and no access to templates, users or configuration.
