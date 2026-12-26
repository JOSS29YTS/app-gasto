import nodemailer, { type Transporter } from 'nodemailer';

let cachedTransporter: Transporter | null = null;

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
      auth: {
        user: cfg.user,
        pass: cfg.pass,
      },
    });
  }

  return { transporter: cachedTransporter, from: cfg.from };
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
  const mailer = getTransporter();
  const safeName = escapeHtml(params.fullName);

  if (!mailer) {
    console.info(`[mailer] SMTP no configurado. Aviso de cuenta creada omitido para ${params.to}`);
    return;
  }

  await mailer.transporter.sendMail({
    from: mailer.from,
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
  });
}

export async function sendPasswordResetCodeEmail(params: {
  to: string;
  fullName: string;
  code: string;
}): Promise<void> {
  const mailer = getTransporter();
  const safeName = escapeHtml(params.fullName);

  if (!mailer) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('SMTP no configurado en producción.');
    }
    console.info(`[mailer] SMTP no configurado (entorno dev). Correo omitido para ${params.to}`);
    return;
  }

  await mailer.transporter.sendMail({
    from: mailer.from,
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
  });
}
