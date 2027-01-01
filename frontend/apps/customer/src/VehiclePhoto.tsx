import { Bike, Car, Zap } from 'lucide-react';
import accent from './assets/models/hyundai-accent.jpg';
import vision from './assets/models/honda-vision.jpg';
import vios from './assets/models/toyota-vios.jpg';
import vf5 from './assets/models/vinfast-vf-5.jpg';

interface Photo {
  src: string;
  author: string;
  license: string;
  source: string;
}

const commons = (file: string) => `https://commons.wikimedia.org/wiki/File:${file}`;

// Ảnh minh họa đóng gói theo tên mẫu xe vì API chưa có ảnh. Thêm ảnh thì cập nhật cả assets/models/CREDITS.md.
const PHOTOS: Record<string, Photo> = {
  'toyota vios': { src: vios, author: 'EurovisionNim', license: 'CC BY-SA 4.0', source: commons('Toyota_Vios_(XP150)_sedan_front_view.jpg') },
  'hyundai accent': { src: accent, author: 'RL GNZLZ', license: 'CC BY-SA 2.0', source: commons('Hyundai_Accent_Design_2024_(53443284447).jpg') },
  'honda vision': { src: vision, author: 'Millermaster', license: 'CC0', source: commons('Honda_Vision_110-002.JPG') },
  'vinfast vf 5': { src: vf5, author: 'Ethan Llamas', license: 'CC BY-SA 4.0', source: commons('2025_VinFast_VF_5_in_Vinfast_Blue,_front_left.jpg') },
};

const photoOf = (name: string) => PHOTOS[name.trim().toLowerCase()];

/** Ảnh mẫu xe; mẫu chưa có ảnh thì hiện khung với biểu tượng theo loại xe. */
export function VehiclePhoto({ name, type, large = false }: { name: string; type: string; large?: boolean }) {
  const Icon = type.startsWith('XE_MAY') ? Bike : Car;
  const photo = photoOf(name);
  return (
    <div className={`photo${large ? ' photo--large' : ''}`} aria-hidden="true">
      {photo ? <img className="photo__img" src={photo.src} alt="" loading="lazy" /> : <Icon size={large ? 96 : 56} strokeWidth={1.25} />}
      {type.endsWith('_DIEN') ? <Zap className="photo__electric" size={large ? 28 : 20} /> : null}
    </div>
  );
}

/** Ghi công tác giả theo giấy phép của ảnh. Đặt ngoài thẻ mẫu xe vì thẻ đã là một liên kết. */
export function VehiclePhotoCredit({ name }: { name: string }) {
  const photo = photoOf(name);
  if (!photo) return null;
  return (
    <p className="text-small text-muted photo__credit">
      Ảnh minh họa: <a className="link" href={photo.source} target="_blank" rel="noreferrer">{photo.author}, {photo.license}</a>
    </p>
  );
}
