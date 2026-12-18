import { describe, expect, it } from "vitest";
import { getVigilaSupplyState, type VigilaSupplyState } from "../vigila-cn";

describe("vigila-status", () => {
  it("mapea problema activo", () => {
    const state = getVigilaSupplyState({ ok: true, stale: false, syncedAt: "2026-01-01T00:00:00.000Z", problems: [{ cn: "123456" }] });
    expect(state.kind).toBe("problem");
  });

  it("mapea sin incidencia activa conocida cuando respuesta ok y sin problemas", () => {
    const state = getVigilaSupplyState({ ok: true, stale: false, syncedAt: "2026-01-01T00:00:00.000Z", problems: [] });
    expect(state.kind).toBe("clear");
  });

  it("mapea stale como aviso de actualizacion pendiente", () => {
    const state = getVigilaSupplyState({ ok: true, stale: true, syncedAt: "2026-01-01T00:00:00.000Z", problems: [] });
    expect(state.kind).toBe("stale");
  });

  it("mapea error/no comprobable sin afirmar sin problemas", () => {
    const unavailable = getVigilaSupplyState({ ok: false, stale: false, syncedAt: null, problems: [] });
    const network = getVigilaSupplyState(null);
    expect(unavailable.kind).toBe("unknown");
    expect(network.kind).toBe("unknown");
    expect(unavailable.label.toLowerCase()).not.toContain("sin problemas");
  });
});
