# Business Process — Cross-Check, NG and Re-Inspection

This is the core of the system and the only process that spans every operational persona. It answers three questions: when is a unit compared, when does a disagreement or defect become work for someone, and how does a unit reach Shipment OK.

## 1. The three moments

The process has three distinct moments, and keeping them separate is what makes it robust.

| Moment | Trigger | Effect |
| --- | --- | --- |
| **Comparison** | Both records of a round have been submitted | The system compares them and records its conclusion immediately |
| **Publication** | Both Supervisors have confirmed their inspector's record | The conclusion becomes visible and actionable: Shipment OK, or an NG case people can act on |
| **Resolution** | A later round is completed and confirmed with no non-conformity | The NG case closes and the unit becomes Shipment OK |

The comparison does not wait for a Supervisor, because the quality of the product is a fact established by the two inspections. The publication does wait, because starting a re-inspection on records nobody has vouched for wastes the shop floor's time.

## 2. When a pair is compared

Two records form a pair when they have **different kinds**, the **same** normalised Production Order, the **same** normalised Serial and the **same** round, and neither is cancelled or voided. Who created or submitted first is irrelevant.

The comparison is by **point code**, not by point number, so reordering points in a template version cannot manufacture a false difference.

## 3. What counts as non-conformity

A pair is non-conforming when **any** of the following is true:

1. the two records used different checklist template versions;
2. they contain a different number of points;
3. any point has different results;
4. either record contains any `Fail`.

Points 1 and 2 are structural: if the two people did not answer the same questions, the comparison is meaningless, even if every answer happens to be `Pass`. Point 4 is the one most often missed in discussion: **two inspectors agreeing that a unit is defective is still a defective unit.**

| Case | Outcome recorded |
| --- | --- |
| Results differ | `Mismatch` |
| Results agree and something failed | `ProductFail` |
| Results differ **and** both agree on other failures | `MismatchAndFail` |
| Results identical, everything passes | Conforming |

The generated NG description names the differing points with both verdicts, and lists separately the points where both sides recorded a failure. A differing point is reported as a difference, not counted twice as a shared failure.

## 4. Swimlane — one full cycle from R1 to Shipment OK

```mermaid
flowchart TB
  subgraph OP[Operator]
    A1[R1 submitted]
    A2[Repair on the line]
    A3[R2: full checklist]
  end
  subgraph QA[QA Inspector]
    B1[R1 submitted]
    B2[R2: full checklist]
  end
  subgraph SYS[System]
    C1{Both R1 records in?}
    C2[Compare, check Fails]
    C3[NG pending signatures]
    C4{Both signed?}
    C5{All Pass?}
    C6[Shipment OK]
    C7[NG Open, visible]
    C8[Compare the R2 pair]
    C9[Close NG, Shipment OK]
  end
  subgraph SUP[Supervisors]
    D1[Confirm R1 record]
    D2[Confirm R2 record]
  end
  A1 --> C1
  B1 --> C1
  C1 -- yes --> C2 --> C3 --> D1 --> C4
  C4 -- not yet --> D1
  C4 -- yes --> C5
  C5 -- yes --> C6
  C5 -- no --> C7
  C7 --> A2 --> A3 --> C8
  C7 --> B2 --> C8
  C8 --> D2 --> C9
```

## 5. Sequence — the second submission triggering the comparison

```mermaid
sequenceDiagram
  autonumber
  actor Second as Second inspector to submit
  participant Store
  participant Rules
  participant Data
  participant Notify
  actor SupA as First Supervisor
  actor SupB as Second Supervisor
  Second->>Store: submit the signed record
  Store->>Rules: findInspectionCounterpart — same PO, Serial and round, other kind
  alt counterpart not submitted yet
    Store->>Data: status Submitted, wait for the pair
  else counterpart already submitted
    Store->>Rules: hasCrossCheckNonConformity(operator, qa)
    Rules-->>Store: conforming or non-conforming, with the differing points
    Store->>Data: link the pair, stamp the cross-check time once and immutably
    Store->>Data: both records to Pending Supervisor Confirmation
    opt non-conforming
      Store->>Data: create or update the NG case, status Pending Signatures
      Note over Store,Data: not yet visible to Operator, QA or Supervisors
    end
  end
  SupA->>Store: confirm their record
  SupB->>Store: confirm their record
  Store->>Rules: re-evaluate the pair now that both signatures exist
  alt conforming and all Pass
    Store->>Data: unit becomes Shipment OK, closing a previous-round NG case if any
  else non-conforming
    Store->>Data: NG case becomes Open
    Store->>Notify: NG opened to the Operator, the QA and both Supervisors
  end
```

## 6. Why the NG case is hidden until both signatures exist

An NG case in `PendingSignatures` is invisible to the Operator, the QA Inspector and both Supervisors. Only the Quality Manager and the Administrator can see that the internal conclusion exists.

| Reason | Effect |
| --- | --- |
| A re-inspection is expensive | It should not start on a conclusion nobody has vouched for |
| Confirmation is about the work | If an inspection turns out not to have been performed as recorded, the conclusion needs re-examining before anyone acts |
| One accountable moment | Everyone learns of the NG at the same time, through the same notification |

The cross-check timestamp is stamped once, when the pair was compared, and never rewritten by a later signature — so the audit trail records when the system knew, not when people acted on it.

## 7. Re-inspection rounds

When an NG case is open, both roles create a new round. The rules:

| Rule | Reason |
| --- | --- |
| A new round can only be opened from an `Open` case whose Operator **and** QA records were both confirmed | Prevents skipping the publication moment; enforced in the service layer, not only in the UI |
| The new record is blank | A re-inspection is an independent observation, not an edit of the previous one |
| The **whole** checklist is re-inspected | A repair can disturb a point that previously passed |
| The product identity is inherited; line and shift are the re-inspector's own | The unit is the same; the work is being done by someone, somewhere, now |
| Previous rounds are never modified | The unit's history stays intact |
| Both roles must produce a record, and both Supervisors must confirm again | The same evidence standard applies to every round |
| The round number is the previous maximum plus one, shared by both records | Pairing works identically to round 1 |

Notifications carry the round, so each round produces its own work items and cannot be confused with the previous one.

## 8. Closing a case and reaching Shipment OK

An NG case is closed when a later round is complete, confirmed by both Supervisors, and conforming with everything passing. At that moment the unit becomes `ShipmentOK` and the case records which round and which two records resolved it.

Shipment OK requires all four conditions simultaneously:

1. both records of the round are signed by their inspectors;
2. both are confirmed by the corresponding Supervisor;
3. the two records are identical, point by point and structurally;
4. no point has a `Fail`.

If the new round is again non-conforming, the case stays open, the round counter advances, and the cycle repeats.

## 9. Worked example from the demo data

`PO-GB-2026-308`, serial `GBX-260819-108`:

| Step | What happened |
| --- | --- |
| R1 Operator | All points `Pass`, signed and submitted |
| R1 QA | Point 11 recorded as `Fail`, signed and submitted |
| Comparison | Difference at point 11 plus a recorded failure — outcome `MismatchAndFail`; case created as `PendingSignatures` |
| Both Supervisors confirm | Case becomes `Open`; all four parties notified |
| Repair | Carried out on the line |
| R2 | Both roles re-inspect the whole checklist; both records all `Pass` and identical |
| Both Supervisors confirm R2 | The case closes, recording round 2 and the two resolving records; the unit becomes `ShipmentOK` |

The R1 records remain in history exactly as they were submitted.

## 10. Failure modes the process is designed against

| Risk | Mitigation |
| --- | --- |
| The second inspector anchoring on the first verdict | Neither can see the other's record; pairing happens afterwards |
| Both agreeing on a defect and shipping it anyway | Any `Fail` opens an NG case, agreement notwithstanding |
| Two people inspecting the same serial without knowing | The business key `PO + Serial + Kind + Round` and the draft reservation |
| One person inspecting the same serial twice | Same key |
| A comparison across different checklist versions | Treated as non-conformity |
| Re-inspection starting on an unverified conclusion | The NG case stays hidden until both confirmations exist |
| A repair breaking a point that previously passed | The whole checklist is re-inspected each round |
| History rewritten to make a unit look clean | Earlier rounds are immutable; evidence removed from submitted records is archived, not deleted |
| A record stuck waiting for an absent Supervisor | Overdue escalation after 8 hours, plus the Administrator's transfer function |
