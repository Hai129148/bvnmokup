import { makeInspection } from "./data";
import { createWorkflowNotification } from "./notifications";
import type {
  AppConfig,
  AppNotification,
  ArchivedEvidence,
  ChecklistItem,
  Inspection,
  NgCase,
  User,
} from "./types";

export function makeReinspectionDraft(input: {
  previous: Inspection;
  previousOperator: Inspection;
  ng: NgCase;
  kind: "Operator" | "QA";
  inspector: User;
  nextRound: number;
  templateId: string;
  linkedOperatorId?: string;
  checklistItems: ChecklistItem[];
}): Inspection {
  const {
    previous,
    previousOperator,
    ng,
    kind,
    inspector,
    nextRound,
    templateId,
    linkedOperatorId,
    checklistItems,
  } = input;
  return makeInspection(
    previous.serial,
    kind,
    {
      stage: previous.stage,
      templateId,
      partId: previous.partId,
      partDescription: previous.partDescription,
      customer: previous.customer,
      poNumber: previous.poNumber,
      poQuantity: previous.poQuantity,
      productType: previous.productType,
      line: inspector.line,
      shift: inspector.shift,
      round: nextRound,
      operatorId:
        kind === "Operator" ? inspector.id : previousOperator.operatorId,
      qaId: kind === "QA" ? inspector.id : undefined,
      linkedId: kind === "QA" ? linkedOperatorId : undefined,
      reinspectionOf: previous.id,
      isSampled: kind === "QA",
      samplingSeed:
        kind === "QA" ? `REINSPECTION-${ng.id}-R${nextRound}` : undefined,
    },
    checklistItems.filter(
      (item) => item.templateId === templateId && item.active !== false,
    ),
  );
}

export function archiveRemovedEvidence(
  previous: Inspection,
  next: Inspection,
  removedAt: string,
): ArchivedEvidence[] {
  const archived = [...(previous.inactiveEvidence ?? [])];
  const isUnsubmittedDraftChange =
    previous.status === "Draft" && next.status === "Draft";
  const archivedKeys = new Set(
    archived.map(
      (item) =>
        `${item.evidenceType}|${item.pointCode ?? item.pointNo ?? "overview"}|${item.fileName}`,
    ),
  );
  const append = (
    fileName: string,
    evidenceType: ArchivedEvidence["evidenceType"],
    pointNo?: number,
    pointCode?: string,
    capturedAt = removedAt,
  ) => {
    const key = `${evidenceType}|${pointCode ?? pointNo ?? "overview"}|${fileName}`;
    if (archivedKeys.has(key)) return;
    archivedKeys.add(key);
    archived.push({
      id: `${previous.id}-inactive-${Date.now()}-${archived.length}`,
      pointNo,
      pointCode,
      round: previous.round,
      capturedBy: previous.signedBy,
      capturedAt,
      fileName,
      evidenceType,
    });
  };

  for (const oldResult of previous.results) {
    const newResult = next.results.find(
      (item) =>
        (oldResult.itemCode && item.itemCode === oldResult.itemCode) ||
        (!oldResult.itemCode && item.itemNo === oldResult.itemNo),
    );
    const remaining = new Set(newResult?.photos ?? []);
    for (const fileName of oldResult.photos) {
      if (!remaining.has(fileName) && !isUnsubmittedDraftChange)
        append(
          fileName,
          oldResult.value === "Fail" ? "FailPhoto" : "ChecklistPhoto",
          oldResult.itemNo,
          oldResult.itemCode,
          oldResult.checkedAt ?? previous.updatedAt,
        );
    }
  }

  const remainingOverview = new Set(next.overallPhotos ?? []);
  for (const fileName of previous.overallPhotos ?? []) {
    if (!remainingOverview.has(fileName) && !isUnsubmittedDraftChange)
      append(
        fileName,
        "ProductOverview",
        undefined,
        undefined,
        previous.updatedAt,
      );
  }
  return archived;
}

export function removeUnsubmittedEvidence(
  inspection: Inspection,
): Inspection {
  return {
    ...inspection,
    results: inspection.results.map((result) => ({
      ...result,
      photos: [],
    })),
    overallPhotos: [],
    inactiveEvidence: [],
    signedBy: undefined,
    signedAt: undefined,
    operatorSignatureData: undefined,
    qaSignatureData: undefined,
    supervisorSignatureData: undefined,
    supervisorSignedAt: undefined,
  };
}

export function cancelDraftRecord(
  inspection: Inspection,
  actorId: string,
  reason: string,
  cancelledAt = new Date().toISOString(),
): Inspection {
  return {
    ...removeUnsubmittedEvidence(inspection),
    status: "Cancelled",
    cancelledBy: actorId,
    cancelledAt,
    cancelReason: reason,
    updatedAt: cancelledAt,
  };
}

/** Vô hiệu hóa hồ sơ đã nhập sai nhưng giữ nguyên bằng chứng để truy vết. */
export function voidInspectionRecord(
  inspection: Inspection,
  actorId: string,
  reason: string,
  voidedAt = new Date().toISOString(),
): Inspection {
  return {
    ...inspection,
    status: "Voided",
    voidedBy: actorId,
    voidedAt,
    voidReason: reason,
    updatedAt: voidedAt,
  };
}

export function deriveOverdueNotifications(
  inspections: Inspection[],
  config: AppConfig,
  now = new Date(),
): AppNotification[] {
  const notifications: AppNotification[] = [];
  const ageInHours = (value: string) =>
    (now.getTime() - new Date(value).getTime()) / 3_600_000;

  for (const inspection of inspections) {
    if (
      inspection.signedAt &&
      inspection.approverId &&
      !inspection.supervisorSignedAt &&
      inspection.status !== "ShipmentOK" &&
      inspection.status !== "Voided" &&
      inspection.status !== "Cancelled" &&
      config.approvalEscalationHours > 0 &&
      ageInHours(inspection.signedAt) >= config.approvalEscalationHours
    ) {
      notifications.push(
        createWorkflowNotification({
          type: "SupervisorConfirmationOverdue",
          recipientId: inspection.approverId,
          inspection,
          recordId: inspection.id,
          createdAt: now.toISOString(),
          overdueHours: config.approvalEscalationHours,
        }),
      );
    }

  }
  return notifications;
}
