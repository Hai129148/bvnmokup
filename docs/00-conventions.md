# Conventions and Glossary

This page fixes the vocabulary and the diagram style used by every other document in `docs/`. Read it once; the other documents assume it.

## 1. Scope of this documentation set

The documented system is the **BVN Online Checklist 16 Point** mockup in this repository: a React + Vite application that implements the full inspection workflow with a browser-local persistence layer already shaped like Microsoft Dataverse. The mockup is the executable specification for the Power Platform build (Canvas App + Dataverse + Power Automate).

Everything in these documents is derived from the source in `src/`. Where a rule is not obvious, the text cites the file and line that implements it, for example `src/domain.ts:545`. If a document and the code disagree, the code wins and the document is a defect.

## 2. Glossary

| Term | Meaning in this system |
| --- | --- |
| **Production Order (PO)** | The manufacturing order being inspected, e.g. `PO-GB-2026-301`. A PO may carry **several Part Nos.**; each `PO + Part No.` is one order line with its own `Quantity` (FR-10). |
| **Part No.** | The product code of an order line, e.g. `GB-120-PL-STD`. Together with the PO it identifies the line; the rest of the line header is inherited and locked once any inspection for that line exists. |
| **Serial** | The unique identifier of one physical unit inside the PO, e.g. `GBX-260824-101`. |
| **Unit / Product** | One physical item, identified by `PO + Serial`. |
| **Inspection (phiếu)** | One inspection record filled in by one role for one unit in one round. Both an Operator record and a QA record exist for the same unit. |
| **Kind** | Whether an inspection record is the `Operator` record or the `QA` record. Not the same thing as the user's role. |
| **Round (R1, R2, …)** | The inspection cycle for a unit. R1 is the first pass; R2+ are re-inspections after repair. |
| **Checklist Template** | A versioned set of inspection points for one product type, e.g. `GearBox Checklist v1.2`. The application never hard-codes 16 points; it uses the active template's point count. |
| **Checklist Point** | One line of the template — code, Vietnamese and English name, photo requirement. |
| **Result** | The outcome of a point: `Pass` or `Fail`. There is no third value; an unanswered point is simply not yet filled in. |
| **Evidence** | A photo attached to a point, or an overall product photo. Confirmations are not evidence files — they are an identity and a timestamp on the record. |
| **Overall photo** | A photo of the whole product, taken after the checklist. At least one is mandatory on every submission. |
| **Cross-check (đối chiếu)** | The automatic comparison of the Operator record and the QA record of the same unit and round. |
| **NG (Non-Good)** | A quality case opened when the two records disagree, or when either records any `Fail`. |
| **Supervisor confirmation** | A Supervisor pressing the in-app confirm button, which records who confirmed and when. It certifies that the inspector performed the work; it is **not** an approval of product quality, and it is **not** a drawn or captured signature image (FR-08, FR-15). |
| **Shipment OK** | Terminal state of a unit: both records identical, all points `Pass`, and both Supervisors have confirmed. |
| **Order work session** | A per-user, per-role working session over one **order line** (`PO + Part No.`). It snapshots the header (Quantity, customer, template, sampling target) so consecutive units of the same line cannot drift. |
| **Sampling target** | The number of units QA must inspect for an order line: `ceil(Quantity × rate%)`, per product type. |
| **Draft reservation** | A draft record holds the business key `PO + Serial + Kind + Round` (and, for QA, a slot against the sampling target) until its owner cancels it. There is no time-based expiry. |

## 3. Role names

Six roles exist. The two Supervisor roles are **separate roles**, not one role with two scopes.

| Role in code | Name used in documents |
| --- | --- |
| `Operator` | Operator |
| `QA` | QA Inspector |
| `SupervisorOperator` | Supervisor Operator |
| `SupervisorQA` | Supervisor QA |
| `QualityManager` | Quality Manager |
| `Admin` | Administrator |

## 4. Diagram conventions

All diagrams are Mermaid source embedded in the Markdown, so there are no image files that can drift from the text. The PDF build renders them to vector graphics.

### 4.1 Swimlane diagrams

Mermaid has no native swimlane. This set uses one **`subgraph` per lane** inside a `flowchart TB`, which is applied identically in every document:

- One lane per participating persona, in the order they act.
- A `System` lane for automatic rules that run without a human action (validation, cross-check, NG opening, status transitions).
- A `Data` lane where a document needs to show what is written or read.
- Every arrow that crosses a lane boundary is a handoff and is labelled with the trigger.

Two conventions exist for the sake of the printed page: the direction is **top-down (`TB`)**, and node labels are kept to a few words. A left-to-right swimlane of a ten-step process renders four to five times wider than the A4 text column, and is then scaled down until its labels are unreadable. Top-down grows the diagram along the page instead. Detail that does not fit a short label belongs in the surrounding text, not in the box.

```mermaid
flowchart TB
  subgraph OP[Operator]
    A1[Fill the checklist] --> A2[Sign and submit]
  end
  subgraph SYS[System]
    B1{Validation passes?}
    B2[Status Submitted]
  end
  subgraph SUP[Supervisor Operator]
    C1[Press confirm]
  end
  A2 --> B1
  B1 -- no --> A1
  B1 -- yes --> B2
  B2 -- notification --> C1
```

The documentation build measures every rendered diagram and reports any that exceed the readable width, so an unreadable diagram is caught before it ships (`npm run docs:pdf`, or `node tools/docs/build-docs.mjs --measure`).

### 4.2 Sequence diagrams

A fixed participant vocabulary is used so that diagrams from different documents can be read together:

| Participant | What it represents in the mockup | What it will be in Power Platform |
| --- | --- | --- |
| `Actor` (Operator, QA, …) | The signed-in user | The app user |
| `UI` | A screen in `src/App.tsx` | A Canvas App screen |
| `Store` | The service layer, `src/store.tsx` / `StoreValue` | Power Fx service layer + Power Automate |
| `Rules` | Pure business rules, `src/domain.ts` | Power Fx formulas / plug-ins |
| `Data` | The Dataverse-shaped snapshot, `src/dataverse.ts` | Dataverse tables + SharePoint `lib_Evidence` |
| `Notify` | Notification engine, `src/notifications.ts` | Dataverse `bvnv2_notification` + flow |

`alt` / `opt` blocks are used for validation failures and for cross-check branches, so that the failure paths are visible and not just the happy path.

```mermaid
sequenceDiagram
  autonumber
  actor Operator
  participant UI
  participant Store
  participant Rules
  participant Data
  Operator->>UI: Sign and submit
  UI->>Store: submitInspection(record, signer)
  Store->>Rules: validateResults(...)
  alt validation fails
    Rules-->>Store: first error message
    Store-->>UI: error text, nothing written
  else validation passes
    Store->>Data: status = Submitted, signedAt, approverId
    Data-->>UI: updated record
  end
```

### 4.3 Other diagram types

- **Entity relationships** — `erDiagram`, used in `01-technical/02-data-model.md`.
- **State machines** — `stateDiagram-v2`, used in `03-app-logic/02-inspection-state-machine.md`.

## 5. Notation used in the text

- `Table.column` for Dataverse columns, always the logical name: `bvnv2_inspection.bvnv2_ngstatus`.
- `functionName()` for business rules, matching the exported name in `src/domain.ts` so a reader can search the code.
- Error and UI strings are quoted verbatim in Vietnamese, because they are what the user sees on screen; the surrounding explanation is in English.
- "Must" describes a rule the code enforces. "Should" describes an intention that the code does not enforce, which matters when porting to Power Platform.

## 6. Document map

| Folder | Audience | Contents |
| --- | --- | --- |
| `01-technical/` | Developers, Power Platform build team | Architecture, data model, rules reference, RBAC, notifications, persistence, testing, setup |
| `02-business-processes/` | Business owners, QA management, process sign-off | One document per persona, plus the shared cross-check / NG / re-inspection flow |
| `03-app-logic/` | Developers and analysts implementing the app | Routing, state machine, sessions and sampling, checklist and evidence, cross-check engine, templates, administration, metrics |
| `pdf/` | Everyone | The same documents as PDF, mirroring the folder structure, plus one combined file |
