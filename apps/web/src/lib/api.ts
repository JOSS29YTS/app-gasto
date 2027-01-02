import { useAppStore, type AuthUser } from '../store/useAppStore';

const API_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:4000';

let refreshInFlight: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    const { refreshToken, setAccessToken, setRefreshToken, logout } = useAppStore.getState();

    let res: Response;
    try {
      res = await fetch(`${API_URL}/api/v1/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(refreshToken ? { refreshToken } : {}),
      });
    } catch {
      // Error de red o sin conexión: mantener la sesión local sin cerrar sesión
      return null;
    }

    if (res.status === 401 || res.status === 403) {
      logout();
      return null;
    }

    if (!res.ok) {
      // Errores temporales del servidor (ej. 502/503/504 en arranque de Render o 429): no cerrar sesión
      return null;
    }

    const data = (await res.json()) as { accessToken: string; refreshToken?: string };
    setAccessToken(data.accessToken);
    if (data.refreshToken) {
      setRefreshToken(data.refreshToken);
    }
    return data.accessToken;
  })().finally(() => {
    refreshInFlight = null;
  });

  return refreshInFlight;
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const isAuthPath = path.startsWith('/api/v1/auth/');
  let state = useAppStore.getState();

  // Al reabrir la app/PWA, el accessToken en memoria está vacío: refrescar proactivamente
  let didRefresh = false;
  if (!state.accessToken && state.mode === 'cloud' && !isAuthPath) {
    didRefresh = true;
    await refreshAccessToken();
    state = useAppStore.getState();
    if (!state.accessToken) {
      throw new Error('No se pudo renovar la sesión. Verifica tu conexión.');
    }
  }

  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (state.accessToken) {
    headers.set('Authorization', `Bearer ${state.accessToken}`);
  }

  let res = await fetch(`${API_URL}${path}`, {
    ...init,
    credentials: 'include',
    headers,
  });

  if (res.status === 401 && !didRefresh && state.mode === 'cloud' && !isAuthPath) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      headers.set('Authorization', `Bearer ${newToken}`);
      res = await fetch(`${API_URL}${path}`, {
        ...init,
        credentials: 'include',
        headers,
      });
    }
  }

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({ error: 'Error de conexión con el servidor' }));
    throw new Error((errBody as { error?: string }).error ?? `HTTP ${res.status}`);
  }

  return (await res.json()) as T;
}

export interface AuthResponse {
  user: AuthUser;
  accessToken: string;
  refreshToken: string;
}

export const authApi = {
  register: (payload: { email: string; password: string; fullName: string }) =>
    apiFetch<AuthResponse>('/api/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (payload: { email: string; password: string; deviceInfo?: string }) =>
    apiFetch<AuthResponse>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  logout: (refreshToken?: string | null) =>
    apiFetch<{ ok: boolean }>('/api/v1/auth/logout', {
      method: 'POST',
      body: JSON.stringify(refreshToken ? { refreshToken } : {}),
    }),
  forgotPassword: (email: string) =>
    apiFetch<{ ok: boolean; message: string }>('/api/v1/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),
  resetPassword: (payload: { email: string; code: string; newPassword: string }) =>
    apiFetch<{ ok: boolean; message: string }>('/api/v1/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
