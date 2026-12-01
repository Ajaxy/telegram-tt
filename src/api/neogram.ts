import { clearNeoGramSession, getStoredNeoGramSession } from './neogram';

export const NEOGRAM_API_BASE_URL = 'https://tg-api.matveyverus9.workers.dev';

export type EconomySnapshot = {
  stars: number;
  starsLevel: number;
  gram: number;
  gramLevel: number;
};

export type NeoGramSession = {
  token: string;
  user?: {
    id?: string | number;
    name?: string;
    phone?: string;
  };
};

async function request<T>(path: string, token?: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set('Accept', 'application/json');
  if (init?.body) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const response = await fetch(`${NEOGRAM_API_BASE_URL}${path}`, {
    ...init,
    headers,
  });
  const payload = await response.json().catch(() => undefined) as T | { error?: string; message?: string } | undefined;
  if (!response.ok) {
    const errorPayload = payload as { error?: string; message?: string } | undefined;
    throw new Error(errorPayload?.message || errorPayload?.error || `Ошибка API (${response.status})`);
  }
  return payload as T;
}

export async function validateNeoGramSession(token?: string) {
  // Never send an empty credential. The caller can render the login form immediately in that case.
  if (!token) return undefined;
  try {
    const result = await request<{ valid?: boolean; token?: string; accessToken?: string; user?: NeoGramSession['user'] }>(
      '/auth/session', token,
    );
    if (result.valid === false) {
      clearNeoGramSession();
      return undefined;
    }
    return { token: result.token || result.accessToken || token, user: result.user } satisfies NeoGramSession;
  } catch (err) {
    if (err instanceof Error && /401|403/.test(err.message)) clearNeoGramSession();
    throw err;
  }
}

export async function requestNeoGramPin(phone: string) {
  return request<{ success?: boolean; message?: string }>('/auth/login', undefined, {
    method: 'POST',
    body: JSON.stringify({ phone }),
  });
}

export async function verifyNeoGramPin(phone: string, pin: string) {
  const result = await request<{ token?: string; accessToken?: string; access_token?: string; user?: NeoGramSession['user'] }>(
    '/auth/pin', undefined, {
      method: 'POST',
      body: JSON.stringify({ phone, pin }),
    },
  );
  const token = result.token || result.accessToken || result.access_token;
  if (!token) throw new Error('Сервер не вернул токен сессии.');
  return { token, user: result.user } satisfies NeoGramSession;
}

export async function fetchEconomy(token: string): Promise<EconomySnapshot> {
  const result = await request<Partial<EconomySnapshot> & {
    balance?: { stars?: number; gram?: number };
    levels?: { stars?: number; gram?: number };
  }>('/economy/balance', token);
  return {
    stars: result.stars ?? result.balance?.stars ?? 0,
    starsLevel: result.starsLevel ?? result.levels?.stars ?? 0,
    gram: result.gram ?? result.balance?.gram ?? 0,
    gramLevel: result.gramLevel ?? result.levels?.gram ?? 0,
  };
}

export function getSavedSessionToken() {
  return getStoredNeoGramSession();
}
