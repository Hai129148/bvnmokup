/* @refresh reset -- StoreProvider owns the shared application context. */
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { StoreContext, type StoreValue } from "./storeContext";
import {
  checklistItems,
  checklistTemplates,
  config as initialConfig,
  makeInspection,
  productionLines as initialProductionLines,
  seedInspections,
  seedNgCases,
  users as initialUsers,
  workShifts as initialWorkShifts,
} from "./data";
import {
  inspectionsFromDataverse,
  ngCasesFromDataverse,
  toDataverseSnapshot,
  type DataverseSnapshot,
} from "./dataverse";
import {
  createWorkflowNotification,
  resolveInspectionApprovalNotifications,
  normalizeNotifications,
} from "./notifications";
import {
  archiveRemovedEvidence,
  cancelDraftRecord,
  deriveOverdueNotifications,
  makeReinspectionDraft,
  voidInspectionRecord,
} from "./storeLogic";
import {
  activeAssignmentUserIds,
  attachLegacyOrderSessionLinks,
  authenticateInternalUser,
  buildNgDescription,
  canStartNextNgRound,
  compareInspections,
  findAssignedSupervisor,
  findInspectionCounterpart,
  getOperatorPoItemProgress,
  getQaSamplingProgress,
  hasActiveInspectionUniqueKey,
  hasCrossCheckNonConformity,
  inspectionPoItemKey,
  inspectionUniqueKey,
  isActiveDraftReservation,
  isQaSamplingEnabled,
  isSupervisorRole,
  normalizeBusinessValue,
  requiredSampleCount,
  tryReserveInspectionKey,
  validatePendingApprovalTransfer,
  validateInspectionOrderSession,
  validateResumedOrderSession,
  validateResults,
  validateTemplateForPublish,
} from "./domain";
import type {
  AppConfig,
  ApprovalAssignmentAudit,
  AppNotification,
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

type LegacyAppConfig = Partial<AppConfig> & {
  motorSamplingRate?: number;
  gearMotorSamplingRate?: number;
};

const mockSeedInspectionIds = new Set(seedInspections.map((item) => item.id));

function normalizeSamplingRule(
  rule: { enabled: boolean; rate: number },
): { enabled: boolean; rate: number } {
  const rate = Math.min(100, Math.max(0, Number(rule.rate) || 0));
  return {
    enabled: rule.enabled && rate > 0,
    rate: Math.max(1, rate),
  };
}

function normalizeConfig(value: LegacyAppConfig): AppConfig {
  return {
    // Fail và các điểm được cấu hình bắt buộc ảnh luôn cần
    // có khả năng lưu ít nhất một ảnh.
    maxPhotos: Math.max(1, value.maxPhotos ?? 6),
    maxOverallPhotos: Math.max(1, value.maxOverallPhotos ?? 3),
    templateVersion: value.templateVersion ?? "v1.2",
    approvalEscalationHours: value.approvalEscalationHours ?? 8,
    qaSamplingRules: {
      GearBox: normalizeSamplingRule(
        value.qaSamplingRules?.GearBox ?? { enabled: true, rate: 100 },
      ),
      Motor: normalizeSamplingRule(
        value.qaSamplingRules?.Motor ?? {
          enabled: true,
          rate: value.motorSamplingRate ?? 10,
        },
      ),
      GearMotor: normalizeSamplingRule(
        value.qaSamplingRules?.GearMotor ?? {
          enabled: false,
          rate: value.gearMotorSamplingRate ?? 100,
        },
      ),
    },
  };
}

type OrderLineInput = Pick<
  Inspection,
  "poNumber" | "partId" | "productType" | "poQuantity" | "partDescription" | "customer"
>;

/**
 * Production Order cho phép nhiều Part No., nhưng cùng một PO + Part No. phải
 * luôn mô tả cùng một dòng đơn hàng. Ràng buộc này phải nằm tại service layer,
 * không chỉ dựa vào form Canvas.
 */
function validateOrderLineConsistency(
  inspections: Inspection[],
  input: OrderLineInput,
  excludeInspectionId?: string,
): string | null {
  const reference = inspections.find(
    (item) =>
      item.id !== excludeInspectionId &&
      item.status !== "Cancelled" &&
      item.status !== "Voided" &&
      normalizeBusinessValue(item.poNumber) ===
        normalizeBusinessValue(input.poNumber) &&
      normalizeBusinessValue(item.partId) ===
        normalizeBusinessValue(input.partId),
  );
  if (!reference) return null;
  const sameText = (left: string, right: string) =>
    normalizeBusinessValue(left) === normalizeBusinessValue(right);
  if (reference.productType !== input.productType)
    return `Dòng đơn hàng ${input.poNumber} · ${input.partId} đã được ghi nhận cho loại ${reference.productType}.`;
  if (reference.poQuantity !== input.poQuantity)
    return `Quantity của dòng đơn hàng ${input.poNumber} · ${input.partId} đã được ghi nhận là ${reference.poQuantity}.`;
  if (!sameText(reference.partDescription, input.partDescription))
    return `Part description của dòng đơn hàng ${input.poNumber} · ${input.partId} phải thống nhất với phiếu trước.`;
  if (!sameText(reference.customer, input.customer))
    return `Customer của dòng đơn hàng ${input.poNumber} · ${input.partId} phải thống nhất với phiếu trước.`;
  return null;
}

function normalizeTemplates(items: ChecklistTemplate[]): ChecklistTemplate[] {
  return items.map((template) => ({
    ...template,
    name: template.name.replace(/\s+16\s+Point$/i, " Checklist"),
    status: template.status === "Retired" ? "Archived" : template.status,
    createdAt: template.createdAt ?? new Date().toISOString(),
    createdBy: template.createdBy ?? "ADM001",
    publishedAt:
      template.status === "Active"
        ? (template.publishedAt ?? template.createdAt ?? new Date().toISOString())
        : template.publishedAt,
    publishedBy:
      template.status === "Active"
        ? (template.publishedBy ?? template.createdBy ?? "ADM001")
        : template.publishedBy,
  }));
}

function normalizeChecklistItems(items: ChecklistItem[]): ChecklistItem[] {
  return items.map((item) => ({
    ...item,
    required: item.required ?? true,
    active: item.active ?? true,
  }));
}

function normalizeInspectionDraft(inspection: Inspection): Inspection {
  // Dữ liệu mockup cũ có thể còn mốc hết hạn. Từ phiên bản này,
  // mọi bản nháp được giữ cho tới khi chính người tạo hủy.
  const { reservationExpiresAt: _legacyReservationExpiresAt, ...clean } =
    inspection as Inspection & { reservationExpiresAt?: string };
  const normalized: Inspection = (clean.status as string) === "DraftExpired"
    ? { ...clean, status: "Draft" as Inspection["status"] }
    : clean;
  // Chỉ sửa dữ liệu fixture của mockup. Hồ sơ người dùng/Dataverse thật tuyệt đối
  // không được tự thêm bằng chứng vì sẽ làm sai dấu vết audit.
  if (
    mockSeedInspectionIds.has(normalized.id) &&
    normalized.signedAt &&
    !(normalized.overallPhotos?.length)
  ) {
    return {
      ...normalized,
      overallPhotos: [`mock-overall-${normalized.id}.jpg`],
    };
  }
  return normalized;
}

function normalizeUsers(items: User[]): User[] {
  const migrated = items.map((user) => ({
    ...user,
    role:
      (user.role as string) === "Supervisor"
        ? ("SupervisorOperator" as const)
        : user.role,
  }));
  const merged = [
    ...migrated,
    ...initialUsers.filter(
      (seed) =>
        (seed.role === "SupervisorOperator" || seed.role === "SupervisorQA") &&
        !migrated.some((user) => user.id === seed.id),
    ),
  ];
  const operatorSupervisorId = merged.find(
    (user) => user.role === "SupervisorOperator" && user.active,
  )?.id;
  const qaSupervisorId = merged.find(
    (user) => user.role === "SupervisorQA" && user.active,
  )?.id;
  return merged.map((user) => {
    const expectedSupervisorRole =
      user.role === "Operator"
        ? "SupervisorOperator"
        : user.role === "QA"
          ? "SupervisorQA"
          : undefined;
    const assigned = merged.find(
      (candidate) =>
        candidate.id === user.supervisorId &&
        candidate.role === expectedSupervisorRole &&
        candidate.active,
    );
    return {
      ...user,
      email: user.email ?? `${user.id.toLowerCase()}@bvn.local`,
      password: user.password ?? "demo",
      supervisorId: expectedSupervisorRole
        ? assigned?.id ??
          (expectedSupervisorRole === "SupervisorOperator"
            ? operatorSupervisorId
            : qaSupervisorId)
        : undefined,
    };
  });
}

function normalizeApproverAssignments(
  inspections: Inspection[],
  users: User[],
): Inspection[] {
  return inspections.map((inspection) => {
    if (inspection.approverId) return inspection;
    const inspectorId =
      inspection.kind === "Operator"
        ? inspection.operatorId
        : inspection.qaId;
    const supervisorId = users.find((user) => user.id === inspectorId)?.supervisorId;
    return supervisorId ? { ...inspection, approverId: supervisorId } : inspection;
  });
}

function normalizeProductionLines(
  items: ProductionLine[] | undefined,
  users: User[],
): ProductionLine[] {
  const normalized = (items?.length ? items : initialProductionLines).map(
    (item) => ({ ...item, active: item.active ?? true }),
  );
  const knownCodes = new Set(normalized.map((item) => item.code.toLowerCase()));
  for (const user of users) {
    if (!user.line || knownCodes.has(user.line.toLowerCase())) continue;
    normalized.push({
      id: `LINE-LEGACY-${user.line}`,
      code: user.line,
      name: user.line,
      description: "Dữ liệu được khôi phục từ phân công cũ",
      active: true,
    });
    knownCodes.add(user.line.toLowerCase());
  }
  return normalized;
}

function normalizeWorkShifts(
  items: WorkShift[] | undefined,
  users: User[],
): WorkShift[] {
  const normalized = (items?.length ? items : initialWorkShifts).map((item) => ({
    ...item,
    active: item.active ?? true,
  }));
  const knownCodes = new Set(normalized.map((item) => item.code.toLowerCase()));
  for (const user of users) {
    if (!user.shift || knownCodes.has(user.shift.toLowerCase())) continue;
    normalized.push({
      id: `SHIFT-LEGACY-${user.shift}`,
      code: user.shift,
      name: user.shift,
      startTime: "00:00",
      endTime: "00:00",
      active: true,
    });
    knownCodes.add(user.shift.toLowerCase());
  }
  return normalized;
}

function deriveInitialNotifications(
  inspections: Inspection[],
  ngCases: NgCase[],
): AppNotification[] {
  const notifications: AppNotification[] = [];
  for (const inspection of inspections) {
    if (
      inspection.signedAt &&
      inspection.approverId &&
      !inspection.supervisorSignedAt &&
      !["Cancelled", "Voided", "ShipmentOK"].includes(inspection.status)
    ) {
      notifications.push(createWorkflowNotification({
        type: "SupervisorConfirmationRequested",
        recipientId: inspection.approverId,
        inspection,
        recordId: inspection.id,
        createdAt: inspection.updatedAt,
      }));
    }
  }
  for (const ng of ngCases.filter((item) => item.status === "Open")) {
    const qa = inspections.find(
      (item) => item.id === (ng.qaInspectionId ?? ng.inspectionId),
    );
    if (!qa) continue;
    const operator = inspections.find(
      (item) => item.id === (ng.operatorInspectionId ?? qa?.linkedId),
    );
    const recipients = new Set(
      [
        operator?.operatorId,
        qa?.qaId,
        operator?.approverId,
        qa?.approverId,
      ].filter(Boolean) as string[],
    );
    for (const recipientId of recipients) {
      notifications.push(createWorkflowNotification({
        type: "NgOpened",
        recipientId,
        inspection: qa,
        sourceId: ng.id,
        recordId: ng.id,
        createdAt: ng.createdAt,
        detail: ng.description,
      }));
    }
  }
  return notifications.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

const STORAGE = "bvn-checklist-dataverse-v4-separated-supervisors-order-sessions";
const SESSION_USER = "bvn-checklist-current-user";

interface Persisted {
  inspections: Inspection[];
  ngCases: NgCase[];
  checklistItems: ChecklistItem[];
  checklistTemplates: ChecklistTemplate[];
  config: AppConfig;
  users: User[];
  productionLines: ProductionLine[];
  workShifts: WorkShift[];
  notifications: AppNotification[];
  orderSessions: OrderWorkSession[];
  approvalAudits: ApprovalAssignmentAudit[];
}

function orderSessionKey(input: {
  userId: string;
  role: "Operator" | "QA";
  productType: Inspection["productType"];
  poNumber: string;
  partId: string;
}): string {
  return [
    input.userId,
    input.role,
    input.productType,
    normalizeBusinessValue(input.poNumber),
    normalizeBusinessValue(input.partId),
  ].join("|");
}

function sessionInspectorId(inspection: Inspection): string {
  return inspection.kind === "QA"
    ? inspection.qaId ?? inspection.signedBy ?? ""
    : inspection.operatorId;
}

function upsertOrderSession(
  sessions: OrderWorkSession[],
  inspection: Inspection,
  eventAt: string,
  config: AppConfig,
  templates: ChecklistTemplate[] = [],
  status: OrderWorkSession["status"] = "Active",
): OrderWorkSession[] {
  const userId = sessionInspectorId(inspection);
  if (!userId || inspection.round !== 1) return sessions;
  const key = orderSessionKey({
    userId,
    role: inspection.kind,
    productType: inspection.productType,
    poNumber: inspection.poNumber,
    partId: inspection.partId,
  });
  const existing = inspection.orderSessionId
    ? sessions.find(
        (session) =>
          session.id === inspection.orderSessionId &&
          session.userId === userId &&
          session.role === inspection.kind,
      )
    : sessions.find((session) => orderSessionKey(session) === key);
  const next: OrderWorkSession = {
    id: inspection.orderSessionId ?? existing?.id ?? `OWS-${crypto.randomUUID()}`,
    userId,
    role: inspection.kind,
    productType: inspection.productType,
    poNumber: inspection.poNumber,
    poQuantity: inspection.poQuantity,
    partId: inspection.partId,
    partDescription: inspection.partDescription,
    customer: inspection.customer,
    templateId: inspection.templateId,
    templateVersion:
      existing?.templateVersion ??
      templates.find((template) => template.id === inspection.templateId)?.version,
    qaSamplingRate:
      existing?.qaSamplingRate ??
      (inspection.kind === "QA"
        ? config.qaSamplingRules[inspection.productType].rate
        : undefined),
    qaTarget:
      existing?.qaTarget ??
      (inspection.kind === "QA"
        ? requiredSampleCount(inspection.productType, inspection.poQuantity, config)
        : undefined),
    status,
    createdAt: existing?.createdAt ?? eventAt,
    updatedAt: eventAt,
  };
  return [
    next,
    ...sessions
      .filter((session) => session.id !== existing?.id)
      .map((session) =>
        session.userId === userId &&
        session.role === inspection.kind &&
        session.status === "Active"
          ? { ...session, status: "Paused" as const }
          : session,
      ),
  ];
}

function refreshOrderSessionProgress(
  sessions: OrderWorkSession[],
  inspections: Inspection[],
  inspection: Inspection,
  config: AppConfig,
  eventAt: string,
): OrderWorkSession[] {
  const userId = sessionInspectorId(inspection);
  if (!userId || inspection.round !== 1) return sessions;
  const progress =
    inspection.kind === "Operator"
      ? getOperatorPoItemProgress(
          inspections,
          inspection.poNumber,
          inspection.partId,
          inspection.poQuantity,
        )
      : getQaSamplingProgress(
          inspections,
          inspection.poNumber,
          inspection.partId,
          inspection.productType,
          inspection.poQuantity,
          config,
        );
  const existing = inspection.orderSessionId
    ? sessions.find(
        (session) =>
          session.id === inspection.orderSessionId &&
          session.userId === userId &&
          session.role === inspection.kind,
      )
    : sessions.find(
        (session) =>
          orderSessionKey(session) ===
          orderSessionKey({
            userId,
            role: inspection.kind,
            productType: inspection.productType,
            poNumber: inspection.poNumber,
            partId: inspection.partId,
          }),
      );
  const target = existing?.qaTarget ?? progress.target;
  return upsertOrderSession(
    sessions,
    inspection,
    eventAt,
    config,
    [],
    progress.completed >= target ? "Completed" : "Active",
  );
}

function deriveOrderSessions(
  inspections: Inspection[],
  config: AppConfig,
): OrderWorkSession[] {
  let sessions: OrderWorkSession[] = [];
  const latestFirst = [...inspections]
    .filter(
      (inspection) =>
        inspection.round === 1 &&
        inspection.status !== "Cancelled" &&
        inspection.status !== "Voided",
    )
    .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
  for (const inspection of latestFirst) {
    sessions = refreshOrderSessionProgress(
      sessions,
      inspections,
      inspection,
      config,
      inspection.updatedAt,
    );
  }
  return sessions;
}

function reconcileSubmittedPair(
  old: Persisted,
  operator: Inspection,
  qa: Inspection,
  eventAt: string,
): Persisted {
  const operatorSupervisorId =
    operator.approverId ??
    findAssignedSupervisor(old.users, operator.operatorId)?.id;
  const qaSupervisorId =
    qa.approverId ??
    findAssignedSupervisor(old.users, qa.qaId ?? qa.signedBy ?? "")?.id;
  if (!operatorSupervisorId || !qaSupervisorId) return old;
  const linkedQa: Inspection = {
    ...qa,
    linkedId: operator.id,
    operatorId: operator.operatorId,
    approverId: qaSupervisorId,
    updatedAt: eventAt,
  };
  // Lần đối chiếu diễn ra khi đủ hai phiếu ký gửi, không phải lúc Supervisor ký.
  // Khi một Supervisor ký sau đó, mốc đối chiếu cũ vẫn phải bất biến để audit.
  const crossCheckedAt =
    operator.crossCheckedAt ?? qa.crossCheckedAt ?? eventAt;
  const mismatches = compareInspections(operator, linkedQa);
  const failedNos = Array.from(
    new Set(
      [operator, linkedQa].flatMap((inspection) =>
        inspection.results
          .filter((result) => result.value === "Fail")
          .map((result) => result.itemNo),
      ),
    ),
  );
  const ngItemNos = Array.from(new Set([...mismatches, ...failedNos])).sort(
    (a, b) => a - b,
  );
  // Khác template/số điểm là sai đối chiếu cấu trúc, ngay cả khi các điểm
  // trùng tên tình cờ đều Pass. Không được diễn giải sai thành ProductFail.
  const hasComparisonMismatch =
    mismatches.length > 0 ||
    operator.templateId !== linkedQa.templateId ||
    operator.results.length !== linkedQa.results.length;
  const hasNg = hasCrossCheckNonConformity(operator, linkedQa);
  const hasBothSupervisorSignatures = Boolean(
    operator.supervisorSignedAt && linkedQa.supervisorSignedAt,
  );
  const status: Inspection["status"] = hasBothSupervisorSignatures
    ? hasNg
      ? "CrossCheckFailed"
      : "ShipmentOK"
    : "PendingSupervisorConfirmation";
  const sourceNg = linkedQa.reinspectionOf
    ? old.ngCases.find(
        (item) =>
          item.inspectionId === linkedQa.reinspectionOf &&
          item.status !== "Resolved",
      )
    : undefined;
  const currentRoundNg = old.ngCases.find(
    (item) =>
      item.status !== "Resolved" &&
      (item.inspectionId === linkedQa.id || item.qaInspectionId === linkedQa.id),
  );
  const activeNg = sourceNg ?? currentRoundNg;
  const ngId =
    activeNg?.id ??
    `NG-${new Date().getFullYear()}-${String(old.ngCases.length + 13).padStart(4, "0")}`;
  const nextOperator: Inspection = {
    ...operator,
    status,
    approverId: operatorSupervisorId,
    crossCheckedAt,
    updatedAt: eventAt,
  };
  const nextQa: Inspection = {
    ...linkedQa,
    status,
    crossCheckedAt,
  };
  const duplicate = old.ngCases.some(
    (item) => item.inspectionId === linkedQa.id && item.status !== "Resolved",
  );
  const ngDescription = buildNgDescription(
    operator,
    linkedQa,
    old.checklistItems,
  );
  const nextNgCases = hasNg
    ? activeNg
      ? old.ngCases.map((item) =>
          item.id === activeNg.id
            ? {
                ...item,
                inspectionId: linkedQa.id,
                poNumber: linkedQa.poNumber,
                operatorInspectionId: operator.id,
                qaInspectionId: linkedQa.id,
                round: linkedQa.round,
                reason:
                  hasComparisonMismatch && failedNos.length
                    ? "Both" as const
                    : hasComparisonMismatch
                      ? "Mismatch" as const
                      : "Fail" as const,
                comparisonOutcome:
                  hasComparisonMismatch && failedNos.length
                    ? "MismatchAndFail" as const
                    : hasComparisonMismatch
                      ? "Mismatch" as const
                      : "ProductFail" as const,
                itemNos: ngItemNos,
                description:
                  linkedQa.round > 1
                    ? `Tái kiểm R${linkedQa.round}: ${ngDescription}`
                    : ngDescription,
                ownerId: operatorSupervisorId,
                // Mỗi vòng tái kiểm phải chờ lại đủ hai chữ ký Supervisor.
                status: hasBothSupervisorSignatures
                  ? "Open" as const
                  : "PendingSignatures" as const,
              }
            : item,
        )
      : duplicate
        ? old.ngCases
        : [
            {
              id: ngId,
              poNumber: linkedQa.poNumber,
              serial: linkedQa.serial,
              inspectionId: linkedQa.id,
              operatorInspectionId: operator.id,
              qaInspectionId: linkedQa.id,
              round: linkedQa.round,
              reason:
                hasComparisonMismatch && failedNos.length
                  ? "Both" as const
                  : hasComparisonMismatch
                    ? "Mismatch" as const
                    : "Fail" as const,
              comparisonOutcome:
                hasComparisonMismatch && failedNos.length
                  ? "MismatchAndFail" as const
                  : hasComparisonMismatch
                    ? "Mismatch" as const
                    : "ProductFail" as const,
              itemNos: ngItemNos,
              description: ngDescription,
              status: hasBothSupervisorSignatures
                ? "Open" as const
                : "PendingSignatures" as const,
              ownerId: operatorSupervisorId,
              createdAt: eventAt,
            },
            ...old.ngCases,
          ]
    : activeNg && status === "ShipmentOK"
      ? old.ngCases.map((item) =>
          item.id === activeNg.id
            ? {
                ...item,
                status: "Resolved" as const,
                resolvedAt: eventAt,
                resolvedRound: linkedQa.round,
                resolutionOperatorInspectionId: operator.id,
                resolutionQaInspectionId: linkedQa.id,
              }
            : item,
        )
      : activeNg && linkedQa.round > 1
        ? old.ngCases.map((item) =>
            item.id === activeNg.id
              ? {
                  ...item,
                  inspectionId: linkedQa.id,
                  poNumber: linkedQa.poNumber,
                  operatorInspectionId: operator.id,
                  qaInspectionId: linkedQa.id,
                  round: linkedQa.round,
                  status: "PendingSignatures" as const,
                }
              : item,
          )
        : old.ngCases;
  const notifications: AppNotification[] = hasNg && hasBothSupervisorSignatures
    ? Array.from(
        new Set([
          operator.operatorId,
          linkedQa.qaId ?? linkedQa.signedBy ?? "",
          operatorSupervisorId,
          qaSupervisorId,
        ]),
      )
        .filter(Boolean)
        .map((recipientId) =>
          createWorkflowNotification({
            type: "NgOpened",
            recipientId,
            inspection: linkedQa,
            sourceId: ngId,
            recordId: ngId,
            createdAt: eventAt,
            detail:
              linkedQa.round > 1
                ? `Tái kiểm R${linkedQa.round}: ${ngDescription}`
                : ngDescription,
          }),
        )
    : [];
  const nextInspections = old.inspections.map((item) =>
    item.id === operator.id
      ? nextOperator
      : item.id === linkedQa.id
        ? nextQa
        : item,
  );
  const nextOrderSessions = refreshOrderSessionProgress(
    refreshOrderSessionProgress(
      old.orderSessions,
      nextInspections,
      nextOperator,
      old.config,
      eventAt,
    ),
    nextInspections,
    nextQa,
    old.config,
    eventAt,
  );
  return {
    ...old,
    inspections: nextInspections,
    ngCases: nextNgCases,
    orderSessions: nextOrderSessions,
    notifications: [
      ...notifications.filter(
        (notification) =>
          !old.notifications.some(
            (item) => item.eventKey === notification.eventKey,
          ),
      ),
      ...old.notifications,
    ].slice(0, 200),
  };
}

function refreshOpenNgDescriptions(
  ngCases: NgCase[],
  inspections: Inspection[],
  items: ChecklistItem[],
): NgCase[] {
  return ngCases.map((ng) => {
    if (ng.status !== "Open") return ng;
    const inspection = inspections.find(
      (item) => item.id === (ng.qaInspectionId ?? ng.inspectionId),
    );
    if (!inspection) return ng;
    const counterpart = inspections.find(
      (item) => item.id === ng.operatorInspectionId,
    ) ?? findInspectionCounterpart(inspections, inspection);
    if (!counterpart) return ng;
    const operator =
      inspection.kind === "Operator" ? inspection : counterpart;
    const qa = inspection.kind === "QA" ? inspection : counterpart;
    if (operator.kind !== "Operator" || qa.kind !== "QA") return ng;
    return {
      ...ng,
      description: buildNgDescription(operator, qa, items),
    };
  });
}

function initialState(): Persisted {
  try {
    const raw = localStorage.getItem(STORAGE);
    if (raw) {
      const snapshot = JSON.parse(raw) as DataverseSnapshot;
      if (snapshot.schemaVersion === 2) {
        const hasTemplateData = Boolean(snapshot.bvn_checklisttemplate?.length);
        const storedInspections = inspectionsFromDataverse(snapshot).map(
          (inspection) =>
            hasTemplateData
              ? inspection
              : {
                  ...inspection,
                  templateId:
                    inspection.productType === "Motor"
                      ? "TPL-MOTOR-V12"
                      : inspection.productType === "GearMotor"
                        ? "TPL-GEARMOTOR-V12"
                        : "TPL-GEARBOX-V12",
                },
        );
        const restoredInspections = [
          ...storedInspections,
          ...seedInspections.filter(
            (seed) =>
              !storedInspections.some((current) => current.id === seed.id),
          ),
        ];
        const restoredUsers = normalizeUsers(snapshot.bvn_userprofile);
        const restoredConfig = normalizeConfig(snapshot.bvn_appconfig);
        const routedInspections = normalizeApproverAssignments(
          restoredInspections,
          restoredUsers,
        ).map(normalizeInspectionDraft);
        const restoredOrderSessions =
          snapshot.bvn_orderworksession?.length
            ? snapshot.bvn_orderworksession
            : deriveOrderSessions(routedInspections, restoredConfig);
        const linkedInspections = attachLegacyOrderSessionLinks(
          routedInspections,
          restoredOrderSessions,
        );
        const restoredChecklistItems = hasTemplateData
          ? normalizeChecklistItems(snapshot.bvn_checklistitem)
          : normalizeChecklistItems(checklistItems);
        const storedNgCases = ngCasesFromDataverse(snapshot);
        const restoredNgCases = refreshOpenNgDescriptions(
          [
            ...storedNgCases,
            ...seedNgCases.filter(
              (seed) => !storedNgCases.some((current) => current.id === seed.id),
            ),
          ].map((ng) => ({
            ...ng,
            ownerId:
              linkedInspections.find((item) => item.id === ng.inspectionId)
                ?.approverId ?? ng.ownerId,
          })),
          linkedInspections,
          restoredChecklistItems,
        );
        const storedNotifications = snapshot.bvn_notification ?? [];
        const derivedNotifications = deriveInitialNotifications(
          linkedInspections,
          restoredNgCases,
        );
        const restoredNotifications = normalizeNotifications(
          [...storedNotifications, ...derivedNotifications],
          linkedInspections,
          restoredNgCases,
        );
        return {
          inspections: linkedInspections,
          ngCases: restoredNgCases,
          checklistItems: restoredChecklistItems,
          checklistTemplates:
            hasTemplateData
              ? normalizeTemplates(snapshot.bvn_checklisttemplate!)
              : normalizeTemplates(checklistTemplates),
          config: restoredConfig,
          users: restoredUsers,
          productionLines: normalizeProductionLines(
            snapshot.bvn_line,
            restoredUsers,
          ),
          workShifts: normalizeWorkShifts(snapshot.bvn_shift, restoredUsers),
          notifications: restoredNotifications,
          approvalAudits: snapshot.bvn_approvalassignmentaudit ?? [],
          orderSessions: restoredOrderSessions,
        };
      }
    }
  } catch {
    /* use seed data */
  }
  const fallbackConfig = normalizeConfig(initialConfig);
  const fallbackInspections = seedInspections.map((inspection) =>
    normalizeInspectionDraft(inspection),
  );
  const fallbackSessions = deriveOrderSessions(fallbackInspections, fallbackConfig);
  const linkedFallbackInspections = attachLegacyOrderSessionLinks(
    fallbackInspections,
    fallbackSessions,
  );
  return {
    inspections: linkedFallbackInspections,
    ngCases: seedNgCases,
    checklistItems: normalizeChecklistItems(checklistItems),
    checklistTemplates: normalizeTemplates(checklistTemplates),
    config: fallbackConfig,
    users: normalizeUsers(initialUsers),
    productionLines: initialProductionLines,
    workShifts: initialWorkShifts,
    notifications: deriveInitialNotifications(linkedFallbackInspections, seedNgCases),
    approvalAudits: [],
    orderSessions: fallbackSessions,
  };
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Persisted>(initialState);
  const [persistenceError, setPersistenceError] = useState<string | null>(null);
  const activeInspectionKeysRef = useRef(
    new Set(
      state.inspections
        .filter((inspection) => inspection.status !== "Cancelled" && inspection.status !== "Voided")
        .map(inspectionUniqueKey),
    ),
  );
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    const userId = sessionStorage.getItem(SESSION_USER);
    return userId
      ? state.users.find((user) => user.id === userId && user.active) ?? null
      : null;
  });
  useEffect(() => {
    activeInspectionKeysRef.current = new Set(
      state.inspections
        .filter((inspection) => inspection.status !== "Cancelled" && inspection.status !== "Voided")
        .map(inspectionUniqueKey),
    );
  }, [state.inspections]);
  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE,
        JSON.stringify(toDataverseSnapshot(state)),
      );
      setPersistenceError(null);
    } catch (error) {
      // Ảnh trong bản mockup được lưu cục bộ. Không để lỗi quota làm sập toàn bộ UI;
      // bản triển khai thật sẽ lưu file vào Dataverse thay vì nhúng Base64 vào bản ghi.
      console.error("Không thể lưu dữ liệu mockup vào trình duyệt.", error);
      setPersistenceError(
        "Không thể lưu bản nháp hoặc ảnh vào trình duyệt. Hãy giảm số lượng ảnh và thử lưu lại trước khi rời màn hình.",
      );
    }
  }, [state]);
  useEffect(() => {
    const overdue = deriveOverdueNotifications(
      state.inspections,
      state.config,
    );
    if (!overdue.length) return;
    setState((old) => {
      const missing = overdue.filter(
        (item) =>
          !old.notifications.some(
            (current) => current.eventKey === item.eventKey,
          ),
      );
      return missing.length
        ? {
            ...old,
            notifications: [...missing, ...old.notifications].slice(0, 200),
          }
        : old;
    });
  }, [
    state.inspections,
    state.config.approvalEscalationHours,
  ]);
  const activityMessage = (_message: string) => undefined;
  const notify = activityMessage;
  const pushNotifications = (items: AppNotification[]) =>
    setState((old) => ({
      ...old,
      notifications: [
        ...items.filter(
          (item) =>
            !old.notifications.some(
              (current) => current.eventKey === item.eventKey,
            ),
        ),
        ...old.notifications,
      ].slice(0, 200),
    }));

  const value = useMemo<StoreValue>(
    () => ({
      currentUser,
      persistenceError,
      users: state.users,
      productionLines: state.productionLines,
      workShifts: state.workShifts,
      inspections: state.inspections,
      ngCases: state.ngCases,
      checklistItems: state.checklistItems,
      checklistTemplates: state.checklistTemplates,
      config: state.config,
      notifications: currentUser
        ? state.notifications.filter(
            (item) => item.recipientId === currentUser.id,
          )
        : [],
      orderSessions: currentUser
        ? state.orderSessions.filter(
            (session) => session.userId === currentUser.id,
          )
        : [],
      approvalAudits: state.approvalAudits,
      markNotificationRead: (id) =>
        setState((old) => ({
          ...old,
          notifications: old.notifications.map((item) =>
            item.id === id && item.recipientId === currentUser?.id
              ? { ...item, readAt: item.readAt ?? new Date().toISOString() }
              : item,
          ),
        })),
      markAllNotificationsRead: () => {
        const readAt = new Date().toISOString();
        setState((old) => ({
          ...old,
          notifications: old.notifications.map((item) =>
            item.recipientId === currentUser?.id && !item.readAt
              ? { ...item, readAt }
              : item,
          ),
        }));
      },
      login: (id, password) => {
        const result = authenticateInternalUser(state.users, id, password);
        if (!result.user) return result.error ?? "Không thể đăng nhập.";
        setCurrentUser(result.user);
        sessionStorage.setItem(SESSION_USER, result.user.id);
        return null;
      },
      logout: () => {
        sessionStorage.removeItem(SESSION_USER);
        setCurrentUser(null);
      },
      saveInspection: (inspection) => {
        const stored = state.inspections.find((item) => item.id === inspection.id);
        if (!stored || stored.status !== "Draft")
          return "Bản nháp không còn khả dụng để lưu.";
        const expectedRole = stored.kind === "QA" ? "QA" : "Operator";
        if (currentUser?.role !== expectedRole)
          return "Vai trò hiện tại không được phép lưu bản nháp này.";
        const ownerId = stored.kind === "QA" ? stored.qaId : stored.operatorId;
        if (!currentUser || ownerId !== currentUser.id)
          return "Chỉ người tạo phiếu mới được lưu bản nháp này.";
        const sessionError = validateInspectionOrderSession(
          inspection,
          state.orderSessions,
        );
        if (sessionError) return sessionError;
        const lineError = validateOrderLineConsistency(
          state.inspections,
          inspection,
          inspection.id,
        );
        if (lineError) return lineError;
        setState((old) => {
          const updatedAt = new Date().toISOString();
          return {
            ...old,
            inspections: old.inspections.map((item) =>
              item.id === inspection.id
                ? item.status !== "Draft"
                  ? item
                  : {
                    ...inspection,
                    inactiveEvidence: archiveRemovedEvidence(
                      item,
                      inspection,
                      updatedAt,
                    ),
                    updatedAt,
                  }
                : item,
            ),
          };
        });
        return null;
      },
      cancelDraft: (inspectionId, reason = "Người dùng hủy bản nháp") => {
        const inspection = state.inspections.find((item) => item.id === inspectionId);
        if (!inspection) return "Không tìm thấy bản nháp.";
        const ownerId = inspection.kind === "Operator" ? inspection.operatorId : inspection.qaId;
        if (!currentUser || ownerId !== currentUser.id)
          return "Bạn không phải người tạo bản nháp này.";
        if (inspection.status !== "Draft")
          return "Chỉ bản nháp mới có thể hủy.";
        const cancelledAt = new Date().toISOString();
        activeInspectionKeysRef.current.delete(inspectionUniqueKey(inspection));
        setState((old) => {
          const inspections = old.inspections.map((item) =>
            item.id === inspectionId
              ? cancelDraftRecord(item, currentUser.id, reason, cancelledAt)
              : item,
          );
          return {
            ...old,
            inspections,
            orderSessions: refreshOrderSessionProgress(
              old.orderSessions, inspections, inspection, old.config, cancelledAt,
            ),
          };
        });
        return null;
      },
      voidInspection: (inspectionId, reason) => {
        const inspection = state.inspections.find((item) => item.id === inspectionId);
        if (!inspection) return "Khong tim thay phieu.";
        const ownerId = inspection.kind === "Operator" ? inspection.operatorId : inspection.qaId;
        if (!currentUser || ownerId !== currentUser.id)
          return "Chi nguoi thuc hien phieu moi duoc vo hieu hoa.";
        if (!reason.trim()) return "Can neu ly do vo hieu hoa phieu.";
        if (["Draft", "Cancelled", "Voided", "ShipmentOK"].includes(inspection.status))
          return "Trang thai phieu nay khong the vo hieu hoa.";
        const counterpart = findInspectionCounterpart(state.inspections, inspection);
        if (inspection.supervisorSignedAt || counterpart?.supervisorSignedAt)
          return "Khong the vo hieu hoa sau khi mot trong hai Supervisor da ky.";
        const voidedAt = new Date().toISOString();
        activeInspectionKeysRef.current.delete(inspectionUniqueKey(inspection));
        setState((old) => {
          const inspections = old.inspections.map((item) =>
            item.id === inspectionId
              ? voidInspectionRecord(item, currentUser.id, reason.trim(), voidedAt)
              : item,
          );
          return {
            ...old,
            inspections,
            ngCases: old.ngCases.filter(
              (ng) => ng.status !== "PendingSignatures" ||
                ![ng.inspectionId, ng.operatorInspectionId, ng.qaInspectionId].includes(inspectionId),
            ),
            notifications: old.notifications.map((notification) =>
              notification.recordId === inspectionId && !notification.resolvedAt
                ? { ...notification, resolvedAt: voidedAt, readAt: notification.readAt ?? voidedAt }
                : notification,
            ),
            orderSessions: refreshOrderSessionProgress(
              old.orderSessions, inspections, inspection, old.config, voidedAt,
            ),
          };
        });
        notify(`${inspection.code} da duoc vo hieu hoa; du lieu cu duoc giu de truy vet.`);
        return null;
      },
      submitInspection: (inspection, signer) => {
        if (persistenceError)
          return "Dữ liệu hoặc ảnh chưa được lưu an toàn. Không thể ký gửi lúc này.";
        const storedInspection = state.inspections.find((item) => item.id === inspection.id);
        if (!storedInspection || storedInspection.status !== "Draft")
          return "Bản nháp đã bị hủy hoặc không còn khả dụng. Hãy mở lại phiếu trước khi gửi.";
        if (
          !currentUser ||
          currentUser.id !== signer ||
          currentUser.role !== "Operator" ||
          storedInspection.kind !== "Operator" ||
          storedInspection.operatorId !== currentUser.id
        )
          return "Chỉ đúng Operator tạo phiếu mới có thể ký và gửi phiếu này.";
        const sessionError = validateInspectionOrderSession(
          inspection,
          state.orderSessions,
        );
        if (sessionError) return sessionError;
        const duplicate = state.inspections.find(
          (item) =>
            item.id !== inspection.id &&
            item.status !== "Cancelled" &&
            item.status !== "Voided" &&
            inspectionUniqueKey(item) === inspectionUniqueKey(inspection),
        );
        if (duplicate)
          return `Sản phẩm đã có phiếu Operator R${inspection.round} trong Production Order này.`;
        if (inspection.round === 1) {
          const completedSerials = new Set(
            state.inspections
              .filter(
                (item) =>
                  item.id !== inspection.id &&
                  item.kind === "Operator" &&
                  item.round === 1 &&
                  Boolean(item.signedAt) &&
                  inspectionPoItemKey(item) === inspectionPoItemKey(inspection),
              )
              .map((item) => normalizeBusinessValue(item.serial)),
          );
          if (completedSerials.size >= inspection.poQuantity)
            return `Dòng hàng ${inspection.poNumber} · ${inspection.partId} đã đủ ${inspection.poQuantity} sản phẩm Operator.`;
        }
        const inspectionItems = state.checklistItems.filter(
          (item) =>
            item.templateId === inspection.templateId && item.active !== false,
        );
        const errors = validateResults(
          inspection.results,
          inspectionItems,
          state.config.maxPhotos,
          inspection.overallPhotos,
          state.config.maxOverallPhotos,
        );
        if (errors.length) return errors[0];
        if (!inspection.operatorSignatureData)
          return "Operator chưa ký xác nhận.";
        const supervisor = findAssignedSupervisor(
          state.users,
          inspection.operatorId,
        );
        if (!supervisor)
          return `Operator ${inspection.operatorId} chưa được gán Supervisor đang hoạt động.`;
        const eventAt = new Date().toISOString();
        const signedOperator: Inspection = {
          ...inspection,
          inactiveEvidence: archiveRemovedEvidence(
            storedInspection,
            inspection,
            eventAt,
          ),
          status: "Submitted",
          signedBy: signer,
          signedAt: eventAt,
          approverId: supervisor.id,
          updatedAt: eventAt,
        };
        const qa = findInspectionCounterpart(state.inspections, signedOperator);
        if (qa?.kind === "QA" && qa.signedAt) {
          setState((old) =>
            reconcileSubmittedPair(old, signedOperator, qa, eventAt),
          );
        } else {
          setState((old) => {
            const inspections = old.inspections.map((item) =>
              item.id === inspection.id ? signedOperator : item,
            );
            return {
              ...old,
              inspections,
              orderSessions: refreshOrderSessionProgress(
                old.orderSessions,
                inspections,
                signedOperator,
                old.config,
                eventAt,
              ),
            };
          });
        }
        pushNotifications([
          createWorkflowNotification({
            type: "SupervisorConfirmationRequested",
            recipientId: supervisor.id,
            inspection: signedOperator,
            recordId: signedOperator.id,
            createdAt: eventAt,
          }),
        ]);
        notify(`${inspection.code} đã được ký và gửi.`);
        return null;
      },
      createInspection: (data) => {
        if (currentUser?.role !== "Operator")
          throw new Error("Chỉ Operator được tạo phiếu kiểm tra Operator.");
        const resumedSession = data.orderSessionId
          ? state.orderSessions.find(
              (session) =>
                session.id === data.orderSessionId &&
                session.userId === currentUser?.id &&
                session.role === "Operator",
            )
          : undefined;
        if (data.orderSessionId && !resumedSession)
          throw new Error("Không tìm thấy phiên đơn hàng Operator đang tiếp tục.");
        if (resumedSession) {
          const sessionError = validateResumedOrderSession(resumedSession, data);
          if (sessionError) throw new Error(sessionError);
        }
        const lineError = validateOrderLineConsistency(state.inspections, data);
        if (lineError) throw new Error(lineError);
        const counterpart = state.inspections.find(
          (item) =>
            item.kind === "QA" &&
            item.round === 1 &&
            item.status !== "Cancelled" &&
            item.status !== "Voided" &&
            normalizeBusinessValue(item.poNumber) === normalizeBusinessValue(data.poNumber) &&
            normalizeBusinessValue(item.serial) === normalizeBusinessValue(data.serial),
        );
        if (counterpart) {
          if (counterpart.productType !== data.productType)
            throw new Error(
              `Phiếu QA đối ứng đã giữ loại sản phẩm ${counterpart.productType}.`,
            );
          if (normalizeBusinessValue(counterpart.partId) !== normalizeBusinessValue(data.partId))
            throw new Error(
              `Phiếu QA đối ứng đã giữ Part No. ${counterpart.partId}.`,
            );
          if (
            resumedSession &&
            counterpart.templateId !== resumedSession.templateId
          )
            throw new Error(
              "Checklist của phiếu QA đối ứng không khớp với snapshot của phiên đơn hàng này.",
            );
        }
        const progress = getOperatorPoItemProgress(
          state.inspections,
          data.poNumber,
          data.partId,
          data.poQuantity,
        );
        if (progress.reserved >= progress.target)
          throw new Error(
            `Dòng hàng ${data.poNumber} · ${data.partId} đã giữ đủ ${progress.target} sản phẩm Operator.`,
          );
        const template = counterpart
          ? state.checklistTemplates.find((item) => item.id === counterpart.templateId)
          : data.templateId
            ? state.checklistTemplates.find(
                (item) => item.id === data.templateId && item.productType === data.productType,
              )
          : state.checklistTemplates.find(
              (item) =>
                item.productType === data.productType && item.status === "Active",
            );
        if (!template)
          throw new Error(`Không có template Active cho ${data.productType}.`);
        const templateItems = state.checklistItems.filter(
          (item) => item.templateId === template.id && item.active !== false,
        );
        const activeSession = state.orderSessions.find(
          (session) =>
            session.userId === currentUser?.id &&
            session.role === "Operator" &&
            ["Active", "Paused"].includes(session.status) &&
            session.productType === data.productType &&
            normalizeBusinessValue(session.poNumber) === normalizeBusinessValue(data.poNumber) &&
            normalizeBusinessValue(session.partId) === normalizeBusinessValue(data.partId),
        );
        const uniqueCandidate = {
          poNumber: data.poNumber,
          serial: data.serial,
          kind: "Operator",
          round: 1,
        } as const;
        if (hasActiveInspectionUniqueKey(state.inspections, uniqueCandidate))
          throw new Error(
            "Serial này đã có phiếu Operator R1 trong Production Order. Hãy mở lại phiếu đang có hoặc dùng serial khác.",
          );
        if (!tryReserveInspectionKey(activeInspectionKeysRef.current, uniqueCandidate))
          throw new Error(
            "Xung đột tạo phiếu: Serial này đã có phiếu Operator R1 trong Production Order. Hãy tải lại dữ liệu.",
          );
        const inspection = makeInspection(
          data.serial,
          "Operator",
          {
            ...data,
            operatorId: currentUser.id,
            templateId: template.id,
            orderSessionId:
              data.orderSessionId ?? activeSession?.id ?? `OWS-${crypto.randomUUID()}`,
          },
          templateItems,
        );
        setState((old) => ({
          ...old,
          inspections: [inspection, ...old.inspections],
          orderSessions: upsertOrderSession(
            old.orderSessions,
            inspection,
            inspection.createdAt,
            old.config,
            old.checklistTemplates,
          ),
        }));
        return inspection;
      },
      createQaInspection: (data) => {
        if (currentUser?.role !== "QA")
          throw new Error("Chỉ QA được tạo phiếu kiểm tra QA.");
        const resumedSession = data.orderSessionId
          ? state.orderSessions.find(
              (session) => session.id === data.orderSessionId &&
                session.userId === currentUser?.id && session.role === "QA",
            )
          : undefined;
        if (data.orderSessionId && !resumedSession)
          throw new Error("Không tìm thấy phiên đơn hàng QA đang tiếp tục.");
        if (resumedSession) {
          const sessionError = validateResumedOrderSession(resumedSession, data);
          if (sessionError) throw new Error(sessionError);
        }
        if (!resumedSession && !isQaSamplingEnabled(data.productType, state.config))
          throw new Error(
            `Loại ${data.productType} hiện chưa được bật lấy mẫu QA.`,
          );
        const lineError = validateOrderLineConsistency(state.inspections, data);
        if (lineError) throw new Error(lineError);
        const counterpart = state.inspections.find(
          (item) =>
            item.kind === "Operator" &&
            item.round === 1 &&
            item.status !== "Cancelled" &&
            item.status !== "Voided" &&
            normalizeBusinessValue(item.poNumber) === normalizeBusinessValue(data.poNumber) &&
            normalizeBusinessValue(item.serial) === normalizeBusinessValue(data.serial),
        );
        if (counterpart) {
          if (counterpart.productType !== data.productType)
            throw new Error(
              `Phiếu Operator đối ứng đã giữ loại sản phẩm ${counterpart.productType}.`,
            );
          if (normalizeBusinessValue(counterpart.partId) !== normalizeBusinessValue(data.partId))
            throw new Error(
              `Phiếu Operator đối ứng đã giữ Part No. ${counterpart.partId}.`,
            );
          if (
            resumedSession &&
            counterpart.templateId !== resumedSession.templateId
          )
            throw new Error(
              "Checklist của phiếu Operator đối ứng không khớp với snapshot của phiên đơn hàng này.",
            );
        }
        const template = counterpart
          ? state.checklistTemplates.find((item) => item.id === counterpart.templateId)
          : data.templateId
            ? state.checklistTemplates.find(
                (item) => item.id === data.templateId && item.productType === data.productType,
              )
          : state.checklistTemplates.find(
              (item) =>
                item.productType === data.productType && item.status === "Active",
            );
        if (!template)
          throw new Error(`Không có template Active cho ${data.productType}.`);
        const templateItems = state.checklistItems.filter(
          (item) => item.templateId === template.id && item.active !== false,
        );
        const activeSession = state.orderSessions.find(
          (session) =>
            session.userId === currentUser?.id &&
            session.role === "QA" &&
            ["Active", "Paused"].includes(session.status) &&
            session.productType === data.productType &&
            normalizeBusinessValue(session.poNumber) === normalizeBusinessValue(data.poNumber) &&
            normalizeBusinessValue(session.partId) === normalizeBusinessValue(data.partId),
        );
        const uniqueCandidate = {
          poNumber: data.poNumber,
          serial: data.serial,
          kind: "QA",
          round: 1,
        } as const;
        if (hasActiveInspectionUniqueKey(state.inspections, uniqueCandidate))
          throw new Error(
            "Serial này đã có phiếu QA R1 trong Production Order. Hãy mở lại phiếu đang có hoặc dùng serial khác.",
          );
        if (!tryReserveInspectionKey(activeInspectionKeysRef.current, uniqueCandidate))
          throw new Error(
            "Xung đột tạo phiếu: Serial này đã có phiếu QA R1 trong Production Order. Hãy tải lại dữ liệu.",
          );
        const inspection = makeInspection(
          data.serial,
          "QA",
          {
            ...data,
            templateId: template.id,
            orderSessionId:
              data.orderSessionId ?? activeSession?.id ?? `OWS-${crypto.randomUUID()}`,
            operatorId: "",
            qaId: currentUser.id,
            isSampled: true,
            samplingSeed: `MANUAL-${data.poNumber}-${data.serial}`,
          },
          templateItems,
        );
        setState((old) => ({
          ...old,
          inspections: [inspection, ...old.inspections],
          orderSessions: upsertOrderSession(
            old.orderSessions,
            inspection,
            inspection.createdAt,
            old.config,
            old.checklistTemplates,
          ),
        }));
        return inspection;
      },
      completeQa: (qa, signer) => {
        if (persistenceError)
          return "Dữ liệu hoặc ảnh chưa được lưu an toàn. Không thể ký gửi lúc này.";
        const storedInspection = state.inspections.find((item) => item.id === qa.id);
        if (!storedInspection || storedInspection.status !== "Draft")
          return "Bản nháp đã bị hủy hoặc không còn khả dụng. Hãy mở lại phiếu trước khi gửi.";
        if (
          !currentUser ||
          currentUser.id !== signer ||
          currentUser.role !== "QA" ||
          storedInspection.kind !== "QA" ||
          storedInspection.qaId !== currentUser.id
        )
          return "Chỉ đúng QA tạo phiếu mới có thể ký và gửi phiếu này.";
        const sessionError = validateInspectionOrderSession(
          qa,
          state.orderSessions,
        );
        if (sessionError) return sessionError;
        const duplicate = state.inspections.find(
          (item) =>
            item.id !== qa.id &&
            item.status !== "Cancelled" &&
            item.status !== "Voided" &&
            inspectionUniqueKey(item) === inspectionUniqueKey(qa),
        );
        if (duplicate)
          return `Sản phẩm đã có phiếu QA R${qa.round} trong Production Order này.`;
        const inspectionItems = state.checklistItems.filter(
          (item) => item.templateId === qa.templateId && item.active !== false,
        );
        const errors = validateResults(
          qa.results,
          inspectionItems,
          state.config.maxPhotos,
          qa.overallPhotos,
          state.config.maxOverallPhotos,
        );
        if (errors.length) return errors[0];
        if (!qa.qaSignatureData) return "QA chưa ký xác nhận.";
        const qaSupervisor = findAssignedSupervisor(state.users, signer);
        if (!qaSupervisor)
          return `QA ${signer} chưa được gán Supervisor đang hoạt động.`;
        const eventAt = new Date().toISOString();
        const signedQa: Inspection = {
          ...qa,
          inactiveEvidence: archiveRemovedEvidence(
            storedInspection,
            qa,
            eventAt,
          ),
          status: "Submitted",
          signedBy: signer,
          signedAt: eventAt,
          approverId: qaSupervisor.id,
          updatedAt: eventAt,
        };
        const operator = findInspectionCounterpart(
          state.inspections,
          signedQa,
        );
        if (operator?.kind === "Operator" && operator.signedAt) {
          setState((old) =>
            reconcileSubmittedPair(old, operator, signedQa, eventAt),
          );
        } else {
          setState((old) => {
            const inspections = old.inspections.map((item) =>
              item.id === qa.id ? signedQa : item,
            );
            return {
              ...old,
              inspections,
              orderSessions: refreshOrderSessionProgress(
                old.orderSessions,
                inspections,
                signedQa,
                old.config,
                eventAt,
              ),
            };
          });
        }
        pushNotifications([
          createWorkflowNotification({
            type: "SupervisorConfirmationRequested",
            recipientId: qaSupervisor.id,
            inspection: signedQa,
            recordId: signedQa.id,
            createdAt: eventAt,
          }),
        ]);
        notify(`${qa.code} đã gửi; hệ thống sẽ tự đối chiếu khi có đủ hai phiếu.`);
        return null;
      },
      createReinspection: (ngId, kind, inspectorId) => {
        if (
          !currentUser ||
          currentUser.id !== inspectorId ||
          currentUser.role !== kind
        )
          return null;
        const ng = state.ngCases.find((item) => item.id === ngId);
        const previousQa = state.inspections.find(
          (item) => item.id === (ng?.qaInspectionId ?? ng?.inspectionId),
        );
        const previousOperator = state.inspections.find(
          (item) => item.id === (ng?.operatorInspectionId ?? previousQa?.linkedId),
        );
        if (!ng || !previousQa || !previousOperator) return null;
        // R2/R3 chỉ được mở từ một vòng đã có đủ hai xác nhận Supervisor.
        // Kiểm tra này nằm ở store để không thể lách bằng điều hướng giao diện.
        if (!canStartNextNgRound(ng, state.inspections)) return null;
        const previous = kind === "Operator" ? previousOperator : previousQa;
        const inspector = state.users.find(
          (user) => user.id === inspectorId && user.active,
        );
        if (!inspector || inspector.role !== kind) return null;
        const nextRound = Math.max(previousOperator.round, previousQa.round) + 1;
        const existing = state.inspections.find(
          (item) =>
            normalizeBusinessValue(item.poNumber) === normalizeBusinessValue(previous.poNumber) &&
            normalizeBusinessValue(item.serial) === normalizeBusinessValue(ng.serial) &&
            item.kind === kind &&
            item.round === nextRound &&
            item.status !== "Cancelled" && item.status !== "Voided",
        );
        if (existing) return existing;
        const nextOperator = state.inspections.find(
          (item) =>
            normalizeBusinessValue(item.poNumber) === normalizeBusinessValue(previous.poNumber) &&
            normalizeBusinessValue(item.serial) === normalizeBusinessValue(ng.serial) &&
            item.kind === "Operator" &&
            item.round === nextRound,
        );
        const nextCounterpart = state.inspections.find(
          (item) =>
            normalizeBusinessValue(item.poNumber) === normalizeBusinessValue(previous.poNumber) &&
            normalizeBusinessValue(item.serial) === normalizeBusinessValue(ng.serial) &&
            item.kind !== kind &&
            item.round === nextRound &&
            item.status !== "Cancelled" && item.status !== "Voided",
        );
        const roundTemplateId = nextCounterpart?.templateId ?? previous.templateId;
        if (!tryReserveInspectionKey(activeInspectionKeysRef.current, {
          poNumber: previous.poNumber,
          serial: previous.serial,
          kind,
          round: nextRound,
        })) return null;
        const fresh = makeReinspectionDraft({
          previous,
          previousOperator,
          ng,
          kind,
          inspector,
          nextRound,
          templateId: roundTemplateId,
          // Nếu Operator cùng vòng chưa được tạo thì để trống. Không
          // tạm liên kết QA R2/R3 với phiếu Operator của vòng trước.
          linkedOperatorId: nextOperator?.id,
          checklistItems: state.checklistItems,
        });
        setState((old) => ({
          ...old,
          inspections: [
            fresh,
            ...old.inspections.map((item) =>
              kind === "Operator" &&
              item.kind === "QA" &&
              normalizeBusinessValue(item.poNumber) === normalizeBusinessValue(previous.poNumber) &&
              normalizeBusinessValue(item.serial) === normalizeBusinessValue(ng.serial) &&
              item.round === nextRound &&
              item.status === "Draft"
                ? { ...item, linkedId: fresh.id }
                : item,
            ),
          ],
        }));
        notify(
          `${inspectorId} đã tạo phiếu tái kiểm ${kind} vòng ${fresh.round} cho ${ng.id}.`,
        );
        return fresh;
      },
      signSupervisor: (inspectionId, signerId, signatureData) => {
        if (persistenceError)
          return "Dữ liệu chưa được lưu an toàn. Không thể ký xác nhận lúc này.";
        const inspection = state.inspections.find(
          (item) => item.id === inspectionId,
        );
        if (!inspection) return "Không tìm thấy phiếu cần xác nhận.";
        if (!inspection.signedAt)
          return "Người kiểm tra chưa ký và gửi phiếu này.";
        if (["Draft", "Cancelled", "Voided", "ShipmentOK"].includes(inspection.status))
          return "Phiếu ở trạng thái hiện tại không thể được Supervisor ký xác nhận.";
        const supervisor = state.users.find(
          (user) => user.id === signerId && user.active,
        );
        const expectedRole =
          inspection.kind === "Operator"
            ? "SupervisorOperator"
            : "SupervisorQA";
        if (!currentUser || currentUser.id !== signerId)
          return "Bạn không thể ký thay Supervisor khác.";
        if (currentUser.role !== expectedRole)
          return `Vai trò hiện tại không được phép ký phiếu ${inspection.kind}.`;
        if (supervisor?.role !== expectedRole)
          return `Chỉ ${expectedRole === "SupervisorOperator" ? "Supervisor Operator" : "Supervisor QA"} được ký phiếu này.`;
        if (inspection.approverId !== signerId)
          return "Phiếu này được phân công cho Supervisor khác.";
        if (inspection.supervisorSignedAt)
          return "Supervisor đã ký xác nhận phiếu này.";
        if (!signatureData) return "Chưa có chữ ký Supervisor.";
        const supervisorSignedAt = new Date().toISOString();
        const signedInspection: Inspection = {
          ...inspection,
          supervisorSignatureData: signatureData,
          supervisorSignedAt,
          updatedAt: supervisorSignedAt,
        };
        const counterpart = findInspectionCounterpart(
          state.inspections,
          signedInspection,
        );
        setState((old) => {
          let next: Persisted;
          if (counterpart?.signedAt) {
            const operator =
              signedInspection.kind === "Operator"
                ? signedInspection
                : counterpart;
            const qa =
              signedInspection.kind === "QA" ? signedInspection : counterpart;
            next = reconcileSubmittedPair(old, operator, qa, supervisorSignedAt);
          } else {
            next = {
              ...old,
              inspections: old.inspections.map((item) =>
                item.id === inspectionId ? signedInspection : item,
              ),
            };
          }
          return {
            ...next,
            notifications: resolveInspectionApprovalNotifications(
              next.notifications,
              inspectionId,
              supervisorSignedAt,
            ),
          };
        });
        notify(`${inspection.code} đã được Supervisor ${signerId} xác nhận.`);
        return null;
      },
      transferPendingApproval: (inspectionId, newSupervisorId, reason) => {
        if (currentUser?.role !== "Admin")
          return "Chi Quan tri vien duoc chuyen nguoi ky.";
        const inspection = state.inspections.find((item) => item.id === inspectionId);
        if (!inspection) return "Khong tim thay phieu.";
        if (!reason.trim()) return "Can nhap ly do chuyen nguoi ky.";
        const replacement = state.users.find(
          (user) => user.id === newSupervisorId,
        );
        const transferError = validatePendingApprovalTransfer(inspection, replacement);
        if (transferError || !replacement)
          return transferError ?? "Supervisor thay thế không hợp lệ hoặc đã bị khóa.";
        const eventAt = new Date().toISOString();
        const audit: ApprovalAssignmentAudit = {
          id: `APPROVAL-AUDIT-${crypto.randomUUID()}`,
          inspectionId,
          fromSupervisorId: inspection.approverId ?? "",
          toSupervisorId: replacement.id,
          transferredBy: currentUser.id,
          reason: reason.trim(),
          createdAt: eventAt,
        };
        const reassigned = { ...inspection, approverId: replacement.id, updatedAt: eventAt };
        setState((old) => ({
          ...old,
          inspections: old.inspections.map((item) => item.id === inspectionId ? reassigned : item),
          approvalAudits: [audit, ...old.approvalAudits],
          notifications: [
            createWorkflowNotification({
              type: "SupervisorConfirmationRequested",
              recipientId: replacement.id,
              inspection: reassigned,
              recordId: inspectionId,
              createdAt: eventAt,
            }),
            ...old.notifications.map((item) =>
              item.recordId === inspectionId && item.type === "SupervisorConfirmationRequested" &&
              !item.resolvedAt
                ? { ...item, resolvedAt: eventAt, readAt: item.readAt ?? eventAt }
                : item,
            ),
          ],
        }));
        notify(`Da chuyen nguoi ky phieu ${inspection.code} sang ${replacement.id}.`);
        return null;
      },
      updateConfig: (patch) =>
        setState((old) => ({
          ...old,
          config: normalizeConfig({ ...old.config, ...patch }),
        })),
      toggleUser: (id) => {
        const target = state.users.find((user) => user.id === id);
        if (!target) return;
        const pendingApproval = state.inspections.some(
          (inspection) =>
            inspection.approverId === id &&
            Boolean(inspection.signedAt) &&
            !inspection.supervisorSignedAt &&
            inspection.status !== "Cancelled" &&
            inspection.status !== "Voided",
        );
        if (target.active && pendingApproval) {
          notify(`Khong the khoa ${id}: con phieu cho ky. Hay chuyen nguoi ky truoc.`);
          return;
        }
        if (!target.active) {
          const lineActive = state.productionLines.some(
            (line) => line.code === target.line && line.active,
          );
          const shiftActive = state.workShifts.some(
            (shift) => shift.code === target.shift && shift.active,
          );
          if (!lineActive || !shiftActive) {
            notify(`Khong the kich hoat ${id}: Line hoac Shift da ngung su dung.`);
            return;
          }
        }
        if (
          target.active &&
          isSupervisorRole(target.role) &&
          state.users.some((user) => user.active && user.supervisorId === id)
        ) {
          notify(`Không thể khóa ${id}: vẫn còn nhân viên đang được phân công.`);
          return;
        }
        setState((old) => ({
          ...old,
          users: old.users.map((user) =>
            user.id === id ? { ...user, active: !user.active } : user,
          ),
        }));
      },
      changeUserRole: (id, role) => {
        const current = state.users.find((user) => user.id === id);
        if (!current) return;
        const pendingApproval = state.inspections.some(
          (inspection) =>
            inspection.approverId === id && Boolean(inspection.signedAt) &&
            !inspection.supervisorSignedAt && inspection.status !== "Cancelled" &&
            inspection.status !== "Voided",
        );
        if (isSupervisorRole(current.role) && current.role !== role && pendingApproval) {
          notify(`Khong the doi vai tro ${id}: con phieu cho ky. Hay chuyen nguoi ky truoc.`);
          return;
        }
        setState((old) => ({
          ...old,
          users: old.users.map((user) => user.id === id ? { ...user, role } : user),
        }));
      },
      addUser: (user) => {
        if (
          state.users.some(
            (current) =>
              current.id.toLowerCase() === user.id.trim().toLowerCase(),
          )
        )
          return "Mã nhân viên đã tồn tại.";
        if (!user.email.trim()) return "Email thông báo là bắt buộc.";
        if (
          state.users.some(
            (current) =>
              current.email.toLowerCase() === user.email.trim().toLowerCase(),
          )
        )
          return "Email đã được sử dụng cho tài khoản khác.";
        if (user.password.length < 6)
          return "Mật khẩu phải có ít nhất 6 ký tự.";
        if (
          !state.productionLines.some(
            (line) => line.code === user.line && line.active,
          )
        )
          return "Line được phân công không tồn tại hoặc đã ngừng sử dụng.";
        if (
          !state.workShifts.some(
            (shift) => shift.code === user.shift && shift.active,
          )
        )
          return "Shift được phân công không tồn tại hoặc đã ngừng sử dụng.";
        if (["Operator", "QA"].includes(user.role)) {
          const expectedRole =
            user.role === "Operator" ? "SupervisorOperator" : "SupervisorQA";
          const supervisor = state.users.find(
            (current) =>
              current.id === user.supervisorId &&
              current.role === expectedRole &&
              current.active,
          );
          if (!supervisor)
            return `Cần chọn ${user.role === "Operator" ? "Supervisor Operator" : "Supervisor QA"} đang hoạt động.`;
        }
        setState((old) => ({
          ...old,
          users: [
            ...old.users,
            {
              ...user,
              id: user.id.trim().toUpperCase(),
              email: user.email.trim().toLowerCase(),
              active: true,
            },
          ],
        }));
        notify(
          `Đã thêm người dùng ${user.id.trim().toUpperCase()} với ${user.line} · ${user.shift}.`,
        );
        return null;
      },
      updateUser: (id, patch) => {
        const existing = state.users.find((user) => user.id === id);
        if (!existing) return "Không tìm thấy người dùng.";
        const updated = { ...existing, ...patch };
        if (!updated.name.trim()) return "Họ và tên là bắt buộc.";
        if (!updated.email.trim()) return "Email thông báo là bắt buộc.";
        if (
          state.users.some(
            (user) =>
              user.id !== id &&
              user.email.toLowerCase() === updated.email.trim().toLowerCase(),
          )
        )
          return "Email đã được sử dụng cho tài khoản khác.";
        if (patch.password !== undefined && updated.password.length < 6)
          return "Mật khẩu phải có ít nhất 6 ký tự.";
        if (
          !state.productionLines.some(
            (line) =>
              line.code === updated.line &&
              (line.active || existing.line === updated.line),
          )
        )
          return "Line được phân công không tồn tại hoặc đã ngừng sử dụng.";
        if (
          !state.workShifts.some(
            (shift) =>
              shift.code === updated.shift &&
              (shift.active || existing.shift === updated.shift),
          )
        )
          return "Shift được phân công không tồn tại hoặc đã ngừng sử dụng.";
        if (["Operator", "QA"].includes(updated.role)) {
          const expectedRole =
            updated.role === "Operator"
              ? "SupervisorOperator"
              : "SupervisorQA";
          const supervisor = state.users.find(
            (user) =>
              user.id === updated.supervisorId &&
              user.role === expectedRole &&
              user.active,
          );
          if (!supervisor)
            return `Cần chọn ${updated.role === "Operator" ? "Supervisor Operator" : "Supervisor QA"} đang hoạt động.`;
        }
        if (
          isSupervisorRole(existing.role) &&
          updated.role !== existing.role &&
          state.users.some((user) => user.supervisorId === id)
        )
          return "Không thể đổi vai trò: Supervisor vẫn đang phụ trách nhân viên.";
        if (
          isSupervisorRole(existing.role) &&
          updated.role !== existing.role &&
          state.inspections.some(
            (inspection) =>
              inspection.approverId === id && Boolean(inspection.signedAt) &&
              !inspection.supervisorSignedAt && inspection.status !== "Cancelled" &&
              inspection.status !== "Voided",
          )
        )
          return "Khong the doi vai tro: con phieu cho ky. Hay chuyen nguoi ky truoc.";
        const normalized = {
          ...updated,
          name: updated.name.trim(),
          email: updated.email.trim().toLowerCase(),
        };
        setState((old) => ({
          ...old,
          users: old.users.map((user) => (user.id === id ? normalized : user)),
        }));
        if (currentUser?.id === id) setCurrentUser(normalized);
        return null;
      },
      changeOwnPassword: (currentPasswordValue, newPassword) => {
        if (!currentUser) return "Phiên đăng nhập không hợp lệ.";
        const stored = state.users.find((user) => user.id === currentUser.id);
        if (!stored || stored.password !== currentPasswordValue)
          return "Mật khẩu hiện tại không đúng.";
        if (newPassword.length < 6)
          return "Mật khẩu mới phải có ít nhất 6 ký tự.";
        const updated = { ...stored, password: newPassword };
        setState((old) => ({
          ...old,
          users: old.users.map((user) =>
            user.id === stored.id ? updated : user,
          ),
        }));
        setCurrentUser(updated);
        notify(`Mật khẩu của ${stored.id} đã được cập nhật.`);
        return null;
      },
      addProductionLine: (line) => {
        const code = line.code.trim().toUpperCase();
        const name = line.name.trim();
        if (!code || !name) return "Cần nhập mã Line và tên hiển thị.";
        if (
          state.productionLines.some(
            (current) => current.code.toLowerCase() === code.toLowerCase(),
          )
        )
          return "Mã Line đã tồn tại.";
        setState((old) => ({
          ...old,
          productionLines: [
            ...old.productionLines,
            {
              id: `LINE-${Date.now()}`,
              code,
              name,
              description: line.description.trim(),
              active: true,
            },
          ],
        }));
        notify(`Đã thêm Line ${code}.`);
        return null;
      },
      updateProductionLine: (id, line) => {
        const existing = state.productionLines.find((item) => item.id === id);
        if (!existing) return "Không tìm thấy Line.";
        const code = line.code.trim().toUpperCase();
        const name = line.name.trim();
        if (!code || !name) return "Cần nhập mã Line và tên hiển thị.";
        if (
          state.productionLines.some(
            (current) =>
              current.id !== id &&
              current.code.toLowerCase() === code.toLowerCase(),
          )
        )
          return "Mã Line đã tồn tại.";
        const normalized = {
          ...existing,
          code,
          name,
          description: line.description.trim(),
        };
        setState((old) => ({
          ...old,
          productionLines: old.productionLines.map((item) =>
            item.id === id ? normalized : item,
          ),
          users: old.users.map((user) =>
            user.line === existing.code ? { ...user, line: code } : user,
          ),
        }));
        if (currentUser?.line === existing.code)
          setCurrentUser({ ...currentUser, line: code });
        notify(`Đã cập nhật Line ${existing.code} thành ${code}.`);
        return null;
      },
      deleteProductionLine: (id) => {
        const line = state.productionLines.find((item) => item.id === id);
        if (!line) return "Không tìm thấy Line.";
        const assignedUserIds = state.users
          .filter((user) => user.line === line.code)
          .map((user) => user.id);
        if (assignedUserIds.length)
          return `Không thể ngừng Line ${line.code}: còn ${assignedUserIds.length} người dùng hoạt động (${assignedUserIds.join(", ")}). Hãy chuyển Line cho họ trước.`;
        setState((old) => ({
          ...old,
          productionLines: old.productionLines.map((item) =>
            item.id === id ? { ...item, active: false } : item,
          ),
        }));
        notify(`Đã ngừng sử dụng Line ${line.code}. Dữ liệu cũ được giữ nguyên.`);
        return null;
      },
      restoreProductionLine: (id) => {
        const line = state.productionLines.find((item) => item.id === id);
        if (!line) return "Không tìm thấy Line.";
        setState((old) => ({
          ...old,
          productionLines: old.productionLines.map((item) =>
            item.id === id ? { ...item, active: true } : item,
          ),
        }));
        notify(`Đã khôi phục Line ${line.code}.`);
        return null;
      },
      addWorkShift: (shift) => {
        const code = shift.code.trim().toUpperCase();
        const name = shift.name.trim();
        if (!code || !name) return "Cần nhập mã Shift và tên hiển thị.";
        if (!shift.startTime || !shift.endTime)
          return "Cần nhập giờ bắt đầu và giờ kết thúc.";
        if (
          state.workShifts.some(
            (current) => current.code.toLowerCase() === code.toLowerCase(),
          )
        )
          return "Mã Shift đã tồn tại.";
        setState((old) => ({
          ...old,
          workShifts: [
            ...old.workShifts,
            { id: `SHIFT-${Date.now()}`, ...shift, code, name, active: true },
          ],
        }));
        notify(`Đã thêm Shift ${code}.`);
        return null;
      },
      updateWorkShift: (id, shift) => {
        const existing = state.workShifts.find((item) => item.id === id);
        if (!existing) return "Không tìm thấy Shift.";
        const code = shift.code.trim().toUpperCase();
        const name = shift.name.trim();
        if (!code || !name) return "Cần nhập mã Shift và tên hiển thị.";
        if (!shift.startTime || !shift.endTime)
          return "Cần nhập giờ bắt đầu và giờ kết thúc.";
        if (
          state.workShifts.some(
            (current) =>
              current.id !== id &&
              current.code.toLowerCase() === code.toLowerCase(),
          )
        )
          return "Mã Shift đã tồn tại.";
        const normalized = { ...existing, ...shift, code, name };
        setState((old) => ({
          ...old,
          workShifts: old.workShifts.map((item) =>
            item.id === id ? normalized : item,
          ),
          users: old.users.map((user) =>
            user.shift === existing.code ? { ...user, shift: code } : user,
          ),
        }));
        if (currentUser?.shift === existing.code)
          setCurrentUser({ ...currentUser, shift: code });
        notify(`Đã cập nhật Shift ${existing.code} thành ${code}.`);
        return null;
      },
      deleteWorkShift: (id) => {
        const shift = state.workShifts.find((item) => item.id === id);
        if (!shift) return "Không tìm thấy Shift.";
        const assignedUserIds = state.users
          .filter((user) => user.shift === shift.code)
          .map((user) => user.id);
        if (assignedUserIds.length)
          return `Không thể ngừng Shift ${shift.code}: còn ${assignedUserIds.length} người dùng hoạt động (${assignedUserIds.join(", ")}). Hãy chuyển Shift cho họ trước.`;
        setState((old) => ({
          ...old,
          workShifts: old.workShifts.map((item) =>
            item.id === id ? { ...item, active: false } : item,
          ),
        }));
        notify(`Đã ngừng sử dụng Shift ${shift.code}. Dữ liệu cũ được giữ nguyên.`);
        return null;
      },
      restoreWorkShift: (id) => {
        const shift = state.workShifts.find((item) => item.id === id);
        if (!shift) return "Không tìm thấy Shift.";
        setState((old) => ({
          ...old,
          workShifts: old.workShifts.map((item) =>
            item.id === id ? { ...item, active: true } : item,
          ),
        }));
        notify(`Đã khôi phục Shift ${shift.code}.`);
        return null;
      },
      updateChecklistItem: (item) => {
        const template = state.checklistTemplates.find(
          (current) => current.id === item.templateId,
        );
        if (template?.status !== "Draft")
          return "Chỉ được sửa điểm trong phiên bản Draft.";
        if (!item.code.trim() || !item.nameVi.trim())
          return "Cần nhập mã điểm và tên tiếng Việt.";
        if (
          state.checklistItems.some(
            (current) =>
              current.templateId === item.templateId &&
              current.id !== item.id &&
              current.code.trim().toLowerCase() === item.code.trim().toLowerCase(),
          )
        )
          return "Mã điểm đã tồn tại trong phiên bản này.";
        setState((old) => ({
          ...old,
          checklistItems: old.checklistItems.map((current) =>
            current.id === item.id ? item : current,
          ),
        }));
        return null;
      },
      updateChecklistTemplate: (id, patch) =>
        setState((old) => ({
          ...old,
          checklistTemplates: old.checklistTemplates.map((template) =>
            template.id === id ? { ...template, ...patch } : template,
          ),
        })),
      createChecklistVersion: (sourceTemplateId, rawVersion, changeNote) => {
        const source = state.checklistTemplates.find(
          (template) => template.id === sourceTemplateId,
        );
        if (!source) return { error: "Không tìm thấy phiên bản nguồn." };
        const version = rawVersion.trim();
        if (!version) return { error: "Cần nhập mã phiên bản mới." };
        if (
          state.checklistTemplates.some(
            (template) =>
              template.productType === source.productType &&
              template.version.toLowerCase() === version.toLowerCase(),
          )
        )
          return {
            error: `${source.productType} đã tồn tại phiên bản ${version}.`,
          };
        if (
          state.checklistTemplates.some(
            (template) =>
              template.productType === source.productType &&
              template.status === "Draft",
          )
        )
          return {
            error: `${source.productType} đang có một phiên bản Draft. Hãy hoàn tất hoặc xóa bản đó trước.`,
          };
        const now = new Date().toISOString();
        const id = `TPL-${source.productType.toUpperCase()}-${Date.now()}`;
        const template: ChecklistTemplate = {
          ...source,
          id,
          name: `${source.productType} Checklist`,
          version,
          status: "Draft",
          basedOnTemplateId: source.id,
          changeNote: changeNote.trim(),
          createdAt: now,
          createdBy: currentUser?.id ?? "QM001",
          publishedAt: undefined,
          publishedBy: undefined,
        };
        const copiedItems = state.checklistItems
          .filter((item) => item.templateId === source.id)
          .map((item) => ({
            ...item,
            id: `${id}-ITEM-${String(item.no).padStart(2, "0")}`,
            templateId: id,
          }));
        setState((old) => ({
          ...old,
          checklistTemplates: [template, ...old.checklistTemplates],
          checklistItems: [...old.checklistItems, ...copiedItems],
        }));
        notify(`Đã tạo ${source.productType} ${version} ở trạng thái Draft.`);
        return { template };
      },
      publishChecklistVersion: (id) => {
        const template = state.checklistTemplates.find((item) => item.id === id);
        if (!template) return "Không tìm thấy phiên bản.";
        const items = state.checklistItems.filter((item) => item.templateId === id);
        const validationError = validateTemplateForPublish(items);
        if (validationError) return validationError;
        const now = new Date().toISOString();
        setState((old) => ({
          ...old,
          checklistTemplates: old.checklistTemplates.map((current) => {
            if (
              current.productType === template.productType &&
              current.status === "Active" &&
              current.id !== id
            )
              return { ...current, status: "Archived" };
            if (current.id === id)
              return {
                ...current,
                status: "Active",
                publishedAt: now,
                publishedBy: currentUser?.id ?? "QM001",
              };
            return current;
          }),
        }));
        notify(`${template.productType} ${template.version} đã được phát hành.`);
        return null;
      },
      deleteChecklistVersion: (id) => {
        const template = state.checklistTemplates.find((item) => item.id === id);
        if (!template) return "Không tìm thấy phiên bản.";
        if (template.status !== "Draft") return "Chỉ được xóa phiên bản Draft.";
        setState((old) => ({
          ...old,
          checklistTemplates: old.checklistTemplates.filter(
            (current) => current.id !== id,
          ),
          checklistItems: old.checklistItems.filter(
            (item) => item.templateId !== id,
          ),
        }));
        notify(`Đã xóa bản nháp ${template.productType} ${template.version}.`);
        return null;
      },
      addChecklistItem: (item) => {
        const template = state.checklistTemplates.find(
          (current) => current.id === item.templateId,
        );
        if (template?.status !== "Draft")
          return "Chỉ được thêm điểm vào phiên bản Draft.";
        if (!item.code.trim() || !item.nameVi.trim())
          return "Cần nhập mã điểm và tên tiếng Việt.";
        if (
          state.checklistItems.some(
            (current) =>
              current.templateId === item.templateId &&
              current.code.trim().toLowerCase() === item.code.trim().toLowerCase(),
          )
        )
          return "Mã điểm đã tồn tại trong phiên bản này.";
        setState((old) => ({
          ...old,
          checklistItems: [...old.checklistItems, item],
        }));
        return null;
      },
      deleteChecklistItem: (id) => {
        const item = state.checklistItems.find((current) => current.id === id);
        const template = state.checklistTemplates.find(
          (current) => current.id === item?.templateId,
        );
        if (!item || !template) return "Không tìm thấy điểm kiểm tra.";
        if (template.status !== "Draft")
          return "Chỉ được xóa điểm trong phiên bản Draft.";
        setState((old) => {
          const remaining = old.checklistItems
            .filter((current) => current.id !== id)
            .map((current) => ({ ...current }));
          const siblings = remaining
            .filter((current) => current.templateId === template.id)
            .sort((a, b) => a.no - b.no);
          siblings.forEach((current, index) => {
            current.no = index + 1;
          });
          const byId = new Map(siblings.map((current) => [current.id, current]));
          return {
            ...old,
            checklistItems: remaining.map((current) => byId.get(current.id) ?? current),
          };
        });
        return null;
      },
    }),
    [currentUser, persistenceError, state],
  );

  return (
    <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
  );
}
