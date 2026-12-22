import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("next/script", () => ({ default: () => null }));
vi.mock("@vercel/analytics/next", () => ({ Analytics: () => null }));
vi.mock("../../ProductViewEvents", () => ({ default: () => null }));

import { isAnalyticsExcludedPath, shouldLoadAnalytics } from "../AnalyticsGate";

describe("isAnalyticsExcludedPath", () => {
  it("excluye rutas sensibles exactas y subrutas", () => {
    expect(isAnalyticsExcludedPath("/vigila")).toBe(true);
    expect(isAnalyticsExcludedPath("/vigila/confirmar")).toBe(true);
    expect(isAnalyticsExcludedPath("/login")).toBe(true);
    expect(isAnalyticsExcludedPath("/login/algo")).toBe(true);
    expect(isAnalyticsExcludedPath("/registro")).toBe(true);
    expect(isAnalyticsExcludedPath("/registro/paso")).toBe(true);
    expect(isAnalyticsExcludedPath("/espacio")).toBe(true);
    expect(isAnalyticsExcludedPath("/espacio/medicamentos")).toBe(true);
    expect(isAnalyticsExcludedPath("/admin")).toBe(true);
    expect(isAnalyticsExcludedPath("/admin/analytics/historico")).toBe(true);
  });

  it("no excluye rutas públicas no sensibles", () => {
    expect(isAnalyticsExcludedPath("/")).toBe(false);
    expect(isAnalyticsExcludedPath("/suministro")).toBe(false);
    expect(isAnalyticsExcludedPath("/prospectos/ibuprofeno")).toBe(false);
    expect(isAnalyticsExcludedPath("/medicamentos")).toBe(false);
    expect(isAnalyticsExcludedPath("/preguntas-frecuentes")).toBe(false);
  });

  it("no excluye falsos prefijos", () => {
    expect(isAnalyticsExcludedPath("/espaciopublico")).toBe(false);
    expect(isAnalyticsExcludedPath("/vigila2")).toBe(false);
    expect(isAnalyticsExcludedPath("/login-admin")).toBe(false);
    expect(isAnalyticsExcludedPath("/registrofoo")).toBe(false);
    expect(isAnalyticsExcludedPath("/administracion")).toBe(false);
  });
});


describe("shouldLoadAnalytics", () => {
  it("unknown/rejected no carga", () => {
    expect(shouldLoadAnalytics("unknown", "/")).toBe(false);
    expect(shouldLoadAnalytics("rejected", "/")).toBe(false);
  });
  it("accepted carga solo fuera de rutas sensibles", () => {
    expect(shouldLoadAnalytics("accepted", "/")).toBe(true);
    expect(shouldLoadAnalytics("accepted", "/prospectos/ibuprofeno")).toBe(true);
    expect(shouldLoadAnalytics("accepted", "/vigila")).toBe(false);
    expect(shouldLoadAnalytics("accepted", "/login")).toBe(false);
    expect(shouldLoadAnalytics("accepted", "/registro")).toBe(false);
    expect(shouldLoadAnalytics("accepted", "/espacio/medicamentos")).toBe(false);
    expect(shouldLoadAnalytics("accepted", "/admin")).toBe(false);
  });
});
