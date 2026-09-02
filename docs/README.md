# BVN Online Checklist 16 Point — Documentation

Documentation for the BVN Online Checklist mockup: a shop-floor quality application in which an Operator and a QA Inspector independently inspect the same unit, the system cross-checks the two results, opens an NG case on disagreement or failure, and releases the unit as *Shipment OK* only when both records are identical, everything passed, and both Supervisors have countersigned.

The mockup is the executable specification for the Power Platform implementation, so these documents describe both the process as it works today and the schema and rules the Dataverse and Canvas App build should follow.

Every document is available as a PDF under `pdf/`, mirroring this folder structure, plus a combined `pdf/BVN-Documentation-Full.pdf`.

## Start here

| If you are | Read, in order |
| --- | --- |
| New to the system | `00-conventions.md`, then `02-business-processes/00-process-overview.md` |
| A business stakeholder | `02-business-processes/`, starting with the overview, then your persona |
| Building the Canvas App | `05-power-platform/01-authoring-guide.md` first, then `04-design-system/` for values and screens — and `04-design-system/04-responsive-rules.md`, which is a requirement on every screen |
| Building the Power Platform version | `01-technical/01-architecture-overview.md`, `01-technical/02-data-model.md`, `01-technical/03-domain-rules-reference.md`, then `03-app-logic/`, then `05-power-platform/` |
| Writing Power Fx, a flow, or a column | `05-power-platform/03-coding-conventions.md`, `05-power-platform/02-dataverse-binding.md`, `05-power-platform/04-power-automate-guide.md` |
| Changing the mockup | `01-technical/08-dev-setup-and-build.md`, then the `03-app-logic/` page for the area you are touching |
| Auditing the rules | `01-technical/03-domain-rules-reference.md` and `02-business-processes/07-crosscheck-ng-reinspection.md` |
| Reviewing the BRD, or checking what is not yet built | `06-brd-alignment/02-traceability-matrix.md`, then `06-brd-alignment/03-open-items.md` |
| Deploying to a customer environment | `05-power-platform/05-deployment-guide.md` |

## Contents

### Conventions

| Document | Contents |
| --- | --- |
| [00-conventions.md](00-conventions.md) | Glossary, role names, diagram conventions, notation |

### 1. Technical documentation

| Document | Contents |
| --- | --- |
| [01-architecture-overview.md](01-technical/01-architecture-overview.md) | Layering, runtime composition, the service contract, target Power Platform architecture |
| [02-data-model.md](01-technical/02-data-model.md) | ERD, full `bvnv2_*` and `lib_Evidence` dictionary, keys, choice sets, delegation columns |
| [03-domain-rules-reference.md](01-technical/03-domain-rules-reference.md) | Every business rule, its contract and the exact message when it refuses |
| [04-security-and-rbac.md](01-technical/04-security-and-rbac.md) | Roles, menu and route access, record-level visibility, what each write enforces |
| [05-notifications-and-events.md](01-technical/05-notifications-and-events.md) | Event catalogue, deduplication, lifecycle, escalation, migration |
| [06-state-and-persistence.md](01-technical/06-state-and-persistence.md) | State object, read and write paths, normalisers, snapshot, migration to Dataverse |
| [07-testing-and-quality.md](01-technical/07-testing-and-quality.md) | Test suites, strategy, gaps, release regression checklist |
| [08-dev-setup-and-build.md](01-technical/08-dev-setup-and-build.md) | Running, scripts, demo accounts, seed data, the documentation PDF build |

### 2. Business process logic, per persona

| Document | Persona |
| --- | --- |
| [00-process-overview.md](02-business-processes/00-process-overview.md) | End-to-end value stream across all six roles |
| [01-operator.md](02-business-processes/01-operator.md) | Operator |
| [02-qa.md](02-business-processes/02-qa.md) | QA Inspector |
| [03-supervisor-operator.md](02-business-processes/03-supervisor-operator.md) | Supervisor Operator |
| [04-supervisor-qa.md](02-business-processes/04-supervisor-qa.md) | Supervisor QA |
| [05-quality-manager.md](02-business-processes/05-quality-manager.md) | Quality Manager |
| [06-admin.md](02-business-processes/06-admin.md) | Administrator |
| [07-crosscheck-ng-reinspection.md](02-business-processes/07-crosscheck-ng-reinspection.md) | The shared cross-check, NG and re-inspection flow |

Each persona document contains a swimlane diagram and a sequence diagram.

### 3. Application logic

| Document | Contents |
| --- | --- |
| [01-navigation-and-routing.md](03-app-logic/01-navigation-and-routing.md) | Routes, role tables, the guard, session lifecycle |
| [02-inspection-state-machine.md](03-app-logic/02-inspection-state-machine.md) | Seven statuses, transitions, cancelled versus voided, rounds |
| [03-order-session-and-sampling.md](03-app-logic/03-order-session-and-sampling.md) | Order sessions, header inheritance, progress, QA sampling |
| [04-checklist-evidence-validation.md](03-app-logic/04-checklist-evidence-validation.md) | The shared editor, evidence capture, validation, autosave, signatures |
| [05-crosscheck-engine.md](03-app-logic/05-crosscheck-engine.md) | `reconcileSubmittedPair`, NG classification, re-inspection creation |
| [06-template-versioning.md](03-app-logic/06-template-versioning.md) | Draft to Active to Archived, publish validation, which version a record uses |
| [07-admin-config-and-catalogs.md](03-app-logic/07-admin-config-and-catalogs.md) | Users, lines, shifts, configuration, approver transfer |
| [08-dashboard-reports-metrics.md](03-app-logic/08-dashboard-reports-metrics.md) | Metric definitions, dashboards, history, reports, export, delegation |

### 4. Design system

Extracted from `src/styles.css` and `src/App.tsx`. The visual layer the other folders do not cover.

| Document | Contents |
| --- | --- |
| [01-design-tokens.md](04-design-system/01-design-tokens.md) | 63 tokens with their `RGBA()` and Power Fx names, the four-part status ramp, typography, elevation, breakpoints, a paste-ready `App.Formulas` block |
| [02-component-patterns.md](04-design-system/02-component-patterns.md) | Every recurring UI block and the Canvas control it maps to; the icon map; charts; anti-patterns |
| [03-screen-inventory.md](04-design-system/03-screen-inventory.md) | Per-route layout, reflow, role variants, and the Canvas screen name and control-name prefix |
| [04-responsive-rules.md](04-design-system/04-responsive-rules.md) | **Normative.** Responsive is required on every screen: app settings, the four size tiers, container rules, per-pattern behaviour per tier, and the completion gate |

### 5. Power Platform build

| Document | Contents |
| --- | --- |
| [01-authoring-guide.md](05-power-platform/01-authoring-guide.md) | **Point `/canvas-apps:canvas-app` here.** Aesthetic direction, visual contract, layout strategy, named state, control naming, cross-screen contracts, YAML and copy conventions, the ten rules as acceptance criteria |
| [02-dataverse-binding.md](05-power-platform/02-dataverse-binding.md) | Logical names, choice integers, alternate keys, and the delegation rules that decide correctness |
| [03-coding-conventions.md](05-power-platform/03-coding-conventions.md) | The mockup's conventions translated to Power Fx, plug-in and flow equivalents; naming; ALM; review checklist |
| [04-power-automate-guide.md](05-power-platform/04-power-automate-guide.md) | Flow vs plug-in vs app, the flow inventory, evidence upload, reporting and export, platform limits, migration order |
| [05-deployment-guide.md](05-power-platform/05-deployment-guide.md) | Moving the BVNTestV2 solution to a customer environment: prep (environment variables, security role), managed export, import, data seeding, verification, ALM |

### 6. BRD alignment

**BRD v0.3 (29 Aug 2026) is the governing requirement source**, pending BVN approval to baseline v1.0. Its four outstanding requirements — FR-05, FR-08/FR-15, FR-10 and FR-12 — are **now implemented**, and the rest of `docs/` describes that behaviour. The matrix below records the verdict for every requirement and stays the acceptance checklist.

| Document | Contents |
| --- | --- |
| [01-brd-v03-summary.md](06-brd-alignment/01-brd-v03-summary.md) | What v0.3 changed, its colour coding, the eleven locked decisions, the role table, and the work it defers to the Canvas build |
| [02-traceability-matrix.md](06-brd-alignment/02-traceability-matrix.md) | FR-01 … FR-22 against the code, with a verdict and a file-and-line reference for each |
| [03-open-items.md](06-brd-alignment/03-open-items.md) | O1–O10 with recommended answers, and the three places where the BRD misdescribes the mockup |

The source PDF is held alongside them as `BRD_BVN_Online_Checklist_16Point_v0.3.pdf`.

## The system in ten rules

1. The Operator inspects every unit; QA independently inspects a sample. Neither sees the other's answers.
2. The system pairs the two records by Production Order, Serial, product type, round and template, whoever submits first (FR-12). A record that cannot pair is reported as awaiting its counterpart.
3. Cross-check runs as soon as both records are submitted, and the conclusion is recorded immediately.
4. An NG case opens on disagreement **or** on any failure — two people agreeing a unit is defective is still a defective unit.
5. A Supervisor confirmation — a button press recording identity and timestamp — certifies that the inspector did the work; it is not a quality approval (FR-08).
6. An NG case is invisible until both Supervisors have confirmed the records of that round.
7. Shipment OK requires identical records, all Pass, and both confirmations.
8. Every failure needs a note and a photo; every submission needs an overall product photo.
9. `PO + Part No.` is the order line; a Production Order may carry several Part Nos., each with its own quantity (FR-10).
10. Nothing is deleted: drafts are cancelled, records are voided, catalogues are deactivated, evidence is archived.

## Rebuilding the PDFs

```powershell
npm run docs:pdf
```

Renders every Markdown file in this folder through Chrome or Edge into `pdf/`. Diagrams are Mermaid source in the Markdown and are rendered as vector graphics; a diagram that fails to parse makes the build fail rather than shipping a blank space. Details in `01-technical/08-dev-setup-and-build.md`.

## Maintaining these documents

- Source of truth is the code. Where these documents and `src/` disagree, the code is right and the document is a defect.
- Non-obvious rules cite `file.ts:line`. Update the citation when the code moves.
- Diagrams live in the Markdown as Mermaid, never as image files, so they cannot drift silently.
- Vietnamese user-facing strings are quoted verbatim — they are part of the specification.
- After editing, run `npm run docs:pdf` and commit the regenerated PDFs.
