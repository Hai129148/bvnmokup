# Business Process Overview

## 1. The problem this process solves

A finished gearbox, motor or gearmotor must not leave the plant unless two people, working independently, reached the same conclusion about it and that conclusion was "everything passes". Agreement alone is not enough — two people can agree that a unit is defective — and a single inspector's verdict is not enough either, because a missed defect reaching a customer is expensive.

The process therefore produces a decision from **two independent inspections plus an automatic comparison**, and it keeps the accountability for *doing the work* separate from the verdict on *the product*.

## 2. The six personas

| Persona | Contribution | Does not do |
| --- | --- | --- |
| Operator | Inspects every unit of the Production Order at the line | Judge QA's record; approve anything |
| QA Inspector | Independently inspects a sample of the same order | See the Operator's answers before submitting |
| Supervisor Operator | Confirms that their Operator performed the inspection | Approve product quality; confirm QA records |
| Supervisor QA | Confirms that their QA Inspector performed the inspection | Approve product quality; confirm Operator records |
| Quality Manager | Audits results, analyses trends, exports reports | Confirm, edit templates, or handle NG cases |
| Administrator | Maintains checklists, users, lines, shifts, configuration | See inspection data at all |

The clearest way to understand the design is this: **a Supervisor confirmation certifies that a person did the work, not that the product is good.** The product verdict comes from the machine comparison of two inspections. Separating the two makes it impossible for line pressure on a Supervisor to turn into a passed unit.

Confirming is pressing a button in the app, which records who confirmed and when (FR-08, FR-15). It is not a drawn or captured signature.

## 3. End-to-end value stream

```mermaid
flowchart TB
  subgraph ADM[Administrator]
    A1[Publish checklist]
    A2[Configure sampling]
  end
  subgraph OP[Operator]
    B1[Start an order]
    B2[Inspect all units]
    B3[Photo, confirm, submit]
  end
  subgraph QA[QA Inspector]
    C1[Take a sample]
    C2[Inspect independently]
    C3[Photo, confirm, submit]
  end
  subgraph SYS[System]
    D1{Both records in?}
    D2[Cross-check]
    D3[Conclusion]
  end
  subgraph SUP[Supervisors]
    E1[Confirm own record]
  end
  subgraph OUT[Outcome]
    F1[Shipment OK]
    F2[NG case visible]
    F3[Repair, retest]
  end
  subgraph QM[Quality Manager]
    G1[Audit, report]
  end
  A1 --> B1
  A1 --> C1
  A2 --> C1
  B1 --> B2 --> B3 --> D1
  C1 --> C2 --> C3 --> D1
  D1 -- yes --> D2 --> D3 --> E1
  E1 -- conforming --> F1
  E1 -- non-conforming --> F2
  F2 --> F3
  F3 --> B2
  F3 --> C2
  F1 --> G1
  F2 --> G1
```

## 4. The end-to-end sequence

```mermaid
sequenceDiagram
  autonumber
  actor Operator
  actor QAI as QA Inspector
  participant Store
  participant Rules
  participant Notify
  actor SupOp as Supervisor Operator
  actor SupQa as Supervisor QA
  Operator->>Store: submit confirmed Operator record
  Store->>Notify: confirmation requested -> Supervisor Operator
  QAI->>Store: submit confirmed QA record (order irrelevant)
  Store->>Rules: both records of this round present?
  Rules->>Rules: compare point by point, then check for any Fail
  Rules-->>Store: conforming or non-conforming, recorded immediately
  Store->>Notify: confirmation requested -> Supervisor QA
  SupOp->>Store: confirm the Operator record
  SupQa->>Store: confirm the QA record
  alt conforming and all Pass
    Store->>Store: unit becomes Shipment OK
  else non-conforming
    Store->>Store: NG case becomes Open
    Store->>Notify: NG opened -> Operator, QA and both Supervisors
    Operator->>Store: round n+1 record after repair
    QAI->>Store: round n+1 record after repair
  end
```

## 5. The rules that shape the process

| Rule | Why it exists |
| --- | --- |
| The two inspections are independent, and neither waits for the other | Sequential inspection invites anchoring on the first verdict |
| Cross-check runs as soon as both records are submitted, not after confirmation | The quality conclusion is a fact about the product; it must not wait on availability of a manager |
| An NG case is invisible until both Supervisors have confirmed | Prevents re-inspection starting on a conclusion that has not been vouched for |
| An NG case is opened on disagreement **or** on any failure | Two people agreeing that a unit is defective is still a defective unit |
| Shipment OK needs identical records, all Pass, and both confirmations | Four conditions, all necessary |
| A re-inspection re-checks the entire checklist | A repair can disturb something that previously passed |
| Previous rounds are never edited | The history of the unit stays intact |
| Every failure needs a written note and a photograph | A defect claim without evidence cannot be acted on downstream |
| Every submission needs an overall product photo | Establishes the state of the physical unit at inspection time |
| A Production Order may carry several Part Nos. | `PO + Part No.` is the order line; the quantity, Operator progress and QA sampling target all belong to the line (FR-10) |
| Drafts hold their slot until the owner cancels | Prevents two people silently inspecting the same serial |

## 6. Where each persona acts

| Stage | Operator | QA | Sup. Op | Sup. QA | QM | Admin |
| --- | --- | --- | --- | --- | --- | --- |
| Publish checklist version | | | | | | X |
| Configure sampling and limits | | | | | | X |
| Start or resume an order | X | X | | | | |
| Inspect a unit | X | X | | | | |
| Confirm and submit | X | X | | | | |
| Cross-check | *automatic* | | | | | |
| Confirm the inspector's work | | | X | X | | |
| NG becomes visible | X | X | X | X | X | |
| Re-inspect after repair | X | X | | | | |
| Audit and report | | | X | X | X | |

## 7. Timing and escalation

The only time-based rule in the process is the confirmation escalation: a record still unconfirmed **8 hours** after its inspector signed raises a critical notification to the assigned Supervisor. The threshold is configurable.

Everything else is event-driven. In particular, drafts do **not** expire: a reserved serial stays reserved until its owner cancels it, at which moment the slot and any unsent photos are released immediately. There is no automatic clean-up, because a draft silently disappearing under a working inspector is worse than a slot held too long.

## 8. Per-persona documents

| Document | Persona |
| --- | --- |
| `01-operator.md` | Operator |
| `02-qa.md` | QA Inspector |
| `03-supervisor-operator.md` | Supervisor Operator |
| `04-supervisor-qa.md` | Supervisor QA |
| `05-quality-manager.md` | Quality Manager |
| `06-admin.md` | Administrator |
| `07-crosscheck-ng-reinspection.md` | The shared flow that spans all of them |
