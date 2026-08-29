import type { AppConfig, ChecklistItem, ChecklistTemplate, Inspection, ItemResult, NgCase, ProductType, ProductionLine, User, WorkShift } from './types'
import { buildNgDescription } from './domain'

const baseChecklistItemRecords: ChecklistItem[] = [
  { id: 'ITEM-01-V12', templateId: 'TPL-16P-V12', no: 1, code: 'VIS-01', nameVi: 'Ngoại quan tổng thể', nameEn: 'Overall appearance', photoRequired: false },
  { id: 'ITEM-02-V12', templateId: 'TPL-16P-V12', no: 2, code: 'DIM-02', nameVi: 'Kích thước lắp đặt', nameEn: 'Mounting dimensions', photoRequired: false },
  { id: 'ITEM-03-V12', templateId: 'TPL-16P-V12', no: 3, code: 'SHA-03', nameVi: 'Trục ra và then', nameEn: 'Output shaft & key', photoRequired: false },
  { id: 'ITEM-04-V12', templateId: 'TPL-16P-V12', no: 4, code: 'OIL-04', nameVi: 'Mức dầu bôi trơn', nameEn: 'Lubricant level', photoRequired: false },
  { id: 'ITEM-05-V12', templateId: 'TPL-16P-V12', no: 5, code: 'LEK-05', nameVi: 'Rò rỉ dầu', nameEn: 'Oil leakage', photoRequired: false },
  { id: 'ITEM-06-V12', templateId: 'TPL-16P-V12', no: 6, code: 'ROT-06', nameVi: 'Chiều quay', nameEn: 'Rotation direction', photoRequired: false },
  { id: 'ITEM-07-V12', templateId: 'TPL-16P-V12', no: 7, code: 'NOS-07', nameVi: 'Độ ồn vận hành', nameEn: 'Running noise', photoRequired: false },
  { id: 'ITEM-08-V12', templateId: 'TPL-16P-V12', no: 8, code: 'VIB-08', nameVi: 'Độ rung', nameEn: 'Vibration', photoRequired: false },
  { id: 'ITEM-09-V12', templateId: 'TPL-16P-V12', no: 9, code: 'TMP-09', nameVi: 'Nhiệt độ vận hành', nameEn: 'Operating temperature', photoRequired: false },
  { id: 'ITEM-10-V12', templateId: 'TPL-16P-V12', no: 10, code: 'BLT-10', nameVi: 'Bu lông và lực siết', nameEn: 'Bolts & tightening', photoRequired: false },
  { id: 'ITEM-11-V12', templateId: 'TPL-16P-V12', no: 11, code: 'PNT-11', nameVi: 'Bề mặt sơn', nameEn: 'Paint finish', photoRequired: false },
  { id: 'ITEM-12-V12', templateId: 'TPL-16P-V12', no: 12, code: 'PLG-12', nameVi: 'Nút bịt và đầu nối', nameEn: 'Plugs & fittings', photoRequired: false },
  { id: 'ITEM-13-V12', templateId: 'TPL-16P-V12', no: 13, code: 'ACC-13', nameVi: 'Phụ kiện kèm theo', nameEn: 'Accessories', photoRequired: false },
  { id: 'ITEM-14-V12', templateId: 'TPL-16P-V12', no: 14, code: 'PKG-14', nameVi: 'Đóng gói bảo vệ', nameEn: 'Protective packaging', photoRequired: false },
  { id: 'ITEM-15-V12', templateId: 'TPL-16P-V12', no: 15, code: 'DOC-15', nameVi: 'Tài liệu và CO/CQ', nameEn: 'Documents & certificates', photoRequired: false },
  { id: 'ITEM-16-V12', templateId: 'TPL-16P-V12', no: 16, code: 'LBL-16', nameVi: 'Tem nhãn và đóng dấu', nameEn: 'Stamp & label', photoRequired: false },
]
const baseChecklistItems: Omit<ChecklistItem, 'id' | 'templateId'>[] =
  baseChecklistItemRecords.map(({ id: _id, templateId: _templateId, ...item }) => item)

export const checklistTemplates: ChecklistTemplate[] = [
  { id: 'TPL-GEARBOX-V12', name: 'GearBox Checklist', productType: 'GearBox', version: 'v1.2', status: 'Active', createdAt: '2026-08-24T08:00:00.000Z', createdBy: 'ADM001', publishedAt: '2026-08-24T08:00:00.000Z', publishedBy: 'ADM001' },
  { id: 'TPL-MOTOR-V12', name: 'Motor Checklist', productType: 'Motor', version: 'v1.2', status: 'Active', createdAt: '2026-08-24T08:00:00.000Z', createdBy: 'ADM001', publishedAt: '2026-08-24T08:00:00.000Z', publishedBy: 'ADM001' },
  { id: 'TPL-GEARMOTOR-V12', name: 'GearMotor Checklist', productType: 'GearMotor', version: 'v1.2', status: 'Active', createdAt: '2026-08-24T08:00:00.000Z', createdBy: 'ADM001', publishedAt: '2026-08-24T08:00:00.000Z', publishedBy: 'ADM001' },
]

const templatePrefix: Record<ProductType, string> = {
  GearBox: 'GB',
  Motor: 'MTR',
  GearMotor: 'GMT',
}

export const checklistItems: ChecklistItem[] = checklistTemplates.flatMap((template) =>
  baseChecklistItems.map((item) => ({
    ...item,
    required: item.required ?? true,
    active: item.active ?? true,
    id: `${template.id}-ITEM-${String(item.no).padStart(2, '0')}`,
    templateId: template.id,
    code: `${templatePrefix[template.productType]}-${String(item.no).padStart(2, '0')}`,
  })),
)

export const users: User[] = [
  { id: 'OP001', name: 'Nguyễn Văn An', email: 'nguyen.van.an@bvn.local', password: 'demo', role: 'Operator', supervisorId: 'SUP001', line: 'L03', shift: 'S1', active: true },
  { id: 'QA001', name: 'Trần Thu Hà', email: 'tran.thu.ha@bvn.local', password: 'demo', role: 'QA', supervisorId: 'SUPQA001', line: 'L03', shift: 'S1', active: true },
  { id: 'SUP001', name: 'Lê Minh Quân', email: 'le.minh.quan@bvn.local', password: 'demo', role: 'SupervisorOperator', line: 'L03', shift: 'S1', active: true },
  { id: 'SUPQA001', name: 'Vũ Thanh Lan', email: 'vu.thanh.lan@bvn.local', password: 'demo', role: 'SupervisorQA', line: 'L03', shift: 'S1', active: true },
  { id: 'QM001', name: 'Phạm Ngọc Mai', email: 'pham.ngoc.mai@bvn.local', password: 'demo', role: 'QualityManager', line: 'L03', shift: 'S1', active: true },
  { id: 'ADM001', name: 'Đỗ Anh Tuấn', email: 'do.anh.tuan@bvn.local', password: 'demo', role: 'Admin', line: 'L03', shift: 'S1', active: true },
]

export const productionLines: ProductionLine[] = Array.from(
  { length: 12 },
  (_, index) => {
    const code = `L${String(index + 1).padStart(2, '0')}`
    return {
      id: `LINE-${String(index + 1).padStart(2, '0')}`,
      code,
      name: `Line ${String(index + 1).padStart(2, '0')}`,
      description: '',
      active: true,
    }
  },
)

export const workShifts: WorkShift[] = [
  { id: 'SHIFT-01', code: 'S1', name: 'Ca 1', startTime: '06:00', endTime: '14:00', active: true },
  { id: 'SHIFT-02', code: 'S2', name: 'Ca 2', startTime: '14:00', endTime: '22:00', active: true },
  { id: 'SHIFT-03', code: 'S3', name: 'Ca 3', startTime: '22:00', endTime: '06:00', active: true },
]

export const config: AppConfig = {
  qaSamplingRules: {
    GearBox: { enabled: true, rate: 100 },
    Motor: { enabled: true, rate: 10 },
    GearMotor: { enabled: true, rate: 100 },
  },
  maxPhotos: 3,
  maxOverallPhotos: 6,
  templateVersion: 'v1.2',
  approvalEscalationHours: 8,
}

const now = () => new Date().toISOString()
const defaultItems = checklistItems.filter((item) => item.templateId === 'TPL-GEARBOX-V12')
export const blankResults = (items: ChecklistItem[] = defaultItems): ItemResult[] => items.map((item) => ({ itemNo: item.no, itemCode: item.code, value: null, note: '', photos: [] }))

export function makeInspection(serial: string, kind: Inspection['kind'], overrides: Partial<Inspection> = {}, items: ChecklistItem[] = defaultItems): Inspection {
  return {
    id: `${kind.slice(0, 2).toUpperCase()}-${serial}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    code: `${kind === 'Operator' ? 'OP' : 'QA'}-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`,
    serial, stage: 'Production', templateId: 'TPL-GEARBOX-V12', partId: 'GB-120-PL-STD', partDescription: 'Planetary gearbox', customer: 'Siemens', poNumber: 'PO-2026-08-0771', poQuantity: 100,
    productType: 'GearBox', line: 'L03', shift: 'S1', round: 1,
    kind, operatorId: 'OP001', qaId: kind === 'QA' ? 'QA001' : undefined,
    status: 'Draft', results: blankResults(items), overallPhotos: [], isSampled: kind === 'QA', createdAt: now(), updatedAt: now(), ...overrides,
  }
}

function completedResults(fails: number[] = []): ItemResult[] {
  return defaultItems.map((item) => ({
    itemNo: item.no,
    itemCode: item.code,
    value: fails.includes(item.no) ? 'Fail' : 'Pass',
    note: fails.includes(item.no) ? 'Sai lệch cần kiểm tra lại' : '',
    photos: item.photoRequired || fails.includes(item.no) ? [`evidence-${item.no}.jpg`] : [],
    checkedAt: now(),
  }))
}

function partialResults(completedCount: number): ItemResult[] {
  return completedResults().map((item) =>
    item.itemNo <= completedCount
      ? item
      : { ...item, value: null, note: '', photos: [] },
  )
}

const at = (day: number, time: string) =>
  `2026-08-${String(day).padStart(2, '0')}T${time}:00.000Z`
const productData: Record<ProductType, Pick<Inspection, 'partId' | 'partDescription' | 'templateId'>> = {
  GearBox: { partId: 'GB-120-PL-STD', partDescription: 'Planetary gearbox', templateId: 'TPL-GEARBOX-V12' },
  Motor: { partId: 'MTR-AEEF-90L-4', partDescription: 'Painted motor', templateId: 'TPL-MOTOR-V12' },
  GearMotor: { partId: 'GM-G3LM-28-40', partDescription: 'Inline gearmotor', templateId: 'TPL-GEARMOTOR-V12' },
}
const operatorRecord = (
  id: string,
  code: string,
  serial: string,
  productType: ProductType,
  overrides: Partial<Inspection>,
) =>
  makeInspection(serial, 'Operator', {
    id,
    code,
    productType,
    ...productData[productType],
    operatorId: 'OP001',
    approverId: 'SUP001',
    line: productType === 'Motor' ? 'L04' : 'L03',
    shift: productType === 'GearMotor' ? 'S2' : 'S1',
    ...overrides,
    // Mọi hồ sơ mock đã ký đều phải phản ánh quy tắc ảnh tổng quan bắt buộc.
    overallPhotos: overrides.overallPhotos ?? (overrides.signedAt ? [`mock-overall-${id}.jpg`] : []),
  })
const qaRecord = (
  id: string,
  code: string,
  serial: string,
  productType: ProductType,
  linkedId: string,
  overrides: Partial<Inspection>,
) =>
  makeInspection(serial, 'QA', {
    id,
    code,
    productType,
    ...productData[productType],
    operatorId: 'OP001',
    qaId: 'QA001',
    linkedId,
    approverId: 'SUPQA001',
    line: productType === 'Motor' ? 'L04' : 'L03',
    shift: productType === 'GearMotor' ? 'S2' : 'S1',
    ...overrides,
    // Mọi hồ sơ mock đã ký đều phải phản ánh quy tắc ảnh tổng quan bắt buộc.
    overallPhotos: overrides.overallPhotos ?? (overrides.signedAt ? [`mock-overall-${id}.jpg`] : []),
  })

const opDraft = operatorRecord('OP-DEMO-DRAFT', 'OP-2026-0101', 'GBX-260824-101', 'GearBox', {
  poNumber: 'PO-GB-2026-301', poQuantity: 8, status: 'Draft', results: partialResults(6), createdAt: at(24, '00:15'), updatedAt: at(24, '00:45'),
})
const opWaitingQa = operatorRecord('OP-DEMO-WAIT-QA', 'OP-2026-0102', 'MTR-260824-102', 'Motor', {
  poNumber: 'PO-MTR-2026-302', poQuantity: 100, status: 'Submitted', results: completedResults(), signedBy: 'OP001', signedAt: at(24, '01:20'), createdAt: at(24, '00:50'), updatedAt: at(24, '01:20'),
})
const opForQaDraft = operatorRecord('OP-DEMO-QA-DRAFT', 'OP-2026-0103', 'MTR-260824-103', 'Motor', {
  poNumber: 'PO-MTR-2026-303', poQuantity: 50, status: 'Submitted', results: completedResults(), signedBy: 'OP001', signedAt: at(24, '02:10'), createdAt: at(24, '01:40'), updatedAt: at(24, '02:10'),
})
const qaDraft = qaRecord('QA-DEMO-DRAFT', 'QA-2026-0061', opForQaDraft.serial, 'Motor', opForQaDraft.id, {
  poNumber: opForQaDraft.poNumber, poQuantity: opForQaDraft.poQuantity, status: 'Draft', results: partialResults(4), createdAt: at(24, '02:30'), updatedAt: at(24, '02:50'),
})
const opPending = operatorRecord('OP-DEMO-PENDING', 'OP-2026-0104', 'GBX-260823-104', 'GearBox', {
  poNumber: 'PO-GB-2026-304', poQuantity: 2, status: 'PendingSupervisorConfirmation', results: completedResults(), signedBy: 'OP001', signedAt: at(23, '07:10'), createdAt: at(23, '06:30'), updatedAt: at(23, '08:00'),
})
const qaPending = qaRecord('QA-DEMO-PENDING', 'QA-2026-0062', opPending.serial, 'GearBox', opPending.id, {
  poNumber: opPending.poNumber, poQuantity: opPending.poQuantity, status: 'PendingSupervisorConfirmation', results: completedResults(), signedBy: 'QA001', signedAt: at(23, '08:00'), createdAt: at(23, '07:30'), updatedAt: at(23, '08:00'),
})
const opAwaitingConfirm = operatorRecord('OP-DEMO-AWAIT-SIGN', 'OP-2026-0105', 'MTR-260822-105', 'Motor', {
  poNumber: 'PO-MTR-2026-305', poQuantity: 40, status: 'PendingSupervisorConfirmation', results: completedResults([11]), signedBy: 'OP001', signedAt: at(22, '05:30'), createdAt: at(22, '05:00'), updatedAt: at(22, '07:20'),
})
const qaAwaitingConfirm = qaRecord('QA-DEMO-AWAIT-SIGN', 'QA-2026-0063', opAwaitingConfirm.serial, 'Motor', opAwaitingConfirm.id, {
  poNumber: opAwaitingConfirm.poNumber, poQuantity: opAwaitingConfirm.poQuantity, status: 'PendingSupervisorConfirmation', results: completedResults([11]), signedBy: 'QA001', signedAt: at(22, '06:30'), createdAt: at(22, '06:00'), updatedAt: at(22, '07:20'),
})
const opNg = operatorRecord('OP-DEMO-NG', 'OP-2026-0106', 'GMT-260821-106', 'GearMotor', {
  poNumber: 'PO-GMT-2026-306', poQuantity: 5, status: 'CrossCheckFailed', results: completedResults(), signedBy: 'OP001', signedAt: at(21, '08:00'), supervisorSignedAt: at(21, '09:05'), createdAt: at(21, '07:20'), updatedAt: at(21, '09:10'),
})
const qaNg = qaRecord('QA-DEMO-NG', 'QA-2026-0064', opNg.serial, 'GearMotor', opNg.id, {
  poNumber: opNg.poNumber, poQuantity: opNg.poQuantity, status: 'CrossCheckFailed', results: completedResults([5, 8]), signedBy: 'QA001', signedAt: at(21, '09:00'), supervisorSignedAt: at(21, '09:10'), createdAt: at(21, '08:20'), updatedAt: at(21, '09:10'),
})
const opPartiallyConfirmed = operatorRecord('OP-DEMO-PARTIAL-CONFIRM', 'OP-2026-0107', 'MTR-260820-107', 'Motor', {
  poNumber: 'PO-MTR-2026-307', poQuantity: 60, status: 'PendingSupervisorConfirmation', results: completedResults(), signedBy: 'OP001', signedAt: at(20, '03:30'), supervisorSignedAt: at(20, '05:20'), createdAt: at(20, '03:00'), updatedAt: at(20, '05:20'),
})
const qaWaitingSupervisor = qaRecord('QA-DEMO-WAIT-SUPERVISOR', 'QA-2026-0065', opPartiallyConfirmed.serial, 'Motor', opPartiallyConfirmed.id, {
  poNumber: opPartiallyConfirmed.poNumber, poQuantity: opPartiallyConfirmed.poQuantity, status: 'PendingSupervisorConfirmation', results: completedResults(), signedBy: 'QA001', signedAt: at(20, '04:30'), createdAt: at(20, '04:00'), updatedAt: at(20, '05:20'),
})
// Vòng R1 của PO-GB-2026-308: Operator Pass còn QA ghi nhận Fail tại điểm 11.
// Hai Supervisor đều đã ký nên NG được mở ra để tái kiểm.
const opShippedR1 = operatorRecord('OP-DEMO-SHIPPED-R1', 'OP-2026-0100', 'GBX-260819-108', 'GearBox', {
  poNumber: 'PO-GB-2026-308', poQuantity: 3, status: 'CrossCheckFailed', results: completedResults(), signedBy: 'OP001', signedAt: at(18, '02:00'), supervisorSignedAt: at(18, '04:00'), createdAt: at(18, '01:10'), updatedAt: at(18, '04:10'),
})
const qaShippedR1 = qaRecord('QA-DEMO-SHIPPED-R1', 'QA-2026-0060', opShippedR1.serial, 'GearBox', opShippedR1.id, {
  poNumber: opShippedR1.poNumber, poQuantity: opShippedR1.poQuantity, status: 'CrossCheckFailed', results: completedResults([11]), signedBy: 'QA001', signedAt: at(18, '03:00'), supervisorSignedAt: at(18, '04:10'), createdAt: at(18, '02:20'), updatedAt: at(18, '04:10'),
})
// Vòng R2 sau sửa chữa: kiểm lại toàn bộ điểm, hai bên đồng nhất và toàn Pass,
// hai Supervisor ký lại nên NG đóng và sản phẩm đạt Shipment OK.
const opShipped = operatorRecord('OP-DEMO-SHIPPED', 'OP-2026-0108', opShippedR1.serial, 'GearBox', {
  poNumber: opShippedR1.poNumber, poQuantity: opShippedR1.poQuantity, round: 2, reinspectionOf: opShippedR1.id, status: 'ShipmentOK', results: completedResults(), signedBy: 'OP001', signedAt: at(19, '02:00'), supervisorSignedAt: at(19, '04:20'), createdAt: at(19, '01:20'), updatedAt: at(19, '04:20'),
})
const qaShipped = qaRecord('QA-DEMO-SHIPPED', 'QA-2026-0066', opShipped.serial, 'GearBox', opShipped.id, {
  poNumber: opShipped.poNumber, poQuantity: opShipped.poQuantity, round: 2, reinspectionOf: qaShippedR1.id, status: 'ShipmentOK', results: completedResults(), signedBy: 'QA001', signedAt: at(19, '03:10'), supervisorSignedAt: at(19, '04:20'), createdAt: at(19, '02:30'), updatedAt: at(19, '04:20'),
})

// BRD v0.3 (FR-10): một Production Order mang hai Part No. Mỗi dòng PO + Part No.
// có Quantity và chỉ tiêu lấy mẫu QA riêng.
const opMultiPartLineA = operatorRecord('OP-DEMO-MULTIPART-A', 'OP-2026-0109', 'GBX-260825-201', 'GearBox', {
  poNumber: 'PO-GB-2026-309', partId: 'GB-120-PL-STD', partDescription: 'Planetary gearbox', poQuantity: 4, status: 'Submitted', results: completedResults(), signedBy: 'OP001', signedAt: at(25, '02:10'), createdAt: at(25, '01:30'), updatedAt: at(25, '02:10'),
})
const opMultiPartLineB = operatorRecord('OP-DEMO-MULTIPART-B', 'OP-2026-0110', 'GBX-260825-202', 'GearBox', {
  poNumber: 'PO-GB-2026-309', partId: 'GB-140-PL-HD', partDescription: 'Planetary gearbox heavy duty', poQuantity: 2, status: 'Draft', results: partialResults(5), createdAt: at(25, '03:00'), updatedAt: at(25, '03:20'),
})

export const seedInspections: Inspection[] = [
  opDraft, opWaitingQa, opForQaDraft, qaDraft, opPending, qaPending,
  opAwaitingConfirm, qaAwaitingConfirm, opNg, qaNg,
  opPartiallyConfirmed, qaWaitingSupervisor,
  opShippedR1, qaShippedR1, opShipped, qaShipped,
  opMultiPartLineA, opMultiPartLineB,
]
export const seedNgCases: NgCase[] = [
  { id: 'NG-2026-0021', poNumber: opNg.poNumber, serial: opNg.serial, inspectionId: qaNg.id, operatorInspectionId: opNg.id, qaInspectionId: qaNg.id, round: 1, reason: 'Both', itemNos: [5, 8], description: buildNgDescription(opNg, qaNg, checklistItems), status: 'Open', comparisonOutcome: 'MismatchAndFail', ownerId: 'SUP001', createdAt: at(21, '09:10') },
  { id: 'NG-2026-0020', poNumber: opAwaitingConfirm.poNumber, serial: opAwaitingConfirm.serial, inspectionId: qaAwaitingConfirm.id, operatorInspectionId: opAwaitingConfirm.id, qaInspectionId: qaAwaitingConfirm.id, round: 1, reason: 'Fail', itemNos: [11], description: buildNgDescription(opAwaitingConfirm, qaAwaitingConfirm, checklistItems), status: 'PendingSignatures', comparisonOutcome: 'ProductFail', ownerId: 'SUP001', createdAt: at(22, '07:20') },
  { id: 'NG-2026-0018', poNumber: opShippedR1.poNumber, serial: opShippedR1.serial, inspectionId: qaShippedR1.id, operatorInspectionId: opShippedR1.id, qaInspectionId: qaShippedR1.id, round: 1, reason: 'Both', comparisonOutcome: 'MismatchAndFail', itemNos: [11], description: buildNgDescription(opShippedR1, qaShippedR1, checklistItems), status: 'Resolved', ownerId: 'SUP001', createdAt: at(18, '04:10'), resolvedAt: at(19, '04:20'), resolvedRound: 2, resolutionOperatorInspectionId: opShipped.id, resolutionQaInspectionId: qaShipped.id },
]
