import { Banner } from '@vehicleops/ui';
import { useOnlineNow } from './lib';

/** Khi ngoại tuyến, màn đọc bản lưu gần nhất và ghi giờ dữ liệu (Mục 11.4: "Dữ liệu lúc HH:mm"). */
export function StaleNotice({ updatedAt }: { updatedAt: number }) {
  const online = useOnlineNow();
  if (online || !updatedAt) return null;
  const time = new Date(updatedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Ho_Chi_Minh' });
  return <Banner tone="warning">Đang ngoại tuyến. Dữ liệu lúc {time}.</Banner>;
}
