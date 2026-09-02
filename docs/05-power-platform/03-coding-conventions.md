# Coding Conventions — Power Platform

The mockup's conventions, translated into their Power Platform equivalents. Read this
before writing Power Fx, before designing a flow, and before adding a column.

The mockup's own conventions are in
[../01-technical/08-dev-setup-and-build.md](../01-technical/08-dev-setup-and-build.md) §9
and the layering table in
[../01-technical/01-architecture-overview.md](../01-technical/01-architecture-overview.md)
§2. This document does not restate them — it says what each becomes.

## 1. The six conventions, translated

| Mockup convention | Power Platform equivalent |
| --- | --- |
| Business rules go in `domain.ts` as pure functions, never inside a component | Named formulas in `App.Formulas` for read-only derivations; a **Dataverse plug-in** for anything that must hold regardless of client. Never in a control's `OnSelect`. |
| Writes return `string \| null`; business failures are messages, not exceptions | A flow returns `{ ok: boolean, message: text }`. The app tests `message`, shows it, and does not navigate. Reserve genuine errors for `IfError` / `Notify`. |
| Compare PO, Serial and Part No. through `normalizeBusinessValue`, never raw equality | Compare against the `*norm` columns. Normalise the **input** (`Upper(Trim(x))`), never the column — a function on a column breaks delegation. |
| Search with `matchesSearchPrefix`, never concatenate-and-`Contains` | `StartsWith` per field, `Or`-ed. `Contains` is not delegable against Dataverse and fails **silently**. |
| Deactivate rather than delete; archive evidence rather than dropping it | `statecode` 0/1 with `statuscode` Active/Inactive. `bvnv2_evidence.bvnv2_isactive = false`. **No screen in this app has a delete affordance.** |
| User-facing strings are Vietnamese; identifiers and rule comments are written for the Power Platform team | UI text and flow-returned messages in Vietnamese, verbatim from [../01-technical/03-domain-rules-reference.md](../01-technical/03-domain-rules-reference.md). Column names, flow names and variable names in English. |

## 2. `App.Formulas` over `App.OnStart`

Named formulas are declarative and recomputed automatically. Global variables set in
`OnStart` are imperative, evaluated once, and delay first paint.

```powerfx
// Correct — App.Formulas
clrDanger = RGBA(196, 61, 61, 1);
StatusLabel(s: Text): Text = Switch(s, "Draft", "Bản nháp", /* … */ s);
```

```powerfx
// Wrong — App.OnStart
Set(clrDanger, RGBA(196, 61, 61, 1));
```

Use `App.Formulas` for: design tokens, label maps, breakpoints, and any pure derivation
that would have been a function in `domain.ts`.

Use `Set()` only for genuine mutable session state — the five variables listed in
[01-authoring-guide.md](01-authoring-guide.md) §Named State.

**`App.OnStart` does exactly two things**: resolve `varUser` from
`bvnv2_userprofile` by `User().Email`, and set `varRole`. It must not navigate — the
Canvas rule is explicit and navigating from `OnStart` produces a race with the start
screen's own load.

## 3. The service contract, ported

The mockup's `StoreValue` (`src/storeContext.ts`) is 12 read collections and 30
operations, and it exists to keep the UI from writing state directly. That boundary has to
survive.

> *"No operation trusts its arguments. Each one re-reads the stored record, re-checks
> ownership, role and status, and re-runs the same domain rules the UI already ran. UI
> validation is convenience; service validation is the contract."*
> — `docs/01-technical/01-architecture-overview.md` §4

**Where each operation goes:**

| Kind | Home | Why |
| --- | --- | --- |
| Pure derivation (labels, colours, formatting) | `App.Formulas` | No side effect, no trust needed |
| Read with a filter | Direct data source binding | Delegable, no intermediary |
| Simple owned write (save draft) | `Patch()` from the app | Owner-scoped, low risk |
| Write with a business rule (submit, sign, cancel, void) | **Flow or plug-in** | Must re-validate server-side |
| Write that must be atomic (cross-check, NG creation, Shipment OK) | **Plug-in** | Cannot be interrupted or retried mid-way |
| Anything a user must not be able to forge | **Plug-in** | The app is not a security boundary |

**Rule: if the mockup's store re-validates it, the Canvas app must not be the only thing
enforcing it.** A `DisplayMode.Disabled` button is a courtesy. A user with the Dataverse
connector and a browser console is not stopped by it.

The four operations that must be server-side and cannot be negotiated:

1. **Cross-check** — reads both records, writes the outcome to both, may create an NG.
2. **NG creation** — must fire on `Mismatched OR MatchedFail`, never client-decided.
3. **`ShipmentOK`** — the terminal release. No `Patch()` from a screen may write it.
4. **`bvnv2_inspectionuniquekey`** — including the `|VOID:` suffix. Get this wrong and a
   serial is permanently blocked; see
   [02-dataverse-binding.md](02-dataverse-binding.md) §3.

## 4. Power Fx style

**Formula prefix.** Every property value is a formula and starts with `=`.

**Multi-line.** Use a YAML block scalar and `;` between statements:

```yaml
OnSelect: |
    =Set(varSelectedId, ThisItem.bvnv2_inspectionid);
     Navigate(ScrInspection, ScreenTransition.None)
```

**`With()` over repeated lookups.** Each `LookUp()` is a round trip:

```powerfx
// Correct
With({ ins: LookUp('Inspections', bvnv2_inspectionid = varSelectedId) },
     $"{ins.bvnv2_inspectionno} · {ins.bvnv2_unitserial}")
```

**`Switch()` over nested `If()`** for anything keyed on a status or a type. Every label
map in this app is a `Switch`.

**`IsBlank()` / `Coalesce()`, not `= ""`.** Dataverse text columns come back blank, not
empty-string.

**Prefix conventions:**

| Prefix | For |
| --- | --- |
| `var` | Global variable — `varUser`, `varRole` |
| `loc` | Context variable — `locEditing` |
| `col` | Collection — `colLines` |
| `clr` / `spc` / `rad` / `fnt` / `sz` / `bp` | Design tokens |

Function-style named formulas keep the mockup's verb-first naming so a reader can search
both codebases: `Can*` for permissions (`CanEditInspection`), `Validate*` for validation,
`Is*` / `Has*` for predicates, `Build*` / `Find*` / `Count*` for derivations.

**Never `ClearCollect()` an operational table.** `bvnv2_inspection`,
`bvnv2_inspectionresult`, `bvnv2_evidence` and `bvnv2_notification` all grow without
bound. Collect only the small stable catalogues: `bvnv2_line`, `bvnv2_shift`,
`bvnv2_appconfig`, `bvnv2_samplingrule`.

**`Concurrent()` for independent startup reads**, so four catalogue loads cost one round
trip rather than four.

## 5. Errors and messages

Business failures are **messages**, not errors. That distinction is load-bearing in the
mockup and should survive.

```powerfx
// A flow that enforces a business rule returns a message, not a failure
UpdateContext({ locMsg: BvnSubmitInspection.Run(varSelectedId).message });
If(IsBlank(locMsg),
   Navigate(ScrDashboard),
   /* stay put, the message is bound to a visible alert */ false)
```

The message text is **already written**. Every rule's exact refusal string is in
[../01-technical/03-domain-rules-reference.md](../01-technical/03-domain-rules-reference.md).
Use those strings verbatim; do not paraphrase, do not translate, do not invent a new one.

Reserve `IfError` and `Notify` for genuine infrastructure failures — a connector timeout,
a permission problem. A user who forgot a photo has not hit an error.

Validation messages are templated per point (`src/domain.ts:184-215`):

```powerfx
$"Mục {ThisItem.bvnv2_pointno}: Fail bắt buộc phải có ít nhất 1 ảnh"
```

Show **all** failing messages, not just the first — `validateResults` returns an array and
the editor lists every one. A user who fixes one problem and immediately hits the next is
being made to do the work twice.

## 6. Naming

| Artefact | Convention | Example |
| --- | --- | --- |
| Table | `bvnv2_` + lowercase noun | `bvnv2_orderworksession` |
| Column | `bvnv2_` + lowercase, no separators | `bvnv2_supervisorsignedat` |
| Normalised column | base name + `norm` | `bvnv2_ponumbernorm` |
| Choice value | PascalCase, matching the TS union | `PendingSupervisorConfirmation` |
| Canvas screen | `Scr` + PascalCase | `ScrApproval` |
| Canvas control | type abbrev + screen prefix + role | `btnApprSign` |
| Flow | `BVN` + verb + noun | `BVN Cross-Check Inspection Pair` |
| Environment variable | `bvnv2_` + PascalCase | `bvnv2_EvidenceLibraryUrl` |
| Connection reference | `bvnv2_` + connector | `bvnv2_SharePointEvidence` |

Dataverse column logical names have **no separators** — `bvnv2_supervisorsignedat`, not
`bvnv2_supervisor_signed_at`. Display names can be readable.

**Choice values match the TypeScript union exactly, in PascalCase.** This is what lets
`StatusLabel()` be a straight `Switch` with no mapping layer, exactly as
`` className={`status status-${status}`} `` works in the mockup. Never lowercase a status
value for comparison; compare against the enum string as-is.

## 7. ALM

**Everything lives in a solution.** Tables, columns, choices, the app, every flow,
connection references, environment variables, security roles. An artefact created outside
a solution cannot be promoted and will be missed at deployment.

**Publisher prefix is `bvnv2_`.** One publisher, one solution.

**Never hard-code an environment-specific value.** The SharePoint site URL, the
`lib_Evidence` library path and any tenant-specific ID go in **environment variables**;
every connector binding goes through a **connection reference**. Both are solution-aware
and are what `deployment-settings.json` overrides per environment.

**Choice integers are immutable once the table exists in any environment.** Add values;
never renumber. See [02-dataverse-binding.md](02-dataverse-binding.md) §1 — and note that
`statuscode` 2 is forced onto the closed state by the platform, so the numbering is
already non-obvious and must not be "fixed".

**Unmanaged in dev, managed everywhere else.** Never import unmanaged into test or
production.

## 8. Testing

The mockup has 123 tests across five suites and asserts user-visible message text
(`docs/01-technical/07-testing-and-quality.md` §4). Power Platform has no equivalent
harness, so testing moves to three places:

1. **Plug-in unit tests** — the cross-check engine, NG classification and unique-key
   construction are pure logic and should be tested exactly as `domain.test.ts` tests
   them today. This is where the 123 tests' value is preserved.
2. **Test Studio** for the Canvas app — cover the Functional Test Matrix rows from the
   plan, using the seed values in [01-authoring-guide.md](01-authoring-guide.md).
3. **Flow run history** for the asynchronous paths. Every flow needs a deliberate failure
   test, not only a happy path.

**Assert the Vietnamese message text**, as the mockup does. A rule that refuses with the
wrong message is a defect, because the message is the specification.

## 9. What must not change in the port

| Invariant | Why it breaks |
| --- | --- |
| The app never hard-codes 16 points | It reads the active template's count. `CountRows(...) = 16` breaks every other product type. |
| `PO + Part No.` is the order line; a PO may carry several | `inspectionOrderKey` is `PO \| Part No.` (FR-10). Because a mistyped Part No. creates a new line, the Part No. control must offer the values already on the PO rather than accept free text blind. |
| A confirmation certifies work done, not quality approved | It is a button press recording identity and timestamp (FR-08) — never a pen-input control. Copy that says *duyệt* / *approve* misstates the legal meaning of the record. |
| NG opens on disagreement **or** any failure | Two inspectors agreeing a unit is defective is still a defective unit. |
| An NG case is invisible until both Supervisors have confirmed | Enforce in the data source filter, not `Visible`. |
| Cancelled and Voided rows release the business key | The `\|VOID:` suffix. Without it a serial is permanently blocked. |
| Order session header is a snapshot | Reading live config mid-order lets consecutive units drift. |
| Nothing is deleted | No delete affordance anywhere. Do not add one. |
| `bvnv2_password` does not ship | Entra ID authenticates; resolve the profile by email and drop the column. |

## 10. Reviewing generated Canvas code

The Canvas planner and screen builders produce a lot of YAML quickly. These are the checks
that catch what compiles but is wrong:

- Does every colour come from a token, or did a screen invent one?
- Does every container that sets a `Fill` also set `Color` on its text?
- Is **Scale to fit** off, and is `App.SizeBreakpoints` `[640, 900, 1180]`?
- Does every horizontal row of 3+ controls have `LayoutWrap` or a `Parent.Size` direction?
- Does every screen root have `LayoutOverflowY: =LayoutOverflow.Scroll`?
- Is there exactly one AutoLayout container in each Gallery template?
- Is there any nested scrolling region? (Forbidden — `src/styles.css:2704`.)
- Is any `Width`/`Height` a bare literal that is not a `sz*` token, icon or avatar?
- Is any responsive decision read from a variable set in `OnVisible`? (It must be live.)
- Does the drawer close on scrim tap, hamburger tap **and** on every `Navigate()`?
- Does the screen pass the responsive gate in
  [../04-design-system/04-responsive-rules.md](../04-design-system/04-responsive-rules.md) §11
  at 1280, 1024, 768 and 375, in both orientations?
- Does every `Filter` use a `*norm` column and `StartsWith`, never `Contains` or a
  function on a column?
- Does any `Patch()` write `ShipmentOK`, a cross-check outcome, or the unique key?
  (All four must be server-side.)
- Does every mutation have a visible, bound receipt — not a toast?
- Does every list row show the record's identity as full visible text?
- Is every control name unique across the app and prefixed by its screen?
- Are all Vietnamese strings verbatim from the rules reference?
- Does any control sit below 44px of tap target?
