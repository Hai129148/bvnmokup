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
import {
  ACTIVE_STATUS_CHOICE,
  APP_CONFIG_SINGLETON_KEY,
  NG_STATUS_CHOICE,
  NOTIFICATION_STATUS_CHOICE,
  NOTIFICATION_TARGET_CHOICE,
  NOTIFICATION_TYPE_CHOICE,
  ORDER_SESSION_STATUS_CHOICE,
  PRODUCT_TYPE_CHOICE,
  ROLE_CHOICE,
  STATE_ACTIVE,
  STATE_INACTIVE,
  TEMPLATE_STATUS_CHOICE,
  appConfigFromDataverse,
  approvalAuditsFromDataverse,
  buildInspectionUniqueKey,
  checklistItemsFromDataverse,
  checklistTemplatesFromDataverse,
  inspectionsFromDataverse,
  isReleasedInspectionUniqueKey,
  ngCasesFromDataverse,
  notificationsFromDataverse,
  orderSessionsFromDataverse,
  productionLinesFromDataverse,
  samplingRulesFromDataverse,
  toDataverseSnapshot,
  usersFromDataverse,
  workShiftsFromDataverse,
} from "./dataverse";
import { hasActiveInspectionUniqueKey } from "./domain";
import type {
  AppNotification,
  ApprovalAssignmentAudit,
  NgCase,
  OrderWorkSession,
} from "./types";

const emptyInput = {
  inspections: [],
  ngCases: [],
  checklistItems,
  users,
  config,
};

describe("ánh xạ Dataverse", () => {
  it("tách một phiếu thành bvnv2_inspection và 16 dòng bvnv2_inspectionresult", () => {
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
    expect(snapshot.bvnv2_inspection).toHaveLength(1);
    expect(snapshot.bvnv2_inspectionresult).toHaveLength(16);
    expect(snapshot.bvnv2_inspection[0].bvnv2_ponumber).toBe("PO-MTR-001");
    expect(snapshot.bvnv2_inspection[0].bvnv2_poquantity).toBe(100);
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
      snapshot.bvnv2_inspection.map((inspection) => [
        inspection.bvnv2_inspectionid,
        inspection,
      ]),
    );
    expect(byId.get("FLAG-OP-R2")).toMatchObject({
      bvnv2_islatestoperationalround: true,
      bvnv2_islatestcompletedqualityround: false,
    });
    expect(byId.get("FLAG-OP-R1")?.bvnv2_islatestcompletedqualityround).toBe(true);
    expect(byId.get("FLAG-QA-R1")?.bvnv2_islatestcompletedqualityround).toBe(true);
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
    expect(snapshot.bvnv2_inspection[0]).toMatchObject({
      statuscode: "Voided", bvnv2_voidedby: "OP001", bvnv2_voidreason: "Nhập sai Serial",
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

    expect(snapshot.bvnv2_inspection[0].bvnv2_islocked).toBe(true);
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
      snapshot.bvnv2_inspection.find(
        (item) => item.bvnv2_inspectionid === qa.id,
      )?.bvnv2_crosscheckoutcome,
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
    expect(snapshot.bvnv2_inspection[0]).toMatchObject({
      bvnv2_reinspectionround: 2,
      bvnv2_reinspectionof: "QA-R1-001",
      bvnv2_linkedinspectionid: "OP-R2-001",
    });
    expect(inspectionsFromDataverse(snapshot)[0]).toMatchObject({
      round: 2,
      reinspectionOf: "QA-R1-001",
      linkedId: "OP-R2-001",
    });
  });

  it("lưu danh sách template theo từng loại sản phẩm", () => {
    const snapshot = toDataverseSnapshot({
      ...emptyInput,
      checklistTemplates,
    });
    expect(snapshot.bvnv2_checklisttemplate).toHaveLength(3);
    expect(
      snapshot.bvnv2_checklisttemplate?.map((item) => item.bvnv2_producttype),
    ).toEqual([
      PRODUCT_TYPE_CHOICE.GearBox,
      PRODUCT_TYPE_CHOICE.Motor,
      PRODUCT_TYPE_CHOICE.GearMotor,
    ]);
    expect(
      checklistTemplatesFromDataverse(snapshot).map((item) => item.productType),
    ).toEqual(["GearBox", "Motor", "GearMotor"]);
  });

  it("lưu Line và Shift thành hai bảng Dataverse riêng", () => {
    const snapshot = toDataverseSnapshot({
      ...emptyInput,
      productionLines,
      workShifts,
    });
    expect(productionLinesFromDataverse(snapshot)).toEqual(productionLines);
    expect(workShiftsFromDataverse(snapshot)).toEqual(workShifts);
    expect(usersFromDataverse(snapshot)[0]).toMatchObject({
      line: "L03",
      shift: "S1",
    });
  });

  it("lưu thông báo theo người nhận và trạng thái đã đọc", () => {
    const notification: AppNotification = {
      id: "NOTI-001",
      eventKey: "SupervisorConfirmationRequested:QA-001:SUP001:R1",
      recipientId: "SUP001",
      type: "SupervisorConfirmationRequested",
      severity: "warning",
      title: "Phiếu chờ Supervisor xác nhận",
      message: "GBX-001 · PO-001",
      target: "approval",
      recordId: "QA-001",
      sourceId: "QA-001",
      createdAt: "2026-08-24T09:00:00.000Z",
      readAt: "2026-08-24T09:05:00.000Z",
    };
    const snapshot = toDataverseSnapshot({
      ...emptyInput,
      notifications: [notification],
    });
    expect(snapshot.bvnv2_notification?.[0]).toMatchObject({
      bvnv2_recipientid: "SUP001",
      bvnv2_type: NOTIFICATION_TYPE_CHOICE.SupervisorConfirmationRequested,
      bvnv2_target: NOTIFICATION_TARGET_CHOICE.approval,
      statuscode: NOTIFICATION_STATUS_CHOICE.Read,
      statecode: STATE_ACTIVE,
    });
    expect(notificationsFromDataverse(snapshot)).toEqual([notification]);
  });

  it("lưu phiên đơn hàng để tiếp tục nhập Serial sau khi đăng nhập lại", () => {
    const orderSession: OrderWorkSession = {
      id: "OWS-001",
      userId: "OP001",
      role: "Operator",
      productType: "Motor",
      poNumber: "PO-MOTOR-001",
      poQuantity: 20,
      partId: "MTR-001",
      partDescription: "Motor type 1",
      customer: "BVN",
      templateId: "TPL-MOTOR-V12",
      status: "Active",
      createdAt: "2026-08-25T08:00:00.000Z",
      updatedAt: "2026-08-25T08:00:00.000Z",
    };
    const snapshot = toDataverseSnapshot({
      ...emptyInput,
      orderSessions: [orderSession],
    });
    expect(orderSessionsFromDataverse(snapshot)).toEqual([orderSession]);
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

    expect(snapshot.bvnv2_inspection[0].bvnv2_orderworksessionid).toBe(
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
    const ngCase: NgCase = {
      id: "NG-PENDING-SIGN",
      inspectionId: qa.id,
      operatorInspectionId: operator.id,
      qaInspectionId: qa.id,
      poNumber: qa.poNumber,
      serial: qa.serial,
      round: 1,
      reason: "Mismatch",
      comparisonOutcome: "Mismatch",
      itemNos: [1],
      description: "Kết quả khác nhau",
      status: "PendingSignatures",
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
      snapshot.bvnv2_inspection.find(
        (inspection) => inspection.bvnv2_inspectionid === qa.id,
      ),
    ).toMatchObject({
      bvnv2_crosscheckoutcome: "Mismatched",
      bvnv2_crosscheckat: "2026-08-25T08:03:00.000Z",
      bvnv2_ngstatus: "PendingSignatures",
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
    const ngCase: NgCase = {
      id: "NG-STABLE-001",
      inspectionId: "QA-STABLE-001",
      operatorInspectionId: "OP-STABLE-001",
      qaInspectionId: "QA-STABLE-001",
      poNumber: "PO-STABLE-001",
      serial: "SER-STABLE-001",
      round: 2,
      reason: "Both",
      itemNos: [5],
      description: "Sai khác và có Fail",
      status: "Open",
      ownerId: "SUP001",
      createdAt: "2026-08-25T08:00:00.000Z",
    };
    const snapshot = toDataverseSnapshot({ ...emptyInput, ngCases: [ngCase] });
    expect(snapshot.bvnv2_ngcase?.[0]).toMatchObject({
      bvnv2_ponumbernorm: "PO-STABLE-001",
      bvnv2_unitserialnorm: "SER-STABLE-001",
      statuscode: NG_STATUS_CHOICE.Open,
      statecode: STATE_ACTIVE,
    });
    expect(ngCasesFromDataverse(snapshot)).toEqual([ngCase]);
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
    const ngCase: NgCase = {
      id: "NG-CLOSED-001",
      inspectionId: "QA-NG-SOURCE-R1",
      operatorInspectionId: "OP-NG-SOURCE-R1",
      qaInspectionId: "QA-NG-SOURCE-R1",
      poNumber: operator.poNumber,
      serial: operator.serial,
      round: 1,
      reason: "Mismatch",
      itemNos: [5],
      description: "Sai khác tại vòng 1",
      status: "Resolved",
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

    expect(snapshot.bvnv2_ngcase?.[0].statecode).toBe(STATE_INACTIVE);
    expect(ngCasesFromDataverse(snapshot)).toEqual([ngCase]);
    expect(snapshot.bvnv2_inspection.every((item) => item.bvnv2_ngstatus === "Closed")).toBe(true);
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
    expect(snapshot.bvnv2_inspection[0]).toMatchObject({
      bvnv2_cancelledby: "OP001",
      bvnv2_cancelledat: "2026-08-25T12:05:00.000Z",
    });
    expect(inspectionsFromDataverse(snapshot)[0]).toMatchObject({
      status: "Cancelled",
      cancelledBy: "OP001",
      cancelReason: "Người dùng hủy bản nháp",
    });
  });
});

describe("cột chuẩn hóa phục vụ delegation", () => {
  it("ghi sẵn PO, Serial và Part No. đã chuẩn hóa trên bvnv2_inspection", () => {
    const inspection = makeInspection("  ser-norm-01  ", "Operator", {
      poNumber: " po-norm-01 ",
      partId: " gb-120-pl-std ",
    });
    const snapshot = toDataverseSnapshot({
      inspections: [inspection],
      ngCases: [],
      checklistItems,
      users,
      config,
    });
    expect(snapshot.bvnv2_inspection[0]).toMatchObject({
      bvnv2_ponumbernorm: "PO-NORM-01",
      bvnv2_unitserialnorm: "SER-NORM-01",
      bvnv2_partidnorm: "GB-120-PL-STD",
    });
    // Giá trị hiển thị vẫn giữ nguyên bản gốc người dùng nhập.
    expect(snapshot.bvnv2_inspection[0].bvnv2_ponumber).toBe(" po-norm-01 ");
  });

  it("ghi cột chuẩn hóa trên phiên đơn hàng, NG và thông báo", () => {
    const orderSession: OrderWorkSession = {
      id: "OWS-NORM",
      userId: "OP001",
      role: "Operator",
      productType: "Motor",
      poNumber: " po-norm-02 ",
      poQuantity: 5,
      partId: " mtr-002 ",
      partDescription: "Motor",
      customer: "BVN",
      templateId: "TPL-MOTOR-V12",
      status: "Active",
      createdAt: "2026-08-25T08:00:00.000Z",
      updatedAt: "2026-08-25T08:00:00.000Z",
    };
    const ngCase: NgCase = {
      id: "NG-NORM",
      inspectionId: "QA-NORM",
      poNumber: " po-norm-02 ",
      serial: " ser-norm-02 ",
      itemNos: [],
      description: "",
      status: "Open",
      ownerId: "SUP001",
      createdAt: "2026-08-25T08:00:00.000Z",
    };
    const notification: AppNotification = {
      id: "NOTI-NORM",
      eventKey: "NgOpened:NG-NORM:SUP001:R1",
      recipientId: "SUP001",
      type: "NgOpened",
      severity: "critical",
      title: "NG",
      message: "NG",
      target: "ng",
      recordId: "NG-NORM",
      sourceId: "NG-NORM",
      poNumber: " po-norm-02 ",
      serial: " ser-norm-02 ",
      round: 1,
      createdAt: "2026-08-25T08:00:00.000Z",
    };
    const snapshot = toDataverseSnapshot({
      ...emptyInput,
      orderSessions: [orderSession],
      ngCases: [ngCase],
      notifications: [notification],
    });
    expect(snapshot.bvnv2_orderworksession?.[0]).toMatchObject({
      bvnv2_ponumbernorm: "PO-NORM-02",
      bvnv2_partidnorm: "MTR-002",
    });
    expect(snapshot.bvnv2_ngcase?.[0]).toMatchObject({
      bvnv2_ponumbernorm: "PO-NORM-02",
      bvnv2_unitserialnorm: "SER-NORM-02",
    });
    expect(snapshot.bvnv2_notification?.[0]).toMatchObject({
      bvnv2_ponumbernorm: "PO-NORM-02",
      bvnv2_unitserialnorm: "SER-NORM-02",
    });
  });

  it("ghi mã nhân viên đã chuẩn hóa để đăng nhập lọc bằng '=' thuần", () => {
    const snapshot = toDataverseSnapshot(emptyInput);
    expect(snapshot.bvnv2_userprofile[0]).toMatchObject({
      bvnv2_employeecode: "OP001",
      bvnv2_employeecodenorm: "OP001",
    });
  });
});

describe("alternate key bvnv2_inspectionuniquekey", () => {
  it("dùng cùng khóa cho phiếu còn hiệu lực", () => {
    const inspection = makeInspection("SER-KEY-01", "Operator", {
      poNumber: "po-key-01",
      round: 1,
    });
    expect(buildInspectionUniqueKey(inspection)).toBe(
      "PO-KEY-01|SER-KEY-01|Operator|R1",
    );
    expect(isReleasedInspectionUniqueKey(buildInspectionUniqueKey(inspection))).toBe(
      false,
    );
  });

  it("nhả khóa khi phiếu bị hủy để lập lại được cùng PO+Serial+Role+Round", () => {
    const cancelled = makeInspection("SER-KEY-02", "Operator", {
      id: "OP-KEY-02-CANCELLED",
      poNumber: "PO-KEY-02",
      round: 1,
      status: "Cancelled",
    });
    const replacement = makeInspection("SER-KEY-02", "Operator", {
      id: "OP-KEY-02-NEW",
      poNumber: "PO-KEY-02",
      round: 1,
      status: "Draft",
    });
    const snapshot = toDataverseSnapshot({
      inspections: [cancelled, replacement],
      ngCases: [],
      checklistItems,
      users,
      config,
    });
    const keys = snapshot.bvnv2_inspection.map(
      (row) => row.bvnv2_inspectionuniquekey,
    );
    // Alternate key áp cho MỌI dòng: hai dòng phải có khóa khác nhau.
    expect(new Set(keys).size).toBe(2);
    expect(keys).toContain("PO-KEY-02|SER-KEY-02|Operator|R1");
    expect(
      keys.filter((key) => isReleasedInspectionUniqueKey(key)),
    ).toEqual(["PO-KEY-02|SER-KEY-02|Operator|R1|VOID:OP-KEY-02-CANCELLED"]);
    // Khớp đúng ngữ nghĩa của domain.hasActiveInspectionUniqueKey.
    expect(hasActiveInspectionUniqueKey([cancelled], replacement)).toBe(false);
  });

  it("nhả khóa cho cả phiếu Voided", () => {
    const voided = makeInspection("SER-KEY-03", "QA", {
      id: "QA-KEY-03",
      poNumber: "PO-KEY-03",
      status: "Voided",
    });
    expect(buildInspectionUniqueKey(voided)).toBe(
      "PO-KEY-03|SER-KEY-03|QA|R1|VOID:QA-KEY-03",
    );
  });
});

describe("bvnv2_notification tách lookup đa hình", () => {
  const baseNotification = {
    eventKey: "NgOpened:NG-POLY-001:SUP001:R1",
    recipientId: "SUP001",
    type: "NgOpened" as const,
    severity: "critical" as const,
    title: "NG",
    message: "NG",
    sourceId: "NG-POLY-001",
    createdAt: "2026-08-25T08:00:00.000Z",
  };

  it("đưa recordId trỏ tới NG vào bvnv2_ngcaseid, không vào bvnv2_inspectionid", () => {
    const ngCase: NgCase = {
      id: "NG-POLY-001",
      inspectionId: "QA-POLY-001",
      serial: "SER-POLY",
      itemNos: [3],
      description: "NG",
      status: "Open",
      ownerId: "SUP001",
      createdAt: "2026-08-25T08:00:00.000Z",
    };
    const notification: AppNotification = {
      ...baseNotification,
      id: "NOTI-POLY-NG",
      target: "ng",
      recordId: "NG-POLY-001",
    };
    const snapshot = toDataverseSnapshot({
      ...emptyInput,
      ngCases: [ngCase],
      notifications: [notification],
    });
    expect(snapshot.bvnv2_notification?.[0]).toMatchObject({
      bvnv2_ngcaseid: "NG-POLY-001",
      bvnv2_target: NOTIFICATION_TARGET_CHOICE.ng,
    });
    expect(snapshot.bvnv2_notification?.[0].bvnv2_inspectionid).toBeUndefined();
    expect(notificationsFromDataverse(snapshot)).toEqual([notification]);
  });

  it("đưa recordId trỏ tới phiếu vào bvnv2_inspectionid dù target là 'ng'", () => {
    const notification: AppNotification = {
      ...baseNotification,
      id: "NOTI-POLY-INSP",
      target: "ng",
      recordId: "QA-POLY-001",
    };
    const snapshot = toDataverseSnapshot({
      ...emptyInput,
      notifications: [notification],
    });
    expect(snapshot.bvnv2_notification?.[0]).toMatchObject({
      bvnv2_inspectionid: "QA-POLY-001",
      // bvnv2_target chỉ để điều hướng màn hình, không quyết định quan hệ.
      bvnv2_target: NOTIFICATION_TARGET_CHOICE.ng,
    });
    expect(snapshot.bvnv2_notification?.[0].bvnv2_ngcaseid).toBeUndefined();
    expect(notificationsFromDataverse(snapshot)).toEqual([notification]);
  });

  it("khai báo eventKey làm khóa chống trùng", () => {
    const notification: AppNotification = {
      ...baseNotification,
      id: "NOTI-POLY-KEY",
      target: "ng",
      recordId: "QA-POLY-001",
      resolvedAt: "2026-08-25T09:00:00.000Z",
      readAt: "2026-08-25T09:00:00.000Z",
    };
    const snapshot = toDataverseSnapshot({
      ...emptyInput,
      notifications: [notification],
    });
    expect(snapshot.bvnv2_notification?.[0]).toMatchObject({
      bvnv2_eventkey: "NgOpened:NG-POLY-001:SUP001:R1",
      statuscode: NOTIFICATION_STATUS_CHOICE.Resolved,
      statecode: STATE_INACTIVE,
    });
    expect(
      new Set(snapshot.bvnv2_notification?.map((row) => row.bvnv2_eventkey)).size,
    ).toBe(snapshot.bvnv2_notification?.length);
  });
});

describe("bvnv2_appconfig một dòng và bvnv2_samplingrule tách bảng", () => {
  it("tách qaSamplingRules thành một dòng cho mỗi loại sản phẩm", () => {
    const snapshot = toDataverseSnapshot(emptyInput);
    expect(snapshot.bvnv2_samplingrule).toHaveLength(3);
    expect(snapshot.bvnv2_samplingrule?.map((row) => row.bvnv2_producttype)).toEqual(
      [
        PRODUCT_TYPE_CHOICE.GearBox,
        PRODUCT_TYPE_CHOICE.Motor,
        PRODUCT_TYPE_CHOICE.GearMotor,
      ],
    );
    expect(
      snapshot.bvnv2_samplingrule?.find(
        (row) => row.bvnv2_producttype === PRODUCT_TYPE_CHOICE.Motor,
      ),
    ).toMatchObject({ bvnv2_isenabled: true, bvnv2_rate: 10 });
    expect(samplingRulesFromDataverse(snapshot)).toEqual(
      config.qaSamplingRules,
    );
  });

  it("giữ bvnv2_appconfig là bảng một dòng có alternate key cố định", () => {
    const snapshot = toDataverseSnapshot(emptyInput);
    expect(snapshot.bvnv2_appconfig).toMatchObject({
      bvnv2_configkey: APP_CONFIG_SINGLETON_KEY,
      bvnv2_maxphotos: config.maxPhotos,
      bvnv2_maxoverallphotos: config.maxOverallPhotos,
      bvnv2_templateversion: config.templateVersion,
      bvnv2_approvalescalationhours: config.approvalEscalationHours,
      statuscode: ACTIVE_STATUS_CHOICE.Active,
    });
    expect(appConfigFromDataverse(snapshot)).toEqual(config);
  });
});

describe("round-trip từng bảng đã chuẩn hóa", () => {
  const audits: ApprovalAssignmentAudit[] = [
    {
      id: "AAA-001",
      inspectionId: "QA-001",
      fromSupervisorId: "SUP001",
      toSupervisorId: "SUP002",
      transferredBy: "ADM001",
      reason: "Supervisor nghỉ phép",
      createdAt: "2026-08-25T08:00:00.000Z",
    },
  ];
  const orderSessions: OrderWorkSession[] = [
    {
      id: "OWS-RT-001",
      userId: "QA001",
      role: "QA",
      productType: "GearMotor",
      poNumber: "PO-RT-001",
      poQuantity: 40,
      partId: "GMT-001",
      partDescription: "Gear motor",
      customer: "ABB",
      templateId: "TPL-GEARMOTOR-V12",
      templateVersion: "v1.2",
      qaSamplingRate: 100,
      qaTarget: 40,
      status: "Paused",
      createdAt: "2026-08-25T08:00:00.000Z",
      updatedAt: "2026-08-25T09:00:00.000Z",
    },
  ];
  const ngCases: NgCase[] = [
    {
      id: "NG-RT-001",
      poNumber: "PO-RT-001",
      serial: "SER-RT-001",
      inspectionId: "QA-RT-001",
      operatorInspectionId: "OP-RT-001",
      qaInspectionId: "QA-RT-001",
      round: 1,
      reason: "Both",
      comparisonOutcome: "MismatchAndFail",
      itemNos: [1, 4, 16],
      description: "Sai khác và Fail",
      status: "PendingSignatures",
      ownerId: "SUPQA001",
      createdAt: "2026-08-25T08:00:00.000Z",
    },
  ];
  const notifications: AppNotification[] = [
    {
      id: "NOTI-RT-001",
      eventKey: "ReinspectionRequested:NG-RT-001:QA001:R1",
      recipientId: "QA001",
      type: "ReinspectionRequested",
      severity: "warning",
      title: "Kiểm tra lại",
      message: "PO-RT-001 · SER-RT-001",
      target: "qa-inspection",
      recordId: "NG-RT-001",
      sourceId: "NG-RT-001",
      poNumber: "PO-RT-001",
      serial: "SER-RT-001",
      inspectionCode: "QA-2026-0001",
      round: 1,
      createdAt: "2026-08-25T08:10:00.000Z",
    },
  ];
  const snapshot = toDataverseSnapshot({
    inspections: [],
    ngCases,
    checklistItems,
    checklistTemplates,
    users,
    productionLines,
    workShifts,
    notifications,
    orderSessions,
    approvalAudits: audits,
    config,
  });

  it("bvnv2_userprofile", () => {
    expect(usersFromDataverse(snapshot)).toEqual(users);
    expect(snapshot.bvnv2_userprofile[0]).toMatchObject({
      bvnv2_role: ROLE_CHOICE.Operator,
      bvnv2_lineid: "LINE-03",
      bvnv2_shiftid: "SHIFT-01",
      statecode: STATE_ACTIVE,
    });
  });

  it("bvnv2_line", () => {
    expect(productionLinesFromDataverse(snapshot)).toEqual(productionLines);
  });

  it("bvnv2_shift", () => {
    expect(workShiftsFromDataverse(snapshot)).toEqual(workShifts);
  });

  it("bvnv2_checklistitem", () => {
    expect(checklistItemsFromDataverse(snapshot)).toEqual(checklistItems);
    expect(snapshot.bvnv2_checklistitem[0].bvnv2_checklistitemkey).toBe(
      "TPL-GEARBOX-V12|1",
    );
  });

  it("bvnv2_checklisttemplate", () => {
    expect(checklistTemplatesFromDataverse(snapshot)).toEqual(
      checklistTemplates,
    );
    expect(snapshot.bvnv2_checklisttemplate?.[0]).toMatchObject({
      statuscode: TEMPLATE_STATUS_CHOICE.Active,
      statecode: STATE_ACTIVE,
    });
  });

  it("bvnv2_orderworksession", () => {
    expect(orderSessionsFromDataverse(snapshot)).toEqual(orderSessions);
    expect(snapshot.bvnv2_orderworksession?.[0]).toMatchObject({
      statuscode: ORDER_SESSION_STATUS_CHOICE.Paused,
      statecode: STATE_ACTIVE,
    });
  });

  it("bvnv2_approvalassignmentaudit", () => {
    expect(approvalAuditsFromDataverse(snapshot)).toEqual(audits);
  });

  it("bvnv2_ngcase", () => {
    expect(ngCasesFromDataverse(snapshot)).toEqual(ngCases);
    expect(snapshot.bvnv2_ngcase?.[0].bvnv2_mismatchpoints).toBe("1,4,16");
  });

  it("bvnv2_notification", () => {
    expect(notificationsFromDataverse(snapshot)).toEqual(notifications);
    expect(snapshot.bvnv2_notification?.[0].bvnv2_ngcaseid).toBe("NG-RT-001");
  });

  it("bvnv2_appconfig + bvnv2_samplingrule", () => {
    expect(appConfigFromDataverse(snapshot)).toEqual(config);
  });

  it("hydrate được dữ liệu localStorage đời cũ ở dạng camelCase", () => {
    const legacy = {
      ...snapshot,
      bvnv2_userprofile: users,
      bvnv2_line: productionLines,
      bvnv2_shift: workShifts,
      bvnv2_checklistitem: checklistItems,
      bvnv2_checklisttemplate: checklistTemplates,
      bvnv2_orderworksession: orderSessions,
      bvnv2_ngcase: ngCases,
      bvnv2_notification: notifications,
      bvnv2_approvalassignmentaudit: audits,
      bvnv2_appconfig: config,
    } as unknown as typeof snapshot;
    expect(usersFromDataverse(legacy)).toEqual(users);
    expect(productionLinesFromDataverse(legacy)).toEqual(productionLines);
    expect(workShiftsFromDataverse(legacy)).toEqual(workShifts);
    expect(checklistItemsFromDataverse(legacy)).toEqual(checklistItems);
    expect(checklistTemplatesFromDataverse(legacy)).toEqual(checklistTemplates);
    expect(orderSessionsFromDataverse(legacy)).toEqual(orderSessions);
    expect(ngCasesFromDataverse(legacy)).toEqual(ngCases);
    expect(notificationsFromDataverse(legacy)).toEqual(notifications);
    expect(approvalAuditsFromDataverse(legacy)).toEqual(audits);
    expect(appConfigFromDataverse(legacy)).toEqual(config);
  });
});
