import type {
  AppConfig,
  ChecklistItem,
  EvidenceSyncStatus,
  Inspection,
  ItemResult,
  NgCase,
  OrderWorkSession,
  Role,
  User,
} from "./types";

export function evidenceQueueBlockReason(
  statuses: EvidenceSyncStatus[],
): "UploadError" | "UploadInProgress" | null {
  if (statuses.some((status) => status === "Error")) return "UploadError";
  if (statuses.some((status) => status === "Pending" || status === "Uploading"))
    return "UploadInProgress";
  return null;
}

export function authenticateInternalUser(
  users: User[],
  id: string,
  password: string,
): { user?: User; error?: string } {
  const user = users.find(
    (item) => item.id.toLowerCase() === id.trim().toLowerCase(),
  );
  if (!user || user.password !== password)
    return { error: "Sai mã nhân viên hoặc mật khẩu." };
  if (!user.active) return { error: "Tài khoản nội bộ đã bị khóa." };
  return { user };
}

export function findAssignedSupervisor(
  users: User[],
  inspectorId: string,
): User | undefined {
  const inspector = users.find((user) => user.id === inspectorId);
  if (!inspector?.supervisorId) return undefined;
  const expectedRole: Role | undefined =
    inspector.role === "Operator"
      ? "SupervisorOperator"
      : inspector.role === "QA"
        ? "SupervisorQA"
        : undefined;
  if (!expectedRole) return undefined;
  return users.find(
    (user) =>
      user.id === inspector.supervisorId &&
      user.role === expectedRole &&
      user.active,
  );
}

export function isSupervisorRole(role: Role | undefined): boolean {
  return role === "SupervisorOperator" || role === "SupervisorQA";
}

/**
 * Một Supervisor chỉ xử lý đúng loại phiếu được phân công cho chính mình.
 * Dùng chung ở Dashboard, hàng chờ ký, lịch sử và NG để tránh các màn hình
 * đếm/hiển thị khác nhau khi dữ liệu approver bị gán nhầm.
 */
export function canSupervisorHandleInspection(
  user: User | null | undefined,
  inspection: Inspection,
): boolean {
  if (!user || !isSupervisorRole(user.role)) return false;
  const expectedKind =
    user.role === "SupervisorOperator" ? "Operator" : "QA";
  return inspection.kind === expectedKind && inspection.approverId === user.id;
}

/** Điều kiện nghiệp vụ chung khi Admin chuyển phiếu đang chờ sang Supervisor khác. */
export function validatePendingApprovalTransfer(
  inspection: Inspection,
  replacement: User | undefined,
): string | null {
  if (
    !inspection.signedAt ||
    inspection.supervisorSignedAt ||
    ["Cancelled", "Voided", "ShipmentOK"].includes(inspection.status)
  )
    return "Chỉ chuyển được phiếu đang chờ Supervisor xác nhận.";
  const expectedRole: Role =
    inspection.kind === "Operator" ? "SupervisorOperator" : "SupervisorQA";
  if (!replacement || !replacement.active || replacement.role !== expectedRole)
    return "Supervisor thay thế không hợp lệ hoặc đã bị khóa.";
  if (inspection.approverId === replacement.id)
    return "Đây đã là người xác nhận hiện tại.";
  return null;
}

export function activeAssignmentUserIds(
  users: User[],
  kind: "line" | "shift",
  code: string,
): string[] {
  return users
    .filter((user) => user.active && user[kind] === code)
    .map((user) => user.id);
}

export function canExportReports(role: Role | undefined): boolean {
  return isSupervisorRole(role) || role === "QualityManager";
}

export function canViewInspectionInHistory(
  user: User | null | undefined,
  inspection: Inspection,
): boolean {
  if (!user) return false;
  if (user.role === "Operator")
    return inspection.kind === "Operator" && inspection.operatorId === user.id;
  if (user.role === "QA")
    return inspection.kind === "QA" && inspection.qaId === user.id;
  if (isSupervisorRole(user.role))
    return canSupervisorHandleInspection(user, inspection) &&
      Boolean(inspection.supervisorSignedAt);
  return true;
}

export function canEditInspection(
  user: User | null | undefined,
  inspection: Inspection,
): boolean {
  if (!user || inspection.status !== "Draft") return false;
  if (inspection.kind === "Operator")
    return user.role === "Operator" && inspection.operatorId === user.id;
  return user.role === "QA" && inspection.qaId === user.id;
}

export function canViewNgCase(
  user: User | null | undefined,
  ng: NgCase,
  inspections: Inspection[],
): boolean {
  if (!user) return false;
  if (
    ng.status === "PendingSignatures" &&
    ["Operator", "QA", "SupervisorOperator", "SupervisorQA"].includes(
      user.role,
    )
  )
    return false;
  const qa = inspections.find(
    (item) => item.id === (ng.qaInspectionId ?? ng.inspectionId),
  );
  const operator = inspections.find(
    (item) => item.id === (ng.operatorInspectionId ?? qa?.linkedId),
  );
  if (user.role === "Operator") return operator?.operatorId === user.id;
  if (user.role === "QA") return qa?.qaId === user.id;
  if (user.role === "SupervisorOperator")
    return Boolean(operator && canSupervisorHandleInspection(user, operator));
  if (user.role === "SupervisorQA")
    return Boolean(qa && canSupervisorHandleInspection(user, qa));
  return true;
}

/**
 * Chỉ cho phép mở vòng tái kiểm tiếp theo khi cặp phiếu tạo nên kết luận NG
 * hiện tại đã được hai Supervisor tương ứng ký. Cùng một quy tắc được dùng
 * ở UI và tầng store để tránh điều hướng trực tiếp bỏ qua ràng buộc.
 */
export function canStartNextNgRound(
  ng: NgCase,
  inspections: Inspection[],
): boolean {
  if (ng.status !== "Open") return false;
  const operator = inspections.find(
    (inspection) => inspection.id === ng.operatorInspectionId,
  );
  const qa = inspections.find(
    (inspection) => inspection.id === (ng.qaInspectionId ?? ng.inspectionId),
  );
  return Boolean(
    operator?.supervisorSignedAt && qa?.supervisorSignedAt,
  );
}

export function validateResults(
  results: ItemResult[],
  items: ChecklistItem[],
  maxPhotos = 3,
  overallPhotos: string[] = [],
  maxOverallPhotos = 6,
): string[] {
  const errors: string[] = [];
  for (const item of items) {
    const result = results.find((entry) => entry.itemNo === item.no);
    if (item.required !== false && !result?.value)
      errors.push(`Mục ${item.no}: chưa chọn kết quả`);
    if (result?.value === "Fail" && !result.note.trim())
      errors.push(`Mục ${item.no}: Fail phải có ghi chú`);
    if (result?.value === "Fail" && result.photos.length === 0)
      errors.push(`Mục ${item.no}: Fail bắt buộc phải có ít nhất 1 ảnh`);
    if (
      item.photoRequired &&
      result?.value &&
      result.value !== "Fail" &&
      result.photos.length === 0
    )
      errors.push(`Mục ${item.no}: bắt buộc phải có ít nhất 1 ảnh`);
    if ((result?.photos.length ?? 0) > maxPhotos)
      errors.push(`Mục ${item.no}: tối đa ${maxPhotos} ảnh`);
  }
  if (overallPhotos.length === 0)
    errors.push(`Tổng quan sản phẩm: bắt buộc phải có ít nhất 1 ảnh`);
  if (overallPhotos.length > maxOverallPhotos)
    errors.push(`Tổng quan sản phẩm: tối đa ${maxOverallPhotos} ảnh`);
  return errors;
}

/**
 * Chuyển kết quả của một điểm kiểm tra. Bằng chứng của Pass và Fail
 * không được dùng lẫn cho nhau; chỉ xóa khi người dùng thực sự
 * đổi kết quả, còn bấm lại cùng kết quả thì giữ nguyên.
 */
export function transitionItemResult(
  current: ItemResult,
  patch: Partial<ItemResult>,
  checkedAt = new Date().toISOString(),
): ItemResult {
  const resultChanged =
    patch.value !== undefined &&
    patch.value !== null &&
    current.value !== null &&
    patch.value !== current.value;
  return {
    ...current,
    ...patch,
    ...(resultChanged ? { note: "", photos: [] } : {}),
    checkedAt,
  };
}

export function validateTemplateForPublish(items: ChecklistItem[]): string | null {
  const activeItems = items.filter((item) => item.active !== false);
  if (!activeItems.length)
    return "Không thể phát hành template không có điểm kiểm tra Active.";
  if (activeItems.some((item) => !item.code.trim() || !item.nameVi.trim()))
    return "Mọi điểm Active phải có mã điểm và tên tiếng Việt.";
  const codes = activeItems.map((item) => item.code.trim().toLowerCase());
  if (new Set(codes).size !== codes.length)
    return "Mã điểm kiểm tra trong cùng phiên bản không được trùng nhau.";
  return null;
}

export function compareInspections(
  operator: Inspection,
  qa: Inspection,
): number[] {
  const operatorByPoint = new Map(
    operator.results.map((result) => [result.itemCode ?? `#${result.itemNo}`, result]),
  );
  const qaByPoint = new Map(
    qa.results.map((result) => [result.itemCode ?? `#${result.itemNo}`, result]),
  );
  const pointKeys = new Set([...operatorByPoint.keys(), ...qaByPoint.keys()]);
  return Array.from(pointKeys).flatMap((pointKey) => {
    const operatorResult = operatorByPoint.get(pointKey);
    const qaResult = qaByPoint.get(pointKey);
    if (!operatorResult || !qaResult || operatorResult.value !== qaResult.value)
      return [operatorResult?.itemNo ?? qaResult?.itemNo ?? 0];
    return [];
  }).filter((itemNo) => itemNo > 0);
}

/**
 * Một cặp phải dùng cùng snapshot checklist, đủ cùng tập điểm và không có
 * kết quả Fail mới được coi là đạt. Hàm này là nguồn quy tắc dùng chung cho
 * đối chiếu, NG và Shipment OK.
 */
export function hasCrossCheckNonConformity(
  operator: Inspection,
  qa: Inspection,
): boolean {
  return (
    operator.templateId !== qa.templateId ||
    operator.results.length !== qa.results.length ||
    compareInspections(operator, qa).length > 0 ||
    hasFailedResult(operator, qa)
  );
}

export function buildNgOutcomeMessage(
  operator: Inspection,
  qa: Inspection,
): string {
  if (operator.templateId !== qa.templateId)
    return "Hệ thống mở NG do hai phiếu dùng phiên bản checklist khác nhau.";
  const mismatchCount = compareInspections(operator, qa).length;
  const matchingFailCount = operator.results.filter((operatorResult) => {
    const qaResult = qa.results.find(
      (entry) => entry.itemNo === operatorResult.itemNo,
    );
    return operatorResult.value === "Fail" && qaResult?.value === "Fail";
  }).length;

  if (mismatchCount && matchingFailCount)
    return `Hệ thống mở NG do kết quả Operator và QA khác nhau tại ${mismatchCount} điểm, đồng thời cả hai cùng ghi nhận ${matchingFailCount} điểm Fail khác.`;
  if (mismatchCount)
    return `Hệ thống mở NG do kết quả Operator và QA khác nhau tại ${mismatchCount} điểm.`;
  if (matchingFailCount)
    return `Hệ thống mở NG do cả Operator và QA cùng ghi nhận ${matchingFailCount} điểm Fail của sản phẩm.`;
  return "Không phát sinh NG.";
}

export function buildNgDescription(
  operator: Inspection,
  qa: Inspection,
  items: ChecklistItem[],
): string {
  const mismatches = compareInspections(operator, qa).sort((a, b) => a - b);
  const mismatchSet = new Set(mismatches);
  const matchingFailures = operator.results
    .filter((operatorResult) => {
      const qaResult = qa.results.find(
        (entry) => entry.itemNo === operatorResult.itemNo,
      );
      return (
        operatorResult.value === "Fail" &&
        qaResult?.value === "Fail" &&
        !mismatchSet.has(operatorResult.itemNo)
      );
    })
    .map((result) => result.itemNo)
    .sort((a, b) => a - b);
  const itemName = (itemNo: number) =>
    items.find(
      (item) =>
        item.no === itemNo &&
        (item.templateId === qa.templateId ||
          item.templateId === operator.templateId),
    )?.nameVi ?? `Điểm ${itemNo}`;
  const clauses: string[] = [];

  if (operator.templateId !== qa.templateId)
    clauses.push(
      `Hai phiếu dùng checklist template khác nhau (${operator.templateId} và ${qa.templateId}).`,
    );

  if (mismatches.length) {
    const details = mismatches.map((itemNo) => {
      const operatorValue =
        operator.results.find((result) => result.itemNo === itemNo)?.value ??
        "Chưa đánh giá";
      const qaValue =
        qa.results.find((result) => result.itemNo === itemNo)?.value ??
        "Chưa đánh giá";
      return `#${itemNo} ${itemName(itemNo)} (Operator: ${operatorValue}, QA: ${qaValue})`;
    });
    clauses.push(`Sai khác tại ${details.join("; ")}.`);
  }

  if (matchingFailures.length) {
    const details = matchingFailures.map(
      (itemNo) => `#${itemNo} ${itemName(itemNo)}`,
    );
    clauses.push(
      `Operator và QA cùng ghi nhận Fail tại ${details.join("; ")}.`,
    );
  }

  return clauses.join(" ") || "Không phát hiện sai khác hoặc điểm Fail.";
}

export function requiredSampleCount(
  productType: Inspection["productType"],
  poQuantity: number,
  config: AppConfig,
): number {
  const rule = config.qaSamplingRules[productType];
  if (!rule.enabled) return 0;
  const rate = rule.rate;
  return Math.ceil((Math.max(0, poQuantity) * rate) / 100);
}

export function isQaSamplingEnabled(
  productType: Inspection["productType"],
  config: AppConfig,
): boolean {
  const rule = config.qaSamplingRules[productType];
  return rule.enabled && rule.rate > 0;
}

/**
 * Một phiên đơn hàng R1 là snapshot nghiệp vụ tại thời điểm bắt đầu.
 * Khi tiếp tục phiên, các trường đầu phiếu phải được kế thừa nguyên vẹn;
 * chỉ Serial mới được nhập cho sản phẩm tiếp theo. Hàm này được dùng ở
 * service layer để Canvas/UI không thể vô tình gửi dữ liệu lệch phiên.
 */
export function validateResumedOrderSession(
  session: OrderWorkSession,
  data: Pick<
    Inspection,
    | "productType"
    | "poNumber"
    | "poQuantity"
    | "partId"
    | "partDescription"
    | "customer"
  > & { templateId?: string },
): string | null {
  if (!["Active", "Paused"].includes(session.status))
    return "Phiên đơn hàng này đã hoàn tất hoặc bị hủy; hãy tạo đơn hàng khác.";
  if (data.productType !== session.productType)
    return "Loại sản phẩm không khớp với phiên đơn hàng đang tiếp tục.";
  if (
    normalizeBusinessValue(data.poNumber) !==
    normalizeBusinessValue(session.poNumber)
  )
    return "Production Order không khớp với phiên đơn hàng đang tiếp tục.";
  if (data.poQuantity !== session.poQuantity)
    return "Quantity không khớp với phiên đơn hàng đang tiếp tục.";
  if (
    normalizeBusinessValue(data.partId) !==
    normalizeBusinessValue(session.partId)
  )
    return "Part No. không khớp với phiên đơn hàng đang tiếp tục.";
  if (data.partDescription.trim() !== session.partDescription.trim())
    return "Mô tả sản phẩm không khớp với phiên đơn hàng đang tiếp tục.";
  if (data.customer.trim() !== session.customer.trim())
    return "Khách hàng không khớp với phiên đơn hàng đang tiếp tục.";
  if (!data.templateId || data.templateId !== session.templateId)
    return "Checklist template không khớp với phiên đơn hàng đang tiếp tục.";
  return null;
}

function inspectionSessionOwnerId(inspection: Inspection): string {
  return inspection.kind === "QA"
    ? inspection.qaId ?? inspection.signedBy ?? ""
    : inspection.operatorId;
}

/**
 * Kiểm tra liên kết snapshot phiên đơn hàng của một phiếu R1 ngay tại service
 * layer. Phiếu R2/R3 được sinh từ hồ sơ NG nên không thuộc phiên đơn hàng R1.
 */
export function validateInspectionOrderSession(
  inspection: Inspection,
  sessions: OrderWorkSession[],
): string | null {
  if (inspection.round !== 1) return null;
  if (!inspection.orderSessionId)
    return "Bản nháp chưa có liên kết phiên đơn hàng. Hãy mở lại từ danh sách đơn hàng đang làm.";
  const session = sessions.find(
    (item) =>
      item.id === inspection.orderSessionId &&
      item.userId === inspectionSessionOwnerId(inspection) &&
      item.role === inspection.kind,
  );
  if (!session)
    return "Không tìm thấy phiên đơn hàng của bản nháp này. Hãy mở lại từ danh sách đơn hàng đang làm.";
  return validateResumedOrderSession(session, inspection);
}

/**
 * Migration dữ liệu mock/Dataverse cũ: trước khi có lookup orderSessionId,
 * tìm đúng snapshot R1 duy nhất theo người thực hiện, vai trò và Production Order.
 * Không tự đoán khi có nhiều kết quả để tránh gắn sai snapshot.
 */
export function attachLegacyOrderSessionLinks(
  inspections: Inspection[],
  sessions: OrderWorkSession[],
): Inspection[] {
  return inspections.map((inspection) => {
    if (inspection.round !== 1 || inspection.orderSessionId) return inspection;
    const ownerId = inspectionSessionOwnerId(inspection);
    const candidates = sessions.filter(
      (session) =>
        session.userId === ownerId &&
        session.role === inspection.kind &&
        session.productType === inspection.productType &&
        session.poQuantity === inspection.poQuantity &&
        normalizeBusinessValue(session.poNumber) ===
          normalizeBusinessValue(inspection.poNumber) &&
        normalizeBusinessValue(session.partId) ===
          normalizeBusinessValue(inspection.partId),
    );
    return candidates.length === 1
      ? { ...inspection, orderSessionId: candidates[0].id }
      : inspection;
  });
}

/**
 * Tìm kiếm theo "bắt đầu bằng" trên TỪNG trường, không phải "chứa" trên chuỗi ghép.
 *
 * Đây là dạng duy nhất delegable trên Dataverse: `StartsWith(cột, giá trị)`.
 * Ghép nhiều trường thành một chuỗi rồi kiểm tra "chứa" không có cột tương ứng
 * để lọc, nên Power Fx buộc phải kéo dữ liệu về máy rồi lọc cục bộ — với bảng
 * lớn sẽ trả kết quả THIẾU mà không báo lỗi.
 */
export function matchesSearchPrefix(
  query: string,
  ...fields: (string | undefined)[]
): boolean {
  const needle = normalizeBusinessValue(query);
  if (!needle) return true;
  return fields.some((field) =>
    normalizeBusinessValue(field ?? "").startsWith(needle),
  );
}

export function normalizeBusinessValue(value: string): string {
  return value.trim().toLocaleUpperCase("vi-VN");
}

export function inspectionProductKey(inspection: Inspection): string {
  return [
    normalizeBusinessValue(inspection.poNumber),
    normalizeBusinessValue(inspection.serial),
  ].join("|");
}

/**
 * BRD v0.3 (FR-10): dòng đơn hàng là PO + Part No., và một Production Order có
 * thể mang nhiều Part No. Quantity, tiến độ Operator và chỉ tiêu lấy mẫu QA đều
 * tính theo dòng này.
 *
 * Đổi lại, một Part No. gõ sai sẽ tách ra thành dòng đơn hàng mới. Giao diện
 * phải cho chọn Part No. từ các giá trị đã có trên PO thay vì gõ tự do.
 */
export function inspectionOrderKey(
  inspection: Pick<Inspection, "poNumber" | "partId">,
): string {
  return [
    normalizeBusinessValue(inspection.poNumber),
    normalizeBusinessValue(inspection.partId),
  ].join("|");
}

export type OrderLineInput = Pick<
  Inspection,
  | "poNumber"
  | "partId"
  | "productType"
  | "poQuantity"
  | "partDescription"
  | "customer"
>;

/**
 * BRD v0.3 (FR-10): một Production Order có thể mang nhiều Part No., nhưng mọi
 * phiếu thuộc cùng một dòng PO + Part No. phải mô tả cùng dòng đơn hàng đó.
 * Ràng buộc đặt ở tầng service để form nhập liệu không thể bỏ qua; UI và store
 * dùng chung đúng hàm này để hai nơi không bao giờ báo lỗi khác nhau.
 */
export function validateOrderConsistency(
  inspections: Inspection[],
  input: OrderLineInput,
  excludeInspectionId?: string,
): string | null {
  const reference = inspections.find(
    (item) =>
      item.id !== excludeInspectionId &&
      item.status !== "Cancelled" &&
      item.status !== "Voided" &&
      inspectionOrderKey(item) === inspectionOrderKey(input),
  );
  if (!reference) return null;
  const sameText = (left: string, right: string) =>
    normalizeBusinessValue(left) === normalizeBusinessValue(right);
  const line = `${input.poNumber} · ${input.partId}`;
  if (reference.productType !== input.productType)
    return `Dòng đơn hàng ${line} đã được ghi nhận cho loại ${reference.productType}.`;
  if (reference.poQuantity !== input.poQuantity)
    return `Quantity của dòng đơn hàng ${line} đã được ghi nhận là ${reference.poQuantity}.`;
  if (!sameText(reference.partDescription, input.partDescription))
    return `Mô tả sản phẩm của dòng đơn hàng ${line} phải thống nhất với phiếu trước.`;
  if (!sameText(reference.customer, input.customer))
    return `Khách hàng của dòng đơn hàng ${line} phải thống nhất với phiếu trước.`;
  return null;
}

export function inspectionUniqueKey(inspection: Pick<Inspection, "poNumber" | "serial" | "kind" | "round">): string {
  return [
    normalizeBusinessValue(inspection.poNumber),
    normalizeBusinessValue(inspection.serial),
    inspection.kind,
    `R${inspection.round}`,
  ].join("|");
}

/** Khóa nghiệp vụ phải được kiểm tra cả với dữ liệu đã lưu, không chỉ lock trong bộ nhớ. */
export function hasActiveInspectionUniqueKey(
  inspections: Inspection[],
  candidate: Pick<Inspection, "poNumber" | "serial" | "kind" | "round">,
): boolean {
  const key = inspectionUniqueKey(candidate);
  return inspections.some(
    (inspection) =>
      inspection.status !== "Cancelled" &&
      inspection.status !== "Voided" &&
      inspectionUniqueKey(inspection) === key,
  );
}

/** Mô phỏng alternate key Dataverse trong service layer của mockup. */
export function tryReserveInspectionKey(
  activeKeys: Set<string>,
  inspection: Pick<Inspection, "poNumber" | "serial" | "kind" | "round">,
): boolean {
  const key = inspectionUniqueKey(inspection);
  if (activeKeys.has(key)) return false;
  activeKeys.add(key);
  return true;
}

export function isActiveDraftReservation(
  inspection: Inspection,
): boolean {
  return inspection.status === "Draft";
}

export function inspectionRoundKey(inspection: Inspection): string {
  return `${inspectionProductKey(inspection)}|R${inspection.round}`;
}

export interface ProductQualityUnit {
  key: string;
  poNumber: string;
  serial: string;
  round: number;
  operator: Inspection;
  qa: Inspection;
  completedAt: string;
  passed: boolean;
  hasFail: boolean;
  mismatchItemNos: number[];
}

/**
 * Tạo kết quả chất lượng ở cấp sản phẩm. Chỉ một cặp Operator + QA đã ký,
 * cùng PO, Serial và vòng kiểm tra mới được đưa vào mẫu số tỷ lệ Pass.
 */
export function buildProductQualityUnits(
  inspections: Inspection[],
): ProductQualityUnit[] {
  const groups = new Map<
    string,
    { operator?: Inspection; qa?: Inspection }
  >();
  for (const inspection of inspections) {
    if (inspection.status === "Cancelled" || inspection.status === "Voided")
      continue;
    if (!inspection.signedAt) continue;
    const key = inspectionRoundKey(inspection);
    const group = groups.get(key) ?? {};
    const field = inspection.kind === "Operator" ? "operator" : "qa";
    const current = group[field];
    if (!current || inspection.updatedAt > current.updatedAt)
      group[field] = inspection;
    groups.set(key, group);
  }

  return Array.from(groups.entries()).flatMap(([key, group]) => {
    if (!group.operator || !group.qa) return [];
    const operator = group.operator;
    const qa = group.qa;
    const operatorItemCodes = new Set(
      operator.results.map((result) => result.itemCode ?? `#${result.itemNo}`),
    );
    const sameChecklist =
      operator.templateId === qa.templateId &&
      operator.results.length === qa.results.length &&
      qa.results.every((result) =>
        operatorItemCodes.has(result.itemCode ?? `#${result.itemNo}`),
      );
    const allEvaluated = [...operator.results, ...qa.results].every(
      (result) => Boolean(result.value),
    );
    const hasFail = [...operator.results, ...qa.results].some(
      (result) => result.value === "Fail",
    );
    const mismatchItemNos = compareInspections(operator, qa);
    return [
      {
        key,
        poNumber: operator.poNumber,
        serial: operator.serial,
        round: operator.round,
        operator,
        qa,
        completedAt: [operator.signedAt!, qa.signedAt!].sort().at(-1)!,
        passed:
          sameChecklist &&
          allEvaluated &&
          !hasFail &&
          mismatchItemNos.length === 0,
        hasFail,
        mismatchItemNos,
      },
    ];
  });
}

/**
 * Đếm lỗi theo sản phẩm + vòng + điểm kiểm tra, không nhân đôi khi Operator
 * và QA cùng ghi nhận Fail tại một điểm.
 */
export function countUniqueFailuresByChecklistItem(
  inspections: Inspection[],
): Map<string, number> {
  const productsByItem = new Map<string, Set<string>>();
  for (const inspection of inspections) {
    if (!inspection.signedAt) continue;
    for (const result of inspection.results) {
      if (result.value !== "Fail") continue;
      const itemKey = `${inspection.templateId}|${result.itemNo}`;
      const products = productsByItem.get(itemKey) ?? new Set<string>();
      products.add(inspectionRoundKey(inspection));
      productsByItem.set(itemKey, products);
    }
  }
  return new Map(
    Array.from(productsByItem, ([itemKey, products]) => [
      itemKey,
      products.size,
    ]),
  );
}

/**
 * Mô phỏng cột bvnv2_islatestround của Dataverse cho dữ liệu mockup.
 * Báo cáo chất lượng chỉ dùng vòng mới nhất của từng PO + Serial + vai trò.
 */
export function latestRoundInspections(
  inspections: Inspection[],
): Inspection[] {
  const latestByUnitAndRole = new Map<string, Inspection>();
  for (const inspection of inspections) {
    if (inspection.status === "Cancelled" || inspection.status === "Voided") continue;
    const key = [
      normalizeBusinessValue(inspection.poNumber),
      normalizeBusinessValue(inspection.serial),
      inspection.kind,
    ].join("|");
    const current = latestByUnitAndRole.get(key);
    if (
      !current ||
      inspection.round > current.round ||
      (inspection.round === current.round &&
        inspection.updatedAt > current.updatedAt)
    )
      latestByUnitAndRole.set(key, inspection);
  }
  const latestIds = new Set(
    Array.from(latestByUnitAndRole.values(), (inspection) => inspection.id),
  );
  return inspections.filter((inspection) => latestIds.has(inspection.id));
}

/**
 * Kết luận chất lượng chỉ thay đổi khi cả Operator và QA của
 * cùng một vòng đã ký gửi. Bản nháp R2/R3 không được làm
 * mất kết luận hoàn thành gần nhất.
 */
export function latestCompletedProductQualityUnits(
  inspections: Inspection[],
): ProductQualityUnit[] {
  const latestByProduct = new Map<string, ProductQualityUnit>();
  for (const unit of buildProductQualityUnits(inspections)) {
    const productKey = inspectionProductKey(unit.operator);
    const current = latestByProduct.get(productKey);
    if (
      !current ||
      unit.round > current.round ||
      (unit.round === current.round && unit.completedAt > current.completedAt)
    )
      latestByProduct.set(productKey, unit);
  }
  return Array.from(latestByProduct.values());
}

/**
 * Kết quả chính thức cho KPI: ngoài việc Operator và QA đã ký gửi, hai
 * Supervisor tương ứng cũng đã ký xác nhận. Kết quả chỉ có hai người kiểm tra
 * ký vẫn được dùng để theo dõi đối chiếu tạm thời, không dùng làm KPI cuối.
 */
export function latestConfirmedProductQualityUnits(
  inspections: Inspection[],
): ProductQualityUnit[] {
  const latestByProduct = new Map<string, ProductQualityUnit>();
  for (const unit of buildProductQualityUnits(inspections)) {
    if (!unit.operator.supervisorSignedAt || !unit.qa.supervisorSignedAt)
      continue;
    const productKey = inspectionProductKey(unit.operator);
    const current = latestByProduct.get(productKey);
    if (
      !current ||
      unit.round > current.round ||
      (unit.round === current.round && unit.completedAt > current.completedAt)
    )
      latestByProduct.set(productKey, unit);
  }
  return Array.from(latestByProduct.values());
}

/**
 * BRD v0.3 (FR-12): khóa ghép cặp là PO + Serial + loại sản phẩm + vòng +
 * template. Hai phiếu thuộc hai vai trò khác nhau và khớp cả năm giá trị mới
 * được đối chiếu. Không phụ thuộc bên nào tạo hoặc gửi trước.
 *
 * Vì template nằm trong khóa, hai phiếu lệch template sẽ KHÔNG ghép cặp và do
 * đó không tự mở NG. Ràng buộc lúc tạo phiếu (createInspection/createQaInspection)
 * là nơi ngăn tình huống đó; `findInspectionsAwaitingCounterpart` là nơi phát
 * hiện phiếu đã gửi mà vẫn không có cặp.
 */
export function findInspectionCounterpart(
  inspections: Inspection[],
  inspection: Inspection,
): Inspection | undefined {
  return inspections.find(
    (item) =>
      item.id !== inspection.id &&
      item.status !== "Cancelled" &&
      item.status !== "Voided" &&
      item.kind !== inspection.kind &&
      item.round === inspection.round &&
      item.productType === inspection.productType &&
      item.templateId === inspection.templateId &&
      normalizeBusinessValue(item.poNumber) ===
        normalizeBusinessValue(inspection.poNumber) &&
      normalizeBusinessValue(item.serial) === normalizeBusinessValue(inspection.serial),
  );
}

export interface AwaitingCounterpart {
  inspection: Inspection;
  /** Phiếu cùng sản phẩm và vòng nhưng lệch loại sản phẩm hoặc template. */
  blockedBy?: Inspection;
  hoursWaiting: number;
}

/**
 * Phiếu đã ký gửi nhưng chưa có phiếu đối ứng để đối chiếu. Sau khi template
 * trở thành một phần của khóa ghép cặp (FR-12), một cặp lệch template sẽ nằm im
 * thay vì mở NG, nên tình trạng này phải hiển thị được thay vì âm thầm chờ.
 */
export function findInspectionsAwaitingCounterpart(
  inspections: Inspection[],
  config: AppConfig,
  now = new Date(),
): AwaitingCounterpart[] {
  const overdueHours = Math.max(0, config.approvalEscalationHours);
  return inspections
    .filter(
      (inspection) =>
        Boolean(inspection.signedAt) &&
        inspection.status !== "Cancelled" &&
        inspection.status !== "Voided" &&
        inspection.status !== "ShipmentOK" &&
        !findInspectionCounterpart(inspections, inspection),
    )
    .map((inspection) => ({
      inspection,
      // Phiếu cùng sản phẩm, cùng vòng, khác vai trò nhưng lệch loại/template:
      // đây là nguyên nhân thường gặp nhất khiến không ghép được cặp.
      blockedBy: inspections.find(
        (item) =>
          item.id !== inspection.id &&
          item.status !== "Cancelled" &&
          item.status !== "Voided" &&
          item.kind !== inspection.kind &&
          item.round === inspection.round &&
          normalizeBusinessValue(item.poNumber) ===
            normalizeBusinessValue(inspection.poNumber) &&
          normalizeBusinessValue(item.serial) ===
            normalizeBusinessValue(inspection.serial) &&
          (item.productType !== inspection.productType ||
            item.templateId !== inspection.templateId),
      ),
      hoursWaiting:
        (now.getTime() - new Date(inspection.signedAt!).getTime()) / 3_600_000,
    }))
    .filter((entry) => Boolean(entry.blockedBy) || entry.hoursWaiting >= overdueHours);
}

export function getQaSamplingProgress(
  inspections: Inspection[],
  poNumber: string,
  partId: string,
  productType: Inspection["productType"],
  poQuantity: number,
  config: AppConfig,
) {
  const lineKey = inspectionOrderKey({ poNumber, partId });
  const qaRecords = inspections.filter(
    (item) =>
      item.kind === "QA" &&
      item.round === 1 &&
      inspectionOrderKey(item) === lineKey &&
      item.status !== "Cancelled" &&
      item.status !== "Voided",
  );
  const reservedSerials = new Set(
    qaRecords
      .filter((item) => item.status !== "Draft" || isActiveDraftReservation(item))
      .map((item) => normalizeBusinessValue(item.serial)),
  );
  const completedSerials = new Set(
    qaRecords
      .filter((item) => Boolean(item.signedAt))
      .map((item) => normalizeBusinessValue(item.serial)),
  );
  return {
    poNumber,
    partId,
    quantity: poQuantity,
    productType,
    completed: completedSerials.size,
    reserved: reservedSerials.size,
    target: requiredSampleCount(productType, poQuantity, config),
  };
}

export function getOperatorOrderProgress(
  inspections: Inspection[],
  poNumber: string,
  partId: string,
  poQuantity: number,
) {
  const lineKey = inspectionOrderKey({ poNumber, partId });
  const records = inspections.filter(
    (item) =>
      item.kind === "Operator" &&
      item.round === 1 &&
      inspectionOrderKey(item) === lineKey &&
      item.status !== "Cancelled" &&
      item.status !== "Voided",
  );
  const reservedSerials = new Set(
    records
      .filter((item) => item.status !== "Draft" || isActiveDraftReservation(item))
      .map((item) => normalizeBusinessValue(item.serial)),
  );
  const completedSerials = new Set(
    records
      .filter((item) => Boolean(item.signedAt))
      .map((item) => normalizeBusinessValue(item.serial)),
  );
  return {
    poNumber,
    partId,
    quantity: poQuantity,
    completed: completedSerials.size,
    reserved: reservedSerials.size,
    target: Math.max(0, poQuantity),
  };
}

export function hasFailedResult(...inspections: Inspection[]): boolean {
  return inspections.some((inspection) =>
    inspection.results.some((result) => result.value === "Fail"),
  );
}

export function canMarkShipmentOk(
  operator: Inspection | undefined,
  qa: Inspection | undefined,
): boolean {
  return Boolean(
    operator?.signedAt &&
      qa?.signedAt &&
      operator.supervisorSignedAt &&
      qa.supervisorSignedAt &&
      !hasCrossCheckNonConformity(operator, qa),
  );
}

export function canSupervisorSign(
  inspection: Inspection | undefined,
  signerId: string | undefined,
): boolean {
  return Boolean(
    inspection &&
      signerId &&
      inspection.signedAt &&
      !inspection.supervisorSignedAt &&
      !["Draft", "Cancelled", "Voided", "ShipmentOK"].includes(
        inspection.status,
      ) &&
      inspection.approverId === signerId,
  );
}
