export type Role =
  | "Operator"
  | "QA"
  | "SupervisorOperator"
  | "SupervisorQA"
  | "QualityManager"
  | "Admin";
export type InspectionStatus =
  | "Draft"
  | "Cancelled"
  | "Voided"
  | "Submitted"
  | "CrossCheckFailed"
  | "PendingSupervisorConfirmation"
  | "ShipmentOK";
export type ResultValue = "Pass" | "Fail" | null;
export type EvidenceSyncStatus =
  | "Pending"
  | "Uploading"
  | "Synced"
  | "Error";
export interface EvidenceQueueItem {
  id: string;
  scope: string;
  fileName: string;
  status: EvidenceSyncStatus;
  error?: string;
}
export type ProductType = "GearBox" | "Motor" | "GearMotor";
/**
 * BRD v0.3 (FR-08): xác nhận là nút bấm ghi lại danh tính và thời điểm, không
 * phải ảnh chữ ký. Vì vậy không còn EvidenceType nào dành cho chữ ký.
 */
export type EvidenceType =
  | "ChecklistPhoto"
  | "FailPhoto"
  | "ProductOverview"
  | "TemplateIllustration";

export interface User {
  id: string;
  name: string;
  email: string;
  password: string;
  avatar?: string;
  role: Role;
  supervisorId?: string;
  line: string;
  shift: string;
  active: boolean;
}

export type OrderWorkSessionStatus =
  | "Active"
  | "Paused"
  | "Completed"
  | "Cancelled";

export interface OrderWorkSession {
  id: string;
  userId: string;
  role: "Operator" | "QA";
  productType: ProductType;
  poNumber: string;
  poQuantity: number;
  partId: string;
  partDescription: string;
  customer: string;
  templateId: string;
  /** Snapshot tại lúc bắt đầu đơn hàng, không bị thay bởi cấu hình về sau. */
  templateVersion?: string;
  /** Snapshot tỷ lệ/chỉ tiêu QA tại lúc mở session R1. */
  qaSamplingRate?: number;
  qaTarget?: number;
  status: OrderWorkSessionStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ProductionLine {
  id: string;
  code: string;
  name: string;
  description: string;
  active: boolean;
}

export interface WorkShift {
  id: string;
  code: string;
  name: string;
  startTime: string;
  endTime: string;
  active: boolean;
}

export interface ChecklistItem {
  id: string;
  templateId: string;
  no: number;
  code: string;
  nameVi: string;
  nameEn: string;
  photoRequired: boolean;
  required?: boolean;
  active?: boolean;
  description?: string;
  illustrationImage?: string;
}

export interface ChecklistTemplate {
  id: string;
  name: string;
  productType: ProductType;
  version: string;
  status: "Draft" | "Active" | "Archived" | "Retired";
  basedOnTemplateId?: string;
  changeNote?: string;
  createdAt?: string;
  createdBy?: string;
  publishedAt?: string;
  publishedBy?: string;
}

export interface ItemResult {
  itemNo: number;
  itemCode?: string;
  value: ResultValue;
  note: string;
  photos: string[];
  checkedAt?: string;
}

export interface ArchivedEvidence {
  id: string;
  pointNo?: number;
  pointCode?: string;
  round: number;
  capturedBy?: string;
  capturedAt?: string;
  fileName: string;
  evidenceType: EvidenceType;
}

export interface Inspection {
  id: string;
  code: string;
  serial: string;
  stage: "Production" | "Warehouse";
  templateId: string;
  /** Phiên đơn hàng R1 đã tạo/tiếp tục phiếu này; giữ header snapshot khi mở lại nháp. */
  orderSessionId?: string;
  partId: string;
  partDescription: string;
  customer: string;
  poNumber: string;
  poQuantity: number;
  productType: ProductType;
  line: string;
  shift: string;
  round: number;
  kind: "Operator" | "QA";
  operatorId: string;
  qaId?: string;
  linkedId?: string;
  reinspectionOf?: string;
  /** Thời điểm hệ thống đã có đủ cặp Operator–QA để đối chiếu. */
  crossCheckedAt?: string;
  isSampled: boolean;
  samplingSeed?: string;
  status: InspectionStatus;
  results: ItemResult[];
  overallPhotos: string[];
  inactiveEvidence?: ArchivedEvidence[];
  /** Người kiểm tra đã bấm xác nhận và gửi; danh tính + thời điểm là bằng chứng. */
  signedBy?: string;
  signedAt?: string;
  approverId?: string;
  /** Supervisor được phân công đã bấm xác nhận. */
  supervisorSignedAt?: string;
  cancelledBy?: string;
  cancelledAt?: string;
  cancelReason?: string;
  voidedBy?: string;
  voidedAt?: string;
  voidReason?: string;
  createdAt: string;
  updatedAt: string;
}

/** Nhật ký chuyển người ký, phục vụ audit khi Supervisor nghỉ hoặc bị khóa. */
export interface ApprovalAssignmentAudit {
  id: string;
  inspectionId: string;
  fromSupervisorId: string;
  toSupervisorId: string;
  transferredBy: string;
  reason: string;
  createdAt: string;
}

export interface NgCase {
  id: string;
  poNumber?: string;
  serial: string;
  inspectionId: string;
  operatorInspectionId?: string;
  qaInspectionId?: string;
  round?: number;
  reason?: "Mismatch" | "Fail" | "Both";
  comparisonOutcome?:
    | "Mismatch"
    | "ProductFail"
    | "MismatchAndFail";
  itemNos: number[];
  description: string;
  status: "PendingSignatures" | "Open" | "Resolved";
  ownerId: string;
  createdAt: string;
  resolvedAt?: string;
  resolvedRound?: number;
  resolutionOperatorInspectionId?: string;
  resolutionQaInspectionId?: string;
}

export type NotificationType =
  | "SupervisorConfirmationRequested"
  | "SupervisorConfirmationOverdue"
  | "NgOpened"
  | "ReinspectionRequested"
  | "ShipmentOK";

export type NotificationSeverity = "info" | "warning" | "critical" | "success";

export interface AppNotification {
  id: string;
  eventKey: string;
  recipientId: string;
  type: NotificationType;
  severity: NotificationSeverity;
  title: string;
  message: string;
  target: "approval" | "ng" | "inspection" | "qa-inspection" | "history";
  recordId?: string;
  sourceId: string;
  poNumber?: string;
  serial?: string;
  inspectionCode?: string;
  round?: number;
  createdAt: string;
  readAt?: string;
  /** Thông báo vẫn được giữ để truy vết nhưng không còn yêu cầu hành động. */
  resolvedAt?: string;
}

export interface AppConfig {
  qaSamplingRules: Record<
    ProductType,
    {
      enabled: boolean;
      rate: number;
    }
  >;
  maxPhotos: number;
  maxOverallPhotos: number;
  templateVersion: string;
  approvalEscalationHours: number;
}
