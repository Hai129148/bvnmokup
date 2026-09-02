# State, Persistence and Migration

## 1. The single state object

`StoreProvider` (`src/store.tsx:919`) holds one `Persisted` object:

```ts
interface Persisted {
  inspections: Inspection[];
  ngCases: NgCase[];
  checklistItems: ChecklistItem[];
  checklistTemplates: ChecklistTemplate[];
  config: AppConfig;
  users: User[];
  productionLines: ProductionLine[];
  workShifts: WorkShift[];
  notifications: AppNotification[];
  orderSessions: OrderWorkSession[];
  approvalAudits: ApprovalAssignmentAudit[];
}
```

Alongside it sit three pieces of session state that are intentionally **not** persisted with the data: the signed-in user (in `sessionStorage`, so a new tab starts signed out), `persistenceError`, and an in-memory set of reserved business keys that simulates a Dataverse alternate-key conflict.

## 2. The service API

`StoreValue` (`src/storeContext.ts`) is the entire contract between screens and data: the collections above, plus operations grouped as follows.

| Group | Operations |
| --- | --- |
| Session | `login`, `logout`, `changeOwnPassword` |
| Inspection lifecycle | `createInspection`, `createQaInspection`, `saveInspection`, `submitInspection`, `completeQa`, `cancelDraft`, `voidInspection`, `createReinspection` |
| Confirmation | `signSupervisor`, `transferPendingApproval` |
| Notifications | `markNotificationRead`, `markAllNotificationsRead` |
| Templates | `createChecklistVersion`, `publishChecklistVersion`, `deleteChecklistVersion`, `updateChecklistTemplate`, `addChecklistItem`, `updateChecklistItem`, `deleteChecklistItem` |
| Master data | `addUser`, `updateUser`, `toggleUser`, `changeUserRole`, line and shift add/update/delete/restore, `updateConfig` |

Conventions that the Power Platform port should keep:

- Writes return `string | null`: a Vietnamese message or success. Business failures are not exceptions.
- The two `create*Inspection` functions throw instead, because the caller needs the created record and there is no meaningful partial result.
- Reads are filtered for the signed-in user before they leave the store: notifications and order sessions are already scoped by recipient and owner.

## 3. Read path

```mermaid
sequenceDiagram
  autonumber
  participant App
  participant Store as initialState()
  participant LS as localStorage
  participant Map as dataverse.ts readers
  participant Norm as normalisers
  App->>Store: mount
  Store->>LS: read snapshot key
  alt snapshot present and schemaVersion === 2
    LS-->>Store: Dataverse-shaped JSON
    Store->>Map: usersFromDataverse, inspectionsFromDataverse, ...
    Map-->>Store: application objects
    Store->>Norm: normalise users, config, templates, approvers, drafts
    Norm->>Norm: derive or restore order sessions, attach legacy links
    Norm->>Norm: refresh open NG descriptions, rebuild notifications
    Norm-->>Store: consistent state
  else missing, unparseable or older version
    Store->>Store: fall back to seed data from src/data.ts
  end
```

Two behaviours in this path are deliberate and easy to lose in a rewrite:

- **Seed records are re-added if absent.** Stored inspections and NG cases are merged with the seed set so the demo dataset survives partial writes.
- **A missing template table triggers repair, not failure.** When `bvnv2_checklisttemplate` is absent, records are re-pointed at the default template of their product type, and the built-in checklist definitions are used.

## 4. Write path

Every change goes through `setState`, and an effect serialises the whole state on each change:

```text
setState -> effect -> toDataverseSnapshot(state) -> JSON -> localStorage
```

If serialisation or storage fails — the realistic case being a photo-heavy quota overflow — the error is caught, logged, and surfaced as `persistenceError`:

> `Không thể lưu bản nháp hoặc ảnh vào trình duyệt. Hãy giảm số lượng ảnh và thử lưu lại trước khi rời màn hình.`

While that error stands, **signing and submitting are refused** in `submitInspection`, `completeQa` and `signSupervisor`. A signature that was not stored must never be treated as given. The UI keeps working so the user can remove photos and retry.

The storage key is versioned: `bvn-checklist-dataverse-v4-separated-supervisors-order-sessions`. Changing the shape means changing the key.

## 5. Normalisers

These run on load and are the reference implementation for a real data migration.

| Normaliser | What it repairs |
| --- | --- |
| `normalizeUsers` | Maps the legacy single `Supervisor` role to `SupervisorOperator`; re-adds missing seed supervisors; fills in email and password defaults; re-points each Operator and QA at an active supervisor **of the correct role** |
| `normalizeConfig` | Clamps sampling rates to 0-100, disables a rule with a zero rate, guarantees at least one photo slot, and converts the legacy flat `motorSamplingRate` / `gearMotorSamplingRate` fields into per-product-type rules |
| `normalizeTemplates` | Renames the old `... 16 Point` naming to `... Checklist`, folds `Retired` into `Archived`, backfills created and published metadata |
| `normalizeChecklistItems` | Defaults `required` and `active` to true |
| `normalizeInspectionDraft` | Drops the obsolete `reservationExpiresAt`, converts the removed `DraftExpired` status back to `Draft`, and backfills the mandatory overall photo **only for mock seed records** — never for real user data, because inventing evidence would corrupt the audit trail |
| `normalizeApproverAssignments` | Fills an empty `approverId` from the inspector's supervisor |
| `normalizeProductionLines` / `normalizeWorkShifts` | Recreate catalogue entries that users still reference, so an assignment never dangles |
| `attachLegacyOrderSessionLinks` | Links pre-session drafts to their session, only when exactly one candidate matches |
| `deriveOrderSessions` | Rebuilds sessions from inspection history when none are stored |
| `refreshOpenNgDescriptions` | Regenerates the text of open NG cases from the current records |
| `normalizeNotifications` | Rebuilds, filters and deduplicates notifications (see `05-notifications-and-events.md`) |

`normalizeInspectionDraft` is worth reading in full before porting: it is the clearest statement of the principle that migration may repair *shape*, but must never fabricate *evidence*.

## 6. Snapshot serialisation

`toDataverseSnapshot()` (`src/dataverse.ts:1180`) converts state into the table set described in `02-data-model.md` and, while doing so, computes what a real Dataverse would compute server-side:

- the three `islatest*` flags, from `latestRoundInspections` and `latestConfirmedProductQualityUnits`;
- the alternate key `bvnv2_inspectionuniquekey`, including the `|VOID:<id>` suffix that releases the key for cancelled and voided rows;
- normalised `*norm` columns for delegable filtering;
- point results flattened into `bvnv2_inspectionresult`;
- evidence split into `lib_Evidence` files and `bvnv2_evidence` metadata, including inactive rows;
- configuration split into the singleton `bvnv2_appconfig` row and three `bvnv2_samplingrule` rows.

Each reader (`*FromDataverse`) is guarded by `isDataverseShape()`, which checks for a marker column and ignores rows written in an older, non-Dataverse shape instead of importing corrupt data. Round-trip fidelity is covered by tests in `src/dataverse.test.ts`.

## 7. Order sessions as derived state

Order sessions are maintained as a side effect of inspection writes rather than by an explicit user action:

- `upsertOrderSession` creates or updates the session for a record's owner, role and PO, and pauses that user's other active session in the same role — one active order at a time per role, with others resumable.
- `refreshOrderSessionProgress` recomputes progress after every create, submit, cancel or void, and flips the session to `Completed` when the target is reached. For QA the target comes from the session snapshot, not from current configuration, so changing a sampling rate mid-order does not move the goalposts.

## 8. Migration to Dataverse

Because the stored document is already the target schema, migration is an import rather than a transformation:

1. Create the tables, columns, choice sets and alternate keys from `02-data-model.md`.
2. Import the snapshot table by table in dependency order: users, lines, shifts, templates, items, config, sampling rules, order sessions, inspections, results, evidence, NG cases, notifications, audits.
3. Move Base64 evidence into `lib_Evidence`, writing `bvnv2_evidence` metadata with the file id, path, hash and sync status.
4. Move the `islatest*` and unique-key computations into a plug-in, so they are maintained server-side.
5. Replace the escalation effect with a scheduled flow.
6. Replace the password columns with Entra ID authentication.

The normalisers in section 5 map one-to-one onto the data-cleansing step of that import.

## 9. Known mockup-only behaviour

| Mockup | Reason | Target |
| --- | --- | --- |
| Base64 photos inside the record | No file service in the browser | Files in `lib_Evidence` |
| Passwords in `bvnv2_userprofile` | No identity provider | Entra ID |
| Whole state rewritten on each change | Simplicity | Per-record writes |
| `islatest*` computed on serialise | No server | Plug-in |
| Escalation as a React effect | No scheduler | Scheduled flow |
| Notification cap of 200 rows | Storage quota | Retention policy instead |
