/**
 * Shared formatting and payload helpers for the Super Admin console.
 */

const STATUS_BADGE_MAP = {
  active: 'ok',
  provisioned: 'ok',
  grace: 'warn',
  limited: 'warn',
  contacted: 'warn',
  pending: 'warn',
  expired: 'danger',
  locked: 'danger',
  rejected: 'danger',
};

export function statusTone(status) {
  return STATUS_BADGE_MAP[String(status || '').toLowerCase()] || '';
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
