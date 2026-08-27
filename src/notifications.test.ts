import { describe, expect, it } from "vitest";
import { makeInspection } from "./data";
import {
  createWorkflowNotification,
  normalizeNotifications,
  notificationEventKey,
  resolveInspectionApprovalNotifications,
} from "./notifications";
import type { NgCase } from "./types";

describe("chuẩn hóa thông báo nghiệp vụ", () => {
  const inspection = makeInspection("MTR-001", "Operator", {
    id: "OP-001",
    code: "OP-2026-0001",
    poNumber: "PO-MTR-001",
    round: 2,
    status: "Submitted",
    signedAt: "2026-08-25T07:00:00.000Z",
    approverId: "SUP001",
  });

  it("tạo nội dung theo cùng thứ tự PO, Serial, phiếu và vòng", () => {
    const notification = createWorkflowNotification({
      type: "SupervisorConfirmationRequested",
      recipientId: "SUP001",
      inspection,
      createdAt: "2026-08-25T08:00:00.000Z",
    });

    expect(notification.eventKey).toBe(
      notificationEventKey(
        "SupervisorConfirmationRequested",
        inspection.id,
        "SUP001",
        2,
      ),
    );
    expect(notification.message).toBe(
      "PO-MTR-001 · MTR-001 · Phiếu OP-2026-0001 · R2 · Đã gửi, chờ Supervisor ký xác nhận",
    );
    expect(notification.severity).toBe("warning");
  });

  it("gộp thông báo NG cũ trùng nhau theo khóa sự kiện chuẩn", () => {
    const ngCases: NgCase[] = [
      {
        id: "NG-001",
        serial: inspection.serial,
        inspectionId: inspection.id,
        itemNos: [5],
        description: "Sai khác tại #5.",
        status: "Open",
        ownerId: "SUP001",
        createdAt: "2026-08-25T08:00:00.000Z",
      },
    ];
    const normalized = normalizeNotifications(
      [
        {
          id: "NOTI-NG-NG-001-SUP001",
          recipientId: "SUP001",
          type: "NgOpened",
          target: "ng",
          recordId: "NG-001",
          title: "NG cũ",
          message: "MTR-001",
          createdAt: "2026-08-25T08:00:00.000Z",
        },
        {
          id: "NOTI-NG-NG-001-SUP001-2",
          recipientId: "SUP001",
          type: "NgOpened",
          target: "ng",
          recordId: "NG-001",
          title: "NG cũ trùng",
          message: "MTR-001",
          createdAt: "2026-08-25T08:00:00.000Z",
          readAt: "2026-08-25T08:10:00.000Z",
        },
      ],
      [inspection],
      ngCases,
    );

    expect(normalized).toHaveLength(1);
    expect(normalized[0].readAt).toBe("2026-08-25T08:10:00.000Z");
    expect(normalized[0].type).toBe("NgOpened");
  });

  it("chỉ giữ thông báo quá hạn Supervisor từ dữ liệu cũ", () => {
    const normalized = normalizeNotifications(
      [
        {
          recipientId: "SUP001",
          type: "Overdue",
          target: "approval",
          recordId: inspection.id,
          createdAt: "2026-08-25T08:00:00.000Z",
        },
        {
          recipientId: "OP001",
          type: "Overdue",
          target: "inspection",
          recordId: inspection.id,
          createdAt: "2026-08-25T08:00:00.000Z",
        },
      ],
      [inspection],
      [],
    );

    expect(normalized.map((item) => item.type)).toEqual([
      "SupervisorConfirmationOverdue",
    ]);
  });

  it("loại toàn bộ thông báo nhắc bản nháp cũ", () => {
    const draft = makeInspection("DRAFT-OWNER-ONLY", "QA", {
      id: "QA-DRAFT-OWNER-ONLY",
      qaId: "QA001",
      approverId: "SUP001",
      status: "Draft",
    });
    const normalized = normalizeNotifications(
      [
        {
          recipientId: "SUP001",
          type: "InspectionDraftOverdue",
          recordId: draft.id,
        },
        {
          recipientId: "QA001",
          type: "InspectionDraftOverdue",
          recordId: draft.id,
        },
      ],
      [draft],
      [],
    );

    expect(normalized).toEqual([]);
  });

  it("đóng thông báo chờ ký và quá hạn khi Supervisor đã xác nhận", () => {
    const requested = createWorkflowNotification({
      type: "SupervisorConfirmationRequested",
      recipientId: "SUP001",
      inspection,
      recordId: inspection.id,
      createdAt: "2026-08-25T08:00:00.000Z",
    });
    const overdue = createWorkflowNotification({
      type: "SupervisorConfirmationOverdue",
      recipientId: "SUP001",
      inspection,
      recordId: inspection.id,
      createdAt: "2026-08-25T09:00:00.000Z",
    });
    const resolvedAt = "2026-08-25T10:00:00.000Z";

    const resolved = resolveInspectionApprovalNotifications(
      [requested, overdue],
      inspection.id,
      resolvedAt,
    );

    expect(resolved.every((item) => item.readAt === resolvedAt)).toBe(true);
    expect(resolved.every((item) => item.resolvedAt === resolvedAt)).toBe(true);
  });

  it("does not restore a Supervisor request for a voided inspection", () => {
    const voided = { ...inspection, status: "Voided" as const };
    const normalized = normalizeNotifications(
      [
        {
          recipientId: "SUP001",
          type: "SupervisorConfirmationRequested",
          recordId: voided.id,
          createdAt: "2026-08-25T08:00:00.000Z",
        },
      ],
      [voided],
      [],
    );

    expect(normalized).toEqual([]);
  });
});
