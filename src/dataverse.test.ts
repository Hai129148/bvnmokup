import { describe, expect, it } from "vitest";
import {
  checklistItems,
  checklistTemplates,
  config,
  makeInspection,
  productionLines,
  users,
  workShifts,
} from "./data";
import { inspectionsFromDataverse, toDataverseSnapshot } from "./dataverse";

describe("ánh xạ Dataverse", () => {
  it("tách một phiếu thành bvn_inspection và 16 dòng bvn_inspectionresult", () => {
    const operator = makeInspection("MTR-PO-001", "Operator", {
      poNumber: "PO-MTR-001",
      poQuantity: 100,
      productType: "Motor",
    });
    const snapshot = toDataverseSnapshot({
      inspections: [operator],
      ngCases: [],
      checklistItems,
      users,
      config,
    });
    expect(snapshot.bvn_inspection).toHaveLength(1);
    expect(snapshot.bvn_inspectionresult).toHaveLength(16);
    expect(snapshot.bvn_inspection[0].bvn_ponumber).toBe("PO-MTR-001");
    expect(snapshot.bvn_inspection[0].bvn_poquantity).toBe(100);
  });

  it("giữ Production Order và Quantity khi hydrate lại phiếu QA", () => {
    const qa = makeInspection("MTR-PO-002", "QA", {
      poNumber: "PO-MTR-002",
      poQuantity: 80,
      productType: "Motor",
      linkedId: "OP-002",
      isSampled: true,
      qaSignatureData: "data:image/png;base64,QA-SIGNATURE",
    });
    const snapshot = toDataverseSnapshot({
      inspections: [qa],
      ngCases: [],
      checklistItems,
      users,
      config,
    });
    const hydrated = inspectionsFromDataverse(snapshot)[0];
    expect(hydrated.poNumber).toBe("PO-MTR-002");
    expect(hydrated.poQuantity).toBe(80);
    expect(hydrated.linkedId).toBe("OP-002");
    expect(hydrated.isSampled).toBe(true);
    expect(hydrated.qaSignatureData).toBe(
      "data:image/png;base64,QA-SIGNATURE",
    );
  });

  it("lưu và hydrate ảnh tổng quan sản phẩm tách khỏi ảnh từng điểm", () => {
    const inspection = makeInspection("GB-OVERVIEW-001", "Operator", {
      overallPhotos: [
        "data:image/png;base64,OVERVIEW-1",
        "data:image/png;base64,OVERVIEW-2",
      ],
    });
    const snapshot = toDataverseSnapshot({
      inspections: [inspection],
      ngCases: [],
      checklistItems,
      users,
      config,
    });
    expect(
      snapshot.lib_Evidence.filter(
        (item) => item.EvidenceType === "ProductOverview",
      ),
    ).toHaveLength(2);
    expect(inspectionsFromDataverse(snapshot)[0].overallPhotos).toHaveLength(2);
  });

  it("lưu hai cờ delegation-friendly cho vòng vận hành và vòng chất lượng", () => {
    const signedAt = "2026-08-25T08:00:00.000Z";
    const opR1 = makeInspection("FLAG-001", "Operator", {
      id: "FLAG-OP-R1",
      poNumber: "PO-FLAG-001",
      round: 1,
      signedAt,
      supervisorSignedAt: signedAt,
      updatedAt: signedAt,
    });
    const qaR1 = makeInspection("FLAG-001", "QA", {
      id: "FLAG-QA-R1",
      poNumber: "PO-FLAG-001",
      round: 1,
      signedAt,
      supervisorSignedAt: signedAt,
      updatedAt: signedAt,
    });
    const opR2Draft = makeInspection("FLAG-001", "Operator", {
      id: "FLAG-OP-R2",
      poNumber: "PO-FLAG-001",
      round: 2,
      status: "Draft",
    });
    const snapshot = toDataverseSnapshot({
      inspections: [opR1, qaR1, opR2Draft],
      ngCases: [],
      checklistItems,
      users,
      config,
    });
    const byId = new Map(
      snapshot.bvn_inspection.map((inspection) => [
        inspection.bvn_inspectionid,
        inspection,
      ]),
    );
    expect(byId.get("FLAG-OP-R2")).toMatchObject({
      bvn_islatestoperationalround: true,
      bvn_islatestcompletedqualityround: false,
    });
    expect(byId.get("FLAG-OP-R1")?.bvn_islatestcompletedqualityround).toBe(true);
    expect(byId.get("FLAG-QA-R1")?.bvn_islatestcompletedqualityround).toBe(true);
  });

  it("không hydrate ảnh đã xóa mềm nhưng vẫn giữ metadata audit", () => {
    const inspection = makeInspection("GB-EVIDENCE-INACTIVE", "Operator", {
      overallPhotos: ["data:image/png;base64,ACTIVE"],
      inactiveEvidence: [
        {
          id: "EVIDENCE-INACTIVE-1",
          round: 1,
          capturedAt: "2026-08-25T08:00:00.000Z",
          fileName: "data:image/png;base64,REMOVED",
          evidenceType: "ProductOverview",
        },
      ],
    });
    const snapshot = toDataverseSnapshot({
      inspections: [inspection],
      ngCases: [],
      checklistItems,
      users,
      config,
    });
    const hydrated = inspectionsFromDataverse(snapshot)[0];

    expect(
      snapshot.lib_Evidence.find((item) => item.id === "EVIDENCE-INACTIVE-1"),
    ).toMatchObject({ IsActive: false, InspectionId: inspection.id });
    expect(hydrated.overallPhotos).toEqual(["data:image/png;base64,ACTIVE"]);
    expect(hydrated.inactiveEvidence).toMatchObject([
      { id: "EVIDENCE-INACTIVE-1", evidenceType: "ProductOverview" },
    ]);
  });

  it("lưu và hydrate audit vô hiệu hóa phiếu", () => {
    const inspection = makeInspection("VOID-AUDIT", "Operator", {
      status: "Voided",
      signedAt: "2026-08-26T08:00:00.000Z",
      voidedBy: "OP001",
      voidedAt: "2026-08-26T08:05:00.000Z",
      voidReason: "Nhập sai Serial",
    });
    const snapshot = toDataverseSnapshot({
      inspections: [inspection], ngCases: [], checklistItems, users, config,
    });
    expect(snapshot.bvn_inspection[0]).toMatchObject({
      statuscode: "Voided", bvn_voidedby: "OP001", bvn_voidreason: "Nhập sai Serial",
    });
    expect(inspectionsFromDataverse(snapshot)[0]).toMatchObject({
      status: "Voided", voidedAt: "2026-08-26T08:05:00.000Z",
    });
  });

  it("không gán người ký cho phiếu hết hạn hoặc đã hủy chưa từng gửi", () => {
    const cancelled = makeInspection("DRAFT-CANCELLED-UNSIGNED", "QA", {
      status: "Cancelled",
      signedBy: undefined,
      signedAt: undefined,
    });
    const snapshot = toDataverseSnapshot({
      inspections: [cancelled],
      ngCases: [],
      checklistItems,
      users,
      config,
    });

    expect(snapshot.bvn_inspection[0].bvn_islocked).toBe(true);
    expect(inspectionsFromDataverse(snapshot)[0].signedBy).toBeUndefined();
  });

  it("phân biệt NG do hai bên cùng Fail với NG do kết quả sai khác", () => {
    const operator = makeInspection("GB-NG-001", "Operator", {
      id: "OP-NG-001",
      poNumber: "PO-NG-001",
      status: "CrossCheckFailed",
    });
    const qa = makeInspection("GB-NG-001", "QA", {
      id: "QA-NG-001",
      poNumber: "PO-NG-001",
      linkedId: operator.id,
      status: "CrossCheckFailed",
    });
    operator.results.forEach((result) => (result.value = "Pass"));
    qa.results.forEach((result) => (result.value = "Pass"));
    operator.results[0].value = qa.results[0].value = "Fail";
    const snapshot = toDataverseSnapshot({
      inspections: [operator, qa],
      ngCases: [],
      checklistItems,
      users,
      config,
    });
    expect(
      snapshot.bvn_inspection.find(
        (item) => item.bvn_inspectionid === qa.id,
      )?.bvn_crosscheckoutcome,
    ).toBe("MatchedFail");
  });

  it("giữ snapshot Supervisor và chữ ký xác nhận khi hydrate", () => {
    const qa = makeInspection("GB-SIGN-001", "QA", {
      status: "ShipmentOK",
      approverId: "SUP001",
      supervisorSignedAt: "2026-08-24T08:05:00.000Z",
      supervisorSignatureData: "data:image/png;base64,SIGNATURE",
    });
    const snapshot = toDataverseSnapshot({
      inspections: [qa],
      ngCases: [],
      checklistItems,
      users,
      config,
    });
    expect(
      snapshot.lib_Evidence.some(
        (item) => item.EvidenceType === "SignatureSupervisor",
      ),
    ).toBe(true);
    expect(inspectionsFromDataverse(snapshot)[0]).toMatchObject({
      approverId: "SUP001",
      supervisorSignatureData: "data:image/png;base64,SIGNATURE",
    });
  });

  it("giữ quan hệ phiếu cũ và vòng tái kiểm mới khi hydrate", () => {
    const reinspection = makeInspection("GMT-R2-001", "QA", {
      round: 2,
      linkedId: "OP-R2-001",
      reinspectionOf: "QA-R1-001",
      qaId: "QA001",
    });
    const snapshot = toDataverseSnapshot({
      inspections: [reinspection],
      ngCases: [],
      checklistItems,
      users,
      config,
    });
    expect(snapshot.bvn_inspection[0]).toMatchObject({
      bvn_reinspectionround: 2,
      bvn_reinspectionof: "QA-R1-001",
      bvn_linkedinspectionid: "OP-R2-001",
    });
    expect(inspectionsFromDataverse(snapshot)[0]).toMatchObject({
      round: 2,
      reinspectionOf: "QA-R1-001",
      linkedId: "OP-R2-001",
    });
  });

  it("lưu danh sách template theo từng loại sản phẩm", () => {
    const snapshot = toDataverseSnapshot({
      inspections: [],
      ngCases: [],
      checklistItems,
      checklistTemplates,
      users,
      config,
    });
    expect(snapshot.bvn_checklisttemplate).toHaveLength(3);
    expect(
      snapshot.bvn_checklisttemplate?.map((item) => item.productType),
    ).toEqual(["GearBox", "Motor", "GearMotor"]);
  });

  it("lưu Line và Shift thành hai bảng Dataverse riêng", () => {
    const snapshot = toDataverseSnapshot({
      inspections: [],
      ngCases: [],
      checklistItems,
      users,
      productionLines,
      workShifts,
      config,
    });
    expect(snapshot.bvn_line).toEqual(productionLines);
    expect(snapshot.bvn_shift).toEqual(workShifts);
    expect(snapshot.bvn_userprofile[0]).toMatchObject({
      line: "L03",
      shift: "S1",
    });
  });

  it("lưu thông báo theo người nhận và trạng thái đã đọc", () => {
    const notification = {
      id: "NOTI-001",
      eventKey: "SupervisorConfirmationRequested:QA-001:SUP001:R1",
      recipientId: "SUP001",
      type: "SupervisorConfirmationRequested" as const,
      severity: "warning" as const,
      title: "Phiếu chờ Supervisor xác nhận",
      message: "GBX-001 · PO-001",
      target: "approval" as const,
      recordId: "QA-001",
      sourceId: "QA-001",
      createdAt: "2026-08-24T09:00:00.000Z",
      readAt: "2026-08-24T09:05:00.000Z",
    };
    const snapshot = toDataverseSnapshot({
      inspections: [],
      ngCases: [],
      checklistItems,
      users,
      notifications: [notification],
      config,
    });
    expect(snapshot.bvn_notification).toEqual([notification]);
  });

  it("lưu phiên đơn hàng để tiếp tục nhập Serial sau khi đăng nhập lại", () => {
    const orderSession = {
      id: "OWS-001",
      userId: "OP001",
      role: "Operator" as const,
      productType: "Motor" as const,
      poNumber: "PO-MOTOR-001",
      poQuantity: 20,
      partId: "MTR-001",
      partDescription: "Motor type 1",
      customer: "BVN",
      templateId: "TPL-MOTOR-V12",
      status: "Active" as const,
      createdAt: "2026-08-25T08:00:00.000Z",
      updatedAt: "2026-08-25T08:00:00.000Z",
    };
    const snapshot = toDataverseSnapshot({
      inspections: [],
      ngCases: [],
      checklistItems,
      users,
      orderSessions: [orderSession],
      config,
    });
    expect(snapshot.bvn_orderworksession).toEqual([orderSession]);
  });

  it("persists the order-session lookup on an inspection draft", () => {
    const inspection = makeInspection("SESSION-DRAFT-001", "QA", {
      id: "QA-SESSION-DRAFT-001",
      orderSessionId: "OWS-QA-001",
      status: "Draft",
    });
    const snapshot = toDataverseSnapshot({
      inspections: [inspection],
      ngCases: [],
      checklistItems,
      users,
      config,
    });

    expect(snapshot.bvn_inspection[0].bvn_orderworksessionid).toBe(
      "OWS-QA-001",
    );
    expect(inspectionsFromDataverse(snapshot)[0].orderSessionId).toBe(
      "OWS-QA-001",
    );
  });

  it("ghi nhận kết quả đối chiếu nội bộ trước khi đủ chữ ký Supervisor", () => {
    const operator = makeInspection("SER-PENDING-NG", "Operator", {
      id: "OP-PENDING-NG",
      status: "PendingSupervisorConfirmation",
      crossCheckedAt: "2026-08-25T08:03:00.000Z",
    });
    const qa = makeInspection("SER-PENDING-NG", "QA", {
      id: "QA-PENDING-NG",
      linkedId: operator.id,
      status: "PendingSupervisorConfirmation",
      crossCheckedAt: "2026-08-25T08:03:00.000Z",
    });
    const ngCase = {
      id: "NG-PENDING-SIGN",
      inspectionId: qa.id,
      operatorInspectionId: operator.id,
      qaInspectionId: qa.id,
      poNumber: qa.poNumber,
      serial: qa.serial,
      round: 1,
      reason: "Mismatch" as const,
      comparisonOutcome: "Mismatch" as const,
      itemNos: [1],
      description: "Kết quả khác nhau",
      status: "PendingSignatures" as const,
      ownerId: "SUP001",
      createdAt: "2026-08-25T08:00:00.000Z",
    };
    const snapshot = toDataverseSnapshot({
      inspections: [operator, qa],
      ngCases: [ngCase],
      checklistItems,
      users,
      config,
    });
    expect(
      snapshot.bvn_inspection.find(
        (inspection) => inspection.bvn_inspectionid === qa.id,
      ),
    ).toMatchObject({
      bvn_crosscheckoutcome: "Mismatched",
      bvn_crosscheckat: "2026-08-25T08:03:00.000Z",
      bvn_ngstatus: "PendingSignatures",
    });
    expect(inspectionsFromDataverse(snapshot)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: operator.id,
          crossCheckedAt: "2026-08-25T08:03:00.000Z",
        }),
        expect.objectContaining({
          id: qa.id,
          crossCheckedAt: "2026-08-25T08:03:00.000Z",
        }),
      ]),
    );
  });

  it("lưu NG thành bản ghi bền vững có khóa PO, cặp phiếu và vòng", () => {
    const ngCase = {
      id: "NG-STABLE-001",
      inspectionId: "QA-STABLE-001",
      operatorInspectionId: "OP-STABLE-001",
      qaInspectionId: "QA-STABLE-001",
      poNumber: "PO-STABLE-001",
      serial: "SER-STABLE-001",
      round: 2,
      reason: "Both" as const,
      itemNos: [5],
      description: "Sai khác và có Fail",
      status: "Open" as const,
      ownerId: "SUP001",
      createdAt: "2026-08-25T08:00:00.000Z",
    };
    const snapshot = toDataverseSnapshot({
      inspections: [],
      ngCases: [ngCase],
      checklistItems,
      users,
      config,
    });
    expect(snapshot.bvn_ngcase).toEqual([ngCase]);
  });

  it("lưu được vòng và cặp phiếu đã đóng NG", () => {
    const operator = makeInspection("SER-NG-CLOSED", "Operator", {
      id: "OP-NG-CLOSED-R2",
      round: 2,
      status: "ShipmentOK",
    });
    const qa = makeInspection("SER-NG-CLOSED", "QA", {
      id: "QA-NG-CLOSED-R2",
      round: 2,
      status: "ShipmentOK",
    });
    const ngCase = {
      id: "NG-CLOSED-001",
      inspectionId: "QA-NG-SOURCE-R1",
      operatorInspectionId: "OP-NG-SOURCE-R1",
      qaInspectionId: "QA-NG-SOURCE-R1",
      poNumber: operator.poNumber,
      serial: operator.serial,
      round: 1,
      reason: "Mismatch" as const,
      itemNos: [5],
      description: "Sai khác tại vòng 1",
      status: "Resolved" as const,
      ownerId: "SUP001",
      createdAt: "2026-08-25T08:00:00.000Z",
      resolvedAt: "2026-08-25T10:00:00.000Z",
      resolvedRound: 2,
      resolutionOperatorInspectionId: operator.id,
      resolutionQaInspectionId: qa.id,
    };
    const snapshot = toDataverseSnapshot({
      inspections: [operator, qa],
      ngCases: [ngCase],
      checklistItems,
      users,
      config,
    });

    expect(snapshot.bvn_ngcase).toEqual([ngCase]);
    expect(snapshot.bvn_inspection.every((item) => item.bvn_ngstatus === "Closed")).toBe(true);
  });

  it("gắn metadata truy vết cho ảnh bằng chứng", () => {
    const inspection = makeInspection("EVIDENCE-001", "Operator", {
      id: "OP-EVIDENCE-001",
      poNumber: "PO-EVIDENCE-001",
      round: 2,
      overallPhotos: ["data:image/png;base64,OVERVIEW"],
    });
    inspection.results[0].photos = ["data:image/png;base64,POINT"];
    const snapshot = toDataverseSnapshot({
      inspections: [inspection],
      ngCases: [],
      checklistItems,
      users,
      config,
    });
    const pointEvidence = snapshot.lib_Evidence.find(
      (item) => item.EvidenceType === "ChecklistPhoto",
    );
    const overallEvidence = snapshot.lib_Evidence.find(
      (item) => item.EvidenceType === "ProductOverview",
    );
    expect(pointEvidence).toMatchObject({
      InspectionId: inspection.id,
      Round: 2,
      IsActive: true,
    });
    expect(pointEvidence?.PointCode).toBeTruthy();
    expect(overallEvidence).toMatchObject({
      InspectionId: inspection.id,
      Round: 2,
      IsActive: true,
    });
  });

  it("giữ metadata hủy thủ công của bản nháp", () => {
    const cancelled = makeInspection("DRAFT-META-001", "Operator", {
      status: "Cancelled",
      cancelledBy: "OP001",
      cancelledAt: "2026-08-25T12:05:00.000Z",
      cancelReason: "Người dùng hủy bản nháp",
    });
    const snapshot = toDataverseSnapshot({
      inspections: [cancelled],
      ngCases: [],
      checklistItems,
      users,
      config,
    });
    expect(snapshot.bvn_inspection[0]).toMatchObject({
      bvn_cancelledby: "OP001",
      bvn_cancelledat: "2026-08-25T12:05:00.000Z",
    });
    expect(inspectionsFromDataverse(snapshot)[0]).toMatchObject({
      status: "Cancelled",
      cancelledBy: "OP001",
      cancelReason: "Người dùng hủy bản nháp",
    });
  });
});
