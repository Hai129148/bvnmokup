import type {
  AppNotification,
  Inspection,
  NgCase,
  NotificationSeverity,
  NotificationType,
} from "./types";

export const notificationTypeLabel: Record<NotificationType, string> = {
  SupervisorConfirmationRequested: "Chờ xác nhận",
  SupervisorConfirmationOverdue: "Xác nhận quá hạn",
  NgOpened: "NG mới",
  ReinspectionRequested: "Kiểm tra lại",
  ShipmentOK: "Shipment OK",
};

const notificationSeverity: Record<NotificationType, NotificationSeverity> = {
  SupervisorConfirmationRequested: "warning",
  SupervisorConfirmationOverdue: "critical",
  NgOpened: "critical",
  ReinspectionRequested: "warning",
  ShipmentOK: "success",
};

export function notificationEventKey(
  type: NotificationType,
  sourceId: string,
  recipientId: string,
  round: number,
): string {
  return `${type}:${sourceId}:${recipientId}:R${round}`;
}

type NotificationInput = {
  type: NotificationType;
  recipientId: string;
  inspection: Inspection;
  sourceId?: string;
  recordId?: string;
  createdAt: string;
  detail?: string;
  overdueHours?: number;
  readAt?: string;
  resolvedAt?: string;
};

export function isSupervisorApprovalNotification(
  type: NotificationType,
): boolean {
  return (
    type === "SupervisorConfirmationRequested" ||
    type === "SupervisorConfirmationOverdue"
  );
}

function notificationTitle(type: NotificationType, inspection: Inspection) {
  const actor = inspection.kind === "QA" ? "QA" : "Operator";
  switch (type) {
    case "SupervisorConfirmationRequested":
      return `Phiếu ${actor} ${inspection.code} chờ xác nhận`;
    case "SupervisorConfirmationOverdue":
      return `Phiếu ${actor} ${inspection.code} chờ xác nhận đã quá hạn`;
    case "NgOpened":
      return `NG được mở cho phiếu ${inspection.code}`;
    case "ReinspectionRequested":
      return `Yêu cầu kiểm tra lại phiếu ${inspection.code}`;
    case "ShipmentOK":
      return `Sản phẩm ${inspection.serial} đã Shipment OK`;
  }
}

function notificationDetail(input: NotificationInput): string {
  if (input.detail) return input.detail;
  switch (input.type) {
    case "SupervisorConfirmationRequested":
      return "Đã gửi, chờ Supervisor xác nhận";
    case "SupervisorConfirmationOverdue":
      return `Chờ Supervisor xác nhận quá ${input.overdueHours ?? 0} giờ`;
    case "NgOpened":
      return "Có sai khác hoặc điểm Fail cần kiểm tra lại";
    case "ReinspectionRequested":
      return "Cần thực hiện đầy đủ vòng kiểm tra mới";
    case "ShipmentOK":
      return "Kết quả đồng nhất, toàn bộ Pass và đã đủ xác nhận Supervisor";
  }
}

export function createWorkflowNotification(
  input: NotificationInput,
): AppNotification {
  const { inspection } = input;
  const sourceId = input.sourceId ?? input.recordId ?? inspection.id;
  const eventKey = notificationEventKey(
    input.type,
    sourceId,
    input.recipientId,
    inspection.round,
  );
  const prefix = `${inspection.poNumber} · ${inspection.serial} · Phiếu ${inspection.code} · R${inspection.round}`;
  return {
    id: `NOTI-${eventKey}`,
    eventKey,
    recipientId: input.recipientId,
    type: input.type,
    severity: notificationSeverity[input.type],
    title: notificationTitle(input.type, inspection),
    message: `${prefix} · ${notificationDetail(input)}`,
    target:
      input.type === "NgOpened" || input.type === "ReinspectionRequested"
        ? "ng"
        : input.type === "SupervisorConfirmationRequested" ||
            input.type === "SupervisorConfirmationOverdue"
          ? "approval"
          : "history",
    recordId: input.recordId ?? inspection.id,
    sourceId,
    poNumber: inspection.poNumber,
    serial: inspection.serial,
    inspectionCode: inspection.code,
    round: inspection.round,
    createdAt: input.createdAt,
    readAt: input.readAt,
    resolvedAt: input.resolvedAt,
  };
}

/**
 * Ký Supervisor hoàn tất yêu cầu của đúng phiếu. Giữ thông báo để audit,
 * đồng thời đánh dấu đã đọc/đã xử lý để nó không còn là một việc đang chờ.
 */
export function resolveInspectionApprovalNotifications(
  notifications: AppNotification[],
  inspectionId: string,
  resolvedAt: string,
): AppNotification[] {
  return notifications.map((notification) =>
    notification.recordId === inspectionId &&
    isSupervisorApprovalNotification(notification.type)
      ? {
          ...notification,
          readAt: notification.readAt ?? resolvedAt,
          resolvedAt: notification.resolvedAt ?? resolvedAt,
        }
      : notification,
  );
}

type LegacyNotification = Omit<Partial<AppNotification>, "type"> & {
  id?: string;
  recipientId?: string;
  type?: string;
  target?: AppNotification["target"];
  recordId?: string;
  createdAt?: string;
  readAt?: string;
  resolvedAt?: string;
};

function normalizeLegacyType(
  notification: LegacyNotification,
): NotificationType | null {
  if (notification.type === "ApprovalRequested")
    return "SupervisorConfirmationRequested";
  if (notification.type === "Overdue")
    return notification.target === "approval"
      ? "SupervisorConfirmationOverdue"
      : null;
  if (notification.type === "Rejected") return "ReinspectionRequested";
  if (
    notification.type &&
    notification.type in notificationTypeLabel
  )
    return notification.type as NotificationType;
  return "SupervisorConfirmationRequested";
}

export function normalizeNotifications(
  rawNotifications: unknown[],
  inspections: Inspection[],
  ngCases: NgCase[],
): AppNotification[] {
  const normalized: AppNotification[] = [];
  for (const raw of rawNotifications) {
    if (!raw || typeof raw !== "object") continue;
    const legacy = raw as LegacyNotification;
    if (!legacy.recipientId) continue;
    const type = normalizeLegacyType(legacy);
    if (!type) continue;
    // Shipment OK là trạng thái kết thúc để tra cứu trong lịch sử, không phải
    // một thông báo nghiệp vụ cần đẩy vào chuông.
    if (type === "ShipmentOK") continue;
    const ng = ngCases.find((item) => item.id === legacy.recordId);
    const inspection = inspections.find(
      (item) => item.id === legacy.recordId || item.id === ng?.inspectionId,
    );
    if (!inspection) continue;
    if (
      [
        "SupervisorConfirmationRequested",
        "SupervisorConfirmationOverdue",
      ].includes(type) &&
      (!inspection.signedAt ||
        ["Cancelled", "Voided", "ShipmentOK"].includes(inspection.status) ||
        legacy.recipientId !== inspection.approverId)
    )
      continue;
    const resolvedAt = isSupervisorApprovalNotification(type)
      ? legacy.resolvedAt ?? inspection.supervisorSignedAt
      : legacy.resolvedAt;
    normalized.push(
      createWorkflowNotification({
        type,
        recipientId: legacy.recipientId,
        inspection,
        sourceId: legacy.sourceId ?? ng?.id ?? legacy.recordId ?? inspection.id,
        recordId: legacy.recordId ?? inspection.id,
        createdAt: legacy.createdAt ?? inspection.updatedAt,
        readAt: resolvedAt ? legacy.readAt ?? resolvedAt : legacy.readAt,
        resolvedAt,
      }),
    );
  }

  const byEventKey = new Map<string, AppNotification>();
  for (const notification of normalized.sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  )) {
    const existing = byEventKey.get(notification.eventKey);
    if (!existing) {
      byEventKey.set(notification.eventKey, notification);
    } else if (
      (!existing.readAt && notification.readAt) ||
      (!existing.resolvedAt && notification.resolvedAt)
    ) {
      byEventKey.set(notification.eventKey, {
        ...existing,
        readAt: existing.readAt ?? notification.readAt,
        resolvedAt: existing.resolvedAt ?? notification.resolvedAt,
      });
    }
  }
  return Array.from(byEventKey.values()).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
}
