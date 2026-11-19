import { createContext, useContext, useEffect, useMemo } from 'react';
import type { ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AuthResponse, LoginInput, RegisterInput, User } from '@gradewise/shared';
import { ApiRequestError, api, setUnauthorizedHandler } from '@/lib/api';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (input: LoginInput) => Promise<User>;
  register: (input: RegisterInput) => Promise<User>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const ME_KEY = ['auth', 'me'] as const;

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();

  const me = useQuery({
    queryKey: ME_KEY,
    queryFn: async (): Promise<User | null> => {
      try {
        return (await api.get<AuthResponse>('/auth/me')).user;
      } catch (e) {
        if (e instanceof ApiRequestError && e.status === 401) return null;
        throw e;
      }
    },
    staleTime: 5 * 60_000,
    retry: false,
  });

  // A 401 anywhere else means the session expired: forget the user, routes redirect to /login.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      qc.setQueryData(ME_KEY, null);
    });
  }, [qc]);

  const loginMutation = useMutation({
    mutationFn: (input: LoginInput) => api.post<AuthResponse>('/auth/login', input),
    meta: { silent: true },
  });
  const registerMutation = useMutation({
    mutationFn: (input: RegisterInput) => api.post<AuthResponse>('/auth/register', input),
    meta: { silent: true },
  });
  const logoutMutation = useMutation({ mutationFn: () => api.post('/auth/logout'), meta: { silent: true } });

  const value = useMemo<AuthContextValue>(
    () => ({
      user: me.data ?? null,
      loading: me.isPending,
      login: async (input) => {
        const res = await loginMutation.mutateAsync(input);
        qc.clear();
        qc.setQueryData(ME_KEY, res.user);
        return res.user;
      },
      register: async (input) => {
        const res = await registerMutation.mutateAsync(input);
        qc.clear();
        qc.setQueryData(ME_KEY, res.user);
        return res.user;
      },
      logout: async () => {
        await logoutMutation.mutateAsync().catch(() => undefined);
        qc.clear();
        qc.setQueryData(ME_KEY, null);
      },
    }),
    [me.data, me.isPending, qc, loginMutation, registerMutation, logoutMutation],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
