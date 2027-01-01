import { useSession } from '../session/SessionProvider';

/** KH-17 Hồ sơ tài khoản. Điều hướng tài khoản và Đăng xuất nằm ở AccountLayout. */
export function ProfilePage() {
  const { state } = useSession();
  if (state.status !== 'authenticated') return null;
  const { user } = state;

  return (
    <div className="stack">
      <h1 className="text-h1" style={{ margin: 0 }}>Tài khoản</h1>
      <section className="panel stack" aria-label="Thông tin cơ bản">
        <p className="text-title" style={{ margin: 0 }}>{user.displayName}</p>
        <dl className="kv">
          <dt>Email</dt>
          <dd>{user.email ?? 'Chưa có'}</dd>
          <dt>Số điện thoại</dt>
          <dd>{user.phone ?? 'Chưa có'}</dd>
        </dl>
      </section>
    </div>
  );
}
