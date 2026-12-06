/**
 * Shared formatting and payload helpers for the Super Admin console.
 */

const STATUS_BADGE_MAP = {
  active: 'ok',
  paid: 'ok',
  resolved: 'ok',
  closed: 'ok',
  provisioned: 'ok',
  verified: 'ok',
  agreement_signed: 'ok',
  approved: 'ok',
  not_applicable: 'ok',
  low: 'ok',
  grace: 'warn',
  limited: 'warn',
  in_progress: 'warn',
  in_review: 'warn',
  verifying: 'warn',
  submitted: 'warn',
  incomplete: 'warn',
  lead: 'warn',
  contacted: 'warn',
  pending: 'warn',
  medium: 'warn',
  expired: 'danger',
  locked: 'danger',
  suspended: 'danger',
  failed: 'danger',
  refunded: 'danger',
  rejected: 'danger',
  open: 'danger',
  high: 'danger',
  critical: 'danger',
};

const PAYMENT_MODE_LABELS = {
  upi: 'UPI',
  card: 'Card',
  cash: 'Cash',
  bank_transfer: 'Bank Transfer',
};

export function statusTone(status) {
  return STATUS_BADGE_MAP[String(status || '').toLowerCase()] || '';
}

export function paymentModeLabel(mode) {
  return PAYMENT_MODE_LABELS[String(mode || '').toLowerCase()] || (mode || '—');
}

export function formatInr(amountPaise) {
  if (amountPaise === null || amountPaise === undefined || Number.isNaN(Number(amountPaise))) {
    return '—';
  }
  const rupees = Number(amountPaise) / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: rupees % 1 === 0 ? 0 : 2,
  }).format(rupees);
}

export function extractFeatureEntries(featureFlags) {
  if (!featureFlags) return [];
  if (Array.isArray(featureFlags)) {
    return featureFlags.map((key) => ({ key: String(key), enabled: true }));
  }
  if (typeof featureFlags === 'object') {
    return Object.entries(featureFlags)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, val]) => ({ key, enabled: Boolean(val) }));
  }
  return [];
}

export function formatDateTime(value) {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return String(value);
  return parsed.toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function formatDateOnly(value) {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return String(value);
  return parsed.toLocaleDateString('en-IN', { dateStyle: 'medium' });
}

export function toLocalInputValue(isoValue) {
  if (!isoValue) return '';
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) return '';
  const offsetMs = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

export function toIsoOrUndefined(localValue) {
  const trimmed = String(localValue || '').trim();
  if (!trimmed) return undefined;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return parsed.toISOString();
}

export function compactObject(obj) {
  const cleaned = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value === undefined || value === null) continue;
    if (typeof value === 'string' && value.trim() === '') continue;
    cleaned[key] = typeof value === 'string' ? value.trim() : value;
  }
  return cleaned;
}

export function normalizeSlug(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function formatFileSize(bytes) {
  const num = Number(bytes);
  if (!Number.isFinite(num) || num <= 0) return '—';
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
}
