import { ApiError } from '@vehicleops/api-client';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { api, refreshAccessToken, setAccessToken, setSessionLostHandler } from '../api/client';
import type { LoginResponse, Me } from '../api/types';
import { consentsQuery } from '../queries';

export type SessionState =
  | { status: 'loading' }
  | { status: 'anonymous' }
  | { status: 'authenticated'; user: Me };

interface SessionApi {
  state: SessionState;
  login: (identifier: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  /** Cập nhật hồ sơ sau khi sửa (KH-18). */
  setUser: (user: Me) => void;
}

const SessionContext = createContext<SessionApi | null>(null);

async function restoreSession(queryClient: QueryClient): Promise<Me | null> {
  const token = await refreshAccessToken();
  if (!token) return null;
  // Nạp trước sự đồng ý song song với /me để trang không phải chờ nối đuôi. prefetchQuery bỏ qua lỗi.
  void queryClient.prefetchQuery(consentsQuery);
  const discard = () => queryClient.removeQueries({ queryKey: consentsQuery.queryKey });
  try {
    const user = (await api.get<Me>('/me')).data;
    if (user.aud === 'customer') return user;
    setAccessToken(null);
    discard();
    return null;
  } catch {
    discard();
    return null;
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ status: 'loading' });
  const queryClient = useQueryClient();
  // Cookie refresh chỉ dùng được một lần: khởi động phiên chỉ chạy một lần dù React chạy effect hai lần (StrictMode).
  const bootstrap = useRef<Promise<Me | null> | null>(null);

  useEffect(() => {
    setSessionLostHandler(() => {
      queryClient.clear();
      setState({ status: 'anonymous' });
    });
    bootstrap.current ??= restoreSession(queryClient);
    let active = true;
    void bootstrap.current.then((user) => {
      if (active) setState(user ? { status: 'authenticated', user } : { status: 'anonymous' });
    });
    return () => {
      active = false;
    };
  }, [queryClient]);

  const login = useCallback(async (identifier: string, password: string) => {
    const res = await api.post<LoginResponse>('/auth/login', {
      anonymous: true,
      body: { identifier, password, audience: 'customer' },
    });
    if (res.data.user.aud !== 'customer') throw new ApiError(401, undefined);
    setAccessToken(res.data.accessToken);
    setState({ status: 'authenticated', user: res.data.user });
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      setAccessToken(null);
      queryClient.clear();
      setState({ status: 'anonymous' });
    }
  }, [queryClient]);

  const setUser = useCallback((user: Me) => setState({ status: 'authenticated', user }), []);

  const value = useMemo(() => ({ state, login, logout, setUser }), [state, login, logout, setUser]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionApi {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession phải nằm trong SessionProvider');
  return ctx;
}
