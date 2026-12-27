import { describe, expect, it } from "vitest";
import {
  getMadridMetricDate,
  normalizeMetricCn,
  normalizeMetricOrigin,
  parseMetricPayload,
  readMetricOriginFromUrl,
  shouldEmitSearchExecutedMetric,
} from "./vigila-metrics";

describe("vigila-metrics", () => {
  it("normaliza origen ausente a directo", () => {
    expect(normalizeMetricOrigin(undefined, { NEXT_PUBLIC_VIGILA_METRICS_ORIGIN_ALLOWLIST: "farmacia-001" } as unknown as NodeJS.ProcessEnv)).toBe("directo");
    expect(normalizeMetricOrigin("", { NEXT_PUBLIC_VIGILA_METRICS_ORIGIN_ALLOWLIST: "farmacia-001" } as unknown as NodeJS.ProcessEnv)).toBe("directo");
  });

  it("acepta origen allowlisted y rechaza no permitido", () => {
    const env = { NEXT_PUBLIC_VIGILA_METRICS_ORIGIN_ALLOWLIST: "farmacia-001,asociacion-001" } as unknown as NodeJS.ProcessEnv;
    expect(normalizeMetricOrigin("farmacia-001", env)).toBe("farmacia-001");
    expect(normalizeMetricOrigin("ASOCIACION-001", env)).toBe("asociacion-001");
    expect(normalizeMetricOrigin("otro-999", env)).toBe("invalido");
    expect(normalizeMetricOrigin("bad value!", env)).toBe("invalido");
    expect(normalizeMetricOrigin("a".repeat(33), env)).toBe("invalido");
  });

  it("lee origen de URL con prioridad origen sobre utm_source", () => {
    const env = { NEXT_PUBLIC_VIGILA_METRICS_ORIGIN_ALLOWLIST: "farmacia-001,asociacion-001" } as unknown as NodeJS.ProcessEnv;
    expect(readMetricOriginFromUrl("https://nartalis.com/?origen=farmacia-001&utm_source=asociacion-001", env)).toEqual({ provided: true, originCode: "farmacia-001", rawInvalid: false });
    expect(readMetricOriginFromUrl("https://nartalis.com/?utm_source=asociacion-001", env)).toEqual({ provided: true, originCode: "asociacion-001", rawInvalid: false });
    expect(readMetricOriginFromUrl("https://nartalis.com/?origen=otro", env)).toEqual({ provided: true, originCode: "invalido", rawInvalid: true });
    expect(readMetricOriginFromUrl("https://nartalis.com/", env)).toEqual({ provided: false, originCode: "directo", rawInvalid: false });
  });

  it("valida payloads y rechaza campos extra/PII", () => {
    const env = { NEXT_PUBLIC_VIGILA_METRICS_ORIGIN_ALLOWLIST: "farmacia-001" } as unknown as NodeJS.ProcessEnv;
    expect(parseMetricPayload({ eventName: "page_view", page: "/", origin: "farmacia-001" }, env)).toEqual({ ok: true, data: { eventName: "page_view", page: "/", originCode: "farmacia-001", cn: "" } });
    expect(parseMetricPayload({ eventName: "search_executed", origin: "missing" }, env)).toEqual({ ok: true, data: { eventName: "search_executed", page: "", originCode: "invalido", cn: "" } });
    expect(parseMetricPayload({ eventName: "cn_selected", cn: "712729", origin: "directo" }, env)).toEqual({ ok: true, data: { eventName: "cn_selected", page: "", originCode: "directo", cn: "712729" } });
    expect(parseMetricPayload({ eventName: "cn_selected", cn: "abc" }, env)).toEqual({ ok: false });
    expect(parseMetricPayload({ eventName: "page_view", page: "/", email: "a@b.com" }, env)).toEqual({ ok: false });
    expect(parseMetricPayload({ eventName: "search_executed", query: "ibuprofeno" }, env)).toEqual({ ok: false });
  });

  it("normaliza CN", () => {
    expect(normalizeMetricCn("712729")).toBe("712729");
    expect(normalizeMetricCn("")).toBe("");
    expect(normalizeMetricCn("12-34")).toBeNull();
  });

  it("calcula día Europe/Madrid", () => {
    expect(getMadridMetricDate(new Date("2026-03-01T00:30:00Z"))).toBe("2026-03-01");
    expect(getMadridMetricDate(new Date("2026-02-28T23:30:00Z"))).toBe("2026-03-01");
  });

  it("aplica ventana de 2s para search_executed por clave normalizada", () => {
    const first = shouldEmitSearchExecutedMetric({ query: "  Paracetamol  1g ", nowMs: 1000, previous: null });
    expect(first.emit).toBe(true);
    expect(first.normalizedKey).toBe("paracetamol 1g");

    const sameSoon = shouldEmitSearchExecutedMetric({ query: "paracetamol 1g", nowMs: 2500, previous: first.next });
    expect(sameSoon.emit).toBe(false);
    expect(sameSoon.next).toEqual(first.next);

    const sameAfterWindow = shouldEmitSearchExecutedMetric({ query: "PARACETAMOL 1G", nowMs: 3001, previous: first.next });
    expect(sameAfterWindow.emit).toBe(true);

    const different = shouldEmitSearchExecutedMetric({ query: "ibuprofeno", nowMs: 3200, previous: sameAfterWindow.next });
    expect(different.emit).toBe(true);
  });
});
