import type {
  AppConfig,
  ApprovalAssignmentAudit,
  AppNotification,
  ChecklistItem,
  ChecklistTemplate,
  EvidenceType,
  Inspection,
  NgCase,
  OrderWorkSession,
  ProductionLine,
  User,
  WorkShift,
} from "./types";
import {
  compareInspections,
  latestConfirmedProductQualityUnits,
  latestRoundInspections,
} from "./domain";

export interface BvnInspectionRecord {
  bvn_inspectionid: string;
  bvn_inspectionno: string;
  bvn_inspectiontype: Inspection["kind"];
  bvn_unitserial: string;
  bvn_stage: Inspection["stage"];
  bvn_templateid: string;
  /** Lookup → bvn_orderworksession, trống với dữ liệu cũ hoặc vòng tái kiểm. */
  bvn_orderworksessionid?: string;
  bvn_partid: string;
  bvn_partsnapshot: string;
  bvn_ponumber: string;
  bvn_poquantity: number;
  bvn_producttype: Inspection["productType"];
  bvn_line: string;
  bvn_shift: string;
  bvn_inspectorid: string;
  bvn_operatorsignedat?: string;
  bvn_submittedat?: string;
  bvn_islocked: boolean;
  bvn_cancelledby?: string;
  bvn_cancelledat?: string;
  bvn_cancelreason?: string;
  bvn_voidedby?: string;
  bvn_voidedat?: string;
  bvn_voidreason?: string;
  /** Alternate key Dataverse: PO + Serial + Role + Round. */
  bvn_inspectionuniquekey: string;
  bvn_issampled: boolean;
  bvn_samplingseed?: string;
  bvn_linkedinspectionid?: string;
  bvn_crosscheckoutcome:
    | "Pending"
    | "Matched"
    | "MatchedFail"
    | "Mismatched";
  bvn_crosscheckat?: string;
  bvn_approverid?: string;
  bvn_supervisorsignedat?: string;
  bvn_mismatchpoints: string;
  bvn_ngstatus: "None" | "PendingSignatures" | "Open" | "Closed";
  bvn_ngnote: string;
  bvn_ngclosedat?: string;
  bvn_reinspectionof?: string;
  bvn_reinspectionround: number;
  bvn_islatestround: boolean;
  bvn_islatestoperationalround: boolean;
  bvn_islatestcompletedqualityround: boolean;
  statuscode: Inspection["status"];
  createdon: string;
  modifiedon: string;
}

export interface BvnInspectionResultRecord {
  bvn_inspectionresultid: string;
  bvn_inspectionid: string;
  bvn_pointno: number;
  bvn_pointcode?: string;
  bvn_result: "Pass" | "Fail" | null;
  bvn_note: string;
  bvn_checkedat?: string;
  bvn_photocount: number;
}

export interface LibEvidenceRecord {
  id: string;
  InspectionId?: string;
  InspectionNo: string;
  PointNo?: number;
  PointCode?: string;
  Round?: number;
  CapturedBy?: string;
  CapturedAt?: string;
  IsActive?: boolean;
  FileName: string;
  EvidenceType: EvidenceType;
}

/** Dataverse metadata row for a file stored in SharePoint lib_Evidence. */
export interface BvnEvidenceRecord {
  bvn_evidenceid: string;
  bvn_evidencecode: string;
  bvn_fileid: string;
  bvn_filepath: string;
  bvn_filename: string;
  bvn_contenthash?: string;
  bvn_evidencetype: EvidenceType;
  bvn_syncstatus: "Pending" | "Uploading" | "Synced" | "Error";
  bvn_isactive: boolean;
  bvn_uploadedat?: string;
  bvn_mimetype?: string;
  bvn_sizebytes?: number;
  bvn_evidencekey: string;
  bvn_inspectionid?: string;
  bvn_inspectionresultid?: string;
  bvn_pointcode?: string;
  bvn_inspectionno?: string;
  bvn_capturedby?: string;
}

export interface DataverseSnapshot {
  schemaVersion: 2;
  bvn_inspection: BvnInspectionRecord[];
  bvn_inspectionresult: BvnInspectionResultRecord[];
  bvn_checklistitem: ChecklistItem[];
  bvn_checklisttemplate?: ChecklistTemplate[];
  bvn_userprofile: User[];
  bvn_line?: ProductionLine[];
  bvn_shift?: WorkShift[];
  bvn_notification?: AppNotification[];
  bvn_ngcase?: NgCase[];
  bvn_orderworksession?: OrderWorkSession[];
  bvn_approvalassignmentaudit?: ApprovalAssignmentAudit[];
  bvn_appconfig: AppConfig;
  lib_Evidence: LibEvidenceRecord[];
  bvn_evidence?: BvnEvidenceRecord[];
}

export function toDataverseSnapshot(data: {
  inspections: Inspection[];
  ngCases: NgCase[];
  checklistItems: ChecklistItem[];
  checklistTemplates?: ChecklistTemplate[];
  users: User[];
  productionLines?: ProductionLine[];
  workShifts?: WorkShift[];
  notifications?: AppNotification[];
  orderSessions?: OrderWorkSession[];
  approvalAudits?: ApprovalAssignmentAudit[];
  config: AppConfig;
}): DataverseSnapshot {
  const latestOperationalIds = new Set(
    latestRoundInspections(data.inspections).map((inspection) => inspection.id),
  );
  const latestCompletedQualityIds = new Set(
    latestConfirmedProductQualityUnits(data.inspections).flatMap((unit) => [
      unit.operator.id,
      unit.qa.id,
    ]),
  );
  const ngByInspection = new Map<string, NgCase>();
  for (const ngCase of data.ngCases) {
    for (const inspectionId of [
      ngCase.inspectionId,
      ngCase.operatorInspectionId,
      ngCase.qaInspectionId,
      ngCase.resolutionOperatorInspectionId,
      ngCase.resolutionQaInspectionId,
    ]) {
      if (inspectionId) ngByInspection.set(inspectionId, ngCase);
    }
  }
  const results: BvnInspectionResultRecord[] = [];
  const evidence: LibEvidenceRecord[] = [];
  const inspections = data.inspections.map<BvnInspectionRecord>((item) => {
    const ng = ngByInspection.get(item.id);
    const counterpart = data.inspections.find(
      (candidate) =>
        candidate.id !== item.id &&
        candidate.status !== "Cancelled" &&
        candidate.status !== "Voided" &&
        candidate.kind !== item.kind &&
        candidate.round === item.round &&
        candidate.poNumber.trim().toUpperCase() ===
          item.poNumber.trim().toUpperCase() &&
        candidate.serial.trim().toUpperCase() === item.serial.trim().toUpperCase(),
    );
    const hasMismatch = Boolean(counterpart && compareInspections(item, counterpart).length);
    for (const result of item.results) {
      results.push({
        bvn_inspectionresultid: `${item.id}-${result.itemNo}`,
        bvn_inspectionid: item.id,
        bvn_pointno: result.itemNo,
        bvn_pointcode: result.itemCode,
        bvn_result: result.value,
        bvn_note: result.note,
        bvn_checkedat: result.checkedAt,
        bvn_photocount: result.photos.length,
      });
      result.photos.forEach((fileName, index) =>
        evidence.push({
          id: `${item.id}-${result.itemNo}-${index}`,
          InspectionId: item.id,
          InspectionNo: item.code,
          PointNo: result.itemNo,
          PointCode: result.itemCode,
          Round: item.round,
          CapturedBy: item.signedBy,
          CapturedAt: result.checkedAt ?? item.updatedAt,
          IsActive: true,
          FileName: fileName,
          EvidenceType: result.value === "Fail" ? "FailPhoto" : "ChecklistPhoto",
        }),
      );
    }
    (item.overallPhotos ?? []).forEach((fileName, index) =>
      evidence.push({
        id: `${item.id}-overview-${index}`,
        InspectionId: item.id,
        InspectionNo: item.code,
        Round: item.round,
        CapturedBy: item.signedBy,
        CapturedAt: item.updatedAt,
        IsActive: true,
        FileName: fileName,
        EvidenceType: "ProductOverview",
      }),
    );
    if (item.operatorSignatureData)
      evidence.push({
        id: `${item.id}-signature-operator`,
        InspectionId: item.id,
        InspectionNo: item.code,
        Round: item.round,
        CapturedBy: item.signedBy,
        CapturedAt: item.signedAt,
        IsActive: true,
        FileName: item.operatorSignatureData,
        EvidenceType: "SignatureOperator",
      });
    if (item.qaSignatureData)
      evidence.push({
        id: `${item.id}-signature-qa`,
        InspectionId: item.id,
        InspectionNo: item.code,
        Round: item.round,
        CapturedBy: item.signedBy,
        CapturedAt: item.signedAt,
        IsActive: true,
        FileName: item.qaSignatureData,
        EvidenceType: "SignatureQA",
      });
    if (item.supervisorSignatureData)
      evidence.push({
        id: `${item.id}-signature-supervisor`,
        InspectionId: item.id,
        InspectionNo: item.code,
        Round: item.round,
        CapturedBy: item.approverId,
        CapturedAt: item.supervisorSignedAt,
        IsActive: true,
        FileName: item.supervisorSignatureData,
        EvidenceType: "SignatureSupervisor",
      });
    for (const archived of item.inactiveEvidence ?? []) {
      evidence.push({
        id: archived.id,
        InspectionId: item.id,
        InspectionNo: item.code,
        PointNo: archived.pointNo,
        PointCode: archived.pointCode,
        Round: archived.round,
        CapturedBy: archived.capturedBy,
        CapturedAt: archived.capturedAt,
        IsActive: false,
        FileName: archived.fileName,
        EvidenceType: archived.evidenceType,
      });
    }
    return {
      bvn_inspectionid: item.id,
      bvn_inspectionno: item.code,
      bvn_inspectiontype: item.kind,
      bvn_unitserial: item.serial,
      bvn_stage: item.stage,
      bvn_templateid: item.templateId,
      bvn_orderworksessionid: item.orderSessionId,
      bvn_partid: item.partId,
      bvn_partsnapshot: `${item.partId} | ${item.partDescription} | ${item.customer}`,
      bvn_ponumber: item.poNumber,
      bvn_poquantity: item.poQuantity,
      bvn_producttype: item.productType,
      bvn_line: item.line,
      bvn_shift: item.shift,
      bvn_inspectorid: item.kind === "QA" ? (item.qaId ?? "") : item.operatorId,
      bvn_operatorsignedat: item.signedAt,
      bvn_submittedat: item.signedAt,
      bvn_islocked: item.status !== "Draft",
      bvn_cancelledby: item.cancelledBy,
      bvn_cancelledat: item.cancelledAt,
      bvn_cancelreason: item.cancelReason,
      bvn_voidedby: item.voidedBy,
      bvn_voidedat: item.voidedAt,
      bvn_voidreason: item.voidReason,
      bvn_inspectionuniquekey: [
        item.poNumber.trim().toUpperCase(),
        item.serial.trim().toUpperCase(),
        item.kind,
        `R${item.round}`,
      ].join("|"),
      bvn_issampled: item.isSampled,
      bvn_samplingseed: item.samplingSeed,
      bvn_linkedinspectionid: item.linkedId,
      bvn_crosscheckoutcome:
        ng?.comparisonOutcome === "Mismatch" ||
        ng?.comparisonOutcome === "MismatchAndFail"
          ? "Mismatched"
          : ng?.comparisonOutcome === "ProductFail"
            ? "MatchedFail"
            : item.status === "CrossCheckFailed"
              ? hasMismatch
                ? "Mismatched"
                : "MatchedFail"
          : ["PendingSupervisorConfirmation", "ShipmentOK"].includes(item.status)
            ? "Matched"
            : "Pending",
      // Đây là mốc khi hệ thống có đủ cặp để đối chiếu, không phụ thuộc bên
      // nào ký gửi sau và không bị thay bằng thời điểm Supervisor ký.
      bvn_crosscheckat: item.crossCheckedAt,
      bvn_approverid: item.approverId,
      bvn_supervisorsignedat: item.supervisorSignedAt,
      bvn_mismatchpoints: ng?.itemNos.join(", ") ?? "",
      bvn_ngstatus: ng
        ? ng.status === "PendingSignatures"
          ? "PendingSignatures"
          : ng.status === "Open"
            ? "Open"
            : "Closed"
        : "None",
      bvn_ngnote: ng?.description ?? "",
      bvn_ngclosedat: ng?.resolvedAt,
      bvn_reinspectionof:
        item.reinspectionOf ??
        (item.round > 1
          ? data.inspections.find(
              (old) =>
                old.poNumber.trim().toUpperCase() === item.poNumber.trim().toUpperCase() &&
                old.serial === item.serial &&
                old.kind === item.kind &&
                old.round === item.round - 1,
            )?.id
          : undefined),
      bvn_reinspectionround: item.round,
      // Giữ cột cũ làm alias trong giai đoạn chuyển đổi.
      bvn_islatestround: latestOperationalIds.has(item.id),
      bvn_islatestoperationalround: latestOperationalIds.has(item.id),
      bvn_islatestcompletedqualityround: latestCompletedQualityIds.has(item.id),
      statuscode: item.status,
      createdon: item.createdAt,
      modifiedon: item.updatedAt,
    };
  });
  const bvnEvidence: BvnEvidenceRecord[] = evidence.map((file) => ({
    bvn_evidenceid: file.id,
    bvn_evidencecode: `EVD-${file.id}`,
    bvn_fileid: file.id,
    bvn_filepath: `/Evidence/${file.FileName}`,
    bvn_filename: file.FileName,
    bvn_evidencetype: file.EvidenceType,
    bvn_syncstatus: "Synced",
    bvn_isactive: file.IsActive !== false,
    bvn_uploadedat: file.CapturedAt,
    bvn_evidencekey: [
      file.InspectionId ?? file.InspectionNo,
      file.EvidenceType,
      file.PointNo ?? "overview",
      file.id,
    ].join("|"),
    bvn_inspectionid: file.InspectionId,
    bvn_inspectionresultid:
      file.InspectionId && file.PointNo !== undefined
        ? `${file.InspectionId}-${file.PointNo}`
        : undefined,
    bvn_pointcode: file.PointCode,
    bvn_inspectionno: file.InspectionNo,
    bvn_capturedby: file.CapturedBy,
  }));
  return {
    schemaVersion: 2,
    bvn_inspection: inspections,
    bvn_inspectionresult: results,
    bvn_checklistitem: data.checklistItems,
    bvn_checklisttemplate: data.checklistTemplates ?? [],
    bvn_userprofile: data.users,
    bvn_line: data.productionLines ?? [],
    bvn_shift: data.workShifts ?? [],
    bvn_notification: data.notifications ?? [],
    bvn_ngcase: data.ngCases,
    bvn_orderworksession: data.orderSessions ?? [],
    bvn_approvalassignmentaudit: data.approvalAudits ?? [],
    bvn_appconfig: data.config,
    lib_Evidence: evidence,
    bvn_evidence: bvnEvidence,
  };
}

export function inspectionsFromDataverse(
  snapshot: DataverseSnapshot,
): Inspection[] {
  const libraryEvidence: LibEvidenceRecord[] = snapshot.bvn_evidence?.length
    ? snapshot.bvn_evidence.map((file) => ({
        id: file.bvn_fileid || file.bvn_evidenceid,
        InspectionId: file.bvn_inspectionid,
        InspectionNo: file.bvn_inspectionno ?? "",
        PointCode: file.bvn_pointcode,
        FileName: file.bvn_filename,
        EvidenceType: file.bvn_evidencetype,
        IsActive: file.bvn_isactive,
        CapturedBy: file.bvn_capturedby,
        CapturedAt: file.bvn_uploadedat,
      }))
    : snapshot.lib_Evidence;
  return snapshot.bvn_inspection.map((record) => {
    const [partId = "", partDescription = "", customer = ""] =
      record.bvn_partsnapshot.split(" | ");
    const resultRows = snapshot.bvn_inspectionresult.filter(
      (row) => row.bvn_inspectionid === record.bvn_inspectionid,
    );
    const inspectionEvidence = libraryEvidence.filter(
      (file) =>
        (file.InspectionId
          ? file.InspectionId === record.bvn_inspectionid
          : file.InspectionNo === record.bvn_inspectionno),
    );
    const activeEvidence = inspectionEvidence.filter(
      (file) => file.IsActive !== false,
    );
    return {
      id: record.bvn_inspectionid,
      code: record.bvn_inspectionno,
      kind: record.bvn_inspectiontype,
      serial: record.bvn_unitserial,
      stage: record.bvn_stage,
      templateId: record.bvn_templateid,
      orderSessionId: record.bvn_orderworksessionid,
      partId: record.bvn_partid || partId,
      partDescription,
      customer,
      poNumber: record.bvn_ponumber,
      poQuantity: record.bvn_poquantity,
      productType: record.bvn_producttype,
      line: record.bvn_line,
      shift: record.bvn_shift,
      round: record.bvn_reinspectionround,
      operatorId:
        record.bvn_inspectiontype === "Operator" ? record.bvn_inspectorid : "",
      qaId:
        record.bvn_inspectiontype === "QA" ? record.bvn_inspectorid : undefined,
      linkedId: record.bvn_linkedinspectionid,
      crossCheckedAt: record.bvn_crosscheckat,
      reinspectionOf: record.bvn_reinspectionof,
      isSampled: record.bvn_issampled,
      samplingSeed: record.bvn_samplingseed,
      status: record.statuscode,
      signedBy: record.bvn_submittedat ? record.bvn_inspectorid : undefined,
      signedAt: record.bvn_submittedat,
      cancelledBy: record.bvn_cancelledby,
      cancelledAt: record.bvn_cancelledat,
      cancelReason: record.bvn_cancelreason,
      voidedBy: record.bvn_voidedby,
      voidedAt: record.bvn_voidedat,
      voidReason: record.bvn_voidreason,
      operatorSignatureData: activeEvidence.find(
        (file) =>
          file.EvidenceType === "SignatureOperator",
      )?.FileName,
      qaSignatureData: activeEvidence.find(
        (file) =>
          file.EvidenceType === "SignatureQA",
      )?.FileName,
      approverId: record.bvn_approverid,
      supervisorSignedAt: record.bvn_supervisorsignedat,
      supervisorSignatureData: activeEvidence.find(
        (file) =>
          file.EvidenceType === "SignatureSupervisor",
      )?.FileName,
      createdAt: record.createdon,
      updatedAt: record.modifiedon,
      results: resultRows.map((row) => ({
        itemNo: row.bvn_pointno,
        itemCode:
          row.bvn_pointcode ??
          snapshot.bvn_checklistitem.find(
            (item) =>
              item.templateId === record.bvn_templateid &&
              item.no === row.bvn_pointno,
          )?.code,
        value: String(row.bvn_result) === "NA" ? null : row.bvn_result,
        note: row.bvn_note,
        checkedAt: row.bvn_checkedat,
        photos: activeEvidence
          .filter(
            (file) =>
              (file.EvidenceType === "ChecklistPhoto" ||
                file.EvidenceType === "FailPhoto" ||
                (file.EvidenceType as string) === "Photo") &&
              file.PointNo === row.bvn_pointno,
          )
          .map((file) => file.FileName),
      })),
      overallPhotos: activeEvidence
        .filter(
          (file) =>
            file.EvidenceType === "ProductOverview",
        )
        .map((file) => file.FileName),
      inactiveEvidence: inspectionEvidence
        .filter((file) => file.IsActive === false)
        .map((file) => ({
          id: file.id,
          pointNo: file.PointNo,
          pointCode: file.PointCode,
          round: file.Round ?? record.bvn_reinspectionround,
          capturedBy: file.CapturedBy,
          capturedAt: file.CapturedAt,
          fileName: file.FileName,
          evidenceType: file.EvidenceType,
        })),
    };
  });
}

export function ngCasesFromDataverse(snapshot: DataverseSnapshot): NgCase[] {
  if (snapshot.bvn_ngcase?.length) return snapshot.bvn_ngcase;
  return snapshot.bvn_inspection
    .filter((record) => record.bvn_ngstatus !== "None")
    .map((record, index) => ({
      id: `NG-${String(index + 1).padStart(4, "0")}`,
      serial: record.bvn_unitserial,
      inspectionId: record.bvn_inspectionid,
      itemNos: record.bvn_mismatchpoints.split(",").map(Number).filter(Boolean),
      description: record.bvn_ngnote,
      status:
        record.bvn_ngstatus === "PendingSignatures"
          ? "PendingSignatures"
          : record.bvn_ngstatus === "Open"
            ? "Open"
            : "Resolved",
      ownerId: record.bvn_approverid ?? "SUP001",
      createdAt: record.bvn_crosscheckat ?? record.modifiedon,
      resolvedAt: record.bvn_ngclosedat,
    }));
}
