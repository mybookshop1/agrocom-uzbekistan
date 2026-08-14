// === Auth API ===
import { apiFetch, setAccessToken } from './client';
import type { UserRole } from '../types';

export interface Account {
  id: string;
  login: string;
  role: UserRole;
  scope_type: 'global' | 'region' | 'district' | 'farm';
  scope_id: string | null;
  full_name?: string | null;
  must_change_password: boolean;
  totp_enabled: boolean;
  /** Присутствует в ответах /users (provisioning); в /auth/me — нет. */
  status?: 'active' | 'disabled';
  created_at?: string;
}

interface LoginOk {
  access_token: string;
  token_type: string;
  expires_in: number;
  account: Account;
}
interface LoginChange {
  must_change_password: true;
  change_token: string;
}

export type LoginResult =
  | { kind: 'ok'; account: Account }
  | { kind: 'change_required'; change_token: string };

export async function login(loginStr: string, password: string): Promise<LoginResult> {
  const res = await apiFetch<LoginOk | LoginChange>('/auth/login', {
    method: 'POST',
    auth: false,
    body: { login: loginStr, password },
  });
  if ('must_change_password' in res && res.must_change_password) {
    return { kind: 'change_required', change_token: res.change_token };
  }
  const ok = res as LoginOk;
  setAccessToken(ok.access_token);
  return { kind: 'ok', account: ok.account };
}

/** Принудительная смена пароля (must_change_password). НЕ выдаёт токен — после неё нужен повторный login. */
export async function changePasswordForced(change_token: string, new_password: string): Promise<void> {
  await apiFetch('/auth/change-password', {
    method: 'POST',
    auth: false,
    body: { change_token, new_password },
  });
}

/** Обычная смена пароля аутентифицированным пользователем. */
export async function changePassword(current_password: string, new_password: string): Promise<void> {
  await apiFetch('/auth/change-password', {
    method: 'POST',
    body: { current_password, new_password },
  });
}

export async function me(): Promise<Account> {
  return apiFetch<Account>('/auth/me', { method: 'GET' });
}

export async function logout(): Promise<void> {
  try {
    await apiFetch('/auth/logout', { method: 'POST', auth: false });
  } catch {
    /* всё равно чистим локально */
  }
  setAccessToken(null);
}
