import { apiFetch } from './client';
import type { AuthUser } from '../../types/booking';

export interface LoginPayload {
  identifier: string;
  password: string;
}

export interface LoginResponse {
  jwt: string;
  user: AuthUser;
}

export async function login(payload: LoginPayload): Promise<LoginResponse> {
  return apiFetch<LoginResponse>('/api/auth/local', {
    method: 'POST',
    body: payload,
    noAuth: true,
  });
}

export async function getMe(): Promise<AuthUser> {
  return apiFetch<AuthUser>('/api/users/me');
}
