import nodemailer, { type Transporter } from 'nodemailer';

let cachedTransporter: Transporter | null = null;

interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

function getWebhookConfig() {
  const url = process.env.EMAIL_WEBHOOK_URL?.trim();
  const secret = process.env.EMAIL_WEBHOOK_SECRET?.trim();
  if (!url || !secret) return null;
  return { url, secret };
}

function getSmtpConfig() {
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.replace(/\s+/g, '');
  if (!user || !pass) return null;

  const host = process.env.SMTP_HOST?.trim() || 'smtp.gmail.com';
  const port = Number(process.env.SMTP_PORT || 465);
  const secure = process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465;
  const from = process.env.EMAIL_FROM?.trim() || `Kambio <${user}>`;

  return { user, pass, host, port, secure, from };
}

function getTransporter(): { transporter: Transporter; from: string } | null {
  const cfg = getSmtpConfig();
  if (!cfg) return null;

  if (!cachedTransporter) {
    cachedTransporter = nodemailer.createTransport({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.secure,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
      auth: {
        user: cfg.user,
        pass: cfg.pass,
      },
    });
  }

  return { transporter: cachedTransporter, from: cfg.from };
}

async function sendViaWebhook(msg: EmailMessage): Promise<boolean> {
  const webhook = getWebhookConfig();
  if (!webhook) return false;

  const res = await fetch(webhook.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    redirect: 'follow',
    signal: AbortSignal.timeout(15_000),
    body: JSON.stringify({
      secret: webhook.secret,
      to: msg.to,
      subject: msg.subject,
      text: msg.text,
      html: msg.html,
    }),
  });

  const rawText = await res.text();
  let parsed: { ok?: boolean; error?: string } | null = null;
  try {
    parsed = JSON.parse(rawText) as { ok?: boolean; error?: string };
  } catch {
    parsed = null;
  }

  if (!res.ok || !parsed?.ok) {
    throw new Error(
      parsed?.error ??
        `Error al enviar correo vía webhook (HTTP ${res.status}). Verifica el despliegue del Apps Script.`
    );
  }

  return true;
}

async function dispatchEmail(msg: EmailMessage, requiredInProd: boolean): Promise<void> {
  // 1. Prioridad: Webhook HTTPS (puerto 443, compatible con Render Free vía Google Apps Script)
  if (getWebhookConfig()) {
    await sendViaWebhook(msg);
    return;
  }

  // 2. Respaldo: SMTP tradicional (entorno local o servidores con puertos SMTP abiertos)
  const mailer = getTransporter();
  if (!mailer) {
    if (requiredInProd && process.env.NODE_ENV === 'production') {
      throw new Error('Correo no configurado en producción (EMAIL_WEBHOOK_URL o SMTP).');
    }
    console.info(`[mailer] Correo no configurado. Envío omitido para ${msg.to}`);
    return;
  }

  await mailer.transporter.sendMail({
    from: mailer.from,
    to: msg.to,
    subject: msg.subject,
    text: msg.text,
    html: msg.html,
  });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function sendAccountCreatedEmail(params: {
  to: string;
  fullName: string;
}): Promise<void> {
  const safeName = escapeHtml(params.fullName);

  await dispatchEmail(
    {
      to: params.to,
      subject: 'Tu cuenta en Kambio ha sido creada',
      text: `Hola ${params.fullName},\n\nTe avisamos que se acaba de crear una cuenta en Kambio usando este correo electrónico (${params.to}).\n\nYa puedes sincronizar tus cuentas, tarjetas, gastos y deudas entre tus dispositivos.\n\nSi no fuiste tú quien creó esta cuenta, por favor ignora este mensaje o cambia la contraseña desde la pantalla de inicio de sesión.\n\n— Kambio`,
      html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#111214; color:#F4F4F5; padding:32px 20px;">
        <div style="max-width:480px; margin:0 auto; background:#17181B; border:1px solid #27292F; border-radius:16px; padding:28px;">
          <p style="margin:0 0 8px; font-size:12px; color:#2DD4BF; font-weight:600; letter-spacing:0.04em; text-transform:uppercase;">Kambio</p>
          <h1 style="margin:0 0 12px; font-size:20px; font-weight:600; color:#F4F4F5;">¡Hola, ${safeName}!</h1>
          <p style="margin:0 0 16px; font-size:14px; line-height:1.6; color:#A1A6B0;">
            Te avisamos que se acaba de crear una cuenta en <strong style="color:#F4F4F5;">Kambio</strong> con este correo electrónico.
          </p>
          <p style="margin:0 0 20px; font-size:14px; line-height:1.6; color:#A1A6B0;">
            Tus cuentas, tarjetas, movimientos y deudas ya se sincronizarán de forma segura entre tus dispositivos.
          </p>
          <div style="border-top:1px solid #27292F; padding-top:16px; font-size:12px; line-height:1.5; color:#6C717C;">
            Si no reconoces este registro, puedes restablecer la contraseña desde "¿Olvidaste tu contraseña?" en la pantalla de inicio de sesión.
          </div>
        </div>
      </div>
    `,
    },
    false
  );
}

export async function sendPasswordResetCodeEmail(params: {
  to: string;
  fullName: string;
  code: string;
}): Promise<void> {
  const safeName = escapeHtml(params.fullName);

  await dispatchEmail(
    {
      to: params.to,
      subject: `${params.code} es tu código para recuperar tu contraseña — Kambio`,
      text: `Hola ${params.fullName},\n\nRecibimos una solicitud para restablecer tu contraseña en Kambio.\n\nTu código de verificación es: ${params.code}\n\nEste código vence en 15 minutos y solo puede usarse una vez. Si no solicitaste este cambio, puedes ignorar este correo.\n\n— Kambio`,
      html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#111214; color:#F4F4F5; padding:32px 20px;">
        <div style="max-width:480px; margin:0 auto; background:#17181B; border:1px solid #27292F; border-radius:16px; padding:28px;">
          <p style="margin:0 0 8px; font-size:12px; color:#2DD4BF; font-weight:600; letter-spacing:0.04em; text-transform:uppercase;">Kambio</p>
          <h1 style="margin:0 0 12px; font-size:20px; font-weight:600; color:#F4F4F5;">Recupera tu contraseña</h1>
          <p style="margin:0 0 20px; font-size:14px; line-height:1.6; color:#A1A6B0;">
            Hola ${safeName}, usa este código de 6 dígitos en la app para crear una nueva contraseña:
          </p>
          <div style="background:#111214; border:1px solid #27292F; border-radius:12px; padding:18px; text-align:center; margin:0 0 20px;">
            <span style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size:32px; font-weight:700; letter-spacing:0.28em; color:#2DD4BF;">${params.code}</span>
          </div>
          <p style="margin:0 0 16px; font-size:13px; line-height:1.5; color:#A1A6B0;">
            Este código vence en <strong style="color:#F4F4F5;">15 minutos</strong> y solo se puede usar una vez.
          </p>
          <div style="border-top:1px solid #27292F; padding-top:16px; font-size:12px; line-height:1.5; color:#6C717C;">
            Si no solicitaste cambiar tu contraseña, ignora este mensaje; tu cuenta sigue segura.
          </div>
        </div>
      </div>
    `,
    },
    true
  );
}
