import { describe, expect, it, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("../../../../../../lib/vigila-subscription-db", () => ({
  getConfirmedSubscriberForManageLink: vi.fn(),
  createManageTokenForSubscriber: vi.fn(),
}));
vi.mock("../../../../../../lib/vigila-mailer", () => ({
  sendVigilaEmail: vi.fn(),
}));
import { getConfirmedSubscriberForManageLink, createManageTokenForSubscriber } from "../../../../../../lib/vigila-subscription-db";
import { sendVigilaEmail } from "../../../../../../lib/vigila-mailer";
import { POST } from "../route";
import { _resetRateLimitForTests } from "../../../../../../lib/vigila-subscription";

const mockedGet = vi.mocked(getConfirmedSubscriberForManageLink);
const mockedCreate = vi.mocked(createManageTokenForSubscriber);
const mockedSend = vi.mocked(sendVigilaEmail);

function req(body: unknown, ip = "1.1.1.1") {
  return new NextRequest("http://localhost/api/vigila/manage/request-link", {
    method: "POST",
    headers: { "content-type": "application/json", "x-real-ip": ip },
    body: JSON.stringify(body),
  });
}

describe("POST /api/vigila/manage/request-link", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _resetRateLimitForTests();
    process.env.NODE_ENV = "development";
    process.env.VIGILA_EMAIL_SEND_ENABLED = "1";
    process.env.VIGILA_PUBLIC_BASE_URL = "http://localhost:3011";
    process.env.EMAIL_FROM_VIGILA = "Nartalis <avisos@nartalis.com>";
    process.env.RESEND_API_KEY = "test";
  });

  it("rechaza correo invalido", async () => {
    const r = await POST(req({ email: "bad" }));
    expect(r.status).toBe(400);
  });

  it("honeypot devuelve generico sin consulta", async () => {
    const r = await POST(req({ email: "a@b.com", website: "spam" }));
    expect(r.status).toBe(200);
    expect(mockedGet).not.toHaveBeenCalled();
    expect(mockedSend).not.toHaveBeenCalled();
  });

  it("si no existe/confirmado responde generico y no envia", async () => {
    mockedGet.mockResolvedValue(null);
    const r = await POST(req({ email: "a@b.com" }));
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body.message).toContain("Si el correo tiene avisos");
    expect(mockedSend).not.toHaveBeenCalled();
  });

  it("si suscriptor confirmado crea token y envia enlace", async () => {
    mockedGet.mockResolvedValue({ subscriberId: "sub-1" });
    mockedCreate.mockResolvedValue({ token: "manage-token", tokenId: "mt1", expiresAt: new Date("2026-04-01T00:00:00Z") } as never);
    mockedSend.mockResolvedValue({ ok: true, id: "x" });
    const r = await POST(req({ email: "a@b.com" }));
    expect(r.status).toBe(200);
    expect(mockedCreate).toHaveBeenCalledWith("sub-1");
    expect(mockedSend).toHaveBeenCalledOnce();
    const args = mockedSend.mock.calls[0]?.[0] as { to: string; content: { subject: string; html: string; text: string } };
    expect(args.to).toBe("a@b.com");
    expect(args.content.subject).toContain("enlace para gestionar tus avisos");
    expect(args.content.html).toContain("/vigila/mis-avisos?token=manage-token");
    expect(args.content.html).not.toContain("CN:");
  });
});
