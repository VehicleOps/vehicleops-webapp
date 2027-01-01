// Khai báo kiểu cho tệp ảnh phải đi cùng tệp này để các ứng dụng dùng gói đều thấy.
// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="./assets.d.ts" />
import logoUrl from './assets/logo.webp';
import logoOnDarkUrl from './assets/logo-on-dark.webp';

/** Logo VehicleOps (biểu tượng và chữ). `decorative` khi tên đã có ở nơi khác trên cùng màn. */
export function Logo({ height = 28, decorative = false, onDark = false }: { height?: number; decorative?: boolean; onDark?: boolean }) {
  return <img src={onDark ? logoOnDarkUrl : logoUrl} alt={decorative ? '' : 'VehicleOps'} height={height} width={Math.round(height * (423 / 96))} style={{ display: 'block', maxWidth: '100%', objectFit: 'contain' }} />;
}
