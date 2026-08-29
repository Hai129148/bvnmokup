# Testing and Quality

## 1. Current state

```text
npm test        # vitest run
```

**129 tests across 5 files, all passing**, running in well under a second because every test exercises pure functions rather than a rendered UI.

| File | Tests | Covers |
| --- | --- | --- |
| `src/domain.test.ts` | 63 | Every business rule: authentication, permissions, validation, cross-check, sampling, keys, order consistency, reporting aggregation |
| `src/dataverse.test.ts` | 42 | Table mapping, normalised columns, alternate keys, split of the polymorphic notification lookup, singleton config, per-table round trips |
| `src/store.test.ts` | 10 | Orchestration: notification emission, escalation timing, evidence archiving, draft cancellation, re-inspection inheritance, voiding |
| `src/notifications.test.ts` | 6 | Message construction, event-key deduplication, legacy migration, resolution on confirmation |
| `src/seedData.test.ts` | 8 | The demo dataset satisfies the same rules as user data |

## 2. What the strategy is

The test suite is organised around the same layering as the code, and it is deliberately concentrated at the bottom.

- **Domain first.** A rule is only correct if it is correct in isolation, so `domain.ts` carries roughly half of all tests. This is also the layer that will be re-implemented in Power Fx, so these tests are the acceptance criteria for that port.
- **Mapping is round-tripped.** `dataverse.test.ts` asserts that state serialised to the snapshot and read back is unchanged, table by table. Any schema change that loses a field fails here rather than silently in production.
- **Orchestration is tested for effects, not for rendering.** `store.test.ts` asserts what a use case writes and which notifications it emits.
- **The demo data is treated as user data.** `seedData.test.ts` runs the production rules over the seed set, so the mockup cannot demonstrate a state the rules forbid.

There are no component or end-to-end tests. That is a conscious trade-off for a mockup whose UI will be rebuilt in Canvas: testing React screens that are about to be replaced would produce tests with no future. The gap is listed in section 5.

## 3. Rules with the most coverage

These are the invariants that break the workflow most expensively if they regress, and they are covered accordingly:

| Invariant | Representative tests |
| --- | --- |
| A `Fail` always has a note and at least one photo | `mọi kết quả Fail đều bắt buộc ghi chú và ít nhất một ảnh` |
| Every submission has at least one overall photo | `bắt buộc ít nhất một ảnh tổng quan sản phẩm`, plus the seed-data check |
| Changing a verdict discards evidence for the old verdict | `đổi Pass và Fail xóa bằng chứng cũ, bấm lại cùng kết quả thì giữ nguyên` |
| An order line (`PO + Part No.`) has one product type, quantity, description and customer | `cho phép nhiều Part No. trên một Production Order`, `tách Quantity theo từng dòng PO + Part No.` |
| The business key holds against stored data, not only in memory | `giữ khóa trùng theo dữ liệu đã lưu, kể cả khi ứng dụng được tải lại` |
| Two concurrent creators cannot both take the key | `service chỉ cho một người giữ alternate key khi hai người tạo đồng thời` |
| Pairing does not depend on who submits first | `ghép cặp Operator và QA không phụ thuộc bên nào tạo trước` |
| Different templates never pair, and the stall is reported | `template nằm trong khóa ghép cặp nên hai phiếu lệch template không đối chiếu`, `phiếu đã gửi mà không ghép được cặp phải hiện ra là đang chờ đối ứng` |
| Shipment OK needs identical results, all Pass and both confirmations | `chỉ Shipment OK khi hai phiếu đồng nhất, toàn bộ Pass và đủ hai chữ ký Supervisor` (test name predates the wording change) |
| A round 2 draft does not erase the round 1 conclusion | `bản nháp R2 không thay kết luận chất lượng R1 cho tới khi cặp R2 hoàn thành` |
| A next NG round requires both Supervisor confirmations | `chỉ mở vòng NG kế tiếp khi cả Supervisor Operator và QA đã ký` |
| Cancelled and voided records are excluded everywhere | `bỏ phiếu Voided khỏi đối ứng, chỉ tiêu và KPI` |
| Evidence removed after submission is archived, not deleted | `bằng chứng của hồ sơ đã gửi nếu bị thay đổi phải được lưu vết` |
| Manual removal inside an unsubmitted draft is not archived | `xóa ảnh thủ công trong bản nháp không đưa vào inactiveEvidence` |
| Search is prefix-per-column, not contains-on-concatenation | `tìm kiếm khớp theo tiền tố trên từng trường, không phải chứa chuỗi ghép` |
| Each role sees only its own history | three tests, one per role family |
| Escalation is measured from the inspector's submission | `tính quá hạn Supervisor từ lúc người kiểm tra ký gửi` |
| A voided record does not resurrect its notifications | `does not restore a Supervisor request for a voided inspection` |

## 4. Adding a test

- Put a rule test in `domain.test.ts` and keep it pure: build records with the helpers, call the function, assert the outcome. No store, no rendering.
- Put a use-case test in `store.test.ts` when the point is what gets written or notified.
- Add to `dataverse.test.ts` whenever a column is added, so the round trip covers it.
- Any new rule that produces a user-visible message should assert the message text, since those strings are part of the specification and appear verbatim in `03-domain-rules-reference.md`.

## 5. Known gaps

| Gap | Risk | Suggested mitigation |
| --- | --- | --- |
| No component tests | A screen could call the right service in the wrong order, or fail to display a returned error | Add React Testing Library tests for the checklist editor and the two submission screens |
| No end-to-end tests | Multi-screen flows — order session, submit, cross-check, confirm, NG, re-inspect — are verified only by reasoning | Playwright script per persona, mirroring `02-business-processes/` |
| Autosave and the unmount flush are untested | A draft could be lost when leaving a screen | Test `useInspectionAutosave` with fake timers |
| Photo capture untested | File reading and image resizing are browser-dependent | Component tests with a stubbed `FileReader` |
| No concurrency test beyond the key reservation | Two devices editing the same PO | Simulate in the store test, then re-verify against Dataverse optimistic concurrency |
| No performance test | Delegation problems only appear on large tables | Load-test the Dataverse implementation with a realistic PO volume |
| Quota failure path untested | The persistence error blocking confirmation is critical behaviour | Force a `localStorage` failure and assert that submission is refused |

## 5a. Tests that changed with BRD v0.3

The four outstanding requirements are implemented (`06-brd-alignment/02-traceability-matrix.md`). These tests moved with the code, in the same commit — none was disabled:

| Change | Tests |
| --- | --- |
| FR-10, `PO + Part No.` as the order line | `domain.test.ts` — `gộp Quantity theo Production Order…` became `tách Quantity theo từng dòng PO + Part No.`; `chặn nhập hai Part No…` became `cho phép nhiều Part No. trên một Production Order`. Two tests that used a changed Part No. as their trigger now use Quantity, since a second Part No. is no longer an error. `seedData.test.ts` — the per-PO consistency check became per-line, plus a new test asserting the demo data contains a PO with two Part Nos. |
| FR-12, pairing on type and template | `domain.test.ts` — new: two records on different templates do not pair; a signed record with no counterpart is reported as awaiting one; a matching pair is not reported |
| FR-08 / FR-15, confirm button | `dataverse.test.ts` — the signature round-trip became an assertion that **no** signature evidence is produced and that identity and timestamp survive. `store.test.ts` — the cancel-draft test now asserts `signedBy` is cleared |
| FR-05, photo rules | `store.test.ts` — new: the per-point maximum is clamped to 1–6 with a default of 3, and no point carries a photo requirement of its own |

## 6. Regression checklist before a release

Run `npm test` and `npm run build`, then walk the following manually. Each item maps to a rule that automated tests cover only in isolation.

1. **Operator flow** — start an order, inspect a unit, fail a point without a note (must be blocked), add the note and photo, take the overall photo, confirm, submit. The next screen must return to serial entry with the order header intact.
2. **QA flow** — the product-type list shows only types enabled for sampling; the sampling target is `ceil(quantity x rate)`; exceeding the minimum warns but is allowed; the Operator cannot exceed the order line's quantity.
3. **Order lines** — enter an existing PO with a different Part No.; it starts a new order line with its own quantity, and the field lists the Part Nos. already on that PO. Changing the quantity on an existing line is refused, naming the recorded value.
4. **Cross-check** — submit both records for a unit with a difference; both must move to `PendingSupervisorConfirmation`, and the NG case must be created but invisible to Operator, QA and Supervisors.
5. **Confirmation** — the confirm dialog names the confirmer and the timestamp and offers one Confirm button, with no drawing pad; each Supervisor confirms only their own kind of record; after both confirmations the NG case becomes visible and notifications reach all four parties.
6. **Re-inspection** — the round 2 draft is empty, uses the same template, and inherits the product identity but the re-inspector's own line and shift.
7. **Shipment OK** — a fully passing round 2 with both confirmations closes the NG case and marks the unit `ShipmentOK`.
8. **Draft reservation** — a draft holds its serial; cancelling releases it immediately and deletes its unsent photos.
9. **Void** — voiding a submitted record before any Supervisor confirmation keeps its evidence and releases its operational slot; after a confirmation it is refused.
10. **Templates** — a draft version can be edited, an empty one cannot be published, publishing archives the previous active version, and in-flight records keep their original template.
11. **Administration** — a Supervisor with pending records cannot be locked or have their role changed until the pending records are transferred; the transfer writes an audit row and re-points the notification.
12. **Reports** — figures use the latest confirmed round only; CSV export differs by role; History is read-only.
13. **Persistence failure** — with the quota exhausted, the error banner appears and confirming is refused.
14. **Awaiting counterpart** — a submitted record whose same-unit counterpart uses a different template does not pair and appears as **Chờ phiếu đối ứng** on the Supervisor dashboard and the Quality Manager report.
15. **Photo limits** — the Admin per-point maximum accepts 1 to 6 and nothing outside it; no checklist point demands a photo purely because of its number.
