import { createApiClient } from '@vehicleops/api-client';

/** Access token chỉ nằm trong bộ nhớ, không lưu localStorage (CLAUDE.md Mục 11.1). */
let accessToken: string | null = null;
let onSessionLost: () => void = () => {};

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function setSessionLostHandler(handler: () => void) {
  onSessionLost = handler;
}

export const isDemoApi = () => import.meta.env.MODE === 'demo';

export const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '/api/v1';

/** Lấy access token mới từ cookie refresh (httpOnly). Trả null khi cookie sai hoặc hết hạn. */
export async function refreshAccessToken(): Promise<string | null> {
  try {
    const res = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { accessToken: string; aud?: string };
    accessToken = data.aud && data.aud !== 'customer' ? null : data.accessToken;
    return accessToken;
  } catch {
    return null;
  }
}

export const api = createApiClient({
  baseUrl: API_BASE,
  getAccessToken: () => accessToken,
  refresh: refreshAccessToken,
  onUnauthenticated: () => {
    accessToken = null;
    onSessionLost();
  },
});
