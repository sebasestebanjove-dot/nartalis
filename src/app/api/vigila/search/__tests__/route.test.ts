import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/vigila-search", () => ({
  searchVigila: vi.fn(),
}));

import { searchVigila } from "@/lib/vigila-search";
import { GET } from "../route";

const mocked = vi.mocked(searchVigila);
const req = (url: string) => new NextRequest(url);

describe("GET /api/vigila/search", () => {
  beforeEach(() => vi.clearAllMocks());

  it("devuelve 400 cuando q es inválida", async () => {
    mocked.mockResolvedValue({ ok: false, status: 400, error: "Introduce al menos 3 caracteres" });
    const r = await GET(req("http://localhost/api/vigila/search?q=ab"));
    expect(r.status).toBe(400);
    const body = await r.json();
    expect(body.ok).toBe(false);
  });

  it("devuelve resultados por nombre", async () => {
    mocked.mockResolvedValue({ ok: true, q: "aspirina", mode: "name", results: [{ nregistro: "51347", nombre: "ASPIRINA", laboratorio: "BAYER" }] });
    const r = await GET(req("http://localhost/api/vigila/search?q=aspirina"));
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body.ok).toBe(true);
    expect(body.results[0].nregistro).toBe("51347");
  });

  it("devuelve error degradado CIMA", async () => {
    mocked.mockResolvedValue({ ok: false, status: 502, error: "No se pudo consultar CIMA en este momento. Inténtalo de nuevo." });
    const r = await GET(req("http://localhost/api/vigila/search?q=aspirina"));
    expect(r.status).toBe(502);
    const body = await r.json();
    expect(body.ok).toBe(false);
  });
});
