import nodemailer from 'nodemailer';
import { ApiError } from './ApiError.js';
import { logger } from './logger.js';

let cachedTransportKey = null;
let cachedTransport = null;

export const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export const getMailerConfig = (env = process.env) => {
  const explicitProvider = env.EMAIL_PROVIDER ? String(env.EMAIL_PROVIDER).trim().toLowerCase() : '';
  let provider = explicitProvider;
  if (!provider) {
    if (env.RESEND_API_KEY && String(env.RESEND_API_KEY).trim()) {
      provider = 'resend';
    } else if (env.SMTP_HOST && String(env.SMTP_HOST).trim()) {
      provider = 'smtp';
    } else {
      provider = 'console';
    }
  }

  if (provider === 'smtp' && (!env.SMTP_HOST || !String(env.SMTP_HOST).trim())) {
    provider = 'console';
  }
  if (provider === 'resend' && (!env.RESEND_API_KEY || !String(env.RESEND_API_KEY).trim())) {
    provider = 'console';
  }

  const port = Number(env.SMTP_PORT || 587);
  const secure =
    env.SMTP_SECURE !== undefined && env.SMTP_SECURE !== ''
      ? String(env.SMTP_SECURE).toLowerCase() === 'true'
      : port === 465;

  return {
    provider,
    fromName: env.EMAIL_FROM_NAME || 'SchoolHub',
    fromEmail: env.EMAIL_FROM || env.SMTP_USER || 'noreply@schoolhub.example',
    resendApiKey: env.RESEND_API_KEY || '',
    smtp: {
      host: env.SMTP_HOST || '',
      port,
      secure,
      user: env.SMTP_USER || '',
      pass: env.SMTP_PASS || '',
      maxConnections: Math.max(1, Number(env.SMTP_POOL_MAX_CONNECTIONS || 10)),
      maxMessages: Math.max(1, Number(env.SMTP_POOL_MAX_MESSAGES || 100)),
      rateLimit: Math.max(1, Number(env.SMTP_RATE_LIMIT || 20)),
    },
  };
};

export const resetMailerTransport = () => {
  if (cachedTransport && typeof cachedTransport.close === 'function') {
    cachedTransport.close();
  }
  cachedTransport = null;
  cachedTransportKey = null;
};

const getOrCreateSmtpTransport = (cfg, createTransportFn = nodemailer.createTransport) => {
  const key = JSON.stringify({
    host: cfg.smtp.host,
    port: cfg.smtp.port,
    secure: cfg.smtp.secure,
    user: cfg.smtp.user,
    maxConnections: cfg.smtp.maxConnections,
    maxMessages: cfg.smtp.maxMessages,
    rateLimit: cfg.smtp.rateLimit,
  });

  if (cachedTransport && cachedTransportKey === key) {
    return cachedTransport;
  }

  const transport = createTransportFn({
    host: cfg.smtp.host,
    port: cfg.smtp.port,
    secure: cfg.smtp.secure,
    pool: true,
    maxConnections: cfg.smtp.maxConnections,
    maxMessages: cfg.smtp.maxMessages,
    rateDelta: 1000,
    rateLimit: cfg.smtp.rateLimit,
    ...(cfg.smtp.user
      ? {
          auth: {
            user: cfg.smtp.user,
            pass: cfg.smtp.pass,
          },
        }
      : {}),
  });

  cachedTransport = transport;
  cachedTransportKey = key;
  return transport;
};

export const sendEmail = async (
  { to, subject, text, html, fromName, fromEmail },
  deps = {}
) => {
  const recipient = String(to || '').trim();
  if (!recipient || !recipient.includes('@')) {
    throw new ApiError(400, 'Valid recipient email address is required');
  }

  const cfg = getMailerConfig(deps.env || process.env);
  const resolvedFromEmail = (fromEmail || cfg.fromEmail).trim();
  const resolvedFromName = (fromName || cfg.fromName).trim();
  const fromHeader = resolvedFromName ? `"${resolvedFromName}" <${resolvedFromEmail}>` : resolvedFromEmail;

  if (cfg.provider === 'console') {
    logger.info('[Mailer:console] Dev fallback — mail not transmitted externally', {
      to: recipient,
      subject,
      hint: 'Set SMTP_HOST/SMTP_USER/SMTP_PASS or RESEND_API_KEY in backend/.env for live inbox delivery',
    });
    return { sent: false, mode: 'console', to: recipient };
  }

  if (cfg.provider === 'resend') {
    const fetchFn = deps.fetch || globalThis.fetch;
    const response = await fetchFn('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromHeader,
        to: [recipient],
        subject,
        text,
        html,
      }),
    });
    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      throw new ApiError(502, `Resend delivery failed (${response.status}): ${errBody.slice(0, 200)}`);
    }
    const payload = await response.json().catch(() => ({}));
    return { sent: true, mode: 'resend', messageId: payload.id || null, to: recipient };
  }

  const transport =
    deps.transport || getOrCreateSmtpTransport(cfg, deps.createTransport || nodemailer.createTransport);
  const info = await transport.sendMail({
    from: fromHeader,
    to: recipient,
    subject,
    text,
    html,
  });

  return {
    sent: true,
    mode: 'smtp',
    messageId: info?.messageId || null,
    to: recipient,
  };
};

export const sendBulkEmailsBatched = async (
  { recipients = [], subject, text, html, fromName, fromEmail, batchSize = 25 },
  deps = {}
) => {
  const uniqueEmails = Array.from(
    new Set(
      recipients
        .map((r) => String(r || '').trim().toLowerCase())
        .filter((r) => r.includes('@'))
    )
  );
  if (uniqueEmails.length === 0) {
    return { total: 0, sent: 0, failed: 0, skipped: 0 };
  }

  const sendFn = deps.sendEmail || sendEmail;
  let sent = 0;
  let skipped = 0;
  let failed = 0;
  const safeBatchSize = Math.max(1, Math.min(100, Number(batchSize) || 25));

  for (let i = 0; i < uniqueEmails.length; i += safeBatchSize) {
    const chunk = uniqueEmails.slice(i, i + safeBatchSize);
    const results = await Promise.allSettled(
      chunk.map((to) => sendFn({ to, subject, text, html, fromName, fromEmail }, deps))
    );
    for (const r of results) {
      if (r.status === 'fulfilled') {
        if (r.value?.sent) sent += 1;
        else skipped += 1;
      } else {
        failed += 1;
        logger.warn('[Mailer:bulk] Recipient delivery failed', {
          error: r.reason?.message || 'Unknown error',
        });
      }
    }
  }

  return { total: uniqueEmails.length, sent, skipped, failed };
};

const PURPOSE_LABELS = {
  mobile_login_2fa: 'App Sign-In Verification',
  school_admin_login_2fa: 'School Admin Sign-In Verification',
  platform_login_2fa: 'Platform Admin Sign-In Verification',
  onboarding: 'Admission Verification',
  transfer_consent: 'Student Transfer Consent',
  student_phone_verify: 'Student Portal Activation',
};

export const sendOtpEmail = async (
  { to, otp, purpose = 'verification', expiresMinutes = 10, recipientName = 'User' },
  deps = {}
) => {
  const label = PURPOSE_LABELS[purpose] || 'Security Verification';
  const subject = `Your SchoolHub OTP (${label})`;
  const safeName = escapeHtml(recipientName);
  const safeLabel = escapeHtml(label);
  const safeOtp = escapeHtml(otp);
  const text = `Hello ${recipientName},\n\nYour 6-digit verification OTP for ${label} is: ${otp}\nThis code expires in ${expiresMinutes} minutes. Do not share it with anyone.\n\n— SchoolHub`;
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #e5e7eb;border-radius:12px;">
      <h2 style="margin:0 0 8px;color:#111827;">${safeLabel}</h2>
      <p style="margin:0 0 16px;color:#4b5563;">Hello ${safeName}, use this one-time code to continue:</p>
      <div style="font-size:28px;font-weight:700;letter-spacing:6px;padding:14px 18px;background:#f3f4f6;border-radius:8px;text-align:center;color:#1d4ed8;">${safeOtp}</div>
      <p style="margin:16px 0 0;font-size:13px;color:#6b7280;">Expires in ${Number(expiresMinutes)} minutes. If you did not request this code, please ignore this email.</p>
    </div>
  `;
  return (deps.sendEmail || sendEmail)({ to, subject, text, html }, deps);
};

export const sendAdminInviteEmail = async (
  { to, adminName, schoolName, schoolCode, inviteUrl, expiresHours = 48 },
  deps = {}
) => {
  const subject = `Activate School Admin Account — ${schoolName} (${schoolCode})`;
  const safeName = escapeHtml(adminName);
  const safeSchool = escapeHtml(schoolName);
  const safeCode = escapeHtml(schoolCode);
  const safeUrl = escapeHtml(inviteUrl);
  const text = `Hello ${adminName},\n\nYou have been invited as School Administrator for ${schoolName} (${schoolCode}).\nOpen your single-use ${expiresHours}-hour onboarding link to set your password and bind mandatory TOTP 2FA:\n${inviteUrl}\n\n— SchoolHub`;
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #e5e7eb;border-radius:12px;">
      <h2 style="margin:0 0 8px;color:#111827;">School Admin Onboarding</h2>
      <p style="color:#4b5563;">Hello ${safeName}, you have been invited to manage <strong>${safeSchool} (${safeCode})</strong>.</p>
      <p style="color:#4b5563;">Click below within ${Number(expiresHours)} hours to set your password and configure mandatory two-factor authentication:</p>
      <p style="margin:20px 0;"><a href="${safeUrl}" style="background:#1d4ed8;color:#ffffff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600;display:inline-block;">Accept Invitation &amp; Activate</a></p>
      <p style="font-size:12px;color:#6b7280;word-break:break-all;">Or open: ${safeUrl}</p>
    </div>
  `;
  return (deps.sendEmail || sendEmail)({ to, subject, text, html }, deps);
};

export const sendPasswordResetEmail = async (
  { to, recipientName = 'Administrator', resetUrl, expiresMinutes = 30 },
  deps = {}
) => {
  const subject = 'SchoolHub Password Reset Request';
  const safeName = escapeHtml(recipientName);
  const safeUrl = escapeHtml(resetUrl);
  const text = `Hello ${recipientName},\n\nUse this single-use link within ${expiresMinutes} minutes to reset your password:\n${resetUrl}\n\n— SchoolHub`;
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:540px;margin:0 auto;padding:24px;border:1px solid #e5e7eb;border-radius:12px;">
      <h2 style="margin:0 0 8px;color:#111827;">Reset Your Password</h2>
      <p style="color:#4b5563;">Hello ${safeName}, a password reset was requested for your account (expires in ${Number(expiresMinutes)} minutes):</p>
      <p style="margin:20px 0;"><a href="${safeUrl}" style="background:#1d4ed8;color:#ffffff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600;display:inline-block;">Reset Password</a></p>
      <p style="font-size:12px;color:#6b7280;word-break:break-all;">Or open: ${safeUrl}</p>
    </div>
  `;
  return (deps.sendEmail || sendEmail)({ to, subject, text, html }, deps);
};

export const sendRenewalReminderEmail = async (
  { to, schoolName, schoolCode, licenseEndsAt, windowDays },
  deps = {}
) => {
  const subject = `License Renewal Reminder (${windowDays}d) — ${schoolName} (${schoolCode})`;
  const formattedEnd = licenseEndsAt ? new Date(licenseEndsAt).toDateString() : 'upcoming';
  const text = `Hello ${schoolName} Team,\n\nYour SchoolHub license for ${schoolName} (${schoolCode}) expires in ${windowDays} day(s) on ${formattedEnd}.\nPlease contact your account manager or settle your renewal invoice to avoid service interruption.\n\n— SchoolHub Billing`;
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:540px;margin:0 auto;padding:24px;border:1px solid #e5e7eb;border-radius:12px;">
      <h2 style="margin:0 0 8px;color:#111827;">License Renewal Notice (${Number(windowDays)} Day Window)</h2>
      <p style="color:#4b5563;">Your license for <strong>${escapeHtml(schoolName)} (${escapeHtml(schoolCode)})</strong> is scheduled to expire on <strong>${escapeHtml(formattedEnd)}</strong>.</p>
      <p style="color:#4b5563;">Please complete renewal before expiry so admins, teachers, parents, and students continue uninterrupted access.</p>
    </div>
  `;
  return (deps.sendEmail || sendEmail)({ to, subject, text, html }, deps);
};
