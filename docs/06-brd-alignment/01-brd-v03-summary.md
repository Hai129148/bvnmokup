# BRD v0.3 — Summary

Source document: `BRD_BVN_Online_Checklist_16Point_v0.3.pdf`, held in this folder.

| | |
| --- | --- |
| Title | Online Checklist 16 Point – Digital Outgoing Inspection – BRD |
| Version | 0.3 — *Reconciled with the interactive mockup*, for review |
| Date | 29 Aug 2026 |
| Prepared by | Kademia Ltd |
| Prepared for | Bonfiglioli Vietnam (BVN) — KCN Long Đức, Long Thành, Đồng Nai |
| Status | Reconciled with mockup-confirmed business logic — **pending BVN approval to baseline v1.0** |
| Supersedes | BRD v0.2 (23 Jul 2026), which remains valid for every section v0.3 does not override |

## 1. What this revision is

v0.3 does not add new scope. It takes the business logic that was decided while building this mockup and writes it back into the BRD, so that the two documents agree before the Canvas build starts. Every functional requirement now carries a **Mockup status** column.

The BRD states its own precedence rule:

> Where the mockup and the earlier BRD disagree, the mockup wording prevails and is treated as the agreed requirement, unless BVN directs otherwise at baseline.

That rule is why most rows are marked *Met* — and why the three rows where the BRD describes the mockup **incorrectly** matter so much. Those are covered in `03-open-items.md`.

## 2. Colour coding used by the BRD

| Colour | Meaning |
| --- | --- |
| Amber | Change introduced after the onsite visit, already in v0.2, carried forward |
| Pink — "Differs from BRD" | A confirmed change in the mockup that overrides the original v0.2 wording. A decision, not a gap |
| Green — "Partially met" | Behaviour exists in the mockup but must be completed when moving to the production Canvas app, Dataverse/SharePoint and Power Automate |

Status values in the requirement table: **Met** = implemented as written; **Met+** = met and extended; **Differs** = confirmed change; **Partial** = to be completed on the Canvas build.

## 3. Revision history

| Ver. | Date | Change summary |
| --- | --- | --- |
| 0.1 | 27 Jun 2026 | Initial draft derived from URS Rev. 0 |
| 0.2 | 23 Jul 2026 | Onsite visit: multi-photo evidence, dual e-signature, Operator 100 % vs QA sampling with cross-check and NG handling, email approval workflow, phased scope, SharePoint confirmed, schedule under 10 weeks |
| 0.3 | 29 Aug 2026 | Reconciled with the interactive mockup — see the decisions below |

## 4. Decisions locked by v0.3 (§2)

These supersede the corresponding v0.2 wording:

1. **Authentication** uses internal accounts and passwords for role assignment. Microsoft / Entra ID SSO is **not** in scope (FR-01).
2. **The checklist is template-driven and dynamic** — Admin may add or remove points, so the count is not fixed at 16 (FR-03).
3. **Pass / Fail only.** N-A has been removed. A note plus at least one photo is mandatory on Fail (FR-04, FR-05).
4. **An overview photo is always mandatory**; the separate rule tying photos to point 16 (stamp/label) is dropped (FR-05).
5. **Product data is extended** with Production Order and product Serial, used to pair the Operator and QA records (FR-06).
6. **QA selects the physical sample** and enters or scans the Serial manually; the system does not pre-select a random sample (FR-11).
7. **Cross-check pairs the two records on PO + Serial + product type + round + template** as soon as both are present (FR-12).
8. **Confirmation is a completion / confirm button** — a Confirm action that marks the work as done, not a drawn or captured signature image. It records the identity of the person who confirmed and the timestamp (FR-08).
9. **NG results and the final Shipment OK are held** until two Supervisor confirmations are captured — one on the Operator side and one on the QA side (FR-08, FR-12, FR-13, FR-16).
10. **The Supervisor confirms in the application**; there is no email approve/reject and no Approved/Rejected status (FR-15).
11. **Real email/Teams sending, true .xlsx/PDF generation and live status publication** to Interlock/Delivery are deferred to the Canvas / Power Automate build (FR-14, FR-16, FR-20, FR-21).

## 5. Roles (§3)

The Supervisor role is split in two so the two required confirmations can be applied independently on the Operator and QA sides. Throughout the BRD, **"confirm" means pressing the completion / confirm button in the app — not drawing or capturing a signature image.**

| Role | Screens / Access | Key responsibilities |
| --- | --- | --- |
| Operator | Login, Navigation, Checklist, History & Dashboard | Inspect 100 % of units, record Pass/Fail, capture mandatory overview photo and Fail evidence, confirm and submit. May void a wrongly-sent sheet before Supervisor confirmation (audited) |
| Quality Assurance | Login, Checklist (QA mode), History & Dashboard | Select the physical sample, enter/scan the Serial, record QA results for pairing and cross-check, handle NG |
| Supervisor – Operator | History & Dashboard, Notification, Confirm | Press confirm to sign off the Operator record. One of the two confirmations required before NG opens or Shipment OK is reached |
| Supervisor – QA | History & Dashboard, Notification, Confirm | Press confirm to sign off the QA record. Second of the two required confirmations |
| Quality Manager | Report Export, Dashboard | Audit, analyse quality trends, export for audit |
| Admin | Template Mgmt, User & Role Mgmt | Manage dynamic templates and versions (add/edit/delete points, guidance images), users/roles, Line/Shift, QA sampling ratio per product type |

This matches the mockup's six roles and their screen access exactly (`docs/01-technical/04-security-and-rbac.md`).

## 6. Work the BRD defers to the Canvas build (§5)

Not gaps in the design — work that shifts to the production build and should be scheduled in the build sprints:

- Real email / Teams delivery of results and alerts via Power Automate, with a configurable recipient list (FR-14, FR-21).
- True .xlsx and PDF generation for audit export, replacing browser print and CSV (FR-20).
- Publication of the Shipment OK status to the Interlock and Delivery consumers over the reserved interface (FR-16).
- Immediate Fail alert at the moment of capture, in addition to the post-confirmation NG notification (FR-21).
- Warehouse (Phase 2) roles, screens and workflow, building on the Stage field and reserved mapping already in the model (FR-22).

None of these require a change to this mockup.

## 7. What happens next

1. BVN answers the ten open items (`03-open-items.md`).
2. The BRD is baselined to v1.0 as the agreed basis for the Canvas build, testing and acceptance.
3. The four requirements where the mockup and the BRD genuinely differ are implemented in the mockup, or the BRD is corrected — see `02-traceability-matrix.md`.

All other sections of BRD v0.2 — objectives, non-functional requirements, data and reporting, integration, assumptions, acceptance — remain valid and are carried forward unchanged except where a reconciliation in v0.3 overrides them.
