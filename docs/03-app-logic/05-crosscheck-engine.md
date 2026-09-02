# App Logic — The Cross-Check Engine

This is the implementation view of the process described in `02-business-processes/07-crosscheck-ng-reinspection.md`. The engine is one function, `reconcileSubmittedPair` (`src/store.tsx:527`), called from exactly three places.

## 1. Where it runs

| Caller | When |
| --- | --- |
| `submitInspection` | An Operator submits and the QA record of the same round is already submitted |
| `completeQa` | QA submits and the Operator record of the same round is already submitted |
| `signSupervisor` | A Supervisor signs and the counterpart is submitted |

Called from all three, the function is idempotent by construction: it recomputes the conclusion from the two records every time rather than advancing a state machine, so re-entering it after a second signature cannot produce a different history.

## 2. What it does, in order

```mermaid
sequenceDiagram
  autonumber
  participant Caller as submit / completeQa / signSupervisor
  participant Engine as reconcileSubmittedPair
  participant Rules
  participant Data
  participant Notify
  Caller->>Engine: (state, operator record, qa record, eventAt)
  Engine->>Rules: resolve both approvers
  alt either approver missing
    Engine-->>Caller: state unchanged
  else both known
    Engine->>Data: link the QA record to the Operator record, set its approver
    Engine->>Engine: crossCheckedAt = existing value, else eventAt
    Engine->>Rules: compareInspections — differing points
    Engine->>Rules: collect all failed point numbers
    Engine->>Rules: hasCrossCheckNonConformity(operator, qa)
    Engine->>Engine: both Supervisors confirmed?
    Engine->>Data: status = ShipmentOK / CrossCheckFailed / PendingSupervisorConfirmation
    alt non-conforming
      Engine->>Data: create or update the NG case, Open or Pending Signatures
      opt both Supervisors signed
        Engine->>Notify: NgOpened to the Operator, QA and both Supervisors
      end
    else conforming and both signed
      Engine->>Data: close the active NG case with the resolving round and records
    end
    Engine->>Data: refresh both order sessions' progress
  end
```

## 3. The status decision

```text
both Supervisors confirmed?
  no  -> PendingSupervisorConfirmation
  yes -> non-conforming ? CrossCheckFailed : ShipmentOK
```

Both records of the pair always receive the same status. The conclusion is computed and stored as soon as the pair exists; the Supervisor signatures decide only whether it is *published*.

## 4. The cross-check timestamp

`crossCheckedAt` is set to the existing value if either record already has one, otherwise to the current event time. It records **when the system compared the pair**, not when someone acted on the result, and it is never rewritten by a later signature. Without that rule, an audit could not distinguish a fast comparison followed by a slow confirmation from a late comparison.

## 5. Classifying the non-conformity

Two independent signals are collected:

| Signal | Source |
| --- | --- |
| Structural or result mismatch | Differing points, **or** different templates, **or** a different number of points |
| Product failure | Any point recorded as `Fail` in either record |

| Mismatch | Failures | `reason` | `comparisonOutcome` |
| --- | --- | --- | --- |
| yes | yes | `Both` | `MismatchAndFail` |
| yes | no | `Mismatch` | `Mismatch` |
| no | yes | `Fail` | `ProductFail` |
| no | no | — | conforming |

Treating a template or point-count difference as a *mismatch* rather than a product failure is deliberate: the two inspectors did not answer the same questions, so nothing can be concluded about the product, and calling it `ProductFail` would misattribute the cause.

`itemNos` on the case is the sorted union of the differing points and the failed points.

## 6. NG case handling

The engine reuses an existing case rather than accumulating new ones:

1. If the QA record is a re-inspection, it looks for the unresolved case of the **previous** round — the re-inspection continues that case rather than opening a second one.
2. Otherwise it looks for an unresolved case already referencing this record.
3. Only if neither exists does it create a case, with an identifier of the form `NG-<year>-<sequence>`.

| Situation | Effect on the case |
| --- | --- |
| Non-conforming, one or both Supervisors still to sign | `PendingSignatures` — recorded, invisible to the shop floor |
| Non-conforming, both signed | `Open` — visible, notifications sent |
| Conforming, both signed | `Resolved`, recording the round and the two resolving records |
| A later round is again non-conforming | The same case is updated to the new round and returns to `PendingSignatures` until both sign again |

The description is regenerated from the current records on every pass, and prefixed with `Tái kiểm R<n>:` from round 2 onwards. Open cases are also refreshed on load, so a description can never describe a state that no longer exists.

## 7. Notifications

`NgOpened` is emitted only when the pair is non-conforming **and** both Supervisors have signed. Recipients are the distinct set of the Operator, the QA Inspector, the Operator's Supervisor and the QA's Supervisor. Event keys prevent duplicates when the engine runs again for the same round.

The confirmation notifications are not emitted here: they are raised by the submission operations themselves and resolved by `signSupervisor`.

## 8. Pairing rules the engine depends on

| Rule | Implementation |
| --- | --- |
| A pair is two records of different kinds with the same PO, Serial, product type, round and template | `findInspectionCounterpart` |
| Cancelled and voided records are never counterparts | Filtered in the same function |
| A stale `linkedId` from a previous round is not used | The counterpart is resolved by the pairing key, not by the stored link |
| Points are compared by code, not by position | `compareInspections` keys on `itemCode` |
| Order of submission is irrelevant | Both submission paths call the engine identically |

**The pairing key includes product type and template** (FR-12), so two records on different template versions never pair. The template-difference branch of `hasCrossCheckNonConformity` and its NG message therefore only fire on imported or legacy rows, never on a pair created through the app — creation forces the second record onto the counterpart's template and refuses a mismatched product type.

Because a mismatched pair no longer raises a loud NG, `findInspectionsAwaitingCounterpart` reports any record that was signed and still has no counterpart. It appears as **Chờ phiếu đối ứng** on the Supervisor dashboard and on the Quality Manager report, with the blocking record named where there is one.

## 9. Re-inspection creation

`createReinspection` sits beside the engine and enforces the rule the engine's publication step exists for:

1. the caller must be the named inspector and hold that role;
2. the NG case must be `Open` and satisfy `canStartNextNgRound` — both records of the current round countersigned;
3. the round number is `max(previous operator round, previous QA round) + 1`;
4. an existing draft for that round is returned instead of creating a second one;
5. the business key for the new round is reserved;
6. the template is that of the counterpart of the same round when one exists, otherwise the previous round's — so both records of a round always share a template;
7. the new record is blank, inherits the product identity, and takes the re-inspector's own line and shift.

If a QA draft for the new round already exists when the Operator creates theirs, the engine links the two.

## 10. Porting to Dataverse

The engine must run **server-side**, because it decides quality outcomes and can be triggered by either of two independent clients.

| Concern | Implementation |
| --- | --- |
| Trigger | Plug-in on update of `bvnv2_inspection` when `bvnv2_submittedat` or `bvnv2_supervisorsignedat` is set |
| Pair lookup | Query on normalised PO, Serial, round and the other kind, excluding cancelled and voided rows |
| Comparison | Port of `compareInspections` and `hasCrossCheckNonConformity` |
| Concurrency | The alternate key on `bvnv2_inspectionuniquekey` plus optimistic concurrency on both rows |
| NG case | Upsert on the existing unresolved case for the unit |
| Notifications | Rows in `bvnv2_notification` upserted on `bvnv2_eventkey` |
| Idempotency | Recompute from the two records every time, exactly as the mockup does |
