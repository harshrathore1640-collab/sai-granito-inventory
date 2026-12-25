import React, { createContext, useContext } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { UserRole } from '@shared/constants';
import { apiFetch } from '@/client/lib/api';
import { queryKeys } from '@/client/lib/query-keys';

export interface ClientUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  status: 'active' | 'inactive';
  avatarUrl: string | null;
}

interface MeResponse {
  user: ClientUser | null;
  demoQuickLoginEnabled: boolean;
}

interface AuthContextValue {
  user: ClientUser | null;
  demoQuickLoginEnabled: boolean;
  isLoading: boolean;
  isAdmin: boolean;
  login: (email: string, password: string) => Promise<ClientUser>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();

  const { data, isLoading, refetch } = useQuery({
    queryKey: queryKeys.me,
    queryFn: () => apiFetch<MeResponse>('/api/auth/me'),
    staleTime: 60_000,
    retry: false,
  });

  const user = data?.user ?? null;
  const demoQuickLoginEnabled = data?.demoQuickLoginEnabled ?? false;

  const login = async (email: string, password: string) => {
    const res = await apiFetch<{ user: ClientUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    queryClient.setQueryData<MeResponse>(queryKeys.me, {
      user: res.user,
      demoQuickLoginEnabled,
    });
    await queryClient.invalidateQueries({
      predicate: (q) => q.queryKey[0] !== 'auth',
    });
    return res.user;
  };

  const logout = async () => {
    await queryClient.cancelQueries();
    await apiFetch('/api/auth/logout', { method: 'POST' });
    queryClient.setQueryData<MeResponse>(queryKeys.me, {
      user: null,
      demoQuickLoginEnabled,
    });
    queryClient.removeQueries({
      predicate: (q) => q.queryKey[0] !== 'auth',
    });
  };

  const refreshUser = async () => {
    await refetch();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        demoQuickLoginEnabled,
        isLoading,
        isAdmin: user?.role === 'admin',
        login,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
