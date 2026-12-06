-- Allow mobile, school admin, and platform 2FA OTP purposes in otp_verifications
ALTER TABLE otp_verifications
  DROP CONSTRAINT IF EXISTS otp_verifications_purpose_check;

ALTER TABLE otp_verifications
  ADD CONSTRAINT otp_verifications_purpose_check CHECK (
    purpose IN (
      'login',
      'mobile_login_2fa',
      'school_admin_login_2fa',
      'platform_login_2fa',
      'onboarding',
      'student_phone_verify',
      'transfer_consent',
      'password_reset'
    )
  );
