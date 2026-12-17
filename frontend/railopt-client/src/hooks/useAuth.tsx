import React, { createContext, useContext, useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../services/apiClient';
import type { AuthMeResponse, UserInfo } from '../types/api';

interface AuthContextValue {
  user: UserInfo | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  isAdmin: boolean;
  refreshAuth: () => Promise<void>;
  logout: () => Promise<void>;
  darkMode: boolean;
  toggleDarkMode: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('railopt-theme') === 'dark';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    localStorage.setItem('railopt-theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  const { data, isLoading } = useQuery({
    queryKey: ['auth-me'],
    queryFn: () => apiFetch<AuthMeResponse>('/api/auth/me'),
    staleTime: 60_000,
    retry: false,
  });

  const refreshAuth = async () => {
    await queryClient.invalidateQueries({ queryKey: ['auth-me'] });
  };

  const logout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    queryClient.setQueryData(['auth-me'], { authenticated: false, user: null });
    await queryClient.invalidateQueries();
  };

  return (
    <AuthContext.Provider
      value={{
        user: data?.user ?? null,
        isLoading,
        isAuthenticated: Boolean(data?.authenticated && data?.user),
        isAdmin: Boolean(data?.user?.isAdmin),
        refreshAuth,
        logout,
        darkMode,
        toggleDarkMode: () => setDarkMode((d) => !d),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
