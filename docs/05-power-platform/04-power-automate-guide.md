# Power Automate Guide

The asynchronous half of the system: what must be a flow, what must be a plug-in, what
must stay in the app, and the platform limits that decide.

The event catalogue, deduplication rules and lifecycle are already documented in
[../01-technical/05-notifications-and-events.md](../01-technical/05-notifications-and-events.md).
This document covers implementation and its failure modes.

## 1. Flow, plug-in, or app?

The single most consequential decision in this build. Getting it wrong produces an app
that works in demo and corrupts data in production.

| Property | Plug-in | Flow | Canvas app |
| --- | --- | --- | --- |
| Runs inside the transaction | **Yes** (synchronous) | No | No |
| Can be bypassed by a user | No | No | **Yes** |
| Guaranteed to run on every write path | **Yes** | Only on the trigger's path | No |
| Latency | ms | seconds | immediate |
| Retries safely | Rolls back | **Needs idempotency** | n/a |
| Can call external services | Awkward | **Yes** | Via connector |
| Debuggable by a maker | Poorly | **Well** | Well |

**Use a plug-in when the rule must hold no matter how the row was written** — the Canvas
app, a flow, a bulk import, or someone with the Dataverse connector.

**Use a flow for orchestration, notification, files and anything external.**

**Use the app only for owned, low-risk writes** — saving a draft the user owns.

### The four operations that must be plug-ins

Restating from [03-coding-conventions.md](03-coding-conventions.md) §3, because this is
where it gets implemented:

1. **`bvnv2_inspectionuniquekey`, including the `|VOID:` suffix.** Stamp on Create and on
   status change. If a Cancelled row keeps the unmodified key, that PO + Serial + Kind +
   Round is blocked forever and nobody will know why. See
   [02-dataverse-binding.md](02-dataverse-binding.md) §3.
2. **Cross-check.** Reads both records, writes `bvnv2_crosscheckoutcome` and
   `bvnv2_crosscheckat` to both, decides NG. Must be atomic — a half-completed cross-check
   leaves one record claiming a conclusion the other does not share.
3. **NG creation.** Fires on `Mismatched OR MatchedFail`. Never client-decided.
4. **`ShipmentOK`.** The terminal release, requiring identical records, all `Pass`, and
   both confirmations. No `Patch()` from a screen may write it.

Plus the three precomputed round booleans (`bvnv2_islatestround`,
`bvnv2_islatestoperationalround`, `bvnv2_islatestcompletedqualityround`), which have to be
recomputed whenever a round is created or completed — a per-group maximum has no delegable
Power Fx expression, which is exactly why the columns exist.

## 2. Flow inventory

| Flow | Trigger | Purpose |
| --- | --- | --- |
| `BVN Notify Confirmation Requested` | Dataverse — on Update of `bvnv2_inspection`, `bvnv2_submittedat` changes | Create a `SupervisorConfirmationRequested` notification for the assigned Supervisor |
| `BVN Notify NG Opened` | Dataverse — on Create of `bvnv2_ngcase` where status becomes `Open` | Notify Operator, QA and both Supervisors |
| `BVN Notify Reinspection` | Dataverse — on Create of `bvnv2_inspection` where `bvnv2_reinspectionround > 1` | Notify the inspector concerned |
| `BVN Escalate Overdue Confirmations` | Scheduled, hourly | Raise `SupervisorConfirmationOverdue` past `approvalEscalationHours` |
| `BVN Resolve Notifications` | Dataverse — on Update of `bvnv2_inspection`, `bvnv2_supervisorsignedat` changes | Mark related notifications read and resolved |
| `BVN Upload Evidence` | Canvas — called from the app | Write the file to `lib_Evidence`, create the `bvnv2_evidence` row |
| `BVN Archive Evidence` | Canvas | Soft-delete: `bvnv2_isactive = false` |
| `BVN Export Report CSV` | Canvas | Build and return the CSV for `Xuất Excel (CSV)` |
| `BVN Export Report PDF` | Canvas | Render and return the PDF for `In / Lưu PDF` |
| `BVN Aggregate Report Metrics` | Scheduled, nightly | Pre-aggregate the reporting figures |

Naming: `BVN` + verb + noun. Every flow lives in the solution and binds its connectors
through connection references.

## 3. Notifications

### Deduplication is not optional

The event key is `type:sourceId:recipientId:R{round}`
(`notificationEventKey`, `src/notifications.ts:25-32`), stored as an **alternate key** on
`bvnv2_notification.bvnv2_eventkey`.

**Flows retry.** A Dataverse trigger can fire more than once for what is logically one
event — a retry after a transient failure, a concurrent update, a re-run from run history.
Without the alternate key, every retry produces a duplicate work item in a Supervisor's
bell, and the first thing they lose faith in is the queue.

Use **Upsert** against the alternate key, not Create. Upsert on an alternate key is
idempotent by construction; a "check if exists, then create" pattern has a race window and
will eventually lose it.

The round is part of the key deliberately: each re-inspection round is genuinely new work
and must notify again.

### Type → severity is fixed

`src/notifications.ts:17-23`. A flow must not choose a severity independently:

| Type | Severity |
| --- | --- |
| `SupervisorConfirmationRequested` | `warning` (2) |
| `SupervisorConfirmationOverdue` | `critical` (3) |
| `NgOpened` | `critical` (3) |
| `ReinspectionRequested` | `warning` (2) |
| `ShipmentOK` | `success` (4) |

### `ShipmentOK` is modelled but not pushed

`src/notifications.ts:191` filters it out during normalisation. It is a terminal state to
look up in History, not an action anyone must take. **Do not "fix" this** by pushing it to
the bell — it would bury the two critical types under routine success traffic.

### Message shape

`<PO> · <Serial> · Phiếu <code> · R<round> · <detail>`, so a recipient identifies the unit
without opening the notification. Titles and details are Vietnamese, verbatim from
[../01-technical/05-notifications-and-events.md](../01-technical/05-notifications-and-events.md) §2.

### Resolution is automatic

Notifications are never deleted and users never tidy them. Resolution happens on the
triggering event: a Supervisor signs → confirmation notifications for that record are
marked read **and** resolved; a record is voided → its unresolved notifications resolve;
an Administrator transfers a pending record → the outgoing Supervisor's request resolves
and a fresh one is created for the new approver.

`BVN Resolve Notifications` owns the first two. The transfer path is part of the transfer
operation itself, so both sides move together.

### Escalation

`BVN Escalate Overdue Confirmations` runs hourly and raises
`SupervisorConfirmationOverdue` for submitted records unconfirmed beyond
`bvnv2_approvalescalationhours` (default 8, from `bvnv2_appconfig`).

Read the threshold from the config row, not from a flow constant — it is configurable in
the Admin screen and a hard-coded 8 makes that setting a lie.

Filter server-side in the trigger query. Retrieving all submitted records and filtering in
the flow will hit the pagination limit long before it hits a correctness problem, and then
it will hit both.

## 4. Evidence upload

The one path where Canvas alone is insufficient: the file goes to SharePoint
`lib_Evidence`, the metadata row goes to Dataverse `bvnv2_evidence`, and the two must
agree.

```text
App: AddMediaButton captures
  → Patch bvnv2_evidence  { syncstatus: Pending }   (row first, so the UI has something)
  → BVN Upload Evidence.Run(file, inspectionId, pointCode, evidenceType)
      → SharePoint: create file in lib_Evidence
      → Dataverse: patch the row { fileid, filepath, syncstatus: Synced, uploadedat }
      → return { ok, message }
  → App: on failure, patch { syncstatus: Error }
```

**Create the metadata row before the upload, not after.** `bvnv2_syncstatus` exists
precisely so the UI can show `Pending` / `Uploading` / `Error`, and the mockup already
renders those states with `aria-live` on `.evidence-upload-status`. A row that only
appears after a successful upload gives the user nothing to look at during the wait and
nothing to retry on failure.

**Limits that will bite:**

| Limit | Value | Consequence |
| --- | --- | --- |
| Canvas → flow file payload | ~30 MB, practical limit far lower | Compress before upload |
| Base64 inflation | +33% | A 5 MB photo is ~6.7 MB on the wire |
| SharePoint items per view | 5,000 | Partition `lib_Evidence` by PO or month |
| Flow request timeout | 120 s synchronous | Long uploads need the async pattern |

At ~16 points × up to 3 photos, plus 6 overall photos and 3 signatures, one unit can
produce **50+ files**. A 100-unit PO is 5,000 files — the SharePoint list view threshold,
exactly. **Partition the library from day one**; retrofitting it after you cross the
threshold is far more painful.

`bvnv2_contenthash` supports deduplication. Use it: an operator re-submitting after a
validation failure should not upload the same photos twice.

`BVN Archive Evidence` sets `bvnv2_isactive = false` and writes the archive entry. **It
never deletes the SharePoint file.** Evidence is archived, never dropped.

## 5. Reporting and export

### Do not aggregate in Power Fx

The Reports screen computes trends, product mix, a Pareto of top failing points, and
Fail/NG by line — all across a date range over the largest table in the system.

`GroupBy` is not delegable. Neither is `AddColumns` before `Filter`. A report screen built
from Power Fx aggregations returns numbers computed over the first 500 rows it happened to
retrieve, and it does not say so.

**`BVN Aggregate Report Metrics` runs nightly** and writes pre-aggregated rows the app
reads directly. If near-real-time is required, add an on-demand refresh button that calls
the same flow for a narrower range — do not move the aggregation back into the app.

`TODO(decide):` whether nightly is sufficient or the Quality Manager needs intraday
figures. This affects flow frequency and whether a summary table is needed.

### CSV export

`BVN Export Report CSV` builds the file server-side and returns it. Two reasons not to
build it in Power Fx: the same delegation problem, and **the Canvas viewer sandbox blocks
downloads the page starts itself**.

Return the file through the flow response and hand the user a link, or write it to
SharePoint and return the URL.

### PDF export

The `In / Lưu PDF` action has no Canvas equivalent — there is no print stylesheet and no
`window.print()`. The mockup's `@media print` block (`src/styles.css:5305-5325`) does not
port.

Options, in order of preference:

1. **Power Automate + a Word template** — populate a template, convert to PDF with the
   *Convert Word Document to PDF* action, return the file. Best fidelity, and the layout
   lives somewhere a non-developer can edit.
2. **Paginated report (Power BI Report Builder)** embedded or exported. Best for the
   chart-heavy report; heavier to set up.
3. **HTML → PDF via a premium connector.** Most control, highest cost and licensing
   friction.

Recommend option 1 for the inspection record and option 2 for the analytics report — they
are different documents with different needs.

## 6. Platform limits

### Power Automate

| Limit | Value | Notes |
| --- | --- | --- |
| Flow run duration | 30 days (standard) | Not a constraint here |
| Synchronous response | 120 s | A Canvas-called flow must answer inside this |
| Actions per run | 500 (default) | Loop-heavy flows hit this |
| Apply-to-each concurrency | 20 default, 50 max | Raising it multiplies API calls |
| Trigger polling | 1 min minimum | Dataverse triggers are event-based, not polled |
| Dataverse list rows page | 5,000 | Pagination must be enabled explicitly |
| Requests per 24 h per user | Licence-dependent | The nightly aggregation is the risk |

**`Apply to each` over Dataverse rows is the classic mistake.** A loop that patches rows
one at a time consumes an API call per row and will hit both the action limit and the
request entitlement. Use a bound action, a batch, or move the work to a plug-in.

### Canvas → flow

- The flow must respond within **120 s** or the app sees a timeout.
- Anything longer needs the async pattern: start the work, return immediately, and have
  the app watch a status column — which is exactly what `bvnv2_syncstatus` is for.
- Only one `Respond to a Power App` action per flow, and it must be reachable on every
  path. A flow that returns on the success branch but falls off the end of the failure
  branch leaves the app waiting the full timeout.

### Dataverse

| Limit | Value |
| --- | --- |
| Delegation (Power Fx) | 500 rows default, 2000 maximum |
| Plug-in execution | 2 minutes |
| Columns per table | 1,024 |
| Alternate keys per table | 5 |
| Rows per `$batch` | 1,000 |

The 5-alternate-key limit is worth tracking: `bvnv2_inspection` already uses one
(`bvnv2_inspectionuniquekey`), `bvnv2_notification` one, `bvnv2_checklistitem` one,
`bvnv2_appconfig` one, `bvnv2_evidence` one. There is room, but not much on any single
table.

## 7. Error handling

**Configure run-after on every action that can fail**, and give each flow a terminal
failure path that records what happened. A flow that fails silently in a Dataverse trigger
produces a record with no notification and no trace — the Supervisor simply never learns
there is work waiting.

**Return a message, not a fault.** Business failures come back as
`{ ok: false, message: "<Vietnamese text>" }` for the app to display. Reserve genuine
faults for infrastructure problems.

**Make every flow idempotent.** Triggers retry. Upsert on alternate keys; check for a
terminal state before transitioning; never assume a flow body runs exactly once.

**Log the correlation.** Include the inspection code and round in every trace so a run in
history can be matched to a record without guessing.

## 8. Migration order

Build in dependency order; each step is verifiable before the next.

1. Solution, publisher (`bvnv2_`), environment variables, connection references.
2. Choice definitions — **integers exactly as specified**, including the forced
   `statuscode` 2 on closed states.
3. Catalogue tables: `bvnv2_line`, `bvnv2_shift`, `bvnv2_userprofile`, `bvnv2_appconfig`,
   `bvnv2_samplingrule`.
4. Template tables: `bvnv2_checklisttemplate`, `bvnv2_checklistitem`.
5. Operational tables: `bvnv2_orderworksession`, `bvnv2_inspection`,
   `bvnv2_inspectionresult`.
6. Alternate keys and the normalised columns.
7. Plug-ins: unique key → cross-check → NG creation → ShipmentOK → round booleans.
8. `bvnv2_ngcase`, `bvnv2_notification`, `bvnv2_approvalassignmentaudit`.
9. `lib_Evidence`, `bvnv2_evidence`, the upload and archive flows.
10. Notification and escalation flows.
11. The Canvas app — see
    [01-authoring-guide.md](01-authoring-guide.md).
12. Reporting aggregation and the export flows.
13. Security roles and record-level scoping.

**Plug-ins before the app.** If the app is built first, every screen gets written against
data whose invariants are not yet enforced, and the first plug-in you add will break
formulas that were quietly relying on their absence.
