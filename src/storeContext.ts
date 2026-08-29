import { createContext, useContext } from "react";
import type {
  AppConfig,
  AppNotification,
  ApprovalAssignmentAudit,
  ChecklistItem,
  ChecklistTemplate,
  Inspection,
  NgCase,
  OrderWorkSession,
  ProductionLine,
  Role,
  User,
  WorkShift,
} from "./types";

export interface StoreValue {
  currentUser: User | null;
  persistenceError: string | null;
  users: User[];
  productionLines: ProductionLine[];
  workShifts: WorkShift[];
  inspections: Inspection[];
  ngCases: NgCase[];
  checklistItems: ChecklistItem[];
  checklistTemplates: ChecklistTemplate[];
  config: AppConfig;
  notifications: AppNotification[];
  orderSessions: OrderWorkSession[];
  approvalAudits: ApprovalAssignmentAudit[];
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  login: (id: string, password: string) => string | null;
  logout: () => void;
  saveInspection: (inspection: Inspection) => string | null;
  cancelDraft: (inspectionId: string, reason?: string) => string | null;
  voidInspection: (inspectionId: string, reason: string) => string | null;
  submitInspection: (inspection: Inspection, signer: string) => string | null;
  createInspection: (
    data: Pick<
      Inspection,
      | "serial"
      | "productType"
      | "partId"
      | "partDescription"
      | "customer"
      | "poNumber"
      | "poQuantity"
      | "line"
      | "shift"
    > & { templateId?: string; orderSessionId?: string },
  ) => Inspection;
  createQaInspection: (
    data: Pick<
      Inspection,
      | "serial"
      | "productType"
      | "partId"
      | "partDescription"
      | "customer"
      | "poNumber"
      | "poQuantity"
      | "line"
      | "shift"
    > & { templateId?: string; orderSessionId?: string },
  ) => Inspection;
  completeQa: (qa: Inspection, signer: string) => string | null;
  createReinspection: (
    ngId: string,
    kind: "Operator" | "QA",
    inspectorId: string,
  ) => Inspection | null;
  /**
   * BRD v0.3 (FR-08, FR-15): Supervisor xác nhận bằng nút bấm trong ứng dụng.
   * Bằng chứng là danh tính người xác nhận và mốc thời gian, không phải ảnh chữ ký.
   */
  signSupervisor: (inspectionId: string, signerId: string) => string | null;
  transferPendingApproval: (
    inspectionId: string,
    newSupervisorId: string,
    reason: string,
  ) => string | null;
  updateConfig: (patch: Partial<AppConfig>) => void;
  /** Trả về thông báo lỗi, hoặc null nếu thành công — như mọi hàm ghi khác. */
  toggleUser: (id: string) => string | null;
  changeUserRole: (id: string, role: Role) => string | null;
  addUser: (user: User) => string | null;
  updateUser: (id: string, patch: Partial<Omit<User, "id">>) => string | null;
  changeOwnPassword: (
    currentPassword: string,
    newPassword: string,
  ) => string | null;
  addProductionLine: (
    line: Omit<ProductionLine, "id" | "active">,
  ) => string | null;
  updateProductionLine: (
    id: string,
    patch: Omit<ProductionLine, "id" | "active">,
  ) => string | null;
  deleteProductionLine: (id: string) => string | null;
  restoreProductionLine: (id: string) => string | null;
  addWorkShift: (shift: Omit<WorkShift, "id" | "active">) => string | null;
  updateWorkShift: (
    id: string,
    patch: Omit<WorkShift, "id" | "active">,
  ) => string | null;
  deleteWorkShift: (id: string) => string | null;
  restoreWorkShift: (id: string) => string | null;
  updateChecklistItem: (item: ChecklistItem) => string | null;
  updateChecklistTemplate: (
    id: string,
    patch: Partial<ChecklistTemplate>,
  ) => void;
  createChecklistVersion: (
    sourceTemplateId: string,
    version: string,
    changeNote: string,
  ) => { template?: ChecklistTemplate; error?: string };
  publishChecklistVersion: (id: string) => string | null;
  deleteChecklistVersion: (id: string) => string | null;
  addChecklistItem: (item: ChecklistItem) => string | null;
  deleteChecklistItem: (id: string) => string | null;
}

export const StoreContext = createContext<StoreValue | null>(null);

export function useStore(): StoreValue {
  const value = useContext(StoreContext);
  if (!value) throw new Error("StoreProvider is missing");
  return value;
}
