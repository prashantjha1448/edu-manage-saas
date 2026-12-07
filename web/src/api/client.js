const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1';

const DEFAULT_GET_CACHE_TTL_MS = 10_000;
const RETRYABLE_STATUSES = new Set([429, 502, 503, 504]);
const MAX_RETRY_ATTEMPTS = 2;

let accessToken = null;
let onUnauthorizedCallback = null;
let refreshPromise = null;

const inFlightGets = new Map();
const getResponseCache = new Map();

export const clearApiCache = (pathPrefix = '') => {
  if (!pathPrefix) {
    getResponseCache.clear();
    return;
  }
  for (const key of getResponseCache.keys()) {
    if (key.includes(pathPrefix)) {
      getResponseCache.delete(key);
    }
  }
};

export const setAccessToken = (token) => {
  const next = token || null;
  if (next !== accessToken) {
    getResponseCache.clear();
  }
  accessToken = next;
};

export const getAccessToken = () => accessToken;

export const setOnUnauthorized = (cb) => {
  onUnauthorizedCallback = cb;
};

const sleep = (ms) => new Promise((resolve) => globalThis.setTimeout(resolve, ms));

const parseRetryAfterSeconds = (res, json) => {
  if (json?.retryAfterSeconds && Number.isFinite(Number(json.retryAfterSeconds))) {
    return Math.max(1, Number(json.retryAfterSeconds));
  }
  const raw = res?.headers?.get?.('Retry-After');
  if (!raw) return null;
  const num = Number(raw);
  if (Number.isFinite(num) && num > 0) return Math.ceil(num);
  const dateMs = Date.parse(raw);
  if (Number.isFinite(dateMs)) {
    return Math.max(1, Math.ceil((dateMs - Date.now()) / 1000));
  }
  return null;
};

const computeBackoffMs = (attempt, retryAfterSeconds) => {
  const baseMs = retryAfterSeconds
    ? Math.min(6000, retryAfterSeconds * 1000)
    : Math.min(6000, 400 * (2 ** attempt));
  const jitter = 0.8 + Math.random() * 0.4;
  return Math.round(baseMs * jitter);
};

async function refreshAccessToken() {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return false;
      const json = await res.json();
      const newToken = json?.data?.accessToken;
      if (!newToken) return false;
      accessToken = newToken;
      return true;
    } catch {
      return false;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

async function executeRequestWithRetry(path, options, { skipAuthRefresh = false } = {}) {
  const method = String(options.method || 'GET').toUpperCase();
  const canRetry = method === 'GET' || method === 'HEAD';

  for (let attempt = 0; attempt <= (canRetry ? MAX_RETRY_ATTEMPTS : 0); attempt += 1) {
    const headers = {
      Accept: 'application/json',
      ...(options.body && !(options.body instanceof FormData)
        ? { 'Content-Type': 'application/json' }
        : {}),
      ...(options.headers || {}),
    };

    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }

    let res;
    try {
      res = await fetch(`${API_BASE}${path}`, {
        ...options,
        method,
        headers,
        credentials: 'include',
      });
    } catch (networkErr) {
      if (canRetry && attempt < MAX_RETRY_ATTEMPTS) {
        await sleep(computeBackoffMs(attempt, null));
        continue;
      }
      throw networkErr;
    }

    if (res.status === 401 && !skipAuthRefresh && !path.startsWith('/auth/login')) {
      const ok = await refreshAccessToken();
      if (ok) {
        return executeRequestWithRetry(path, options, { skipAuthRefresh: true });
      }
      accessToken = null;
      getResponseCache.clear();
      onUnauthorizedCallback?.();
    }

    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }

    if (!res.ok) {
      const retryAfterSeconds = parseRetryAfterSeconds(res, json);
      if (canRetry && RETRYABLE_STATUSES.has(res.status) && attempt < MAX_RETRY_ATTEMPTS) {
        await sleep(computeBackoffMs(attempt, retryAfterSeconds));
        continue;
      }

      const fallbackMessage =
        res.status === 429
          ? `Too many requests. Please wait ${retryAfterSeconds || 15} seconds and try again.`
          : `Request failed (${res.status})`;
      const err = new Error(json?.message || fallbackMessage);
      err.status = res.status;
      err.code = json?.code;
      err.retryAfterSeconds = retryAfterSeconds;
      err.errors = json?.errors || [];
      throw err;
    }

    return json;
  }
}

export async function apiRequest(
  path,
  options = {},
  { skipAuthRefresh = false, bypassCache = false, cacheTtlMs = DEFAULT_GET_CACHE_TTL_MS } = {}
) {
  const method = String(options.method || 'GET').toUpperCase();
  const isGet = method === 'GET' && !options.body;
  const cacheKey = `${accessToken ? accessToken.slice(-16) : 'anon'}:${path}`;

  if (isGet) {
    if (!bypassCache && cacheTtlMs > 0) {
      const cached = getResponseCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        return cached.data;
      }
    }
    if (inFlightGets.has(cacheKey)) {
      return inFlightGets.get(cacheKey);
    }

    const promise = executeRequestWithRetry(path, options, { skipAuthRefresh })
      .then((json) => {
        if (cacheTtlMs > 0) {
          if (getResponseCache.size > 120) {
            const firstKey = getResponseCache.keys().next().value;
            if (firstKey) getResponseCache.delete(firstKey);
          }
          getResponseCache.set(cacheKey, {
            data: json,
            expiresAt: Date.now() + cacheTtlMs,
          });
        }
        return json;
      })
      .finally(() => {
        inFlightGets.delete(cacheKey);
      });

    inFlightGets.set(cacheKey, promise);
    return promise;
  }

  const res = await executeRequestWithRetry(path, options, { skipAuthRefresh });
  const schoolMatch = String(path).match(/^\/schools\/(\d+)/);
  clearApiCache(schoolMatch ? `/schools/${schoolMatch[1]}` : '');
  return res;
}
