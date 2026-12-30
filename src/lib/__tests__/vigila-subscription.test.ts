import { describe, expect, it, beforeEach } from "vitest";
import {
  VIGILA_CONSENT_VERSION,
  VIGILA_RATE_LIMITS,
  buildVigilaActionUrl,
  buildVigilaManageUrl,
  checkRateLimit,
  getManageTokenExpiresAt,
  getVigilaPublicBaseUrl,
  hashActionToken,
  isBaselineFresh,
  isCommercializedValue,
  isManageTokenExpired,
  isValidTokenFormat,
  maskEmailForDisplay,
  normalizeEmail,
  validateManageSubscribeRequest,
  validateSubscribeRequest,
  _resetRateLimitForTests,
} from "../vigila-subscription";

describe("vigila-subscription", () => {
  beforeEach(() => _resetRateLimitForTests());

  it("normaliza email válido y rechaza inválidos", () => {
    expect(normalizeEmail("  USER@Example.com ")).toBe("user@example.com");
    expect(normalizeEmail("bad")).toBeNull();
    expect(normalizeEmail("")).toBeNull();
  });

  it("valida request y exige consentimiento true", () => {
    const ok = validateSubscribeRequest({ cn: "712729", nregistro: "51347", email: "a@b.com", consent: true });
    expect(ok.ok).toBe(true);
    const bad = validateSubscribeRequest({ cn: "712729", nregistro: "51347", email: "a@b.com", consent: false });
    expect(bad.ok).toBe(false);
  });

  it("fija versión de consentimiento en servidor (no se acepta del cliente)", () => {
    const out = validateSubscribeRequest({ cn: "712729", nregistro: "51347", email: "a@b.com", consent: true, consentVersion: "otro" } as unknown as Parameters<typeof validateSubscribeRequest>[0]);
    expect(out.ok).toBe(true);
    expect(VIGILA_CONSENT_VERSION).toBe("vigila-v1");
  });

  it("comercialización solo true", () => {
    expect(isCommercializedValue(true)).toBe(true);
    expect(isCommercializedValue(false)).toBe(false);
    expect(isCommercializedValue(null)).toBe(false);
    expect(isCommercializedValue(undefined)).toBe(false);
  });

  it("token hash y formato", () => {
    expect(isValidTokenFormat("bad")).toBe(false);
    const token = Buffer.alloc(32, 7).toString("base64url");
    expect(isValidTokenFormat(token)).toBe(true);
    const h = hashActionToken(token);
    expect(Buffer.isBuffer(h)).toBe(true);
    expect(h.length).toBe(32);
  });

  it("base url segura por entorno", () => {
    expect(getVigilaPublicBaseUrl({ VIGILA_PUBLIC_BASE_URL: "https://nartalis.com" } as unknown as NodeJS.ProcessEnv)).toBe("https://nartalis.com");
    expect(getVigilaPublicBaseUrl({ VIGILA_PUBLIC_BASE_URL: "http://localhost:3011" } as unknown as NodeJS.ProcessEnv)).toBe("http://localhost:3011");
    expect(getVigilaPublicBaseUrl({ VIGILA_PUBLIC_BASE_URL: "http://evil.com" } as unknown as NodeJS.ProcessEnv)).toBeNull();
    expect(getVigilaPublicBaseUrl({ VIGILA_PUBLIC_BASE_URL: "https://nartalis.com/path" } as unknown as NodeJS.ProcessEnv)).toBeNull();
  });

  it("construye URL de acción con token", () => {
    const url = buildVigilaActionUrl("https://nartalis.com", "/vigila/confirmar", "abc");
    expect(url).toBe("https://nartalis.com/vigila/confirmar?token=abc");
  });

  it("baseline freshness: rechaza stale/viejo/no ok", () => {
    const now = 1_000_000;
    expect(isBaselineFresh(now - 60_000, false, true, now)).toBe(true);
    expect(isBaselineFresh(now - 16 * 60_000, false, true, now)).toBe(false);
    expect(isBaselineFresh(now - 60_000, true, true, now)).toBe(false);
    expect(isBaselineFresh(now - 60_000, false, false, now)).toBe(false);
  });

  it("rate limit en memoria", () => {
    const a = checkRateLimit("k", 2, 1000, 0);
    const b = checkRateLimit("k", 2, 1000, 1);
    const c = checkRateLimit("k", 2, 1000, 2);
    expect(a.allowed).toBe(true);
    expect(b.allowed).toBe(true);
    expect(c.allowed).toBe(false);
  });

  it("incluye rate limit para baja total por IP", () => {
    expect(VIGILA_RATE_LIMITS.unsubscribeAllIp).toEqual({ limit: 10, windowMs: 10 * 60 * 1000 });
  });

  it("incluye rate limits manage", () => {
    expect(VIGILA_RATE_LIMITS.manageIp.limit).toBe(30);
    expect(VIGILA_RATE_LIMITS.manageSubscribeIp.limit).toBe(10);
  });

  it("manage url y expiracion 30 dias", () => {
    const url = buildVigilaManageUrl("https://nartalis.com", "abc");
    expect(url).toBe("https://nartalis.com/vigila/mis-avisos?token=abc");
    const now = new Date("2026-01-01T00:00:00Z");
    expect(getManageTokenExpiresAt(now).toISOString()).toBe("2026-04-01T00:00:00.000Z");
    expect(isManageTokenExpired("2026-03-01T00:00:00Z", now)).toBe(false);
    expect(isManageTokenExpired("2025-12-31T00:00:00Z", now)).toBe(true);
  });

  it("valida manage subscribe sin email", () => {
    const ok = validateManageSubscribeRequest({ cn: "712729", nregistro: "51347", consent: true } as unknown as Parameters<typeof validateManageSubscribeRequest>[0]);
    expect(ok.ok).toBe(true);
    const bad = validateManageSubscribeRequest({ cn: "712729", nregistro: "51347", consent: false } as unknown as Parameters<typeof validateManageSubscribeRequest>[0]);
    expect(bad.ok).toBe(false);
  });

  it("enmascara email", () => {
    expect(maskEmailForDisplay("persona@example.com")).toBe("p***@e***.com");
    expect(maskEmailForDisplay("a@b.io")).toBe("*@*.io");
  });
});

describe("vigila-alert 4B gates", () => {
  it("parsea allowlist normalizada y dedupe", async () => {
    const { parseVigilaAlertTestAllowlist } = await import("../vigila-subscription");
    expect(parseVigilaAlertTestAllowlist({ VIGILA_ALERT_TEST_TO: " A@B.com, a@b.com; C@D.com " } as unknown as NodeJS.ProcessEnv)).toEqual(["a@b.com", "c@d.com"]);
    expect(parseVigilaAlertTestAllowlist({} as NodeJS.ProcessEnv)).toEqual([]);
  });

  it("bloquea entorno no local y permite local dev", async () => {
    const { canRunVigilaAlertDrainInEnvironment } = await import("../vigila-subscription");
    expect(canRunVigilaAlertDrainInEnvironment({ NODE_ENV: "development" } as unknown as NodeJS.ProcessEnv)).toBe(true);
    expect(canRunVigilaAlertDrainInEnvironment({ NODE_ENV: "development", VERCEL_ENV: "preview" } as unknown as NodeJS.ProcessEnv)).toBe(false);
    expect(canRunVigilaAlertDrainInEnvironment({ NODE_ENV: "production" } as unknown as NodeJS.ProcessEnv)).toBe(false);
  });

  it("base URL alerta solo localhost:3011 en test mode local", async () => {
    const { getVigilaAlertBaseUrl } = await import("../vigila-subscription");
    const local = { NODE_ENV: "development", VIGILA_ALERT_TEST_MODE: "1", VIGILA_PUBLIC_BASE_URL: "http://localhost:3011" } as unknown as NodeJS.ProcessEnv;
    expect(getVigilaAlertBaseUrl(local)).toBe("http://localhost:3011");
    expect(getVigilaAlertBaseUrl({ ...local, VIGILA_ALERT_TEST_MODE: "0" } as unknown as NodeJS.ProcessEnv)).toBeNull();
    expect(getVigilaAlertBaseUrl({ ...local, VIGILA_PUBLIC_BASE_URL: "https://nartalis.com" } as unknown as NodeJS.ProcessEnv)).toBeNull();
    expect(getVigilaAlertBaseUrl({ ...local, VERCEL_ENV: "preview" } as unknown as NodeJS.ProcessEnv)).toBeNull();
  });
});
