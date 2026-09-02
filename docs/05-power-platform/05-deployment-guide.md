# Deployment Guide — Moving the Solution to a Customer Environment

How to move the **BVNTestV2** solution from the development environment
(`org9b1e8fbf.crm5.dynamics.com`) into a customer's Power Platform environment, and how to
keep shipping updates afterwards. Written against the solution as inventoried on
2026-09-01; re-verify the component list before any export.

The solution moves **structure, not rows**: tables, flows, the canvas app and connection
references travel in the .zip; templates, lines, shifts, user profiles and configuration
must be seeded separately (§6).

## 1. What is in the solution

| Component | Count | Notes |
| --- | --- | --- |
| Tables (`bvnv2_*`) | 15 | Inspections, Inspection Results, Checklist Templates/Items, BVN Evidences, NG Cases, User Profiles, BVN Lines, BVN Shifts, Order Work Sessions, Sampling Rules, BVN App Configs, BVN App Notifications, Approval Assignment Audits, … |
| Option set | 1 | Role choice on User Profiles (1 Operator … 6 Admin, 7 ProductionManager) |
| Cloud flows | 11 | The `BVN_*` set; `BVN_SignSupervisor` is a draft and imports switched off |
| Canvas app | 1 | CheckListBVN (`99f39e8a-9fa2-4607-9866-3588318b3a2b`) |
| Connection references | 3 | Microsoft Dataverse, SharePoint (`new_sharedsharepointonline_2cf68`), Office 365 Outlook (`bvnv2_sharedoffice365_bvn`, overdue-notification email) |
| Environment variables | 0 | **Gap — fix before export, §2.2** |
| Security roles | 0 | **Gap — fix before export, §2.3** |

## 2. Prepare the development environment

### 2.1 Publish the app

Solution export packages the last **published** canvas app version, not the coauthoring
session. In Studio: **Save**, then **Publish**. Skipping this ships a stale app.

### 2.2 Replace hard-coded SharePoint addresses with environment variables

The evidence flows address `https://3nr4nf.sharepoint.com/sites/BVNTest` and the
`lib_Evidence` library literally. The customer tenant has neither. In the solution:

1. **New → More → Environment variable**, type Text: `bvnv2_SPSiteUrl` (site URL) and
   `bvnv2_SPLibrary` (library name). Leave *Current value* empty so the import wizard
   demands one.
2. Edit every flow with a SharePoint action (at minimum `BVN_EvidenceUpload`) and replace
   the Site Address / Library Name custom values with the variables (they appear under
   *Dynamic content → Environment variables*).
3. Search the remaining flows for `3nr4nf.sharepoint.com` before trusting the list.

Skipping this is possible but poisonous: after a managed import the URLs can only be
changed by laying unmanaged customisations over managed flows, which the next upgrade
then fights with.

### 2.3 Add a security role

App users authenticate inside the app (User Profiles + password), but every session still
reads and writes Dataverse as the signed-in Microsoft account, which therefore needs
table privileges. Create a role **in the solution** — e.g. `BVN App User` with
organisation-level Create/Read/Write/Append/Append To on all 15 tables — so it travels
with the .zip. The alternative, granting customer users System Customizer, hands them
schema-editing rights and fails any security review.

### 2.4 Version

Solutions → BVNTestV2 → ⚙ → bump `1.0.0.0` to `1.1.0.0` (or similar). Upgrades in the
customer environment are matched by unique name + higher version.

## 3. Export

From **Solutions → BVNTestV2 → Export solution**:

| Step | Action |
| --- | --- |
| Publish | Click **Publish** in the export pane (publishes all customisations) |
| Check | *Run solution checker*; resolve anything red |
| Type | Export **Managed** — locked components, clean upgrades, uninstall removes everything |
| Backup | Export a second copy **Unmanaged** and archive it; that is the editable source |

Two .zip files result. The managed one goes to the customer.

## 4. Customer environment prerequisites

| Prerequisite | Requirement |
| --- | --- |
| Environment | A customer environment **with a Dataverse database** |
| Importing account | System Administrator or System Customizer in that environment (an invited guest, or the customer's own admin following this guide) |
| Licences | Dataverse is a premium connector: every end user needs **Power Apps Premium** (per-user) or a **per-app** licence; the flow-owner account's licence covers the flows |
| SharePoint | A site in the customer tenant (e.g. `/sites/BVN`) with a document library mirroring the evidence structure (`Evidence/` folders); note the URL and library name for §5 |
| Mailbox | Decide which mailbox sends the overdue-notification emails; its account signs in to the Outlook connection during import |

## 5. Import

1. In the customer environment: **Solutions → Import solution** → select the managed
   .zip.
2. The wizard stops at the three **connection references** — for each, select or create a
   connection in the customer tenant: Dataverse (deploying/service account), SharePoint
   (an account with contribute rights on the new site), Office 365 Outlook (the sending
   mailbox).
3. Enter the **environment variable values**: the customer's SharePoint site URL and
   library name from §4.
4. After import, open **Solutions → BVNTestV2 → Cloud flows** and confirm all flows are
   **On**. Turn on any that imported off. `BVN_SignSupervisor` stays off — it is a draft
   by design.

## 6. Seed data and grant access

Nothing in this section is optional; the app renders empty screens without it.

| Data | Rows (dev) | Notes |
| --- | --- | --- |
| Checklist Templates | 3 | GEARBOX / MOTOR / GEARMOTOR |
| Checklist Items | 48 | 16 per template, including illustration images (`bvnv2_illustrationdata`) |
| BVN Lines / BVN Shifts | 12 / 3 | |
| Sampling Rules | all | |
| BVN App Configs | 1 | Re-check any URLs stored in it |
| User Profiles | fresh | Create the customer's real staff with roles and passwords — do **not** copy dev demo accounts (OP001, PM001, …) |

Transactional data (Inspections, Results, Evidences, NG Cases, Notifications) is
deliberately not migrated.

Seeding options, easiest first:

1. **Dataverse MCP bulk copy** — with access to the customer org, the master tables can
   be copied across programmatically (approval per write, as always).
2. **Configuration Migration Tool** (`pac tool cmt`) — schema + data .zip, keeps GUIDs
   stable; the right tool for repeatable installs.
3. **Manual entry** through the app's Admin screen — fine for lines and shifts, tedious
   for 48 checklist items.

Then:

- Assign the `BVN App User` security role to every customer Dataverse user.
- **Share the canvas app** with the users or a security group as *User*; share with the
  customer's IT admin as *Co-owner*.

## 7. Verify

Run one inspection end-to-end per persona (Operator → QA → Supervisor → QM/PM):

- Photo upload lands in the **customer's** SharePoint library, not the dev one.
- Cross-check, NG path and both sign-offs behave; timestamps recorded.
- The overdue-notification email arrives from the configured mailbox.
- PDF export (`⎙ In / Xuất PDF`) downloads from the report screen.
- Every flow's run history is green.

## 8. Ongoing updates (ALM)

| Rule | Why |
| --- | --- |
| Change only in the dev environment | The customer copy is managed; edits there create unmanaged layers that block upgrades |
| Bump the version on every export | Upgrade matching |
| Import with **Upgrade** (not Update) | Removes components you deleted in dev |
| Keep the unmanaged export archived per release | It is the recoverable source |

## 9. Failure modes to expect

| Symptom | Cause | Fix |
| --- | --- | --- |
| Import wizard never asks for the SharePoint URL | Environment variables missing from the solution (§2.2 skipped) | Add them in dev, export again |
| Users open the app to a permissions error | No security role assigned (§2.3 / §6) | Assign `BVN App User` |
| Evidence upload fails at runtime | Connection reference bound to an account without site access, or library name mismatch | Rebind the connection; check the variable values |
| Flows exist but nothing happens | Flows imported switched off | Turn them on (§5.4) |
| App opens but every list is empty | Master data not seeded | §6 |
| "Premium" badge blocks users | Missing Power Apps Premium / per-app licences | §4 |
