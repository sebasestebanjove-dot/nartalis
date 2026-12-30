import { describe, expect, it } from "vitest";
import { buildVigilaAlertEmail, buildVigilaConfirmEmail, buildVigilaUnsubscribeAllEmail, buildVigilaUnsubscribeEmail } from "../vigila-email";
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
    expect(out.subject).toBe("Confirma tu aviso de suministro en Nartalis");
    expect(out.html).toContain("Has pedido recibir un aviso si cambia el estado oficial de suministro AEMPS/CIMA de esta presentación.");
    expect(out.html).toContain("<strong>Presentación:</strong> Nolotil 575 mg cápsulas<br>");
    expect(out.html).toContain("<strong>CN:</strong> 712729");
    expect(out.html).toContain("Si el botón no funciona, copia y pega este enlace en tu navegador:<br>");
    expect(out.html).toContain("Te avisaremos solo si cambia el estado oficial de suministro AEMPS/CIMA de esta presentación. No garantiza stock en farmacia ni recomienda sustituciones.");
    expect(out.html).toContain("Si no has solicitado este aviso, puedes ignorar este correo o darte de baja aquí:");
    expect(out.html).toContain(VIGILA_CONSENT_TEXT);
    expect(out.headers["List-Unsubscribe"]).toBe("<https://nartalis.com/vigila/baja?token=def>");
    expect(out.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(out.html).toContain("/vigila/baja-total?token=def");
    expect(out.html).toContain("Darte de baja de todos los avisos de este correo");
    expect(out.text).toContain("Darte de baja de todos los avisos de este correo: https://nartalis.com/vigila/baja-total?token=def");
    expect(out.text).toContain("Presentación: Nolotil 575 mg cápsulas");
    expect(out.text).toContain("CN: 712729");
    expect(out.text).toContain("Has pedido recibir un aviso si cambia el estado oficial de suministro AEMPS/CIMA de esta presentación.");
    expect(out.text).toContain("Te avisaremos solo si cambia el estado oficial de suministro AEMPS/CIMA de esta presentación. No garantiza stock en farmacia ni recomienda sustituciones.");
    expect(out.text).toContain("Darme de baja en Nartalis-Vigila: https://nartalis.com/vigila/baja?token=def");
    expect(out.text).toContain(VIGILA_CONSENT_TEXT);
  });

  it("construye correo de baja efectiva con texto exacto", () => {
    const out = buildVigilaUnsubscribeEmail({
      medName: "Nolotil",
      presentationName: "Nolotil 575 mg cápsulas",
      cn: "712729",
      labName: "Boehringer",
      unsubscribedAt: "2026-12-18T10:00:00.000Z",
      vigilaUrl: "https://nartalis.com/vigila",
    });
    expect(out.subject).toBe("Baja confirmada de tu aviso en Nartalis");
    expect(out.html).toContain("Tu baja ha sido efectiva. Ya no recibirás avisos por correo sobre cambios de suministro de esta presentación.");
    expect(out.html).toContain("<strong>Presentación:</strong> Nolotil 575 mg cápsulas<br>");
    expect(out.html).toContain("<strong>CN:</strong> 712729");
    expect(out.html).toContain("<strong>Laboratorio:</strong> Boehringer<br>");
    expect(out.html).toContain("Si quieres volver a activar un aviso para esta u otra presentación, puedes hacerlo desde Nartalis-Vigila.");
    expect(out.html).toContain("https://nartalis.com/vigila");
    expect(out.html).not.toContain("token=");
    expect(out.text).toContain("Tu baja ha sido efectiva. Ya no recibirás avisos por correo sobre cambios de suministro de esta presentación.");
    expect(out.text).toContain("Presentación: Nolotil 575 mg cápsulas");
    expect(out.text).toContain("CN: 712729");
    expect(out.text).toContain("Laboratorio: Boehringer");
    expect(out.headers).toEqual({});
  });
});

  it("construye correo de baja total sin token y con contacto de privacidad", () => {
    const out = buildVigilaUnsubscribeAllEmail({
      unsubscribedAt: "2026-12-18T10:00:00.000Z",
      vigilaUrl: "https://nartalis.com/vigila",
    });
    expect(out.subject).toBe("Baja total confirmada de tus avisos en Nartalis-Vigila");
    expect(out.html).toContain("Se han dado de baja todos los avisos en Nartalis-Vigila asociados a este correo.");
    expect(out.html).toContain("privacidad@nartalis.com");
    expect(out.html).toContain("https://nartalis.com/vigila");
    expect(out.html).not.toContain("token=");
    expect(out.text).toContain("Contacto de privacidad: privacidad@nartalis.com");
    expect(out.text).not.toContain("token=");
    expect(out.headers).toEqual({});
  });

describe("vigila-alert-email 4B", () => {
  const base = {
    medName: "Nolotil",
    presentationName: "Nolotil 575 mg cápsulas",
    cn: "712729",
    labName: "Boehringer",
    previousStatusLabel: "Sin problema activo conocido",
    currentStatusLabel: "Problema activo de suministro",
    expectedStart: "01/01/2026",
    expectedEnd: "02/01/2026",
    observation: "Incidencia de fabricación",
    lastCheckedAt: "2026-12-18T10:00:00.000Z",
    vigilaUrl: "http://localhost:3011/vigila",
    unsubscribeUrl: "http://localhost:3011/vigila/baja?token=abc",
  } as const;

  it("problem_appeared: asunto y texto exacto en HTML y texto", () => {
    const out = buildVigilaAlertEmail({ ...base, eventType: "problem_appeared" });
    expect(out.subject).toBe("Cambio en suministro AEMPS/CIMA: problema activo (Nartalis)");
    expect(out.html).toContain("Hemos detectado un problema activo de suministro comunicado por AEMPS/CIMA para esta presentación.");
    expect(out.html).toContain("<strong>Presentación:</strong> Nolotil 575 mg cápsulas<br>");
    expect(out.html).toContain("<strong>CN:</strong> 712729");
    expect(out.html).toContain("<strong>Observación:</strong> Incidencia de fabricación<br>");
    expect(out.html).toContain("<strong>Última comprobación:</strong> ");
    expect(out.html).toContain(" (hora peninsular)");
    expect(out.html).toContain("Este aviso es informativo y se basa en datos oficiales de AEMPS/CIMA. No garantiza stock en farmacia ni recomienda sustituciones. Consulta con tu farmacéutico o profesional sanitario.");
    expect(out.html).toContain("Si ya no quieres recibir este aviso, puedes darte de baja aquí:");
    expect(out.text).toContain("Cambio en suministro AEMPS/CIMA: problema activo (Nartalis)");
    expect(out.text).toContain("Hemos detectado un problema activo de suministro comunicado por AEMPS/CIMA para esta presentación.");
    expect(out.text).toContain("Presentación: Nolotil 575 mg cápsulas");
    expect(out.text).toContain("Observación: Incidencia de fabricación");
    expect(out.text).toContain("Última comprobación: ");
    expect(out.text).toContain("Este aviso es informativo y se basa en datos oficiales de AEMPS/CIMA. No garantiza stock en farmacia ni recomienda sustituciones. Consulta con tu farmacéutico o profesional sanitario.");
    expect(out.text).toContain("Darme de baja en Nartalis-Vigila: http://localhost:3011/vigila/baja?token=abc");
    expect(out.text).toContain("Darte de baja de todos los avisos de este correo: http://localhost:3011/vigila/baja-total?token=abc");
    expect(out.html).toContain("/vigila/baja-total?token=abc");
    expect(out.html).toContain("Darte de baja de todos los avisos de este correo");
    expect(out.headers["List-Unsubscribe"]).toBe("<http://localhost:3011/vigila/baja?token=abc>");
    expect(out.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
  });

  it("problem_changed: asunto y texto exacto en HTML y texto", () => {
    const out = buildVigilaAlertEmail({ ...base, eventType: "problem_changed", previousStatusLabel: "Problema activo de suministro", currentStatusLabel: "Problema activo de suministro" });
    expect(out.subject).toBe("Cambio en suministro AEMPS/CIMA: actualización del problema (Nartalis)");
    expect(out.html).toContain("Hemos detectado un cambio en el problema de suministro comunicado por AEMPS/CIMA para esta presentación.");
    expect(out.html).toContain("<strong>Presentación:</strong> Nolotil 575 mg cápsulas<br>");
    expect(out.html).toContain("<strong>Observación:</strong> Incidencia de fabricación<br>");
    expect(out.html).toContain("<strong>Última comprobación:</strong> ");
    expect(out.html).toContain("Consulta con tu farmacéutico o profesional sanitario.");
    expect(out.text).toContain("Cambio en suministro AEMPS/CIMA: actualización del problema (Nartalis)");
    expect(out.text).toContain("Hemos detectado un cambio en el problema de suministro comunicado por AEMPS/CIMA para esta presentación.");
    expect(out.text).toContain("Presentación: Nolotil 575 mg cápsulas");
    expect(out.text).toContain("Observación: Incidencia de fabricación");
    expect(out.text).toContain("Última comprobación: ");
  });

  it("problem_resolved: asunto y texto exacto en HTML y texto", () => {
    const out = buildVigilaAlertEmail({ ...base, eventType: "problem_resolved", previousStatusLabel: "Problema activo de suministro", currentStatusLabel: "Sin problema activo conocido", observation: null });
    expect(out.subject).toBe("Cambio en suministro AEMPS/CIMA: problema resuelto (Nartalis)");
    expect(out.html).toContain("La AEMPS/CIMA ya no comunica un problema activo de suministro para esta presentación.");
    expect(out.html).toContain("<strong>Presentación:</strong> Nolotil 575 mg cápsulas<br>");
    expect(out.html).toContain("<strong>Observación:</strong> Sin observación comunicada<br>");
    expect(out.html).toContain("<strong>Última comprobación:</strong> ");
    expect(out.html).toContain("Si ya no quieres recibir este aviso, puedes darte de baja aquí:");
    expect(out.text).toContain("Cambio en suministro AEMPS/CIMA: problema resuelto (Nartalis)");
    expect(out.text).toContain("La AEMPS/CIMA ya no comunica un problema activo de suministro para esta presentación.");
    expect(out.text).toContain("Presentación: Nolotil 575 mg cápsulas");
    expect(out.text).toContain("Observación: Sin observación comunicada");
    expect(out.text).toContain("Última comprobación: ");
    expect(out.text).toContain("Darme de baja en Nartalis-Vigila: http://localhost:3011/vigila/baja?token=abc");
  });

  it("baseline_catchup: asunto y texto exacto en HTML y texto", () => {
    const out = buildVigilaAlertEmail({ ...base, eventType: "baseline_catchup", previousStatusLabel: "Sin problema activo conocido", currentStatusLabel: "Problema activo de suministro" });
    expect(out.subject).toBe("Aviso de suministro AEMPS/CIMA: problema activo (Nartalis)");
    expect(out.html).toContain("La AEMPS/CIMA comunica actualmente un problema activo de suministro para esta presentación.");
    expect(out.html).toContain("<strong>Presentación:</strong> Nolotil 575 mg cápsulas<br>");
    expect(out.html).toContain("<strong>Observación:</strong> Incidencia de fabricación<br>");
    expect(out.html).toContain("<strong>Última comprobación:</strong> ");
    expect(out.html).toContain("Consulta con tu farmacéutico o profesional sanitario.");
    expect(out.text).toContain("Aviso de suministro AEMPS/CIMA: problema activo (Nartalis)");
    expect(out.text).toContain("La AEMPS/CIMA comunica actualmente un problema activo de suministro para esta presentación.");
    expect(out.text).toContain("Presentación: Nolotil 575 mg cápsulas");
    expect(out.text).toContain("Observación: Incidencia de fabricación");
    expect(out.text).toContain("Última comprobación: ");
  });
});
