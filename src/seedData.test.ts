import { describe, it, expect } from "vitest";
import { seedInspections, seedNgCases, config, checklistItems } from "./data";
import {
  buildProductQualityUnits,
  inspectionOrderKey,
  normalizeBusinessValue,
  requiredSampleCount,
} from "./domain";

describe("kiểm tra tính nhất quán dữ liệu mock", () => {
  // BRD v0.3 (FR-10): dòng đơn hàng là PO + Part No.; một PO có thể mang nhiều
  // Part No., nhưng trong cùng một dòng thì mọi trường đầu phiếu phải thống nhất.
  it("mỗi dòng PO + Part No. có một loại, một Quantity, một khách hàng", () => {
    const byLine = new Map<string, typeof seedInspections>();
    for (const i of seedInspections) {
      const k = inspectionOrderKey(i);
      byLine.set(k, [...(byLine.get(k) ?? []), i]);
    }
    const violations: string[] = [];
    for (const [line, rows] of byLine) {
      for (const field of ["productType", "poQuantity", "partDescription", "customer"] as const) {
        const distinct = new Set(rows.map((r) => String(r[field]).trim().toUpperCase()));
        if (distinct.size > 1) violations.push(`${line}.${field} = ${[...distinct].join(" | ")}`);
      }
    }
    expect(violations).toEqual([]);
  });

  it("dữ liệu demo có một PO mang nhiều Part No. để minh họa FR-10", () => {
    const partsByPo = new Map<string, Set<string>>();
    for (const i of seedInspections) {
      const po = normalizeBusinessValue(i.poNumber);
      partsByPo.set(
        po,
        (partsByPo.get(po) ?? new Set<string>()).add(normalizeBusinessValue(i.partId)),
      );
    }
    const multiPartOrders = [...partsByPo].filter(([, parts]) => parts.size > 1);

    expect(multiPartOrders.length).toBeGreaterThan(0);
  });

  it("không phiếu nào vượt giới hạn ảnh của cấu hình mặc định", () => {
    const bad: string[] = [];
    for (const i of seedInspections) {
      if (i.overallPhotos.length > config.maxOverallPhotos)
        bad.push(`${i.code}: ${i.overallPhotos.length} ảnh tổng quan`);
      if (i.signedAt && i.overallPhotos.length === 0)
        bad.push(`${i.code}: đã ký nhưng thiếu ảnh tổng quan`);
      for (const r of i.results)
        if (r.photos.length > config.maxPhotos) bad.push(`${i.code} điểm ${r.itemNo}: ${r.photos.length} ảnh`);
    }
    expect(bad).toEqual([]);
  });

  it("mọi Fail đều có ghi chú và ít nhất một ảnh", () => {
    const bad: string[] = [];
    for (const i of seedInspections)
      for (const r of i.results)
        if (r.value === "Fail" && (!r.note.trim() || r.photos.length === 0))
          bad.push(`${i.code} điểm ${r.itemNo}`);
    expect(bad).toEqual([]);
  });

  it("hồ sơ NG trỏ đúng vào cặp phiếu có thật và đúng vòng", () => {
    const byId = new Map(seedInspections.map((i) => [i.id, i]));
    for (const ng of seedNgCases) {
      const op = byId.get(ng.operatorInspectionId!);
      const qa = byId.get(ng.qaInspectionId!);
      expect(op, `${ng.id} thiếu phiếu Operator`).toBeTruthy();
      expect(qa, `${ng.id} thiếu phiếu QA`).toBeTruthy();
      expect(op!.round).toBe(ng.round);
      expect(qa!.round).toBe(ng.round);
      expect(normalizeBusinessValue(op!.serial)).toBe(normalizeBusinessValue(ng.serial));
      if (ng.status === "Resolved") {
        const ro = byId.get(ng.resolutionOperatorInspectionId!);
        const rq = byId.get(ng.resolutionQaInspectionId!);
        expect(ro, `${ng.id} thiếu phiếu Operator vòng đóng`).toBeTruthy();
        expect(rq, `${ng.id} thiếu phiếu QA vòng đóng`).toBeTruthy();
        expect(ro!.round).toBe(ng.resolvedRound);
        expect(ro!.status).toBe("ShipmentOK");
        expect(rq!.status).toBe("ShipmentOK");
      }
    }
  });

  it("cặp ShipmentOK thực sự đồng nhất và toàn Pass", () => {
    for (const unit of buildProductQualityUnits(seedInspections)) {
      if (unit.operator.status === "ShipmentOK")
        expect(unit.passed, `${unit.key} gắn ShipmentOK nhưng không đạt`).toBe(true);
    }
  });

  it("số phiếu QA không vượt chỉ tiêu lấy mẫu của PO", () => {
    const over: string[] = [];
    const byPo = new Map<string, typeof seedInspections>();
    for (const i of seedInspections.filter((x) => x.kind === "QA" && x.round === 1))
      byPo.set(normalizeBusinessValue(i.poNumber), [...(byPo.get(normalizeBusinessValue(i.poNumber)) ?? []), i]);
    for (const [po, rows] of byPo) {
      const target = requiredSampleCount(rows[0].productType, rows[0].poQuantity, config);
      const serials = new Set(rows.map((r) => normalizeBusinessValue(r.serial)));
      if (serials.size > target) over.push(`${po}: ${serials.size}/${target}`);
    }
    expect(over).toEqual([]);
  });

  it("mỗi phiếu dùng đúng template của loại sản phẩm và đủ số điểm", () => {
    const bad: string[] = [];
    for (const i of seedInspections) {
      const items = checklistItems.filter((it) => it.templateId === i.templateId);
      if (!items.length) bad.push(`${i.code}: template ${i.templateId} không tồn tại`);
      else if (items.length !== i.results.length)
        bad.push(`${i.code}: ${i.results.length} kết quả / ${items.length} điểm`);
    }
    expect(bad).toEqual([]);
  });
});
