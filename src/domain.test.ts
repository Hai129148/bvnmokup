import { describe, expect, it } from "vitest";
import {
  activeAssignmentUserIds,
  attachLegacyOrderSessionLinks,
  authenticateInternalUser,
  buildNgDescription,
  buildNgOutcomeMessage,
  buildProductQualityUnits,
  canEditInspection,
  canExportReports,
  canMarkShipmentOk,
  canSupervisorSign,
  canSupervisorHandleInspection,
  canViewInspectionInHistory,
  canStartNextNgRound,
  canViewNgCase,
  compareInspections,
  countUniqueFailuresByChecklistItem,
  evidenceQueueBlockReason,
  findInspectionCounterpart,
  findInspectionsAwaitingCounterpart,
  findAssignedSupervisor,
  getOperatorOrderProgress,
  getQaSamplingProgress,
  hasActiveInspectionUniqueKey,
  hasCrossCheckNonConformity,
  inspectionOrderKey,
  matchesSearchPrefix,
  latestRoundInspections,
  latestCompletedProductQualityUnits,
  latestConfirmedProductQualityUnits,
  inspectionProductKey,
  inspectionUniqueKey,
  isQaSamplingEnabled,
  requiredSampleCount,
  transitionItemResult,
  tryReserveInspectionKey,
  validateOrderConsistency,
  validateResumedOrderSession,
  validatePendingApprovalTransfer,
  validateInspectionOrderSession,
  validateResults,
  validateTemplateForPublish,
} from "./domain";
import type { OrderWorkSession } from "./types";
import {
  checklistItems,
  config,
  makeInspection,
  seedInspections,
  seedNgCases,
  users,
} from "./data";

describe("nghiệp vụ checklist", () => {
  it("dữ liệu mock đã ký luôn có ảnh tổng quan bắt buộc", () => {
    const signedMockInspections = seedInspections.filter((item) => item.signedAt);
    expect(signedMockInspections.length).toBeGreaterThan(0);
    expect(
      signedMockInspections.every((item) => item.overallPhotos.length >= 1),
    ).toBe(true);
  });

  it("xác thực bằng mật khẩu riêng của từng tài khoản", () => {
    const customUsers = [
      { ...users[0], password: "matkhau-a" },
      { ...users[1], password: "matkhau-b" },
    ];
    expect(authenticateInternalUser(customUsers, users[0].id, "matkhau-a").user?.id).toBe(
      users[0].id,
    );
    expect(authenticateInternalUser(customUsers, users[0].id, "matkhau-b").error).toContain(
      "Sai mã nhân viên",
    );
    expect(
      authenticateInternalUser(
        [{ ...customUsers[0], active: false }],
        users[0].id,
        "matkhau-a",
      ).error,
    ).toContain("đã bị khóa");
  });
  it("xác định đúng Supervisor phụ trách Operator", () => {
    expect(findAssignedSupervisor(users, "OP001")?.id).toBe("SUP001");
    expect(
      findAssignedSupervisor(
        users.map((user) =>
          user.id === "SUP001" ? { ...user, active: false } : user,
        ),
        "OP001",
      ),
    ).toBeUndefined();
    expect(findAssignedSupervisor(users, "UNKNOWN")).toBeUndefined();
  });

  it("phát hiện người dùng hoạt động trước khi ngừng Line hoặc Shift", () => {
    expect(activeAssignmentUserIds(users, "line", "L03")).toContain("OP001");
    expect(activeAssignmentUserIds(users, "shift", "S1")).toContain("QA001");
    expect(
      activeAssignmentUserIds(
        users.map((user) => ({ ...user, active: false })),
        "line",
        "L03",
      ),
    ).toEqual([]);
  });
  it("bỏ phiếu Voided khỏi đối ứng, chỉ tiêu và KPI", () => {
    const voidedQa = makeInspection("VOID-001", "QA", {
      poNumber: "PO-VOID-001",
      partId: "MTR-A",
      status: "Voided",
      signedAt: "2026-08-26T08:00:00.000Z",
      supervisorSignedAt: "2026-08-26T08:01:00.000Z",
    });
    const freshQa = makeInspection("VOID-001", "QA", {
      poNumber: "PO-VOID-001",
      partId: "MTR-A",
    });
    const operator = makeInspection("VOID-001", "Operator", {
      poNumber: "PO-VOID-001",
      partId: "MTR-A",
    });
    expect(findInspectionCounterpart([voidedQa, operator], operator)).toBeUndefined();
    expect(findInspectionCounterpart([voidedQa, freshQa, operator], operator)?.id).toBe(freshQa.id);
    expect(
      getQaSamplingProgress([voidedQa], "PO-VOID-001", "MTR-A", "GearBox", 10, config)
        .reserved,
    ).toBe(0);
    expect(latestConfirmedProductQualityUnits([voidedQa])).toEqual([]);
  });
  it("chỉ Supervisor và Quality Manager được xuất báo cáo", () => {
    expect(canExportReports("Operator")).toBe(false);
    expect(canExportReports("QA")).toBe(false);
    expect(canExportReports("Admin")).toBe(false);
    expect(canExportReports("SupervisorOperator")).toBe(true);
    expect(canExportReports("SupervisorQA")).toBe(true);
    expect(canExportReports("QualityManager")).toBe(true);
  });

  it("QA chỉ xem phiếu QA do chính mình thực hiện trong lịch sử", () => {
    const qaUser = users.find((user) => user.id === "QA001")!;
    const ownQa = makeInspection("QA-OWN", "QA", { qaId: "QA001" });
    const otherQa = makeInspection("QA-OTHER", "QA", { qaId: "QA002" });
    const linkedOperator = makeInspection("QA-OWN", "Operator", {
      operatorId: "OP001",
    });
    expect(canViewInspectionInHistory(qaUser, ownQa)).toBe(true);
    expect(canViewInspectionInHistory(qaUser, otherQa)).toBe(false);
    expect(canViewInspectionInHistory(qaUser, linkedOperator)).toBe(false);
  });

  it("Operator chỉ xem phiếu Operator do chính mình thực hiện trong lịch sử", () => {
    const operator = users.find((user) => user.id === "OP001")!;
    expect(
      canViewInspectionInHistory(
        operator,
        makeInspection("OP-OWN", "Operator", { operatorId: "OP001" }),
      ),
    ).toBe(true);
    expect(
      canViewInspectionInHistory(
        operator,
        makeInspection("OP-OTHER", "Operator", { operatorId: "OP002" }),
      ),
    ).toBe(false);
    expect(
      canViewInspectionInHistory(
        operator,
        makeInspection("OP-QA", "QA", { qaId: "QA001" }),
      ),
    ).toBe(false);
  });

  it("mỗi Supervisor chỉ xem lịch sử đúng loại phiếu mình đã ký", () => {
    const supervisor = users.find((user) => user.id === "SUP001")!;
    const qaSupervisor = users.find((user) => user.id === "SUPQA001")!;
    expect(
      canViewInspectionInHistory(
        supervisor,
        makeInspection("SUP-OWN", "Operator", {
          approverId: "SUP001",
          supervisorSignedAt: new Date().toISOString(),
        }),
      ),
    ).toBe(true);
    expect(
      canViewInspectionInHistory(
        supervisor,
        makeInspection("SUP-WRONG-KIND", "QA", {
          approverId: "SUP001",
          supervisorSignedAt: new Date().toISOString(),
        }),
      ),
    ).toBe(false);
    expect(
      canViewInspectionInHistory(
        qaSupervisor,
        makeInspection("SUP-QA-OWN", "QA", {
          approverId: "SUPQA001",
          supervisorSignedAt: new Date().toISOString(),
        }),
      ),
    ).toBe(true);
    expect(
      canViewInspectionInHistory(
        supervisor,
        makeInspection("SUP-OTHER", "QA", {
          approverId: "SUP002",
          supervisorSignedAt: new Date().toISOString(),
        }),
      ),
    ).toBe(false);
    expect(
      canViewInspectionInHistory(
        supervisor,
        makeInspection("SUP-PENDING", "QA", {
          approverId: "SUP001",
        }),
      ),
    ).toBe(false);
    expect(
      canViewInspectionInHistory(
        supervisor,
        makeInspection("SUP-OPERATOR", "Operator", {
          approverId: "SUP001",
          supervisorSignedAt: new Date().toISOString(),
        }),
      ),
    ).toBe(true);
  });

  it("Supervisor chỉ xử lý đúng loại phiếu được phân công, kể cả khi approverId bị gán sai", () => {
    const supervisor = users.find((user) => user.id === "SUP001")!;
    const wrongKind = makeInspection("SUP-DASHBOARD-WRONG", "QA", {
      approverId: supervisor.id,
      signedAt: new Date().toISOString(),
    });
    const ownKind = makeInspection("SUP-DASHBOARD-OWN", "Operator", {
      approverId: supervisor.id,
      signedAt: new Date().toISOString(),
    });
    expect(canSupervisorHandleInspection(supervisor, wrongKind)).toBe(false);
    expect(canSupervisorHandleInspection(supervisor, ownKind)).toBe(true);
  });

  it("chỉ chủ sở hữu đúng vai trò được sửa phiếu Draft", () => {
    const operator = users.find((user) => user.id === "OP001")!;
    const qa = users.find((user) => user.id === "QA001")!;
    const manager = users.find((user) => user.id === "QM001")!;
    const operatorDraft = makeInspection("EDIT-OP", "Operator", {
      operatorId: operator.id,
      status: "Draft",
    });
    const qaDraft = makeInspection("EDIT-QA", "QA", {
      qaId: qa.id,
      status: "Draft",
    });
    expect(canEditInspection(operator, operatorDraft)).toBe(true);
    expect(canEditInspection(qa, qaDraft)).toBe(true);
    expect(canEditInspection(manager, operatorDraft)).toBe(false);
    expect(canEditInspection(manager, qaDraft)).toBe(false);
    expect(
      canEditInspection(operator, { ...operatorDraft, status: "Submitted" }),
    ).toBe(false);
  });

  it("định tuyến NG đúng cho Operator, QA và Supervisor liên quan", () => {
    const ng = seedNgCases.find((item) => item.status === "Open")!;
    const operator = users.find((user) => user.id === "OP001")!;
    const qa = users.find((user) => user.id === "QA001")!;
    const supervisor = users.find((user) => user.id === "SUP001")!;
    const qaSupervisor = users.find((user) => user.id === "SUPQA001")!;
    expect(canViewNgCase(operator, ng, seedInspections)).toBe(true);
    expect(canViewNgCase(qa, ng, seedInspections)).toBe(true);
    expect(canViewNgCase(supervisor, ng, seedInspections)).toBe(true);
    expect(canViewNgCase(qaSupervisor, ng, seedInspections)).toBe(true);
    expect(
      canViewNgCase(
        { ...qaSupervisor, id: supervisor.id },
        ng,
        seedInspections,
      ),
    ).toBe(false);
    expect(
      canViewNgCase({ ...supervisor, id: "SUP002" }, ng, seedInspections),
    ).toBe(false);
  });

  it("dữ liệu demo phủ đủ trạng thái để xem Dashboard theo vai trò", () => {
    const operator = users.find((user) => user.id === "OP001")!;
    const qa = users.find((user) => user.id === "QA001")!;
    const supervisor = users.find((user) => user.id === "SUP001")!;
    const qaSupervisor = users.find((user) => user.id === "SUPQA001")!;
    const operatorStatuses = new Set(
      seedInspections
        .filter((item) => canViewInspectionInHistory(operator, item))
        .map((item) => item.status),
    );
    const qaStatuses = new Set(
      seedInspections
        .filter((item) => canViewInspectionInHistory(qa, item))
        .map((item) => item.status),
    );
    const supervisorHistory = seedInspections.filter((item) =>
      canViewInspectionInHistory(supervisor, item),
    );
    const qaSupervisorHistory = seedInspections.filter((item) =>
      canViewInspectionInHistory(qaSupervisor, item),
    );
    for (const statuses of [operatorStatuses, qaStatuses]) {
      expect(statuses).toContain("Draft");
      expect(statuses).toContain("PendingSupervisorConfirmation");
      expect(statuses).toContain("CrossCheckFailed");
      expect(statuses).toContain("ShipmentOK");
    }
    expect(operatorStatuses).toContain("Submitted");
    expect(supervisorHistory.some((item) => item.kind === "Operator")).toBe(true);
    expect(supervisorHistory.some((item) => item.kind === "QA")).toBe(false);
    expect(qaSupervisorHistory.some((item) => item.kind === "QA")).toBe(true);
    expect(qaSupervisorHistory.some((item) => item.kind === "Operator")).toBe(false);
    expect(supervisorHistory.every((item) => item.supervisorSignedAt)).toBe(true);
    expect(qaSupervisorHistory.every((item) => item.supervisorSignedAt)).toBe(true);
  });

  it("mọi kết quả Fail đều bắt buộc ghi chú và ít nhất một ảnh", () => {
    const items = checklistItems.filter(
      (item) => item.templateId === "TPL-GEARBOX-V12",
    );
    const configuredItems = items.map((item) =>
      item.no === 3 ? { ...item, photoRequired: true } : item,
    );
    const inspection = makeInspection("TEST", "Operator");
    inspection.results = configuredItems.map((item) => ({
      itemNo: item.no,
      value: "Pass",
      note: "",
      photos: item.photoRequired ? ["tem.jpg"] : [],
    }));
    inspection.results[2] = { itemNo: 3, value: "Fail", note: "", photos: [] };
    const configuredErrors = validateResults(
      inspection.results,
      configuredItems,
    ).join(" ");
    expect(configuredErrors).toContain("Fail phải có ghi chú");
    expect(configuredErrors).toContain("Fail bắt buộc phải có ít nhất 1 ảnh");

    const noPhotoRule = configuredItems.map((item) =>
      item.no === 3 ? { ...item, photoRequired: false } : item,
    );
    expect(validateResults(inspection.results, noPhotoRule).join(" ")).toContain(
      "Fail bắt buộc phải có ít nhất 1 ảnh",
    );
  });

  it("điểm được cấu hình bắt buộc ảnh yêu cầu ảnh cho cả kết quả Pass", () => {
    const item = {
      ...checklistItems.find((entry) => entry.no === 1)!,
      required: true,
      photoRequired: true,
    };
    const result = [{ itemNo: item.no, value: "Pass" as const, note: "", photos: [] }];

    expect(validateResults(result, [item])).toContain(
      `Mục ${item.no}: bắt buộc phải có ít nhất 1 ảnh`,
    );
    expect(
      validateResults(
        [{ ...result[0], photos: ["evidence.jpg"] }],
        [item],
        6,
        ["overall.jpg"],
        3,
      ),
    ).toEqual([]);
  });

  it("giới hạn ảnh tổng quan sản phẩm theo cấu hình Admin", () => {
    const inspection = makeInspection("OVERVIEW", "Operator", {
      overallPhotos: ["1.jpg", "2.jpg", "3.jpg", "4.jpg"],
    });
    const errors = validateResults(
      inspection.results,
      [],
      6,
      inspection.overallPhotos,
      3,
    );
    expect(errors).toContain("Tổng quan sản phẩm: tối đa 3 ảnh");
  });

  it("bắt buộc ít nhất một ảnh tổng quan sản phẩm", () => {
    const errors = validateResults([], [], 6, [], 3);
    expect(errors).toContain(
      "Tổng quan sản phẩm: bắt buộc phải có ít nhất 1 ảnh",
    );
  });

  it("đổi Pass và Fail xóa bằng chứng cũ, bấm lại cùng kết quả thì giữ nguyên", () => {
    const failed = {
      itemNo: 1,
      value: "Fail" as const,
      note: "Rò rỉ",
      photos: ["fail.jpg"],
    };
    expect(transitionItemResult(failed, { value: "Pass" }, "NOW")).toMatchObject({
      value: "Pass",
      note: "",
      photos: [],
      checkedAt: "NOW",
    });
    expect(transitionItemResult(failed, { value: "Fail" }, "NOW")).toMatchObject({
      value: "Fail",
      note: "Rò rỉ",
      photos: ["fail.jpg"],
    });
    const passed = { ...failed, value: "Pass" as const, note: "ghi chú cũ" };
    expect(transitionItemResult(passed, { value: "Fail" }, "NOW")).toMatchObject({
      value: "Fail",
      note: "",
      photos: [],
    });
  });

  it("chặn ký gửi khi hàng đợi ảnh đang tải hoặc tải lỗi", () => {
    expect(evidenceQueueBlockReason(["Pending"])).toBe("UploadInProgress");
    expect(evidenceQueueBlockReason(["Uploading"])).toBe("UploadInProgress");
    expect(evidenceQueueBlockReason(["Synced"])).toBeNull();
    expect(evidenceQueueBlockReason(["Synced", "Error"])).toBe("UploadError");
  });

  it("phát hiện điểm khác nhau giữa Operator và QA", () => {
    const op = makeInspection("A", "Operator");
    const qa = makeInspection("A", "QA");
    op.results[0].value = "Pass";
    qa.results[0].value = "Fail";
    expect(compareInspections(op, qa)).toEqual([1]);
  });

  it("tạo mô tả NG từ tên điểm và kết quả thực tế", () => {
    const op = makeInspection("NG-DESCRIPTION", "Operator");
    const qa = makeInspection("NG-DESCRIPTION", "QA");
    op.results.forEach((result) => (result.value = "Pass"));
    qa.results.forEach((result) => (result.value = "Pass"));
    qa.results.find((result) => result.itemNo === 5)!.value = "Fail";
    qa.results.find((result) => result.itemNo === 8)!.value = "Fail";

    expect(buildNgDescription(op, qa, checklistItems)).toBe(
      "Sai khác tại #5 Rò rỉ dầu (Operator: Pass, QA: Fail); #8 Độ rung (Operator: Pass, QA: Fail).",
    );
  });

  it("mô tả rõ trường hợp Operator và QA cùng Fail", () => {
    const op = makeInspection("NG-MATCHED-FAIL", "Operator");
    const qa = makeInspection("NG-MATCHED-FAIL", "QA");
    op.results.forEach((result) => (result.value = "Pass"));
    qa.results.forEach((result) => (result.value = "Pass"));
    op.results.find((result) => result.itemNo === 11)!.value = "Fail";
    qa.results.find((result) => result.itemNo === 11)!.value = "Fail";

    expect(buildNgDescription(op, qa, checklistItems)).toBe(
      "Operator và QA cùng ghi nhận Fail tại #11 Bề mặt sơn.",
    );
    expect(buildNgOutcomeMessage(op, qa)).toBe(
      "Hệ thống mở NG do cả Operator và QA cùng ghi nhận 1 điểm Fail của sản phẩm.",
    );
  });

  it("thông báo đúng nguyên nhân NG do kết quả hai bên khác nhau", () => {
    const op = makeInspection("NG-OUTCOME", "Operator");
    const qa = makeInspection("NG-OUTCOME", "QA");
    op.results.forEach((result) => (result.value = "Pass"));
    qa.results.forEach((result) => (result.value = "Pass"));
    qa.results.find((result) => result.itemNo === 5)!.value = "Fail";

    expect(buildNgOutcomeMessage(op, qa)).toBe(
      "Hệ thống mở NG do kết quả Operator và QA khác nhau tại 1 điểm.",
    );
  });

  it("tạo phiếu theo số điểm thực tế của template, không cố định 16", () => {
    const threeItems = checklistItems
      .filter((item) => item.templateId === "TPL-GEARBOX-V12")
      .slice(0, 3);
    const inspection = makeInspection(
      "DYNAMIC",
      "Operator",
      {},
      threeItems,
    );
    expect(inspection.results).toHaveLength(3);
    expect(inspection.results.map((item) => item.itemNo)).toEqual([1, 2, 3]);
  });

  it("chặn phát hành template rỗng hoặc trùng mã điểm", () => {
    const items = checklistItems
      .filter((item) => item.templateId === "TPL-GEARBOX-V12")
      .slice(0, 2);
    expect(
      validateTemplateForPublish(
        items.map((item) => ({ ...item, active: false })),
      ),
    ).toContain("không có điểm kiểm tra Active");
    expect(
      validateTemplateForPublish([
        items[0],
        { ...items[1], code: items[0].code },
      ]),
    ).toContain("không được trùng nhau");
    expect(validateTemplateForPublish(items)).toBeNull();
  });

  it("tính chỉ tiêu QA theo Quantity của từng Production Order và làm tròn lên", () => {
    // Cấu hình mặc định: GearBox 100%, Motor 10%, GearMotor 100%, cả ba đều bật.
    expect(requiredSampleCount("Motor", 101, config)).toBe(11);
    expect(requiredSampleCount("GearBox", 24, config)).toBe(24);
    expect(requiredSampleCount("GearMotor", 24, config)).toBe(24);
  });

  it("chỉ tính chỉ tiêu cho loại sản phẩm Admin đã bật", () => {
    const configured = {
      ...config,
      qaSamplingRules: {
        ...config.qaSamplingRules,
        GearBox: { enabled: false, rate: 100 },
        GearMotor: { enabled: true, rate: 25 },
      },
    };
    expect(requiredSampleCount("GearBox", 20, configured)).toBe(0);
    expect(requiredSampleCount("GearMotor", 20, configured)).toBe(5);
  });

  it("không mở lấy mẫu QA khi tỷ lệ cấu hình bằng 0", () => {
    const zeroRateConfig = {
      ...config,
      qaSamplingRules: {
        ...config.qaSamplingRules,
        Motor: { enabled: true, rate: 0 },
      },
    };
    expect(isQaSamplingEnabled("Motor", zeroRateConfig)).toBe(false);
    expect(requiredSampleCount("Motor", 100, zeroRateConfig)).toBe(0);
  });

  it("Supervisor được gán có thể ký riêng từng phiếu sau khi người kiểm tra gửi", () => {
    const qa = makeInspection("A", "QA", {
      status: "Submitted",
      approverId: "SUP001",
      signedAt: new Date().toISOString(),
    });
    expect(canSupervisorSign(qa, "SUP001")).toBe(true);
    expect(canSupervisorSign(qa, "SUP002")).toBe(false);
    expect(
      canSupervisorSign({ ...qa, supervisorSignedAt: new Date().toISOString() }, "SUP001"),
    ).toBe(false);
    expect(canSupervisorSign({ ...qa, status: "Voided" }, "SUP001")).toBe(false);
    expect(canSupervisorSign({ ...qa, status: "Cancelled" }, "SUP001")).toBe(false);
  });

  it("chỉ Shipment OK khi hai phiếu đồng nhất, toàn bộ Pass và đủ hai chữ ký Supervisor", () => {
    const signedAt = new Date().toISOString();
    const op = makeInspection("SHIP-001", "Operator", {
      signedAt,
      supervisorSignedAt: signedAt,
    });
    const qa = makeInspection("SHIP-001", "QA", {
      signedAt,
      supervisorSignedAt: signedAt,
    });
    op.results.forEach((result) => (result.value = "Pass"));
    qa.results.forEach((result) => (result.value = "Pass"));
    expect(canMarkShipmentOk(op, qa)).toBe(true);
    expect(
      canMarkShipmentOk(
        { ...op, supervisorSignedAt: undefined },
        qa,
      ),
    ).toBe(false);
    qa.results[0].value = "Fail";
    expect(canMarkShipmentOk(op, qa)).toBe(false);
  });

  it("ghép cặp Operator và QA không phụ thuộc bên nào tạo trước", () => {
    const qaFirst = makeInspection("SER-001", "QA", {
      poNumber: "PO-001",
      round: 1,
      linkedId: undefined,
      operatorId: "",
    });
    const operatorLater = makeInspection("ser-001", "Operator", {
      poNumber: "po-001",
      round: 1,
    });
    expect(
      findInspectionCounterpart([qaFirst, operatorLater], qaFirst)?.id,
    ).toBe(operatorLater.id);
    expect(
      findInspectionCounterpart(
        [{ ...operatorLater, round: 2 }],
        qaFirst,
      ),
    ).toBeUndefined();
  });

  it("không dùng linkedId của vòng trước để đối chiếu phiếu tái kiểm", () => {
    const operatorR1 = makeInspection("SER-R2", "Operator", {
      poNumber: "PO-R2",
      round: 1,
    });
    const qaR2 = makeInspection("SER-R2", "QA", {
      poNumber: "PO-R2",
      round: 2,
      linkedId: operatorR1.id,
    });
    const operatorR2 = makeInspection("SER-R2", "Operator", {
      poNumber: "PO-R2",
      round: 2,
    });

    expect(findInspectionCounterpart([operatorR1], qaR2)).toBeUndefined();
    expect(findInspectionCounterpart([operatorR1, operatorR2], qaR2)?.id).toBe(
      operatorR2.id,
    );
  });

  it("không dùng phiếu Cancelled làm đối ứng", () => {
    const qa = makeInspection("SER-CANCELLED-PAIR", "QA", {
      poNumber: "PO-CANCELLED-PAIR",
    });
    const cancelledOperator = makeInspection("SER-CANCELLED-PAIR", "Operator", {
      poNumber: "PO-CANCELLED-PAIR",
      status: "Cancelled",
    });
    expect(findInspectionCounterpart([qa, cancelledOperator], qa)).toBeUndefined();
  });

  it("bản nháp đã hủy không còn được dùng làm phiếu đối ứng", () => {
    const qa = makeInspection("SER-EXPIRED-PAIR", "QA", {
      poNumber: "PO-EXPIRED-PAIR",
    });
    const cancelledOperator = makeInspection("SER-EXPIRED-PAIR", "Operator", {
      poNumber: "PO-EXPIRED-PAIR",
      status: "Cancelled",
      templateId: "TPL-LOCKED",
      partId: "PART-LOCKED",
      productType: "Motor",
    });
    expect(findInspectionCounterpart([qa, cancelledOperator], qa)).toBeUndefined();
  });

  it("báo cáo chỉ lấy vòng mới nhất theo PO, serial và vai trò", () => {
    const operatorR1 = makeInspection("SER-LATEST", "Operator", {
      id: "OP-LATEST-R1",
      poNumber: "PO-LATEST",
      round: 1,
    });
    const operatorR2 = makeInspection("SER-LATEST", "Operator", {
      id: "OP-LATEST-R2",
      poNumber: "PO-LATEST",
      round: 2,
    });
    const qaR1 = makeInspection("SER-LATEST", "QA", {
      id: "QA-LATEST-R1",
      poNumber: "PO-LATEST",
      round: 1,
    });

    expect(
      latestRoundInspections([operatorR1, operatorR2, qaR1]).map(
        (inspection) => inspection.id,
      ),
    ).toEqual(["OP-LATEST-R2", "QA-LATEST-R1"]);
  });

  it("bản nháp R2 không thay kết luận chất lượng R1 cho tới khi cặp R2 hoàn thành", () => {
    const signedAt = "2026-08-25T08:00:00.000Z";
    const opR1 = makeInspection("SER-QUALITY-LATEST", "Operator", {
      id: "OP-QUALITY-R1",
      poNumber: "PO-QUALITY-LATEST",
      round: 1,
      signedAt,
      updatedAt: signedAt,
    });
    const qaR1 = makeInspection("SER-QUALITY-LATEST", "QA", {
      id: "QA-QUALITY-R1",
      poNumber: "PO-QUALITY-LATEST",
      round: 1,
      signedAt,
      updatedAt: signedAt,
    });
    const opR2Draft = makeInspection("SER-QUALITY-LATEST", "Operator", {
      id: "OP-QUALITY-R2",
      poNumber: "PO-QUALITY-LATEST",
      round: 2,
      status: "Draft",
    });
    const qaR2 = makeInspection("SER-QUALITY-LATEST", "QA", {
      id: "QA-QUALITY-R2",
      poNumber: "PO-QUALITY-LATEST",
      round: 2,
      signedAt: "2026-08-25T10:00:00.000Z",
      updatedAt: "2026-08-25T10:00:00.000Z",
    });
    for (const inspection of [opR1, qaR1, opR2Draft, qaR2])
      inspection.results.forEach((result) => (result.value = "Pass"));

    expect(
      latestCompletedProductQualityUnits([opR1, qaR1, opR2Draft, qaR2])[0].round,
    ).toBe(1);

    const opR2Signed = {
      ...opR2Draft,
      signedAt: "2026-08-25T11:00:00.000Z",
      updatedAt: "2026-08-25T11:00:00.000Z",
    };
    expect(
      latestCompletedProductQualityUnits([opR1, qaR1, opR2Signed, qaR2])[0].round,
    ).toBe(2);

    opR1.supervisorSignedAt = "2026-08-25T08:10:00.000Z";
    qaR1.supervisorSignedAt = "2026-08-25T08:10:00.000Z";
    expect(
      latestConfirmedProductQualityUnits([opR1, qaR1, opR2Signed, qaR2])[0].round,
    ).toBe(1);

    opR2Signed.supervisorSignedAt = "2026-08-25T11:10:00.000Z";
    qaR2.supervisorSignedAt = "2026-08-25T11:10:00.000Z";
    expect(
      latestConfirmedProductQualityUnits([opR1, qaR1, opR2Signed, qaR2])[0].round,
    ).toBe(2);
  });

  it("bản nháp R2 đã hủy không thay vòng vận hành mới nhất còn hiệu lực", () => {
    const r1 = makeInspection("SER-OPS-LATEST", "Operator", {
      id: "OP-OPS-R1",
      poNumber: "PO-OPS-LATEST",
      round: 1,
      status: "CrossCheckFailed",
    });
    const r2Cancelled = makeInspection("SER-OPS-LATEST", "Operator", {
      id: "OP-OPS-R2",
      poNumber: "PO-OPS-LATEST",
      round: 2,
      status: "Cancelled",
    });
    expect(latestRoundInspections([r1, r2Cancelled]).map((item) => item.id)).toEqual([
      "OP-OPS-R1",
    ]);
  });

  it("khóa sản phẩm báo cáo dùng đồng thời Production Order và Serial", () => {
    const firstPo = makeInspection("SER-001", "Operator", {
      poNumber: "PO-001",
    });
    const secondPo = makeInspection("ser-001", "Operator", {
      poNumber: "PO-002",
    });
    expect(inspectionProductKey(firstPo)).not.toBe(
      inspectionProductKey(secondPo),
    );
  });

  it("tỷ lệ sản phẩm chỉ nhận cặp Operator và QA đã ký cùng vòng", () => {
    const signedAt = "2026-08-25T08:00:00.000Z";
    const operator = makeInspection("SER-PAIR", "Operator", {
      poNumber: "PO-PAIR",
      round: 1,
      signedAt,
      updatedAt: signedAt,
    });
    const qa = makeInspection("SER-PAIR", "QA", {
      poNumber: "PO-PAIR",
      round: 1,
      signedAt,
      updatedAt: signedAt,
    });
    operator.results.forEach((result) => (result.value = "Pass"));
    qa.results.forEach((result) => (result.value = "Pass"));

    expect(buildProductQualityUnits([operator, qa])).toMatchObject([
      { passed: true, round: 1, poNumber: "PO-PAIR", serial: "SER-PAIR" },
    ]);
    expect(
      buildProductQualityUnits([operator, { ...qa, round: 2 }]),
    ).toEqual([]);
    expect(buildProductQualityUnits([operator, { ...qa, signedAt: undefined }])).toEqual([]);
  });

  it("báo cáo không coi hai template khác nhau là cùng checklist", () => {
    const signedAt = "2026-08-25T08:00:00.000Z";
    const operator = makeInspection("REPORT-TEMPLATE", "Operator", {
      poNumber: "PO-REPORT-TEMPLATE",
      signedAt,
      updatedAt: signedAt,
    });
    const qa = makeInspection("REPORT-TEMPLATE", "QA", {
      poNumber: "PO-REPORT-TEMPLATE",
      signedAt,
      updatedAt: signedAt,
      templateId: "TPL-OTHER",
    });
    operator.results.forEach((result) => (result.value = "Pass"));
    qa.results.forEach((result) => (result.value = "Pass"));

    expect(buildProductQualityUnits([operator, qa])).toMatchObject([
      { passed: false },
    ]);
  });

  it("Top lỗi không nhân đôi khi Operator và QA cùng Fail một điểm", () => {
    const signedAt = "2026-08-25T08:00:00.000Z";
    const operator = makeInspection("SER-FAIL", "Operator", {
      poNumber: "PO-FAIL",
      signedAt,
    });
    const qa = makeInspection("SER-FAIL", "QA", {
      poNumber: "PO-FAIL",
      signedAt,
    });
    operator.results.find((result) => result.itemNo === 11)!.value = "Fail";
    qa.results.find((result) => result.itemNo === 11)!.value = "Fail";

    expect(
      countUniqueFailuresByChecklistItem([operator, qa]).get(
        `${operator.templateId}|11`,
      ),
    ).toBe(1);
  });

  it("QA có thể mở chỉ tiêu PO trước Operator và chỉ đếm Serial R1 duy nhất", () => {
    const signedAt = new Date().toISOString();
    const qaFirst = makeInspection("MTR-001", "QA", {
      poNumber: "PO-QA-FIRST",
      poQuantity: 20,
      productType: "Motor",
      operatorId: "",
      signedAt,
    });
    const duplicateSerial = makeInspection("mtr-001", "QA", {
      poNumber: "po-qa-first",
      poQuantity: 20,
      productType: "Motor",
      operatorId: "",
      signedAt,
    });
    const draftSecondSample = makeInspection("MTR-002", "QA", {
      poNumber: "PO-QA-FIRST",
      poQuantity: 20,
      productType: "Motor",
      operatorId: "",
    });
    const reinspection = makeInspection("MTR-003", "QA", {
      poNumber: "PO-QA-FIRST",
      poQuantity: 20,
      productType: "Motor",
      operatorId: "",
      round: 2,
      signedAt,
    });

    expect(
      getQaSamplingProgress(
        [qaFirst, duplicateSerial, draftSecondSample, reinspection],
        "PO-QA-FIRST",
        qaFirst.partId,
        "Motor",
        20,
        config,
      ),
    ).toMatchObject({ completed: 1, reserved: 2, target: 2 });
  });

  it("coi thiếu điểm hoặc khác template là sai đối chiếu", () => {
    const op = makeInspection("TEMPLATE-PAIR", "Operator");
    const qa = makeInspection("TEMPLATE-PAIR", "QA");
    qa.results = qa.results.slice(1);
    expect(compareInspections(op, qa)).toContain(1);
    op.results.forEach((result) => (result.value = "Pass"));
    qa.results.forEach((result) => (result.value = "Pass"));
    expect(canMarkShipmentOk(op, { ...qa, templateId: "TPL-OTHER" })).toBe(false);
  });

  it("tạo khóa phiếu từ PO, serial, vai trò và vòng", () => {
    const base = makeInspection("SER-KEY", "Operator", {
      poNumber: "PO-A",
      round: 1,
    });
    expect(inspectionUniqueKey(base)).not.toBe(
      inspectionUniqueKey({ ...base, poNumber: "PO-B" }),
    );
    expect(inspectionUniqueKey(base)).not.toBe(
      inspectionUniqueKey({ ...base, kind: "QA" }),
    );
    expect(inspectionUniqueKey(base)).not.toBe(
      inspectionUniqueKey({ ...base, round: 2 }),
    );
  });

  it("giữ khóa trùng theo dữ liệu đã lưu, kể cả khi ứng dụng được tải lại", () => {
    const active = makeInspection("DUPLICATE-001", "Operator", {
      poNumber: "PO-DUPLICATE-001",
      round: 1,
      status: "Draft",
    });
    const candidate = {
      poNumber: "PO-DUPLICATE-001",
      serial: "DUPLICATE-001",
      kind: "Operator" as const,
      round: 1,
    };
    expect(hasActiveInspectionUniqueKey([active], candidate)).toBe(true);
    expect(
      hasActiveInspectionUniqueKey([{ ...active, status: "Cancelled" }], candidate),
    ).toBe(false);
  });

  it("coi template khác nhau là NG, kể cả khi tất cả điểm đều Pass", () => {
    const op = makeInspection("TEMPLATE-NG-001", "Operator", {
      poNumber: "PO-TEMPLATE-NG-001",
      signedAt: "2026-08-26T08:00:00.000Z",
      supervisorSignedAt: "2026-08-26T08:01:00.000Z",
    });
    const qa = makeInspection("TEMPLATE-NG-001", "QA", {
      poNumber: "PO-TEMPLATE-NG-001",
      templateId: "TPL-OTHER",
      signedAt: "2026-08-26T08:00:00.000Z",
      supervisorSignedAt: "2026-08-26T08:01:00.000Z",
    });
    op.results.forEach((result) => (result.value = "Pass"));
    qa.results.forEach((result) => (result.value = "Pass"));
    expect(hasCrossCheckNonConformity(op, qa)).toBe(true);
    expect(canMarkShipmentOk(op, qa)).toBe(false);
  });

  it("template nằm trong khóa ghép cặp nên hai phiếu lệch template không đối chiếu", () => {
    const op = makeInspection("TEMPLATE-PAIR-001", "Operator", {
      poNumber: "PO-TEMPLATE-PAIR-001",
      signedAt: "2026-08-26T08:00:00.000Z",
    });
    const qa = makeInspection("TEMPLATE-PAIR-001", "QA", {
      poNumber: "PO-TEMPLATE-PAIR-001",
      templateId: "TPL-OTHER",
      signedAt: "2026-08-26T08:10:00.000Z",
    });

    expect(findInspectionCounterpart([op, qa], op)).toBeUndefined();
    expect(findInspectionCounterpart([op, qa], qa)).toBeUndefined();
  });

  it("phiếu đã gửi mà không ghép được cặp phải hiện ra là đang chờ đối ứng", () => {
    const op = makeInspection("AWAIT-001", "Operator", {
      poNumber: "PO-AWAIT-001",
      signedAt: "2026-08-26T08:00:00.000Z",
    });
    const qa = makeInspection("AWAIT-001", "QA", {
      poNumber: "PO-AWAIT-001",
      templateId: "TPL-OTHER",
      signedAt: "2026-08-26T08:10:00.000Z",
    });
    const awaiting = findInspectionsAwaitingCounterpart(
      [op, qa],
      config,
      new Date("2026-08-26T09:00:00.000Z"),
    );

    expect(awaiting.map((entry) => entry.inspection.id).sort()).toEqual(
      [op.id, qa.id].sort(),
    );
    expect(awaiting[0].blockedBy?.id).toBeDefined();
  });

  it("không báo chờ đối ứng khi cặp cùng template vừa được gửi", () => {
    const op = makeInspection("AWAIT-002", "Operator", {
      poNumber: "PO-AWAIT-002",
      signedAt: "2026-08-26T08:00:00.000Z",
    });
    const qa = makeInspection("AWAIT-002", "QA", {
      poNumber: "PO-AWAIT-002",
      signedAt: "2026-08-26T08:10:00.000Z",
    });

    expect(
      findInspectionsAwaitingCounterpart(
        [op, qa],
        config,
        new Date("2026-08-26T09:00:00.000Z"),
      ),
    ).toEqual([]);
  });

  it("service chỉ cho một người giữ alternate key khi hai người tạo đồng thời", () => {
    const keys = new Set<string>();
    const candidate = {
      poNumber: "PO-CONCURRENT",
      serial: "SER-CONCURRENT",
      kind: "Operator" as const,
      round: 1,
    };
    expect(tryReserveInspectionKey(keys, candidate)).toBe(true);
    expect(tryReserveInspectionKey(keys, candidate)).toBe(false);
    expect(
      tryReserveInspectionKey(keys, { ...candidate, kind: "QA" }),
    ).toBe(true);
  });

  it("tách Quantity theo từng dòng PO + Part No. (BRD v0.3 FR-10)", () => {
    const firstLine = makeInspection("SER-A", "Operator", {
      poNumber: "PO-MULTI",
      partId: "PART-A",
      poQuantity: 8,
      signedAt: "2026-08-25T08:00:00.000Z",
    });
    // Một PO mang nhiều Part No.; mỗi dòng có chỉ tiêu riêng.
    const secondLine = makeInspection("SER-B", "Operator", {
      poNumber: "PO-MULTI",
      partId: "PART-B",
      poQuantity: 5,
      signedAt: "2026-08-25T08:00:00.000Z",
    });
    expect(inspectionOrderKey(firstLine)).not.toBe(
      inspectionOrderKey(secondLine),
    );
    expect(
      getOperatorOrderProgress([firstLine, secondLine], "PO-MULTI", "PART-A", 8),
    ).toMatchObject({ completed: 1, reserved: 1, target: 8 });
    expect(
      getOperatorOrderProgress([firstLine, secondLine], "PO-MULTI", "PART-B", 5),
    ).toMatchObject({ completed: 1, reserved: 1, target: 5 });
  });

  it("trả về null khi Production Order chưa có phiếu nào", () => {
    const input = makeInspection("SER-NEW-ORDER", "Operator", {
      poNumber: "PO-NEW-ORDER",
      partId: "PART-NEW",
      poQuantity: 10,
    });
    const otherOrder = makeInspection("SER-OTHER-ORDER", "Operator", {
      poNumber: "PO-OTHER-ORDER",
      partId: "PART-OTHER",
      poQuantity: 4,
    });
    expect(validateOrderConsistency([], input)).toBeNull();
    expect(validateOrderConsistency([otherOrder], input)).toBeNull();
  });

  it("cho phép nhiều Part No. trên một Production Order (BRD v0.3 FR-10)", () => {
    const existing = makeInspection("SER-ONE-PART", "Operator", {
      poNumber: "PO-ONE-PART",
      partId: "PART-A",
      poQuantity: 12,
    });
    // Part No. khác trên cùng PO là một dòng đơn hàng mới, không còn bị chặn.
    expect(
      validateOrderConsistency([existing], { ...existing, partId: "PART-B" }),
    ).toBeNull();
    // Cùng dòng đơn hàng thì vẫn phải thống nhất, và so sánh không phân biệt hoa thường.
    expect(
      validateOrderConsistency([existing], { ...existing, partId: "part-a" }),
    ).toBeNull();
    expect(
      validateOrderConsistency([existing], {
        ...existing,
        partId: "part-a",
        poQuantity: 30,
      }),
    ).toContain("Quantity");
  });

  it("bắt các trường đầu phiếu của cùng Production Order phải thống nhất", () => {
    const existing = makeInspection("SER-ORDER-HEADER", "Operator", {
      poNumber: "PO-ORDER-HEADER",
      partId: "PART-HEADER",
      poQuantity: 12,
      productType: "GearBox",
      partDescription: "Hộp số A",
      customer: "BVN",
    });
    expect(
      validateOrderConsistency([existing], {
        ...existing,
        productType: "Motor",
      }),
    ).toContain("loại GearBox");
    expect(
      validateOrderConsistency([existing], { ...existing, poQuantity: 13 }),
    ).toContain("Quantity");
    expect(
      validateOrderConsistency([existing], {
        ...existing,
        partDescription: "Hộp số B",
      }),
    ).toContain("Mô tả sản phẩm");
    expect(
      validateOrderConsistency([existing], {
        ...existing,
        customer: "Khách khác",
      }),
    ).toContain("Khách hàng");
    expect(validateOrderConsistency([existing], existing)).toBeNull();
  });

  it("bỏ qua phiếu Cancelled và Voided khi tìm phiếu tham chiếu của dòng đơn hàng", () => {
    const cancelled = makeInspection("SER-ORDER-CANCELLED", "Operator", {
      poNumber: "PO-ORDER-STALE",
      partId: "PART-OLD",
      poQuantity: 12,
      status: "Cancelled",
    });
    const voided = makeInspection("SER-ORDER-VOIDED", "Operator", {
      poNumber: "PO-ORDER-STALE",
      partId: "PART-OLD",
      poQuantity: 12,
      status: "Voided",
    });
    // Cùng dòng PO + Part No. nhưng Quantity khác: chỉ phiếu còn hiệu lực mới
    // được dùng làm tham chiếu.
    const input = { ...cancelled, poQuantity: 30, status: "Draft" as const };
    expect(validateOrderConsistency([cancelled, voided], input)).toBeNull();
    expect(
      validateOrderConsistency(
        [
          cancelled,
          voided,
          { ...cancelled, id: "OP-ORDER-ACTIVE", status: "Draft" as const },
        ],
        input,
      ),
    ).toContain("12");
  });

  it("không so sánh phiếu đang sửa với chính nó", () => {
    const editing = makeInspection("SER-ORDER-SELF", "Operator", {
      id: "OP-ORDER-SELF",
      poNumber: "PO-ORDER-SELF",
      partId: "PART-SELF",
      poQuantity: 12,
    });
    const changed = { ...editing, poQuantity: 30 };
    expect(validateOrderConsistency([editing], changed)).toContain("Quantity");
    expect(validateOrderConsistency([editing], changed, editing.id)).toBeNull();
  });

  it("bản nháp giữ chỗ cho đến khi người tạo hủy", () => {
    const activeDraft = makeInspection("SER-DRAFT", "Operator", {
      poNumber: "PO-DRAFT",
      partId: "PART-DRAFT",
      status: "Draft",
    });
    const manuallyCancelledDraft = makeInspection("SER-EXPIRED", "Operator", {
      poNumber: "PO-DRAFT",
      partId: "PART-DRAFT",
      status: "Cancelled",
      cancelledBy: "OP001",
      cancelReason: "Người dùng hủy bản nháp",
    });
    const cancelledDraft = makeInspection("SER-CANCELLED", "Operator", {
      poNumber: "PO-DRAFT",
      partId: "PART-DRAFT",
      status: "Cancelled",
    });
    expect(
      getOperatorOrderProgress(
        [activeDraft, manuallyCancelledDraft, cancelledDraft],
        "PO-DRAFT",
        activeDraft.partId,
        10,
      ),
    ).toMatchObject({ completed: 0, reserved: 1, target: 10 });
  });

  it("chỉ mở vòng NG kế tiếp khi cả Supervisor Operator và QA đã ký", () => {
    const operator = makeInspection("SER-NG-SIGN", "Operator", {
      id: "OP-NG-SIGN-R1",
      supervisorSignedAt: "2026-08-25T08:00:00.000Z",
    });
    const qa = makeInspection("SER-NG-SIGN", "QA", {
      id: "QA-NG-SIGN-R1",
    });
    const ng = {
      ...seedNgCases[0],
      operatorInspectionId: operator.id,
      qaInspectionId: qa.id,
      inspectionId: qa.id,
    };
    expect(canStartNextNgRound(ng, [operator, qa])).toBe(false);
    expect(
      canStartNextNgRound(
        ng,
        [
          operator,
          { ...qa, supervisorSignedAt: "2026-08-25T08:05:00.000Z" },
        ],
      ),
    ).toBe(true);
    expect(
      canStartNextNgRound(
        { ...ng, status: "Resolved" },
        [
          operator,
          { ...qa, supervisorSignedAt: "2026-08-25T08:05:00.000Z" },
        ],
      ),
    ).toBe(false);
  });
  it("locks resumed-order header and checklist snapshot", () => {
    const session: OrderWorkSession = {
      id: "OWS-QA-SNAPSHOT",
      userId: "QA001",
      role: "QA",
      productType: "Motor",
      poNumber: "PO-MTR-001",
      poQuantity: 20,
      partId: "MTR-A",
      partDescription: "Motor A",
      customer: "BVN",
      templateId: "TPL-MTR-V12",
      templateVersion: "v1.2",
      qaSamplingRate: 10,
      qaTarget: 2,
      status: "Active",
      createdAt: "2026-08-26T08:00:00.000Z",
      updatedAt: "2026-08-26T08:00:00.000Z",
    };
    const payload = {
      productType: "Motor" as const,
      poNumber: "po-mtr-001",
      poQuantity: 20,
      partId: "mtr-a",
      partDescription: "Motor A",
      customer: "BVN",
      templateId: "TPL-MTR-V12",
    };

    expect(validateResumedOrderSession(session, payload)).toBeNull();
    expect(
      validateResumedOrderSession(session, { ...payload, poQuantity: 21 }),
    ).toContain("Quantity");
    expect(
      validateResumedOrderSession(session, { ...payload, templateId: "TPL-MTR-V13" }),
    ).toContain("Checklist template");
    expect(
      validateResumedOrderSession(session, { ...payload, partId: "MTR-B" }),
    ).toContain("Part No.");
  });

  it("only permits a valid pending approval transfer", () => {
    const inspection = makeInspection("TRANSFER-001", "Operator", {
      status: "Submitted",
      signedAt: "2026-08-26T08:00:00.000Z",
      approverId: "SUP001",
    });
    const opSupervisor = users.find((user) => user.id === "SUP001");
    const qaSupervisor = users.find(
      (user) => user.role === "SupervisorQA",
    );

    expect(validatePendingApprovalTransfer(inspection, opSupervisor)).toContain(
      "người xác nhận hiện tại",
    );
    expect(validatePendingApprovalTransfer(inspection, qaSupervisor)).toContain(
      "không hợp lệ",
    );
    expect(
      validatePendingApprovalTransfer(
        inspection,
        { ...opSupervisor!, id: "SUP-REPLACEMENT" },
      ),
    ).toBeNull();
    expect(
      validatePendingApprovalTransfer(
        { ...inspection, supervisorSignedAt: "2026-08-26T08:05:00.000Z" },
        { ...opSupervisor!, id: "SUP-REPLACEMENT" },
      ),
    ).toContain("đang chờ");
  });

  it("backfills a legacy R1 draft with its unique order-session snapshot", () => {
    const draft = makeInspection("LEGACY-SESSION-001", "Operator", {
      id: "OP-LEGACY-SESSION-001",
      poNumber: "PO-LEGACY-001",
      poQuantity: 6,
      partId: "GB-LEGACY",
      status: "Draft",
      orderSessionId: undefined,
    });
    const session: OrderWorkSession = {
      id: "OWS-LEGACY-001",
      userId: draft.operatorId,
      role: "Operator",
      productType: draft.productType,
      poNumber: draft.poNumber,
      poQuantity: draft.poQuantity,
      partId: draft.partId,
      partDescription: draft.partDescription,
      customer: draft.customer,
      templateId: draft.templateId,
      status: "Active",
      createdAt: draft.createdAt,
      updatedAt: draft.updatedAt,
    };
    const [linked] = attachLegacyOrderSessionLinks([draft], [session]);

    expect(linked.orderSessionId).toBe(session.id);
    expect(validateInspectionOrderSession(linked, [session])).toBeNull();
    expect(
      validateInspectionOrderSession(
        { ...linked, partId: "GB-CHANGED" },
        [session],
      ),
    ).toContain("Part No.");
  });

  it("does not guess an order-session link when legacy data is ambiguous", () => {
    const draft = makeInspection("LEGACY-AMBIGUOUS-001", "Operator", {
      poNumber: "PO-AMBIGUOUS-001",
      partId: "GB-AMBIGUOUS",
      status: "Draft",
      orderSessionId: undefined,
    });
    const baseSession: OrderWorkSession = {
      id: "OWS-AMBIGUOUS-001",
      userId: draft.operatorId,
      role: "Operator",
      productType: draft.productType,
      poNumber: draft.poNumber,
      poQuantity: draft.poQuantity,
      partId: draft.partId,
      partDescription: draft.partDescription,
      customer: draft.customer,
      templateId: draft.templateId,
      status: "Active",
      createdAt: draft.createdAt,
      updatedAt: draft.updatedAt,
    };
    const [unlinked] = attachLegacyOrderSessionLinks(
      [draft],
      [baseSession, { ...baseSession, id: "OWS-AMBIGUOUS-002" }],
    );

    expect(unlinked.orderSessionId).toBeUndefined();
    expect(
      validateInspectionOrderSession(unlinked, [baseSession]),
    ).toContain("chưa có liên kết");
  });
});
  it("tìm kiếm khớp theo tiền tố trên từng trường, không phải chứa chuỗi ghép", () => {
    const serial = "GBX-260824-101";
    const partId = "GB-120-PL-STD";
    const desc = "Planetary gearbox";

    // Khớp tiền tố của bất kỳ trường nào.
    expect(matchesSearchPrefix("GBX", serial, partId, desc)).toBe(true);
    expect(matchesSearchPrefix("gb-120", serial, partId, desc)).toBe(true);
    expect(matchesSearchPrefix("planetary", serial, partId, desc)).toBe(true);

    // Không còn khớp kiểu "chứa" ở giữa chuỗi — đây chính là thay đổi hành vi
    // bắt buộc để giữ delegation trên Dataverse.
    expect(matchesSearchPrefix("260824", serial, partId, desc)).toBe(false);
    expect(matchesSearchPrefix("gearbox", serial, partId, desc)).toBe(false);

    // Không được ghép các trường rồi khớp bắc cầu qua ranh giới trường.
    expect(matchesSearchPrefix("101 GB-120", serial, partId, desc)).toBe(false);

    // Chuỗi rỗng hoặc chỉ khoảng trắng nghĩa là không lọc.
    expect(matchesSearchPrefix("", serial)).toBe(true);
    expect(matchesSearchPrefix("   ", serial)).toBe(true);

    // Bỏ qua trường trống mà không lỗi.
    expect(matchesSearchPrefix("GBX", undefined, serial)).toBe(true);
    expect(matchesSearchPrefix("ZZZ", undefined, "")).toBe(false);
  });

