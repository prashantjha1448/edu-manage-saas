import { URLSearchParams } from 'url';
import { ApiError } from './ApiError.js';
import { logger } from './logger.js';

export const getSmsConfig = (env = process.env) => {
  const explicit = env.SMS_PROVIDER ? String(env.SMS_PROVIDER).trim().toLowerCase() : '';
  let provider = explicit;
  if (!provider) {
    if (env.MSG91_AUTH_KEY && env.MSG91_TEMPLATE_ID) {
      provider = 'msg91';
    } else if (env.FAST2SMS_API_KEY) {
      provider = 'fast2sms';
    } else if (env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_FROM_NUMBER) {
      provider = 'twilio';
    } else {
      provider = 'console';
    }
  }
  return {
    provider,
    msg91AuthKey: env.MSG91_AUTH_KEY || '',
    msg91TemplateId: env.MSG91_TEMPLATE_ID || '',
    msg91SenderId: env.MSG91_SENDER_ID || 'SCHHUB',
    fast2smsApiKey: env.FAST2SMS_API_KEY || '',
    twilioAccountSid: env.TWILIO_ACCOUNT_SID || '',
    twilioAuthToken: env.TWILIO_AUTH_TOKEN || '',
    twilioFromNumber: env.TWILIO_FROM_NUMBER || '',
  };
};

export const sendOtpSms = async (
  { to, otp, purpose = 'verification', expiresMinutes = 10 },
  deps = {}
) => {
  const phone = String(to || '').trim();
  if (!phone) {
    throw new ApiError(400, 'Recipient mobile number is required for SMS OTP');
  }
  const cfg = getSmsConfig(deps.env || process.env);
  const fetchFn = deps.fetch || globalThis.fetch;
  const message = `Your SchoolHub verification OTP (${purpose}) is ${otp}. Valid for ${expiresMinutes} minutes.`;

  if (cfg.provider === 'console') {
    logger.info('[SMS:console] Dev fallback — SMS not transmitted externally', {
      to: phone,
      purpose,
      hint: 'Set SMS_PROVIDER (msg91 | fast2sms | twilio) and keys in backend/.env for live SMS OTP delivery',
    });
    return { sent: false, mode: 'console', to: phone };
  }

  if (cfg.provider === 'msg91') {
    const cleanDigits = phone.replace(/[^\d]/g, '');
    const res = await fetchFn('https://control.msg91.com/api/v5/flow/', {
      method: 'POST',
      headers: {
        authkey: cfg.msg91AuthKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        template_id: cfg.msg91TemplateId,
        sender: cfg.msg91SenderId,
        short_url: '0',
        recipients: [{ mobiles: cleanDigits, var1: String(otp), var2: String(expiresMinutes) }],
      }),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new ApiError(502, `MSG91 SMS delivery failed (${res.status}): ${txt.slice(0, 200)}`);
    }
    return { sent: true, mode: 'msg91', to: phone };
  }

  if (cfg.provider === 'fast2sms') {
    const digits10 = phone.replace(/[^\d]/g, '').slice(-10);
    const res = await fetchFn('https://www.fast2sms.com/dev/bulkV2', {
      method: 'POST',
      headers: {
        authorization: cfg.fast2smsApiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        route: 'otp',
        variables_values: String(otp),
        numbers: digits10,
      }),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new ApiError(502, `Fast2SMS delivery failed (${res.status}): ${txt.slice(0, 200)}`);
    }
    return { sent: true, mode: 'fast2sms', to: phone };
  }

  if (cfg.provider === 'twilio') {
    const authHeader = Buffer.from(`${cfg.twilioAccountSid}:${cfg.twilioAuthToken}`).toString('base64');
    const body = new URLSearchParams({
      To: phone.startsWith('+') ? phone : `+91${phone.replace(/[^\d]/g, '').slice(-10)}`,
      From: cfg.twilioFromNumber,
      Body: message,
    });
    const res = await fetchFn(
      `https://api.twilio.com/2010-04-01/Accounts/${cfg.twilioAccountSid}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${authHeader}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
      }
    );
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new ApiError(502, `Twilio SMS delivery failed (${res.status}): ${txt.slice(0, 200)}`);
    }
    return { sent: true, mode: 'twilio', to: phone };
  }

  throw new ApiError(500, `Unsupported SMS_PROVIDER "${cfg.provider}"`);
};
