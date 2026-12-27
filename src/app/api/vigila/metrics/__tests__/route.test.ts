import { describe, expect, it, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("../../../../../lib/vigila-metrics", async () => {
  const actual = await vi.importActual<typeof import("../../../../../lib/vigila-metrics")>("../../../../../lib/vigila-metrics");
  return { ...actual, incrementVigilaMetric: vi.fn() };
});

import { POST } from "../route";
import { incrementVigilaMetric } from "../../../../../lib/vigila-metrics";
import { _resetRateLimitForTests } from "../../../../../lib/vigila-subscription";

const mockedIncrement = vi.mocked(incrementVigilaMetric);

function req(body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest("http://localhost/api/vigila/metrics", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost", ...headers },
    body: JSON.stringify(body),
  });
}

describe("POST /api/vigila/metrics", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _resetRateLimitForTests();
    process.env.NEXT_PUBLIC_VIGILA_METRICS_ORIGIN_ALLOWLIST = "farmacia-001";
    delete process.env.VIGILA_METRICS_ORIGIN_ALLOWLIST;
    process.env.VIGILA_PUBLIC_BASE_URL = "http://localhost:3011";
  });

  it("cuenta page_view válido", async () => {
    const r = await POST(req({ eventName: "page_view", page: "/", origin: "farmacia-001" }));
    expect(r.status).toBe(204);
    expect(mockedIncrement).toHaveBeenCalledWith({ eventName: "page_view", page: "/", originCode: "farmacia-001", cn: "" });
  });

  it("normaliza origen no permitido a invalido sin guardar bruto", async () => {
    const r = await POST(req({ eventName: "search_executed", origin: "malicioso@x" }));
    expect(r.status).toBe(204);
    expect(mockedIncrement).toHaveBeenCalledWith({ eventName: "search_executed", page: "", originCode: "invalido", cn: "" });
  });

  it("rechaza payload con PII/campos extra y no cuenta", async () => {
    const r = await POST(req({ eventName: "search_executed", query: "ibuprofeno" }));
    expect(r.status).toBe(204);
    expect(mockedIncrement).not.toHaveBeenCalled();
  });

  it("rechaza CN inválido en cn_selected", async () => {
    const r = await POST(req({ eventName: "cn_selected", cn: "abc" }));
    expect(r.status).toBe(204);
    expect(mockedIncrement).not.toHaveBeenCalled();
  });

  it("rechaza origen cross-site y no cuenta", async () => {
    const r = await POST(req({ eventName: "page_view", page: "/vigila" }, { origin: "https://evil.example" }));
    expect(r.status).toBe(204);
    expect(mockedIncrement).not.toHaveBeenCalled();
  });
});
