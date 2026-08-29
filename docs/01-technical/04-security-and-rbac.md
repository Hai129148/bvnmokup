# Security and Role-Based Access

Access control is enforced at three levels, and all three must agree: what appears in the menu, which screen a role may open, and which records a role may read or change. The record-level rules live in `src/domain.ts` and are called from both the UI and the service layer, so a screen can never be more permissive than the service behind it.

## 1. The six roles

| Role | Purpose | Confirms | Sees quality data |
| --- | --- | --- | --- |
| Operator | Inspects every unit of a Production Order | Own Operator records | Own records only |
| QA Inspector | Inspects a sample of the order independently | Own QA records | Own records only |
| Supervisor Operator | Confirms that the Operator performed the work | Operator records assigned to them | Their assigned records |
| Supervisor QA | Confirms that QA performed the work | QA records assigned to them | Their assigned records |
| Quality Manager | Audit and reporting | Nothing | Everything, read-only |
| Administrator | Master data and configuration | Nothing | No inspection data at all |

Two points that are frequently misread:

- **Supervisor Operator and Supervisor QA are separate roles.** Neither can sign the other's records. Splitting them is deliberate: the confirmation certifies that a specific inspector did the work, so it must come from that inspector's own line management.
- **A Supervisor confirmation is not a quality approval.** It is a button press recording who confirmed and when (FR-08). The product verdict comes from the cross-check of the two inspections, not from a Supervisor.

## 2. Navigation and route access

Three tables in `src/App.tsx:961-984` define screen-level access:

**Menu** (`navByRole`) — what the user sees in the navigation bar:

| Role | Menu |
| --- | --- |
| Operator | Dashboard, Inspection, History |
| QA | Dashboard, QA Inspection, History |
| Supervisor Operator | Dashboard, Confirmations, Notifications, History |
| Supervisor QA | Dashboard, Confirmations, Notifications, History |
| Quality Manager | Dashboard, Reports |
| Administrator | Checklist Templates, Administration |

**Reachable routes** (`routeAccessByRole`) — including screens reached by deep link rather than by menu:

| Role | Additional reachable routes |
| --- | --- |
| Operator | `inspection` (the editor), `ng` (re-inspection tasks) |
| QA | `qa-inspection`, `ng` |
| Supervisor Operator / QA | `ng` |
| Quality Manager | none |
| Administrator | none |

**Landing screen** (`defaultRouteByRole`): Dashboard for everyone except the Administrator, who lands on Checklist Templates.

Consequences worth stating explicitly:

- **NG is not a top-level menu for anybody.** Operators and QA reach re-inspection tasks from the Dashboard or History; Supervisors follow them through the Dashboard, notifications and History.
- **The Administrator has no Dashboard, History or Reports**, and therefore no access to inspection data.
- **The Quality Manager has no template rights, no confirmation rights and no NG handling rights** — audit and reporting only.

The guard is in the shell, not in each screen: `canOpenRoute()` checks `routeAccessByRole` on every navigation, and any disallowed route silently falls back to the role's landing screen (`src/App.tsx:1138-1157`). Because the shell is keyed by user and role, changing either tears down all screen state.

```mermaid
flowchart TB
  subgraph U[User]
    A[Menu item or deep link]
  end
  subgraph SH[Shell route guard]
    B{Route allowed for role?}
    C[Render the screen]
    D[Landing screen instead]
  end
  subgraph SV[Service layer]
    E{Identity, role, owner, status}
    F[Perform the write]
    G[Error message, no change]
  end
  A --> B
  B -- yes --> C
  B -- no --> D
  C -- action --> E
  E -- allowed --> F
  E -- refused --> G
```

## 3. Record-level rules

Screen access decides which lists a user can open; these rules decide what is in them.

| Rule | Effect |
| --- | --- |
| `canViewInspectionInHistory` | Operator and QA see only their own records of the matching kind. A Supervisor sees only records assigned to them **and already countersigned**. Quality Manager and Administrator see everything |
| `canEditInspection` | Only the owner, only while the record is a `Draft` |
| `canSupervisorHandleInspection` | A Supervisor may act only on records whose kind matches their role and whose `approverId` is them |
| `canViewNgCase` | An NG case in `PendingSignatures` is hidden from Operator, QA and both Supervisors; afterwards each party sees the cases their own record is part of |
| `canExportReports` | Both Supervisor roles and the Quality Manager |

A draft is visible **only to its owner**. Supervisors receive a record only after the inspector has submitted it.

## 4. What each write operation enforces

Every operation in `StoreValue` re-checks the caller before writing. The pattern is identical throughout: re-read the stored record, confirm the signed-in identity, confirm the role, confirm ownership, confirm the status, then run the domain rules.

| Operation | Enforced |
| --- | --- |
| `saveInspection` | Record is still a `Draft`; the caller's role matches the record kind; the caller owns it; the order session and PO consistency still hold |
| `submitInspection` | Caller is the owning Operator; record still a `Draft`; no duplicate business key; the order line's quantity not exceeded; checklist valid; an active Supervisor is assigned |
| `completeQa` | Same, for the owning QA |
| `createInspection` / `createQaInspection` | Role must be Operator / QA respectively; session snapshot must match; counterpart record must agree on product type, Part No. and template; business key reserved; QA additionally requires sampling to be enabled for the product type |
| `cancelDraft` | Only the owner, only a `Draft` |
| `voidInspection` | Only the owner; a reason is required; not `Draft`/`Cancelled`/`Voided`/`ShipmentOK`; refused once either Supervisor has signed |
| `signSupervisor` | Caller confirms only as themselves; role must match the record kind; `approverId` must be the caller; the record must be submitted and not already confirmed |
| `createReinspection` | Caller must be the named inspector and hold that role; the NG case must satisfy `canStartNextNgRound` |
| `transferPendingApproval` | Administrator only; a reason is required; validated by `validatePendingApprovalTransfer`; writes an audit row |
| Template operations | Only `Draft` versions may be edited, published or deleted; publishing runs `validateTemplateForPublish` and archives the previous active version |
| User, line and shift operations | Referential and lifecycle checks, described below |

Two guards are worth calling out because they protect the integrity of the confirmation rather than the shape of the data:

- **A persistence failure blocks confirming.** If the browser cannot store the record, `submitInspection`, `completeQa` and `signSupervisor` refuse to proceed. A confirmation that was not stored must never be treated as given.
- **A Supervisor cannot confirm on behalf of another.** `signSupervisor` compares the signed-in user with the signer argument before anything else.

## 5. Master-data guards

The Administrator screens cannot create dangling assignments:

- A user cannot be **locked or have their role changed** while records are waiting for their confirmation: `Không thể khóa <id>: còn phiếu chờ xác nhận. Hãy chuyển người xác nhận trước.` The transfer function exists precisely for that case.
- A Supervisor cannot be locked while staff are still assigned to them.
- A user cannot be reactivated onto an inactive line or shift.
- An Operator must have an active Supervisor Operator, a QA an active Supervisor QA.
- Lines and shifts are **deactivated, never deleted**, and only when no user is still assigned.
- Employee code and email are unique; passwords are at least six characters.

## 6. Authentication in the mockup versus the target

The mockup signs in with an employee code and a password stored in `bvnv2_userprofile.bvnv2_password`, behind a simulated Microsoft session. This is mockup scaffolding, and the demo password is shared.

For the real deployment:

| Concern | Target |
| --- | --- |
| Identity | Microsoft Entra ID through the Power Platform; no password column |
| `bvnv2_userprofile` | Keeps role, supervisor, line and shift, linked to the Entra user; the password columns are dropped |
| Screen access | Dataverse security roles and Canvas App role checks mirroring `routeAccessByRole` |
| Record access | Dataverse ownership plus business-unit or team scoping, mirroring `canViewInspectionInHistory` and `canSupervisorHandleInspection` |
| Write enforcement | Plug-ins or Custom API for anything that must not be bypassable from the client — the business key, cross-check, NG transitions and signature checks |
| Evidence | SharePoint library permissions aligned with the Dataverse record scope. Confirmations are not files — they are columns on the inspection row |

The mockup's rule functions transfer unchanged; only the identity source and the enforcement point move.
