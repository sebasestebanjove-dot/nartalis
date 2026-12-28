import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";

vi.mock("@/lib/auth", () => ({
  getNartalisSession: vi.fn(),
}));

import { getNartalisSession } from "@/lib/auth";
import { isVigilaPreviewAdminEnabled, isVigilaPreviewAdminLinkVisible, requireAdmin, requireAdminOrVigilaPreview } from "../admin";

const mockedGetSession = vi.mocked(getNartalisSession);
const envBackup = { ...process.env };

describe("admin preview bypass", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...envBackup };
    delete process.env.VERCEL_ENV;
    delete process.env.NEXT_PUBLIC_VIGILA_PREVIEW_ADMIN;
  });
  afterEach(() => {
    process.env = { ...envBackup };
  });

  it("requireAdmin() en Preview+flag sin sesi?n sigue denegando (sin bypass global)", async () => {
    process.env.VERCEL_ENV = "preview";
    process.env.NEXT_PUBLIC_VIGILA_PREVIEW_ADMIN = "1";
    mockedGetSession.mockResolvedValue(null);
    const r = await requireAdmin();
    expect(r).toEqual({ ok: false, reason: "no_session" });
  });

  it("requireAdminOrVigilaPreview() en Preview+flag permite sin sesi?n", async () => {
    process.env.VERCEL_ENV = "preview";
    process.env.NEXT_PUBLIC_VIGILA_PREVIEW_ADMIN = "1";
    mockedGetSession.mockResolvedValue(null);
    const r = await requireAdminOrVigilaPreview();
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.user.role).toBe("ADMIN");
    expect(mockedGetSession).not.toHaveBeenCalled();
  });

  it("requireAdminOrVigilaPreview() en Production+flag deniega sin ADMIN", async () => {
    process.env.VERCEL_ENV = "production";
    process.env.NEXT_PUBLIC_VIGILA_PREVIEW_ADMIN = "1";
    mockedGetSession.mockResolvedValue(null);
    const r = await requireAdminOrVigilaPreview();
    expect(r).toEqual({ ok: false, reason: "no_session" });
  });

  it("requireAdminOrVigilaPreview() en Preview sin flag deniega", async () => {
    process.env.VERCEL_ENV = "preview";
    delete process.env.NEXT_PUBLIC_VIGILA_PREVIEW_ADMIN;
    mockedGetSession.mockResolvedValue(null);
    const r = await requireAdminOrVigilaPreview();
    expect(r).toEqual({ ok: false, reason: "no_session" });
  });

  it("flag sola no habilita bypass (sin VERCEL_ENV=preview)", () => {
    process.env.NEXT_PUBLIC_VIGILA_PREVIEW_ADMIN = "1";
    delete process.env.VERCEL_ENV;
    expect(isVigilaPreviewAdminEnabled(process.env)).toBe(false);
  });

  it("enlace Admin visible solo con flag", () => {
    expect(isVigilaPreviewAdminLinkVisible({ NEXT_PUBLIC_VIGILA_PREVIEW_ADMIN: "1" } as NodeJS.ProcessEnv)).toBe(true);
    expect(isVigilaPreviewAdminLinkVisible({} as NodeJS.ProcessEnv)).toBe(false);
    expect(isVigilaPreviewAdminLinkVisible({ NEXT_PUBLIC_VIGILA_PREVIEW_ADMIN: "0" } as NodeJS.ProcessEnv)).toBe(false);
  });
});
