# Architecture Overview

## 1. What this application is

The repository holds a functional mockup of the **BVN Online Checklist 16 Point** system: a shop-floor quality application in which a production Operator and a QA Inspector independently inspect the same physical unit against a versioned checklist, the system automatically cross-checks the two results, opens an NG case when they disagree or when anything failed, and releases the unit as *Shipment OK* only when both records are identical, everything passed, and both Supervisors have countersigned.

The mockup is not a throwaway prototype. It is written as an **executable specification** for the Power Platform implementation:

- every business rule is a pure function, free of React;
- every persisted record is already shaped as a Dataverse row;
- the browser-local persistence is a swappable adapter, not a design assumption.

## 2. Layering

```mermaid
flowchart TD
  subgraph P[Presentation]
    A["App.tsx<br/>screens and forms"]
  end
  subgraph S[Service and state]
    B["store.tsx<br/>orchestration"]
    C["storeContext.ts<br/>StoreValue API"]
    D["storeLogic.ts<br/>record transforms"]
  end
  subgraph R[Domain]
    E["domain.ts<br/>business rules"]
    F["notifications.ts<br/>event rules"]
  end
  subgraph D2[Persistence]
    G["dataverse.ts<br/>table mapping"]
    H["localStorage<br/>snapshot v2"]
    I["data.ts<br/>seed and defaults"]
  end
  A -->|useStore| C
  C --- B
  B --> D
  B --> E
  B --> F
  B --> G
  G --> H
  I --> B
```

| Layer | Files | Responsibility | Must not do |
| --- | --- | --- | --- |
| Presentation | `App.tsx`, `styles.css` | Screens, navigation, forms, capture of photos and signatures | Decide business outcomes, compute permissions from scratch |
| Service and state | `store.tsx`, `storeContext.ts`, `storeLogic.ts` | Orchestrate a use case end to end: authorise, validate, write, notify | Contain React-specific branching in rules |
| Domain | `domain.ts`, `notifications.ts` | Pure, testable rules: validation, comparison, keys, permissions, message text | Touch React or storage; timestamps are injected, not read implicitly |
| Persistence | `dataverse.ts`, `data.ts` | Map application objects to and from Dataverse rows; hold seed data | Contain workflow decisions |

The dependency direction is strictly downward. `domain.ts` imports only types, which is what makes the rules portable to Power Fx or a plug-in without rewriting them.

## 3. Runtime composition

```text
main.tsx
+-- <App>                       src/App.tsx:7130
    +-- <StoreProvider>         src/store.tsx:919   state, persistence, all write operations
        +-- <AppDialogProvider> src/App.tsx:317     confirm and prompt dialogs, no window.confirm
            +-- <SessionRoot>   src/App.tsx:7122
                +-- <Login>     when no user is signed in
                +-- <Shell>     src/App.tsx:1101    navigation, route guard, notification bell
```

`Shell` is keyed by `${user.id}-${user.role}`, so switching identity or role tears down all screen state instead of leaking a previous user's draft into the new session.

## 4. The service contract

`StoreValue` in `src/storeContext.ts` is the whole surface the UI is allowed to use: 12 read collections and 30 operations. It is deliberately written in a style that ports directly to Power Platform:

- Every write returns `string | null` — a Vietnamese error message, or `null` for success. There are no thrown exceptions for business failures, except in the two `create*Inspection` functions where the caller needs the created record back.
- No operation trusts its arguments. Each one re-reads the stored record, re-checks ownership, role and status, and re-runs the same domain rules the UI already ran. UI validation is convenience; service validation is the contract.
- Nothing in the UI writes state directly; no setter is exposed.

```mermaid
sequenceDiagram
  autonumber
  actor User
  participant UI
  participant Store
  participant Rules
  participant Data
  participant Notify
  User->>UI: performs an action
  UI->>Store: operation(args)
  Store->>Store: authorise: identity, role, ownership, status
  Store->>Rules: pure validation and comparison
  alt rule rejects
    Rules-->>Store: message
    Store-->>UI: message, no state change
  else rule accepts
    Store->>Data: write records into snapshot v2
    Store->>Notify: create workflow notifications, deduplicated
    Store-->>UI: null
  end
```

## 5. Persistence model

State is held in one `Persisted` object and written to `localStorage` on every change, but it is **serialised through `toDataverseSnapshot()`** rather than stored as application objects. The stored document is therefore a set of Dataverse tables:

`bvnv2_inspection`, `bvnv2_inspectionresult`, `bvnv2_checklisttemplate`, `bvnv2_checklistitem`, `bvnv2_userprofile`, `bvnv2_line`, `bvnv2_shift`, `bvnv2_orderworksession`, `bvnv2_ngcase`, `bvnv2_notification`, `bvnv2_approvalassignmentaudit`, `bvnv2_appconfig`, `bvnv2_samplingrule`, `bvnv2_evidence`, and the SharePoint library `lib_Evidence`.

On load, `initialState()` (`src/store.tsx:800`) reads the snapshot, maps it back through the `*FromDataverse` readers, and runs normalisers that migrate older shapes: the legacy single `Supervisor` role, expired-draft statuses, missing order-session links, polymorphic notification rows. That is the same work a real migration performs, so the migration logic already exists and is covered by tests.

Photos and signatures are Base64 strings inside the snapshot in the mockup. This is the one place where the mockup deliberately diverges from the target design: a quota failure is caught, surfaced as `persistenceError`, and **blocks signing and submitting** (`src/store.tsx:1163`), because a signature that was not stored must never be treated as given.

## 6. Target Power Platform architecture

```mermaid
flowchart LR
  subgraph Client[Canvas App]
    S1[Inspection screens]
    S2[Dashboard, History, Reports]
    S3[Admin and Template screens]
  end
  subgraph Logic[Business logic]
    L1["Power Fx service layer<br/>mirrors StoreValue"]
    L2["Plug-ins and Custom API<br/>cross-check, NG, keys"]
  end
  subgraph Store[Storage]
    T1[(Dataverse bvnv2_ tables)]
    T2[(SharePoint lib_Evidence)]
  end
  subgraph Flow[Power Automate]
    F1[Notification and escalation flow]
  end
  S1 --> L1
  S2 --> L1
  S3 --> L1
  L1 --> T1
  L1 --> T2
  L2 --> T1
  T1 --> F1
  F1 --> T1
```

Mapping guidance carried by the mockup:

| Mockup construct | Power Platform target |
| --- | --- |
| `StoreValue` operation | One Power Fx named formula or one Custom API, same name, same `string \| null` result |
| `domain.ts` function | Power Fx formula, or a C# plug-in where it must be server-enforced, as with `inspectionUniqueKey` and the cross-check |
| `inspectionUniqueKey` | Dataverse **alternate key** on `bvnv2_inspection.bvnv2_inspectionuniquekey` |
| `deriveOverdueNotifications` | Scheduled Power Automate flow |
| `createWorkflowNotification` plus `eventKey` | Rows in `bvnv2_notification`, deduplicated on `bvnv2_eventkey` |
| Base64 photo held in state | File in `lib_Evidence` with a metadata row in `bvnv2_evidence` |
| `*norm` columns | Real Dataverse columns, written on save, used for delegable `StartsWith` filters |

## 7. Design rules the implementation must preserve

1. **Rules live outside the screen.** Anything that decides an outcome belongs in `domain.ts`, not in a component, so Canvas and any future client behave identically.
2. **One source of truth per rule.** `canSupervisorHandleInspection`, `validateOrderConsistency` and `validateResults` are each called from both the UI and the service layer, so the two can never disagree about what is allowed.
3. **Server-side re-validation.** Every write re-checks what the UI checked.
4. **Delegable queries only.** Search is `StartsWith` per column (`matchesSearchPrefix`, `src/domain.ts:498`), never concatenate-then-contains, because that form silently returns partial results on large Dataverse tables.
5. **Soft delete, never hard delete.** `Cancelled` and `Voided` statuses, `active: false` on catalogues, and evidence removed from a submitted record archived into `inactiveEvidence` rather than dropped.
6. **Snapshot the context.** Order sessions capture template version and sampling target at the moment the order starts, so later configuration changes cannot rewrite history.

## 8. Where to go next

- Data structures and every column: `01-technical/02-data-model.md`
- The rules themselves, one by one: `01-technical/03-domain-rules-reference.md`
- Who may see and do what: `01-technical/04-security-and-rbac.md`
- How each screen behaves: the `03-app-logic/` folder
