import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  canMarkShipmentOk,
  canEditInspection,
  canExportReports,
  canStartNextNgRound,
  canSupervisorHandleInspection,
  canViewNgCase,
  canViewInspectionInHistory,
  buildNgOutcomeMessage,
  compareInspections,
  countUniqueFailuresByChecklistItem,
  evidenceQueueBlockReason,
  findInspectionCounterpart,
  findInspectionsAwaitingCounterpart,
  getQaSamplingProgress,
  getOperatorOrderProgress,
  hasFailedResult,
  isQaSamplingEnabled,
  latestConfirmedProductQualityUnits,
  latestRoundInspections,
  latestCompletedProductQualityUnits,
  inspectionProductKey as inspectionUnitKey,
  inspectionOrderKey,
  inspectionUniqueKey,
  isActiveDraftReservation,
  isSupervisorRole,
  matchesSearchPrefix,
  normalizeBusinessValue,
  transitionItemResult,
  validateOrderConsistency,
  validateResults,
} from "./domain";
import {
  MAX_PHOTOS_PER_POINT,
  MIN_PHOTOS_PER_POINT,
  StoreProvider,
} from "./store";
import { useStore } from "./storeContext";
import { notificationTypeLabel } from "./notifications";
import type {
  AppNotification,
  ChecklistItem,
  ChecklistTemplate,
  EvidenceQueueItem,
  EvidenceSyncStatus,
  Inspection,
  InspectionStatus,
  ItemResult,
  NgCase,
  OrderWorkSession,
  ProductType,
  ProductionLine,
  Role,
  User,
  WorkShift,
} from "./types";

type Route =
  | "dashboard"
  | "new"
  | "inspection"
  | "qa-queue"
  | "qa-inspection"
  | "ng"
  | "approval"
  | "notifications"
  | "history"
  | "reports"
  | "templates"
  | "admin";

type HistoryPreset =
  | "Draft"
  | "PendingSupervisor"
  | "Signed"
  | "ShipmentOK"
  | "ShipmentOKRecent";

const DRAFT_AUTOSAVE_ERROR_EVENT = "bvn:draft-autosave-error";
// Below this width the sidebar is an overlay drawer (see styles.css @media
// (max-width: 900px)); at or above it the sidebar pushes the content.
const DRAWER_MEDIA_QUERY = "(max-width: 900px)";
const isDrawerViewport = () =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia(DRAWER_MEDIA_QUERY).matches;

const historyPresetId = (preset: HistoryPreset) => `history-filter:${preset}`;

function parseHistoryPreset(value?: string): HistoryPreset | undefined {
  if (!value?.startsWith("history-filter:")) return undefined;
  const preset = value.slice("history-filter:".length);
  return ["Draft", "PendingSupervisor", "Signed", "ShipmentOK", "ShipmentOKRecent"].includes(
    preset,
  )
    ? (preset as HistoryPreset)
    : undefined;
}

function catalogDisplayName<T extends { code: string; name: string }>(
  items: T[],
  code: string,
): string {
  return items.find((item) => item.code === code)?.name ?? code;
}

const statusLabel: Record<InspectionStatus, string> = {
  Draft: "Bản nháp",
  Cancelled: "Đã hủy",
  Voided: "Đã vô hiệu",
  Submitted: "Chờ đối ứng",
  CrossCheckFailed: "NG đang mở",
  PendingSupervisorConfirmation: "Đã đối chiếu · Chờ Supervisor",
  ShipmentOK: "Shipment OK",
};
const visibleStatusEntries = Object.entries(statusLabel) as [InspectionStatus, string][];
const roleLabel: Record<Role, string> = {
  Operator: "Nhân viên kiểm tra",
  QA: "QA",
  SupervisorOperator: "Giám sát Operator",
  SupervisorQA: "Giám sát QA",
  QualityManager: "Quản lý chất lượng",
  Admin: "Quản trị viên",
};

function Icon({ name }: { name: string }) {
  const icons: Record<string, ReactNode> = {
    dashboard: "▦",
    add: "+",
    checklist: "☑",
    qa: "◎",
    ng: "⚠",
    approval: "✓",
    history: "↺",
    reports: "▥",
    templates: "▤",
    admin: "⚙",
    logout: "↪",
    bell: "♢",
    menu: "☰",
    search: "⌕",
    back: "←",
    close: "×",
    photo: "▧",
    scan: "⌗",
    sign: "✎",
    download: "⇩",
  };
  return (
    <span className="icon" aria-hidden>
      {icons[name] ?? "•"}
    </span>
  );
}

function StatusChip({ status }: { status: InspectionStatus }) {
  return (
    <span className={`status status-${status}`}>{statusLabel[status]}</span>
  );
}
function InspectionWorkflowStatus({
  inspection,
  inspections,
}: {
  inspection: Inspection;
  inspections: Inspection[];
}) {
  if (
    ["Draft", "Cancelled", "Voided", "ShipmentOK"].includes(
      inspection.status,
    )
  )
    return <StatusChip status={inspection.status} />;

  const counterpart = findInspectionCounterpart(inspections, inspection);
  const pairLabel =
    inspection.status === "Submitted"
      ? "Chờ đối ứng"
      : inspection.status === "CrossCheckFailed"
        ? "NG đang mở"
        : "Đã đối chiếu";
  const pairClass =
    inspection.status === "Submitted"
      ? "waiting"
      : inspection.status === "CrossCheckFailed"
        ? "ng"
        : "waiting";
  const hasSubmittedCounterpart = Boolean(counterpart?.signedAt);
  const confirmedCount = hasSubmittedCounterpart
    ? [inspection, counterpart].filter((item) => item?.supervisorSignedAt).length
    : Number(Boolean(inspection.supervisorSignedAt));
  const supervisorLabel = hasSubmittedCounterpart
    ? confirmedCount === 2
      ? "Supervisor 2/2"
      : `Chờ Supervisor · ${confirmedCount}/2`
    : inspection.supervisorSignedAt
      ? "Supervisor đã xác nhận"
      : "Chờ Supervisor";

  return (
    <span className="workflow-statuses">
      <span className={`status workflow-pair ${pairClass}`}>{pairLabel}</span>
      <span
        className={`status workflow-supervisor ${hasSubmittedCounterpart && confirmedCount === 2 ? "confirmed" : inspection.supervisorSignedAt && !hasSubmittedCounterpart ? "confirmed" : "pending"}`}
      >
        {supervisorLabel}
      </span>
    </span>
  );
}
function SupervisorConfirmStatus({ inspection }: { inspection: Inspection }) {
  const signed = Boolean(inspection.supervisorSignedAt);
  return (
    <span
      className={`status supervisor-confirm-status ${signed ? "signed" : "waiting"}`}
    >
      {signed ? "Đã xác nhận" : "Chờ xác nhận"}
    </span>
  );
}
function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="empty">
      <span>◇</span>
      <p>{children}</p>
    </div>
  );
}
function PageHead({
  eyebrow,
  title,
  leadingAction,
  children,
}: {
  eyebrow?: string;
  title: string;
  leadingAction?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="page-head">
      <div className="page-head-main">
        {leadingAction && (
          <div className="page-head-leading">{leadingAction}</div>
        )}
        <div className="page-head-copy">
          <small>{eyebrow}</small>
          <h1>{title}</h1>
        </div>
      </div>
      <div className="head-actions">{children}</div>
    </div>
  );
}
function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
function Modal({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <section
        className={`modal ${wide ? "wide" : ""}`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <header>
          <h2>{title}</h2>
          <button className="icon-btn" aria-label="Đóng" onClick={onClose}>
            <Icon name="close" />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}

type DialogOptions = {
  title: string;
  message: string;
  confirmLabel?: string;
  initialValue?: string;
};

type DialogRequest = DialogOptions & {
  kind: "confirm" | "prompt";
  resolve: (value: boolean | string | null) => void;
};

const AppDialogContext = createContext<{
  confirm: (options: DialogOptions) => Promise<boolean>;
  requestText: (options: DialogOptions) => Promise<string | null>;
} | null>(null);

function AppDialogProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<DialogRequest | null>(null);
  const [textValue, setTextValue] = useState("");
  const open = useCallback(
    (kind: DialogRequest["kind"], options: DialogOptions) =>
      new Promise<boolean | string | null>((resolve) => {
        setTextValue(options.initialValue ?? "");
        setRequest({ ...options, kind, resolve });
      }),
    [],
  );
  const close = (value: boolean | string | null) => {
    request?.resolve(value);
    setRequest(null);
  };

  return (
    <AppDialogContext.Provider
      value={{
        confirm: (options) => open("confirm", options) as Promise<boolean>,
        requestText: (options) => open("prompt", options) as Promise<string | null>,
      }}
    >
      {children}
      {request && (
        <Modal title={request.title} onClose={() => close(request.kind === "confirm" ? false : null)}>
          <p className="dialog-message">{request.message}</p>
          {request.kind === "prompt" && (
            <input
              autoFocus
              value={textValue}
              onChange={(event) => setTextValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") close(textValue.trim());
              }}
            />
          )}
          <div className="modal-actions">
            <button
              type="button"
              className="btn ghost"
              onClick={() => close(request.kind === "confirm" ? false : null)}
            >
              Hủy
            </button>
            <button
              type="button"
              className="btn primary"
              onClick={() =>
                close(request.kind === "confirm" ? true : textValue.trim())
              }
              disabled={request.kind === "prompt" && !textValue.trim()}
            >
              {request.confirmLabel ?? (request.kind === "prompt" ? "Xác nhận mã" : "Xác nhận")}
            </button>
          </div>
        </Modal>
      )}
    </AppDialogContext.Provider>
  );
}

function useAppDialog() {
  const value = useContext(AppDialogContext);
  if (!value) throw new Error("AppDialogProvider is missing");
  return value;
}

/**
 * BRD v0.3 (FR-08, FR-15): xác nhận là một nút bấm ghi lại danh tính người xác
 * nhận và thời điểm, không phải ảnh chữ ký. Hộp thoại này chỉ nêu rõ người đang
 * xác nhận, thời điểm và ý nghĩa của hành động trước khi ghi nhận.
 */
function ConfirmSignoffModal({
  title,
  signer,
  statement,
  confirmLabel,
  onClose,
  onConfirm,
}: {
  title: string;
  signer: User;
  statement: string;
  confirmLabel: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const [confirmedAt, setConfirmedAt] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setConfirmedAt(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <Modal title={title} onClose={onClose}>
      <div className="confirm-identity">
        <span>Người xác nhận</span>
        <b>
          {signer.name} · {signer.id}
        </b>
        <small>
          Ghi nhận lúc {confirmedAt.toLocaleString("vi-VN")} · {roleLabel[signer.role]}
        </small>
      </div>
      <p className="dialog-message">{statement}</p>
      <div className="modal-actions">
        <button type="button" className="btn ghost" onClick={onClose}>
          Quay lại
        </button>
        <button type="button" className="btn success" onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

const MAX_CAPTURE_SOURCE_BYTES = 15 * 1024 * 1024;
const MAX_CAPTURE_EDGE = 1600;
const CAPTURE_JPEG_QUALITY = 0.78;

function fileToDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith("image/"))
    return Promise.reject(new Error("Chỉ chấp nhận tệp ảnh."));
  if (file.size > MAX_CAPTURE_SOURCE_BYTES)
    return Promise.reject(new Error("Ảnh nguồn không được vượt quá 15 MB."));

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Không thể đọc tệp ảnh."));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error("Tệp đã chọn không phải ảnh hợp lệ."));
      image.onload = () => {
        const longestEdge = Math.max(image.naturalWidth, image.naturalHeight);
        const scale = Math.min(1, MAX_CAPTURE_EDGE / longestEdge);
        const width = Math.max(1, Math.round(image.naturalWidth * scale));
        const height = Math.max(1, Math.round(image.naturalHeight * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext("2d");
        if (!context) {
          reject(new Error("Trình duyệt không thể xử lý ảnh này."));
          return;
        }
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, width, height);
        context.drawImage(image, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", CAPTURE_JPEG_QUALITY));
      };
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function PhotoCapture({
  photos,
  maxPhotos,
  disabled,
  compact = false,
  queueScope,
  onQueueStatusChange,
  onChange,
}: {
  photos: string[];
  maxPhotos: number;
  disabled: boolean;
  compact?: boolean;
  queueScope: string;
  onQueueStatusChange?: (
    scope: string,
    status: EvidenceSyncStatus | null,
  ) => void;
  onChange: (photos: string[]) => void;
}) {
  const [captureError, setCaptureError] = useState("");
  const [queue, setQueue] = useState<EvidenceQueueItem[]>([]);
  useEffect(
    () => () => onQueueStatusChange?.(queueScope, null),
    [onQueueStatusChange, queueScope],
  );
  const latestQueueStatus = queue.at(-1)?.status;
  const uploadStatusLabel: Record<EvidenceSyncStatus, string> = {
    Pending: "Chờ tải",
    Uploading: "Đang tải",
    Synced: "Đã đồng bộ",
    Error: "Tải lỗi · chọn lại để thử lại",
  };
  const capture = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const remaining = Math.max(0, maxPhotos - photos.length);
    const files = Array.from(input.files ?? []).slice(0, remaining);
    if (!files.length) {
      input.value = "";
      return;
    }
    const queued = files.map<EvidenceQueueItem>((file, index) => ({
      id: `${queueScope}-${Date.now()}-${index}`,
      scope: queueScope,
      fileName: file.name,
      status: "Pending",
    }));
    setQueue(queued);
    setCaptureError("");
    onQueueStatusChange?.(queueScope, "Pending");
    try {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      setQueue(queued.map((item) => ({ ...item, status: "Uploading" })));
      onQueueStatusChange?.(queueScope, "Uploading");
      const preparedPhotos = await Promise.all(files.map(fileToDataUrl));
      onChange([...photos, ...preparedPhotos]);
      setQueue(queued.map((item) => ({ ...item, status: "Synced" })));
      onQueueStatusChange?.(queueScope, "Synced");
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Không thể xử lý ảnh đã chọn.";
      setCaptureError(message);
      setQueue(
        queued.map((item) => ({ ...item, status: "Error", error: message })),
      );
      onQueueStatusChange?.(queueScope, "Error");
    }
    input.value = "";
  };
  const uploadBusy = ["Pending", "Uploading"].includes(
    latestQueueStatus ?? "",
  );
  return (
    <div
      className={`photo-capture ${compact ? "compact" : ""}`}
      aria-busy={uploadBusy}
    >
      {!disabled && photos.length < maxPhotos && (
        <label className={`photo-button ${uploadBusy ? "disabled" : ""}`}>
          <Icon name="photo" />
          <span>{captureError ? "Thử lại" : "Chụp ảnh"}</span>
          <small>
            {photos.length}/{maxPhotos}
          </small>
          <input
            type="file"
            accept="image/*"
            capture="environment"
            onChange={capture}
            disabled={uploadBusy}
          />
        </label>
      )}
      {photos.length > 0 && (
        <div className="photo-previews">
          {photos.map((photo, index) => (
            <figure key={`${photo.slice(0, 32)}-${index}`}>
              {photo.startsWith("data:image/") || photo.startsWith("blob:") ? (
                <img src={photo} alt={`Ảnh kiểm tra ${index + 1}`} />
              ) : (
                <div className="photo-fallback">
                  <Icon name="photo" />
                  <small>Ảnh cũ</small>
                </div>
              )}
              <figcaption>Ảnh {index + 1}</figcaption>
              {!disabled && (
                <button
                  type="button"
                  aria-label={`Xóa ảnh ${index + 1}`}
                  onClick={() =>
                    onChange(
                      photos.filter((_, itemIndex) => itemIndex !== index),
                    )
                  }
                >
                  ×
                </button>
              )}
            </figure>
          ))}
        </div>
      )}
      {latestQueueStatus && (
        <div className={`evidence-upload-status status-${latestQueueStatus.toLowerCase()}`}>
          {uploadStatusLabel[latestQueueStatus]}
        </div>
      )}
      {captureError && <div className="alert error" role="alert">{captureError}</div>}
    </div>
  );
}

function ProductOverviewPhotos({
  photos,
  maxPhotos,
  disabled,
  onQueueStatusChange,
  onChange,
}: {
  photos: string[];
  maxPhotos: number;
  disabled: boolean;
  onQueueStatusChange?: (
    scope: string,
    status: EvidenceSyncStatus | null,
  ) => void;
  onChange: (photos: string[]) => void;
}) {
  return (
    <section className="product-overview-photos">
      <header>
        <span className="overview-photo-icon">
          <Icon name="photo" />
        </span>
        <div>
          <h2>Tổng quan sản phẩm</h2>
          <p>
            Ảnh tổng thể sản phẩm sau kiểm tra · Bắt buộc ít nhất 1 ảnh · Tối đa{" "}
            {maxPhotos} ảnh
          </p>
        </div>
        <span className="overview-photo-count">{photos.length}/{maxPhotos}</span>
      </header>
      <PhotoCapture
        photos={photos}
        maxPhotos={maxPhotos}
        disabled={disabled}
        queueScope="overview"
        onQueueStatusChange={onQueueStatusChange}
        onChange={onChange}
      />
      {disabled && photos.length === 0 && (
        <p className="overview-empty">Phiếu này không có ảnh tổng quan sản phẩm.</p>
      )}
    </section>
  );
}

type DraftSaveStatus = "saved" | "saving" | "error";

function inspectionMessageTone(message: string): "error" | "success" | "warning" {
  const normalizedMessage = message.toLocaleLowerCase("vi-VN");
  if (
    normalizedMessage.includes("mở ng") ||
    normalizedMessage.includes("sai khác") ||
    normalizedMessage.includes("còn fail")
  )
    return "error";
  if (
    message.startsWith("Đã") ||
    message.includes("Kết quả đồng nhất")
  )
    return "success";
  return "warning";
}

function inspectionDraftFingerprint(inspection?: Inspection) {
  if (!inspection) return "";
  const { updatedAt: _updatedAt, ...content } = inspection;
  return JSON.stringify(content);
}

function useInspectionAutosave(
  draft: Inspection | undefined,
  persisted: Inspection | undefined,
  enabled: boolean,
  saveInspection: (inspection: Inspection) => string | null,
) {
  const [status, setStatus] = useState<DraftSaveStatus>("saved");
  const timerRef = useRef<number | undefined>(undefined);
  const pendingRef = useRef<Inspection | undefined>(undefined);
  const saveRef = useRef(saveInspection);
  saveRef.current = saveInspection;
  const draftFingerprint = inspectionDraftFingerprint(draft);
  const persistedFingerprint = inspectionDraftFingerprint(persisted);

  useEffect(() => {
    if (!draft || !enabled) {
      window.clearTimeout(timerRef.current);
      pendingRef.current = undefined;
      setStatus("saved");
      return;
    }
    if (draftFingerprint === persistedFingerprint) {
      pendingRef.current = undefined;
      setStatus("saved");
      return;
    }

    pendingRef.current = draft;
    setStatus("saving");
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      const pending = pendingRef.current;
      pendingRef.current = undefined;
      const error = pending ? saveRef.current(pending) : null;
      setStatus(error ? "error" : "saved");
    }, 800);

    return () => window.clearTimeout(timerRef.current);
  }, [draftFingerprint, persistedFingerprint, enabled]);

  useEffect(
    () => () => {
      window.clearTimeout(timerRef.current);
      const pending = pendingRef.current;
      const error = pending ? saveRef.current(pending) : null;
      // Khi rời màn hình, component kiểm tra đã bị gỡ nên không thể hiển thị
      // lỗi cục bộ. Chuyển lỗi lên Shell để người dùng biết bản nháp chưa lưu.
      if (error)
        window.dispatchEvent(
          new CustomEvent<string>(DRAFT_AUTOSAVE_ERROR_EVENT, {
            detail: error,
          }),
        );
    },
    [],
  );

  const saveNow = (value: Inspection) => {
    window.clearTimeout(timerRef.current);
    pendingRef.current = undefined;
    const error = saveRef.current(value);
    setStatus(error ? "error" : "saved");
    return error;
  };

  return { status, saveNow };
}

function DraftSaveIndicator({ status }: { status: DraftSaveStatus }) {
  return (
    <div className={`draft-save-status ${status}`} role="status" aria-live="polite">
      <span />
      {status === "saving"
        ? "Đang tự lưu…"
        : status === "error"
          ? "Không thể lưu bản nháp"
          : "Đã lưu tự động"}
    </div>
  );
}

function ItemGuidance({ item }: { item: ChecklistItem }) {
  if (!item.description && !item.illustrationImage) return null;
  return (
    <div className="item-guidance">
      {item.illustrationImage && (
        <img src={item.illustrationImage} alt={`Ảnh mẫu ${item.nameVi}`} />
      )}
      {item.description && <p>{item.description}</p>}
    </div>
  );
}

function UserAvatar({ user, className = "" }: { user: User; className?: string }) {
  const initials = user.name
    .split(" ")
    .slice(-2)
    .map((part) => part[0])
    .join("");
  return (
    <span className={`user-avatar ${className}`}>
      {user.avatar ? <img src={user.avatar} alt={user.name} /> : initials}
    </span>
  );
}

function ProfileModal({ user, onClose }: { user: User; onClose: () => void }) {
  const { users, updateUser, changeOwnPassword } = useStore();
  const supervisor = users.find((item) => item.id === user.supervisorId);
  const [currentPassword, setCurrentPassword] = useState(""),
    [newPassword, setNewPassword] = useState(""),
    [confirmPassword, setConfirmPassword] = useState(""),
    [message, setMessage] = useState(""),
    [isError, setIsError] = useState(false);
  const updateAvatar = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setIsError(true);
      setMessage("Chỉ chấp nhận tệp ảnh.");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setIsError(true);
      setMessage("Ảnh đại diện không được vượt quá 2 MB.");
      return;
    }
    const error = updateUser(user.id, { avatar: await fileToDataUrl(file) });
    setIsError(Boolean(error));
    setMessage(error ?? "Đã cập nhật ảnh đại diện.");
    input.value = "";
  };
  const submitPassword = (event: FormEvent) => {
    event.preventDefault();
    if (newPassword !== confirmPassword) {
      setIsError(true);
      setMessage("Xác nhận mật khẩu mới không khớp.");
      return;
    }
    const error = changeOwnPassword(currentPassword, newPassword);
    setIsError(Boolean(error));
    setMessage(error ?? "Đã đổi mật khẩu. Lần đăng nhập sau hãy dùng mật khẩu mới.");
    if (!error) {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    }
  };
  return (
    <Modal title="Thông tin cá nhân" onClose={onClose} wide>
      <div className="profile-head">
        <UserAvatar user={user} className="profile-avatar" />
        <div>
          <b>{user.name}</b>
          <span>{user.id} · {roleLabel[user.role]}</span>
          <div>
            <label className="btn small ghost">
              Thay ảnh đại diện
              <input type="file" accept="image/*" onChange={updateAvatar} />
            </label>
            {user.avatar && (
              <button
                type="button"
                className="btn small danger-outline"
                onClick={() => {
                  const error = updateUser(user.id, { avatar: undefined });
                  setIsError(Boolean(error));
                  setMessage(error ?? "Đã xóa ảnh đại diện.");
                }}
              >
                Xóa ảnh
              </button>
            )}
          </div>
        </div>
      </div>
      <div className="profile-info-grid">
        <InfoRow label="Email thông báo" value={user.email} />
        <InfoRow label="Line" value={user.line} />
        <InfoRow label="Shift" value={user.shift} />
        {user.supervisorId && (
          <InfoRow
            label="Supervisor phụ trách"
            value={`${supervisor?.name ?? user.supervisorId} · ${user.supervisorId}`}
          />
        )}
        <InfoRow label="Trạng thái" value={user.active ? "Hoạt động" : "Đã khóa"} />
      </div>
      <form className="password-change" onSubmit={submitPassword}>
        <h3>Đổi mật khẩu nội bộ</h3>
        <div className="form-grid">
          <Field label="Mật khẩu hiện tại *">
            <input
              required
              type="password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
            />
          </Field>
          <Field label="Mật khẩu mới *" hint="Tối thiểu 6 ký tự">
            <input
              required
              minLength={6}
              type="password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
            />
          </Field>
          <Field label="Xác nhận mật khẩu mới *">
            <input
              required
              minLength={6}
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
            />
          </Field>
        </div>
        {message && <div className={`alert ${isError ? "error" : "success"}`}>{message}</div>}
        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onClose}>
            Đóng
          </button>
          <button className="btn primary">Cập nhật mật khẩu</button>
        </div>
      </form>
    </Modal>
  );
}

const navByRole: Record<Role, Route[]> = {
  Operator: ["dashboard", "new", "history"],
  QA: ["dashboard", "qa-queue", "history"],
  SupervisorOperator: ["dashboard", "approval", "notifications", "history"],
  SupervisorQA: ["dashboard", "approval", "notifications", "history"],
  QualityManager: ["dashboard", "reports"],
  Admin: ["templates", "admin"],
};
const routeAccessByRole: Record<Role, Route[]> = {
  Operator: ["dashboard", "new", "inspection", "history", "ng"],
  QA: ["dashboard", "qa-queue", "qa-inspection", "history", "ng"],
  SupervisorOperator: ["dashboard", "approval", "notifications", "history", "ng"],
  SupervisorQA: ["dashboard", "approval", "notifications", "history", "ng"],
  QualityManager: ["dashboard", "reports"],
  Admin: ["templates", "admin"],
};
const defaultRouteByRole: Record<Role, Route> = {
  Operator: "dashboard",
  QA: "dashboard",
  SupervisorOperator: "dashboard",
  SupervisorQA: "dashboard",
  QualityManager: "dashboard",
  Admin: "templates",
};
const navMeta: Record<Route, [string, string]> = {
  dashboard: ["dashboard", "Tổng quan"],
  new: ["add", "Kiểm tra"],
  inspection: ["checklist", "Phiếu kiểm tra"],
  "qa-queue": ["qa", "Kiểm tra QA"],
  "qa-inspection": ["qa", "Đối chiếu QA"],
  ng: ["ng", "Quản lý NG"],
  approval: ["approval", "Xác nhận phiếu"],
  notifications: ["bell", "Thông báo"],
  history: ["history", "Lịch sử"],
  reports: ["reports", "Báo cáo"],
  templates: ["templates", "Mẫu checklist"],
  admin: ["admin", "Quản trị"],
};

function Login() {
  const { login } = useStore();
  const [id, setId] = useState("OP001"),
    [password, setPassword] = useState("demo"),
    [error, setError] = useState(""),
    [quickOpen, setQuickOpen] = useState(false);
  const quickAccounts = [
    { id: "OP001", name: "Nguyễn Văn An", role: "Operator" },
    { id: "QA001", name: "Trần Thu Hà", role: "QA" },
    { id: "SUP001", name: "Lê Minh Quân", role: "Supervisor Operator" },
    { id: "SUPQA001", name: "Vũ Thanh Lan", role: "Supervisor QA" },
    { id: "QM001", name: "Phạm Ngọc Mai", role: "Quality Manager" },
    { id: "ADM001", name: "Đỗ Anh Tuấn", role: "Admin" },
  ];
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError(login(id, password) ?? "");
  };
  const quickLogin = (account: string) => {
    setId(account);
    setPassword("demo");
    setQuickOpen(false);
    setError(login(account, "demo") ?? "");
  };
  return (
    <main className={`login-page ${quickOpen ? "has-quick-list" : ""}`}>
      <section className="login-card">
        <div className="login-brand">
          <div className="brand-mark">BVN</div>
          <div>
            <strong>ONLINE CHECKLIST</strong>
            <span>QUALITY CONTROL</span>
          </div>
        </div>
        <div className="login-title">
          <h1>Đăng nhập</h1>
        </div>
        <form onSubmit={submit}>
          <Field label="Tài khoản nội bộ">
            <input
              value={id}
              onChange={(e) => setId(e.target.value)}
              autoFocus
            />
          </Field>
          <Field label="Mật khẩu">
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          {error && <div className="alert error">{error}</div>}
          <button className="btn primary full" type="submit">
            Đăng nhập
          </button>
        </form>
        <div className="quick-login">
          <button
            type="button"
            className="quick-login-trigger"
            aria-expanded={quickOpen}
            onClick={() => setQuickOpen(!quickOpen)}
          >
            <span>
              <Icon name="add" /> Đăng nhập nhanh
            </span>
            <i>{quickOpen ? "⌃" : "⌄"}</i>
          </button>
          {quickOpen && (
            <div className="quick-account-list">
              {quickAccounts.map((account) => (
                <button
                  type="button"
                  key={account.id}
                  onClick={() => quickLogin(account.id)}
                >
                  <span className="quick-avatar">
                    {account.name
                      .split(" ")
                      .slice(-2)
                      .map((part) => part[0])
                      .join("")}
                  </span>
                  <span>
                    <b>{account.name}</b>
                    <small>
                      {account.id} · {account.role}
                    </small>
                  </span>
                  <i>→</i>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}

function Shell() {
  const {
    currentUser,
    persistenceError,
    logout,
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
    productionLines,
    workShifts,
  } = useStore();
  const [route, setRoute] = useState<Route>(
      () => defaultRouteByRole[currentUser?.role ?? "Operator"],
    ),
    [selectedId, setSelectedId] = useState<string>(),
    // Sidebar/drawer state. Desktop (> 900px) starts open (pushes content);
    // tablet/phone starts closed (overlay drawer). The hamburger toggles both.
    [navOpen, setNavOpen] = useState(() => !isDrawerViewport()),
    [showNotifications, setShowNotifications] = useState(false),
    [profileOpen, setProfileOpen] = useState(false),
    [draftAutosaveError, setDraftAutosaveError] = useState("");
  useEffect(() => {
    const reportAutosaveError = (event: Event) =>
      setDraftAutosaveError(
        (event as CustomEvent<string>).detail ||
          "Không thể lưu bản nháp trước khi rời màn hình.",
      );
    window.addEventListener(DRAFT_AUTOSAVE_ERROR_EVENT, reportAutosaveError);
    return () =>
      window.removeEventListener(DRAFT_AUTOSAVE_ERROR_EVENT, reportAutosaveError);
  }, []);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia(DRAWER_MEDIA_QUERY);
    const followViewport = (event: MediaQueryListEvent) =>
      setNavOpen(!event.matches);
    media.addEventListener("change", followViewport);
    return () => media.removeEventListener("change", followViewport);
  }, []);
  useEffect(() => {
    if (!currentUser) return;
    setRoute(defaultRouteByRole[currentUser.role]);
    setSelectedId(undefined);
    setShowNotifications(false);
    setProfileOpen(false);
  }, [currentUser?.id, currentUser?.role]);
  if (!currentUser) return <Login />;
  const canOpenRoute = (candidate: Route) =>
    routeAccessByRole[currentUser.role].includes(candidate);
  const allowed = navByRole[currentUser.role];
  const currentLineName = catalogDisplayName(productionLines, currentUser.line);
  const currentShiftName = catalogDisplayName(workShifts, currentUser.shift);
  const effectiveRoute = canOpenRoute(route)
    ? route
    : defaultRouteByRole[currentUser.role];
  const activeNavRoute: Route =
    effectiveRoute === "inspection"
      ? "new"
      : effectiveRoute === "qa-inspection"
        ? "qa-queue"
        : effectiveRoute;
  const go = (next: Route, id?: string) => {
    const safeRoute = canOpenRoute(next)
      ? next
      : defaultRouteByRole[currentUser.role];
    setRoute(safeRoute);
    setSelectedId(safeRoute === next ? id : undefined);
    if (isDrawerViewport()) setNavOpen(false);
    window.scrollTo(0, 0);
  };
  const content = (() => {
    switch (effectiveRoute) {
      case "dashboard":
        return <Dashboard go={go} />;
      case "new":
        return <NewInspection draftId={selectedId} go={go} />;
      case "inspection":
        return <InspectionWorkspace id={selectedId} go={go} />;
      case "qa-queue":
        return <NewInspection draftId={selectedId} go={go} kind="QA" />;
      case "qa-inspection":
        return <QaInspection id={selectedId} go={go} />;
      case "ng":
        return <NgCases id={selectedId} go={go} />;
      case "approval":
        return <SupervisorConfirmation id={selectedId} go={go} />;
      case "notifications":
        return <NotificationsPage go={go} />;
      case "history":
        return <History id={selectedId} go={go} />;
      case "reports":
        return <Reports id={selectedId} />;
      case "templates":
        return <Templates />;
      case "admin":
        return <Admin />;
    }
  })();
  const unreadCount = notifications.filter((item) => !item.readAt).length;
  const openNotification = (notification: AppNotification) => {
    markNotificationRead(notification.id);
    setShowNotifications(false);
    go(notification.target, notification.recordId);
  };
  return (
    <div className={`app-shell ${navOpen ? "nav-open" : "nav-closed"}`}>
      <header className="topbar">
        <button
          className="icon-btn menu-btn"
          aria-label={navOpen ? "Đóng menu" : "Mở menu"}
          aria-expanded={navOpen}
          aria-controls="app-sidebar"
          onClick={() => setNavOpen(!navOpen)}
        >
          <Icon name="menu" />
        </button>
        <button
          className="top-brand"
          aria-label="Về màn hình mặc định"
          onClick={() => go(defaultRouteByRole[currentUser.role])}
        >
          <b>BVN</b>
          <span>
            ONLINE CHECKLIST <small>QUALITY CONTROL</small>
          </span>
        </button>
        <div className="top-context">
          <span>{currentLineName}</span>
          <i /> <span>{currentShiftName}</span>
        </div>
        <div className="top-actions">
          {(["Operator", "QA"].includes(currentUser.role) ||
            isSupervisorRole(currentUser.role)) && (
          <div className="notification-wrap">
            <button
              className="icon-btn notification"
              aria-label={`Thông báo${unreadCount ? `, ${unreadCount} chưa đọc` : ""}`}
              aria-expanded={showNotifications}
              onClick={() => setShowNotifications(!showNotifications)}
            >
              <Icon name="bell" />
              {unreadCount > 0 && <em>{unreadCount}</em>}
            </button>
            {showNotifications && (
              <div className="notification-pop">
                <div className="notification-pop-head">
                  <strong>Thông báo</strong>
                  {unreadCount > 0 && (
                    <button onClick={markAllNotificationsRead}>
                      Đánh dấu tất cả đã đọc
                    </button>
                  )}
                </div>
                {notifications.length ? (
                  notifications.slice(0, 10).map((note) => (
                    <button
                      type="button"
                      className={`notification-item ${note.readAt ? "read" : "unread"}`}
                      key={note.id}
                      onClick={() => openNotification(note)}
                    >
                      <span />
                      <div>
                        <b>{note.title}</b>
                        <p>{note.message}</p>
                        <small>
                          {note.resolvedAt
                            ? `Đã xử lý · ${formatDate(note.resolvedAt)}`
                            : formatDate(note.createdAt)}
                        </small>
                      </div>
                      <i>→</i>
                    </button>
                  ))
                ) : (
                  <p className="notification-empty">Không có thông báo mới.</p>
                )}
                {isSupervisorRole(currentUser.role) && (
                  <button
                    type="button"
                    className="notification-all-link"
                    onClick={() => {
                      setShowNotifications(false);
                      go("notifications");
                    }}
                  >
                    Xem tất cả thông báo →
                  </button>
                )}
              </div>
            )}
          </div>
          )}
          <button
            type="button"
            className="profile-avatar-button"
            aria-label="Mở thông tin cá nhân"
            onClick={() => setProfileOpen(true)}
          >
            <UserAvatar user={currentUser} className="top-avatar" />
          </button>
          <div className="top-user">
            <strong>{currentUser.name}</strong>
            <small>{roleLabel[currentUser.role]}</small>
          </div>
        </div>
      </header>
      <aside id="app-sidebar" className={`sidebar ${navOpen ? "open" : ""}`}>
        <div className="user-mobile">
          <UserAvatar user={currentUser} className="top-avatar" />
          <div>
            <strong>{currentUser.name}</strong>
            <small>{roleLabel[currentUser.role]}</small>
          </div>
        </div>
        <nav>
          {allowed.map((item) => (
            <button
              key={item}
              className={activeNavRoute === item ? "active" : ""}
              onClick={() => go(item)}
            >
              <Icon name={navMeta[item][0]} />
              <span>{navMeta[item][1]}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">
          <button onClick={logout}>
            <Icon name="logout" /> Đăng xuất
          </button>
        </div>
      </aside>
      {navOpen && (
        <div className="drawer-shade" onClick={() => setNavOpen(false)} />
      )}
      <main className="main-content">
        {draftAutosaveError && (
          <div className="alert error persistence-alert" role="alert">
            <b>Bản nháp chưa được lưu.</b> {draftAutosaveError}
            <button
              type="button"
              className="text-btn"
              onClick={() => setDraftAutosaveError("")}
            >
              Đóng
            </button>
          </div>
        )}
        {persistenceError && (
          <div className="alert error persistence-alert" role="alert">
            <b>Dữ liệu chưa được lưu an toàn.</b> {persistenceError}
          </div>
        )}
        {content}
      </main>
      {profileOpen && (
        <ProfileModal user={currentUser} onClose={() => setProfileOpen(false)} />
      )}
    </div>
  );
}

function NotificationsPage({
  go,
}: {
  go: (route: Route, id?: string) => void;
}) {
  const { notifications, markNotificationRead, markAllNotificationsRead } =
    useStore();
  const [filter, setFilter] = useState<"all" | "unread">("all"),
    [typeFilter, setTypeFilter] = useState<"all" | AppNotification["type"]>(
      "all",
    );
  const rows = notifications.filter(
    (item) =>
      (filter === "all" || !item.readAt) &&
      (typeFilter === "all" || item.type === typeFilter),
  );
  const unreadCount = notifications.filter((item) => !item.readAt).length;
  const open = (notification: AppNotification) => {
    markNotificationRead(notification.id);
    go(notification.target, notification.recordId);
  };
  return (
    <>
      <PageHead eyebrow="WORKFLOW INBOX" title="Thông báo nghiệp vụ">
        {unreadCount > 0 && (
          <button className="btn ghost" onClick={markAllNotificationsRead}>
            Đánh dấu tất cả đã đọc
          </button>
        )}
      </PageHead>
      <section className="panel notification-page">
        <header className="notification-page-toolbar">
          <div className="segmented">
            <button
              className={filter === "all" ? "active" : ""}
              onClick={() => setFilter("all")}
            >
              Tất cả <span>{notifications.length}</span>
            </button>
            <button
              className={filter === "unread" ? "active" : ""}
              onClick={() => setFilter("unread")}
            >
              Chưa đọc <span>{unreadCount}</span>
            </button>
          </div>
          <label className="notification-type-filter">
            <span>Loại thông báo</span>
            <select
              value={typeFilter}
              onChange={(event) =>
                setTypeFilter(
                  event.target.value as "all" | AppNotification["type"],
                )
              }
            >
              <option value="all">Tất cả loại</option>
              {Object.entries(notificationTypeLabel).map(([value, label]) => (
                <option value={value} key={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </header>
        {rows.length ? (
          <div className="notification-page-list">
            {rows.map((note) => (
              <button
                type="button"
                className={`notification-page-item ${note.readAt ? "read" : "unread"} severity-${note.severity}`}
                key={note.id}
                onClick={() => open(note)}
              >
                <span className="notification-state" />
                <div>
                  <small>
                    {notificationTypeLabel[note.type]}
                    {note.resolvedAt && (
                      <em className="notification-resolved">Đã xử lý</em>
                    )}
                  </small>
                  <b>{note.title}</b>
                  <p>{note.message}</p>
                  <time>
                    {note.resolvedAt
                      ? `Đã xử lý ${formatDate(note.resolvedAt)} · tạo ${formatDate(note.createdAt)}`
                      : formatDate(note.createdAt)}
                  </time>
                </div>
                <i>→</i>
              </button>
            ))}
          </div>
        ) : (
          <Empty>
            {filter === "unread"
              ? "Bạn đã đọc tất cả thông báo."
              : "Chưa có thông báo nghiệp vụ."}
          </Empty>
        )}
      </section>
    </>
  );
}

function QualityManagerDashboard({
  go,
}: {
  go: (route: Route, id?: string) => void;
}) {
  const {
    inspections,
    ngCases,
    config,
    productionLines,
    currentUser,
  } = useStore();
  const [fromDate, setFromDate] = useState(""),
    [toDate, setToDate] = useState(""),
    [machine, setMachine] = useState(""),
    [line, setLine] = useState("All"),
    [productType, setProductType] = useState<"All" | ProductType>("All"),
    [status, setStatus] = useState<"All" | InspectionStatus>("All");
  const matchesScope = (
    inspection: Inspection,
    metricDate = inspectionMetricDate(inspection),
  ) => {
    return (
      (!fromDate || metricDate >= fromDate) &&
      (!toDate || metricDate <= toDate) &&
      matchesSearchPrefix(
        machine,
        inspection.serial,
        inspection.partId,
        inspection.partDescription,
      ) &&
      (line === "All" || inspection.line === line) &&
      (productType === "All" || inspection.productType === productType) &&
      (status === "All" || inspection.status === status)
    );
  };
  // Xác định vòng mới nhất trước khi lọc để không làm mất một nửa cặp Operator–QA.
  const rows = inspections.filter((inspection) => matchesScope(inspection));
  const latestRows = latestRoundInspections(inspections).filter((inspection) =>
    matchesScope(inspection),
  );
  const submittedRows = rows.filter((item) => Boolean(item.signedAt));
  const latestSubmittedRows = latestRows.filter((item) => Boolean(item.signedAt));
  const preliminaryQualityUnits = latestCompletedProductQualityUnits(
    inspections,
  ).filter((unit) =>
    matchesScope(unit.operator, localDateKey(unit.completedAt)),
  );
  const latestQualityUnits = latestConfirmedProductQualityUnits(
    inspections,
  ).filter((unit) =>
    matchesScope(unit.operator, localDateKey(unit.completedAt)),
  );
  const temporaryQualityPairCount = preliminaryQualityUnits.filter(
    (unit) => !unit.operator.supervisorSignedAt || !unit.qa.supervisorSignedAt,
  ).length;
  const latestQualityRows = latestQualityUnits.flatMap((unit) => [
    unit.operator,
    unit.qa,
  ]);
  const visibleNg = filterQualityNgCases(ngCases, inspections, {
    fromDate,
    toDate,
    machine,
    productType,
    line,
    status,
  });
  const evaluatedResults = latestQualityRows
    .flatMap((item) => item.results)
    .filter((item) => item.value);
  const failedResults = evaluatedResults.filter((item) => item.value === "Fail");
  const failRate = Math.round(
    (failedResults.length / Math.max(1, evaluatedResults.length)) * 100,
  );
  const completedQaUnits = new Set(
    latestQualityUnits.map((unit) => inspectionUnitKey(unit.qa)),
  );
  const ngUnits = new Set(
    visibleNg
      .map((ng) => {
        const source = inspections.find((item) => item.id === ng.inspectionId);
        return source ? inspectionUnitKey(source) : ng.serial;
      })
      .filter((key) => completedQaUnits.has(key)),
  );
  const ngRate = Math.round(
    (ngUnits.size / Math.max(1, completedQaUnits.size)) * 100,
  );
  // BRD v0.3 (FR-12): phiếu đã gửi nhưng không ghép được cặp phải nhìn thấy được.
  const awaitingCounterpart = findInspectionsAwaitingCounterpart(rows, config);
  const blockedCounterpartCount = awaitingCounterpart.filter(
    (entry) => entry.blockedBy,
  ).length;
  const pendingSupervisorConfirmation = latestSubmittedRows.filter(
    (item) => Boolean(item.signedAt) && !item.supervisorSignedAt,
  ).length;
  const overdue = latestRows.filter((item) => {
    const now = Date.now();
    const approvalAge = item.signedAt
      ? (now - new Date(item.signedAt).getTime()) / 3_600_000
      : 0;
    return (
      item.signedAt &&
        !item.supervisorSignedAt &&
        config.approvalEscalationHours > 0 &&
        approvalAge >= config.approvalEscalationHours
    );
  }).length;
  const recentSubmissions = rows
    .filter((item) => Boolean(item.signedAt))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 8);
  const productSummary = (
    ["GearBox", "Motor", "GearMotor"] as ProductType[]
  ).map((type) => {
    const typeUnits = latestQualityUnits.filter(
      (unit) => unit.operator.productType === type,
    );
    const typeRows = typeUnits.flatMap((unit) => [unit.operator, unit.qa]);
    const typeUnitKeys = new Set(typeUnits.map((unit) => inspectionUnitKey(unit.operator)));
    return {
      type,
      inspections: typeRows.length,
      serials: typeUnits.length,
      fails: typeRows
        .flatMap((item) => item.results)
        .filter((item) => item.value === "Fail").length,
      ng: new Set(
        visibleNg
          .filter((ng) => {
            const source = inspections.find(
              (item) => item.id === ng.inspectionId,
            );
            return Boolean(
              source && typeUnitKeys.has(inspectionUnitKey(source)),
            );
          })
          .map((ng) => {
            const source = inspections.find(
              (inspection) => inspection.id === ng.inspectionId,
            );
            return source ? inspectionUnitKey(source) : ng.serial;
          }),
      ).size,
    };
  });
  const statusSummary = visibleStatusEntries
    .map(([status, label]) => ({
      status: status as InspectionStatus,
      label,
      count: latestRows.filter((item) => item.status === status).length,
    }))
    .filter((item) => item.count > 0);
  return (
    <>
      <PageHead
        eyebrow="QUALITY MANAGER · AUDIT"
        title={`Tổng quan chất lượng${currentUser ? ` · ${currentUser.name}` : ""}`}
      >
        <button className="btn primary" onClick={() => go("reports")}>
          <Icon name="reports" /> Mở báo cáo
        </button>
      </PageHead>
      <section className="panel qm-filterbar">
        <Field label="Từ ngày">
          <input
            type="date"
            value={fromDate}
            onChange={(event) => setFromDate(event.target.value)}
          />
        </Field>
        <Field label="Đến ngày">
          <input
            type="date"
            min={fromDate || undefined}
            value={toDate}
            onChange={(event) => setToDate(event.target.value)}
          />
        </Field>
        <Field label="Máy / Part No.">
          <input
            value={machine}
            onChange={(event) => setMachine(event.target.value)}
            placeholder="Bắt đầu bằng Serial, Part No. hoặc mô tả"
          />
        </Field>
        <Field label="Line">
          <select value={line} onChange={(event) => setLine(event.target.value)}>
            <option value="All">Tất cả</option>
            {productionLines.map((item) => (
              <option value={item.code} key={item.id}>
                {item.code} · {item.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Loại sản phẩm">
          <select
            value={productType}
            onChange={(event) =>
              setProductType(event.target.value as "All" | ProductType)
            }
          >
            <option value="All">Tất cả</option>
            <option value="GearBox">GearBox</option>
            <option value="Motor">Motor</option>
            <option value="GearMotor">GearMotor</option>
          </select>
        </Field>
        <Field label="Trạng thái">
          <select
            value={status}
            onChange={(event) =>
              setStatus(event.target.value as "All" | InspectionStatus)
            }
          >
            <option value="All">Tất cả</option>
            {visibleStatusEntries.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <button
          className="btn ghost"
          onClick={() => {
            setFromDate("");
            setToDate("");
            setMachine("");
            setLine("All");
            setProductType("All");
            setStatus("All");
          }}
        >
          Xóa lọc
        </button>
      </section>
      <section className="stats-grid qm-stats">
        <Stat
          label="Phiếu đã gửi"
          value={submittedRows.length}
          note={`${new Set(submittedRows.map(inspectionUnitKey)).size} sản phẩm có phiếu đã gửi`}
          tone="navy"
        />
        <Stat
          label="Tỷ lệ điểm Fail"
          value={failRate}
          suffix="%"
          note={`${failedResults.length}/${evaluatedResults.length} điểm · đã đủ 2 xác nhận Supervisor`}
          tone="red"
        />
        <Stat
          label="Tỷ lệ NG"
          value={ngRate}
          suffix="%"
          note={`${ngUnits.size}/${completedQaUnits.size} sản phẩm QA`}
          tone="amber"
        />
        <Stat
          label="Chờ Supervisor xác nhận"
          value={pendingSupervisorConfirmation}
          note={`${temporaryQualityPairCount} cặp đang là kết quả tạm`}
          tone="navy"
        />
        <Stat
          label="Quá hạn"
          value={overdue}
          note="Theo ngưỡng cấu hình"
          tone="red"
        />
        <Stat
          label="Chờ phiếu đối ứng"
          value={awaitingCounterpart.length}
          note={
            blockedCounterpartCount
              ? `${blockedCounterpartCount} cặp lệch loại hoặc template`
              : "Chưa có phiếu đối ứng để đối chiếu"
          }
          tone="amber"
        />
      </section>
      <div className="qm-dashboard-grid">
        <section className="panel">
          <header className="panel-head">
            <div>
              <h2>Hồ sơ gần đây</h2>
              <p>Audit trail · chỉ đọc</p>
            </div>
            <button className="text-btn" onClick={() => go("reports")}>
              Xem báo cáo →
            </button>
          </header>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Phiếu</th>
                  <th>Serial / Part No.</th>
                  <th>Line</th>
                  <th>Người thực hiện</th>
                  <th>Trạng thái</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {recentSubmissions.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <b>{item.code}</b>
                      <small>{formatDate(item.signedAt)}</small>
                    </td>
                    <td>
                      <b>{item.serial}</b>
                      <small>{item.partId}</small>
                    </td>
                    <td>{item.line}</td>
                    <td>{item.kind === "QA" ? item.qaId : item.operatorId}</td>
                    <td>
                      <InspectionWorkflowStatus
                        inspection={item}
                        inspections={inspections}
                      />
                    </td>
                    <td>
                      <button
                        className="row-link"
                        onClick={() => go("reports", `inspection:${item.id}`)}
                      >
                        Mở báo cáo →
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!recentSubmissions.length && (
            <Empty>Không có hồ sơ trong phạm vi lọc.</Empty>
          )}
        </section>
        <aside className="panel qm-product-summary">
          <header className="panel-head">
            <div>
              <h2>Chất lượng theo loại</h2>
              <p>Chỉ tính cặp Operator – QA đã đối chiếu cùng vòng</p>
            </div>
          </header>
          {productSummary.map((item) => (
            <div className={`qm-product-row type-${item.type.toLowerCase()}`} key={item.type}>
              <div>
                <b>{item.type}</b>
                <small>{item.serials} sản phẩm</small>
              </div>
              <span>
                <b>{item.inspections}</b>
                <small>Lượt kiểm</small>
              </span>
              <span>
                <b>{item.fails}</b>
                <small>Fail</small>
              </span>
              <span>
                <b>{item.ng}</b>
                <small>NG</small>
              </span>
            </div>
          ))}
          <div className="qm-status-summary">
            <h3>Trạng thái hồ sơ</h3>
            {statusSummary.length ? (
              statusSummary.map((item) => (
                <div key={item.status}>
                  <StatusChip status={item.status} />
                  <b>{item.count}</b>
                </div>
              ))
            ) : (
              <p>Không có dữ liệu.</p>
            )}
          </div>
          <div className="qm-audit-note">
            <b>Phạm vi quyền</b>
            <p>
              Quality Manager chỉ đọc dữ liệu vận hành và dùng kết quả cho kiểm
              toán; không xác nhận phiếu, đóng NG hoặc sửa hồ sơ.
            </p>
          </div>
        </aside>
      </div>
    </>
  );
}

function Dashboard({ go }: { go: (route: Route, id?: string) => void }) {
  const { currentUser, inspections, ngCases } = useStore();
  if (currentUser?.role === "QualityManager")
    return <QualityManagerDashboard go={go} />;
  const visibleInspections = inspections.filter((item) =>
    isSupervisorRole(currentUser?.role)
      ? canSupervisorHandleInspection(currentUser, item) &&
        Boolean(item.signedAt)
      : canViewInspectionInHistory(currentUser, item),
  );
  const summaryInspections = visibleInspections;
  const draft = summaryInspections.filter((x) => x.status === "Draft").length,
    confirmed = summaryInspections.filter((x) => x.supervisorSignedAt).length,
    pending = summaryInspections.filter(
      (x) => Boolean(x.signedAt) && !x.supervisorSignedAt,
    ).length,
    openNg = ngCases.filter(
      (x) =>
        x.status === "Open" && canViewNgCase(currentUser, x, inspections),
    ).length,
    shipped = summaryInspections.filter(
      (x) =>
        x.status === "ShipmentOK" &&
        Date.now() - new Date(x.updatedAt).getTime() <= 7 * 86_400_000,
    ).length;
  const primaryRoute: Route =
    currentUser?.role === "Operator"
      ? "new"
      : currentUser?.role === "QA"
        ? "qa-queue"
        : isSupervisorRole(currentUser?.role)
          ? "approval"
          : "admin";
  const dashboardDate = new Intl.DateTimeFormat("vi-VN", {
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  })
    .format(new Date())
    .toUpperCase();
  const dashboardTitle =
    currentUser?.role === "Admin"
      ? `Chào ${currentUser.name.split(" ").slice(-1)[0]}, đây là tổng quan hệ thống.`
      : `Chào ${currentUser?.name.split(" ").slice(-1)[0]}, bắt đầu ca làm việc.`;
  const pendingLabel =
    isSupervisorRole(currentUser?.role) ? "Chờ xác nhận" : "Chờ Supervisor";
  const pendingNote =
    isSupervisorRole(currentUser?.role)
      ? "Phiếu Operator và QA được giao"
      : "Đã gửi, chưa đủ xác nhận";
  const findNgId = (inspection: Inspection) => {
    const qaInspection =
      inspection.kind === "QA"
        ? inspection
        : inspections.find(
            (item) =>
              item.kind === "QA" &&
              (item.linkedId === inspection.id ||
                (normalizeBusinessValue(item.poNumber) === normalizeBusinessValue(inspection.poNumber) &&
                  normalizeBusinessValue(item.serial) === normalizeBusinessValue(inspection.serial) &&
                  item.round === inspection.round)),
          );
    return ngCases.find(
      (ng) => ng.inspectionId === qaInspection?.id && ng.status === "Open",
    )?.id;
  };
  return (
    <>
      <PageHead
        eyebrow={dashboardDate}
        title={dashboardTitle}
      >
        <button className="btn primary" onClick={() => go(primaryRoute)}>
          <Icon name={navMeta[primaryRoute][0]} /> {navMeta[primaryRoute][1]}
        </button>
      </PageHead>
      <section className="stats-grid">
        <Stat
          label={isSupervisorRole(currentUser?.role) ? "Đã xác nhận" : "Bản nháp"}
          value={isSupervisorRole(currentUser?.role) ? confirmed : draft}
          note={
            isSupervisorRole(currentUser?.role)
              ? "Phiếu đã xác nhận"
              : "Cần hoàn tất"
          }
          tone="navy"
          onClick={() =>
            go(
              "history",
              historyPresetId(
                isSupervisorRole(currentUser?.role) ? "Signed" : "Draft",
              ),
            )
          }
        />
        <Stat
          label={pendingLabel}
          value={pending}
          note={pendingNote}
          tone="amber"
          onClick={() =>
            isSupervisorRole(currentUser?.role)
              ? go("approval")
              : go("history", historyPresetId("PendingSupervisor"))
          }
        />
        <Stat
          label="NG đang mở"
          value={openNg}
          note={
            isSupervisorRole(currentUser?.role)
              ? "Theo dõi tái kiểm"
              : "Mở danh sách kiểm tra lại"
          }
          tone="red"
          onClick={() => go("ng")}
        />
        <Stat
          label="Shipment OK"
          value={shipped}
          note="7 ngày gần nhất"
          tone="green"
          onClick={() => go("history", historyPresetId("ShipmentOKRecent"))}
        />
      </section>
      <div className="dashboard-grid">
        <section className="panel">
          <header className="panel-head">
            <div>
              <h2>Công việc gần đây</h2>
              <p>Recent inspections</p>
            </div>
            <button className="text-btn" onClick={() => go("history")}>
              Xem tất cả →
            </button>
          </header>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Mã phiếu</th>
                  <th>Serial / Sản phẩm</th>
                  <th>Vòng</th>
                  <th>Trạng thái</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {(isSupervisorRole(currentUser?.role) ||
                currentUser?.role === "Admin"
                  ? summaryInspections
                  : visibleInspections
                )
                  .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
                  .slice(0, 8)
                  .map((item) => (
                  <tr key={item.id}>
                    <td>
                      <b>{item.code}</b>
                      <small>{formatDate(item.updatedAt)}</small>
                    </td>
                    <td>
                      <b>{item.serial}</b>
                      <small>
                        {item.productType} · {item.partId}
                      </small>
                    </td>
                    <td>R{item.round}</td>
                    <td>
                      {isSupervisorRole(currentUser?.role) ? (
                        <SupervisorConfirmStatus inspection={item} />
                      ) : (
                        <InspectionWorkflowStatus
                          inspection={item}
                          inspections={inspections}
                        />
                      )}
                    </td>
                    <td>
                      <button
                        className="row-link"
                        onClick={() =>
                          go(
                            item.status === "CrossCheckFailed"
                              ? "ng"
                              : isSupervisorRole(currentUser?.role)
                                ? !item.supervisorSignedAt && item.signedAt
                                  ? "approval"
                                  : "history"
                                : item.kind === "QA"
                                  ? "qa-inspection"
                                  : "inspection",
                          item.status === "CrossCheckFailed"
                            ? findNgId(item)
                            : isSupervisorRole(currentUser?.role) && item.supervisorSignedAt
                              ? `detail:${item.id}`
                              : item.id,
                          )
                        }
                      >
                        Mở →
                      </button>
                    </td>
                  </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}

function DashboardInsights({
  go,
  visibleInspections,
  summaryInspections,
}: {
  go: (route: Route, id?: string) => void;
  visibleInspections: Inspection[];
  summaryInspections: Inspection[];
}) {
  const {
    currentUser,
    inspections,
    ngCases,
    config,
    users,
    checklistTemplates,
    productionLines,
    workShifts,
  } = useStore();
  if (!currentUser || currentUser.role === "QualityManager") return null;
  const statusRows = visibleStatusEntries
    .map(([status, label]) => ({
      status: status as InspectionStatus,
      label,
      count: summaryInspections.filter((item) => item.status === status).length,
    }))
    .filter((item) => item.count > 0);
  const supervisorStatusRows = [
    {
      key: "waiting",
      label: "Chờ xác nhận",
      count: summaryInspections.filter((item) => !item.supervisorSignedAt).length,
    },
    {
      key: "signed",
      label: "Đã xác nhận",
      count: summaryInspections.filter((item) => item.supervisorSignedAt).length,
    },
  ].filter((item) => item.count > 0);
  const displayedStatusRows =
    isSupervisorRole(currentUser.role) ? supervisorStatusRows : statusRows;
  const maxStatusCount = Math.max(
    1,
    ...displayedStatusRows.map((item) => item.count),
  );
  const operatorPoRows = Array.from(
    visibleInspections
      .filter((item) => item.kind === "Operator" && item.round === 1)
      .reduce((groups, item) => {
        const key = inspectionOrderKey(item);
        const current = groups.get(key);
        if (!current || item.updatedAt > current.updatedAt) groups.set(key, item);
        return groups;
      }, new Map<string, Inspection>()),
  )
    .map(([, reference]) => ({
      reference,
      ...getOperatorOrderProgress(
        visibleInspections,
        reference.poNumber,
        reference.partId,
        reference.poQuantity,
      ),
    }))
    .sort((a, b) => b.reference.updatedAt.localeCompare(a.reference.updatedAt))
    .slice(0, 6);
  const qaPoRows = Array.from(
    inspections
      .filter(
        (item) =>
          item.round === 1 &&
          isQaSamplingEnabled(item.productType, config),
      )
      .reduce((groups, item) => {
        const key = inspectionOrderKey(item);
        const current = groups.get(key);
        if (!current || item.createdAt < current.createdAt) groups.set(key, item);
        return groups;
      }, new Map<string, Inspection>()),
  )
    .map(([, reference]) => {
      const progress = getQaSamplingProgress(
        inspections,
        reference.poNumber,
        reference.partId,
        reference.productType,
        reference.poQuantity,
        config,
      );
      return { reference, ...progress };
    })
    .sort((a, b) =>
      b.reference.updatedAt.localeCompare(a.reference.updatedAt),
    )
    .slice(0, 6);
  const awaitingCounterpart = findInspectionsAwaitingCounterpart(
    summaryInspections,
    config,
  );
  const supervisorMetrics = [
    {
      label: "Chờ xác nhận",
      value: summaryInspections.filter(
        (item) => Boolean(item.signedAt) && !item.supervisorSignedAt,
      ).length,
      route: "approval" as Route,
    },
    {
      label: "NG đang mở",
      value: ngCases.filter(
        (item) =>
          item.status === "Open" &&
          canViewNgCase(currentUser, item, inspections),
      ).length,
      route: "ng" as Route,
    },
    {
      label: "Đã xác nhận",
      value: summaryInspections.filter((item) => item.supervisorSignedAt).length,
      route: "history" as Route,
    },
    // BRD v0.3 (FR-12): template nằm trong khóa ghép cặp, nên một phiếu lệch
    // template sẽ nằm im thay vì mở NG. Ô này để tình trạng đó không bị bỏ sót.
    {
      label: "Chờ phiếu đối ứng",
      value: awaitingCounterpart.length,
      route: "history" as Route,
    },
  ];
  return (
    <div className="dashboard-insights">
      <section className="panel dashboard-status-panel">
        <header className="panel-head">
          <div>
            <h2>Phân bổ trạng thái</h2>
            <p>Dữ liệu trong phạm vi vai trò</p>
          </div>
          <strong>{summaryInspections.length} hồ sơ</strong>
        </header>
        <div className="dashboard-status-list">
          {isSupervisorRole(currentUser.role)
            ? supervisorStatusRows.map((item) => (
                <div key={item.key}>
                  <span
                    className={`status supervisor-confirm-status ${item.key}`}
                  >
                    {item.label}
                  </span>
                  <div>
                    <i
                      className={`status-bar supervisor-${item.key}`}
                      style={{ width: `${(item.count / maxStatusCount) * 100}%` }}
                    />
                  </div>
                  <b>{item.count}</b>
                </div>
              ))
            : statusRows.map((item) => (
                <div key={item.status}>
                  <StatusChip status={item.status} />
                  <div>
                    <i
                      className={`status-bar status-${item.status}`}
                      style={{ width: `${(item.count / maxStatusCount) * 100}%` }}
                    />
                  </div>
                  <b>{item.count}</b>
                </div>
              ))}
          {!displayedStatusRows.length && (
            <Empty>Chưa có dữ liệu trạng thái.</Empty>
          )}
        </div>
      </section>
      <section className="panel role-insight-panel">
        {currentUser.role === "Operator" && (
          <>
            <header className="panel-head">
              <div>
                <h2>Tiến độ theo Production Order</h2>
                <p>Số sản phẩm Operator đã tạo phiếu</p>
              </div>
            </header>
            <div className="dashboard-progress-list">
              {operatorPoRows.map(({ reference, completed, target }) => (
                <div key={inspectionOrderKey(reference)}>
                  <div>
                    <b>{reference.poNumber}</b>
                    <small>
                      {reference.partId} · {reference.productType} · Quantity {reference.poQuantity}
                    </small>
                  </div>
                  <span>
                    <b>
                      {completed}/{target}
                    </b>
                    <small>đã xác nhận và gửi</small>
                  </span>
                  <div className="insight-progress">
                    <i
                      style={{
                        width: `${Math.min(100, (completed / Math.max(1, target)) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
        {currentUser.role === "QA" && (
          <>
            <header className="panel-head">
              <div>
                <h2>Chỉ tiêu lấy mẫu theo PO</h2>
                <p>Tiến độ QA trên toàn bộ PO đủ điều kiện</p>
              </div>
              <button className="text-btn" onClick={() => go("qa-queue")}>
                Mở hàng đợi →
              </button>
            </header>
            <div className="dashboard-progress-list">
              {qaPoRows.map(({ reference, completed, target }) => (
                <div key={inspectionOrderKey(reference)}>
                  <div>
                    <b>{reference.poNumber}</b>
                    <small>
                      {reference.partId} · {reference.productType} · {config.qaSamplingRules[reference.productType].rate}%
                    </small>
                  </div>
                  <span>
                    <b>
                      {completed}/{target}
                    </b>
                    <small>đã hoàn tất</small>
                  </span>
                  <div className="insight-progress qa">
                    <i
                      style={{
                        width: `${Math.min(100, (completed / Math.max(1, target)) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
        {isSupervisorRole(currentUser.role) && (
          <>
            <header className="panel-head">
              <div>
                <h2>Hàng chờ Supervisor</h2>
                <p>Hồ sơ được phân công cho bạn</p>
              </div>
            </header>
            <div className="supervisor-workload-grid">
              {supervisorMetrics.map((item) => (
                <button key={item.label} onClick={() => go(item.route)}>
                  <strong>{String(item.value).padStart(2, "0")}</strong>
                  <span>{item.label}</span>
                  <i>→</i>
                </button>
              ))}
            </div>
          </>
        )}
        {currentUser.role === "Admin" && (
          <>
            <header className="panel-head">
              <div>
                <h2>Tình trạng cấu hình hệ thống</h2>
                <p>Master data đang hoạt động</p>
              </div>
              <button className="text-btn" onClick={() => go("admin")}>
                Mở quản trị →
              </button>
            </header>
            <div className="admin-system-overview">
              <div>
                <strong>{users.filter((item) => item.active).length}</strong>
                <span>Người dùng hoạt động</span>
              </div>
              <div>
                <strong>
                  {
                    checklistTemplates.filter(
                      (item) => item.status === "Active",
                    ).length
                  }
                </strong>
                <span>Template Active</span>
              </div>
              <div>
                <strong>
                  {productionLines.filter((item) => item.active).length}
                </strong>
                <span>Line hoạt động</span>
              </div>
              <div>
                <strong>{workShifts.filter((item) => item.active).length}</strong>
                <span>Shift hoạt động</span>
              </div>
            </div>
            <div className="admin-config-summary">
              <span>Ảnh mỗi điểm tối đa <b>{config.maxPhotos}</b></span>
              <span>Ảnh tổng quan tối đa <b>{config.maxOverallPhotos}</b></span>
              <span>Nhắc Supervisor xác nhận <b>{config.approvalEscalationHours} giờ</b></span>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
function Stat({
  label,
  value,
  note,
  tone,
  suffix = "",
  onClick,
}: {
  label: string;
  value: number;
  note: string;
  tone: string;
  suffix?: string;
  onClick?: () => void;
}) {
  // Chấm trang trí là phần tử thật, không phải ::after — Canvas App không có
  // pseudo-element, mọi thứ nhìn thấy được đều phải là một control.
  const content = (
    <>
      <span>{label}</span>
      <strong>
        {String(value).padStart(2, "0")}
        {suffix}
      </strong>
      <small>{note}</small>
      <i className="stat-dot" aria-hidden="true">
        {onClick ? "→" : ""}
      </i>
    </>
  );
  return onClick ? (
    <button
      type="button"
      className={`stat-card stat-card-action ${tone}`}
      onClick={onClick}
    >
      {content}
    </button>
  ) : (
    <div className={`stat-card ${tone}`}>{content}</div>
  );
}
function Quick({
  icon,
  title,
  meta,
  onClick,
}: {
  icon: string;
  title: string;
  meta: string;
  onClick: () => void;
}) {
  return (
    <button className="quick" onClick={onClick}>
      <span>
        <Icon name={icon} />
      </span>
      <div>
        <b>{title}</b>
        <small>{meta}</small>
      </div>
      <i>→</i>
    </button>
  );
}

function ProductTypeStep({
  actor,
  options,
  templates,
  onChoose,
  onCancel,
}: {
  actor: "OPERATOR" | "QA";
  options: ProductType[];
  templates: ChecklistTemplate[];
  onChoose: (productType: ProductType) => void;
  onCancel: () => void;
}) {
  const productVisual: Record<
    ProductType,
    { code: string; hint: string; className: string }
  > = {
    GearBox: {
      code: "GB",
      hint: "Mở biểu mẫu GearBox",
      className: "type-gearbox",
    },
    Motor: {
      code: "MT",
      hint: "Mở biểu mẫu Motor",
      className: "type-motor",
    },
    GearMotor: {
      code: "GM",
      hint: "Mở biểu mẫu GearMotor",
      className: "type-gearmotor",
    },
  };
  return (
    <>
      <PageHead eyebrow={`${actor} · BƯỚC 1`} title="Chọn loại sản phẩm kiểm tra">
        <button className="btn ghost" onClick={onCancel}>
          <Icon name="close" /> Hủy
        </button>
      </PageHead>
      <section className="panel product-type-step">
        <header>
          <span>01</span>
          <div>
            <h2>Loại sản phẩm</h2>
            <p>Chọn một loại để mở đúng biểu mẫu kiểm tra</p>
          </div>
        </header>
        {options.length ? (
          <div className="product-type-grid">
            {options.map((productType, index) => (
              (() => {
                const activeTemplate = templates.find(
                  (template) =>
                    template.productType === productType &&
                    template.status === "Active",
                );
                return (
              <button
                type="button"
                key={productType}
                className={productVisual[productType].className}
                onClick={() => onChoose(productType)}
              >
                <i className="product-type-bar" aria-hidden="true" />
                <span className="product-type-code">
                  {productVisual[productType].code}
                </span>
                <span className="product-type-copy">
                  <small>LOẠI {String(index + 1).padStart(2, "0")}</small>
                  <b>{productType}</b>
                  <em>
                    {productVisual[productType].hint} · Checklist {activeTemplate?.version ?? "—"}
                  </em>
                </span>
                <i>→</i>
              </button>
                );
              })()
            ))}
          </div>
        ) : (
          <div className="alert warning">
            Chưa có loại sản phẩm khả dụng. Liên hệ Admin để kích hoạt template.
          </div>
        )}
      </section>
    </>
  );
}

function OrderSessionStep({
  actor,
  productType,
  sessions,
  inspections,
  config,
  canCreateNew,
  onContinue,
  onDraft,
  onNew,
  onBack,
}: {
  actor: "OPERATOR" | "QA";
  productType: ProductType;
  sessions: OrderWorkSession[];
  inspections: Inspection[];
  config: ReturnType<typeof useStore>["config"];
  canCreateNew: boolean;
  onContinue: (session: OrderWorkSession) => void;
  onDraft: (inspectionId: string) => void;
  onNew: () => void;
  onBack: () => void;
}) {
  const [query, setQuery] = useState("");
  const visibleSessions = [...sessions]
    .filter((session) =>
      matchesSearchPrefix(
        query,
        session.poNumber,
        session.partId,
        session.partDescription,
      ),
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return (
    <>
      <PageHead
        eyebrow={`${actor} · ${productType.toUpperCase()} · BƯỚC 2`}
        title={`Tiếp tục đơn hàng ${productType}`}
        leadingAction={
          <button className="btn ghost" onClick={onBack}>
            <Icon name="back" /> Chọn loại khác
          </button>
        }
      >
        <button className="btn primary" onClick={onNew} disabled={!canCreateNew}>
          <Icon name="add" /> Tạo đơn hàng {productType}
        </button>
      </PageHead>
      <section className="panel order-session-step">
        <header className="panel-head">
          <div>
            <h2>Công việc đang làm</h2>
            <p>Chọn tiếp tục hoặc bắt đầu một đơn hàng khác cùng loại</p>
          </div>
          <div className="search order-session-search">
            <Icon name="search" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Bắt đầu bằng Production Order hoặc Part No."
            />
          </div>
        </header>
        <div className="order-session-list">
          {visibleSessions.map((session) => {
            const progress =
              session.role === "Operator"
                ? getOperatorOrderProgress(
                    inspections,
                    session.poNumber,
                    session.partId,
                    session.poQuantity,
                  )
                : getQaSamplingProgress(
                    inspections,
                    session.poNumber,
                    session.partId,
                    session.productType,
                    session.poQuantity,
                    config,
                  );
            const drafts = inspections
              .filter(
                (inspection) =>
                  inspection.status === "Draft" &&
                  inspection.kind === session.role &&
                  inspection.productType === session.productType &&
                  normalizeBusinessValue(inspection.poNumber) ===
                    normalizeBusinessValue(session.poNumber) &&
                  normalizeBusinessValue(inspection.partId) ===
                    normalizeBusinessValue(session.partId) &&
                  sessionInspectorIdForUi(inspection) === session.userId,
              )
              .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
            return (
              <article className="order-session-card" key={session.id}>
                <div className="order-session-main">
                  <div>
                    <small>{session.productType} · {session.status === "Active" ? "Đang làm" : "Tạm dừng"}</small>
                    <h3>{session.poNumber}</h3>
                    <p>{session.partId} · {session.partDescription} · Checklist {session.templateVersion ?? session.templateId}</p>
                  </div>
                  <div className="order-session-progress">
                    <strong>{progress.completed}/{session.qaTarget ?? progress.target}</strong>
                    <span>{session.role === "QA" ? "mẫu QA" : "sản phẩm"}</span>
                  </div>
                  <button className="btn primary" onClick={() => onContinue(session)}>
                    Nhập Serial tiếp theo →
                  </button>
                </div>
                {drafts.length > 0 && (
                  <div className="order-session-drafts">
                    <b>{drafts.length} bản nháp đang làm</b>
                    {drafts.map((draft) => (
                      <button key={draft.id} onClick={() => onDraft(draft.id)}>
                        <span>{draft.serial}</span>
                        <small>{draft.code} · R{draft.round}</small>
                        <i>Tiếp tục →</i>
                      </button>
                    ))}
                  </div>
                )}
              </article>
            );
          })}
          {!visibleSessions.length && (
            <Empty>Không tìm thấy đơn hàng đang làm thuộc loại này.</Empty>
          )}
        </div>
      </section>
    </>
  );
}

function sessionInspectorIdForUi(inspection: Inspection): string {
  return inspection.kind === "QA"
    ? inspection.qaId ?? inspection.signedBy ?? ""
    : inspection.operatorId;
}

function NewInspection({
  draftId,
  go,
  kind = "Operator",
}: {
  draftId?: string;
  go: (route: Route, id?: string) => void;
  kind?: "Operator" | "QA";
}) {
  const { confirm, requestText } = useAppDialog();
  const {
    createInspection,
    createQaInspection,
    saveInspection,
    inspections,
    checklistTemplates,
    currentUser,
    config,
    orderSessions,
  } = useStore();
  const ownsRecord = (item: Inspection) =>
    kind === "QA" ? item.qaId === currentUser?.id : item.operatorId === currentUser?.id;
  const requestedDraft = inspections.find(
    (item) =>
      item.id === draftId &&
      item.kind === kind &&
      item.status === "Draft",
  );
  const existing = requestedDraft && ownsRecord(requestedDraft)
    ? requestedDraft
    : undefined;
  const repeatSourceId = draftId?.startsWith("repeat:")
    ? draftId.slice("repeat:".length)
    : undefined;
  const requestedRepeatSource = inspections.find(
    (item) => item.id === repeatSourceId && item.kind === kind,
  );
  const repeatSource = requestedRepeatSource && ownsRecord(requestedRepeatSource)
    ? requestedRepeatSource
    : undefined;
  const inaccessibleRequest = Boolean(
    draftId && (repeatSourceId ? !repeatSource : !existing),
  );
  const entryRoute: Route = kind === "QA" ? "qa-queue" : "new";
  const workspaceRoute: Route =
    kind === "QA" ? "qa-inspection" : "inspection";
  const formFromInspection = (inspection?: Inspection) => ({
    serial: inspection?.serial ?? "",
    productType: (inspection?.productType ?? "") as
      | Inspection["productType"]
      | "",
    partId: inspection?.partId ?? "",
    partDescription: inspection?.partDescription ?? "",
    customer: inspection?.customer ?? "",
    poNumber: inspection?.poNumber ?? "",
    poQuantity: inspection?.poQuantity ?? 1,
  });
  const [form, setForm] = useState(() => {
    const source = existing ?? repeatSource;
    return {
      ...formFromInspection(source),
      serial: existing?.serial ?? "",
    };
  });
  const [choosingProduct, setChoosingProduct] = useState(
    !existing && !repeatSource,
  );
  const [choosingSession, setChoosingSession] = useState(false);
  const [sessionTemplateId, setSessionTemplateId] = useState<string | undefined>(
    existing?.templateId ?? repeatSource?.templateId,
  );
  const [selectedSessionId, setSelectedSessionId] = useState<string | undefined>(
    existing?.orderSessionId,
  );
  const [message, setMessage] = useState("");
  useEffect(() => {
    const source = existing ?? repeatSource;
    setForm({
      ...formFromInspection(source),
      serial: existing?.serial ?? "",
    });
    setChoosingProduct(!existing && !repeatSource);
    setChoosingSession(false);
    setSessionTemplateId(source?.templateId);
    setSelectedSessionId(existing?.orderSessionId);
    setMessage("");
  }, [existing?.id, existing?.status, repeatSource?.id]);
  const activeTemplates = checklistTemplates.filter(
    (template) =>
      template.status === "Active" &&
      (kind !== "QA" || isQaSamplingEnabled(template.productType, config)),
  );
  const activeProductTypes = Array.from(
    new Set([
      ...activeTemplates.map((template) => template.productType),
      ...orderSessions
        .filter((session) => session.role === kind && ["Active", "Paused"].includes(session.status))
        .map((session) => session.productType),
    ]),
  );
  const appliedChecklistVersion =
    checklistTemplates.find(
      (template) => template.id === (sessionTemplateId ?? existing?.templateId ?? repeatSource?.templateId),
    )?.version ??
    activeTemplates.find((template) => template.productType === form.productType)
      ?.version ??
    "—";
  const normalizedPo = form.poNumber.trim().toUpperCase();
  // BRD v0.3 (FR-10): một PO có thể mang nhiều Part No. Gợi ý các Part No. đã có
  // trên PO để tránh gõ sai tách nhầm dòng đơn hàng; vẫn cho nhập Part No. mới.
  const poPartOptions = Array.from(
    new Map(
      inspections
        .filter(
          (item) =>
            item.id !== existing?.id &&
            normalizeBusinessValue(item.poNumber) ===
              normalizeBusinessValue(normalizedPo) &&
            item.status !== "Cancelled" &&
            item.status !== "Voided",
        )
        .map((item) => [normalizeBusinessValue(item.partId), item]),
    ).values(),
  );
  // Dòng đơn hàng PO + Part No. đã tồn tại: kế thừa và khóa phần đầu phiếu.
  const orderLineReference = poPartOptions.find(
    (item) =>
      normalizeBusinessValue(item.partId) === normalizeBusinessValue(form.partId),
  );
  const orderLineLocked = Boolean(
    orderLineReference && orderLineReference.productType === form.productType,
  );
  const productReference = inspections.find(
    (item) =>
      item.id !== existing?.id &&
      normalizeBusinessValue(item.poNumber) === normalizeBusinessValue(normalizedPo) &&
      normalizeBusinessValue(item.serial) === normalizeBusinessValue(form.serial) &&
      item.status !== "Cancelled" && item.status !== "Voided",
  );
  const selectedSession = orderSessions.find(
    (session) => session.id === selectedSessionId,
  );
  // Khi PO đã có phiếu trước, dòng đơn hàng được kế thừa nguyên vẹn và khóa lại
  // để không thể nhập Part No. thứ hai cho cùng một Production Order.
  const orderLineReferenceId = orderLineReference?.id;
  useEffect(() => {
    if (!orderLineLocked || !orderLineReference || selectedSession) return;
    setForm((current) =>
      current.partDescription === orderLineReference.partDescription &&
      current.customer === orderLineReference.customer &&
      current.poQuantity === orderLineReference.poQuantity
        ? current
        : {
            ...current,
            partDescription: orderLineReference.partDescription,
            customer: orderLineReference.customer,
            poQuantity: orderLineReference.poQuantity,
          },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderLineReferenceId, orderLineLocked, selectedSession?.id]);
  const qaProgress =
    kind === "QA" && form.productType && normalizedPo
      ? getQaSamplingProgress(
          inspections,
          normalizedPo,
          form.partId,
          form.productType,
          form.poQuantity,
          config,
        )
      : null;
  const effectiveQaProgress = qaProgress && selectedSession?.qaTarget !== undefined
    ? { ...qaProgress, target: selectedSession.qaTarget }
    : qaProgress;
  const effectiveQaSamplingRate =
    selectedSession?.qaSamplingRate ??
    (form.productType ? config.qaSamplingRules[form.productType].rate : 0);
  const operatorProgress =
    kind === "Operator" && normalizedPo && form.partId
      ? getOperatorOrderProgress(
          inspections,
          normalizedPo,
          form.partId,
          form.poQuantity,
        )
      : null;
  const availableSessions = form.productType
    ? orderSessions.filter(
        (session) =>
          session.role === kind &&
          session.productType === form.productType &&
          ["Active", "Paused"].includes(session.status),
      )
    : [];
  if (inaccessibleRequest) {
    return (
      <Empty>
        Không tìm thấy phiếu nháp, hoặc bạn không có quyền mở phiếu này.
      </Empty>
    );
  }
  if (choosingProduct) {
    return (
      <ProductTypeStep
        actor={kind === "QA" ? "QA" : "OPERATOR"}
        options={activeProductTypes}
        templates={activeTemplates}
        onChoose={(productType) => {
          setForm((current) => ({
            ...current,
            productType,
          }));
          setMessage("");
          setSessionTemplateId(undefined);
          setSelectedSessionId(undefined);
          setChoosingProduct(false);
          setChoosingSession(
            orderSessions.some(
              (session) =>
                session.role === kind &&
                session.productType === productType &&
                ["Active", "Paused"].includes(session.status),
            ),
          );
        }}
        onCancel={() => go("dashboard")}
      />
    );
  }
  if (choosingSession && form.productType) {
    return (
      <OrderSessionStep
        actor={kind === "QA" ? "QA" : "OPERATOR"}
        productType={form.productType}
        sessions={availableSessions}
        inspections={inspections}
        config={config}
        canCreateNew={activeTemplates.some((template) => template.productType === form.productType)}
        onContinue={(session) => {
          setForm({
            serial: "",
            productType: session.productType,
            partId: session.partId,
            partDescription: session.partDescription,
            customer: session.customer,
            poNumber: session.poNumber,
            poQuantity: session.poQuantity,
          });
          setMessage("");
          setSessionTemplateId(session.templateId);
          setSelectedSessionId(session.id);
          setChoosingSession(false);
        }}
        onDraft={(inspectionId) => go(workspaceRoute, inspectionId)}
        onNew={() => {
          setForm((current) => ({
            ...formFromInspection(),
            productType: current.productType,
          }));
          setMessage("");
          setSessionTemplateId(undefined);
          setSelectedSessionId(undefined);
          setChoosingSession(false);
        }}
        onBack={() => {
          setChoosingSession(false);
          setChoosingProduct(true);
        }}
      />
    );
  }
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.productType) return;
    const selectedProductType = form.productType;
    const normalizedSerial = form.serial.trim().toUpperCase();
    if (productReference) {
      if (productReference.productType !== selectedProductType)
        return setMessage(
          `Sản phẩm ${normalizedPo} · ${normalizedSerial} đã được ghi nhận là ${productReference.productType}.`,
        );
      if (normalizeBusinessValue(productReference.partId) !== normalizeBusinessValue(form.partId))
        return setMessage(
          `Sản phẩm ${normalizedPo} · ${normalizedSerial} đã được ghi nhận với Part No. ${productReference.partId}.`,
        );
    }
    const orderError = validateOrderConsistency(
      inspections,
      {
        ...form,
        productType: selectedProductType,
        poNumber: normalizedPo,
        partId: form.partId.trim().toUpperCase(),
      },
      existing?.id,
    );
    if (orderError) return setMessage(orderError);
    const candidateKey = inspectionUniqueKey({
      poNumber: normalizedPo,
      serial: normalizedSerial,
      kind,
      round: 1,
    });
    const duplicate = inspections.find(
      (item) =>
        item.id !== existing?.id &&
        item.status !== "Cancelled" &&
        item.status !== "Voided" &&
        inspectionUniqueKey(item) === candidateKey,
    );
    if (duplicate) {
      const duplicateOwnerId =
        duplicate.kind === "QA" ? duplicate.qaId : duplicate.operatorId;
      if (
        duplicate.status === "Draft" &&
        duplicateOwnerId === currentUser?.id
      ) {
        go(workspaceRoute, duplicate.id);
        return;
      }
      return setMessage(
        duplicate.status === "Draft" && isActiveDraftReservation(duplicate)
          ? `Serial này đã được ${kind === "QA" ? "QA" : "Operator"} khác giữ chỗ trong PO hiện tại.`
          : `Serial này đã có phiếu ${kind === "QA" ? "QA" : "Operator"} trong PO hiện tại.`,
      );
    }
    if (kind === "Operator") {
      const progress = getOperatorOrderProgress(
        inspections.filter((item) => item.id !== existing?.id),
        normalizedPo,
        form.partId,
        form.poQuantity,
      );
      if (progress.reserved >= progress.target)
        return setMessage(
          `Production Order ${normalizedPo} đã giữ đủ ${progress.target} sản phẩm Operator. Hãy hoàn tất hoặc hủy một bản nháp để giải phóng chỉ tiêu.`,
        );
    }
    const normalized = {
      ...form,
      productType: selectedProductType,
      poNumber: normalizedPo,
      serial: normalizedSerial,
      line: currentUser?.line ?? "L01",
      shift: currentUser?.shift ?? "S1",
      templateId:
        sessionTemplateId ??
        existing?.templateId ??
        activeTemplates.find((template) => template.productType === selectedProductType)?.id ??
        "",
      orderSessionId: selectedSessionId ?? existing?.orderSessionId,
    };
    if (existing) {
      const updated = { ...existing, ...normalized };
      const saveError = saveInspection(updated);
      if (saveError) return setMessage(saveError);
      go(workspaceRoute, updated.id);
      return;
    }
    if (
      kind === "QA" &&
      effectiveQaProgress &&
      effectiveQaProgress.reserved >= effectiveQaProgress.target
    ) {
      const accepted = await confirm({
        title: "Vượt chỉ tiêu lấy mẫu QA",
        message: `Production Order ${normalizedPo} đã đủ chỉ tiêu tối thiểu ${effectiveQaProgress.target} mẫu. Bạn vẫn có thể kiểm tra thêm.`,
        confirmLabel: "Vẫn tạo mẫu",
      });
      if (!accepted) return;
    }
    try {
      const created =
        kind === "QA"
          ? createQaInspection(normalized)
          : createInspection(normalized);
      go(workspaceRoute, created.id);
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Không thể tạo phiếu do dữ liệu vừa thay đổi. Hãy thử lại.",
      );
    }
  };
  const scanSerial = async () => {
    const scanned = await requestText({
      title: "Quét Serial sản phẩm",
      message: "Bản mockup cho phép nhập hoặc dán mã từ máy quét. Khi chuyển sang Canvas, bước này dùng Barcode Reader.",
      initialValue: form.serial,
    });
    if (scanned?.trim())
      setForm({ ...form, serial: scanned.trim().toUpperCase() });
  };
  const scanPo = async () => {
    const scanned = await requestText({
      title: "Quét Production Order",
      message: "Bản mockup cho phép nhập hoặc dán mã từ máy quét. Khi chuyển sang Canvas, bước này dùng Barcode Reader.",
      initialValue: form.poNumber,
    });
    if (scanned?.trim()) {
      setForm({ ...form, poNumber: scanned.trim().toUpperCase() });
      setMessage("");
    }
  };
  const scanPartNo = async () => {
    const scanned = await requestText({
      title: "Quét Part No.",
      message: "Bản mockup cho phép nhập hoặc dán mã từ máy quét. Khi chuyển sang Canvas, bước này dùng Barcode Reader.",
      initialValue: form.partId,
    });
    if (scanned?.trim()) {
      setForm({ ...form, partId: scanned.trim().toUpperCase() });
      setMessage("");
    }
  };
  const leaveHeader = () => {
    if (existing) {
      go(entryRoute);
      return;
    }
    if (availableSessions.length) {
      setChoosingSession(true);
      return;
    }
    setChoosingProduct(true);
  };
  return (
    <>
      <PageHead
        eyebrow={`${kind === "QA" ? "QA" : "OPERATOR"} · BƯỚC 2/3`}
        title={
          existing
            ? "Thông tin phiếu kiểm tra"
            : kind === "QA"
              ? "Tạo phiếu kiểm tra QA"
              : "Tạo phiếu kiểm tra mới"
        }
      >
        <button
          className="btn ghost"
          onClick={leaveHeader}
        >
          <Icon name="close" /> Hủy
        </button>
      </PageHead>
      <div className="form-layout single">
        <form className="panel form-panel" onSubmit={submit}>
          <div className="section-title">
            <span>01</span>
            <div>
              <h2>Thông tin đầu phiếu</h2>
              <p>Out Going Checksheet</p>
            </div>
          </div>
          <div className="selected-product-strip">
            <div>
              <small>LOẠI SẢN PHẨM · CHECKLIST ÁP DỤNG</small>
              <b>
                {form.productType} · {appliedChecklistVersion}
              </b>
            </div>
            {!existing && (
              <button
                type="button"
                className="btn ghost"
                onClick={() => setChoosingProduct(true)}
              >
                Đổi loại
              </button>
            )}
          </div>
          <div className="form-grid sheet-fields">
            <Field label="Production Order *">
              <div className="serial-input-row">
                <input
                  required
                  placeholder="Nhập mã Production Order"
                  value={form.poNumber}
                  readOnly={Boolean(selectedSession)}
                  onChange={(e) => {
                    setForm({ ...form, poNumber: e.target.value.toUpperCase() });
                    setMessage("");
                  }}
                />
                <button
                  type="button"
                  className="btn scan"
                  onClick={scanPo}
                  disabled={Boolean(selectedSession)}
                >
                  <Icon name="scan" /> Quét mã
                </button>
              </div>
            </Field>
            <Field label="Quantity *">
              <input
                required
                type="number"
                min="1"
                value={form.poQuantity}
                disabled={Boolean(selectedSession) || orderLineLocked}
                onChange={(e) =>
                  setForm({ ...form, poQuantity: Number(e.target.value) })
                }
              />
            </Field>
            <Field label="Part No. *">
              <div className="serial-input-row">
                <input
                  required
                  list="po-part-options"
                  placeholder="VD: GB-120-PL-STD"
                  value={form.partId}
                  readOnly={Boolean(selectedSession)}
                  onChange={(e) =>
                    setForm({ ...form, partId: e.target.value.toUpperCase() })
                  }
                />
                <datalist id="po-part-options">
                  {poPartOptions.map((item) => (
                    <option key={item.partId} value={item.partId}>
                      {item.partDescription}
                    </option>
                  ))}
                </datalist>
                <button
                  type="button"
                  className="btn scan"
                  onClick={scanPartNo}
                  disabled={Boolean(selectedSession)}
                >
                  <Icon name="scan" /> Quét mã
                </button>
              </div>
              {!selectedSession && poPartOptions.length > 0 && (
                <small className="field-hint">
                  {orderLineLocked
                    ? `Dòng đơn hàng ${normalizedPo} · ${form.partId} đã có phiếu; Quantity, mô tả và khách hàng được kế thừa.`
                    : `Production Order này đang có ${poPartOptions.length} Part No.: ${poPartOptions
                        .map((item) => item.partId)
                        .join(", ")}. Chọn lại để tránh tạo nhầm dòng mới.`}
                </small>
              )}
            </Field>
            <Field label="Part description *">
              <input
                required
                placeholder="Mô tả sản phẩm"
                value={form.partDescription}
                readOnly={Boolean(selectedSession) || orderLineLocked}
                onChange={(e) =>
                  setForm({ ...form, partDescription: e.target.value })
                }
              />
            </Field>
            <Field label="Customer">
              <input
                placeholder="Tên khách hàng"
                value={form.customer}
                readOnly={Boolean(selectedSession) || orderLineLocked}
                onChange={(e) => setForm({ ...form, customer: e.target.value })}
              />
            </Field>
          </div>
          {effectiveQaProgress && (
            <div className="sample-progress-card qa-manual-progress">
              <div>
                <small>CHỈ TIÊU QA CỦA PRODUCTION ORDER</small>
                <strong>
                  {effectiveQaProgress.completed}/{effectiveQaProgress.target}
                </strong>
                <span>
                  {effectiveQaProgress.reserved - effectiveQaProgress.completed > 0
                    ? `${effectiveQaProgress.reserved - effectiveQaProgress.completed} bản nháp đang giữ chỗ`
                    : "Không có bản nháp giữ chỗ"}
                </span>
              </div>
              <div>
                <InfoRow label="Quantity" value={String(form.poQuantity)} />
                <InfoRow
                  label="Tỷ lệ lấy mẫu"
                  value={`${effectiveQaSamplingRate}%`}
                />
                <InfoRow
                  label={effectiveQaProgress.reserved > effectiveQaProgress.target ? "Vượt mục tiêu" : "Còn thiếu tối thiểu"}
                  value={String(Math.abs(effectiveQaProgress.target - effectiveQaProgress.reserved))}
                />
              </div>
            </div>
          )}
          {operatorProgress && (
            <div className="sample-progress-card qa-manual-progress">
              <div>
                <small>TIẾN ĐỘ OPERATOR CỦA PRODUCTION ORDER</small>
                <strong>
                  {operatorProgress.completed}/{operatorProgress.target}
                </strong>
                <span>
                  {operatorProgress.reserved - operatorProgress.completed > 0
                    ? `${operatorProgress.reserved - operatorProgress.completed} bản nháp đang giữ chỗ`
                    : "Không có bản nháp giữ chỗ"}
                </span>
              </div>
              <div>
                <InfoRow label="Part No." value={form.partId || "—"} />
                <InfoRow label="Quantity" value={String(form.poQuantity)} />
                <InfoRow
                  label="Còn có thể tạo"
                  value={String(Math.max(0, operatorProgress.target - operatorProgress.reserved))}
                />
              </div>
            </div>
          )}
          <div className="serial-entry">
            <div>
              <span>02</span>
              <div>
                <b>Sản phẩm được kiểm tra</b>
                <small>Mã định danh của sản phẩm vật lý</small>
              </div>
            </div>
            <Field label="Serial sản phẩm *">
              <div className="serial-input-row">
                <input
                  required
                  placeholder="Nhập serial sản phẩm"
                  value={form.serial}
                  onChange={(e) =>
                    setForm({ ...form, serial: e.target.value.toUpperCase() })
                  }
                />
                <button
                  type="button"
                  className="btn scan"
                  onClick={scanSerial}
                >
                  <Icon name="scan" /> Quét mã
                </button>
              </div>
            </Field>
          </div>
          {message && <div className="alert error">{message}</div>}
          <div className="form-actions">
            <button
              type="button"
              className="btn ghost"
              onClick={leaveHeader}
            >
              Hủy
            </button>
            <button className="btn primary" disabled={!form.productType}>
              Tiếp tục kiểm tra <span>→</span>
            </button>
          </div>
        </form>
      </div>
    </>
  );
}
function InfoRow({
  label,
  value,
  className = "",
}: {
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <div className={`info-row ${className}`.trim()}>
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}

function ChecklistEditor({
  inspection,
  items,
  maxPhotos,
  maxOverallPhotos,
  locked,
  onResultChange,
  onOverallPhotosChange,
  onQueueStatusChange,
}: {
  inspection: Inspection;
  items: ChecklistItem[];
  maxPhotos: number;
  maxOverallPhotos: number;
  locked: boolean;
  onResultChange: (itemNo: number, patch: Partial<ItemResult>) => void;
  onOverallPhotosChange: (photos: string[]) => void;
  onQueueStatusChange?: (
    scope: string,
    status: EvidenceSyncStatus | null,
  ) => void;
}) {
  const completed = inspection.results.filter((result) => result.value).length;
  return (
    <section className="checklist-list" aria-label="Danh sách điểm kiểm tra">
      <div className="list-toolbar">
        <div>
          <b>Tiến độ kiểm tra</b>
          <span>
            {completed}/{items.length} hoàn tất
          </span>
        </div>
        <div
          className="progress"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={items.length}
          aria-valuenow={completed}
          aria-label="Tiến độ hoàn thành checklist"
        >
          <i
            style={{
              width: `${(completed / Math.max(1, items.length)) * 100}%`,
            }}
          />
        </div>
      </div>
      {items.map((item) => {
        const result = inspection.results.find(
          (entry) => entry.itemNo === item.no,
        )!;
        return (
          <article
            className={`check-item ${result.value === "Fail" ? "has-fail" : ""}`}
            key={item.id}
          >
            <div className="item-no">{String(item.no).padStart(2, "0")}</div>
            <div className="item-main">
              <div className="item-title">
                <div>
                  <b>{item.nameVi}</b>
                  <small>
                    {item.code} · {item.nameEn}
                  </small>
                </div>
                {item.photoRequired && (
                  <span className="required-tag">Bắt buộc ảnh</span>
                )}
              </div>
              <ItemGuidance item={item} />
              <div className="result-buttons" role="group" aria-label={item.nameVi}>
                {(["Pass", "Fail"] as const).map((value) => (
                  <button
                    type="button"
                    disabled={locked}
                    key={value}
                    aria-pressed={result.value === value}
                    className={
                      result.value === value
                        ? `selected ${value.toLowerCase()}`
                        : ""
                    }
                    onClick={() => onResultChange(item.no, { value })}
                  >
                    {value}
                  </button>
                ))}
              </div>
              {(result.value === "Fail" ||
                (item.photoRequired && Boolean(result.value))) && (
                <div
                  className={`evidence-row ${
                    result.value === "Fail"
                      ? "fail-evidence"
                      : "required-photo-evidence"
                  }`}
                >
                  {result.value === "Fail" && (
                    <textarea
                      disabled={locked}
                      required
                      aria-label={`Mô tả sai lệch mục ${item.no}`}
                      placeholder="Mô tả sai lệch bắt buộc..."
                      value={result.note}
                      onChange={(event) =>
                        onResultChange(item.no, { note: event.target.value })
                      }
                    />
                  )}
                  <div>
                    <b className="evidence-required">
                      {result.value === "Fail"
                        ? "Ảnh sai lệch bắt buộc"
                        : "Ảnh kiểm tra bắt buộc"}
                    </b>
                    <PhotoCapture
                      key={`${item.id}-${result.value ?? "empty"}`}
                      photos={result.photos}
                      maxPhotos={maxPhotos}
                      disabled={locked}
                      queueScope={`point:${item.code ?? item.no}`}
                      onQueueStatusChange={onQueueStatusChange}
                      onChange={(photos) =>
                        onResultChange(item.no, { photos })
                      }
                    />
                  </div>
                </div>
              )}
            </div>
          </article>
        );
      })}
      <ProductOverviewPhotos
        photos={inspection.overallPhotos ?? []}
        maxPhotos={maxOverallPhotos}
        disabled={locked}
        onQueueStatusChange={onQueueStatusChange}
        onChange={onOverallPhotosChange}
      />
    </section>
  );
}

function InspectionWorkspace({
  id,
  go,
}: {
  id?: string;
  go: (route: Route, id?: string) => void;
}) {
  const { confirm, requestText } = useAppDialog();
  const {
    inspections,
    saveInspection,
    submitInspection,
    cancelDraft,
    voidInspection,
    currentUser,
    config,
    checklistItems,
    productionLines,
    workShifts,
    persistenceError,
  } = useStore();
  const candidate = inspections.find((item) => item.id === id);
  const found = candidate &&
    (canEditInspection(currentUser, candidate) ||
      canViewInspectionInHistory(currentUser, candidate))
    ? candidate
    : undefined;
  const [draft, setDraft] = useState<Inspection | undefined>(found),
    [message, setMessage] = useState(""),
    [signing, setSigning] = useState(false),
    [canContinueOrder, setCanContinueOrder] = useState(false),
    [evidenceQueue, setEvidenceQueue] = useState<
      Record<string, EvidenceSyncStatus>
    >({});
  useEffect(() => setDraft(found), [found]);
  useEffect(() => setEvidenceQueue({}), [found?.id]);
  const updateEvidenceQueue = useCallback(
    (scope: string, status: EvidenceSyncStatus | null) =>
      setEvidenceQueue((current) => {
        if (!status) {
          const next = { ...current };
          delete next[scope];
          return next;
        }
        return { ...current, [scope]: status };
      }),
    [],
  );
  const editable = Boolean(draft && canEditInspection(currentUser, draft));
  const { status: saveStatus, saveNow } = useInspectionAutosave(
    draft,
    found,
    editable,
    saveInspection,
  );
  if (!draft) return <Empty>Không tìm thấy phiếu kiểm tra.</Empty>;
  const inspectionItems = checklistItems.filter(
    (item) => item.templateId === draft.templateId && item.active !== false,
  );
  const locked = !canEditInspection(currentUser, draft);
  const lineName = catalogDisplayName(productionLines, draft.line);
  const shiftName = catalogDisplayName(workShifts, draft.shift);
  const updateResult = (itemNo: number, patch: Partial<ItemResult>) =>
    setDraft({
      ...draft,
      results: draft.results.map((x) =>
        x.itemNo === itemNo
          ? transitionItemResult(x, patch)
          : x,
      ),
    });
  const persist = () => {
    const saveError = saveNow(draft);
    setMessage(saveError ?? "Đã lưu bản nháp.");
  };
  const requestSignature = () => {
    const queueStatuses = Object.values(evidenceQueue);
    const queueBlock = evidenceQueueBlockReason(queueStatuses);
    if (queueBlock === "UploadError") {
      setMessage("Có ảnh tải lỗi. Hãy thử lại hoặc xóa lựa chọn lỗi trước khi gửi.");
      return;
    }
    if (queueBlock === "UploadInProgress") {
      setMessage("Ảnh đang được đồng bộ. Hãy chờ hoàn tất trước khi gửi.");
      return;
    }
    if (persistenceError) {
      setMessage("Dữ liệu và ảnh chưa được lưu an toàn. Hãy khắc phục lỗi lưu trước khi gửi.");
      return;
    }
    const error = validateLocal(
      draft,
      inspectionItems,
      config.maxPhotos,
      config.maxOverallPhotos,
    );
    if (error) {
      setMessage(error);
      return;
    }
    const saveError = saveNow(draft);
    if (saveError) {
      setMessage(saveError);
      return;
    }
    setSigning(true);
  };
  const submit = () => {
    const signedDraft = draft;
    const qaCounterpart = findInspectionCounterpart(inspections, signedDraft);
    const serverError = submitInspection(signedDraft, currentUser!.id);
    setMessage(
      serverError ??
        (qaCounterpart?.kind === "QA" && qaCounterpart.signedAt
          ? compareInspections(signedDraft, qaCounterpart).length ||
            hasFailedResult(signedDraft, qaCounterpart)
            ? `Đã gửi và đối chiếu. NG đã được ghi nhận và sẽ mở sau khi đủ hai xác nhận Supervisor.`
            : "Đã gửi và đối chiếu. Kết quả đồng nhất, toàn bộ Pass; đang chờ hai Supervisor xác nhận."
          : "Đã gửi phiếu cho Supervisor. Hệ thống đang chờ phiếu QA để đối chiếu."),
    );
    setSigning(false);
    if (!serverError) {
      setDraft({
        ...signedDraft,
        status: "Submitted",
        signedBy: currentUser!.id,
        signedAt: new Date().toISOString(),
      });
      if (draft.round === 1) {
        const progressBeforeSubmit = getOperatorOrderProgress(
          inspections.filter((inspection) => inspection.id !== draft.id),
          draft.poNumber,
          draft.partId,
          draft.poQuantity,
        );
        const hasNextProduct =
          progressBeforeSubmit.completed + 1 < progressBeforeSubmit.target;
        setCanContinueOrder(hasNextProduct);
      }
    }
  };
  const completed = draft.results.filter((x) => x.value).length;
  const canContinueWithNextProduct =
    draft.round === 1 &&
    locked &&
    currentUser?.role === "Operator" &&
    draft.operatorId === currentUser.id &&
    (canContinueOrder ||
      getOperatorOrderProgress(
        inspections,
        draft.poNumber,
        draft.partId,
        draft.poQuantity,
      ).completed < draft.poQuantity);
  const backFromInspection = () => {
    if (!locked) {
      const saveError = saveNow(draft);
      if (saveError) {
        setMessage(saveError);
        return;
      }
    }
    if (draft.reinspectionOf) {
      go("ng");
      return;
    }
    if (!locked) {
      go("new", draft.id);
      return;
    }
    go("history");
  };
  const cancelCurrentDraft = async () => {
    if (!(await confirm({
      title: "Hủy bản nháp",
      message: "Hủy mềm bản nháp này và trả lại chỗ cho Production Order?",
      confirmLabel: "Hủy bản nháp",
    }))) return;
    const error = cancelDraft(draft.id);
    if (error) return setMessage(error);
    go("dashboard");
  };
  const voidCurrentInspection = async () => {
    const reason = await requestText({
      title: "Vô hiệu hóa phiếu đã gửi",
      message: "Phiếu nhập sai sẽ bị vô hiệu hóa và vẫn được giữ để truy vết. Nhập lý do.",
    });
    if (!reason?.trim()) return;
    if (!(await confirm({
      title: "Xác nhận vô hiệu hóa",
      message: "Không thể hoàn tác trên giao diện. Bạn sẽ tạo lại một phiếu mới cho cùng sản phẩm.",
      confirmLabel: "Vô hiệu hóa phiếu",
    }))) return;
    const error = voidInspection(draft.id, reason);
    if (error) return setMessage(error);
    go("history");
  };
  return (
    <>
      <PageHead
        eyebrow={`${draft.kind.toUpperCase()} · ${draft.code}`}
        title={`Phiếu kiểm tra ${inspectionItems.length} điểm`}
        leadingAction={
        <button
          className="btn ghost"
          onClick={backFromInspection}
        >
          <Icon name="back" />
          {draft.reinspectionOf
            ? "Quản lý NG"
            : locked
              ? "Lịch sử"
              : "Thông tin đầu phiếu"}
        </button>
        }
      >
        {draft.status === "Draft" && (
          <button className="btn danger-outline" type="button" onClick={cancelCurrentDraft}>
            Hủy bản nháp
          </button>
        )}
        {locked && !draft.supervisorSignedAt && draft.status !== "Voided" &&
          currentUser?.role === "Operator" && draft.operatorId === currentUser.id && (
            <button className="btn danger-outline" type="button" onClick={voidCurrentInspection}>
              Vô hiệu hóa phiếu
            </button>
          )}
      </PageHead>
      <section className="product-banner">
        <div>
          <small>PRODUCTION ORDER</small>
          <strong>{draft.poNumber}</strong>
        </div>
        <InfoRow
          className="banner-serial"
          label="Serial sản phẩm"
          value={draft.serial}
        />
        <InfoRow
          className="banner-product"
          label="Sản phẩm"
          value={`${draft.productType} · ${draft.partId}`}
        />
        <InfoRow
          className="banner-line"
          label="Dây chuyền / Ca"
          value={`${lineName} · ${shiftName}`}
        />
        <InfoRow
          className="banner-round"
          label="Vòng"
          value={`R${draft.round}`}
        />
        <InspectionWorkflowStatus
          inspection={draft}
          inspections={inspections}
        />
      </section>
      <div className="workspace-layout">
        <ChecklistEditor
          inspection={draft}
          items={inspectionItems}
          maxPhotos={config.maxPhotos}
          maxOverallPhotos={config.maxOverallPhotos}
          locked={locked}
          onResultChange={updateResult}
          onOverallPhotosChange={(overallPhotos) =>
            setDraft({ ...draft, overallPhotos })
          }
          onQueueStatusChange={updateEvidenceQueue}
        />
        <aside className="workspace-side">
          <section className="panel sticky">
            <h3>Tóm tắt phiếu</h3>
            <div
              className="score-ring"
              style={
                {
                  "--score": `${(completed / Math.max(1, inspectionItems.length)) * 360}deg`,
                } as React.CSSProperties
              }
            >
              <b>{completed}</b>
              <span>/ {inspectionItems.length}</span>
            </div>
            <div className="result-summary">
              <span>
                <i className="dot pass" />
                Pass{" "}
                <b>{draft.results.filter((x) => x.value === "Pass").length}</b>
              </span>
              <span>
                <i className="dot fail" />
                Fail{" "}
                <b>{draft.results.filter((x) => x.value === "Fail").length}</b>
              </span>
            </div>
            {locked ? (
              <div className="locked-note">
                ✓ Đã xác nhận bởi <b>{draft.signedBy}</b>
                <small>{formatDate(draft.signedAt)}</small>
              </div>
            ) : (
              <>
                <DraftSaveIndicator status={saveStatus} />
                <button className="btn ghost full" onClick={persist}>
                  Lưu bản nháp
                </button>
                <button
                  className="btn primary full"
                  onClick={requestSignature}
                  disabled={Boolean(
                    evidenceQueueBlockReason(Object.values(evidenceQueue)),
                  ) || Boolean(persistenceError)}
                >
                  <Icon name="sign" /> Xác nhận và gửi
                </button>
              </>
            )}
            {message && (
              <div
                className={`alert ${inspectionMessageTone(message)}`}
              >
                {message}
              </div>
            )}
            {canContinueWithNextProduct && (
              <button
                className="btn primary full"
                onClick={() => go("new", `repeat:${draft.id}`)}
              >
                <Icon name="add" /> Kiểm tra sản phẩm tiếp theo
              </button>
            )}
          </section>
        </aside>
      </div>
      {signing && (
        <ConfirmSignoffModal
          title="Xác nhận phiếu Operator"
          signer={currentUser!}
          statement={`Xác nhận bạn đã trực tiếp kiểm tra sản phẩm ${draft.serial} và kết quả trên phiếu là đúng với những gì quan sát được. Hệ thống ghi lại danh tính và thời điểm xác nhận.`}
          confirmLabel="Xác nhận và gửi"
          onClose={() => setSigning(false)}
          onConfirm={submit}
        />
      )}
    </>
  );
}

function validateLocal(
  inspection: Inspection,
  items: ReturnType<typeof useStore>["checklistItems"],
  maxPhotos: number,
  maxOverallPhotos: number,
) {
  return (
    validateResults(
      inspection.results,
      items,
      maxPhotos,
      inspection.overallPhotos,
      maxOverallPhotos,
    )[0] ?? ""
  );
}

function QaInspection({
  id,
  go,
}: {
  id?: string;
  go: (route: Route, id?: string) => void;
}) {
  const { confirm, requestText } = useAppDialog();
  const {
    inspections,
    completeQa,
    saveInspection,
    cancelDraft,
    voidInspection,
    currentUser,
    checklistItems,
    config,
    productionLines,
    workShifts,
    persistenceError,
  } = useStore();
  const candidate = inspections.find((x) => x.id === id);
  const original = candidate &&
    (canEditInspection(currentUser, candidate) ||
      canViewInspectionInHistory(currentUser, candidate))
    ? candidate
    : undefined;
  // Đối chiếu luôn theo PO + Serial + Round. linkedId có thể còn trỏ tới
  // vòng trước trong lúc một bên tạo phiếu tái kiểm trước bên còn lại.
  const operator = original
    ? findInspectionCounterpart(inspections, original)
    : undefined;
  const [qa, setQa] = useState(original),
    [message, setMessage] = useState(""),
    [signing, setSigning] = useState(false),
    [canContinueOrder, setCanContinueOrder] = useState(false),
    [evidenceQueue, setEvidenceQueue] = useState<
      Record<string, EvidenceSyncStatus>
    >({});
  useEffect(() => setQa(original), [original]);
  useEffect(() => setEvidenceQueue({}), [original?.id]);
  const updateEvidenceQueue = useCallback(
    (scope: string, status: EvidenceSyncStatus | null) =>
      setEvidenceQueue((current) => {
        if (!status) {
          const next = { ...current };
          delete next[scope];
          return next;
        }
        return { ...current, [scope]: status };
      }),
    [],
  );
  const editable = Boolean(qa && canEditInspection(currentUser, qa));
  const { status: saveStatus, saveNow } = useInspectionAutosave(
    qa,
    original,
    editable,
    saveInspection,
  );
  if (!qa) return <Empty>Không tìm thấy phiếu kiểm tra QA.</Empty>;
  const inspectionItems = checklistItems.filter(
    (item) => item.templateId === qa.templateId && item.active !== false,
  );
  const locked = !canEditInspection(currentUser, qa),
    mismatches = operator?.signedAt ? compareInspections(operator, qa) : [];
  const lineName = catalogDisplayName(productionLines, qa.line);
  const shiftName = catalogDisplayName(workShifts, qa.shift);
  const samplingProgress = qa.round === 1
    ? getQaSamplingProgress(
        inspections,
        qa.poNumber,
        qa.partId,
        qa.productType,
        qa.poQuantity,
        config,
      )
    : null;
  const updateResult = (itemNo: number, patch: Partial<ItemResult>) =>
    setQa({
      ...qa,
      results: qa.results.map((x) =>
        x.itemNo === itemNo
          ? transitionItemResult(x, patch)
          : x,
        ),
  });
  const completed = qa.results.filter((result) => result.value).length;
  const qaOrderProgress =
    qa.round === 1
      ? getQaSamplingProgress(
          inspections,
          qa.poNumber,
          qa.partId,
          qa.productType,
          qa.poQuantity,
          config,
        )
      : null;
  const canContinueWithNextSample =
    qa.round === 1 &&
    locked &&
    currentUser?.role === "QA" &&
    qa.qaId === currentUser.id &&
    (canContinueOrder ||
      Boolean(qaOrderProgress && qaOrderProgress.completed < qaOrderProgress.target));
  const requestQaSignature = () => {
    const queueStatuses = Object.values(evidenceQueue);
    const queueBlock = evidenceQueueBlockReason(queueStatuses);
    if (queueBlock === "UploadError") {
      setMessage("Có ảnh tải lỗi. Hãy thử lại trước khi gửi phiếu QA.");
      return;
    }
    if (queueBlock === "UploadInProgress") {
      setMessage("Ảnh đang được đồng bộ. Hãy chờ hoàn tất trước khi gửi.");
      return;
    }
    if (persistenceError) {
      setMessage("Dữ liệu và ảnh chưa được lưu an toàn. Hãy khắc phục lỗi lưu trước khi gửi.");
      return;
    }
    const error = validateLocal(
      qa,
      inspectionItems,
      config.maxPhotos,
      config.maxOverallPhotos,
    );
    if (error) return setMessage(error);
    const saveError = saveNow(qa);
    if (saveError) {
      setMessage(saveError);
      return;
    }
    setSigning(true);
  };
  const submitQa = () => {
    const signedQa = qa;
    const result = completeQa(signedQa, currentUser!.id);
    const pairHasFail = operator?.signedAt
      ? hasFailedResult(operator, signedQa)
      : false;
    setMessage(
      result ??
        (!operator?.signedAt
          ? "Đã gửi phiếu QA. Hệ thống đang chờ phiếu Operator cùng PO, Serial và vòng kiểm tra."
          : mismatches.length || pairHasFail
            ? "Đã đối chiếu. NG đã được ghi nhận và sẽ mở sau khi đủ hai xác nhận Supervisor."
            : "Kết quả đồng nhất và toàn bộ Pass. Đang chờ hai Supervisor xác nhận."),
    );
    setSigning(false);
    if (!result) {
      setQa({
        ...signedQa,
        status: !operator?.signedAt
          ? "Submitted"
          : "PendingSupervisorConfirmation",
        signedBy: currentUser!.id,
        signedAt: new Date().toISOString(),
      });
      if (qa.round === 1) {
        const progressBeforeSubmit = getQaSamplingProgress(
          inspections.filter((inspection) => inspection.id !== qa.id),
          qa.poNumber,
          qa.partId,
          qa.productType,
          qa.poQuantity,
          config,
        );
        const hasNextSample =
          progressBeforeSubmit.completed + 1 < progressBeforeSubmit.target;
        setCanContinueOrder(hasNextSample);
      }
    }
  };
  const backFromQaInspection = () => {
    if (!locked) {
      const saveError = saveNow(qa);
      if (saveError) {
        setMessage(saveError);
        return;
      }
    }
    if (qa.reinspectionOf) {
      go("ng");
      return;
    }
    if (!locked) {
      go("qa-queue", qa.id);
      return;
    }
    go("history");
  };
  const cancelQaDraft = async () => {
    if (!(await confirm({
      title: "Hủy bản nháp QA",
      message: "Hủy mềm bản nháp QA này và trả lại chỗ lấy mẫu?",
      confirmLabel: "Hủy bản nháp",
    }))) return;
    const error = cancelDraft(qa.id);
    if (error) return setMessage(error);
    go("dashboard");
  };
  const voidQaInspection = async () => {
    const reason = await requestText({
      title: "Vô hiệu hóa phiếu đã gửi",
      message: "Phiếu nhập sai sẽ bị vô hiệu hóa và vẫn được giữ để truy vết. Nhập lý do.",
    });
    if (!reason?.trim()) return;
    if (!(await confirm({
      title: "Xác nhận vô hiệu hóa",
      message: "Không thể hoàn tác trên giao diện. Bạn sẽ tạo lại một phiếu mới cho cùng sản phẩm.",
      confirmLabel: "Vô hiệu hóa phiếu",
    }))) return;
    const error = voidInspection(qa.id, reason);
    if (error) return setMessage(error);
    go("history");
  };
  return (
    <>
      <PageHead
        eyebrow={`QA INSPECTION · ${qa.code}`}
        title="Phiếu kiểm tra QA"
        leadingAction={
        <button
          className="btn ghost"
          onClick={backFromQaInspection}
        >
          <Icon name="back" />
          {currentUser?.role !== "QA"
            ? "Lịch sử"
            : qa.reinspectionOf
              ? "Quản lý NG"
              : locked
                ? "Lịch sử"
                : "Thông tin đầu phiếu"}
        </button>
        }
      >
        {qa.status === "Draft" && (
          <button className="btn danger-outline" type="button" onClick={cancelQaDraft}>
            Hủy bản nháp
          </button>
        )}
        {locked && !qa.supervisorSignedAt && qa.status !== "Voided" &&
          currentUser?.role === "QA" && qa.qaId === currentUser.id && (
            <button className="btn danger-outline" type="button" onClick={voidQaInspection}>
              Vô hiệu hóa phiếu
            </button>
          )}
      </PageHead>
      <section className="product-banner">
        <div>
          <small>PRODUCTION ORDER</small>
          <strong>{qa.poNumber}</strong>
        </div>
        <InfoRow
          className="banner-serial"
          label="Serial sản phẩm"
          value={qa.serial}
        />
        <InfoRow
          className="banner-product"
          label="Sản phẩm"
          value={`${qa.productType} · ${qa.partId}`}
        />
        <InfoRow
          className="banner-line"
          label="Dây chuyền / Ca"
          value={`${lineName} · ${shiftName}`}
        />
        <InfoRow
          className="banner-round"
          label="Vòng"
          value={`R${qa.round}`}
        />
        <InspectionWorkflowStatus inspection={qa} inspections={inspections} />
      </section>
      <div className="workspace-layout">
        <ChecklistEditor
          inspection={qa}
          items={inspectionItems}
          maxPhotos={config.maxPhotos}
          maxOverallPhotos={config.maxOverallPhotos}
          locked={locked}
          onResultChange={updateResult}
          onOverallPhotosChange={(overallPhotos) =>
            setQa({ ...qa, overallPhotos })
          }
          onQueueStatusChange={updateEvidenceQueue}
        />
        <aside className="workspace-side">
          <section className="panel sticky qa-summary">
          <h3>Tiến độ phiếu QA</h3>
          {samplingProgress && samplingProgress.reserved > samplingProgress.target && (
            <div className="alert warning">
              Production Order đang vượt mục tiêu QA {samplingProgress.reserved - samplingProgress.target} mẫu. Phiếu vẫn được phép hoàn tất và sẽ được ghi nhận là kiểm tra vượt mẫu.
            </div>
          )}
          <div className="cross-result good">
            <strong>{completed}</strong>
            <span>trên {inspectionItems.length} điểm đã kiểm tra</span>
          </div>
          <p>
            {completed}/{inspectionItems.length} điểm đã kiểm tra
          </p>
          {!locked && (
            <>
              <DraftSaveIndicator status={saveStatus} />
              <button
                className="btn ghost full"
                onClick={() => {
                  const saveError = saveNow(qa);
                  setMessage(saveError ?? "Đã lưu bản nháp.");
                }}
              >
                Lưu bản nháp
              </button>
              <button
                className="btn primary full"
                onClick={requestQaSignature}
                disabled={Boolean(
                  evidenceQueueBlockReason(Object.values(evidenceQueue)),
                ) || Boolean(persistenceError)}
              >
                <Icon name="sign" /> Xác nhận và gửi phiếu QA
              </button>
            </>
          )}
          {locked && (
            <div className="locked-note">
              ✓ QA đã xác nhận bởi <b>{qa.signedBy}</b>
              <small>{formatDate(qa.signedAt)}</small>
            </div>
          )}
          {message && (
            <div className={`alert ${inspectionMessageTone(message)}`}>
              {message}
            </div>
          )}
          {canContinueWithNextSample && (
            <button
              className="btn primary full"
              onClick={() => go("qa-queue", `repeat:${qa.id}`)}
            >
              <Icon name="add" /> Kiểm tra sản phẩm tiếp theo
            </button>
          )}
          </section>
        </aside>
      </div>
      {signing && (
        <ConfirmSignoffModal
          title="Xác nhận phiếu QA"
          signer={currentUser!}
          statement={`Xác nhận bạn đã trực tiếp kiểm tra mẫu ${qa.serial} và kết quả trên phiếu là đúng với những gì quan sát được. Hệ thống ghi lại danh tính và thời điểm xác nhận.`}
          confirmLabel="Xác nhận và gửi"
          onClose={() => setSigning(false)}
          onConfirm={submitQa}
        />
      )}
    </>
  );
}
function NgCases({
  id,
  go,
}: {
  id?: string;
  go: (route: Route, id?: string) => void;
}) {
  const { ngCases, inspections, createReinspection, currentUser } =
    useStore();
  const scopedNgCases = ngCases
    .filter((ng) => canViewNgCase(currentUser, ng, inspections))
    .sort((a, b) => (a.id === id ? -1 : b.id === id ? 1 : 0));
  const visibleNgCases = id
    ? scopedNgCases.filter((ng) => ng.id === id)
    : scopedNgCases.filter((ng) => ng.status === "Open");
  const openInspection = (ngId: string) => {
    if (!currentUser || !["Operator", "QA"].includes(currentUser.role)) return;
    const kind = currentUser.role as "Operator" | "QA";
    const created = createReinspection(ngId, kind, currentUser.id);
    if (created)
      go(kind === "Operator" ? "inspection" : "qa-inspection", created.id);
  };
  return (
    <>
      <PageHead
        eyebrow="NON-CONFORMITY"
        title={
          id
            ? "Chi tiết sai lệch NG"
            : isSupervisorRole(currentUser?.role)
              ? "Theo dõi tái kiểm NG"
              : "NG cần kiểm tra lại"
        }
        leadingAction={
          <button className="btn ghost" onClick={() => go("dashboard")}>
            <Icon name="back" /> Tổng quan
          </button>
        }
      />
      <div className="ng-grid">
        {visibleNgCases.map((ng) => {
          const inspection = inspections.find(
            (x) => x.id === (ng.qaInspectionId ?? ng.inspectionId),
          );
          const nextRound = (ng.round ?? inspection?.round ?? 1) + 1;
          const operatorReinspection = inspections.find(
            (item) =>
              normalizeBusinessValue(item.poNumber) === normalizeBusinessValue(ng.poNumber ?? inspection?.poNumber ?? "") &&
              normalizeBusinessValue(item.serial) === normalizeBusinessValue(ng.serial) &&
              item.kind === "Operator" &&
              item.round === nextRound &&
              item.status !== "Cancelled" && item.status !== "Voided",
          );
          const qaReinspection = inspections.find(
            (item) =>
              normalizeBusinessValue(item.poNumber) === normalizeBusinessValue(ng.poNumber ?? inspection?.poNumber ?? "") &&
              normalizeBusinessValue(item.serial) === normalizeBusinessValue(ng.serial) &&
              item.kind === "QA" &&
              item.round === nextRound &&
              item.status !== "Cancelled" && item.status !== "Voided",
          );
          const ownReinspection =
            currentUser?.role === "Operator"
              ? operatorReinspection
              : currentUser?.role === "QA"
                ? qaReinspection
                : undefined;
          const comparisonRoundAwaitingSignatures =
            !canStartNextNgRound(ng, inspections);
          const progressText = (item?: Inspection) =>
            item?.supervisorSignedAt
              ? "Đã được Supervisor xác nhận"
              : item?.signedAt
                ? "Đã gửi · Chờ Supervisor"
                : item
                  ? "Đang kiểm tra"
                  : "Chưa tạo";
          return (
            <article
              className={`panel ng-card ${ng.status.toLowerCase()} ${ng.id === id ? "notification-target" : ""}`}
              key={ng.id}
            >
              <header>
                <div>
                  <span className="ng-code">{ng.id}</span>
                  <h2>{ng.serial}</h2>
                </div>
                <span className={`ng-state ${ng.status.toLowerCase()}`}>
                  {ng.status === "Open" ? "ĐANG MỞ" : "ĐÃ ĐÓNG"}
                </span>
              </header>
              <div className="ng-body">
                <InfoRow
                  label="Production Order"
                  value={inspection?.poNumber ?? "—"}
                />
                <InfoRow
                  label="Phiếu phát hiện"
                  value={inspection?.code ?? "—"}
                />
                <InfoRow
                  label="Vòng kiểm"
                  value={`R${inspection?.round ?? 1}`}
                />
                <InfoRow
                  label="Điểm phát sinh NG"
                  value={ng.itemNos.map((x) => `#${x}`).join(", ")}
                />
                <InfoRow
                  label="Nguyên nhân"
                  value={
                    ng.reason === "Both"
                      ? "Sai khác và có Fail"
                      : ng.reason === "Mismatch"
                        ? "Kết quả Operator/QA khác nhau"
                        : ng.reason === "Fail"
                          ? "Sản phẩm còn Fail"
                          : "Dữ liệu lịch sử"
                  }
                />
                <p>{ng.description}</p>
                <div className="reinspection-progress">
                  <InfoRow
                    label={`Operator · R${nextRound}`}
                    value={progressText(operatorReinspection)}
                  />
                  <InfoRow
                    label={`QA · R${nextRound}`}
                    value={progressText(qaReinspection)}
                  />
                </div>
              </div>
              <footer>
                <small>Tạo lúc {formatDate(ng.createdAt)}</small>
                {ng.status === "Open" &&
                  ["Operator", "QA"].includes(currentUser?.role ?? "") &&
                  !comparisonRoundAwaitingSignatures && (
                    <button
                      className="btn small primary"
                      onClick={() => openInspection(ng.id)}
                    >
                      {ownReinspection
                        ? ownReinspection.signedAt
                          ? `Xem phiếu R${nextRound}`
                          : `Tiếp tục kiểm tra R${nextRound}`
                        : `Kiểm tra lại · Tạo R${nextRound}`}
                    </button>
                  )}
                {ng.status === "Open" &&
                  ["Operator", "QA"].includes(currentUser?.role ?? "") &&
                  comparisonRoundAwaitingSignatures && (
                    <small>
                      Chờ đủ hai Supervisor xác nhận R{ng.round ?? inspection?.round ?? 1}
                    </small>
                  )}
                {ng.status === "Open" && isSupervisorRole(currentUser?.role) && (
                  <small>Chỉ theo dõi · chờ Operator và QA tái kiểm</small>
                )}
              </footer>
            </article>
          );
        })}
      </div>
      {!visibleNgCases.length && (
        <section className="panel">
          <Empty>Không có NG đang mở trong phạm vi của bạn.</Empty>
        </section>
      )}
    </>
  );
}

function SupervisorConfirmation({
  id,
  go,
}: {
  id?: string;
  go: (route: Route, id?: string) => void;
}) {
  const {
    inspections,
    checklistItems,
    checklistTemplates,
    signSupervisor,
    currentUser,
    users,
    config,
    productionLines,
    workShifts,
  } = useStore();
  const queue = inspections
    .filter(
      (inspection) =>
        canSupervisorHandleInspection(currentUser, inspection) &&
        Boolean(inspection.signedAt) &&
        !inspection.supervisorSignedAt &&
        inspection.status !== "ShipmentOK" &&
        inspection.status !== "Voided" &&
        inspection.status !== "Cancelled",
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const [selected, setSelected] = useState(id ?? queue[0]?.id);
  const [signing, setSigning] = useState(false);
  const [message, setMessage] = useState<{
    inspectionId: string;
    text: string;
  } | null>(null);
  useEffect(() => {
    if (!queue.some((item) => item.id === selected)) {
      setSelected(queue[0]?.id);
      setMessage(null);
      setSigning(false);
    }
  }, [queue, selected]);
  const inspection =
    queue.find((item) => item.id === selected) ?? queue[0];
  if (!inspection)
    return (
      <>
        <PageHead eyebrow="SUPERVISOR" title="Xác nhận phiếu kiểm tra" />
        <section className="panel">
          <Empty>Không có phiếu nào đang chờ bạn xác nhận.</Empty>
        </section>
      </>
    );
  const counterpart = findInspectionCounterpart(inspections, inspection);
  const inspectorId =
    inspection.kind === "QA" ? inspection.qaId : inspection.operatorId;
  const inspector = users.find((user) => user.id === inspectorId);
  const inspectionItems = checklistItems
    .filter(
      (item) =>
        item.templateId === inspection.templateId && item.active !== false,
    )
    .sort((a, b) => a.no - b.no);
  const checklistTemplate = checklistTemplates.find(
    (template) => template.id === inspection.templateId,
  );
  const lineName = catalogDisplayName(productionLines, inspection.line);
  const shiftName = catalogDisplayName(workShifts, inspection.shift);
  const finishSignature = () => {
    const error = signSupervisor(inspection.id, currentUser!.id);
    const signedCurrent = {
      ...inspection,
      supervisorSignedAt: new Date().toISOString(),
    };
    const operator =
      inspection.kind === "Operator" ? signedCurrent : counterpart;
    const qa = inspection.kind === "QA" ? signedCurrent : counterpart;
    const bothSigned = Boolean(
      operator?.supervisorSignedAt && qa?.supervisorSignedAt,
    );
    setMessage({
      inspectionId: inspection.id,
      text:
        error ??
        (bothSigned && operator && qa
          ? canMarkShipmentOk(operator, qa)
            ? "Đã đủ hai xác nhận Supervisor. Sản phẩm chuyển Shipment OK."
            : "Đã đủ hai xác nhận Supervisor. NG đã được mở để Operator và QA tái kiểm."
          : "Đã xác nhận phiếu. Hệ thống đang chờ xác nhận của Supervisor còn lại."),
    });
    setSigning(false);
  };
  const visibleMessage =
    message?.inspectionId === inspection.id ? message.text : "";
  return (
    <>
      <PageHead
        eyebrow={currentUser?.role === "SupervisorQA" ? "QA SUPERVISOR CONFIRMATION" : "OPERATOR SUPERVISOR CONFIRMATION"}
        title="Xác nhận phiếu kiểm tra"
      >
        <button className="btn ghost" onClick={() => go("history")}>
          <Icon name="history" /> Lịch sử xác nhận
        </button>
      </PageHead>
      <div className="approval-layout">
        <aside className="panel approval-queue">
          <h3>
            Chờ xác nhận <span>{queue.length}</span>
          </h3>
          {queue.map((item) => (
            <button
              className={item.id === inspection.id ? "active" : ""}
              key={item.id}
              onClick={() => {
                setSelected(item.id);
                setMessage(null);
              }}
            >
              <b>{item.serial}</b>
              <small>
                {item.kind} · {item.code} · R{item.round}
              </small>
              <span>→</span>
            </button>
          ))}
        </aside>
        <section className="panel approval-detail">
          <div className="approval-title">
            <div>
              <span className="kicker">{inspection.kind.toUpperCase()} INSPECTION</span>
              <h2>{inspection.serial}</h2>
              <p>
                {inspection.code} · {inspection.productType} · R{inspection.round}
              </p>
            </div>
            <span className="status status-PendingSupervisorConfirmation">
              Chờ bạn xác nhận
            </span>
          </div>
          <div className="confirmation-context confirmation-product-context">
            <div>
              <span>Người kiểm tra</span>
              <b>{inspector?.name ?? inspectorId} · Đã xác nhận</b>
            </div>
            <div>
              <span>Production Order</span>
              <b>{inspection.poNumber}</b>
            </div>
            <div>
              <span>Serial sản phẩm</span>
              <b>{inspection.serial}</b>
            </div>
            <div>
              <span>Part No.</span>
              <b>{inspection.partId}</b>
            </div>
            <div>
              <span>Part description</span>
              <b>{inspection.partDescription}</b>
            </div>
            <div>
              <span>Customer</span>
              <b>{inspection.customer || "—"}</b>
            </div>
            <div>
              <span>Quantity</span>
              <b>{inspection.poQuantity}</b>
            </div>
            <div>
              <span>Dây chuyền / Ca</span>
              <b>{lineName} · {shiftName}</b>
            </div>
            <div>
              <span>Checklist</span>
              <b>{checklistTemplate?.name ?? inspection.productType} · {checklistTemplate?.version ?? "—"}</b>
            </div>
          </div>
          {inspection.signedAt && (
            <div className="inspector-confirmation">
              <span>
                <b>Người kiểm tra đã xác nhận</b>
                <small>
                  {inspector?.name ?? inspectorId} · {formatDate(inspection.signedAt)}
                </small>
              </span>
              <em>{inspection.kind}</em>
            </div>
          )}
          <h3 className="subhead">Nội dung phiếu {inspection.kind}</h3>
          <div className="supervisor-review-list">
            {inspectionItems.map((item) => {
              const result = inspection.results.find(
                (entry) => entry.itemNo === item.no,
              );
              return (
                <article
                  className={`supervisor-review-item ${result?.value === "Fail" ? "mismatch" : ""}`}
                  key={item.id}
                >
                  <header>
                    <span>{String(item.no).padStart(2, "0")}</span>
                    <div>
                      <b>{item.nameVi}</b>
                      <small>{item.code} · {item.nameEn}</small>
                    </div>
                    <em>{result?.value ?? "CHƯA CÓ"}</em>
                  </header>
                  {result?.value === "Fail" && (
                    <div className="supervisor-result-columns single">
                      <section>
                        <p>{result.note}</p>
                        <div className="review-evidence-row">
                          {result.photos.map((photo, index) =>
                            photo.startsWith("data:image") ? (
                              <img
                                key={`${photo.slice(0, 24)}-${index}`}
                                src={photo}
                                alt={`Ảnh Fail ${index + 1}`}
                              />
                            ) : (
                              <span key={`${photo}-${index}`}>
                                <Icon name="photo" /> Ảnh {index + 1}
                              </span>
                            ),
                          )}
                        </div>
                      </section>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
          <ProductOverviewPhotos
            photos={inspection.overallPhotos ?? []}
            maxPhotos={config.maxOverallPhotos}
            disabled
            onChange={() => undefined}
          />
        </section>
        <aside className="panel decision-panel">
          <span className="kicker">PHIẾU {inspection.kind.toUpperCase()}</span>
          <h2>Xác nhận phiếu</h2>
          <p>
            Xác nhận <b>{inspector?.name ?? inspectorId}</b> đã thực hiện kiểm tra.
          </p>
          <button className="btn success full" onClick={() => setSigning(true)}>
            <Icon name="sign" /> Xác nhận
          </button>
          <small>
            Xác nhận này không quyết định sản phẩm đạt hay không đạt. Mỗi phiếu
            được xác nhận riêng.
          </small>
          {visibleMessage && (
            <div
              className={`alert ${visibleMessage.includes("Shipment OK") || visibleMessage.startsWith("Đã xác nhận") ? "success" : "warning"}`}
            >
              {visibleMessage}
            </div>
          )}
        </aside>
      </div>
      {signing && (
        <ConfirmSignoffModal
          title={`Xác nhận phiếu ${inspection.kind}`}
          signer={currentUser!}
          statement={`Xác nhận ${inspector?.name ?? inspectorId} đã thực hiện việc kiểm tra ghi trên phiếu ${inspection.code}. Đây là xác nhận công việc đã được thực hiện, không phải phê duyệt chất lượng sản phẩm.`}
          confirmLabel="Xác nhận"
          onClose={() => setSigning(false)}
          onConfirm={finishSignature}
        />
      )}
    </>
  );
}

function History({
  id,
  go,
}: {
  id?: string;
  go: (route: Route, id?: string) => void;
}) {
  const { inspections, ngCases, currentUser } = useStore();
  const initialPreset = parseHistoryPreset(id);
  const isRecentShipmentPreset = initialPreset === "ShipmentOKRecent";
  const detailId = id?.startsWith("detail:") ? id.slice("detail:".length) : "";
  const [query, setQuery] = useState(
      () =>
        initialPreset
          ? ""
          : (inspections.find((item) => item.id === id)?.serial ?? ""),
    ),
    [status, setStatus] = useState(
      isRecentShipmentPreset ? "ShipmentOK" : initialPreset ?? "All",
    ),
    [date, setDate] = useState(""),
    [recentShipmentOnly, setRecentShipmentOnly] = useState(isRecentShipmentPreset);
  const isSupervisorHistory = isSupervisorRole(currentUser?.role);
  const signedDetail = isSupervisorHistory
    ? inspections.find(
        (inspection) =>
          inspection.id === detailId &&
          canViewInspectionInHistory(currentUser, inspection),
      )
    : undefined;
  const matchesStatusFilter = (inspection: Inspection) => {
    if (status === "All") return true;
    if (status === "PendingSupervisor")
      return Boolean(inspection.signedAt) && !inspection.supervisorSignedAt;
    if (status === "Signed") return Boolean(inspection.supervisorSignedAt);
    if (status === "Operator" || status === "QA")
      return inspection.kind === status;
    return inspection.status === status;
  };
  const rows = inspections
    .filter(
      (x) =>
        canViewInspectionInHistory(currentUser, x) &&
        matchesSearchPrefix(query, x.serial, x.code, x.partId, x.poNumber) &&
        matchesStatusFilter(x) &&
        (!recentShipmentOnly ||
          (x.status === "ShipmentOK" &&
            Date.now() - new Date(x.updatedAt).getTime() <= 7 * 86_400_000)) &&
        (!date ||
          (isSupervisorHistory
            ? localDateKey(x.supervisorSignedAt) === date
            : localDateKey(x.createdAt) === date)),
    )
    .sort((a, b) => {
      const aTime = isSupervisorHistory
        ? (a.supervisorSignedAt ?? "")
        : a.createdAt;
      const bTime = isSupervisorHistory
        ? (b.supervisorSignedAt ?? "")
        : b.createdAt;
      return bTime.localeCompare(aTime);
    });
  return (
    <>
      <PageHead
        eyebrow={isSupervisorHistory ? "CONFIRMATION AUDIT" : "TRACEABILITY"}
        title={
          isSupervisorHistory
            ? "Lịch sử xác nhận phiếu"
            : "Lịch sử kiểm tra"
        }
      >
        {canExportReports(currentUser?.role) && (
          <button
            className="btn ghost"
            onClick={() => exportCsv(rows, currentUser?.role)}
          >
            <Icon name="download" /> Xuất lịch sử
          </button>
        )}
      </PageHead>
      <section className="panel">
        <div className="filterbar labeled-filterbar">
          <label className="filter-control filter-search-control">
            <span>Tìm kiếm</span>
            <div className="search">
              <Icon name="search" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Bắt đầu bằng Serial, mã phiếu hoặc Part No."
              />
            </div>
          </label>
          <label className="filter-control">
            <span>{isSupervisorHistory ? "Loại phiếu" : "Trạng thái"}</span>
            <select
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setRecentShipmentOnly(false);
              }}
            >
              {isSupervisorHistory ? (
                <>
                  <option value="All">Tất cả phiếu đã xác nhận</option>
                  <option value="Signed">Đã xác nhận</option>
                  <option value="Operator">Phiếu Operator</option>
                  <option value="QA">Phiếu QA</option>
                  <option value="ShipmentOK">Shipment OK</option>
                </>
              ) : (
                <>
                  <option value="All">Tất cả trạng thái</option>
                  <option value="PendingSupervisor">Chờ Supervisor</option>
                  {visibleStatusEntries.map(([value, label]) => (
                    <option value={value} key={value}>
                      {label}
                    </option>
                  ))}
                </>
              )}
            </select>
          </label>
          <label className="filter-control">
            <span>{isSupervisorHistory ? "Ngày xác nhận" : "Ngày tạo"}</span>
            <input
              type="date"
              value={date}
              onChange={(event) => {
                setDate(event.target.value);
                setRecentShipmentOnly(false);
              }}
            />
          </label>
          {(query || status !== "All" || date || recentShipmentOnly) && (
            <button
              type="button"
              className="btn ghost clear-filter-button"
              onClick={() => {
                setQuery("");
                setStatus("All");
                setDate("");
                setRecentShipmentOnly(false);
              }}
            >
              Xóa bộ lọc
            </button>
          )}
        </div>
        {recentShipmentOnly && (
          <p className="filter-preset-note">
            Đang hiển thị Shipment OK trong 7 ngày gần nhất.
          </p>
        )}
        {signedDetail && (
          <section className="history-readonly-detail" aria-label="Chi tiết phiếu đã xác nhận">
            <div className="panel-head">
              <div>
                <small>PHIẾU ĐÃ XÁC NHẬN · CHỈ ĐỌC</small>
                <h2>{signedDetail.code} · {signedDetail.serial}</h2>
              </div>
              <button className="btn ghost small" onClick={() => go("history")}>
                Đóng chi tiết
              </button>
            </div>
            <div className="info-grid">
              <InfoRow label="Production Order" value={signedDetail.poNumber} />
              <InfoRow label="Part No." value={signedDetail.partId} />
              <InfoRow label="Vòng" value={`R${signedDetail.round}`} />
              <InfoRow label="Người kiểm tra" value={signedDetail.kind === "QA" ? signedDetail.qaId ?? "—" : signedDetail.operatorId} />
              <InfoRow label="Supervisor xác nhận" value={signedDetail.approverId ?? "—"} />
              <InfoRow label="Thời gian xác nhận" value={formatDate(signedDetail.supervisorSignedAt)} />
            </div>
          </section>
        )}
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Phiếu / Loại</th>
                <th>Serial / Sản phẩm</th>
                <th>
                  {isSupervisorHistory ? "Thao tác Supervisor" : "Người thực hiện"}
                </th>
                <th>{isSupervisorHistory ? "Thời gian xử lý" : "Ngày tạo"}</th>
                <th>{isSupervisorHistory ? "Trạng thái xác nhận" : "Trạng thái"}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((item) => (
                <tr key={item.id}>
                  <td>
                    <b>{item.code}</b>
                    <small>
                      {item.kind} · R{item.round}
                    </small>
                  </td>
                  <td>
                    <b>{item.serial}</b>
                    <small>
                      {item.productType} · {item.partId}
                    </small>
                  </td>
                  <td>
                    {isSupervisorHistory ? (
                      <>
                        <b>Đã xác nhận phiếu {item.kind}</b>
                        <small>Supervisor: {item.approverId}</small>
                      </>
                    ) : item.kind === "QA" ? (
                      item.qaId
                    ) : (
                      item.operatorId
                    )}
                  </td>
                  <td>
                    {isSupervisorHistory ? (
                      formatDate(item.supervisorSignedAt)
                    ) : (
                      formatDate(item.createdAt)
                    )}
                  </td>
                  <td>
                    {isSupervisorHistory ? (
                      <SupervisorConfirmStatus inspection={item} />
                    ) : (
                      <InspectionWorkflowStatus
                        inspection={item}
                        inspections={inspections}
                      />
                    )}
                  </td>
                  <td>
                    <button
                      className="row-link"
                      onClick={() => {
                        if (isSupervisorHistory) return go("history", `detail:${item.id}`);
                        go(
                          item.status === "CrossCheckFailed"
                            ? "ng"
                            : item.kind === "QA"
                              ? "qa-inspection"
                              : "inspection",
                          item.status === "CrossCheckFailed"
                            ? ngCases.find((ng) => {
                                const qa = inspections.find(
                                  (inspection) => inspection.id === ng.inspectionId,
                                );
                                return (
                                  ng.status === "Open" &&
                                  (ng.inspectionId === item.id ||
                                    qa?.linkedId === item.id)
                                );
                              })?.id
                            : item.id,
                        );
                      }}
                    >
                      Chi tiết →
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!rows.length && <Empty>Không tìm thấy dữ liệu phù hợp bộ lọc.</Empty>}
      </section>
    </>
  );
}

function Reports({ id }: { id?: string }) {
  const {
    inspections,
    ngCases,
    checklistItems,
    productionLines,
    currentUser,
  } = useStore();
  const [fromDate, setFromDate] = useState(""),
    [toDate, setToDate] = useState(""),
    [machine, setMachine] = useState(""),
    [productType, setProductType] = useState<"All" | ProductType>("All"),
    [line, setLine] = useState("All"),
    [approvalStatus, setApprovalStatus] = useState<"All" | InspectionStatus>(
      "All",
    );
  useEffect(() => {
    const inspectionId = id?.startsWith("inspection:")
      ? id.slice("inspection:".length)
      : "";
    const source = inspections.find((inspection) => inspection.id === inspectionId);
    if (!source) return;
    setMachine(source.serial);
    setProductType(source.productType);
    setLine(source.line);
    setApprovalStatus("All");
  }, [id]);
  const roleInspections = inspections.filter((inspection) =>
    isSupervisorRole(currentUser?.role)
      ? canSupervisorHandleInspection(currentUser, inspection)
      : true,
  );
  const matchesReportBase = (
    inspection: Inspection,
    metricDate = inspectionMetricDate(inspection),
  ) => {
    return (
      (!fromDate || metricDate >= fromDate) &&
      (!toDate || metricDate <= toDate) &&
      matchesSearchPrefix(
        machine,
        inspection.serial,
        inspection.partId,
        inspection.partDescription,
      ) &&
      (productType === "All" || inspection.productType === productType) &&
      (line === "All" || inspection.line === line)
    );
  };
  const reportSource = latestRoundInspections(roleInspections);
  const filteredInspections = reportSource.filter(
    (inspection) =>
      matchesReportBase(inspection) &&
      (approvalStatus === "All" || inspection.status === approvalStatus),
  );
  const qualityUnits = latestConfirmedProductQualityUnits(roleInspections).filter(
    (unit) => {
      const completedDate = localDateKey(unit.completedAt);
      return (
        matchesReportBase(unit.operator, completedDate) &&
        (approvalStatus === "All" ||
          unit.operator.status === approvalStatus ||
          unit.qa.status === approvalStatus)
      );
    },
  );
  const filteredNgCases = filterQualityNgCases(ngCases, inspections, {
    fromDate,
    toDate,
    machine,
    productType,
    line,
    status: approvalStatus,
    approverId:
      isSupervisorRole(currentUser?.role) ? currentUser?.id : undefined,
    inspectionKind:
      currentUser?.role === "SupervisorOperator"
        ? "Operator"
        : currentUser?.role === "SupervisorQA"
          ? "QA"
          : undefined,
  });
  const uniqueSerials = qualityUnits.length,
    shipped = qualityUnits.filter(
      (unit) =>
        unit.operator.status === "ShipmentOK" || unit.qa.status === "ShipmentOK",
    ).length,
    passRate = Math.round(
      (qualityUnits.filter((unit) => unit.passed).length /
        Math.max(1, qualityUnits.length)) *
        100,
    );
  const uniqueFailureCounts = countUniqueFailuresByChecklistItem(
    qualityUnits.flatMap((unit) => [unit.operator, unit.qa]),
  );
  const topFails = checklistItems
    .map((item) => ({
      ...item,
      count:
        uniqueFailureCounts.get(`${item.templateId}|${item.no}`) ?? 0,
    }))
    .filter((item) => item.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);
  const trend = Array.from(
    qualityUnits.reduce((groups, unit) => {
      const date = localDateKey(unit.completedAt);
      const current = groups.get(date) ?? { pass: 0, total: 0 };
      current.pass += unit.passed ? 1 : 0;
      current.total += 1;
      groups.set(date, current);
      return groups;
    }, new Map<string, { pass: number; total: number }>()),
  )
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-6)
    .map(([date, value]) => ({
      date,
      rate: Math.round((value.pass / Math.max(1, value.total)) * 100),
    }));
  // Biểu đồ cột thay cho đường cong: Canvas App không vẽ được đường mượt, còn
  // một cột = một rectangle có Height tỷ lệ thì dựng lại được y hệt.
  const maxFailCount = Math.max(1, ...topFails.map((item) => item.count));
  const productBreakdown = (
    ["GearBox", "Motor", "GearMotor"] as ProductType[]
  ).map((type) => {
    const count = qualityUnits.filter(
      (unit) => unit.operator.productType === type,
    ).length;
    return {
      type,
      count,
      percent: Math.round((count / Math.max(1, uniqueSerials)) * 100),
    };
  });
  // Thanh ngang xếp chồng thay cho biểu đồ tròn: Canvas App không vẽ được cung
  // tròn, nhưng một hàng rectangle chia theo tỷ lệ thì dựng được nguyên vẹn.
  const productColors = [
    "var(--clr-navy-700)",
    "var(--clr-success)",
    "var(--clr-warning)",
  ];
  const productSegments = productBreakdown.filter((item) => item.count > 0);
  const lineQuality = Array.from(
    new Set([
      ...qualityUnits.map((unit) => unit.operator.line),
      ...filteredNgCases.flatMap((ng) => {
        const source = inspections.find((item) => item.id === ng.inspectionId);
        return source ? [source.line] : [];
      }),
    ]),
  ).map((lineCode) => {
    const failUnits = qualityUnits.filter(
      (unit) => unit.operator.line === lineCode && unit.hasFail,
    ).length;
    const ngUnits = new Set(
      filteredNgCases
        .map((ng) => inspections.find((item) => item.id === ng.inspectionId))
        .filter(
          (inspection): inspection is Inspection =>
            Boolean(inspection && inspection.line === lineCode),
        )
        .map(inspectionUnitKey),
    ).size;
    return {
      code: lineCode,
      name: catalogDisplayName(productionLines, lineCode),
      fail: failUnits,
      ng: ngUnits,
    };
  });
  const maxLineIssueCount = Math.max(
    1,
    ...lineQuality.flatMap((item) => [item.fail, item.ng]),
  );
  const reportStatusSummary = visibleStatusEntries
    .map(([value, label]) => ({
      status: value as InspectionStatus,
      label,
      count: filteredInspections.filter((item) => item.status === value).length,
    }))
    .filter((item) => item.count > 0);
  const totalStatusCount = reportStatusSummary.reduce(
    (sum, item) => sum + item.count,
    0,
  );
  return (
    <>
      <PageHead
        eyebrow="QUALITY ANALYTICS"
        title="Dashboard & báo cáo chất lượng"
      >
        <button className="btn ghost" onClick={() => window.print()}>
          <Icon name="download" /> In / Lưu PDF
        </button>
        <button
          className="btn primary"
          onClick={() => exportCsv(filteredInspections)}
          disabled={!filteredInspections.length}
        >
          <Icon name="download" /> Xuất Excel (CSV)
        </button>
      </PageHead>
      <section className="panel report-filterbar">
        <Field label="Từ ngày">
          <input
            type="date"
            value={fromDate}
            onChange={(event) => setFromDate(event.target.value)}
          />
        </Field>
        <Field label="Đến ngày">
          <input
            type="date"
            value={toDate}
            min={fromDate || undefined}
            onChange={(event) => setToDate(event.target.value)}
          />
        </Field>
        <Field label="Máy / Part No.">
          <input
            value={machine}
            onChange={(event) => setMachine(event.target.value)}
            placeholder="Bắt đầu bằng Serial, Part No. hoặc mô tả"
          />
        </Field>
        <Field label="Loại sản phẩm">
          <select
            value={productType}
            onChange={(event) =>
              setProductType(event.target.value as "All" | ProductType)
            }
          >
            <option value="All">Tất cả</option>
            <option value="GearBox">GearBox</option>
            <option value="Motor">Motor</option>
            <option value="GearMotor">GearMotor</option>
          </select>
        </Field>
        <Field label="Line">
          <select value={line} onChange={(event) => setLine(event.target.value)}>
            <option value="All">Tất cả</option>
            {productionLines.map((item) => (
              <option key={item.id} value={item.code}>
                {item.code} · {item.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Trạng thái">
          <select
            value={approvalStatus}
            onChange={(event) =>
              setApprovalStatus(event.target.value as "All" | InspectionStatus)
            }
          >
            <option value="All">Tất cả</option>
            {visibleStatusEntries.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
            ))}
          </select>
        </Field>
        <button
          className="btn ghost"
          onClick={() => {
            setFromDate("");
            setToDate("");
            setMachine("");
            setProductType("All");
            setLine("All");
            setApprovalStatus("All");
          }}
        >
          Xóa lọc
        </button>
      </section>
      <section className="stats-grid report-stats">
        <Stat
          label="Sản phẩm đã đối chiếu"
          value={uniqueSerials}
          note="Cặp Operator – QA hoàn chỉnh trong kỳ"
          tone="navy"
        />
        <Stat
          label="Tỷ lệ sản phẩm Pass"
          value={passRate}
          suffix="%"
          note={`${qualityUnits.filter((unit) => unit.passed).length}/${qualityUnits.length} sản phẩm đã đối chiếu`}
          tone="green"
        />
        <Stat
          label="NG phát sinh"
          value={filteredNgCases.length}
          note={`${filteredNgCases.filter((x) => x.status === "Open").length} chưa đóng`}
          tone="red"
        />
        <Stat
          label="Shipment OK"
          value={shipped}
          note="Đủ điều kiện và xác nhận"
          tone="green"
        />
      </section>
      <div className="report-grid analytics-report-grid">
        <section className="panel chart-panel trend-line-panel">
          <header className="panel-head">
            <div>
              <h2>Xu hướng chất lượng</h2>
              <p>Tỷ lệ sản phẩm Pass sau đối chiếu · vòng mới nhất</p>
            </div>
            <span className="legend">
              <i />
              Tỷ lệ Pass
            </span>
          </header>
          <div className="trend-chart-body">
            <div className="trend-scale" aria-hidden="true">
              <span>100%</span>
              <span>75%</span>
              <span>50%</span>
              <span>25%</span>
              <span>0%</span>
            </div>
            {trend.length ? (
              <div
                className="trend-columns"
                role="img"
                aria-label="Biểu đồ cột tỷ lệ Pass theo ngày"
              >
                {[100, 75, 50, 25].map((rate) => (
                  <i
                    className="chart-grid-line"
                    key={rate}
                    style={{ bottom: `${rate}%` }}
                    aria-hidden="true"
                  />
                ))}
                {trend.map((item) => (
                  <div className="trend-column" key={item.date}>
                    <b>{item.rate}%</b>
                    <i style={{ height: `${Math.max(item.rate, 1)}%` }} />
                    <small>
                      {new Intl.DateTimeFormat("vi-VN", {
                        day: "2-digit",
                        month: "2-digit",
                      }).format(new Date(`${item.date}T00:00:00`))}
                    </small>
                  </div>
                ))}
              </div>
            ) : (
              <Empty>Không có dữ liệu trong phạm vi lọc.</Empty>
            )}
          </div>
        </section>

        <section className="panel chart-panel product-mix-panel">
          <header className="panel-head">
            <div>
              <h2>Cơ cấu sản phẩm</h2>
              <p>Số sản phẩm duy nhất trong kỳ</p>
            </div>
          </header>
          <div className="product-mix-layout">
            <div className="product-mix-total">
              <strong>{uniqueSerials}</strong>
              <span>sản phẩm duy nhất</span>
            </div>
            {productSegments.length ? (
              <div
                className="product-mix-bar"
                role="img"
                aria-label={productSegments
                  .map((item) => `${item.type} ${item.count}`)
                  .join(", ")}
              >
                {productSegments.map((item) => (
                  <i
                    key={item.type}
                    style={{
                      flexGrow: item.count,
                      backgroundColor:
                        productColors[
                          productBreakdown.findIndex((x) => x.type === item.type)
                        ],
                    }}
                  />
                ))}
              </div>
            ) : (
              <div className="product-mix-bar empty" />
            )}
            <div className="mix-legend">
              {productBreakdown.map((item, index) => (
                <div key={item.type}>
                  <span
                    className="mix-dot"
                    style={{ backgroundColor: productColors[index] }}
                  />
                  <b>{item.type}</b>
                  <small>{item.percent}%</small>
                  <strong>{item.count}</strong>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="panel chart-panel defect-pareto-panel">
          <header className="panel-head">
            <div>
              <h2>Top điểm phát sinh lỗi</h2>
              <p>Xếp hạng theo số lần Fail</p>
            </div>
            <span className="chart-count">{topFails.reduce((sum, item) => sum + item.count, 0)} lỗi</span>
          </header>
          <div className="pareto-list">
            {topFails.map((item, index) => (
              <div className="pareto-row" key={item.id}>
                <span className="pareto-rank">{String(index + 1).padStart(2, "0")}</span>
                <div className="pareto-detail">
                  <div>
                    <b>#{item.no} {item.nameVi}</b>
                    <span>{Math.round((item.count / Math.max(1, uniqueSerials)) * 100)}% sản phẩm kiểm tra</span>
                  </div>
                  <div className="pareto-track">
                  <i
                    style={{
                        width: `${Math.max(6, (item.count / maxFailCount) * 100)}%`,
                    }}
                  />
                </div>
                </div>
                <strong>{item.count}</strong>
              </div>
            ))}
            {!topFails.length && (
              <Empty>Không có điểm Fail trong phạm vi lọc.</Empty>
            )}
          </div>
        </section>

        <section className="panel chart-panel line-issue-panel">
          <header className="panel-head">
            <div>
              <h2>Fail và NG theo Line</h2>
              <p>Số sản phẩm · vòng kiểm tra mới nhất</p>
            </div>
            <div className="line-chart-legend">
              <span><i className="fail" />Fail</span>
              <span><i className="ng" />NG</span>
            </div>
          </header>
          <div className="line-issue-chart">
            {lineQuality.map((item) => (
              <div className="line-issue-group" key={item.code}>
                <div className="line-issue-values">
                  <i
                    className="line-issue-bar fail"
                    style={{
                      height: item.fail
                        ? `${Math.max(8, (item.fail / maxLineIssueCount) * 100)}%`
                        : 0,
                    }}
                  >
                    {item.fail > 0 && <b>{item.fail}</b>}
                  </i>
                  <i
                    className="line-issue-bar ng"
                    style={{
                      height: item.ng
                        ? `${Math.max(8, (item.ng / maxLineIssueCount) * 100)}%`
                        : 0,
                    }}
                  >
                    {item.ng > 0 && <b>{item.ng}</b>}
                  </i>
                </div>
                <strong>{item.code}</strong>
                <small>{item.name}</small>
              </div>
            ))}
            {!lineQuality.length && (
              <Empty>Không có dữ liệu Line trong phạm vi lọc.</Empty>
            )}
          </div>
        </section>

        <section className="panel chart-panel status-overview-panel">
          <header className="panel-head">
            <div>
              <h2>Trạng thái hồ sơ</h2>
              <p>Phân bổ vòng kiểm tra mới nhất</p>
            </div>
            <strong className="chart-total">{totalStatusCount} phiếu</strong>
          </header>
          <div className="status-stack" aria-label="Phân bổ trạng thái hồ sơ">
            {reportStatusSummary.map((item) => (
              <i
                className={`status-segment status-tone-${item.status}`}
                key={item.status}
                style={{ width: `${(item.count / Math.max(1, totalStatusCount)) * 100}%` }}
                title={`${item.label}: ${item.count}`}
              />
            ))}
          </div>
          <div className="status-overview-legend">
            {reportStatusSummary.map((item) => (
              <div key={item.status}>
                <span className={`status-swatch status-tone-${item.status}`} />
                <b>{item.label}</b>
                <strong>{item.count}</strong>
                <small>{Math.round((item.count / Math.max(1, totalStatusCount)) * 100)}%</small>
              </div>
            ))}
            {!reportStatusSummary.length && (
              <Empty>Không có hồ sơ trong phạm vi lọc.</Empty>
            )}
          </div>
        </section>
      </div>
    </>
  );
}

function suggestNextVersion(version: string) {
  const match = version.match(/^(.*?)(\d+)$/);
  if (!match) return `${version}.1`;
  return `${match[1]}${Number(match[2]) + 1}`;
}

const templateStatusLabel: Record<ChecklistTemplate["status"], string> = {
  Draft: "Bản nháp",
  Active: "Đang áp dụng",
  Archived: "Đã lưu trữ",
  Retired: "Đã lưu trữ",
};

function Templates() {
  const { confirm } = useAppDialog();
  const {
    checklistTemplates,
    checklistItems,
    updateChecklistItem,
    createChecklistVersion,
    publishChecklistVersion,
    deleteChecklistVersion,
    addChecklistItem,
    deleteChecklistItem,
  } = useStore();
  const [selectedTemplateId, setSelectedTemplateId] = useState(
    checklistTemplates.find((item) => item.status === "Active")?.id ??
      checklistTemplates[0]?.id ??
      "",
  );
  const selectedTemplate =
    checklistTemplates.find((item) => item.id === selectedTemplateId) ??
    checklistTemplates[0];
  const productVersions = checklistTemplates
    .filter((item) => item.productType === selectedTemplate?.productType)
    .sort(
      (a, b) =>
        new Date(b.publishedAt ?? b.createdAt ?? 0).getTime() -
        new Date(a.publishedAt ?? a.createdAt ?? 0).getTime(),
    );
  const templateItems = checklistItems
    .filter((item) => item.templateId === selectedTemplate?.id)
    .sort((a, b) => a.no - b.no);
  const [createVersionOpen, setCreateVersionOpen] = useState(false),
    [version, setVersion] = useState(
      suggestNextVersion(selectedTemplate?.version ?? "v1.0"),
    ),
    [changeNote, setChangeNote] = useState(""),
    [editingItem, setEditingItem] = useState<ChecklistItem | null>(null),
    [isNewItem, setIsNewItem] = useState(false),
    [itemError, setItemError] = useState(""),
    [actionMessage, setActionMessage] = useState("");
  useEffect(() => {
    if (selectedTemplate) {
      setVersion(suggestNextVersion(selectedTemplate.version));
      setActionMessage("");
    }
  }, [selectedTemplate?.id]);
  const uploadIllustration = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file || !editingItem) return;
    if (!file.type.startsWith("image/")) {
      setItemError("Chỉ chấp nhận tệp ảnh.");
      input.value = "";
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setItemError("Ảnh minh họa không được vượt quá 2 MB.");
      input.value = "";
      return;
    }
    setEditingItem({
      ...editingItem,
      illustrationImage: await fileToDataUrl(file),
    });
    setItemError("");
    input.value = "";
  };
  const productTypes = (["GearBox", "Motor", "GearMotor"] as ProductType[]).filter(
    (productType) =>
      checklistTemplates.some((template) => template.productType === productType),
  );
  const sourceForNewVersion =
    checklistTemplates.find(
      (template) =>
        template.productType === selectedTemplate?.productType &&
        template.status === "Active",
    ) ?? selectedTemplate;
  const startNewVersion = () => {
    if (!sourceForNewVersion) return;
    setVersion(suggestNextVersion(sourceForNewVersion.version));
    setChangeNote("");
    setActionMessage("");
    setCreateVersionOpen(true);
  };
  const startNewItem = () => {
    if (!selectedTemplate || selectedTemplate.status !== "Draft") return;
    const nextNo = Math.max(0, ...templateItems.map((item) => item.no)) + 1;
    const prefix: Record<ProductType, string> = {
      GearBox: "GB",
      Motor: "MTR",
      GearMotor: "GMT",
    };
    setEditingItem({
      id: `${selectedTemplate.id}-ITEM-${Date.now()}`,
      templateId: selectedTemplate.id,
      no: nextNo,
      code: `${prefix[selectedTemplate.productType]}-${String(nextNo).padStart(2, "0")}`,
      nameVi: "",
      nameEn: "",
      description: "",
      photoRequired: false,
      required: true,
      active: true,
    });
    setIsNewItem(true);
    setItemError("");
  };
  if (!selectedTemplate) return <Empty>Chưa có template checklist.</Empty>;
  return (
    <>
      <PageHead eyebrow="CHECKLIST ADMINISTRATION" title="Quản lý mẫu checklist">
        <button className="btn primary" onClick={startNewVersion}>
          + Tạo phiên bản mới
        </button>
      </PageHead>
      <section className="panel template-selector">
        {productTypes.map((productType) => {
          const versions = checklistTemplates.filter(
            (template) => template.productType === productType,
          );
          const active = versions.find((template) => template.status === "Active");
          const draft = versions.find((template) => template.status === "Draft");
          const target = active ?? draft ?? versions[0];
          return (
            <button
              className={`${selectedTemplate.productType === productType ? "active" : ""} type-${productType.toLowerCase()}`}
              key={productType}
              onClick={() => target && setSelectedTemplateId(target.id)}
            >
              <b>{productType}</b>
              <span>{active?.version ?? "Chưa Active"}</span>
              <em>
                {active ? "Đang áp dụng" : "Đã dừng"}
                {draft ? ` · Draft ${draft.version}` : ""}
              </em>
            </button>
          );
        })}
      </section>
      <section
        className={`template-banner type-${selectedTemplate.productType.toLowerCase()}`}
      >
        <div>
          <span className="kicker">
            {templateStatusLabel[selectedTemplate.status]}
          </span>
          <h2>{selectedTemplate.name}</h2>
          <p>
            {selectedTemplate.status === "Draft"
              ? "Bản nháp độc lập; thay đổi chưa ảnh hưởng phiếu đang vận hành."
              : selectedTemplate.status === "Active"
                ? "Phiên bản đang được dùng để tạo các phiếu kiểm tra mới."
                : "Phiên bản chỉ đọc; các phiếu cũ vẫn giữ liên kết để truy vết."}
          </p>
        </div>
        <div>
          <strong>{selectedTemplate.version}</strong>
          <span>
            {templateItems.filter((item) => item.active !== false).length} điểm kiểm đang bật
          </span>
          <div className="template-actions">
            {selectedTemplate.status === "Draft" && (
              <>
                <button
                  className="btn small primary"
                  onClick={async () => {
                    if (!(await confirm({
                      title: "Phát hành phiên bản",
                      message: `Phát hành ${selectedTemplate.version}? Phiên bản Active hiện tại sẽ được lưu trữ.`,
                      confirmLabel: "Phát hành",
                    }))) return;
                    const error = publishChecklistVersion(selectedTemplate.id);
                    setActionMessage(error ?? "Đã phát hành phiên bản mới.");
                  }}
                >
                  Phát hành phiên bản
                </button>
                <button
                  className="btn small danger-outline"
                  onClick={async () => {
                    if (!(await confirm({
                      title: "Xóa bản nháp template",
                      message: "Xóa vĩnh viễn bản nháp template này?",
                      confirmLabel: "Xóa bản nháp",
                    }))) return;
                    const fallback = checklistTemplates.find(
                      (template) =>
                        template.productType === selectedTemplate.productType &&
                        template.status === "Active",
                    );
                    const error = deleteChecklistVersion(selectedTemplate.id);
                    if (error) return setActionMessage(error);
                    if (fallback) setSelectedTemplateId(fallback.id);
                  }}
                >
                  Xóa bản nháp
                </button>
              </>
            )}
            {(selectedTemplate.status === "Archived" ||
              selectedTemplate.status === "Retired") && (
              <button
                className="btn small ghost"
                onClick={async () => {
                  if (!(await confirm({
                    title: "Kích hoạt lại phiên bản",
                    message: `Kích hoạt lại ${selectedTemplate.version}? Phiên bản Active hiện tại sẽ được lưu trữ.`,
                    confirmLabel: "Kích hoạt lại",
                  }))) return;
                  const error = publishChecklistVersion(selectedTemplate.id);
                  setActionMessage(error ?? "Đã kích hoạt lại phiên bản.");
                }}
              >
                Kích hoạt lại
              </button>
            )}
          </div>
        </div>
      </section>
      {actionMessage && (
        <div className={`alert ${actionMessage.startsWith("Đã") ? "success" : "warning"}`}>
          {actionMessage}
        </div>
      )}
      <div className="template-layout">
        <section className="panel">
          <header className="panel-head">
            <div>
              <h2>Cấu trúc mẫu</h2>
              <p>
                {templateItems.length} điểm ·{" "}
                {templateItems.filter((item) => item.active !== false).length} đang bật
              </p>
            </div>
            <div className="template-structure-actions">
              <span
                className={`status ${selectedTemplate.status === "Active" ? "status-ShipmentOK" : selectedTemplate.status === "Draft" ? "status-PendingSupervisorConfirmation" : "status-Archived"}`}
              >
                {templateStatusLabel[selectedTemplate.status]}
              </span>
              {selectedTemplate.status === "Draft" && (
                <button className="btn small primary" onClick={startNewItem}>
                  + Thêm điểm kiểm tra
                </button>
              )}
            </div>
          </header>
          <div className="template-items">
            {templateItems.map((item) => (
              <div key={item.id}>
                <span>{String(item.no).padStart(2, "0")}</span>
                <div>
                  <b>{item.nameVi}</b>
                  <small>
                    {item.code} · {item.nameEn}
                  </small>
                </div>
                <div className="item-config-tags">
                  {item.active === false && <em className="inactive">Đã tắt</em>}
                  {item.required !== false && <em>Bắt buộc</em>}
                  {item.photoRequired && <em>Bắt buộc ảnh</em>}
                  {item.description && <em>Có mô tả</em>}
                  {item.illustrationImage && <em>Có ảnh mẫu</em>}
                </div>
                <div className="item-row-actions">
                  <button
                    aria-label={`${selectedTemplate.status === "Draft" ? "Sửa" : "Xem"} mục ${item.no}`}
                    onClick={() => {
                      setEditingItem({ ...item });
                      setIsNewItem(false);
                      setItemError("");
                    }}
                  >
                    {selectedTemplate.status === "Draft" ? "Sửa" : "Xem"}
                  </button>
                  {selectedTemplate.status === "Draft" && (
                    <button
                      className="delete"
                      aria-label={`Xóa mục ${item.no}`}
                      onClick={async () => {
                        if (!(await confirm({
                          title: "Xóa điểm kiểm tra",
                          message: `Xóa điểm #${item.no} ${item.nameVi}? Các điểm còn lại sẽ được đánh lại thứ tự.`,
                          confirmLabel: "Xóa điểm",
                        }))) return;
                        const error = deleteChecklistItem(item.id);
                        if (error) setActionMessage(error);
                      }}
                    >
                      Xóa
                    </button>
                  )}
                </div>
              </div>
            ))}
            {!templateItems.length && (
              <Empty>Bản nháp chưa có điểm kiểm tra. Hãy thêm điểm mới.</Empty>
            )}
          </div>
        </section>
        <aside className="panel version-panel">
          <h3>Lịch sử phiên bản</h3>
          <div className="version-list">
            {productVersions.map((template) => (
              <button
                key={template.id}
                className={`version version-${template.status.toLowerCase()} ${template.id === selectedTemplate.id ? "selected" : ""} ${template.status === "Active" ? "active" : ""}`}
                onClick={() => setSelectedTemplateId(template.id)}
              >
                <i className="version-dot" aria-hidden="true" />
                <b>{template.version}</b>
                <span>{templateStatusLabel[template.status]}</span>
                <small>
                  {formatDate(template.publishedAt ?? template.createdAt)} ·{" "}
                  {template.publishedBy ?? template.createdBy ?? "—"}
                </small>
                {template.changeNote && <em>{template.changeNote}</em>}
              </button>
            ))}
          </div>
          <div className="info-note">
            <b>Nguyên tắc phiên bản</b>
            <p>
              Phiếu đã tạo luôn giữ nguyên phiên bản checklist ban đầu để bảo
              toàn dấu vết kiểm toán.
            </p>
          </div>
        </aside>
      </div>
      {createVersionOpen && sourceForNewVersion && (
        <Modal
          title={`Tạo phiên bản mới cho ${sourceForNewVersion.productType}`}
          onClose={() => setCreateVersionOpen(false)}
        >
          <div className="version-source">
            <span>Sao chép từ</span>
            <b>{sourceForNewVersion.version}</b>
            <small>
              {
                checklistItems.filter(
                  (item) => item.templateId === sourceForNewVersion.id,
                ).length
              }{" "}
              điểm kiểm tra sẽ được sao chép sang bản Draft.
            </small>
          </div>
          <Field label="Mã phiên bản">
            <input
              required
              value={version}
              onChange={(e) => setVersion(e.target.value)}
            />
          </Field>
          <Field label="Ghi chú thay đổi">
            <textarea
              placeholder="Mô tả mục đích và phạm vi thay đổi..."
              value={changeNote}
              onChange={(e) => setChangeNote(e.target.value)}
            />
          </Field>
          {actionMessage && <div className="alert warning">{actionMessage}</div>}
          <div className="modal-actions">
            <button className="btn ghost" onClick={() => setCreateVersionOpen(false)}>
              Hủy
            </button>
            <button
              className="btn primary"
              onClick={() => {
                const result = createChecklistVersion(
                  sourceForNewVersion.id,
                  version,
                  changeNote,
                );
                if (result.error) return setActionMessage(result.error);
                if (result.template) setSelectedTemplateId(result.template.id);
                setCreateVersionOpen(false);
              }}
            >
              Tạo bản Draft
            </button>
          </div>
        </Modal>
      )}
      {editingItem && (
        <Modal
          title={`${isNewItem ? "Thêm" : selectedTemplate.status === "Draft" ? "Cấu hình" : "Xem"} điểm kiểm tra #${editingItem.no}`}
          onClose={() => {
            setEditingItem(null);
            setIsNewItem(false);
          }}
          wide
        >
          <div className="form-grid check-item-editor">
            <Field label="Mã điểm">
              <input
                disabled={selectedTemplate.status !== "Draft"}
                value={editingItem.code}
                onChange={(e) =>
                  setEditingItem({ ...editingItem, code: e.target.value })
                }
              />
            </Field>
            <Field label="Tên tiếng Việt">
              <input
                disabled={selectedTemplate.status !== "Draft"}
                value={editingItem.nameVi}
                onChange={(e) =>
                  setEditingItem({ ...editingItem, nameVi: e.target.value })
                }
              />
            </Field>
            <Field label="Tên tiếng Anh">
              <input
                disabled={selectedTemplate.status !== "Draft"}
                value={editingItem.nameEn}
                onChange={(e) =>
                  setEditingItem({ ...editingItem, nameEn: e.target.value })
                }
              />
            </Field>
            <div className="editor-full">
              <Field label="Mô tả / hướng dẫn kiểm tra">
                <textarea
                  disabled={selectedTemplate.status !== "Draft"}
                  rows={3}
                  placeholder="Mô tả vị trí, tiêu chuẩn hoặc cách kiểm tra..."
                  value={editingItem.description ?? ""}
                  onChange={(e) =>
                    setEditingItem({
                      ...editingItem,
                      description: e.target.value,
                    })
                  }
                />
              </Field>
            </div>
            <div className="editor-full">
              <span className="config-field-label">Ảnh tiêu chuẩn</span>
              <div className="standard-image-panel">
                <div className="standard-image-media">
                  {editingItem.illustrationImage ? (
                  <img
                    src={editingItem.illustrationImage}
                    alt={`Ảnh minh họa ${editingItem.nameVi}`}
                  />
                  ) : (
                    <div className="standard-image-placeholder">
                      <Icon name="photo" />
                    </div>
                  )}
                </div>
                <div className="standard-image-copy">
                  <b>Ảnh tiêu chuẩn của điểm kiểm tra</b>
                  <small>
                    Hình ảnh này hiển thị trực tiếp cho Operator và QA khi thực hiện kiểm tra.
                  </small>
                  {selectedTemplate.status === "Draft" && <div>
                    <label className="btn small ghost">
                      ⇧ {editingItem.illustrationImage ? "Thay ảnh từ máy" : "Chọn ảnh từ máy"}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={uploadIllustration}
                      />
                    </label>
                    <label className="btn small ghost">
                      <Icon name="photo" /> Chụp ảnh mới
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={uploadIllustration}
                      />
                    </label>
                    {editingItem.illustrationImage && (
                      <button
                        type="button"
                        className="btn small danger-outline"
                        onClick={() =>
                          setEditingItem({
                            ...editingItem,
                            illustrationImage: undefined,
                          })
                        }
                      >
                        × Xóa ảnh
                      </button>
                    )}
                  </div>}
                </div>
              </div>
              {itemError && <div className="alert error">{itemError}</div>}
            </div>
            <div className="editor-full item-rule-row">
              <label className="config-check">
                <input
                  type="checkbox"
                  disabled={selectedTemplate.status !== "Draft"}
                  checked={editingItem.required !== false}
                  onChange={(e) =>
                    setEditingItem({ ...editingItem, required: e.target.checked })
                  }
                />
                Bắt buộc đánh giá (Required)
              </label>
              <label className="config-check">
                <input
                  type="checkbox"
                  disabled={selectedTemplate.status !== "Draft"}
                  checked={editingItem.photoRequired}
                  onChange={(e) =>
                    setEditingItem({
                      ...editingItem,
                      photoRequired: e.target.checked,
                    })
                  }
                />
                Bắt buộc có ảnh
              </label>
              <label className="config-check">
                <input
                  type="checkbox"
                  disabled={selectedTemplate.status !== "Draft"}
                  checked={editingItem.active !== false}
                  onChange={(e) =>
                    setEditingItem({ ...editingItem, active: e.target.checked })
                  }
                />
                Kích hoạt (Active)
              </label>
            </div>
          </div>
          <div className="modal-actions">
            <button
              className="btn ghost"
              onClick={() => {
                setEditingItem(null);
                setIsNewItem(false);
              }}
            >
              {selectedTemplate.status === "Draft" ? "Hủy" : "Đóng"}
            </button>
            {selectedTemplate.status === "Draft" && (
              <button
                className="btn primary"
                onClick={() => {
                  if (!editingItem.code.trim() || !editingItem.nameVi.trim())
                    return setItemError("Cần nhập mã điểm và tên tiếng Việt.");
                  const error = isNewItem
                    ? addChecklistItem(editingItem)
                    : updateChecklistItem(editingItem);
                  if (error) return setItemError(error);
                  setEditingItem(null);
                  setIsNewItem(false);
                }}
              >
                Lưu điểm này
              </button>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}

function UserDetailsFields({
  user,
  onChange,
  productionLines,
  workShifts,
  supervisors,
  idDisabled = false,
}: {
  user: User;
  onChange: (user: User) => void;
  productionLines: ProductionLine[];
  workShifts: WorkShift[];
  supervisors: User[];
  idDisabled?: boolean;
}) {
  return (
    <div className="form-grid">
      <Field label="Mã nhân viên *">
        <input
          required
          disabled={idDisabled}
          value={user.id}
          onChange={(event) =>
            onChange({ ...user, id: event.target.value.toUpperCase() })
          }
        />
      </Field>
      <Field label="Họ và tên *">
        <input
          required
          value={user.name}
          onChange={(event) => onChange({ ...user, name: event.target.value })}
        />
      </Field>
      <div className="editor-full">
        <Field
          label="Email nhận thông báo *"
          hint="Có thể là email Microsoft đăng nhập app hoặc một email nhận thông báo khác."
        >
          <input
            required
            type="email"
            value={user.email}
            onChange={(event) => onChange({ ...user, email: event.target.value })}
          />
        </Field>
      </div>
      <Field label="Vai trò nghiệp vụ *">
        <select
          value={user.role}
          onChange={(event) => {
            const role = event.target.value as Role;
            const supervisorRole =
              role === "Operator"
                ? "SupervisorOperator"
                : role === "QA"
                  ? "SupervisorQA"
                  : undefined;
            onChange({
              ...user,
              role,
              supervisorId: supervisorRole
                ? supervisors.find(
                    (supervisor) =>
                      supervisor.role === supervisorRole && supervisor.active,
                  )?.id
                : undefined,
            });
          }}
        >
          {Object.entries(roleLabel).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      {["Operator", "QA"].includes(user.role) && (
        <Field
          label={`${user.role === "Operator" ? "Supervisor Operator" : "Supervisor QA"} phụ trách *`}
          hint="Người xác nhận phiếu kiểm tra và theo dõi NG của nhân viên này."
        >
          <select
            required
            value={user.supervisorId ?? ""}
            onChange={(event) =>
              onChange({ ...user, supervisorId: event.target.value || undefined })
            }
          >
            <option value="">-- Chọn đúng Supervisor --</option>
            {supervisors
              .filter(
                (supervisor) =>
                  supervisor.role ===
                    (user.role === "Operator"
                      ? "SupervisorOperator"
                      : "SupervisorQA") &&
                  (supervisor.active || supervisor.id === user.supervisorId),
              )
              .map((supervisor) => (
                <option key={supervisor.id} value={supervisor.id}>
                  {supervisor.name} · {supervisor.id}
                  {supervisor.active ? "" : " · Đã khóa"}
                </option>
              ))}
          </select>
        </Field>
      )}
      <Field label="Line được phân công *">
        <select
          required
          value={user.line}
          onChange={(event) => onChange({ ...user, line: event.target.value })}
        >
          <option value="">-- Chọn Line --</option>
          {productionLines
            .filter((line) => line.active || line.code === user.line)
            .map((line) => (
            <option key={line.id} value={line.code}>
              {line.code} · {line.name}{line.active ? "" : " · Ngừng sử dụng"}
            </option>
            ))}
        </select>
      </Field>
      <Field label="Shift được phân công *">
        <select
          required
          value={user.shift}
          onChange={(event) => onChange({ ...user, shift: event.target.value })}
        >
          <option value="">-- Chọn Shift --</option>
          {workShifts
            .filter((shift) => shift.active || shift.code === user.shift)
            .map((shift) => (
            <option key={shift.id} value={shift.code}>
              {shift.code} · {shift.name} ({shift.startTime}–{shift.endTime})
              {shift.active ? "" : " · Ngừng sử dụng"}
            </option>
            ))}
        </select>
      </Field>
    </div>
  );
}

type AssignmentCatalogKind = "line" | "shift";

function AssignmentCatalogManager({ kind }: { kind: AssignmentCatalogKind }) {
  const {
    users,
    productionLines,
    workShifts,
    addProductionLine,
    updateProductionLine,
    deleteProductionLine,
    restoreProductionLine,
    addWorkShift,
    updateWorkShift,
    deleteWorkShift,
    restoreWorkShift,
  } = useStore();
  const isLine = kind === "line";
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<{
    id: string;
    code: string;
    name: string;
  } | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState({
    code: "",
    name: "",
    description: "",
    startTime: "06:00",
    endTime: "14:00",
  });
  const items = isLine ? productionLines : workShifts;

  const openCreate = () => {
    setEditingId(null);
    setError("");
    setDraft({
      code: "",
      name: "",
      description: "",
      startTime: "06:00",
      endTime: "14:00",
    });
    setEditorOpen(true);
  };
  const openEdit = (item: ProductionLine | WorkShift) => {
    setEditingId(item.id);
    setError("");
    setDraft({
      code: item.code,
      name: item.name,
      description: "description" in item ? item.description : "",
      startTime: "startTime" in item ? item.startTime : "06:00",
      endTime: "endTime" in item ? item.endTime : "14:00",
    });
    setEditorOpen(true);
  };
  const save = (event: FormEvent) => {
    event.preventDefault();
    const result = isLine
      ? editingId
        ? updateProductionLine(editingId, {
            code: draft.code,
            name: draft.name,
            description: draft.description,
          })
        : addProductionLine({
            code: draft.code,
            name: draft.name,
            description: draft.description,
          })
      : editingId
        ? updateWorkShift(editingId, {
            code: draft.code,
            name: draft.name,
            startTime: draft.startTime,
            endTime: draft.endTime,
          })
        : addWorkShift({
            code: draft.code,
            name: draft.name,
            startTime: draft.startTime,
            endTime: draft.endTime,
          });
    if (result) return setError(result);
    setEditorOpen(false);
  };
  const confirmDelete = () => {
    if (!deleting) return;
    const result = isLine
      ? deleteProductionLine(deleting.id)
      : deleteWorkShift(deleting.id);
    if (result) return setError(result);
    setDeleting(null);
  };

  return (
    <>
      <section className="panel catalog-panel">
        <div className="catalog-heading">
          <div>
            <span className={`catalog-icon ${isLine ? "line" : "shift"}`}>
              {isLine ? "L" : "S"}
            </span>
            <div>
              <h2>{isLine ? "Danh mục Line" : "Danh mục Shift"}</h2>
              <p>
                {isLine
                  ? "Quản lý các chuyền được dùng để phân công nhân viên."
                  : "Quản lý ca làm việc và khung giờ vận hành."}
              </p>
            </div>
          </div>
          <button className="btn primary" onClick={openCreate}>
            + Thêm {isLine ? "Line" : "Shift"}
          </button>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{isLine ? "Mã Line" : "Mã Shift"}</th>
                <th>Tên hiển thị</th>
                <th>{isLine ? "Mô tả" : "Khung giờ"}</th>
                <th>Đang phân công</th>
                <th>Trạng thái</th>
                <th>Hành động</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const assignedCount = users.filter((user) =>
                  isLine
                    ? user.line === item.code
                    : user.shift === item.code,
                ).length;
                return (
                  <tr key={item.id}>
                    <td>
                      <span className={`catalog-code ${isLine ? "line" : "shift"}`}>
                        {item.code}
                      </span>
                    </td>
                    <td>
                      <b>{item.name}</b>
                    </td>
                    <td>
                      {"description" in item
                        ? item.description || "—"
                        : `${item.startTime} – ${item.endTime}`}
                    </td>
                    <td>
                      <b>{assignedCount}</b>
                      <small>người dùng</small>
                    </td>
                    <td>
                      <span className={`user-state ${item.active ? "active" : ""}`}>
                        {item.active ? "Đang sử dụng" : "Ngừng sử dụng"}
                      </span>
                    </td>
                    <td>
                      <div className="admin-user-actions">
                        <button className="text-btn" onClick={() => openEdit(item)}>
                          Sửa
                        </button>
                        {item.active ? (
                          <button
                            className="text-btn danger-text"
                            onClick={() => {
                              setError("");
                              setDeleting(item);
                            }}
                          >
                            Xóa mềm
                          </button>
                        ) : (
                          <button
                            className="text-btn"
                            onClick={() =>
                              isLine
                                ? restoreProductionLine(item.id)
                                : restoreWorkShift(item.id)
                            }
                          >
                            Khôi phục
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {editorOpen && (
        <Modal
          title={`${editingId ? "Sửa" : "Thêm"} ${isLine ? "Line" : "Shift"}`}
          onClose={() => setEditorOpen(false)}
        >
          <form onSubmit={save}>
            <div className="form-grid">
              <Field label={`Mã ${isLine ? "Line" : "Shift"} *`}>
                <input
                  required
                  value={draft.code}
                  onChange={(event) =>
                    setDraft({ ...draft, code: event.target.value.toUpperCase() })
                  }
                  placeholder={isLine ? "VD: L13" : "VD: S4"}
                />
              </Field>
              <Field label="Tên hiển thị *">
                <input
                  required
                  value={draft.name}
                  onChange={(event) =>
                    setDraft({ ...draft, name: event.target.value })
                  }
                  placeholder={isLine ? "VD: Line lắp ráp 13" : "VD: Ca 4"}
                />
              </Field>
              {isLine ? (
                <div className="editor-full">
                  <Field label="Mô tả">
                    <textarea
                      value={draft.description}
                      onChange={(event) =>
                        setDraft({ ...draft, description: event.target.value })
                      }
                      placeholder="Khu vực hoặc mục đích sử dụng của Line"
                    />
                  </Field>
                </div>
              ) : (
                <>
                  <Field label="Giờ bắt đầu *">
                    <input
                      required
                      type="time"
                      value={draft.startTime}
                      onChange={(event) =>
                        setDraft({ ...draft, startTime: event.target.value })
                      }
                    />
                  </Field>
                  <Field label="Giờ kết thúc *">
                    <input
                      required
                      type="time"
                      value={draft.endTime}
                      onChange={(event) =>
                        setDraft({ ...draft, endTime: event.target.value })
                      }
                    />
                  </Field>
                </>
              )}
            </div>
            {error && <div className="alert error">{error}</div>}
            <div className="modal-actions">
              <button
                type="button"
                className="btn ghost"
                onClick={() => setEditorOpen(false)}
              >
                Hủy
              </button>
              <button className="btn primary">Lưu</button>
            </div>
          </form>
        </Modal>
      )}

      {deleting && (
        <Modal
          title={`Ngừng sử dụng ${isLine ? "Line" : "Shift"} ${deleting.code}?`}
          onClose={() => setDeleting(null)}
        >
          <div className="delete-catalog-copy">
            <b>{deleting.name}</b>
            <p>
              Đây là xóa mềm: bản ghi vẫn được giữ lại để bảo toàn phân công và
              phiếu lịch sử, nhưng không còn xuất hiện khi phân công mới. Admin
              có thể khôi phục bất cứ lúc nào.
            </p>
          </div>
          {error && <div className="alert error">{error}</div>}
          <div className="modal-actions">
            <button className="btn ghost" onClick={() => setDeleting(null)}>
              Giữ lại
            </button>
            <button className="btn danger-outline" onClick={confirmDelete}>
              Ngừng sử dụng
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

function PendingApprovalTransfers() {
  const { inspections, users, transferPendingApproval } = useStore();
  const [targets, setTargets] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const pending = inspections.filter(
    (inspection) => Boolean(inspection.signedAt) && !inspection.supervisorSignedAt &&
      !["Cancelled", "Voided", "ShipmentOK"].includes(inspection.status),
  );
  if (!pending.length) return null;
  const transfer = (inspection: Inspection) => {
    const target = targets[inspection.id];
    const error = transferPendingApproval(inspection.id, target, reason);
    setMessage(error ?? `Đã chuyển người xác nhận của ${inspection.code}.`);
  };
  return (
    <section className="panel" style={{ marginTop: 18 }}>
      <div className="panel-head"><div><h2>Chuyển người xác nhận đang chờ</h2><p>Chỉ dùng khi Supervisor nghỉ hoặc cần thay người xác nhận; mọi lần chuyển đều được lưu audit.</p></div></div>
      <Field label="Lý do chuyển người xác nhận (dùng chung)">
        <input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Ví dụ: Supervisor nghỉ phép" />
      </Field>
      <div className="table-wrap"><table><thead><tr><th>Phiếu</th><th>Người xác nhận hiện tại</th><th>Supervisor thay thế</th><th /></tr></thead><tbody>
        {pending.map((inspection) => {
          const expectedRole = inspection.kind === "Operator" ? "SupervisorOperator" : "SupervisorQA";
          return <tr key={inspection.id}><td><b>{inspection.code}</b><small>{inspection.kind} · {inspection.poNumber} · {inspection.serial}</small></td>
            <td>{inspection.approverId ?? "—"}</td>
            <td><select value={targets[inspection.id] ?? ""} onChange={(event) => setTargets({ ...targets, [inspection.id]: event.target.value })}>
              <option value="">-- Chọn Supervisor --</option>
              {users.filter((user) => user.active && user.role === expectedRole && user.id !== inspection.approverId).map((user) => <option key={user.id} value={user.id}>{user.name} · {user.id}</option>)}
            </select></td>
            <td><button className="btn small ghost" onClick={() => transfer(inspection)}>Chuyển</button></td></tr>;
        })}
      </tbody></table></div>
      {message && <div className={`alert ${message.startsWith("Đã") ? "success" : "error"}`}>{message}</div>}
    </section>
  );
}

function Admin() {
  const {
    users,
    productionLines,
    workShifts,
    config,
    updateConfig,
    toggleUser,
    addUser,
    updateUser,
  } = useStore();
  const supervisors = users.filter((user) => isSupervisorRole(user.role));
  const defaultSupervisorId = supervisors.find(
    (user) => user.role === "SupervisorOperator" && user.active,
  )?.id;
  const [tab, setTab] = useState<
    "users" | "lines" | "shifts" | "config"
  >(
    "users",
  );
  const [adding, setAdding] = useState(false);
  const [userQuery, setUserQuery] = useState("");
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [adminPassword, setAdminPassword] = useState("");
  const [newPasswordConfirm, setNewPasswordConfirm] = useState("");
  const [userError, setUserError] = useState("");
  const [newUser, setNewUser] = useState<User>({
    id: "",
    name: "",
    email: "",
    password: "",
    role: "Operator",
    supervisorId: defaultSupervisorId,
    line: productionLines.find((line) => line.active)?.code ?? "",
    shift: workShifts.find((shift) => shift.active)?.code ?? "",
    active: true,
  });
  const openAddUser = () => {
    setNewUser((current) => ({
      ...current,
      line: productionLines.some(
        (line) => line.code === current.line && line.active,
      )
        ? current.line
        : (productionLines.find((line) => line.active)?.code ?? ""),
      shift: workShifts.some(
        (shift) => shift.code === current.shift && shift.active,
      )
        ? current.shift
        : (workShifts.find((shift) => shift.active)?.code ?? ""),
      supervisorId: supervisors.some(
        (supervisor) =>
          supervisor.id === current.supervisorId &&
          supervisor.role ===
            (current.role === "QA"
              ? "SupervisorQA"
              : "SupervisorOperator") &&
          supervisor.active,
      )
        ? current.supervisorId
        : supervisors.find(
            (supervisor) =>
              supervisor.role ===
                (current.role === "QA"
                  ? "SupervisorQA"
                  : "SupervisorOperator") && supervisor.active,
          )?.id,
    }));
    setNewPasswordConfirm("");
    setUserError("");
    setAdding(true);
  };
  const submitUser = (event: FormEvent) => {
    event.preventDefault();
    if (newUser.password !== newPasswordConfirm)
      return setUserError("Xác nhận mật khẩu không khớp.");
    const error = addUser(newUser);
    if (error) return setUserError(error);
    setAdding(false);
    setUserError("");
    setNewPasswordConfirm("");
    setNewUser({
      id: "",
      name: "",
      email: "",
      password: "",
      role: "Operator",
      supervisorId: defaultSupervisorId,
      line: productionLines.find((line) => line.active)?.code ?? "",
      shift: workShifts.find((shift) => shift.active)?.code ?? "",
      active: true,
    });
  };
  const submitEditedUser = (event: FormEvent) => {
    event.preventDefault();
    if (!editingUser) return;
    const { id, password: _currentPassword, ...details } = editingUser;
    const error = updateUser(id, {
      ...details,
      ...(adminPassword ? { password: adminPassword } : {}),
    });
    if (error) return setUserError(error);
    setEditingUser(null);
    setAdminPassword("");
    setUserError("");
  };
  const visibleUsers = users.filter((user) =>
    matchesSearchPrefix(userQuery, user.id, user.name, user.email),
  );
  return (
    <>
      <PageHead
        eyebrow="SYSTEM ADMINISTRATION"
        title="Người dùng, vai trò & cấu hình"
      />
      <div className="tabs">
        <button
          className={tab === "users" ? "active" : ""}
          onClick={() => setTab("users")}
        >
          Người dùng nội bộ
        </button>
        <button
          className={tab === "lines" ? "active" : ""}
          onClick={() => setTab("lines")}
        >
          Danh mục Line
        </button>
        <button
          className={tab === "shifts" ? "active" : ""}
          onClick={() => setTab("shifts")}
        >
          Danh mục Shift
        </button>
        <button
          className={tab === "config" ? "active" : ""}
          onClick={() => setTab("config")}
        >
          Cấu hình ứng dụng
        </button>
      </div>
      {tab === "users" ? (
        <>
        <section className="panel">
          <div className="filterbar">
            <div className="search">
              <Icon name="search" />
              <input
                value={userQuery}
                onChange={(event) => setUserQuery(event.target.value)}
                placeholder="Bắt đầu bằng mã, tên hoặc email nhân viên..."
              />
            </div>
            <button className="btn primary" onClick={openAddUser}>
              + Thêm người dùng
            </button>
          </div>
          {userError && (
            <div className="alert error" role="alert">
              {userError}
              <button
                type="button"
                className="text-btn"
                onClick={() => setUserError("")}
              >
                Đóng
              </button>
            </div>
          )}
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Người dùng</th>
                  <th>Email thông báo</th>
                  <th>Vai trò trong app</th>
                  <th>Supervisor phụ trách</th>
                  <th>Line / Shift</th>
                  <th>Trạng thái</th>
                  <th>Hành động</th>
                </tr>
              </thead>
              <tbody>
                {visibleUsers.map((user) => (
                  <tr key={user.id}>
                    <td>
                      <div className="person">
                        <UserAvatar user={user} />
                        <div>
                          <b>{user.name}</b>
                          <small>{user.id}</small>
                        </div>
                      </div>
                    </td>
                    <td>
                      <b>{user.email}</b>
                      <small>Email gửi thông báo</small>
                    </td>
                    <td>
                      <b>{roleLabel[user.role]}</b>
                    </td>
                    <td>
                      {user.supervisorId ? (
                        <>
                          <b>
                            {users.find((item) => item.id === user.supervisorId)
                              ?.name ?? user.supervisorId}
                          </b>
                          <small>{user.supervisorId}</small>
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>
                      <b>{user.line}</b>
                      <small>{user.shift}</small>
                    </td>
                    <td>
                      <span
                        className={`user-state ${user.active ? "active" : ""}`}
                      >
                        {user.active ? "Hoạt động" : "Đã khóa"}
                      </span>
                    </td>
                    <td>
                      <div className="admin-user-actions">
                        <button
                          className="text-btn"
                          onClick={() => {
                            setEditingUser({ ...user });
                            setAdminPassword("");
                            setUserError("");
                          }}
                        >
                          Sửa
                        </button>
                        <button
                          className="text-btn"
                          onClick={() =>
                            setUserError(toggleUser(user.id) ?? "")
                          }
                        >
                          {user.active ? "Khóa" : "Mở khóa"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {!visibleUsers.length && (
                  <tr>
                    <td colSpan={7} className="empty-cell">
                      Không tìm thấy người dùng phù hợp.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
        <PendingApprovalTransfers />
        </>
      ) : tab === "lines" ? (
        <AssignmentCatalogManager kind="line" />
      ) : tab === "shifts" ? (
        <AssignmentCatalogManager kind="shift" />
      ) : (
        <section className="config-grid">
          <div className="panel config-card">
            <h2>Tỷ lệ lấy mẫu QA</h2>
            <p>QA chỉ nhìn thấy loại sản phẩm được bật tại đây.</p>
            {(["GearBox", "Motor", "GearMotor"] as ProductType[]).map(
              (type) => {
                const rule = config.qaSamplingRules[type];
                return (
                  <div className="sampling-rule" key={type}>
                    <label className="config-check compact">
                      <input
                        type="checkbox"
                        checked={rule.enabled}
                        onChange={(event) =>
                          updateConfig({
                            qaSamplingRules: {
                              ...config.qaSamplingRules,
                              [type]: {
                                ...rule,
                                enabled: event.target.checked,
                                rate: event.target.checked
                                  ? Math.max(1, rule.rate)
                                  : rule.rate,
                              },
                            },
                          })
                        }
                      />
                      {type}
                    </label>
                    <ConfigNumber
                      label="Tỷ lệ"
                      value={rule.rate}
                      suffix="%"
                      min={1}
                      onChange={(value) =>
                        updateConfig({
                          qaSamplingRules: {
                            ...config.qaSamplingRules,
                            [type]: {
                              ...rule,
                              rate: Math.min(100, Math.max(1, value)),
                            },
                          },
                        })
                      }
                    />
                  </div>
                );
              },
            )}
          </div>
          <div className="panel config-card">
            <h2>Bằng chứng kiểm tra</h2>
            <p>Fail luôn bắt buộc ghi chú và ít nhất một ảnh.</p>
            <ConfigNumber
              label="Ảnh tối đa cho mỗi điểm"
              value={config.maxPhotos}
              suffix="ảnh"
              min={MIN_PHOTOS_PER_POINT}
              max={MAX_PHOTOS_PER_POINT}
              onChange={(value) => updateConfig({ maxPhotos: value })}
            />
            <ConfigNumber
              label="Ảnh tổng quan tối đa"
              value={config.maxOverallPhotos}
              suffix="ảnh"
              onChange={(value) =>
                updateConfig({ maxOverallPhotos: Math.max(1, value) })
              }
            />
            <InfoRow label="Ảnh tổng quan" value="Bắt buộc ít nhất 1 ảnh" />
            <InfoRow label="Ảnh khi Fail" value="Bắt buộc cho mọi điểm" />
          </div>
          <div className="panel config-card">
            <h2>Quá hạn xác nhận</h2>
            <p>Cảnh báo khi Supervisor chưa xác nhận phiếu được giao.</p>
            <ConfigNumber
              label="Supervisor xác nhận quá hạn"
              value={config.approvalEscalationHours}
              suffix="giờ"
              onChange={(value) =>
                updateConfig({ approvalEscalationHours: value })
              }
            />
          </div>
        </section>
      )}
      {adding && (
        <Modal
          title="Thêm người dùng nội bộ"
          onClose={() => setAdding(false)}
          wide
        >
          <form onSubmit={submitUser}>
            <UserDetailsFields
              user={newUser}
              onChange={setNewUser}
              productionLines={productionLines}
              workShifts={workShifts}
              supervisors={supervisors}
            />
            <div className="form-grid password-admin-fields">
              <Field label="Mật khẩu ban đầu *" hint="Tối thiểu 6 ký tự">
                <input
                  required
                  minLength={6}
                  type="password"
                  value={newUser.password}
                  onChange={(event) =>
                    setNewUser({ ...newUser, password: event.target.value })
                  }
                />
              </Field>
              <Field label="Xác nhận mật khẩu *">
                <input
                  required
                  minLength={6}
                  type="password"
                  value={newPasswordConfirm}
                  onChange={(event) => setNewPasswordConfirm(event.target.value)}
                />
              </Field>
            </div>
            {userError && <div className="alert error">{userError}</div>}
            <div className="modal-actions">
              <button
                type="button"
                className="btn ghost"
                onClick={() => setAdding(false)}
              >
                Hủy
              </button>
              <button className="btn primary">Thêm người dùng</button>
            </div>
          </form>
        </Modal>
      )}
      {editingUser && (
        <Modal
          title={`Sửa người dùng ${editingUser.id}`}
          onClose={() => setEditingUser(null)}
          wide
        >
          <form onSubmit={submitEditedUser}>
            <UserDetailsFields
              user={editingUser}
              onChange={setEditingUser}
              productionLines={productionLines}
              workShifts={workShifts}
              supervisors={supervisors}
              idDisabled
            />
            <div className="editor-full admin-password-reset">
              <Field
                label="Đặt mật khẩu mới"
                hint="Để trống nếu không muốn thay đổi mật khẩu hiện tại."
              >
                <input
                  minLength={6}
                  type="password"
                  value={adminPassword}
                  onChange={(event) => setAdminPassword(event.target.value)}
                  placeholder="Nhập mật khẩu mới để đặt lại"
                />
              </Field>
            </div>
            {userError && <div className="alert error">{userError}</div>}
            <div className="modal-actions">
              <button
                type="button"
                className="btn ghost"
                onClick={() => setEditingUser(null)}
              >
                Hủy
              </button>
              <button className="btn primary">Lưu thay đổi</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
function ConfigNumber({
  label,
  value,
  suffix,
  min = 0,
  max = 100,
  onChange,
}: {
  label: string;
  value: number;
  suffix: string;
  min?: number;
  max?: number;
  onChange: (n: number) => void;
}) {
  return (
    <label className="config-number">
      <span>{label}</span>
      <div>
        <input
          type="number"
          min={min}
          max={max}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        <b>{suffix}</b>
      </div>
    </label>
  );
}

function formatDate(value?: string) {
  return value
    ? new Intl.DateTimeFormat("vi-VN", {
        dateStyle: "short",
        timeStyle: "short",
      }).format(new Date(value))
    : "—";
}

function localDateKey(value?: string): string {
  if (!value) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(value));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function inspectionMetricDate(inspection: Inspection): string {
  return localDateKey(inspection.signedAt ?? inspection.createdAt);
}

function filterQualityNgCases(
  ngCases: NgCase[],
  inspections: Inspection[],
  scope: {
    fromDate: string;
    toDate: string;
    machine: string;
    productType: "All" | ProductType;
    line: string;
    status: "All" | InspectionStatus;
    approverId?: string;
    inspectionKind?: Inspection["kind"];
  },
): NgCase[] {
  const statusUnitKeys =
    scope.status === "All"
      ? null
      : new Set(
          latestRoundInspections(inspections)
            .filter((inspection) => inspection.status === scope.status)
            .map(inspectionUnitKey),
        );
  return ngCases.filter((ng) => {
    const source = inspections.find((inspection) => inspection.id === ng.inspectionId);
    if (!source) return false;
    // NG thuộc về một sản phẩm/vòng. Luôn lấy phiếu Operator làm mốc chung
    // cho các bộ lọc PO, serial, loại và line; không phụ thuộc vào phiếu nào
    // là phiếu đã phát hiện NG.
    const operator = inspections.find(
      (inspection) => inspection.id === ng.operatorInspectionId,
    );
    const canonical = operator ?? source;
    const ngDate = localDateKey(ng.createdAt);
    return (
      (!scope.fromDate || ngDate >= scope.fromDate) &&
      (!scope.toDate || ngDate <= scope.toDate) &&
      matchesSearchPrefix(
        scope.machine,
        canonical.serial,
        canonical.partId,
        canonical.partDescription,
      ) &&
      (scope.productType === "All" || canonical.productType === scope.productType) &&
      (scope.line === "All" || canonical.line === scope.line) &&
      (!scope.approverId || source.approverId === scope.approverId) &&
      (!scope.inspectionKind || source.kind === scope.inspectionKind) &&
      (!statusUnitKeys || statusUnitKeys.has(inspectionUnitKey(canonical)))
    );
  });
}

function exportCsv(rows: Inspection[], role?: Role) {
  const supervisorExport = isSupervisorRole(role);
  const header = supervisorExport
    ? "Mã phiếu,Serial,Sản phẩm,Part No.,Loại phiếu,Người kiểm tra,Supervisor,Thời gian gửi,Thời gian xác nhận\n"
    : "Mã phiếu,Serial,Sản phẩm,Part No.,Vòng,Loại,Trạng thái\n";
  const body = rows
    .map((x) => {
      const cells = supervisorExport
        ? [
            x.code,
            x.serial,
            x.productType,
            x.partId,
            x.kind,
            x.kind === "QA" ? x.qaId : x.operatorId,
            x.approverId,
            formatDate(x.signedAt),
            formatDate(x.supervisorSignedAt),
          ]
        : [
            x.code,
            x.serial,
            x.productType,
            x.partId,
            x.round,
            x.kind,
            statusLabel[x.status],
          ];
      return cells
        .map((value) => `"${String(value ?? "").replace(/"/g, '""')}"`)
        .join(",");
    })
    .join("\n");
  const blob = new Blob(["\ufeff" + header + body], {
    type: "text/csv;charset=utf-8",
  });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `bvn-checklist-${localDateKey(new Date().toISOString())}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}

function SessionRoot() {
  const { currentUser } = useStore();

  if (!currentUser) return <Login />;

  return <Shell key={`${currentUser.id}-${currentUser.role}`} />;
}

export default function App() {
  return (
    <StoreProvider>
      <AppDialogProvider>
        <SessionRoot />
      </AppDialogProvider>
    </StoreProvider>
  );
}
