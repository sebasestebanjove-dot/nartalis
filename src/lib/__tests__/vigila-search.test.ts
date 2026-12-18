import { describe, expect, it, vi } from "vitest";
import { isNumericCnQuery, normalizeVigilaSearchQuery, searchVigila } from "../vigila-search";

describe("vigila-search", () => {
  it("normaliza y valida consulta", async () => {
    expect(normalizeVigilaSearchQuery("  aspirina  ")).toBe("aspirina");
    const bad = await searchVigila("ab");
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.status).toBe(400);
  });

  it("detecta CN numérico", () => {
    expect(isNumericCnQuery("712729")).toBe(true);
    expect(isNumericCnQuery("123")).toBe(false);
    expect(isNumericCnQuery("aspirina")).toBe(false);
  });

  it("mapea, deduplica y limita resultados por nombre", async () => {
    const fetcher = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        resultados: [
          { nregistro: "1", nombre: "Aspirina 500 mg", labtitular: "Lab A" },
          { nregistro: "1", nombre: "Aspirina duplicada", labtitular: "Lab A" },
          ...Array.from({ length: 12 }, (_, i) => ({ nregistro: String(i + 2), nombre: `Med ${i + 2}`, labtitular: "Lab" })),
        ],
      }),
    })) as any;
    const res = await searchVigila("aspirina", fetcher);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.mode).toBe("name");
      expect(res.results).toHaveLength(10);
      expect(res.results[0]).toEqual({ nregistro: "1", nombre: "Aspirina 500 mg", laboratorio: "Lab A" });
      expect(fetcher).toHaveBeenCalledWith(expect.stringContaining("nombre=aspirina"), expect.anything());
    }
  });

  it("devuelve vacío cuando CIMA no trae resultados", async () => {
    const fetcher = vi.fn(async () => ({ ok: true, json: async () => ({ resultados: [] }) })) as any;
    const res = await searchVigila("zzzznoexiste", fetcher);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.results).toEqual([]);
  });

  it("maneja error CIMA de forma degradada", async () => {
    const fetcher = vi.fn(async () => ({ ok: false, status: 500 })) as any;
    const res = await searchVigila("aspirina", fetcher);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(502);
      expect(res.error).toContain("CIMA");
    }
  });

  it("resuelve CN numérico por CIMA cn= y devuelve nregistro+cn", async () => {
    const fetcher = vi.fn(async () => ({
      ok: true,
      json: async () => ({ resultados: [{ nregistro: "51347", nombre: "ASPIRINA C", labtitular: "BAYER" }] }),
    })) as any;
    const res = await searchVigila("712729", fetcher);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.mode).toBe("cn");
      expect(res.results[0]).toEqual({ nregistro: "51347", nombre: "ASPIRINA C", laboratorio: "BAYER", cn: "712729" });
      expect(fetcher).toHaveBeenCalledWith(expect.stringContaining("cn=712729"), expect.anything());
    }
  });
});
