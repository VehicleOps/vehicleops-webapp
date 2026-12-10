import { Bike, Car, Zap } from 'lucide-react';

/** API chưa có ảnh mẫu xe: khung ảnh với biểu tượng theo loại xe để phân biệt xe máy, ô tô, xe điện. */
export function VehiclePhoto({ type, large = false }: { type: string; large?: boolean }) {
  const Icon = type.startsWith('XE_MAY') ? Bike : Car;
  return (
    <div className={`photo${large ? ' photo--large' : ''}`} aria-hidden="true">
      <Icon size={large ? 96 : 56} strokeWidth={1.25} />
      {type.endsWith('_DIEN') ? <Zap className="photo__electric" size={large ? 28 : 20} /> : null}
    </div>
  );
}
