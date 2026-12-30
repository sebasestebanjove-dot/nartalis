import { VIGILA_CONSENT_TEXT } from "./vigila-subscription";

export type VigilaEmailContent = {
  subject: string;
  html: string;
  text: string;
  headers: Record<string, string>;
};

export type AlreadyActiveEmailInput = {
  medName: string;
  presentationName: string;
  cn: string;
  labName?: string | null;
  vigilaUrl: string;
  manageUrl?: string;
};

export type ConfirmEmailInput = {
  confirmUrl: string;
  unsubscribeUrl: string;
  unsubscribeAllUrl?: string;
  manageUrl?: string | null;
  medName: string;
  presentationName: string;
  cn: string;
  labName?: string | null;
};

export type UnsubscribeEmailInput = {
  medName: string;
  presentationName: string;
  cn: string;
  labName?: string | null;
  unsubscribedAt: string;
  vigilaUrl: string;
  manageUrl?: string | null;
};

export type AlertEmailInput = {
  eventType: "problem_appeared" | "problem_changed" | "problem_resolved" | "baseline_catchup";
  medName: string;
  presentationName: string;
  cn: string;
  labName?: string | null;
  previousStatusLabel: string;
  currentStatusLabel: string;
  expectedStart?: string | null;
  expectedEnd?: string | null;
  observation?: string | null;
  lastCheckedAt: string;
  vigilaUrl: string;
  unsubscribeUrl: string;
  unsubscribeAllUrl?: string;
  manageUrl?: string | null;
};

export type UnsubscribeAllEmailInput = {
  unsubscribedAt: string;
  vigilaUrl: string;
  manageUrl?: string;
};

export type ManageLinkEmailInput = {
  manageUrl: string;
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildVigilaConfirmEmail(input: ConfirmEmailInput): VigilaEmailContent {
  const med = escapeHtml(input.medName);
  const pres = escapeHtml(input.presentationName);
  const cn = escapeHtml(input.cn);
  const lab = input.labName ? escapeHtml(input.labName) : "";
  const confirmUrl = escapeHtml(input.confirmUrl);
  const unsubscribeUrl = escapeHtml(input.unsubscribeUrl);
  const unsubscribeAllUrlRaw = input.unsubscribeAllUrl || deriveUnsubscribeAllUrl(input.unsubscribeUrl);
  const unsubscribeAllUrl = unsubscribeAllUrlRaw ? escapeHtml(unsubscribeAllUrlRaw) : "";
  const manageUrl = input.manageUrl ? escapeHtml(input.manageUrl) : "";
  const subject = "Confirma tu aviso de suministro en Nartalis";
  const preheader = "Confirma tu correo para recibir avisos solo si cambia el estado oficial de suministro AEMPS/CIMA.";

  const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="x-apple-disable-message-reformatting">
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#F6FAF9;color:#1F2937;font-family:Arial,Helvetica,sans-serif;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6FAF9;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;background:#FFFFFF;border:1px solid #DCEAE7;border-radius:16px;padding:24px;">
        <tr><td style="font-size:14px;font-weight:700;color:#0F766E;padding-bottom:8px;">Nartalis</td></tr>
        <tr><td style="font-size:24px;line-height:1.3;font-weight:700;color:#134E4A;padding-bottom:12px;">Confirma tu aviso de suministro</td></tr>
        <tr><td style="font-size:15px;line-height:1.7;color:#374151;padding-bottom:16px;">
          Has pedido recibir un aviso si cambia el estado oficial de suministro AEMPS/CIMA de esta presentación.
        </td></tr>
        <tr><td style="padding:14px 16px;background:#F7FBFA;border:1px solid #DCEAE7;border-radius:12px;font-size:14px;line-height:1.7;color:#1F2937;">
          <strong>Medicamento:</strong> ${med}<br>
          <strong>Presentación:</strong> ${pres}<br>
          <strong>CN:</strong> ${cn}${lab ? `<br><strong>Laboratorio:</strong> ${lab}` : ""}
        </td></tr>
        <tr><td style="padding:20px 0 10px 0;">
          <a href="${confirmUrl}" style="display:inline-block;background:#0F766E;color:#FFFFFF;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:700;font-size:14px;">Confirmar aviso</a>
        </td></tr>
        <tr><td style="font-size:13px;line-height:1.7;color:#6B7280;padding-bottom:16px;">
          Si el botón no funciona, copia y pega este enlace en tu navegador:<br>
          <a href="${confirmUrl}" style="color:#0F766E;word-break:break-all;">${confirmUrl}</a>
        </td></tr>
        <tr><td style="font-size:13px;line-height:1.7;color:#4B5563;padding-bottom:14px;">
          Te avisaremos solo si cambia el estado oficial de suministro AEMPS/CIMA de esta presentación. No garantiza stock en farmacia ni recomienda sustituciones.
        </td></tr>
        <tr><td style="font-size:12px;line-height:1.7;color:#6B7280;padding-bottom:14px;">
          Consentimiento solicitado: ${escapeHtml(VIGILA_CONSENT_TEXT)}
        </td></tr>
        <tr><td style="font-size:12px;line-height:1.7;color:#6B7280;border-top:1px solid #E5EFED;padding-top:14px;">
          Si no has solicitado este aviso, puedes ignorar este correo o darte de baja aquí:
          <a href="${unsubscribeUrl}" style="color:#0F766E;">Darme de baja en Nartalis-Vigila</a>.${unsubscribeAllUrl ? `<br>Darte de baja de todos los avisos de este correo: <a href="${unsubscribeAllUrl}" style="color:#0F766E;">Baja total en Nartalis-Vigila</a>.` : ""}
        ${manageUrl ? `<br>Gestionar mis avisos: <a href="${manageUrl}" style="color:#0F766E;">Gestionar mis avisos en Nartalis-Vigila</a>.` : ""}
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  const text = [
    "Nartalis",
    "",
    "Confirma tu aviso de suministro",
    "",
    "Has pedido recibir un aviso si cambia el estado oficial de suministro AEMPS/CIMA de esta presentación.",
    "",
    `Medicamento: ${input.medName}`,
    `Presentación: ${input.presentationName}`,
    `CN: ${input.cn}`,
    ...(input.labName ? [`Laboratorio: ${input.labName}`] : []),
    "",
    `Confirmar aviso: ${input.confirmUrl}`,
    "",
    "Te avisaremos solo si cambia el estado oficial de suministro AEMPS/CIMA de esta presentación. No garantiza stock en farmacia ni recomienda sustituciones.",
    "",
    `Consentimiento solicitado: ${VIGILA_CONSENT_TEXT}`,
    "",
    `Darme de baja en Nartalis-Vigila: ${input.unsubscribeUrl}`,
    ...(unsubscribeAllUrlRaw ? [`Darte de baja de todos los avisos de este correo: ${unsubscribeAllUrlRaw}`] : []),
    ...(input.manageUrl ? [`Gestionar mis avisos en Nartalis-Vigila: ${input.manageUrl}`] : []),
  ].join("\n");

  return {
    subject,
    html,
    text,
    headers: {
      "List-Unsubscribe": `<${input.unsubscribeUrl}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}



function deriveUnsubscribeAllUrl(unsubscribeUrl: string): string | null {
  try {
    const u = new URL(unsubscribeUrl);
    const token = u.searchParams.get("token");
    if (!token) return null;
    u.pathname = "/vigila/baja-total";
    u.search = "";
    u.searchParams.set("token", token);
    return u.toString();
  } catch {
    return null;
  }
}

function formatMadridDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat("es-ES", {
      timeZone: "Europe/Madrid",
      dateStyle: "long",
      timeStyle: "short",
    }).format(d);
  } catch {
    return d.toISOString();
  }
}

function alertSubject(eventType: AlertEmailInput["eventType"]): string {
  switch (eventType) {
    case "problem_appeared": return "Cambio en suministro AEMPS/CIMA: problema activo (Nartalis)";
    case "problem_changed": return "Cambio en suministro AEMPS/CIMA: actualización del problema (Nartalis)";
    case "problem_resolved": return "Cambio en suministro AEMPS/CIMA: problema resuelto (Nartalis)";
    case "baseline_catchup": return "Aviso de suministro AEMPS/CIMA: problema activo (Nartalis)";
  }
}

function alertIntro(eventType: AlertEmailInput["eventType"]): string {
  switch (eventType) {
    case "problem_appeared": return "Hemos detectado un problema activo de suministro comunicado por AEMPS/CIMA para esta presentación.";
    case "problem_changed": return "Hemos detectado un cambio en el problema de suministro comunicado por AEMPS/CIMA para esta presentación.";
    case "problem_resolved": return "La AEMPS/CIMA ya no comunica un problema activo de suministro para esta presentación.";
    case "baseline_catchup": return "La AEMPS/CIMA comunica actualmente un problema activo de suministro para esta presentación.";
  }
}

export function buildVigilaAlertEmail(input: AlertEmailInput): VigilaEmailContent {
  const med = escapeHtml(input.medName);
  const pres = escapeHtml(input.presentationName);
  const cn = escapeHtml(input.cn);
  const lab = input.labName ? escapeHtml(input.labName) : "";
  const vigilaUrl = escapeHtml(input.vigilaUrl);
  const unsubscribeUrl = escapeHtml(input.unsubscribeUrl);
  const unsubscribeAllUrlRaw = input.unsubscribeAllUrl || deriveUnsubscribeAllUrl(input.unsubscribeUrl);
  const unsubscribeAllUrl = unsubscribeAllUrlRaw ? escapeHtml(unsubscribeAllUrlRaw) : "";
  const manageUrl = input.manageUrl ? escapeHtml(input.manageUrl) : "";
  const lastChecked = escapeHtml(formatMadridDateTime(input.lastCheckedAt));
  const expectedStart = input.expectedStart ? escapeHtml(input.expectedStart) : "No indicada";
  const expectedEnd = input.expectedEnd ? escapeHtml(input.expectedEnd) : "No indicada";
  const observation = input.observation ? escapeHtml(input.observation) : "Sin observación comunicada";
  const prev = escapeHtml(input.previousStatusLabel);
  const curr = escapeHtml(input.currentStatusLabel);
  const subject = alertSubject(input.eventType);
  const intro = alertIntro(input.eventType);
  const preheader = "Aviso informativo basado en datos oficiales AEMPS/CIMA. No garantiza stock en farmacia.";

  const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="x-apple-disable-message-reformatting">
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#F6FAF9;color:#1F2937;font-family:Arial,Helvetica,sans-serif;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6FAF9;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;background:#FFFFFF;border:1px solid #DCEAE7;border-radius:16px;padding:24px;">
        <tr><td style="font-size:14px;font-weight:700;color:#0F766E;padding-bottom:8px;">Nartalis</td></tr>
        <tr><td style="font-size:24px;line-height:1.3;font-weight:700;color:#134E4A;padding-bottom:12px;">Aviso de suministro</td></tr>
        <tr><td style="font-size:15px;line-height:1.7;color:#374151;padding-bottom:16px;">${escapeHtml(intro)}</td></tr>
        <tr><td style="padding:14px 16px;background:#F7FBFA;border:1px solid #DCEAE7;border-radius:12px;font-size:14px;line-height:1.7;color:#1F2937;">
          <strong>Medicamento:</strong> ${med}<br>
          <strong>Presentación:</strong> ${pres}<br>
          <strong>CN:</strong> ${cn}${lab ? `<br><strong>Laboratorio:</strong> ${lab}` : ""}<br>
          <strong>Estado anterior:</strong> ${prev}<br>
          <strong>Estado actual:</strong> ${curr}<br>
          <strong>Inicio previsto (AEMPS/CIMA, puede cambiar):</strong> ${expectedStart}<br>
          <strong>Fin previsto (AEMPS/CIMA, puede cambiar):</strong> ${expectedEnd}<br>
          <strong>Observación:</strong> ${observation}<br>
          <strong>Última comprobación:</strong> ${lastChecked} (hora peninsular)
        </td></tr>
        <tr><td style="font-size:13px;line-height:1.7;color:#4B5563;padding:16px 0 10px 0;">
          Este aviso es informativo y se basa en datos oficiales de AEMPS/CIMA. No garantiza stock en farmacia ni recomienda sustituciones. Consulta con tu farmacéutico o profesional sanitario.
        </td></tr>
        <tr><td style="padding:8px 0 10px 0;">
          <a href="${vigilaUrl}" style="display:inline-block;background:#0F766E;color:#FFFFFF;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:700;font-size:14px;">Ver en Nartalis-Vigila</a>
        </td></tr>
        <tr><td style="font-size:12px;line-height:1.7;color:#6B7280;border-top:1px solid #E5EFED;padding-top:14px;">
          Si ya no quieres recibir este aviso, puedes darte de baja aquí:
          <a href="${unsubscribeUrl}" style="color:#0F766E;">Darme de baja en Nartalis-Vigila</a>.${unsubscribeAllUrl ? `<br>Darte de baja de todos los avisos de este correo: <a href="${unsubscribeAllUrl}" style="color:#0F766E;">Baja total en Nartalis-Vigila</a>.` : ""}
        ${manageUrl ? `<br>Gestionar mis avisos: <a href="${manageUrl}" style="color:#0F766E;">Gestionar mis avisos en Nartalis-Vigila</a>.` : ""}</td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  const text = [
    "Nartalis",
    "",
    subject,
    "",
    intro,
    "",
    `Medicamento: ${input.medName}`,
    `Presentación: ${input.presentationName}`,
    `CN: ${input.cn}`,
    ...(input.labName ? [`Laboratorio: ${input.labName}`] : []),
    `Estado anterior: ${input.previousStatusLabel}`,
    `Estado actual: ${input.currentStatusLabel}`,
    `Inicio previsto (AEMPS/CIMA, puede cambiar): ${input.expectedStart || "No indicada"}`,
    `Fin previsto (AEMPS/CIMA, puede cambiar): ${input.expectedEnd || "No indicada"}`,
    `Observación: ${input.observation || "Sin observación comunicada"}`,
    `Última comprobación: ${formatMadridDateTime(input.lastCheckedAt)} (hora peninsular)`,
    "",
    "Este aviso es informativo y se basa en datos oficiales de AEMPS/CIMA. No garantiza stock en farmacia ni recomienda sustituciones. Consulta con tu farmacéutico o profesional sanitario.",
    "",
    `Ver en Nartalis-Vigila: ${input.vigilaUrl}`,
    `Darme de baja en Nartalis-Vigila: ${input.unsubscribeUrl}`,
    ...(unsubscribeAllUrlRaw ? [`Darte de baja de todos los avisos de este correo: ${unsubscribeAllUrlRaw}`] : []),
    ...(input.manageUrl ? [`Gestionar mis avisos en Nartalis-Vigila: ${input.manageUrl}`] : []),
  ].join("\n");

  return {
    subject,
    html,
    text,
    headers: {
      "List-Unsubscribe": `<${input.unsubscribeUrl}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}

export function buildVigilaUnsubscribeAllEmail(input: UnsubscribeAllEmailInput): VigilaEmailContent {
  const vigilaUrl = escapeHtml(input.vigilaUrl);
  const manageUrl = input.manageUrl ? escapeHtml(input.manageUrl) : "";
  const when = formatMadridDateTime(input.unsubscribedAt);
  const whenEsc = escapeHtml(when);
  const subject = "Baja total confirmada de tus avisos en Nartalis-Vigila";
  const preheader = "Se han dado de baja todos los avisos en Nartalis-Vigila asociados a este correo.";

  const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="x-apple-disable-message-reformatting">
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#F6FAF9;color:#1F2937;font-family:Arial,Helvetica,sans-serif;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6FAF9;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;background:#FFFFFF;border:1px solid #DCEAE7;border-radius:16px;padding:24px;">
        <tr><td style="font-size:14px;font-weight:700;color:#0F766E;padding-bottom:8px;">Nartalis</td></tr>
        <tr><td style="font-size:24px;line-height:1.3;font-weight:700;color:#134E4A;padding-bottom:12px;">Baja total confirmada</td></tr>
        <tr><td style="font-size:15px;line-height:1.7;color:#374151;padding-bottom:16px;">
          Tu baja ha sido efectiva. Se han dado de baja todos los avisos en Nartalis-Vigila asociados a este correo.
        </td></tr>
        <tr><td style="padding:14px 16px;background:#F7FBFA;border:1px solid #DCEAE7;border-radius:12px;font-size:14px;line-height:1.7;color:#1F2937;">
          <strong>Fecha de baja:</strong> ${whenEsc} (hora peninsular)
        </td></tr>
        <tr><td style="font-size:13px;line-height:1.7;color:#4B5563;padding:16px 0 14px 0;">
          Si quieres volver a activar un aviso, puedes hacerlo desde Nartalis-Vigila.
        </td></tr>
        <tr><td style="padding:4px 0 10px 0;">
          <a href="${vigilaUrl}" style="display:inline-block;background:#0F766E;color:#FFFFFF;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:700;font-size:14px;">Ir a Nartalis-Vigila</a>
        </td></tr>${manageUrl ? `
        <tr><td style="font-size:12px;line-height:1.7;color:#6B7280;padding-top:10px;">Gestionar mis avisos: <a href="${manageUrl}" style="color:#0F766E;">Gestionar mis avisos en Nartalis-Vigila</a></td></tr>` : ""}
        <tr><td style="font-size:12px;line-height:1.7;color:#6B7280;border-top:1px solid #E5EFED;padding-top:14px;">
          Si necesitas ejercer tus derechos de privacidad, puedes escribir a <a href="mailto:privacidad@nartalis.com" style="color:#0F766E;">privacidad@nartalis.com</a>.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  const text = [
    "Nartalis",
    "",
    "Baja total confirmada de tus avisos en Nartalis-Vigila",
    "",
    "Tu baja ha sido efectiva. Se han dado de baja todos los avisos en Nartalis-Vigila asociados a este correo.",
    "",
    `Fecha de baja: ${when} (hora peninsular)`,
    "",
    "Si quieres volver a activar un aviso, puedes hacerlo desde Nartalis-Vigila:",
    input.vigilaUrl,
    ...(input.manageUrl ? ["", `Gestionar mis avisos en Nartalis-Vigila: ${input.manageUrl}`] : []),
    "",
    "Contacto de privacidad: privacidad@nartalis.com",
  ].join("\n");

  return { subject, html, text, headers: {} };
}

export function buildVigilaUnsubscribeEmail(input: UnsubscribeEmailInput): VigilaEmailContent {
  const med = escapeHtml(input.medName);
  const pres = escapeHtml(input.presentationName);
  const cn = escapeHtml(input.cn);
  const lab = input.labName ? escapeHtml(input.labName) : "";
  const vigilaUrl = escapeHtml(input.vigilaUrl);
  const manageUrl = input.manageUrl ? escapeHtml(input.manageUrl) : "";
  const when = formatMadridDateTime(input.unsubscribedAt);
  const whenEsc = escapeHtml(when);
  const subject = "Baja confirmada de tu aviso en Nartalis";
  const preheader = "Tu baja ha sido efectiva. Ya no recibirás avisos por correo sobre esta presentación.";

  const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="x-apple-disable-message-reformatting">
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#F6FAF9;color:#1F2937;font-family:Arial,Helvetica,sans-serif;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6FAF9;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;background:#FFFFFF;border:1px solid #DCEAE7;border-radius:16px;padding:24px;">
        <tr><td style="font-size:14px;font-weight:700;color:#0F766E;padding-bottom:8px;">Nartalis</td></tr>
        <tr><td style="font-size:24px;line-height:1.3;font-weight:700;color:#134E4A;padding-bottom:12px;">Baja confirmada</td></tr>
        <tr><td style="font-size:15px;line-height:1.7;color:#374151;padding-bottom:16px;">
          Tu baja ha sido efectiva. Ya no recibirás avisos por correo sobre cambios de suministro de esta presentación.
        </td></tr>
        <tr><td style="padding:14px 16px;background:#F7FBFA;border:1px solid #DCEAE7;border-radius:12px;font-size:14px;line-height:1.7;color:#1F2937;">
          <strong>Medicamento:</strong> ${med}<br>
          <strong>Presentación:</strong> ${pres}<br>
          <strong>CN:</strong> ${cn}${lab ? `<br><strong>Laboratorio:</strong> ${lab}` : ""}<br>
          <strong>Fecha de baja:</strong> ${whenEsc} (hora peninsular)
        </td></tr>
        <tr><td style="font-size:13px;line-height:1.7;color:#4B5563;padding:16px 0 14px 0;">
          Si quieres volver a activar un aviso para esta u otra presentación, puedes hacerlo desde Nartalis-Vigila.
        </td></tr>
        <tr><td style="padding:4px 0 0 0;">
          <a href="${vigilaUrl}" style="display:inline-block;background:#0F766E;color:#FFFFFF;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:700;font-size:14px;">Ir a Nartalis-Vigila</a>
        </td></tr>${manageUrl ? `
        <tr><td style="font-size:12px;line-height:1.7;color:#6B7280;padding-top:10px;">Gestionar mis avisos: <a href="${manageUrl}" style="color:#0F766E;">Gestionar mis avisos en Nartalis-Vigila</a></td></tr>` : ""}
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  const text = [
    "Nartalis",
    "",
    "Baja confirmada de tu aviso",
    "",
    "Tu baja ha sido efectiva. Ya no recibirás avisos por correo sobre cambios de suministro de esta presentación.",
    "",
    `Medicamento: ${input.medName}`,
    `Presentación: ${input.presentationName}`,
    `CN: ${input.cn}`,
    ...(input.labName ? [`Laboratorio: ${input.labName}`] : []),
    `Fecha de baja: ${when} (hora peninsular)`,
    "",
    "Si quieres volver a activar un aviso, puedes hacerlo desde Nartalis-Vigila:",
    input.vigilaUrl,
    ...(input.manageUrl ? ["", `Gestionar mis avisos en Nartalis-Vigila: ${input.manageUrl}`] : []),
  ].join("\n");

  return {
    subject,
    html,
    text,
    headers: {},
  };
}


export function buildVigilaAlreadyActiveEmail(input: AlreadyActiveEmailInput): VigilaEmailContent {
  const med = escapeHtml(input.medName);
  const pres = escapeHtml(input.presentationName);
  const cn = escapeHtml(input.cn);
  const lab = input.labName ? escapeHtml(input.labName) : "";
  const vigilaUrl = escapeHtml(input.vigilaUrl);
  const manageUrl = input.manageUrl ? escapeHtml(input.manageUrl) : "";
  const subject = "Este medicamento ya est? en tu seguimiento en Nartalis-Vigila";
  const preheader = "Ya tienes un aviso activo para esta presentaci?n en Nartalis-Vigila.";

  const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="x-apple-disable-message-reformatting">
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#F6FAF9;color:#1F2937;font-family:Arial,Helvetica,sans-serif;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6FAF9;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;background:#FFFFFF;border:1px solid #DCEAE7;border-radius:16px;padding:24px;">
        <tr><td style="font-size:14px;font-weight:700;color:#0F766E;padding-bottom:8px;">Nartalis</td></tr>
        <tr><td style="font-size:24px;line-height:1.3;font-weight:700;color:#134E4A;padding-bottom:12px;">Ya tienes este aviso activo</td></tr>
        <tr><td style="font-size:15px;line-height:1.7;color:#374151;padding-bottom:16px;">
          Este medicamento ya est? en tu seguimiento en Nartalis-Vigila. No hace falta que hagas nada m?s.
        </td></tr>
        <tr><td style="padding:14px 16px;background:#F7FBFA;border:1px solid #DCEAE7;border-radius:12px;font-size:14px;line-height:1.7;color:#1F2937;">
          <strong>Medicamento:</strong> ${med}<br>
          <strong>Presentaci?n:</strong> ${pres}<br>
          <strong>CN:</strong> ${cn}${lab ? `<br><strong>Laboratorio:</strong> ${lab}` : ""}
        </td></tr>
        <tr><td style="font-size:13px;line-height:1.7;color:#4B5563;padding:16px 0 14px 0;">
          Puedes gestionar tus avisos desde Nartalis-Vigila.
        </td></tr>
        <tr><td style="padding:4px 0 10px 0;">
          <a href="${vigilaUrl}" style="display:inline-block;background:#0F766E;color:#FFFFFF;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:700;font-size:14px;">Ir a Nartalis-Vigila</a>
        </td></tr>${manageUrl ? `
        <tr><td style="font-size:12px;line-height:1.7;color:#6B7280;padding-top:10px;">Gestionar mis avisos: <a href="${manageUrl}" style="color:#0F766E;">Gestionar mis avisos en Nartalis-Vigila</a></td></tr>` : ""}
        <tr><td style="font-size:12px;line-height:1.7;color:#6B7280;border-top:1px solid #E5EFED;padding-top:14px;">
          Si no has solicitado este aviso, puedes ignorar este correo.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  const text = [
    "Nartalis",
    "",
    subject,
    "",
    "Este medicamento ya est? en tu seguimiento en Nartalis-Vigila. No hace falta que hagas nada m?s.",
    "",
    `Medicamento: ${input.medName}`,
    `Presentaci?n: ${input.presentationName}`,
    `CN: ${input.cn}`,
    ...(input.labName ? [`Laboratorio: ${input.labName}`] : []),
    "",
    "Gestionar tus avisos:",
    input.vigilaUrl,
    ...(input.manageUrl ? ["", `Gestionar mis avisos en Nartalis-Vigila: ${input.manageUrl}`] : []),
  ].join("\n");

  return { subject, html, text, headers: { "X-Auto-Response-Suppress": "All" } };
}

export function buildVigilaManageLinkEmail(input: ManageLinkEmailInput): VigilaEmailContent {
  const manageUrl = escapeHtml(input.manageUrl);
  const subject = "Tu enlace para gestionar tus avisos en Nartalis-Vigila";
  const preheader = "Accede a gestionar tus avisos de suministro en Nartalis-Vigila.";

  const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="x-apple-disable-message-reformatting">
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#F6FAF9;color:#1F2937;font-family:Arial,Helvetica,sans-serif;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6FAF9;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;background:#FFFFFF;border:1px solid #DCEAE7;border-radius:16px;padding:24px;">
        <tr><td style="font-size:14px;font-weight:700;color:#0F766E;padding-bottom:8px;">Nartalis</td></tr>
        <tr><td style="font-size:24px;line-height:1.3;font-weight:700;color:#134E4A;padding-bottom:12px;">Gestionar mis avisos</td></tr>
        <tr><td style="font-size:15px;line-height:1.7;color:#374151;padding-bottom:16px;">
          Has solicitado un enlace para gestionar tus avisos de suministro en Nartalis-Vigila.
        </td></tr>
        <tr><td style="padding:8px 0 10px 0;">
          <a href="${manageUrl}" style="display:inline-block;background:#0F766E;color:#FFFFFF;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:700;font-size:14px;">Gestionar mis avisos en Nartalis-Vigila</a>
        </td></tr>
        <tr><td style="font-size:13px;line-height:1.7;color:#6B7280;padding-bottom:16px;">
          Si el botón no funciona, copia y pega este enlace en tu navegador:<br>
          <a href="${manageUrl}" style="color:#0F766E;word-break:break-all;">${manageUrl}</a>
        </td></tr>
        <tr><td style="font-size:12px;line-height:1.7;color:#6B7280;border-top:1px solid #E5EFED;padding-top:14px;">
          Si no has solicitado este enlace, puedes ignorar este correo.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  const text = [
    "Nartalis",
    "",
    "Gestionar mis avisos",
    "",
    "Has solicitado un enlace para gestionar tus avisos de suministro en Nartalis-Vigila.",
    "",
    `Gestionar mis avisos en Nartalis-Vigila: ${input.manageUrl}`,
    "",
    "Si no has solicitado este enlace, puedes ignorar este correo.",
  ].join("\n");

  return { subject, html, text, headers: {} };
}