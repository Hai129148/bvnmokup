# BRD v0.3 — Open Items and Discrepancies

Two lists. First the ten items BRD §6 asks BVN to confirm before the document is baselined to v1.0, each with a recommended answer from the mockup's evidence. Then the three places where the BRD's description of the mockup is factually wrong, and the decision taken on each.

---

## Part A — Open items O1–O10

| # | Item to confirm | Recommended answer, and the evidence for it |
| --- | --- | --- |
| **O1** | Internal-account login (no Entra SSO) is acceptable for go-live, including password policy and account lifecycle ownership | **Acceptable for the mockup; not for production.** The mockup stores a password on the user profile because it has no identity provider. In Power Platform the app inherits Entra ID from the platform, the password columns disappear, and account lifecycle follows the tenant. The decision BVN is really making is who owns role assignment in `bvnv2_userprofile` — recommend the Admin role already defined |
| **O2** | The checklist is genuinely dynamic per product type, and who governs point changes and their version approval | **Confirmed dynamic.** Three templates exist, one per product type, each independently versioned; a record is built from the active points of its template snapshot. Governance today: only Admin may create, edit and publish a version, and a published version is immutable. Recommend BVN name a quality owner who approves a version before Admin publishes it — the mockup records `publishedBy` and `publishedAt`, so an approval step needs no schema change |
| **O3** | Removal of N-A does not break any inspection case that legitimately needs "not applicable" | **The template already has the escape hatch.** A point can be marked `required: false`, which lets it be left unanswered without failing validation, and a point can be deactivated in a new version when it stops applying to a product type. If BVN finds a case where a point applies sometimes and not others on the *same* product, that is a third result value and would need a change — worth asking for a concrete example |
| **O4** | The overview-photo requirement, the configurable per-item photo maximum, and the retention/storage sizing that follows | **Decided:** at least one overview photo per submission; per-point photos min 1, default 3, maximum 6, changed by Admin in the settings page. Sizing: the mockup caps each capture at 1600 px and JPEG quality 0.78, so a worst-case unit with 16 points × 6 photos plus 6 overview photos is roughly 5–8 MB. BVN should confirm the retention period, which drives SharePoint sizing rather than the app |
| **O5** | The QA manual Serial entry/scan process, and how physical sample selection is evidenced for audit, since the system no longer draws the sample | **The audit evidence is the record itself.** Each QA record carries the Serial, the sampling seed (`MANUAL-<PO>-<Serial>`), the inspector, the timestamp and the target that applied when the order opened. What the system cannot evidence is *why* that unit was picked. If ISO requires a defensible selection method, recommend BVN document the sampling instruction as a work instruction referenced from the template, rather than adding a random draw the operators would override anyway |
| **O6** | The two-confirmation gate (Supervisor-Operator + Supervisor-QA), pressed via the in-app confirm button, as the control before NG opens and before Shipment OK | **Confirmed and implemented.** Both confirmations are required before an NG case becomes visible and before Shipment OK; each Supervisor may confirm only records of their own kind assigned to them. The only open part is the *control* used to confirm — see O7 |
| **O7** | That the in-app confirm button (identity + timestamp) is acceptable as the sign-off control for go-live, and whether any drawn/captured signature or an email record is still required for audit / ISO | **This is the one item that changes code either way.** The mockup currently captures a drawn signature image; the BRD specifies a confirm button. The project owner has decided to follow the BRD, so the drawn signature is being removed (change set C1) while `signedBy`/`signedAt` and `approverId`/`supervisorSignedAt` are kept. **If BVN's ISO answer is that a drawn signature is required, only the capture UI comes back** — the audit fields are unchanged either way, so the decision stays reversible |
| **O8** | The target date for real email/Teams sending, .xlsx/PDF export and Interlock/Delivery publication — in this phase or a follow-on | **A scheduling decision for BVN.** All three are Canvas / Power Automate work and need no mockup change. `docs/05-power-platform/04-power-automate-guide.md` carries the flow inventory and migration order they depend on |
| **O9** | The Serial format/source (typed vs scanned barcode/QR) and whether it must reconcile with an ERP/SAP master | **Recommend confirming a format now, because it affects the alternate key.** The mockup treats the Serial as free text, normalised to upper case and trimmed, unique within a Production Order. If it must reconcile with SAP, that is a lookup and a validation rule to add before go-live, not after |
| **O10** | Phase 2 (Warehouse) timing, so the reserved Stage model can be validated against the real warehouse process | **The model is ready, the process is not described.** `stage` already carries `Production \| Warehouse` on every record. What is missing is who inspects at the warehouse, against which template, and whether a warehouse inspection pairs with anything. Recommend a short process session before the Canvas build fixes the schema |

---

## Part B — Where the BRD described the mockup incorrectly

BRD v0.3 is written as a reconciliation, and its "Current mockup business logic" column is treated as authoritative. In three rows that column described behaviour the mockup **did not have**. They were not disagreements between v0.2 and the mockup — they were errors of fact about the mockup, and each one had to be decided rather than assumed.

**All three were decided in favour of the BRD and are now implemented.** The BRD text is correct as written; the mockup has been brought to it.

### B1 — FR-08 / FR-15 / §3: confirm button, not a drawn signature

| | |
| --- | --- |
| BRD says | *"Confirmation is a completion / confirm button, not a drawn or captured signature image; it records who confirmed and when."* §3 extends this to the whole document |
| The code did | A canvas the user drew on, stored as `operatorSignatureData`, `qaSignatureData` or `supervisorSignatureData`, with submission refused without one |
| **Now** | `ConfirmSignoffModal` names the confirmer, shows the timestamp being recorded and states what the confirmation means, with one Confirm button. The three signature fields and the three signature `EvidenceType` values are removed; `signSupervisor` no longer takes a signature argument. Identity and timestamp are unchanged |
| Still open | **O7.** If BVN answers that ISO requires a captured signature, only the capture UI returns — the audit fields never depended on it |

### B2 — FR-10: multiple Part Nos. per Production Order

| | |
| --- | --- |
| BRD says | *"Each PO + Part No. tracks Quantity and blocks the Operator from exceeding the target; each product has its own Serial and multiple Part Nos. per PO are supported."* |
| The code did | The exact opposite, deliberately: `validateOrderConsistency` refused a second Part No. on a PO, and `inspectionOrderKey` was the PO alone. The rationale was written in the source — a mistyped Part No. would silently split one order into two targets |
| **Now** | The order line is `PO + Part No.` throughout: order key, session key, quantity guard, Operator progress and QA sampling target. The Serial stays unique within the PO, so the business key and the Dataverse alternate key are unchanged |
| Mitigation | The risk the old rule guarded against is real, so the Part No. field lists the Part Nos. already recorded on that PO and says how many there are. Creating a new line is a deliberate act, not a typo |

### B3 — FR-12: pairing key

| | |
| --- | --- |
| BRD says | *"Cross-check pairs the two records on PO + Serial + product type + round + template as soon as both are present."* |
| The code did | Paired on PO + Serial + round and the opposite kind. A pair on two different template versions still paired, and the difference opened an NG |
| **Now** | Product type and template are part of the key. A mismatched pair therefore never pairs |
| Mitigation | Because the loud NG became silence, `findInspectionsAwaitingCounterpart` reports any signed record with no counterpart — as **Chờ phiếu đối ứng** on the Supervisor dashboard and the Quality Manager report, naming the blocking record where there is one. Creation still forces the second record onto the counterpart's template and refuses a mismatched product type, so the case can only arise from imported data |

---

## What BVN needs to decide, in priority order

1. **O7** — it is the only open item that would reverse committed code (B1 / C1). The confirm button is built; a captured signature would be added back as UI only.
2. **O9** — Serial format and ERP reconciliation, because it affects the alternate key before go-live.
3. **O4** — retention period, which drives storage sizing rather than app behaviour.
4. **O2** — who approves a checklist version before Admin publishes it.
5. Everything else can be answered at baseline without changing the design.
