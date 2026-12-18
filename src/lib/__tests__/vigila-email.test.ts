import { describe, expect, it } from "vitest";
import { buildVigilaConfirmEmail, buildVigilaUnsubscribeEmail } from "../vigila-email";
import { VIGILA_CONSENT_TEXT } from "../vigila-subscription";

describe("vigila-email", () => {
  it("construye plantilla Nartalis con datos y cabeceras", () => {
    const out = buildVigilaConfirmEmail({
      confirmUrl: "https://nartalis.com/vigila/confirmar?token=abc",
      unsubscribeUrl: "https://nartalis.com/vigila/baja?token=def",
      medName: "Nolotil",
      presentationName: "Nolotil 575 mg cápsulas",
      cn: "712729",
      labName: "Boehringer",
    });
    expect(out.subject).toContain("Nartalis");
    expect(out.html).toContain("Nolotil 575 mg cápsulas");
    expect(out.html).toContain("CN:</strong> 712729");
    expect(out.html).toContain("No garantiza stock en farmacia");
    expect(out.html).not.toContain("Contrial");
    expect(out.headers["List-Unsubscribe"]).toContain("/vigila/baja?token=def");
    expect(out.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(out.text).toContain("Darme de baja");
    expect(out.html).toContain(VIGILA_CONSENT_TEXT);
    expect(out.text).toContain(VIGILA_CONSENT_TEXT);
    expect(out.html).toContain("esta presentación. Puedo darme de baja");
    expect(out.text).toContain("esta presentación. Puedo darme de baja");
    expect(out.html).not.toMatch(/[\u00C3\u00C2\uFFFD]/);
    expect(out.text).not.toMatch(/[\u00C3\u00C2\uFFFD]/);
  });

  it("construye correo de baja efectiva sin token ni mojibake", () => {
    const out = buildVigilaUnsubscribeEmail({
      medName: "Nolotil",
      presentationName: "Nolotil 575 mg cápsulas",
      cn: "712729",
      labName: "Boehringer",
      unsubscribedAt: "2026-12-18T10:00:00.000Z",
      vigilaUrl: "https://nartalis.com/vigila",
    });
    expect(out.subject).toBe("Baja confirmada de tu aviso en Nartalis");
    expect(out.html).toContain("Tu baja ha sido efectiva");
    expect(out.html).toContain("Nolotil 575 mg cápsulas");
    expect(out.html).toContain("CN:</strong> 712729");
    expect(out.html).toContain("Boehringer");
    expect(out.html).toContain("https://nartalis.com/vigila");
    expect(out.html).not.toContain("token=");
    expect(out.html).not.toContain("List-Unsubscribe");
    expect(out.text).toContain("Ya no recibirás avisos por correo");
    expect(out.text).toContain("CN: 712729");
    expect(out.headers).toEqual({});
    expect(out.html).not.toMatch(/[\u00C3\u00C2\uFFFD]/);
    expect(out.text).not.toMatch(/[\u00C3\u00C2\uFFFD]/);
  });
});

