import { clearTokens, getAccessToken, getRefreshToken, saveTokens } from './token';

export const API_BASE = process.env.NEXT_PUBLIC_API_BASE || '/api/v1';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = 'ApiError';
  }
}

interface ApiOptions extends Omit<RequestInit, 'body'> {
  body?: any;
  auth?: boolean;
  retry?: boolean;
}

let refreshPromise: Promise<boolean> | null = null;

async function refreshAccessToken(): Promise<boolean> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    const refresh = getRefreshToken();
    if (!refresh) return false;
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: refresh }),
      });
      if (!res.ok) return false;
      const data = await res.json();
      if (data.access_token && data.refresh_token) {
        saveTokens(data.access_token, data.refresh_token);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  })();
  try {
    const ok = await refreshPromise;
    if (!ok) {
      clearTokens();
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('vg:logout'));
    }
    return ok;
  } finally {
    refreshPromise = null;
  }
}

async function parseError(res: Response): Promise<string> {
  try {
    const data = await res.json();
    if (typeof data?.detail === 'string') return data.detail;
    if (Array.isArray(data?.detail)) return data.detail.map((d: any) => d.msg || JSON.stringify(d)).join('; ');
    return data?.message || `请求失败 (${res.status})`;
  } catch {
    return res.status === 502 || res.status === 503 || res.status === 504 ? '服务暂时不可用，请稍后重试' : `请求失败 (${res.status})`;
  }
}

export async function api<T = any>(path: string, options: ApiOptions = {}): Promise<T> {
  const { body, auth = true, retry = true, headers, ...rest } = options;
  const buildHeaders = (): Record<string, string> => {
    const h: Record<string, string> = { ...(headers as Record<string, string> | undefined) };
    if (body !== undefined && !(body instanceof FormData)) h['Content-Type'] = 'application/json';
    if (auth) {
      const token = getAccessToken();
      if (token) h['Authorization'] = `Bearer ${token}`;
    }
    return h;
  };
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...rest,
      headers: buildHeaders(),
      body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, '网络连接失败，请检查网络或稍后重试');
  }
  if (res.status === 401 && auth && retry && getRefreshToken()) {
    const ok = await refreshAccessToken();
    if (ok) {
      return api<T>(path, { ...options, retry: false });
    }
  }
  if (!res.ok) {
    throw new ApiError(res.status, await parseError(res));
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  if (!text) return undefined as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    return text as unknown as T;
  }
}

export async function downloadFile(path: string, filename: string, options: ApiOptions = {}): Promise<void> {
  const { auth = true, retry = true, headers, ...rest } = options;
  const doFetch = () =>
    fetch(`${API_BASE}${path}`, {
      ...rest,
      headers: {
        ...(headers as Record<string, string> | undefined),
        ...(auth && getAccessToken() ? { Authorization: `Bearer ${getAccessToken()}` } : {}),
      },
    });
  let res = await doFetch();
  if (res.status === 401 && auth && retry && getRefreshToken()) {
    const ok = await refreshAccessToken();
    if (ok) res = await doFetch();
  }
  if (!res.ok) throw new ApiError(res.status, await parseError(res));
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
