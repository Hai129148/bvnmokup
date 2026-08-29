import { describe, expect, it } from "vitest";
import {
  checklistItems,
  config,
  makeInspection,
  seedNgCases,
  users,
} from "./data";
import {
  archiveRemovedEvidence,
  cancelDraftRecord,
  deriveOverdueNotifications,
  makeReinspectionDraft,
  removeUnsubmittedEvidence,
  voidInspectionRecord,
} from "./storeLogic";
import {
  getOperatorOrderProgress,
  inspectionUniqueKey,
  tryReserveInspectionKey,
} from "./domain";
import {
  MAX_PHOTOS_PER_POINT,
  MIN_PHOTOS_PER_POINT,
  normalizeConfig,
} from "./store";

describe("nhắc việc và phạm vi bản nháp", () => {
  const now = new Date("2026-08-25T12:00:00.000Z");

  it("không tạo thông báo cho bản nháp chưa hoàn tất", () => {
    const qaDraft = makeInspection("QA-DRAFT-OVERDUE", "QA", {
      qaId: "QA001",
      approverId: "SUP001",
      status: "Draft",
      updatedAt: "2026-08-25T06:00:00.000Z",
    });
    const notifications = deriveOverdueNotifications([qaDraft], config, now);

    expect(notifications).toEqual([]);
  });

  it("tính quá hạn Supervisor từ lúc người kiểm tra ký gửi", () => {
    const recentlySubmitted = makeInspection("RECENT-SUBMISSION", "Operator", {
      status: "Submitted",
      approverId: "SUP001",
      createdAt: "2026-08-20T06:00:00.000Z",
      updatedAt: "2026-08-25T11:00:00.000Z",
      signedAt: "2026-08-25T11:00:00.000Z",
    });
    const overdueSubmission = {
      ...recentlySubmitted,
      id: "OVERDUE-SUBMISSION",
      signedAt: "2026-08-25T03:00:00.000Z",
    };

    expect(
      deriveOverdueNotifications([recentlySubmitted], config, now).some(
        (notification) => notification.type === "SupervisorConfirmationOverdue",
      ),
    ).toBe(false);
    expect(
      deriveOverdueNotifications([overdueSubmission], config, now),
    ).toMatchObject([
      { type: "SupervisorConfirmationOverdue", recipientId: "SUP001" },
    ]);
  });

  it("xóa ảnh thủ công trong bản nháp không đưa vào inactiveEvidence", () => {
    const previous = makeInspection("DRAFT-EVIDENCE", "Operator", {
      status: "Draft",
      overallPhotos: ["overview.jpg"],
    });
    previous.results[0].value = "Fail";
    previous.results[0].photos = ["fail.jpg"];
    const next = {
      ...previous,
      results: previous.results.map((result, index) =>
        index === 0 ? { ...result, photos: [] } : result,
      ),
      overallPhotos: [],
    };
    expect(archiveRemovedEvidence(previous, next, "NOW")).toEqual([]);
  });

  it("hủy bản nháp xóa toàn bộ ảnh chưa gửi", () => {
    const draft = makeInspection("CANCEL-EVIDENCE", "QA", {
      status: "Draft",
      overallPhotos: ["overview.jpg"],
      inactiveEvidence: [
        {
          id: "inactive-1",
          round: 1,
          fileName: "old.jpg",
          evidenceType: "ChecklistPhoto",
        },
      ],
    });
    draft.results[0].photos = ["point.jpg"];
    const cleaned = removeUnsubmittedEvidence(draft);
    expect(cleaned.overallPhotos).toEqual([]);
    expect(cleaned.results.every((result) => result.photos.length === 0)).toBe(true);
    expect(cleaned.inactiveEvidence).toEqual([]);
  });

  it("chỉ hủy thủ công mới xóa bằng chứng và trả khóa của bản nháp", () => {
    const draft = makeInspection("LIFECYCLE-001", "Operator", {
      status: "Draft",
      templateId: "TPL-LOCKED",
      overallPhotos: ["overview.jpg"],
    });
    draft.results[0].photos = ["point.jpg"];
    draft.signedBy = "OP001";
    const cancelled = cancelDraftRecord(
      draft,
      "OP001",
      "Người dùng hủy bản nháp",
      "2026-08-25T09:00:00.000Z",
    );
    expect(cancelled).toMatchObject({
      status: "Cancelled",
      cancelledBy: "OP001",
      cancelledAt: "2026-08-25T09:00:00.000Z",
      cancelReason: "Người dùng hủy bản nháp",
    });
    expect(cancelled.overallPhotos).toEqual([]);
    expect(cancelled.results[0].photos).toEqual([]);
    expect(cancelled.signedBy).toBeUndefined();
    expect(
      getOperatorOrderProgress(
        [cancelled],
        cancelled.poNumber,
        cancelled.partId,
        cancelled.poQuantity,
      ).reserved,
    ).toBe(0);
    const activeKeys = new Set(
      [cancelled]
        .filter((inspection) => inspection.status !== "Cancelled")
        .map(inspectionUniqueKey),
    );
    expect(
      tryReserveInspectionKey(activeKeys, {
        poNumber: cancelled.poNumber,
        serial: cancelled.serial,
        kind: cancelled.kind,
        round: cancelled.round,
      }),
    ).toBe(true);
  });

  it("bằng chứng của hồ sơ đã gửi nếu bị thay đổi phải được lưu vết", () => {
    const submitted = makeInspection("SIGNED-EVIDENCE", "Operator", {
      status: "Submitted",
      signedAt: "2026-08-25T08:00:00.000Z",
      overallPhotos: ["overview.jpg"],
    });
    submitted.results[0].photos = ["point.jpg"];
    const changed = {
      ...submitted,
      results: submitted.results.map((result, index) =>
        index === 0 ? { ...result, photos: [] } : result,
      ),
      overallPhotos: [],
    };
    expect(archiveRemovedEvidence(submitted, changed, "NOW")).toHaveLength(2);
  });

  it("R2 kế thừa định danh sản phẩm nhưng lấy Line và Shift của người tái kiểm", () => {
    const previousOperator = makeInspection("RECHECK-001", "Operator", {
      id: "RECHECK-OP-R1",
      poNumber: "PO-RECHECK-001",
      poQuantity: 20,
      partId: "PART-RECHECK",
      templateId: "TPL-16P-V12",
      line: "L01",
      shift: "S1",
      round: 1,
    });
    const previousQa = makeInspection("RECHECK-001", "QA", {
      id: "RECHECK-QA-R1",
      poNumber: previousOperator.poNumber,
      poQuantity: previousOperator.poQuantity,
      partId: previousOperator.partId,
      templateId: previousOperator.templateId,
      line: "L01",
      shift: "S1",
      round: 1,
    });
    const inspector = {
      ...users.find((user) => user.role === "QA")!,
      line: "L03",
      shift: "S2",
      supervisorId: "SUP001",
    };
    const fresh = makeReinspectionDraft({
      previous: previousQa,
      previousOperator,
      ng: {
        ...seedNgCases[0],
        id: "NG-RECHECK-001",
        serial: previousQa.serial,
      },
      kind: "QA",
      inspector,
      nextRound: 2,
      templateId: previousQa.templateId,
      checklistItems,
    });
    expect(fresh).toMatchObject({
      poNumber: "PO-RECHECK-001",
      serial: "RECHECK-001",
      partId: "PART-RECHECK",
      poQuantity: 20,
      templateId: "TPL-16P-V12",
      line: "L03",
      shift: "S2",
      round: 2,
      qaId: inspector.id,
    });
    expect(fresh.approverId).toBeUndefined();
  });

  it("voided inspection preserves trace evidence but releases its operational slot", () => {
    const submitted = makeInspection("VOID-SUBMITTED-001", "Operator", {
      poNumber: "PO-VOID-SUBMITTED",
      partId: "GB-A",
      status: "Submitted",
      signedAt: "2026-08-26T08:00:00.000Z",
      overallPhotos: ["overview.jpg"],
    });
    submitted.results[0].value = "Fail";
    submitted.results[0].note = "Scratch";
    submitted.results[0].photos = ["fail.jpg"];

    const voided = voidInspectionRecord(
      submitted,
      "OP001",
      "Entered an incorrect serial",
      "2026-08-26T08:10:00.000Z",
    );
    expect(voided).toMatchObject({
      status: "Voided",
      voidedBy: "OP001",
      voidReason: "Entered an incorrect serial",
      overallPhotos: ["overview.jpg"],
    });
    expect(voided.results[0].photos).toEqual(["fail.jpg"]);
    expect(
      getOperatorOrderProgress(
        [voided],
        voided.poNumber,
        voided.partId,
        voided.poQuantity,
      ).reserved,
    ).toBe(0);
  });
});

describe("cấu hình ảnh theo BRD v0.3", () => {
  it("giữ số ảnh mỗi điểm trong khoảng Admin được phép", () => {
    expect(normalizeConfig({ maxPhotos: 0 }).maxPhotos).toBe(
      MIN_PHOTOS_PER_POINT,
    );
    expect(normalizeConfig({ maxPhotos: 99 }).maxPhotos).toBe(
      MAX_PHOTOS_PER_POINT,
    );
    expect(normalizeConfig({}).maxPhotos).toBe(3);
  });

  it("không còn ràng buộc ảnh riêng cho điểm 16", () => {
    const point16 = checklistItems.filter((item) => item.no === 16);

    expect(point16.length).toBeGreaterThan(0);
    expect(point16.every((item) => item.photoRequired === false)).toBe(true);
  });
});
