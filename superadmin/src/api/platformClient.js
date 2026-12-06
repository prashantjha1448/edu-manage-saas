const API_BASE =
  (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '') || '/api/v1';

let platformAccessToken = null;
let onUnauthorizedCallback = null;

export function setPlatformAccessToken(token) {
  platformAccessToken = token || null;
}

export function setPlatformUnauthorizedHandler(cb) {
  onUnauthorizedCallback = cb;
}

async function tryRefreshPlatformToken() {
  const res = await fetch(`${API_BASE}/platform/auth/refresh`, {
    method: 'POST',
    credentials: 'include',
  });
  if (!res.ok) return null;
  const json = await res.json();
  const nextToken = json?.data?.accessToken || null;
  if (nextToken) {
    platformAccessToken = nextToken;
  }
  return nextToken;
}

export async function platformRequest(path, options = {}, { skipAuthRefresh = false } = {}) {
  const url = `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
  const headers = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(options.headers || {}),
  };

  if (platformAccessToken) {
    headers.Authorization = `Bearer ${platformAccessToken}`;
  }

  let res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (res.status === 401 && !skipAuthRefresh) {
    const refreshed = await tryRefreshPlatformToken();
    if (refreshed) {
      res = await fetch(url, {
        ...options,
        headers: {
          ...headers,
          Authorization: `Bearer ${refreshed}`,
        },
        credentials: 'include',
      });
    } else if (onUnauthorizedCallback) {
      onUnauthorizedCallback();
    }
  }

  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }

  if (!res.ok) {
    const detail = json?.errors?.map((e) => `${e.field}: ${e.message}`).join(' • ');
    throw new Error(detail ? `${json.message}: ${detail}` : json?.message || `HTTP ${res.status}`);
  }

  return json;
}

export async function platformData(path, { method = 'GET', body } = {}) {
  const res = await platformRequest(path, {
    method,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  return res?.data;
}
