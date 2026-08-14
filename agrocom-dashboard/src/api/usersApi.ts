// === Account provisioning API (super_admin & scoped admins) ===
import { apiFetch } from './client';
import type { Account } from './authApi';
import type { UserRole } from '../types';

export interface CreateUserDto {
  login: string;
  password: string;
  role: UserRole;
  scope_type: 'global' | 'region' | 'district' | 'farm';
  scope_id?: string;
  full_name?: string;
}

export async function createUser(dto: CreateUserDto): Promise<Account> {
  return apiFetch<Account>('/users', { method: 'POST', body: dto });
}

export async function listUsers(): Promise<Account[]> {
  return apiFetch<Account[]>('/users', { method: 'GET' });
}

export async function setStatus(id: string, status: 'active' | 'disabled'): Promise<Account> {
  return apiFetch<Account>(`/users/${id}/status`, { method: 'PATCH', body: { status } });
}

export async function resetPassword(id: string): Promise<{ temporary_password: string }> {
  return apiFetch<{ temporary_password: string }>(`/users/${id}/reset-password`, { method: 'POST' });
}
