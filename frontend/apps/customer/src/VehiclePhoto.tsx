import { Car, Zap } from 'lucide-react';
import accent from './assets/models/hyundai-accent.webp';
import vision from './assets/models/honda-vision.webp';
import vios from './assets/models/toyota-vios.webp';
import feliz from './assets/models/vinfast-feliz-s.webp';
import vf5 from './assets/models/vinfast-vf-5.webp';
import scooterPlaceholder from './assets/models/xe-may-tam.webp';

interface Photo {
  src: string;
  author: string;
  license: string;
  source: string;
  /** Sửa đổi so với ảnh gốc; giấy phép CC BY-SA yêu cầu nêu ra. */
  changes?: string;
  /** `object-position` riêng khi vị trí cắt mặc định làm mất một phần xe. */
  position?: string;
  /** Ảnh nền trắng: cần đường viền để không lẫn vào thân thẻ. */
  whiteBackground?: boolean;
  /** Ảnh rộng hơn khung 3:2 và xe chiếm gần hết chiều ngang: điện thoại thu vừa khung thay vì cắt hai đầu xe. */
  wide?: boolean;
}

const commons = (file: string) => `https://commons.wikimedia.org/wiki/File:${file}`;

// Ảnh minh họa đóng gói theo tên mẫu xe vì API chưa có ảnh. Thêm ảnh thì cập nhật cả assets/models/CREDITS.md.
const PHOTOS: Record<string, Photo> = {
  'toyota vios': { src: vios, author: 'EurovisionNim', license: 'CC BY-SA 4.0', changes: 'đã làm mờ biển số', source: commons('Toyota_Vios_(XP150)_sedan_front_view.jpg'), wide: true },
  'hyundai accent': { src: accent, author: 'RL GNZLZ', license: 'CC BY-SA 2.0', source: commons('Hyundai_Accent_Design_2024_(53443284447).jpg'), wide: true },
  'honda vision': { src: vision, author: 'Millermaster', license: 'CC0', source: commons('Honda_Vision_110-002.JPG') },
  'vinfast feliz s': { src: feliz, author: 'VinFast', license: 'dùng cho mục đích học tập', source: 'https://vinfastauto.com/vn_vi/tong-quan-xe-may-dien-vinfast-feliz-s', whiteBackground: true },
  'vinfast vf 5': { src: vf5, author: 'Bún bòa', license: 'CC0', changes: 'đã xóa số trên biển', source: commons('VinFast_VF5.jpg'), position: '50% 28%' },
};

const photoOf = (name: string) => PHOTOS[name.trim().toLowerCase()];

/** Ảnh mẫu xe. Chưa có ảnh: xe máy hiện hình minh họa, ô tô hiện biểu tượng. */
export function VehiclePhoto({ name, type, large = false }: { name: string; type: string; large?: boolean }) {
  const photo = photoOf(name);
  const placeholder = !photo && type.startsWith('XE_MAY');
  const modifier = `${large ? ' photo--large' : ''}${photo?.whiteBackground ? ' photo--white' : ''}${photo?.wide ? ' photo--wide' : ''}${placeholder ? ' photo--placeholder' : ''}`;
  return (
    <div className={`photo${modifier}`} aria-hidden="true">
      {photo ? <img className="photo__img" src={photo.src} alt="" loading="lazy" style={photo.position ? { objectPosition: photo.position } : undefined} />
        : placeholder ? <img className="photo__img" src={scooterPlaceholder} alt="" loading="lazy" />
        : <Car size={large ? 96 : 56} strokeWidth={1.25} />}
      {type.endsWith('_DIEN') ? <Zap className="photo__electric" size={large ? 28 : 20} /> : null}
    </div>
  );
}

/** Ghi công tác giả theo giấy phép của ảnh. Đặt ngoài thẻ mẫu xe vì thẻ đã là một liên kết. */
export function VehiclePhotoCredit({ name, type }: { name: string; type: string }) {
  const photo = photoOf(name);
  if (!photo) return type.startsWith('XE_MAY') ? <p className="text-small text-muted photo__credit">Hình minh họa, chưa có ảnh của mẫu xe này.</p> : null;
  return (
    <p className="text-small text-muted photo__credit">
      Ảnh minh họa: <a className="link" href={photo.source} target="_blank" rel="noreferrer">{photo.author}, {photo.license}</a>{photo.changes ? `, ${photo.changes}` : ''}
    </p>
  );
}
