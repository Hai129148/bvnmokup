# Domain Rules Reference

Every rule in `src/domain.ts` and `src/storeLogic.ts` is a pure function: same inputs, same output, no storage access, no React, no implicit clock (timestamps are passed in). That is what makes them portable to Power Fx formulas or Dataverse plug-ins without a rewrite, and it is why they are the authoritative statement of the business logic.

This page is the reference: what each rule decides, and the exact message a user sees when it rejects.

## 1. Authentication and assignment

### `authenticateInternalUser(users, id, password)`
Case-insensitive match on employee code, then password, then active flag.

| Outcome | Message |
| --- | --- |
| Unknown code or wrong password | `Sai mã nhân viên hoặc mật khẩu.` |
| Account locked | `Tài khoản nội bộ đã bị khóa.` |

Wrong password and unknown user return the **same** message, so the login screen does not reveal which employee codes exist.

### `findAssignedSupervisor(users, inspectorId)`
Returns the inspector's supervisor **only if the role matches the inspector's kind**: an Operator resolves to a `SupervisorOperator`, a QA to a `SupervisorQA`, and the supervisor must be active. Any other combination returns nothing, which blocks submission with `Operator <id> chưa được gán Supervisor đang hoạt động.`

### `isSupervisorRole(role)`
True for `SupervisorOperator` and `SupervisorQA`. Used wherever the two supervisor roles share behaviour.

### `canSupervisorHandleInspection(user, inspection)`
The single definition of a Supervisor's scope, used by the dashboard, the signing queue, history, NG and reports so no two screens can count differently:

```text
user is a supervisor role
AND inspection.kind matches the role (SupervisorOperator -> Operator, SupervisorQA -> QA)
AND inspection.approverId === user.id
```

### `validatePendingApprovalTransfer(inspection, replacement)`
Guards an Administrator moving a pending record to another Supervisor.

| Condition | Message |
| --- | --- |
| Not signed, already countersigned, or cancelled/voided/shipped | `Chỉ chuyển được phiếu đang chờ Supervisor xác nhận.` |
| Replacement missing, locked, or wrong supervisor role for the record kind | `Supervisor thay thế không hợp lệ hoặc đã bị khóa.` |
| Replacement is the current approver | `Đây đã là người xác nhận hiện tại.` |

## 2. Visibility and editing

### `canViewInspectionInHistory(user, inspection)`

| Role | Sees |
| --- | --- |
| Operator | Only their own Operator records |
| QA | Only their own QA records |
| Supervisor Operator / QA | Only records assigned to them **and already countersigned** |
| Quality Manager, Administrator | Everything |

### `canEditInspection(user, inspection)`
Only the owner, only while the record is a `Draft`, and only for the matching kind. A submitted record is read-only for everyone.

### `canViewNgCase(user, ng, inspections)`
An NG case in `PendingSignatures` is invisible to Operator, QA and both Supervisor roles — the internal conclusion exists, but it is not actionable until both Supervisors have signed. Once visible: the Operator sees cases involving their own record, QA likewise, each Supervisor sees cases where the corresponding record is theirs, and Quality Manager and Administrator see everything.

### `canExportReports(role)`
True for both Supervisor roles and the Quality Manager.

## 3. Checklist validation

### `validateResults(results, items, maxPhotos, overallPhotos, maxOverallPhotos)`
Returns the full list of problems; callers submit only when it is empty, and show the first entry.

| Rule | Message |
| --- | --- |
| Every required point must have a result | `Mục N: chưa chọn kết quả` |
| A `Fail` must have a note | `Mục N: Fail phải có ghi chú` |
| A `Fail` must have at least one photo | `Mục N: Fail bắt buộc phải có ít nhất 1 ảnh` |
| A point flagged `photoRequired` needs a photo even when it passes | `Mục N: bắt buộc phải có ít nhất 1 ảnh` |
| Per-point photo ceiling | `Mục N: tối đa X ảnh` |
| At least one overall product photo | `Tổng quan sản phẩm: bắt buộc phải có ít nhất 1 ảnh` |
| Overall photo ceiling | `Tổng quan sản phẩm: tối đa X ảnh` |

### `transitionItemResult(current, patch, checkedAt)`
Changing a point from `Pass` to `Fail` or back **clears its note and photos**, because evidence gathered for one verdict is not evidence for the other. Pressing the same verdict again changes nothing. Evidence is only discarded on a genuine change of answer.

### `evidenceQueueBlockReason(statuses)`
Returns `UploadError` if any upload failed, `UploadInProgress` if any is pending or uploading, otherwise nothing. Submission is blocked while it returns a reason.

### `validateTemplateForPublish(items)`

| Condition | Message |
| --- | --- |
| No active points | `Không thể phát hành template không có điểm kiểm tra Active.` |
| A point is missing its code or Vietnamese name | `Mọi điểm Active phải có mã điểm và tên tiếng Việt.` |
| Duplicate point codes | `Mã điểm kiểm tra trong cùng phiên bản không được trùng nhau.` |

## 4. Order and identity rules

### `normalizeBusinessValue(value)`
`trim()` then upper-case with the `vi-VN` locale. Every business comparison of PO, Serial and Part No. goes through it, which is also why the Dataverse schema carries `*norm` columns.

### `inspectionOrderKey(inspection)`
`PO | PART NO.`, both normalised — the order line (FR-10). A Production Order may carry several Part Nos., and each line has its own Quantity, Operator progress and QA sampling target.

The cost of including Part No. in the key is that a mistyped Part No. creates a new order line. That is mitigated in the interface, not in the rule: on a PO that already exists, the Part No. field offers the values already recorded on it.

### `inspectionUniqueKey(inspection)`
`PO | SERIAL | KIND | Rn` — the business key of an inspection record, and the Dataverse alternate key.

### `hasActiveInspectionUniqueKey(inspections, candidate)`
Checks the key against stored data, ignoring `Cancelled` and `Voided` rows. The check must run against saved data and not only against an in-memory lock, otherwise a reload would let a duplicate through.

### `tryReserveInspectionKey(activeKeys, inspection)`
The in-memory counterpart, simulating the alternate-key conflict that Dataverse would raise on a concurrent insert.

### `validateOrderConsistency(inspections, input, excludeInspectionId?)`
The rule that keeps one order line coherent. It finds any earlier non-cancelled record on the same `PO + Part No.` and requires the new input to agree with it.

| Divergence | Message |
| --- | --- |
| Different product type | `Dòng đơn hàng X đã được ghi nhận cho loại Y.` |
| Different quantity | `Quantity của dòng đơn hàng X đã được ghi nhận là N.` |
| Different description | `Mô tả sản phẩm của dòng đơn hàng X phải thống nhất với phiếu trước.` |
| Different customer | `Khách hàng của dòng đơn hàng X phải thống nhất với phiếu trước.` |

Consistency is scoped to the **order line**, not the whole PO: a second Part No. on the same PO is a new line and is accepted. `X` in these messages is `PO · Part No.`.

### `validateResumedOrderSession(session, data)`
When a user continues an existing order, only the Serial may be new. Product type, PO, quantity, Part No., description, customer and template must all match the session snapshot, each with its own message (`... không khớp với phiên đơn hàng đang tiếp tục.`). A completed or cancelled session is refused with `Phiên đơn hàng này đã hoàn tất hoặc bị hủy; hãy tạo đơn hàng khác.`

### `validateInspectionOrderSession(inspection, sessions)`
Applies the check above to a stored R1 draft at the service layer. Rounds 2 and later are exempt: they are generated from an NG case and do not belong to an R1 order session.

### `attachLegacyOrderSessionLinks(inspections, sessions)`
Migration for rows written before the session lookup existed. It links a record only when exactly one candidate session matches on user, role, product type, quantity, PO and Part No.; with several candidates it links nothing rather than guessing.

### `matchesSearchPrefix(query, ...fields)`
`StartsWith` on each field separately — the only delegable search shape. Documented in the code with the reason: concatenating fields and testing `Contains` has no column to filter on, so Power Fx pulls rows to the client and filters locally, returning **incomplete results without any error** on a large table.

## 5. QA sampling

### `requiredSampleCount(productType, poQuantity, config)`
`0` when the product type is disabled, otherwise `ceil(quantity x rate / 100)` — always rounded up.

### `isQaSamplingEnabled(productType, config)`
Enabled and rate greater than zero. QA only sees product types that pass this test.

### `getQaSamplingProgress(inspections, poNumber, productType, poQuantity, config)`
Returns `{ completed, reserved, target }` for round 1 of a PO, counted by **distinct serial**: `completed` = serials whose QA record is signed, `reserved` = serials held by any live record including open drafts.

### `getOperatorOrderProgress(inspections, poNumber, poQuantity)`
The same shape for the Operator, where the target is the full PO quantity. QA may exceed its minimum sample with a warning; the Operator may never exceed the PO quantity.

## 6. Cross-check and quality outcome

### `compareInspections(operator, qa)`
Returns the point numbers where the two records differ. Matching is by **point code** (`itemCode`), falling back to the number — so reordering points in a template version cannot produce a false mismatch.

### `hasCrossCheckNonConformity(operator, qa)`
True when any of the following holds:

1. the two records use different template versions;
2. they contain a different number of points;
3. any point differs;
4. either record contains any `Fail`.

This single function is the source of truth for cross-check, NG and Shipment OK, so those three can never disagree.

### `buildNgOutcomeMessage(operator, qa)` and `buildNgDescription(operator, qa, items)`
Generate the human explanation: template mismatch, the list of differing points with both verdicts, and the points where both sides recorded `Fail`. A point that differs is reported as a mismatch, not counted twice as a shared failure.

### `hasFailedResult(...inspections)`
Any `Fail` in any of the given records.

### `canMarkShipmentOk(operator, qa)`
Both records signed by their inspector, both countersigned by their Supervisor, and `hasCrossCheckNonConformity` false. All four conditions are required.

### `canSupervisorSign(inspection, signerId)`
The record is signed by its inspector, not yet countersigned, not `Draft`/`Cancelled`/`Voided`/`ShipmentOK`, and `approverId` equals the signer. The act it authorises is **pressing the confirm button**; `approverId` and `supervisorSignedAt` are the identity and timestamp the confirmation records (FR-08, FR-15).

### `canStartNextNgRound(ng, inspections)`
A re-inspection round may only be opened from an `Open` NG case whose Operator **and** QA records have both been countersigned. Enforced in the store as well as the UI, so navigating directly cannot bypass it.

### `findInspectionCounterpart(inspections, inspection)`
The other record of the same unit. The pairing key is **PO + Serial + product type + round + template**, plus the opposite kind, excluding cancelled and voided records (FR-12). Order of creation and submission is irrelevant — neither side waits for the other.

Because template is part of the key, two records on different template versions never pair, so no NG is raised for them. `findInspectionsAwaitingCounterpart` is what stops that being silent.

### `findInspectionsAwaitingCounterpart(inspections, config, now?)`
Records signed by their inspector, still open, and with no counterpart. Each entry carries `blockedBy` — a same-unit, same-round record of the opposite kind that differs on product type or template — and `hoursWaiting`. An entry is reported when it is blocked, or when it has waited past the escalation threshold. Surfaced on the Supervisor dashboard and the Quality Manager report as **Chờ phiếu đối ứng**.

## 7. Aggregation for reporting

### `buildProductQualityUnits(inspections)`
Groups signed records into product-level units keyed by `PO | Serial | Rn`. A unit exists only when both an Operator and a QA record are present and signed. It carries `passed`, `hasFail` and `mismatchItemNos`. `passed` requires the same template, the same set of point codes, every point answered, no `Fail`, and no mismatch.

### `latestRoundInspections(inspections)`
Keeps only the newest round per unit and kind, excluding cancelled and voided rows. Mirrors the `bvnv2_islatestround` column.

### `latestCompletedProductQualityUnits(inspections)`
The newest **completed** unit per product. A draft round 2 does not erase the conclusion reached in round 1.

### `latestConfirmedProductQualityUnits(inspections)`
As above but requiring both Supervisor signatures. **This is the KPI denominator**; results with only inspector signatures are provisional and are not used for the final figures.

### `countUniqueFailuresByChecklistItem(inspections)`
Failures per template point, counted once per unit and round even when both the Operator and QA recorded the same failure, so the Pareto analysis is not doubled.

## 8. Record transformations (`src/storeLogic.ts`)

### `makeReinspectionDraft({...})`
Builds a round *n+1* draft from the previous round: it copies the product header, sets the new round, links `reinspectionOf`, marks a QA record as sampled with a seed of `REINSPECTION-<ngId>-R<n>`, and creates blank results from the **active points of the template used for that round**. Nothing is prefilled — the whole checklist is inspected again.

### `archiveRemovedEvidence(previous, next, removedAt)`
Any photo present before and absent afterwards is appended to `inactiveEvidence` with its point, round, capturer and time. Changes inside an unsubmitted draft are exempt: while the record has never been submitted, removing a photo the user just took is a correction, not the deletion of evidence.

### `removeUnsubmittedEvidence(inspection)` and `cancelDraftRecord(...)`
Cancelling a draft strips its photos and signatures immediately and sets `Cancelled` with actor, time and reason. The business key and the QA sampling slot are released at that moment.

### `voidInspectionRecord(inspection, actorId, reason, voidedAt)`
Voids a submitted record but **keeps all evidence**, because a wrongly entered record still has to be explicable afterwards. Only allowed before either Supervisor has signed.

### `deriveOverdueNotifications(inspections, config, now)`
Produces one `SupervisorConfirmationOverdue` notification for every record signed by its inspector, assigned to an approver, not yet countersigned, still open, and older than `approvalEscalationHours` (default 8).
