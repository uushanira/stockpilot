import { useQuery } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react';
import { getCurrentUser, loginRequest, type LoginInput } from '@/api/auth';
import { setAccessToken, setSessionExpiredHandler } from '@/api/client';
import { queryClient } from '@/providers/query-provider';
import type { UserProfile } from '@/types/api';

interface AuthContextValue {
  user: UserProfile | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (input: LoginInput) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [tokenPresent, setTokenPresent] = useState(false);
  const profile = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: getCurrentUser,
    enabled: tokenPresent,
    retry: false,
  });

  useEffect(() => {
    if (profile.data) setUser(profile.data);
  }, [profile.data]);

  const logout = useCallback(() => {
    setAccessToken(null);
    setTokenPresent(false);
    setUser(null);
    void queryClient.cancelQueries();
    queryClient.clear();
  }, []);

  useEffect(() => {
    setSessionExpiredHandler(logout);
    return () => setSessionExpiredHandler(undefined);
  }, [logout]);

  const login = useCallback(async (input: LoginInput) => {
    const result = await loginRequest(input);
    setAccessToken(result.accessToken);
    setTokenPresent(true);
    setUser(result.user);
    queryClient.setQueryData(['auth', 'me'], result.user);
    try {
      const currentUser = await getCurrentUser();
      setUser(currentUser);
      queryClient.setQueryData(['auth', 'me'], currentUser);
    } catch (error) {
      logout();
      throw error;
    }
  }, [logout]);

  const value = useMemo<AuthContextValue>(() => ({
    user: user ?? profile.data ?? null,
    isAuthenticated: Boolean(user ?? profile.data),
    isLoading: tokenPresent && profile.isPending,
    login,
    logout,
  }), [user, profile.data, tokenPresent, profile.isPending, login, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
