# App Logic — Navigation and Routing

## 1. The route set

Navigation is a single `Route` union in `src/App.tsx:64`; there is no URL router. State lives in the shell, which makes the whole navigation model portable to Canvas App screens one-to-one.

| Route | Screen | Reached from |
| --- | --- | --- |
| `dashboard` | Role-specific overview | Menu |
| `new` | Operator entry: product type, order, Serial | Menu |
| `inspection` | Operator checklist editor | Opening or creating a draft |
| `qa-queue` | QA entry: product type, order, Serial | Menu |
| `qa-inspection` | QA checklist editor | Opening or creating a draft |
| `ng` | NG case list and re-inspection tasks | Dashboard, History, notification |
| `approval` | Supervisor confirmation queue | Menu, notification |
| `notifications` | Notification list | Menu, bell |
| `history` | Read-only record search | Menu, dashboard tile |
| `reports` | Reporting and export | Menu |
| `templates` | Checklist versions | Menu (Administrator) |
| `admin` | Users, lines, shifts, configuration | Menu (Administrator) |

## 2. Role tables

Three constants define access (`src/App.tsx:961-984`):

```ts
navByRole          // what appears in the navigation bar
routeAccessByRole  // what the role may open at all, including deep links
defaultRouteByRole // the landing screen
```

| Role | Menu | Also reachable | Lands on |
| --- | --- | --- | --- |
| Operator | dashboard, new, history | inspection, ng | dashboard |
| QA | dashboard, qa-queue, history | qa-inspection, ng | dashboard |
| Supervisor Operator | dashboard, approval, notifications, history | ng | dashboard |
| Supervisor QA | dashboard, approval, notifications, history | ng | dashboard |
| Quality Manager | dashboard, reports | — | dashboard |
| Administrator | templates, admin | — | templates |

The editor routes (`inspection`, `qa-inspection`) and `ng` are intentionally absent from the menu: an editor is meaningless without a record, and NG work is reached from the context that raised it.

## 3. The guard

```mermaid
flowchart TB
  subgraph U[User]
    A1[Menu, card or notification]
  end
  subgraph SH[Shell]
    B1["go(route, id)"]
    B2{"canOpenRoute?"}
    B3[Set route and id]
    B4[Landing screen, drop id]
    B5{Still allowed?}
    B6[Render the screen]
    B7[Highlight the menu entry]
  end
  A1 --> B1 --> B2
  B2 -- yes --> B3 --> B5
  B2 -- no --> B4 --> B5
  B5 -- yes --> B6 --> B7
  B5 -- no --> B4
```

Three properties of this guard matter:

1. **Navigation cannot fail loudly.** A disallowed route silently redirects to the landing screen rather than showing an error, because the only way to request one is a stale link or a role change.
2. **The record id is dropped on fallback.** `go()` keeps `id` only when the requested route was actually allowed, so a redirect cannot carry another screen's record into the landing screen.
3. **Access is re-evaluated on every render**, not only at navigation time. If the user's role changes while a screen is open, the screen is replaced immediately.

The editor routes are mapped back to their parent for menu highlighting: `inspection` highlights *new*, `qa-inspection` highlights *qa-queue*.

## 4. Selected record ids

`go(route, id)` carries one optional string, which is either a record id or an encoded instruction:

| Form | Meaning |
| --- | --- |
| A record id | Open that draft, NG case or record |
| `repeat:<inspectionId>` | Start a new record pre-filled from that one's header, used to continue an order |
| `history-filter:<preset>` | Open History with a preset filter: `Draft`, `PendingSupervisor`, `Signed`, `ShipmentOK`, `ShipmentOKRecent` |
| `inspection:<inspectionId>` | Open Reports focused on that unit |

Screens validate what they are handed. The inspection editor, for example, only accepts a draft of the matching kind that the current user owns; anything else is treated as an inaccessible request rather than being rendered.

## 5. Session and shell lifecycle

```mermaid
sequenceDiagram
  autonumber
  actor User
  participant App
  participant Store
  participant Shell
  App->>Store: read the signed-in user from sessionStorage
  alt no user
    App-->>User: Login screen
    User->>Store: login(code, password)
    Store->>Store: authenticateInternalUser
    alt refused
      Store-->>User: "Sai mã nhân viên hoặc mật khẩu." or "Tài khoản nội bộ đã bị khóa."
    else accepted
      Store->>Store: persist the user id in sessionStorage
    end
  end
  App->>Shell: mount, keyed by userId-role
  Shell->>Shell: route = defaultRouteByRole[role]
  User->>Shell: navigate
  Shell->>Shell: guard, render
  User->>Store: logout
  Store->>Store: clear sessionStorage
  App-->>User: Login screen
```

`Shell` is keyed by `${user.id}-${user.role}`, so a change of identity or role unmounts every screen and its local state. That is what prevents one user's open draft, filter or wizard step from surviving into another user's session.

The signed-in user lives in `sessionStorage`, not `localStorage`: a new tab starts signed out while the data set is shared.

## 6. Shell chrome

Present on every screen: the header with the application name and a link home, the user avatar and profile dialog, the notification bell with an unread count, and the navigation bar which collapses to a menu button on small screens. Below the header the shell renders two global banners:

- the **persistence error** banner, when the browser refused to store data — signing is blocked while it is shown;
- the **autosave error** banner, raised through a window event by the checklist editor when a background save failed after the editor had already unmounted, so the user still learns that a draft was not saved.

## 7. Porting to Canvas App

| Mockup construct | Canvas equivalent |
| --- | --- |
| `Route` union | One screen per value |
| `go(route, id)` | `Navigate(Screen, Fade, {selectedId: id})` |
| `routeAccessByRole` | A role-to-screen collection checked in each screen's `OnVisible` |
| Fallback to the landing screen | `OnVisible` redirect when the check fails |
| `Shell` keyed by user and role | Reset context variables on sign-in and on role change |
| Bell unread count | `CountRows(Filter(bvnv2_notification, recipient = user, IsBlank(readAt)))` |
| Encoded ids such as `history-filter:` | Explicit navigation context fields instead of encoded strings |

The last row is the one deviation worth making during the port: encoded string prefixes exist because this mockup passes a single value, and a Canvas navigation context can carry named fields instead.
