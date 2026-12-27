import { describe, expect, it } from "vitest";
import { shouldEmitSearchExecutedMetric } from "../../../lib/vigila-metrics";

describe("VigilaShell search metric window", () => {
  it("misma consulta <2s no emite, >=2s emite, distinta emite", () => {
    const a = shouldEmitSearchExecutedMetric({ query: "ibuprofeno", nowMs: 1000, previous: null });
    expect(a.emit).toBe(true);
    const b = shouldEmitSearchExecutedMetric({ query: "ibuprofeno", nowMs: 2999, previous: a.next });
    expect(b.emit).toBe(false);
    const c = shouldEmitSearchExecutedMetric({ query: "ibuprofeno", nowMs: 3000, previous: a.next });
    expect(c.emit).toBe(true);
    const d = shouldEmitSearchExecutedMetric({ query: "paracetamol", nowMs: 3100, previous: c.next });
    expect(d.emit).toBe(true);
  });
});

