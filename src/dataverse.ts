import type {
  AppConfig,
  ApprovalAssignmentAudit,
  AppNotification,
  ChecklistItem,
  ChecklistTemplate,
  EvidenceType,
  Inspection,
  NgCase,
  NotificationSeverity,
  NotificationType,
  OrderWorkSession,
  ProductType,
  ProductionLine,
  Role,
  User,
  WorkShift,
} from "./types";
import {
  compareInspections,
  latestConfirmedProductQualityUnits,
  latestRoundInspections,
  normalizeBusinessValue,
} from "./domain";

/* ------------------------------------------------------------------ *
 * Hạ tầng choice (optionset)
 *
 * Dataverse lưu choice bằng số nguyên. Mockup vẫn dùng string union của
 * `types.ts` ở tầng app, nên mọi bảng chuẩn hóa đều đi qua bảng tra cứu
 * dưới đây. Giá trị số là hợp đồng với Dataverse — KHÔNG đổi số sau khi
 * đã tạo bảng thật, chỉ được thêm giá trị mới.
 * ------------------------------------------------------------------ */

function choiceLabel<T extends string>(
  map: Record<T, number>,
  value: number | undefined,
  fallback: T,
): T {
  if (value === undefined) return fallback;
  const found = (Object.keys(map) as T[]).find((key) => map[key] === value);
  return found ?? fallback;
}

/** Cột trạng thái hệ thống của Dataverse: 0 = Active, 1 = Inactive. */
export const STATE_ACTIVE = 0;
export const STATE_INACTIVE = 1;

export const ROLE_CHOICE: Record<Role, number> = {
  Operator: 1,
  QA: 2,
  SupervisorOperator: 3,
  SupervisorQA: 4,
  QualityManager: 5,
  Admin: 6,
};

export const PRODUCT_TYPE_CHOICE: Record<ProductType, number> = {
  GearBox: 1,
  Motor: 2,
  GearMotor: 3,
};

export const PRODUCT_TYPES: ProductType[] = ["GearBox", "Motor", "GearMotor"];

export const TEMPLATE_STATUS_CHOICE: Record<
  ChecklistTemplate["status"],
  number
> = {
  Draft: 1,
  Active: 2,
  Archived: 3,
  Retired: 4,
};

export const ORDER_SESSION_ROLE_CHOICE: Record<
  OrderWorkSession["role"],
  number
> = {
  Operator: 1,
  QA: 2,
};

/** Xem ghi chú ở NG_STATUS_CHOICE: value 2 bị Dataverse khóa vào state Inactive. */
export const ORDER_SESSION_STATUS_CHOICE: Record<
  OrderWorkSession["status"],
  number
> = {
  Active: 1,
  Cancelled: 2,
  Paused: 3,
  Completed: 4,
};

/**
 * ⚠️ Thứ tự số KHÔNG theo vòng đời nghiệp vụ, và đó là ràng buộc của Dataverse
 * chứ không phải lựa chọn. Bảng mới luôn sinh sẵn statuscode 1 = Active (state 0)
 * và 2 = Inactive (state 1), trong đó value 2 là "Default Status" của state 1 nên
 * KHÔNG xóa và KHÔNG chuyển sang state 0 được. Vì vậy trạng thái đóng (Resolved)
 * buộc phải mang value 2, còn Open nhận value 3.
 */
export const NG_STATUS_CHOICE: Record<NgCase["status"], number> = {
  PendingSignatures: 1,
  Resolved: 2,
  Open: 3,
};

export const NG_REASON_CHOICE: Record<NonNullable<NgCase["reason"]>, number> = {
  Mismatch: 1,
  Fail: 2,
  Both: 3,
};

export const NG_COMPARISON_OUTCOME_CHOICE: Record<
  NonNullable<NgCase["comparisonOutcome"]>,
  number
> = {
  Mismatch: 1,
  ProductFail: 2,
  MismatchAndFail: 3,
};

export const NOTIFICATION_TYPE_CHOICE: Record<NotificationType, number> = {
  SupervisorConfirmationRequested: 1,
  SupervisorConfirmationOverdue: 2,
  NgOpened: 3,
  ReinspectionRequested: 4,
  ShipmentOK: 5,
};

export const NOTIFICATION_SEVERITY_CHOICE: Record<
  NotificationSeverity,
  number
> = {
  info: 1,
  warning: 2,
  critical: 3,
  success: 4,
};

/**
 * `bvnv2_target` CHỈ dùng để điều hướng màn hình trong Canvas App. Nó không
 * thay thế lookup: bản ghi đích luôn nằm ở `bvnv2_inspectionid` hoặc
 * `bvnv2_ngcaseid`. Xem `notificationsFromDataverse`.
 */
export const NOTIFICATION_TARGET_CHOICE: Record<
  AppNotification["target"],
  number
> = {
  approval: 1,
  ng: 2,
  inspection: 3,
  "qa-inspection": 4,
  history: 5,
};

/** Vòng đời thông báo, suy ra từ `bvnv2_readat` / `bvnv2_resolvedat`. */
export const NOTIFICATION_STATUS_CHOICE = {
  Unread: 1,
  Resolved: 2,
  Read: 3,
} as const;

/** Trạng thái chung cho bảng danh mục bật/tắt (Line, Shift, User, Item…). */
export const ACTIVE_STATUS_CHOICE = {
  Active: 1,
  Inactive: 2,
} as const;

/* ------------------------------------------------------------------ *
 * Tiện ích ánh xạ
 * ------------------------------------------------------------------ */

const text = (value: string | undefined | null): string => value ?? "";
const optionalText = (value: string | undefined | null): string | undefined =>
  value ? value : undefined;
const norm = (value: string | undefined | null): string =>
  normalizeBusinessValue(text(value));

function numberListToText(values: number[] | undefined): string {
  return (values ?? []).join(",");
}

function textToNumberList(value: string | undefined): number[] {
  return text(value)
    .split(",")
    .map((part) => Number(part.trim()))
    .filter((item) => Number.isFinite(item) && item !== 0);
}

/**
 * Dữ liệu mockup đã lưu trong localStorage từ bản trước còn giữ hình dạng
 * camelCase của app. Các reverse mapper nhận diện bằng một cột mốc để hydrate
 * được cả hai đời dữ liệu mà không phải bump `schemaVersion`.
 */
function isDataverseShape(row: unknown, markerColumn: string): boolean {
  return Boolean(
    row && typeof row === "object" && markerColumn in (row as object),
  );
}

/* ------------------------------------------------------------------ *
 * bvnv2_inspection
 * ------------------------------------------------------------------ */

export interface BvnInspectionRecord {
  bvnv2_inspectionid: string;
  bvnv2_inspectionno: string;
  bvnv2_inspectiontype: Inspection["kind"];
  bvnv2_unitserial: string;
  /** Cột chuẩn hóa cho delegation: `=` thuần thay cho `Upper(Trim(...))`. */
  bvnv2_unitserialnorm: string;
  bvnv2_stage: Inspection["stage"];
  bvnv2_templateid: string;
  /** Lookup → bvnv2_orderworksession, trống với dữ liệu cũ hoặc vòng tái kiểm. */
  bvnv2_orderworksessionid?: string;
  bvnv2_partid: string;
  /** Cột chuẩn hóa cho delegation. */
  bvnv2_partidnorm: string;
  /**
   * Mô tả sản phẩm tách thành cột riêng, KHÔNG chỉ nằm trong bvnv2_partsnapshot.
   * Màn hình Báo cáo và Dashboard QM cho tìm theo mô tả; `StartsWith` trên
   * chuỗi ghép của snapshot không bao giờ khớp phần nằm giữa, nên nếu thiếu
   * cột này thì ô tìm kiếm sẽ im lặng không trả kết quả nào theo mô tả.
   */
  bvnv2_partdescription: string;
  /** Cột chuẩn hóa cho delegation. */
  bvnv2_partdescriptionnorm: string;
  /** Ảnh chụp nguyên trạng đầu phiếu, chỉ phục vụ audit — không dùng để lọc. */
  bvnv2_partsnapshot: string;
  bvnv2_ponumber: string;
  /** Cột chuẩn hóa cho delegation. */
  bvnv2_ponumbernorm: string;
  bvnv2_poquantity: number;
  bvnv2_producttype: Inspection["productType"];
  bvnv2_line: string;
  bvnv2_shift: string;
  bvnv2_inspectorid: string;
  bvnv2_operatorsignedat?: string;
  bvnv2_submittedat?: string;
  bvnv2_islocked: boolean;
  bvnv2_cancelledby?: string;
  bvnv2_cancelledat?: string;
  bvnv2_cancelreason?: string;
  bvnv2_voidedby?: string;
  bvnv2_voidedat?: string;
  bvnv2_voidreason?: string;
  /**
   * Alternate key Dataverse: PO + Serial + Role + Round.
   * Phiếu Cancelled/Voided được nối thêm `|VOID:<id>` để NHẢ khóa, khớp đúng
   * ngữ nghĩa của `hasActiveInspectionUniqueKey` trong domain.ts.
   */
  bvnv2_inspectionuniquekey: string;
  bvnv2_issampled: boolean;
  bvnv2_samplingseed?: string;
  bvnv2_linkedinspectionid?: string;
  bvnv2_crosscheckoutcome: "Pending" | "Matched" | "MatchedFail" | "Mismatched";
  bvnv2_crosscheckat?: string;
  bvnv2_approverid?: string;
  bvnv2_supervisorsignedat?: string;
  bvnv2_mismatchpoints: string;
  bvnv2_ngstatus: "None" | "PendingSignatures" | "Open" | "Closed";
  bvnv2_ngnote: string;
  bvnv2_ngclosedat?: string;
  bvnv2_reinspectionof?: string;
  bvnv2_reinspectionround: number;
  bvnv2_islatestround: boolean;
  bvnv2_islatestoperationalround: boolean;
  bvnv2_islatestcompletedqualityround: boolean;
  statuscode: Inspection["status"];
  createdon: string;
  modifiedon: string;
}

export interface BvnInspectionResultRecord {
  bvnv2_inspectionresultid: string;
  bvnv2_inspectionid: string;
  bvnv2_pointno: number;
  bvnv2_pointcode?: string;
  bvnv2_result: "Pass" | "Fail" | null;
  bvnv2_note: string;
  bvnv2_checkedat?: string;
  bvnv2_photocount: number;
}

/**
 * Alternate key `bvnv2_inspectionuniquekey` áp cho MỌI dòng, kể cả dòng đã hủy.
 * `hasActiveInspectionUniqueKey` (domain.ts) lại cố tình bỏ qua
 * Cancelled/Voided, nên nếu ghi khóa gốc cho dòng đã hủy thì người dùng sẽ
 * không bao giờ lập lại được phiếu cùng PO+Serial+Role+Round sau khi hủy nháp.
 * Giải pháp ở tầng map: gắn hậu tố `|VOID:<recordid>` để dòng audit vẫn còn
 * mà khóa nghiệp vụ được nhả ra.
 */
export function buildInspectionUniqueKey(
  inspection: Pick<
    Inspection,
    "id" | "poNumber" | "serial" | "kind" | "round" | "status"
  >,
): string {
  const activeKey = [
    norm(inspection.poNumber),
    norm(inspection.serial),
    inspection.kind,
    `R${inspection.round}`,
  ].join("|");
  return inspection.status === "Cancelled" || inspection.status === "Voided"
    ? `${activeKey}|VOID:${inspection.id}`
    : activeKey;
}

/** Khóa còn giữ chỗ hay đã nhả? Dùng cho kiểm thử và tài liệu. */
export function isReleasedInspectionUniqueKey(key: string): boolean {
  return key.includes("|VOID:");
}

/* ------------------------------------------------------------------ *
 * lib_Evidence (SharePoint) + bvnv2_evidence (metadata Dataverse)
 * ------------------------------------------------------------------ */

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
  bvnv2_evidenceid: string;
  bvnv2_evidencecode: string;
  bvnv2_fileid: string;
  bvnv2_filepath: string;
  bvnv2_filename: string;
  bvnv2_contenthash?: string;
  bvnv2_evidencetype: EvidenceType;
  bvnv2_syncstatus: "Pending" | "Uploading" | "Synced" | "Error";
  bvnv2_isactive: boolean;
  bvnv2_uploadedat?: string;
  bvnv2_mimetype?: string;
  bvnv2_sizebytes?: number;
  bvnv2_evidencekey: string;
  bvnv2_inspectionid?: string;
  bvnv2_inspectionresultid?: string;
  bvnv2_pointcode?: string;
  bvnv2_inspectionno?: string;
  bvnv2_capturedby?: string;
}

/* ------------------------------------------------------------------ *
 * bvnv2_userprofile
 * ------------------------------------------------------------------ */

export interface BvnUserProfileRecord {
  bvnv2_userprofileid: string;
  /** Primary name + alternate key: mã nhân viên (OP001…). */
  bvnv2_employeecode: string;
  /** Cột chuẩn hóa cho delegation khi đăng nhập (`authenticateInternalUser`). */
  bvnv2_employeecodenorm: string;
  bvnv2_fullname: string;
  bvnv2_email: string;
  /** Plaintext theo quyết định của khách hàng. */
  bvnv2_password: string;
  bvnv2_avatar?: string;
  bvnv2_role: number;
  /** Lookup → bvnv2_userprofile. */
  bvnv2_supervisorid?: string;
  /** Mã Line dùng nghiệp vụ (L03); lookup đi kèm ở `bvnv2_lineid`. */
  bvnv2_linecode: string;
  /** Lookup → bvnv2_line. */
  bvnv2_lineid?: string;
  bvnv2_shiftcode: string;
  /** Lookup → bvnv2_shift. */
  bvnv2_shiftid?: string;
  statecode: number;
  statuscode: number;
  createdon?: string;
  modifiedon?: string;
}

function toUserProfileRecord(
  user: User,
  lines: ProductionLine[],
  shifts: WorkShift[],
): BvnUserProfileRecord {
  return {
    bvnv2_userprofileid: user.id,
    bvnv2_employeecode: user.id,
    bvnv2_employeecodenorm: norm(user.id),
    bvnv2_fullname: user.name,
    bvnv2_email: user.email,
    bvnv2_password: user.password,
    bvnv2_avatar: user.avatar,
    bvnv2_role: ROLE_CHOICE[user.role],
    bvnv2_supervisorid: user.supervisorId,
    bvnv2_linecode: user.line,
    bvnv2_lineid: lines.find((line) => line.code === user.line)?.id,
    bvnv2_shiftcode: user.shift,
    bvnv2_shiftid: shifts.find((shift) => shift.code === user.shift)?.id,
    statecode: user.active ? STATE_ACTIVE : STATE_INACTIVE,
    statuscode: user.active
      ? ACTIVE_STATUS_CHOICE.Active
      : ACTIVE_STATUS_CHOICE.Inactive,
  };
}

export function usersFromDataverse(snapshot: DataverseSnapshot): User[] {
  const rows = snapshot.bvnv2_userprofile ?? [];
  if (rows.length && !isDataverseShape(rows[0], "bvnv2_employeecode"))
    return rows as unknown as User[];
  return rows.map((row) => ({
    id: row.bvnv2_employeecode || row.bvnv2_userprofileid,
    name: row.bvnv2_fullname,
    email: row.bvnv2_email,
    password: row.bvnv2_password,
    avatar: optionalText(row.bvnv2_avatar),
    role: choiceLabel(ROLE_CHOICE, row.bvnv2_role, "Operator"),
    supervisorId: optionalText(row.bvnv2_supervisorid),
    line: row.bvnv2_linecode,
    shift: row.bvnv2_shiftcode,
    active: row.statecode === STATE_ACTIVE,
  }));
}

/* ------------------------------------------------------------------ *
 * bvnv2_line / bvnv2_shift
 * ------------------------------------------------------------------ */

export interface BvnLineRecord {
  bvnv2_lineid: string;
  /** Primary name + alternate key. */
  bvnv2_linecode: string;
  bvnv2_name: string;
  bvnv2_description: string;
  statecode: number;
  statuscode: number;
  createdon?: string;
  modifiedon?: string;
}

export interface BvnShiftRecord {
  bvnv2_shiftid: string;
  /** Primary name + alternate key. */
  bvnv2_shiftcode: string;
  bvnv2_name: string;
  /** Dataverse không có kiểu time-only: Text(5) dạng HH:mm. */
  bvnv2_starttime: string;
  bvnv2_endtime: string;
  statecode: number;
  statuscode: number;
  createdon?: string;
  modifiedon?: string;
}

function toLineRecord(line: ProductionLine): BvnLineRecord {
  return {
    bvnv2_lineid: line.id,
    bvnv2_linecode: line.code,
    bvnv2_name: line.name,
    bvnv2_description: text(line.description),
    statecode: line.active ? STATE_ACTIVE : STATE_INACTIVE,
    statuscode: line.active
      ? ACTIVE_STATUS_CHOICE.Active
      : ACTIVE_STATUS_CHOICE.Inactive,
  };
}

export function productionLinesFromDataverse(
  snapshot: DataverseSnapshot,
): ProductionLine[] {
  const rows = snapshot.bvnv2_line ?? [];
  if (rows.length && !isDataverseShape(rows[0], "bvnv2_linecode"))
    return rows as unknown as ProductionLine[];
  return rows.map((row) => ({
    id: row.bvnv2_lineid,
    code: row.bvnv2_linecode,
    name: row.bvnv2_name,
    description: text(row.bvnv2_description),
    active: row.statecode === STATE_ACTIVE,
  }));
}

function toShiftRecord(shift: WorkShift): BvnShiftRecord {
  return {
    bvnv2_shiftid: shift.id,
    bvnv2_shiftcode: shift.code,
    bvnv2_name: shift.name,
    bvnv2_starttime: shift.startTime,
    bvnv2_endtime: shift.endTime,
    statecode: shift.active ? STATE_ACTIVE : STATE_INACTIVE,
    statuscode: shift.active
      ? ACTIVE_STATUS_CHOICE.Active
      : ACTIVE_STATUS_CHOICE.Inactive,
  };
}

export function workShiftsFromDataverse(
  snapshot: DataverseSnapshot,
): WorkShift[] {
  const rows = snapshot.bvnv2_shift ?? [];
  if (rows.length && !isDataverseShape(rows[0], "bvnv2_shiftcode"))
    return rows as unknown as WorkShift[];
  return rows.map((row) => ({
    id: row.bvnv2_shiftid,
    code: row.bvnv2_shiftcode,
    name: row.bvnv2_name,
    startTime: row.bvnv2_starttime,
    endTime: row.bvnv2_endtime,
    active: row.statecode === STATE_ACTIVE,
  }));
}

/* ------------------------------------------------------------------ *
 * bvnv2_checklisttemplate / bvnv2_checklistitem
 * ------------------------------------------------------------------ */

export interface BvnChecklistTemplateRecord {
  bvnv2_checklisttemplateid: string;
  /** Primary name + alternate key: TPL-GEARBOX-V12. */
  bvnv2_templatecode: string;
  bvnv2_name: string;
  bvnv2_producttype: number;
  bvnv2_version: string;
  /** Lookup → bvnv2_checklisttemplate. */
  bvnv2_basedontemplateid?: string;
  bvnv2_changenote: string;
  /** Lookup → bvnv2_userprofile. */
  bvnv2_createdbyuserid?: string;
  bvnv2_publishedat?: string;
  /** Lookup → bvnv2_userprofile. */
  bvnv2_publishedbyuserid?: string;
  statecode: number;
  statuscode: number;
  createdon?: string;
  modifiedon?: string;
}

const TEMPLATE_ACTIVE_STATUSES: ChecklistTemplate["status"][] = [
  "Draft",
  "Active",
];

function toChecklistTemplateRecord(
  template: ChecklistTemplate,
): BvnChecklistTemplateRecord {
  return {
    bvnv2_checklisttemplateid: template.id,
    bvnv2_templatecode: template.id,
    bvnv2_name: template.name,
    bvnv2_producttype: PRODUCT_TYPE_CHOICE[template.productType],
    bvnv2_version: template.version,
    bvnv2_basedontemplateid: template.basedOnTemplateId,
    bvnv2_changenote: text(template.changeNote),
    bvnv2_createdbyuserid: template.createdBy,
    bvnv2_publishedat: template.publishedAt,
    bvnv2_publishedbyuserid: template.publishedBy,
    statecode: TEMPLATE_ACTIVE_STATUSES.includes(template.status)
      ? STATE_ACTIVE
      : STATE_INACTIVE,
    statuscode: TEMPLATE_STATUS_CHOICE[template.status],
    createdon: template.createdAt,
  };
}

export function checklistTemplatesFromDataverse(
  snapshot: DataverseSnapshot,
): ChecklistTemplate[] {
  const rows = snapshot.bvnv2_checklisttemplate ?? [];
  if (rows.length && !isDataverseShape(rows[0], "bvnv2_templatecode"))
    return rows as unknown as ChecklistTemplate[];
  return rows.map((row) => ({
    id: row.bvnv2_checklisttemplateid,
    name: row.bvnv2_name,
    productType: choiceLabel(
      PRODUCT_TYPE_CHOICE,
      row.bvnv2_producttype,
      "GearBox",
    ),
    version: row.bvnv2_version,
    status: choiceLabel(TEMPLATE_STATUS_CHOICE, row.statuscode, "Draft"),
    basedOnTemplateId: optionalText(row.bvnv2_basedontemplateid),
    changeNote: optionalText(row.bvnv2_changenote),
    createdAt: optionalText(row.createdon),
    createdBy: optionalText(row.bvnv2_createdbyuserid),
    publishedAt: optionalText(row.bvnv2_publishedat),
    publishedBy: optionalText(row.bvnv2_publishedbyuserid),
  }));
}

export interface BvnChecklistItemRecord {
  bvnv2_checklistitemid: string;
  /** Primary name: mã điểm kiểm (GB-01). */
  bvnv2_pointcode: string;
  /** Lookup → bvnv2_checklisttemplate. */
  bvnv2_checklisttemplateid: string;
  bvnv2_pointno: number;
  bvnv2_namevi: string;
  bvnv2_nameen: string;
  bvnv2_photorequired: boolean;
  bvnv2_isrequired: boolean;
  bvnv2_description: string;
  /** Tên file trong SharePoint lib_Evidence (EvidenceType TemplateIllustration). */
  bvnv2_illustrationimage: string;
  /** Alternate key: `<templateid>|<pointno>`. */
  bvnv2_checklistitemkey: string;
  statecode: number;
  statuscode: number;
  createdon?: string;
  modifiedon?: string;
}

function toChecklistItemRecord(item: ChecklistItem): BvnChecklistItemRecord {
  const active = item.active !== false;
  return {
    bvnv2_checklistitemid: item.id,
    bvnv2_pointcode: item.code,
    bvnv2_checklisttemplateid: item.templateId,
    bvnv2_pointno: item.no,
    bvnv2_namevi: item.nameVi,
    bvnv2_nameen: item.nameEn,
    bvnv2_photorequired: item.photoRequired,
    bvnv2_isrequired: item.required !== false,
    bvnv2_description: text(item.description),
    bvnv2_illustrationimage: text(item.illustrationImage),
    bvnv2_checklistitemkey: `${item.templateId}|${item.no}`,
    statecode: active ? STATE_ACTIVE : STATE_INACTIVE,
    statuscode: active
      ? ACTIVE_STATUS_CHOICE.Active
      : ACTIVE_STATUS_CHOICE.Inactive,
  };
}

export function checklistItemsFromDataverse(
  snapshot: DataverseSnapshot,
): ChecklistItem[] {
  const rows = snapshot.bvnv2_checklistitem ?? [];
  if (rows.length && !isDataverseShape(rows[0], "bvnv2_pointcode"))
    return rows as unknown as ChecklistItem[];
  return rows.map((row) => ({
    id: row.bvnv2_checklistitemid,
    templateId: row.bvnv2_checklisttemplateid,
    no: row.bvnv2_pointno,
    code: row.bvnv2_pointcode,
    nameVi: row.bvnv2_namevi,
    nameEn: row.bvnv2_nameen,
    photoRequired: row.bvnv2_photorequired,
    required: row.bvnv2_isrequired,
    active: row.statecode === STATE_ACTIVE,
    description: optionalText(row.bvnv2_description),
    illustrationImage: optionalText(row.bvnv2_illustrationimage),
  }));
}

/* ------------------------------------------------------------------ *
 * bvnv2_orderworksession
 * ------------------------------------------------------------------ */

export interface BvnOrderWorkSessionRecord {
  bvnv2_orderworksessionid: string;
  /** Primary name. */
  bvnv2_sessioncode: string;
  /** Lookup → bvnv2_userprofile. */
  bvnv2_userprofileid: string;
  bvnv2_role: number;
  bvnv2_producttype: number;
  bvnv2_ponumber: string;
  /** Cột chuẩn hóa cho delegation (`validateResumedOrderSession`). */
  bvnv2_ponumbernorm: string;
  bvnv2_poquantity: number;
  bvnv2_partid: string;
  /** Cột chuẩn hóa cho delegation (`attachLegacyOrderSessionLinks`). */
  bvnv2_partidnorm: string;
  bvnv2_partdescription: string;
  bvnv2_customer: string;
  /** Lookup → bvnv2_checklisttemplate. */
  bvnv2_checklisttemplateid: string;
  /** Snapshot version lúc mở phiên, không đổi theo cấu hình về sau. */
  bvnv2_templateversion?: string;
  bvnv2_qasamplingrate?: number;
  bvnv2_qatarget?: number;
  statecode: number;
  statuscode: number;
  createdon: string;
  modifiedon: string;
}

const ORDER_SESSION_OPEN_STATUSES: OrderWorkSession["status"][] = [
  "Active",
  "Paused",
];

function toOrderWorkSessionRecord(
  session: OrderWorkSession,
): BvnOrderWorkSessionRecord {
  return {
    bvnv2_orderworksessionid: session.id,
    bvnv2_sessioncode: session.id,
    bvnv2_userprofileid: session.userId,
    bvnv2_role: ORDER_SESSION_ROLE_CHOICE[session.role],
    bvnv2_producttype: PRODUCT_TYPE_CHOICE[session.productType],
    bvnv2_ponumber: session.poNumber,
    bvnv2_ponumbernorm: norm(session.poNumber),
    bvnv2_poquantity: session.poQuantity,
    bvnv2_partid: session.partId,
    bvnv2_partidnorm: norm(session.partId),
    bvnv2_partdescription: session.partDescription,
    bvnv2_customer: session.customer,
    bvnv2_checklisttemplateid: session.templateId,
    bvnv2_templateversion: session.templateVersion,
    bvnv2_qasamplingrate: session.qaSamplingRate,
    bvnv2_qatarget: session.qaTarget,
    statecode: ORDER_SESSION_OPEN_STATUSES.includes(session.status)
      ? STATE_ACTIVE
      : STATE_INACTIVE,
    statuscode: ORDER_SESSION_STATUS_CHOICE[session.status],
    createdon: session.createdAt,
    modifiedon: session.updatedAt,
  };
}

export function orderSessionsFromDataverse(
  snapshot: DataverseSnapshot,
): OrderWorkSession[] {
  const rows = snapshot.bvnv2_orderworksession ?? [];
  if (rows.length && !isDataverseShape(rows[0], "bvnv2_sessioncode"))
    return rows as unknown as OrderWorkSession[];
  return rows.map((row) => ({
    id: row.bvnv2_orderworksessionid,
    userId: row.bvnv2_userprofileid,
    role: choiceLabel(ORDER_SESSION_ROLE_CHOICE, row.bvnv2_role, "Operator"),
    productType: choiceLabel(
      PRODUCT_TYPE_CHOICE,
      row.bvnv2_producttype,
      "GearBox",
    ),
    poNumber: row.bvnv2_ponumber,
    poQuantity: row.bvnv2_poquantity,
    partId: row.bvnv2_partid,
    partDescription: row.bvnv2_partdescription,
    customer: row.bvnv2_customer,
    templateId: row.bvnv2_checklisttemplateid,
    templateVersion: optionalText(row.bvnv2_templateversion),
    qaSamplingRate: row.bvnv2_qasamplingrate,
    qaTarget: row.bvnv2_qatarget,
    status: choiceLabel(ORDER_SESSION_STATUS_CHOICE, row.statuscode, "Active"),
    createdAt: row.createdon,
    updatedAt: row.modifiedon,
  }));
}

/* ------------------------------------------------------------------ *
 * bvnv2_approvalassignmentaudit (append-only)
 * ------------------------------------------------------------------ */

export interface BvnApprovalAssignmentAuditRecord {
  bvnv2_approvalassignmentauditid: string;
  /** Primary name. */
  bvnv2_auditcode: string;
  /** Lookup → bvnv2_inspection. */
  bvnv2_inspectionid: string;
  /** Lookup → bvnv2_userprofile. */
  bvnv2_fromsupervisorid: string;
  /** Lookup → bvnv2_userprofile. */
  bvnv2_tosupervisorid: string;
  /** Lookup → bvnv2_userprofile. */
  bvnv2_transferredbyid: string;
  bvnv2_reason: string;
  createdon: string;
}

function toApprovalAuditRecord(
  audit: ApprovalAssignmentAudit,
): BvnApprovalAssignmentAuditRecord {
  return {
    bvnv2_approvalassignmentauditid: audit.id,
    bvnv2_auditcode: audit.id,
    bvnv2_inspectionid: audit.inspectionId,
    bvnv2_fromsupervisorid: audit.fromSupervisorId,
    bvnv2_tosupervisorid: audit.toSupervisorId,
    bvnv2_transferredbyid: audit.transferredBy,
    bvnv2_reason: text(audit.reason),
    createdon: audit.createdAt,
  };
}

export function approvalAuditsFromDataverse(
  snapshot: DataverseSnapshot,
): ApprovalAssignmentAudit[] {
  const rows = snapshot.bvnv2_approvalassignmentaudit ?? [];
  if (rows.length && !isDataverseShape(rows[0], "bvnv2_auditcode"))
    return rows as unknown as ApprovalAssignmentAudit[];
  return rows.map((row) => ({
    id: row.bvnv2_approvalassignmentauditid,
    inspectionId: row.bvnv2_inspectionid,
    fromSupervisorId: row.bvnv2_fromsupervisorid,
    toSupervisorId: row.bvnv2_tosupervisorid,
    transferredBy: row.bvnv2_transferredbyid,
    reason: text(row.bvnv2_reason),
    createdAt: row.createdon,
  }));
}

/* ------------------------------------------------------------------ *
 * bvnv2_ngcase
 * ------------------------------------------------------------------ */

export interface BvnNgCaseRecord {
  bvnv2_ngcaseid: string;
  /** Primary name. */
  bvnv2_ngcaseno: string;
  bvnv2_unitserial: string;
  /** Cột chuẩn hóa cho delegation. */
  bvnv2_unitserialnorm: string;
  bvnv2_ponumber: string;
  /** Cột chuẩn hóa cho delegation. */
  bvnv2_ponumbernorm: string;
  /** Lookup → bvnv2_inspection (phiếu mở NG). */
  bvnv2_inspectionid: string;
  /** Lookup → bvnv2_inspection. */
  bvnv2_operatorinspectionid?: string;
  /** Lookup → bvnv2_inspection. */
  bvnv2_qainspectionid?: string;
  bvnv2_round?: number;
  bvnv2_reason?: number;
  bvnv2_comparisonoutcome?: number;
  /** Danh sách điểm sai khác, CSV. */
  bvnv2_mismatchpoints: string;
  bvnv2_description: string;
  /** Lookup → bvnv2_userprofile (Supervisor sở hữu). */
  bvnv2_ownerid: string;
  bvnv2_resolvedat?: string;
  bvnv2_resolvedround?: number;
  /** Lookup → bvnv2_inspection. */
  bvnv2_resolutionoperatorinspectionid?: string;
  /** Lookup → bvnv2_inspection. */
  bvnv2_resolutionqainspectionid?: string;
  statecode: number;
  statuscode: number;
  createdon: string;
  modifiedon?: string;
}

function toNgCaseRecord(ngCase: NgCase): BvnNgCaseRecord {
  return {
    bvnv2_ngcaseid: ngCase.id,
    bvnv2_ngcaseno: ngCase.id,
    bvnv2_unitserial: ngCase.serial,
    bvnv2_unitserialnorm: norm(ngCase.serial),
    bvnv2_ponumber: text(ngCase.poNumber),
    bvnv2_ponumbernorm: norm(ngCase.poNumber),
    bvnv2_inspectionid: ngCase.inspectionId,
    bvnv2_operatorinspectionid: ngCase.operatorInspectionId,
    bvnv2_qainspectionid: ngCase.qaInspectionId,
    bvnv2_round: ngCase.round,
    bvnv2_reason: ngCase.reason ? NG_REASON_CHOICE[ngCase.reason] : undefined,
    bvnv2_comparisonoutcome: ngCase.comparisonOutcome
      ? NG_COMPARISON_OUTCOME_CHOICE[ngCase.comparisonOutcome]
      : undefined,
    bvnv2_mismatchpoints: numberListToText(ngCase.itemNos),
    bvnv2_description: text(ngCase.description),
    bvnv2_ownerid: ngCase.ownerId,
    bvnv2_resolvedat: ngCase.resolvedAt,
    bvnv2_resolvedround: ngCase.resolvedRound,
    bvnv2_resolutionoperatorinspectionid: ngCase.resolutionOperatorInspectionId,
    bvnv2_resolutionqainspectionid: ngCase.resolutionQaInspectionId,
    statecode: ngCase.status === "Resolved" ? STATE_INACTIVE : STATE_ACTIVE,
    statuscode: NG_STATUS_CHOICE[ngCase.status],
    createdon: ngCase.createdAt,
  };
}

function ngCaseFromRecord(row: BvnNgCaseRecord): NgCase {
  return {
    id: row.bvnv2_ngcaseid,
    poNumber: optionalText(row.bvnv2_ponumber),
    serial: row.bvnv2_unitserial,
    inspectionId: row.bvnv2_inspectionid,
    operatorInspectionId: optionalText(row.bvnv2_operatorinspectionid),
    qaInspectionId: optionalText(row.bvnv2_qainspectionid),
    round: row.bvnv2_round,
    reason:
      row.bvnv2_reason === undefined
        ? undefined
        : choiceLabel(NG_REASON_CHOICE, row.bvnv2_reason, "Mismatch"),
    comparisonOutcome:
      row.bvnv2_comparisonoutcome === undefined
        ? undefined
        : choiceLabel(
            NG_COMPARISON_OUTCOME_CHOICE,
            row.bvnv2_comparisonoutcome,
            "Mismatch",
          ),
    itemNos: textToNumberList(row.bvnv2_mismatchpoints),
    description: text(row.bvnv2_description),
    status: choiceLabel(NG_STATUS_CHOICE, row.statuscode, "Open"),
    ownerId: row.bvnv2_ownerid,
    createdAt: row.createdon,
    resolvedAt: optionalText(row.bvnv2_resolvedat),
    resolvedRound: row.bvnv2_resolvedround,
    resolutionOperatorInspectionId: optionalText(
      row.bvnv2_resolutionoperatorinspectionid,
    ),
    resolutionQaInspectionId: optionalText(row.bvnv2_resolutionqainspectionid),
  };
}

/* ------------------------------------------------------------------ *
 * bvnv2_notification
 *
 * `AppNotification.target` + `recordId` trong mockup là một lookup ĐA HÌNH
 * (`recordId` trỏ tới bvnv2_inspection HOẶC bvnv2_ngcase — xem
 * `normalizeNotifications` trong notifications.ts). Dataverse không có kiểu
 * đó ngoài các quan hệ Customer/Owner dựng sẵn, nên bảng thật tách thành hai
 * lookup tường minh `bvnv2_inspectionid` / `bvnv2_ngcaseid`, còn `bvnv2_target`
 * chỉ còn nhiệm vụ chọn màn hình để Navigate.
 * ------------------------------------------------------------------ */

export interface BvnNotificationRecord {
  bvnv2_notificationid: string;
  /**
   * Alternate key `bvnv2_notificationeventkey`, dạng
   * `type:sourceId:recipientId:R{round}` (`notificationEventKey`).
   */
  bvnv2_eventkey: string;
  /** Lookup → bvnv2_userprofile. */
  bvnv2_recipientid: string;
  bvnv2_type: number;
  bvnv2_severity: number;
  bvnv2_title: string;
  bvnv2_message: string;
  /** Choice điều hướng màn hình, KHÔNG phải quan hệ dữ liệu. */
  bvnv2_target: number;
  /** Lookup → bvnv2_inspection. Nhánh tường minh thay cho lookup đa hình. */
  bvnv2_inspectionid?: string;
  /** Lookup → bvnv2_ngcase. Nhánh tường minh thay cho lookup đa hình. */
  bvnv2_ngcaseid?: string;
  /** Mảnh khóa sự kiện (text), không phải quan hệ — xem `bvnv2_eventkey`. */
  bvnv2_sourceid: string;
  bvnv2_ponumber: string;
  /** Cột chuẩn hóa cho delegation. */
  bvnv2_ponumbernorm: string;
  bvnv2_unitserial: string;
  /** Cột chuẩn hóa cho delegation. */
  bvnv2_unitserialnorm: string;
  bvnv2_inspectionno: string;
  bvnv2_round?: number;
  bvnv2_readat?: string;
  bvnv2_resolvedat?: string;
  statecode: number;
  statuscode: number;
  createdon: string;
}

function toNotificationRecord(
  notification: AppNotification,
  ngCaseIds: Set<string>,
): BvnNotificationRecord {
  const recordId = notification.recordId;
  const pointsAtNgCase = Boolean(recordId && ngCaseIds.has(recordId));
  return {
    bvnv2_notificationid: notification.id,
    bvnv2_eventkey: notification.eventKey,
    bvnv2_recipientid: notification.recipientId,
    bvnv2_type: NOTIFICATION_TYPE_CHOICE[notification.type],
    bvnv2_severity: NOTIFICATION_SEVERITY_CHOICE[notification.severity],
    bvnv2_title: notification.title,
    bvnv2_message: notification.message,
    bvnv2_target: NOTIFICATION_TARGET_CHOICE[notification.target],
    bvnv2_inspectionid: pointsAtNgCase ? undefined : recordId,
    bvnv2_ngcaseid: pointsAtNgCase ? recordId : undefined,
    bvnv2_sourceid: notification.sourceId,
    bvnv2_ponumber: text(notification.poNumber),
    bvnv2_ponumbernorm: norm(notification.poNumber),
    bvnv2_unitserial: text(notification.serial),
    bvnv2_unitserialnorm: norm(notification.serial),
    bvnv2_inspectionno: text(notification.inspectionCode),
    bvnv2_round: notification.round,
    bvnv2_readat: notification.readAt,
    bvnv2_resolvedat: notification.resolvedAt,
    createdon: notification.createdAt,
    statecode: notification.resolvedAt ? STATE_INACTIVE : STATE_ACTIVE,
    statuscode: notification.resolvedAt
      ? NOTIFICATION_STATUS_CHOICE.Resolved
      : notification.readAt
        ? NOTIFICATION_STATUS_CHOICE.Read
        : NOTIFICATION_STATUS_CHOICE.Unread,
  };
}

export function notificationsFromDataverse(
  snapshot: DataverseSnapshot,
): AppNotification[] {
  const rows = snapshot.bvnv2_notification ?? [];
  if (rows.length && !isDataverseShape(rows[0], "bvnv2_eventkey"))
    return rows as unknown as AppNotification[];
  return rows.map((row) => ({
    id: row.bvnv2_notificationid,
    eventKey: row.bvnv2_eventkey,
    recipientId: row.bvnv2_recipientid,
    type: choiceLabel(
      NOTIFICATION_TYPE_CHOICE,
      row.bvnv2_type,
      "SupervisorConfirmationRequested",
    ),
    severity: choiceLabel(
      NOTIFICATION_SEVERITY_CHOICE,
      row.bvnv2_severity,
      "info",
    ),
    title: row.bvnv2_title,
    message: row.bvnv2_message,
    target: choiceLabel(NOTIFICATION_TARGET_CHOICE, row.bvnv2_target, "history"),
    // Lookup đa hình đã tách: dựng lại recordId từ đúng một nhánh.
    recordId:
      optionalText(row.bvnv2_ngcaseid) ?? optionalText(row.bvnv2_inspectionid),
    sourceId: row.bvnv2_sourceid,
    poNumber: optionalText(row.bvnv2_ponumber),
    serial: optionalText(row.bvnv2_unitserial),
    inspectionCode: optionalText(row.bvnv2_inspectionno),
    round: row.bvnv2_round,
    createdAt: row.createdon,
    readAt: optionalText(row.bvnv2_readat),
    resolvedAt: optionalText(row.bvnv2_resolvedat),
  }));
}

/* ------------------------------------------------------------------ *
 * bvnv2_appconfig (bảng một dòng) + bvnv2_samplingrule (bảng con)
 * ------------------------------------------------------------------ */

/** Giá trị cố định của `bvnv2_configkey`, cưỡng chế bảng chỉ có một dòng. */
export const APP_CONFIG_SINGLETON_KEY = "GLOBAL";

export interface BvnAppConfigRecord {
  bvnv2_appconfigid: string;
  /** Primary name. */
  bvnv2_name: string;
  /** Alternate key, luôn bằng `APP_CONFIG_SINGLETON_KEY`. */
  bvnv2_configkey: string;
  bvnv2_maxphotos: number;
  bvnv2_maxoverallphotos: number;
  bvnv2_templateversion: string;
  bvnv2_approvalescalationhours: number;
  statecode: number;
  statuscode: number;
  createdon?: string;
  modifiedon?: string;
}

export interface BvnSamplingRuleRecord {
  bvnv2_samplingruleid: string;
  /** Primary name. */
  bvnv2_name: string;
  /** Alternate key (choice). Đúng một dòng cho mỗi loại sản phẩm. */
  bvnv2_producttype: number;
  /** Lookup → bvnv2_appconfig. */
  bvnv2_appconfigid: string;
  bvnv2_isenabled: boolean;
  /** Tỷ lệ lấy mẫu QA, phần trăm 0–100 (`requiredSampleCount`). */
  bvnv2_rate: number;
  /** Lookup → bvnv2_userprofile (Admin sửa gần nhất). */
  bvnv2_modifiedbyuserid?: string;
  statecode: number;
  statuscode: number;
  createdon?: string;
  modifiedon?: string;
}

const APP_CONFIG_ROW_ID = "CFG-GLOBAL";

/**
 * Giá trị dùng khi snapshot thiếu hẳn dòng cấu hình. Trả 0 sẽ là câu trả lời
 * sai lặng lẽ (0 ảnh, 0 giờ quá hạn), nên degrade về đúng mặc định nghiệp vụ.
 */
const APP_CONFIG_FALLBACK = {
  maxPhotos: 3,
  maxOverallPhotos: 6,
  templateVersion: "v1.2",
  approvalEscalationHours: 8,
} as const;

function toAppConfigRecord(config: AppConfig): BvnAppConfigRecord {
  return {
    bvnv2_appconfigid: APP_CONFIG_ROW_ID,
    bvnv2_name: "BVN Inspection App Config",
    bvnv2_configkey: APP_CONFIG_SINGLETON_KEY,
    bvnv2_maxphotos: config.maxPhotos,
    bvnv2_maxoverallphotos: config.maxOverallPhotos,
    bvnv2_templateversion: config.templateVersion,
    bvnv2_approvalescalationhours: config.approvalEscalationHours,
    statecode: STATE_ACTIVE,
    statuscode: ACTIVE_STATUS_CHOICE.Active,
  };
}

function toSamplingRuleRecords(config: AppConfig): BvnSamplingRuleRecord[] {
  return PRODUCT_TYPES.map((productType) => {
    const rule = config.qaSamplingRules?.[productType] ?? {
      enabled: false,
      rate: 0,
    };
    return {
      bvnv2_samplingruleid: `SRL-${productType.toUpperCase()}`,
      bvnv2_name: productType,
      bvnv2_producttype: PRODUCT_TYPE_CHOICE[productType],
      bvnv2_appconfigid: APP_CONFIG_ROW_ID,
      bvnv2_isenabled: rule.enabled,
      bvnv2_rate: rule.rate,
      statecode: STATE_ACTIVE,
      statuscode: ACTIVE_STATUS_CHOICE.Active,
    };
  });
}

export function samplingRulesFromDataverse(
  snapshot: DataverseSnapshot,
): AppConfig["qaSamplingRules"] {
  const rows = snapshot.bvnv2_samplingrule ?? [];
  const rules = {} as AppConfig["qaSamplingRules"];
  for (const productType of PRODUCT_TYPES) {
    const row = rows.find(
      (item) => item.bvnv2_producttype === PRODUCT_TYPE_CHOICE[productType],
    );
    rules[productType] = {
      enabled: row ? row.bvnv2_isenabled : false,
      rate: row ? row.bvnv2_rate : 0,
    };
  }
  return rules;
}

export function appConfigFromDataverse(snapshot: DataverseSnapshot): AppConfig {
  const row = snapshot.bvnv2_appconfig;
  // Dữ liệu localStorage đời cũ lưu thẳng AppConfig camelCase.
  if (row && !isDataverseShape(row, "bvnv2_configkey"))
    return row as unknown as AppConfig;
  return {
    qaSamplingRules: samplingRulesFromDataverse(snapshot),
    maxPhotos: row?.bvnv2_maxphotos ?? APP_CONFIG_FALLBACK.maxPhotos,
    maxOverallPhotos:
      row?.bvnv2_maxoverallphotos ?? APP_CONFIG_FALLBACK.maxOverallPhotos,
    templateVersion:
      optionalText(row?.bvnv2_templateversion) ??
      APP_CONFIG_FALLBACK.templateVersion,
    approvalEscalationHours:
      row?.bvnv2_approvalescalationhours ??
      APP_CONFIG_FALLBACK.approvalEscalationHours,
  };
}

/* ------------------------------------------------------------------ *
 * Snapshot
 * ------------------------------------------------------------------ */

export interface DataverseSnapshot {
  schemaVersion: 2;
  bvnv2_inspection: BvnInspectionRecord[];
  bvnv2_inspectionresult: BvnInspectionResultRecord[];
  bvnv2_checklistitem: BvnChecklistItemRecord[];
  bvnv2_checklisttemplate?: BvnChecklistTemplateRecord[];
  bvnv2_userprofile: BvnUserProfileRecord[];
  bvnv2_line?: BvnLineRecord[];
  bvnv2_shift?: BvnShiftRecord[];
  bvnv2_notification?: BvnNotificationRecord[];
  bvnv2_ngcase?: BvnNgCaseRecord[];
  bvnv2_orderworksession?: BvnOrderWorkSessionRecord[];
  bvnv2_approvalassignmentaudit?: BvnApprovalAssignmentAuditRecord[];
  bvnv2_appconfig: BvnAppConfigRecord;
  bvnv2_samplingrule?: BvnSamplingRuleRecord[];
  lib_Evidence: LibEvidenceRecord[];
  bvnv2_evidence?: BvnEvidenceRecord[];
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
        norm(candidate.poNumber) === norm(item.poNumber) &&
        norm(candidate.serial) === norm(item.serial),
    );
    const hasMismatch = Boolean(
      counterpart && compareInspections(item, counterpart).length,
    );
    for (const result of item.results) {
      results.push({
        bvnv2_inspectionresultid: `${item.id}-${result.itemNo}`,
        bvnv2_inspectionid: item.id,
        bvnv2_pointno: result.itemNo,
        bvnv2_pointcode: result.itemCode,
        bvnv2_result: result.value,
        bvnv2_note: result.note,
        bvnv2_checkedat: result.checkedAt,
        bvnv2_photocount: result.photos.length,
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
      bvnv2_inspectionid: item.id,
      bvnv2_inspectionno: item.code,
      bvnv2_inspectiontype: item.kind,
      bvnv2_unitserial: item.serial,
      bvnv2_unitserialnorm: norm(item.serial),
      bvnv2_stage: item.stage,
      bvnv2_templateid: item.templateId,
      bvnv2_orderworksessionid: item.orderSessionId,
      bvnv2_partid: item.partId,
      bvnv2_partidnorm: norm(item.partId),
      bvnv2_partdescription: item.partDescription,
      bvnv2_partdescriptionnorm: norm(item.partDescription),
      bvnv2_partsnapshot: `${item.partId} | ${item.partDescription} | ${item.customer}`,
      bvnv2_ponumber: item.poNumber,
      bvnv2_ponumbernorm: norm(item.poNumber),
      bvnv2_poquantity: item.poQuantity,
      bvnv2_producttype: item.productType,
      bvnv2_line: item.line,
      bvnv2_shift: item.shift,
      bvnv2_inspectorid: item.kind === "QA" ? (item.qaId ?? "") : item.operatorId,
      bvnv2_operatorsignedat: item.signedAt,
      bvnv2_submittedat: item.signedAt,
      bvnv2_islocked: item.status !== "Draft",
      bvnv2_cancelledby: item.cancelledBy,
      bvnv2_cancelledat: item.cancelledAt,
      bvnv2_cancelreason: item.cancelReason,
      bvnv2_voidedby: item.voidedBy,
      bvnv2_voidedat: item.voidedAt,
      bvnv2_voidreason: item.voidReason,
      bvnv2_inspectionuniquekey: buildInspectionUniqueKey(item),
      bvnv2_issampled: item.isSampled,
      bvnv2_samplingseed: item.samplingSeed,
      bvnv2_linkedinspectionid: item.linkedId,
      bvnv2_crosscheckoutcome:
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
      bvnv2_crosscheckat: item.crossCheckedAt,
      bvnv2_approverid: item.approverId,
      bvnv2_supervisorsignedat: item.supervisorSignedAt,
      bvnv2_mismatchpoints: ng?.itemNos.join(", ") ?? "",
      bvnv2_ngstatus: ng
        ? ng.status === "PendingSignatures"
          ? "PendingSignatures"
          : ng.status === "Open"
            ? "Open"
            : "Closed"
        : "None",
      bvnv2_ngnote: ng?.description ?? "",
      bvnv2_ngclosedat: ng?.resolvedAt,
      bvnv2_reinspectionof:
        item.reinspectionOf ??
        (item.round > 1
          ? data.inspections.find(
              (old) =>
                norm(old.poNumber) === norm(item.poNumber) &&
                old.serial === item.serial &&
                old.kind === item.kind &&
                old.round === item.round - 1,
            )?.id
          : undefined),
      bvnv2_reinspectionround: item.round,
      // Giữ cột cũ làm alias trong giai đoạn chuyển đổi.
      bvnv2_islatestround: latestOperationalIds.has(item.id),
      bvnv2_islatestoperationalround: latestOperationalIds.has(item.id),
      bvnv2_islatestcompletedqualityround: latestCompletedQualityIds.has(item.id),
      statuscode: item.status,
      createdon: item.createdAt,
      modifiedon: item.updatedAt,
    };
  });
  const bvnEvidence: BvnEvidenceRecord[] = evidence.map((file) => ({
    bvnv2_evidenceid: file.id,
    bvnv2_evidencecode: `EVD-${file.id}`,
    bvnv2_fileid: file.id,
    bvnv2_filepath: `/Evidence/${file.FileName}`,
    bvnv2_filename: file.FileName,
    bvnv2_evidencetype: file.EvidenceType,
    bvnv2_syncstatus: "Synced",
    bvnv2_isactive: file.IsActive !== false,
    bvnv2_uploadedat: file.CapturedAt,
    bvnv2_evidencekey: [
      file.InspectionId ?? file.InspectionNo,
      file.EvidenceType,
      file.PointNo ?? "overview",
      file.id,
    ].join("|"),
    bvnv2_inspectionid: file.InspectionId,
    bvnv2_inspectionresultid:
      file.InspectionId && file.PointNo !== undefined
        ? `${file.InspectionId}-${file.PointNo}`
        : undefined,
    bvnv2_pointcode: file.PointCode,
    bvnv2_inspectionno: file.InspectionNo,
    bvnv2_capturedby: file.CapturedBy,
  }));
  const productionLines = data.productionLines ?? [];
  const workShifts = data.workShifts ?? [];
  const ngCaseIds = new Set(data.ngCases.map((ngCase) => ngCase.id));
  return {
    schemaVersion: 2,
    bvnv2_inspection: inspections,
    bvnv2_inspectionresult: results,
    bvnv2_checklistitem: data.checklistItems.map(toChecklistItemRecord),
    bvnv2_checklisttemplate: (data.checklistTemplates ?? []).map(
      toChecklistTemplateRecord,
    ),
    bvnv2_userprofile: data.users.map((user) =>
      toUserProfileRecord(user, productionLines, workShifts),
    ),
    bvnv2_line: productionLines.map(toLineRecord),
    bvnv2_shift: workShifts.map(toShiftRecord),
    bvnv2_notification: (data.notifications ?? []).map((notification) =>
      toNotificationRecord(notification, ngCaseIds),
    ),
    bvnv2_ngcase: data.ngCases.map(toNgCaseRecord),
    bvnv2_orderworksession: (data.orderSessions ?? []).map(
      toOrderWorkSessionRecord,
    ),
    bvnv2_approvalassignmentaudit: (data.approvalAudits ?? []).map(
      toApprovalAuditRecord,
    ),
    bvnv2_appconfig: toAppConfigRecord(data.config),
    bvnv2_samplingrule: toSamplingRuleRecords(data.config),
    lib_Evidence: evidence,
    bvnv2_evidence: bvnEvidence,
  };
}

export function inspectionsFromDataverse(
  snapshot: DataverseSnapshot,
): Inspection[] {
  const libraryEvidence: LibEvidenceRecord[] = snapshot.bvnv2_evidence?.length
    ? snapshot.bvnv2_evidence.map((file) => ({
        id: file.bvnv2_fileid || file.bvnv2_evidenceid,
        InspectionId: file.bvnv2_inspectionid,
        InspectionNo: file.bvnv2_inspectionno ?? "",
        PointCode: file.bvnv2_pointcode,
        FileName: file.bvnv2_filename,
        EvidenceType: file.bvnv2_evidencetype,
        IsActive: file.bvnv2_isactive,
        CapturedBy: file.bvnv2_capturedby,
        CapturedAt: file.bvnv2_uploadedat,
      }))
    : snapshot.lib_Evidence;
  const checklistItems = checklistItemsFromDataverse(snapshot);
  return snapshot.bvnv2_inspection.map((record) => {
    const [snapshotPartId = "", snapshotDescription = "", customer = ""] =
      record.bvnv2_partsnapshot.split(" | ");
    const partId = record.bvnv2_partid || snapshotPartId;
    // Dữ liệu cũ chưa có cột riêng thì lấy tạm từ snapshot.
    const partDescription = record.bvnv2_partdescription ?? snapshotDescription;
    const resultRows = snapshot.bvnv2_inspectionresult.filter(
      (row) => row.bvnv2_inspectionid === record.bvnv2_inspectionid,
    );
    const inspectionEvidence = libraryEvidence.filter((file) =>
      file.InspectionId
        ? file.InspectionId === record.bvnv2_inspectionid
        : file.InspectionNo === record.bvnv2_inspectionno,
    );
    const activeEvidence = inspectionEvidence.filter(
      (file) => file.IsActive !== false,
    );
    return {
      id: record.bvnv2_inspectionid,
      code: record.bvnv2_inspectionno,
      kind: record.bvnv2_inspectiontype,
      serial: record.bvnv2_unitserial,
      stage: record.bvnv2_stage,
      templateId: record.bvnv2_templateid,
      orderSessionId: record.bvnv2_orderworksessionid,
      partId: record.bvnv2_partid || partId,
      partDescription,
      customer,
      poNumber: record.bvnv2_ponumber,
      poQuantity: record.bvnv2_poquantity,
      productType: record.bvnv2_producttype,
      line: record.bvnv2_line,
      shift: record.bvnv2_shift,
      round: record.bvnv2_reinspectionround,
      operatorId:
        record.bvnv2_inspectiontype === "Operator" ? record.bvnv2_inspectorid : "",
      qaId:
        record.bvnv2_inspectiontype === "QA" ? record.bvnv2_inspectorid : undefined,
      linkedId: record.bvnv2_linkedinspectionid,
      crossCheckedAt: record.bvnv2_crosscheckat,
      reinspectionOf: record.bvnv2_reinspectionof,
      isSampled: record.bvnv2_issampled,
      samplingSeed: record.bvnv2_samplingseed,
      status: record.statuscode,
      signedBy: record.bvnv2_submittedat ? record.bvnv2_inspectorid : undefined,
      signedAt: record.bvnv2_submittedat,
      cancelledBy: record.bvnv2_cancelledby,
      cancelledAt: record.bvnv2_cancelledat,
      cancelReason: record.bvnv2_cancelreason,
      voidedBy: record.bvnv2_voidedby,
      voidedAt: record.bvnv2_voidedat,
      voidReason: record.bvnv2_voidreason,
      operatorSignatureData: activeEvidence.find(
        (file) => file.EvidenceType === "SignatureOperator",
      )?.FileName,
      qaSignatureData: activeEvidence.find(
        (file) => file.EvidenceType === "SignatureQA",
      )?.FileName,
      approverId: record.bvnv2_approverid,
      supervisorSignedAt: record.bvnv2_supervisorsignedat,
      supervisorSignatureData: activeEvidence.find(
        (file) => file.EvidenceType === "SignatureSupervisor",
      )?.FileName,
      createdAt: record.createdon,
      updatedAt: record.modifiedon,
      results: resultRows.map((row) => ({
        itemNo: row.bvnv2_pointno,
        itemCode:
          row.bvnv2_pointcode ??
          checklistItems.find(
            (item) =>
              item.templateId === record.bvnv2_templateid &&
              item.no === row.bvnv2_pointno,
          )?.code,
        value: String(row.bvnv2_result) === "NA" ? null : row.bvnv2_result,
        note: row.bvnv2_note,
        checkedAt: row.bvnv2_checkedat,
        photos: activeEvidence
          .filter(
            (file) =>
              (file.EvidenceType === "ChecklistPhoto" ||
                file.EvidenceType === "FailPhoto" ||
                (file.EvidenceType as string) === "Photo") &&
              file.PointNo === row.bvnv2_pointno,
          )
          .map((file) => file.FileName),
      })),
      overallPhotos: activeEvidence
        .filter((file) => file.EvidenceType === "ProductOverview")
        .map((file) => file.FileName),
      inactiveEvidence: inspectionEvidence
        .filter((file) => file.IsActive === false)
        .map((file) => ({
          id: file.id,
          pointNo: file.PointNo,
          pointCode: file.PointCode,
          round: file.Round ?? record.bvnv2_reinspectionround,
          capturedBy: file.CapturedBy,
          capturedAt: file.CapturedAt,
          fileName: file.FileName,
          evidenceType: file.EvidenceType,
        })),
    };
  });
}

export function ngCasesFromDataverse(snapshot: DataverseSnapshot): NgCase[] {
  const rows = snapshot.bvnv2_ngcase ?? [];
  if (rows.length) {
    if (!isDataverseShape(rows[0], "bvnv2_ngcaseno"))
      return rows as unknown as NgCase[];
    return rows.map(ngCaseFromRecord);
  }
  return snapshot.bvnv2_inspection
    .filter((record) => record.bvnv2_ngstatus !== "None")
    .map((record, index) => ({
      id: `NG-${String(index + 1).padStart(4, "0")}`,
      serial: record.bvnv2_unitserial,
      inspectionId: record.bvnv2_inspectionid,
      itemNos: record.bvnv2_mismatchpoints.split(",").map(Number).filter(Boolean),
      description: record.bvnv2_ngnote,
      status:
        record.bvnv2_ngstatus === "PendingSignatures"
          ? "PendingSignatures"
          : record.bvnv2_ngstatus === "Open"
            ? "Open"
            : "Resolved",
      ownerId: record.bvnv2_approverid ?? "SUP001",
      createdAt: record.bvnv2_crosscheckat ?? record.modifiedon,
      resolvedAt: record.bvnv2_ngclosedat,
    }));
}
