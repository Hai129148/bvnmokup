# App Logic — Checklist Template Versioning

## 1. Model

A **template** is a versioned checklist for one product type. Its **items** are the inspection points. Both are master data owned by the Administrator, and both are immutable once published.

| Object | Key fields |
| --- | --- |
| Template | product type, version label, status, based-on version, change note, created and published by and when |
| Item | template, point number, point code, Vietnamese and English names, photo required, required, active, description, illustration |

Three templates ship as active — GearBox, Motor and GearMotor, each `v1.2` with 16 points. Point codes are prefixed per product type: `GB-01`, `MTR-01`, `GMT-01`.

## 2. Version lifecycle

```mermaid
stateDiagram-v2
  [*] --> Draft: createChecklistVersion (copied from an existing version)
  Draft --> Draft: add, edit or delete points
  Draft --> [*]: deleteChecklistVersion
  Draft --> Active: publishChecklistVersion (validation passes)
  Active --> Archived: superseded when another version is published
  Archived --> [*]
```

One product type has at most one `Draft` and exactly one `Active` version. Publishing archives the previous active version in the same operation.

## 3. Rules

| Operation | Rules | Message when refused |
| --- | --- | --- |
| Create a version | Copied from a source version; version label unique for the product type; no existing `Draft` for that product type | `<Type> đã tồn tại phiên bản <v>.` / `<Type> đang có một phiên bản Draft. Hãy hoàn tất hoặc xóa bản đó trước.` |
| Add or edit a point | Only in a `Draft`; code and Vietnamese name required; code unique in the version | `Chỉ được sửa điểm trong phiên bản Draft.` / `Cần nhập mã điểm và tên tiếng Việt.` / `Mã điểm đã tồn tại trong phiên bản này.` |
| Delete a point | Only in a `Draft`; remaining points are renumbered contiguously | `Chỉ được xóa điểm trong phiên bản Draft.` |
| Publish | At least one active point; every active point has a code and a Vietnamese name; no duplicate codes | `Không thể phát hành template không có điểm kiểm tra Active.` / `Mọi điểm Active phải có mã điểm và tên tiếng Việt.` / `Mã điểm kiểm tra trong cùng phiên bản không được trùng nhau.` |
| Delete a version | Only a `Draft`; its points are deleted with it | `Chỉ được xóa phiên bản Draft.` |

Creating a version copies every point of the source, including inactive ones, with new ids under the new template. Deleting a point renumbers the survivors so the numbering stays contiguous, while **point codes stay stable** — which is what allows the cross-check to compare by code and survive reordering.

## 4. Swimlane — publishing

```mermaid
flowchart TB
  subgraph ADM[Administrator]
    A1[Create a new version]
    A2[Edit, add, delete points]
    A3[Publish]
    A4[Fix what was reported]
  end
  subgraph SYS[System]
    B1[Copy points into Draft]
    B2{Validation passes?}
    B3[Archive previous Active]
    B4[Activate, stamp publisher]
  end
  subgraph FLOOR[Operator and QA]
    C1[New order takes it]
    C2[Running order keeps its own]
    C3[Open draft keeps its own]
  end
  A1 --> B1 --> A2 --> A3 --> B2
  B2 -- refused --> A4 --> A3
  B2 -- accepted --> B3 --> B4
  B4 --> C1
  B4 --> C2
  B4 --> C3
```

## 5. Sequence — which version a record uses

```mermaid
sequenceDiagram
  autonumber
  actor Inspector
  participant Store
  participant Data
  Inspector->>Store: create a record for a PO and Serial
  Store->>Data: is there a counterpart record for this unit and round?
  alt counterpart exists
    Data-->>Store: its template
    Note over Store: the pair must share a template to be comparable
  else resuming an order session
    Data-->>Store: the session's template snapshot
  else new order
    Data-->>Store: the Active template for the product type
  end
  Store->>Data: create the record with blank results from that template's active points
  Note over Store,Data: the template is frozen on the record from this moment
```

Precedence when choosing a template: **counterpart record, then order session snapshot, then the active version**. The counterpart wins because a pair using two different versions is non-conforming by definition, and the second record should not walk into that.

If no active version exists for a product type, creation is refused with `Không có template Active cho <Type>.`

## 6. Effect on in-flight work

| Object | Effect of publishing a new version |
| --- | --- |
| An open draft | None — it keeps the template it was created with |
| A running order session | None — it keeps its snapshot, so every remaining unit of that order uses the same version |
| A submitted record | None — the template is part of the record |
| A re-inspection round | Uses the template of that round's counterpart, otherwise the previous round's — so the new pair is comparable |
| A new order started afterwards | Uses the new active version |

This is why the order session stores `templateId` **and** `templateVersion`: the label is shown to the inspector, and the id is what the records are built from.

## 7. Comparing across versions

If two records of a pair somehow carry different templates, `hasCrossCheckNonConformity` reports non-conformity and the NG description states it explicitly:

> `Hệ thống mở NG do hai phiếu dùng phiên bản checklist khác nhau.`

A different number of points is treated the same way. Neither is reported as a product failure, because nothing can be concluded about the product when the two inspections asked different questions.

## 8. Points

| Property | Meaning |
| --- | --- |
| `no` | Position in the version; renumbered when a point is deleted |
| `code` | Stable identifier, unique in the version — **the cross-check key** |
| `nameVi`, `nameEn` | Displayed names; the Vietnamese name is mandatory |
| `photoRequired` | A photo is required even when the point passes |
| `required` | Defaults to true; a non-required point may be left unanswered |
| `active` | Inactive points are copied forward but not rendered and not validated |
| `description`, `illustrationImage` | Optional guidance shown beside the point in the editor |

A record is built from the **active** points of its template, which is what allows a version to retire a point without deleting its history.

## 9. Who may do what

Only the Administrator has the Templates screen. The Quality Manager, whose analysis depends on template stability, deliberately has no template rights: analysis and definition are separated so that a reporting need cannot quietly change what is inspected.

## 10. Dataverse notes

| Concern | Implementation |
| --- | --- |
| Tables | `bvnv2_checklisttemplate`, `bvnv2_checklistitem` |
| Point uniqueness | Alternate key `bvnv2_checklistitemkey` on template and point code |
| Status | Choice: Draft 1, Active 2, Archived 3, Retired 4 (legacy `Retired` is normalised to `Archived` on load) |
| Publish | Plug-in: validate, archive the previous active version, activate the new one, stamp publisher and time — one transaction |
| Record template | `bvnv2_inspection.bvnv2_templateid`, written at creation and never updated |
| Order session snapshot | `bvnv2_orderworksession.bvnv2_checklisttemplateid` and `bvnv2_templateversion` |
