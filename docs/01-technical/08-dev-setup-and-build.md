# Development Setup and Build

## 1. Prerequisites

| Requirement | Notes |
| --- | --- |
| Node.js 20 or newer | The repository is developed on Node 25; anything from 20 up works |
| npm | Ships with Node |
| A Chromium browser | Chrome or Edge. Needed for the documentation PDF build only |

No Power Platform tooling is required to run the mockup; it is a plain Vite application.

## 2. Running the application

```powershell
npm install
npm run dev
```

Open `http://127.0.0.1:5173`. All data lives in the browser's `localStorage`; clearing site data resets the application to the seed dataset.

## 3. Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Vite dev server with hot reload |
| `npm run build` | `tsc -b` followed by `vite build` — type errors fail the build |
| `npm run preview` | Serve the production build locally |
| `npm test` | `vitest run`, the full suite |
| `npm run docs:pdf` | Rebuild every document in `docs/` as a PDF |

## 4. Demo accounts

Shared password: `demo`.

| Code | Name | Role | Line | Shift |
| --- | --- | --- | --- | --- |
| `OP001` | Nguyễn Văn An | Operator | L03 | S1 |
| `QA001` | Trần Thu Hà | QA Inspector | L03 | S1 |
| `SUP001` | Lê Minh Quân | Supervisor Operator | L03 | S1 |
| `SUPQA001` | Vũ Thanh Lan | Supervisor QA | L03 | S1 |
| `QM001` | Phạm Ngọc Mai | Quality Manager | L03 | S1 |
| `ADM001` | Đỗ Anh Tuấn | Administrator | L03 | S1 |

`OP001` reports to `SUP001`; `QA001` reports to `SUPQA001`. Those assignments matter: an inspector without an active supervisor of the matching role cannot submit.

## 5. Seed dataset

`src/data.ts` ships a dataset that deliberately covers every state a screen has to render, across several days, lines and product types:

| Records | Situation |
| --- | --- |
| `OP-DEMO-DRAFT` | Operator draft, partially filled |
| `OP-DEMO-WAIT-QA` | Operator submitted, no QA record yet |
| `OP-DEMO-QA-DRAFT` + `QA-DEMO-DRAFT` | Operator submitted, QA still drafting |
| `OP-DEMO-PENDING` + `QA-DEMO-PENDING` | Both submitted, both awaiting confirmation |
| `OP-DEMO-AWAIT-SIGN` + `QA-DEMO-AWAIT-SIGN` | A shared failure at point 11; NG case in `PendingSignatures` |
| `OP-DEMO-NG` + `QA-DEMO-NG` | Both confirmed, NG case `Open` and ready for re-inspection |
| `OP-DEMO-PARTIAL-CONFIRM` + `QA-DEMO-WAIT-SUPERVISOR` | Only one of the two Supervisors has signed |
| `OP-DEMO-SHIPPED-R1` + `QA-DEMO-SHIPPED-R1` then `...-SHIPPED` | Round 1 non-conformity resolved by a clean round 2, NG closed, unit `ShipmentOK` |

Three active templates exist — GearBox, Motor and GearMotor, each `v1.2` with 16 points — plus 12 production lines and 3 shifts. The application never assumes 16 points: it uses the active template's point count.

Default configuration: QA sampling GearBox 100 %, Motor 10 %, GearMotor 100 % (all enabled); 3 photos per point; 6 overall photos; 8-hour confirmation escalation.

`src/seedData.test.ts` runs the production rules against this dataset, so the demo can never show a state the rules forbid.

## 6. Source layout

```text
src/
  main.tsx           entry point
  App.tsx            all screens, navigation, shell
  styles.css         styling
  store.tsx          StoreProvider: state, persistence, every write operation
  storeContext.ts    StoreValue: the service contract
  storeLogic.ts      record-level transformations
  domain.ts          pure business rules
  notifications.ts   notification construction and normalisation
  dataverse.ts       Dataverse-shaped mapping and snapshot
  data.ts            seed data, templates, default configuration
  types.ts           shared types
  *.test.ts          vitest suites
tools/docs/          documentation build
docs/                this documentation set
```

## 7. Resetting the data

The application stores everything under `bvn-checklist-dataverse-v4-separated-supervisors-order-sessions`. To return to the seed state, clear site data for the origin, or run in the browser console:

```js
localStorage.removeItem("bvn-checklist-dataverse-v4-separated-supervisors-order-sessions");
sessionStorage.removeItem("bvn-checklist-current-user");
location.reload();
```

If photo-heavy testing exhausts the storage quota, the application shows a persistence error and **refuses to accept signatures** until the situation is resolved. Remove photos or reset the data.

## 8. Building the documentation PDFs

```powershell
npm run docs:pdf
```

The build:

1. reads every `.md` under `docs/` except `docs/pdf/`;
2. converts Markdown to HTML with `marked`, keeping ```` ```mermaid ```` blocks as diagram placeholders;
3. writes intermediate HTML to `docs/.build/` with the stylesheet and `mermaid.min.js` copied in from `node_modules`, so the build never uses the network;
4. renders each page with the locally installed Chrome or Edge through `puppeteer-core`, waits for every diagram to become SVG, and prints A4 PDFs with a header and page numbers;
5. writes `docs/pdf/<same path>.pdf` plus a combined `docs/pdf/BVN-Documentation-Full.pdf` with a table of contents.

Useful flags and variables:

| Option | Effect |
| --- | --- |
| `node tools/docs/build-docs.mjs --html` | Stop after the HTML stage; no browser required |
| `CHROME_PATH=<path to chrome.exe>` | Use a specific browser; otherwise Chrome then Edge are auto-detected |

A diagram that fails to render is written into the page as a red error block **and** makes the build exit non-zero, so a broken diagram cannot ship silently as a blank space.

`docs/.build/` is intermediate output and is git-ignored; `docs/pdf/` is committed so that readers without Node can use the documents.

## 9. Coding conventions

- Business rules go in `domain.ts` as pure functions, never inside a component.
- Writes return `string | null`; business failures are messages, not exceptions.
- Compare PO, Serial and Part No. through `normalizeBusinessValue`, never with raw string equality.
- Search with `matchesSearchPrefix`, never by concatenating fields and testing `Contains`.
- Deactivate rather than delete; archive evidence rather than dropping it.
- User-facing strings are Vietnamese; code, identifiers and comments explaining a non-obvious rule are written to be read by the Power Platform team.
