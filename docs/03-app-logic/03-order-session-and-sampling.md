# App Logic — Order Sessions and QA Sampling

## 1. The problem the order session solves

An inspector works through an order line one unit at a time. Re-typing the customer and quantity for every serial is slow and, worse, allows the header to drift.

An **order work session** is the snapshot of one order line — `PO + Part No.` — as one user works through it in one role. It is created implicitly on the first record and updated on every subsequent one; the user never manages it directly.

## 2. What the session holds

| Field | Purpose |
| --- | --- |
| user, role, PO, Part No. | The session identity — the order line |
| product type, quantity, description, customer | The locked header, inherited by every unit of the line |
| template id and version | The checklist snapshot for the whole order |
| QA sampling rate and target | Frozen at the moment the session opened |
| status | `Active`, `Paused`, `Completed`, `Cancelled` |

The session key is **user + role + PO + Part No.** (`orderSessionKey`, `src/store.tsx`) — the order line. A PO may carry several Part Nos., and each line has its own Quantity, Operator progress and QA sampling target (FR-10).

Including the Part No. in the key means a mistyped Part No. would fragment one order into two lines. That is mitigated in the interface: on a PO that already has records, the Part No. field offers the values already recorded on it and names them in a hint, so creating a new line is a deliberate act rather than a typo.

One session per user and role is `Active` at a time. Opening another pauses the previous one — it is not closed, so the inspector can return to it.

## 3. Swimlane — starting or resuming an order

```mermaid
flowchart TB
  subgraph INS[Operator or QA]
    A1[Choose a product type]
    A2{Continue or new?}
    A3[Pick an open order]
    A4[Enter PO and quantity]
    A5[Enter or scan the Serial]
    A6[Inspect, sign, submit]
  end
  subgraph SYS[System]
    B1[List open sessions]
    B2[Restore header snapshot]
    B3["Only the Serial may differ"]
    B4["Line: PO + Part No."]
    B5[Snapshot template, target]
    B6{Slot available?}
    B7[Reserve key, create draft]
    B8[Refresh progress]
    B9{Target reached?}
    B10[Session Completed]
    B11[Back to Serial entry]
  end
  A1 --> B1 --> A2
  A2 -- continue --> A3 --> B2 --> B3 --> A5
  A2 -- new --> A4 --> B4 --> B5 --> A5
  A5 --> B6
  B6 -- no slot --> A5
  B6 -- slot free --> B7 --> A6 --> B8 --> B9
  B9 -- yes --> B10
  B9 -- no --> B11 --> A5
```

## 4. Sequence — creating a record inside a session

```mermaid
sequenceDiagram
  autonumber
  actor Inspector
  participant UI
  participant Store
  participant Rules
  participant Data
  Inspector->>UI: pick an open order, enter a Serial
  UI->>Store: create the record with the session id
  Store->>Rules: role check, then validateResumedOrderSession
  alt a header field differs
    Rules-->>Store: "... không khớp với phiên đơn hàng đang tiếp tục."
    Store-->>UI: refused, nothing created
  else header matches
    Store->>Rules: validateOrderConsistency, counterpart, progress
    Store->>Rules: reserve the business key
    alt key already taken
      Store-->>UI: "Serial này đã có phiếu ..."
    else key reserved
      Store->>Data: create the draft from the template
      Store->>Data: upsert session, pause the other one
      Store-->>UI: the new draft, editor opens
    end
  end
```

## 5. Header inheritance and the order-line rule

The rule is enforced in one function used by both the UI and the service layer, so the two can never disagree (`validateOrderConsistency`, `src/domain.ts`). Choosing a `PO + Part No.` that already has records inherits and locks description, customer, quantity and product type; a conflicting value is refused with a message naming the recorded value:

> `Quantity của dòng đơn hàng PO-GB-2026-309 · GB-120-PL-STD đã được ghi nhận là 4.`

A **different Part No. on the same PO is a new order line**, not an error (FR-10). To keep a typo from creating one by accident, the Part No. field lists the Part Nos. already on that PO and says how many there are.

Cancelled and voided records are ignored when looking for the reference record, so an abandoned mistake does not lock the line into wrong values.

A counterpart record adds a second constraint: the two roles must use the same checklist template for the pair to be comparable, so the second record adopts the template of the first.

## 6. Progress and slots

| | Operator | QA |
| --- | --- | --- |
| Target | The order line's quantity | `ceil(quantity x rate / 100)` |
| Exceeding it | Refused | Allowed, with a warning |
| Counted by | Distinct serials | Distinct serials |
| Completed | Serials with a signed record | Serials with a signed record |
| Reserved | Serials held by any live record, including open drafts | Same |

Progress is recomputed after every create, submit, cancel and void (`refreshOrderSessionProgress`). When completions reach the target the session becomes `Completed`; it reverts to `Active` if a record is later cancelled or voided and the count drops.

For QA the target compared against is the one **stored on the session**, not the one derived from current configuration. An Administrator raising or lowering a sampling rate therefore does not move the goalposts of an order already in progress.

## 7. Sampling configuration

| Product type | Enabled | Rate |
| --- | --- | --- |
| GearBox | yes | 100 % |
| Motor | yes | 10 % |
| GearMotor | yes | 100 % |

`isQaSamplingEnabled` requires both the flag and a rate above zero; the configuration normaliser disables any rule whose rate is zero and clamps rates to 0-100. A disabled product type does not appear anywhere in the QA screens — it is filtered at the product-type step, not refused later.

`requiredSampleCount` always rounds **up**: 45 units at 10 % gives 5, not 4.

## 8. Continuing after a submission

After a successful submission the application keeps the session and returns the inspector to Serial entry with the header intact. This is the single most-used path in the application, and it is why the session exists.

At the product-type step the inspector sees the sessions that are `Active` or `Paused` and can:

- continue one of them and enter the next Serial;
- reopen a draft belonging to that order;
- start a different order, which pauses the current one.

## 9. Session repair on load

Two migration paths keep older data usable:

- `deriveOrderSessions` rebuilds sessions from inspection history when none are stored, replaying records oldest-first so that progress and status come out the same as if they had been created live.
- `attachLegacyOrderSessionLinks` links a pre-session draft to its session **only when exactly one candidate matches** on user, role, product type, quantity, PO and Part No. With several candidates it links nothing, because attaching the wrong snapshot would silently lock a draft to the wrong header.

A round 1 draft with no session link cannot be saved or submitted; the message directs the user to reopen it from the list of orders in progress. Rounds 2 and later are exempt, since they originate from an NG case rather than an order session.
