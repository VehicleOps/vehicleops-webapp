import { ApiError } from '@vehicleops/api-client';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { internalApi, refreshAccessToken, setAccessToken, setSessionLostHandler } from './client';
import type { InternalUser } from './roles';

export type InternalSessionState =
  | { status: 'loading' }
  | { status: 'anonymous' }
  | { status: 'authenticated'; user: InternalUser };

interface InternalSessionApi {
  state: InternalSessionState;
  /** Trả hồ sơ để nơi gọi quyết định đi đâu (một vai trò, nhiều vai trò, chưa gán). */
  login: (identifier: string, password: string) => Promise<InternalUser>;
  /** NB-00c và "Đổi phân hệ": đặt phân hệ đang dùng cho phiên. */
  switchRole: (role: string) => Promise<void>;
  logout: () => Promise<void>;
}

const Ctx = createContext<InternalSessionApi | null>(null);

async function restoreSession(): Promise<InternalUser | null> {
  if (!(await refreshAccessToken())) return null;
  try {
    const me = (await internalApi.get<InternalUser>('/me')).data;
    if (me.aud === 'internal') return me;
    setAccessToken(null);
    return null;
  } catch {
    return null;
  }
}

export function InternalSessionProvider({ children, onSessionCleared }: { children: ReactNode; onSessionCleared?: () => void }) {
  const [state, setState] = useState<InternalSessionState>({ status: 'loading' });
  // Cookie refresh dùng một lần: chỉ khởi động phiên một lần dù StrictMode chạy effect hai lần.
  const bootstrap = useRef<Promise<InternalUser | null> | null>(null);

  useEffect(() => {
    setSessionLostHandler(() => {
      onSessionCleared?.();
      setState({ status: 'anonymous' });
    });
    bootstrap.current ??= restoreSession();
    let active = true;
    void bootstrap.current.then((user) => {
      if (active) setState(user ? { status: 'authenticated', user } : { status: 'anonymous' });
    });
    return () => {
      active = false;
    };
  }, [onSessionCleared]);

  const login = useCallback(async (identifier: string, password: string) => {
    const res = await internalApi.post<{ accessToken: string; user: InternalUser }>('/auth/login', {
      anonymous: true,
      body: { identifier, password, audience: 'internal' },
    });
    if (res.data.user.aud !== 'internal') throw new ApiError(401, undefined);
    setAccessToken(res.data.accessToken);
    setState({ status: 'authenticated', user: res.data.user });
    return res.data.user;
  }, []);

  const switchRole = useCallback(async (role: string) => {
    await internalApi.post('/auth/switch-role', { body: { role } });
    const me = (await internalApi.get<InternalUser>('/me')).data;
    if (me.aud !== 'internal' || me.role !== role) throw new Error('Chưa chuyển được vai trò.');
    setState({ status: 'authenticated', user: me });
  }, []);

  const logout = useCallback(async () => {
    try {
      await internalApi.post('/auth/logout');
    } finally {
      setAccessToken(null);
      onSessionCleared?.();
      setState({ status: 'anonymous' });
    }
  }, [onSessionCleared]);

  const value = useMemo(() => ({ state, login, switchRole, logout }), [state, login, switchRole, logout]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useInternalSession(): InternalSessionApi {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useInternalSession phải nằm trong InternalSessionProvider');
  return ctx;
}
