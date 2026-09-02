# Business Process — Supervisor Operator

## 1. Role in one paragraph

The Supervisor Operator confirms, by pressing the confirm button in the app, that **their own Operator actually performed** the inspection recorded in a submitted Operator record. This is an attestation about the work and the person, not an approval of the product. The Supervisor Operator never confirms QA records and cannot change any inspection content.

## 2. What the confirmation means

Confirming is pressing a button in the app. It records who confirmed and when; there is no drawn or captured signature (FR-08, FR-15).

| The confirmation says | The confirmation does not say |
| --- | --- |
| This record was produced by my Operator | The product is good |
| The work was actually carried out | The results are correct |
| I take responsibility for the inspection having happened | I approve shipment |

The product verdict is produced by the automatic cross-check of the Operator and QA records. Keeping the two apart is deliberate: it means line pressure on a Supervisor cannot turn into a passed unit, and the confirmation can be given quickly without anyone re-doing the inspection.

## 3. Scope

A Supervisor Operator sees and confirms only records that satisfy all of:

- the record is of kind **Operator**;
- the record's approver is **this** Supervisor;
- the inspector has already signed and submitted it.

Drafts are never visible. QA records are never visible in the confirmation queue. The same scope rule drives the dashboard, the queue, history, NG visibility and reports, so no two screens can show different counts.

## 4. Swimlane — confirming a record

```mermaid
flowchart TB
  subgraph OP[Operator]
    A1[Confirms and submits]
  end
  subgraph SYS[System]
    B1[Assign the approver]
    B2[Notify Supervisor]
    B3{Overdue?}
    B4[Overdue alert]
    B5{QA record in?}
    B6[Cross-check]
    B7{Both Supervisors confirmed?}
    B8[Shipment OK or NG]
  end
  subgraph SUP[Supervisor Operator]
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

## 5. Sequence — confirming

```mermaid
sequenceDiagram
  autonumber
  actor SupOp as Supervisor Operator
  participant UI
  participant Store
  participant Rules
  participant Data
  participant Notify
  SupOp->>UI: open the record and press confirm
  UI->>Store: signSupervisor(recordId, signerId)
  Store->>Store: storage healthy, signer is the signed-in user
  Store->>Rules: canSupervisorSign(record, signer)
  alt not submitted, already confirmed, or assigned elsewhere
    Rules-->>Store: refuse
    Store-->>UI: message, nothing written
  else allowed
    Store->>Data: supervisorSignedAt, approverId
    Store->>Rules: findInspectionCounterpart
    opt counterpart submitted
      Store->>Rules: cross-check the pair
      alt conforming, all Pass, and both Supervisors confirmed
        Store->>Data: unit becomes Shipment OK, close any NG case
      else non-conforming and both Supervisors confirmed
        Store->>Data: NG case becomes Open
        Store->>Notify: NG opened to Operator, QA and both Supervisors
      else the other Supervisor has not confirmed yet
        Store->>Data: keep the conclusion internal
      end
    end
    Store->>Notify: mark the confirmation request read and resolved
    Store-->>UI: success
  end
```

## 6. Rules met in practice

| Situation | What happens |
| --- | --- |
| A QA record appears in the queue | It cannot — the queue is filtered to Operator records assigned to this Supervisor |
| Attempting to confirm a record assigned to another Supervisor | Refused: `Phiếu này được phân công cho Supervisor khác.` |
| Attempting to confirm as someone else | Refused: `Bạn không thể ký thay Supervisor khác.` |
| Confirming an unsubmitted record | Refused: the inspector has not submitted |
| Confirming twice | Refused: already confirmed |
| Confirming without opening the dialog | Not possible — the confirm action is the dialog's only button |
| Storage error present | Confirming is blocked, because an unstored confirmation must not be treated as given |
| The Operator record was non-conforming | Confirming does not change the verdict; it only makes the conclusion actionable once the other Supervisor has also signed |
| A record waits longer than the escalation threshold, 8 hours by default | A critical overdue notification is raised |
| The Supervisor is absent | An Administrator transfers the pending records to another Supervisor Operator, with a reason; an audit row is written and the notification moves |
| The Supervisor has pending records | They cannot be locked or have their role changed until the records are transferred |

## 7. Why both Supervisors matter

An NG case remains invisible to everyone until **both** the Supervisor Operator and the Supervisor QA have signed the records of that round. The system has already recorded its internal conclusion; what waits is the point at which the conclusion becomes work for other people.

This prevents a re-inspection from starting on a conclusion drawn from records nobody has vouched for. It also means an unconfirmed record on either side delays the outcome for the unit, which is exactly what the overdue escalation exists to surface.

## 8. What the Supervisor Operator sees

| Screen | Contents |
| --- | --- |
| Dashboard | Records awaiting their confirmation, overdue items, NG cases in their scope, throughput |
| Confirmations | The confirmation queue: submitted Operator records assigned to them |
| Notifications | Confirmation requests, overdue warnings, NG openings |
| History | Operator records they have confirmed, read-only, with CSV export |

There is no NG menu: NG cases are followed through the dashboard, notifications and history. The Supervisor cannot edit inspection content, create records, or manage templates, users or configuration.
