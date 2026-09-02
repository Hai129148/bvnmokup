# App Logic — Checklist Editor, Evidence and Validation

## 1. One editor, two roles

`ChecklistEditor` (`src/App.tsx:3307`) is a single component used by both the Operator and QA workspaces. The two roles differ in which service operation submits the record and which Supervisor is notified — not in the editing experience. In Canvas this becomes **one component-library component containing the point gallery**, reused by both screens.

The editor renders the points of the record's template snapshot, so the number of points comes from the template and is never assumed to be 16.

## 2. Anatomy of a point

| Element | Behaviour |
| --- | --- |
| Number, code and name | From the template; a description and illustration are shown when the point defines them |
| Pass / Fail | Two buttons with a selected state, never a dropdown — the whole interaction is one tap on a shop-floor tablet |
| Note | Visible **only** when the result is `Fail`; mandatory |
| Photos | Visible **only** when the result is `Fail`, or when the point is flagged as requiring a photo; at least one required, up to the configured maximum |

Making the note and photo area conditional on `Fail` maps directly onto a `Visible` property in Canvas, which is why the mockup uses visibility rather than enabling and disabling.

## 3. Changing a verdict

`transitionItemResult` (`src/domain.ts:222`) governs what happens to evidence when a verdict changes:

| Action | Effect on the note and photos |
| --- | --- |
| Answering an unanswered point | Kept — there was nothing to discard |
| Pressing the same verdict again | Kept — this is not a change |
| Changing `Pass` to `Fail`, or `Fail` to `Pass` | **Cleared** |

The reason is that evidence gathered to justify one verdict is not evidence for the opposite verdict. A photograph taken to document a defect must not silently survive as the justification for a pass.

## 4. Evidence capture

Photos are captured through a file input with the camera as the preferred source, read as a data URL, and appended to the point or to the overall set. Each capture passes through a small upload queue that models the real Dataverse and SharePoint round trip:

| Sync status | Shown as |
| --- | --- |
| `Pending` | Chờ tải |
| `Uploading` | Đang tải |
| `Synced` | Đã đồng bộ |
| `Error` | Tải lỗi · chọn lại để thử lại |

`evidenceQueueBlockReason` (`src/domain.ts:13`) blocks submission while anything is pending, uploading, or failed. On a shop-floor network this is the difference between a record that has its evidence and one that merely believes it does.

The overall product photo section sits after the checklist, is always visible, and states its own rule on screen: *Bắt buộc ít nhất 1 ảnh · Tối đa N ảnh*.

## 5. Validation

`validateResults` runs in the editor for immediate feedback and again in the service layer before writing. The editor shows the first outstanding problem; the service refuses the write.

| Rule | Message |
| --- | --- |
| Every required point answered | `Mục N: chưa chọn kết quả` |
| A `Fail` has a note | `Mục N: Fail phải có ghi chú` |
| A `Fail` has at least one photo | `Mục N: Fail bắt buộc phải có ít nhất 1 ảnh` |
| A photo-required point has a photo even when passing | `Mục N: bắt buộc phải có ít nhất 1 ảnh` |
| Per-point photo ceiling | `Mục N: tối đa X ảnh` |

There is **no rule tied to a specific point number** (FR-05). Point 16 carries no photo requirement of its own; `photoRequired` remains a per-point template property that any point may set. The per-point ceiling is Admin-set within a fixed range: minimum 1, default 3, maximum 6.
| At least one overall photo | `Tổng quan sản phẩm: bắt buộc phải có ít nhất 1 ảnh` |
| Overall photo ceiling | `Tổng quan sản phẩm: tối đa X ảnh` |

Beyond the checklist itself, submission also requires: the record is still a draft; the caller owns it and holds the matching role; the order session snapshot still matches; the business key is not taken; the Operator has not exceeded the PO quantity; a signature image exists; an active Supervisor of the matching role is assigned; and storage is healthy.

## 6. Swimlane — filling in and submitting

```mermaid
flowchart TB
  subgraph INS[Operator or QA]
    A1[Open the draft]
    A2[Press Pass or Fail]
    A3[Fail: note and photos]
    A4[Overall product photos]
    A5[Draw the signature]
    A6[Submit]
  end
  subgraph UI[Editor]
    B1[Render template points]
    B2[Note and photos on Fail]
    B3[Verdict change clears both]
    B4[Autosave after 800 ms]
    B5[Saving, saved, not saved]
    B6[Validate locally]
  end
  subgraph SYS[Service layer]
    C1[Re-check owner and status]
    C2[Validate again]
    C3[Archive removed evidence]
    C4[Lock, notify Supervisor]
  end
  A1 --> B1 --> A2 --> B2 --> A3
  A2 --> B3
  A3 --> B4 --> B5
  A2 --> B4
  A3 --> A4 --> A5 --> A6 --> B6
  B6 -- problem --> A2
  B6 -- clean --> C1 --> C2
  C2 -- refused --> A2
  C2 -- accepted --> C3 --> C4
```

## 7. Autosave

`useInspectionAutosave` (`src/App.tsx:730`) keeps a draft safe without a Save button:

```mermaid
sequenceDiagram
  autonumber
  actor Inspector
  participant Editor
  participant Autosave
  participant Store
  participant Shell
  Inspector->>Editor: change a result, a note or a photo
  Editor->>Autosave: draft fingerprint changed
  Autosave->>Autosave: status "saving", restart the 800 ms timer
  Autosave->>Store: saveInspection(draft) when the timer fires
  alt saved
    Store-->>Autosave: null
    Autosave->>Editor: status "saved"
  else refused
    Store-->>Autosave: message
    Autosave->>Editor: status "not saved"
  end
  Inspector->>Editor: leave the screen
  Editor->>Autosave: unmount — flush any pending save
  opt the flush fails after unmount
    Autosave->>Shell: window event with the error
    Shell-->>Inspector: banner, because the editor is gone
  end
```

Two details are easy to lose in a port and both are deliberate:

- the fingerprint **excludes `updatedAt`**, so a save does not immediately look like a new change and start a loop;
- an error raised during the unmount flush is dispatched to the shell as a window event, because the component that would have displayed it no longer exists. Without this, a draft could silently fail to save as the user navigated away.

## 8. Confirmation

Confirming opens `ConfirmSignoffModal` — a dialog that names who is confirming, shows the timestamp being recorded, states what the confirmation means, and offers one Confirm button (FR-08, FR-15). There is no drawing pad and no signature image.

The record of the confirmation is the identity and the timestamp already on the inspection: `signedBy` / `signedAt` for the inspector, `approverId` / `supervisorSignedAt` for the Supervisor. No evidence file is created.

If the browser cannot store data — the realistic case being a photo-heavy quota overflow — the store exposes `persistenceError`, and **all three confirm operations refuse to run**. A confirmation that was not stored must never be treated as given.

BVN has not yet answered O7, which asks whether ISO still requires a captured signature. The audit fields are unchanged either way, so restoring a capture control would be a UI change only.

## 9. Evidence archiving

When a photo disappears from a record, `archiveRemovedEvidence` (`src/storeLogic.ts:65`) decides whether that is a correction or a deletion of evidence:

| Situation | Behaviour |
| --- | --- |
| Photo removed while the record has never been submitted | Simply removed — the inspector is still composing the record |
| Photo removed from a record that was submitted | Appended to `inactiveEvidence` with its point, round, capturer and time |
| Draft cancelled | All unsent photos and signatures deleted with the record |
| Record voided | **All evidence kept** — a wrongly entered record still has to be explicable |

Archived evidence is not rehydrated into the interface but remains in the data for audit, which is exactly how `bvnv2_evidence.bvnv2_isactive` behaves in Dataverse.

## 10. Canvas App notes

| Mockup construct | Canvas equivalent |
| --- | --- |
| `ChecklistEditor` | One component-library component with a point gallery |
| Note and photo visible only for `Fail` | `Visible` bound to the point's result variable |
| Pass / Fail buttons | Two buttons with a selected state; minimum 44 px touch target |
| Autosave with an 800 ms debounce | `Patch` on change with a timer, plus a flush on screen exit |
| Upload queue | Attachment control with per-file status; block Submit while any file is not `Synced` |
| `validateResults` | Power Fx formula returning the same message list |
| Archived evidence | `bvnv2_isactive = false`, never a delete |
