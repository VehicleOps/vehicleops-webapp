import { INSPECTION_GROUP_LABEL } from '@vehicleops/domain';
import type { UploadRef } from '@vehicleops/offline';

/** Sáu nhóm của biên bản, theo thứ tự (CLAUDE.md Mục 1.4; mã nhóm theo demo-api). */
export const GROUPS = ['ODO', 'NHIEN_LIEU', 'NGOAI_THAT', 'AN_TOAN', 'NOI_THAT', 'PHU_KIEN'] as const;
export type Group = (typeof GROUPS)[number];

export const GROUP_LABEL: Record<Group, string> = INSPECTION_GROUP_LABEL;

/** Mục kiểm của từng nhóm có danh sách kiểm; ODO và nhiên liệu chỉ có số. */
export const GROUP_ITEMS: Partial<Record<Group, { code: string; label: string }[]>> = {
  NGOAI_THAT: [{ code: 'VO', label: 'Vỏ xe' }, { code: 'LOP', label: 'Lốp' }, { code: 'DEN', label: 'Đèn' }],
  AN_TOAN: [{ code: 'PHANH', label: 'Phanh' }, { code: 'COI', label: 'Còi' }, { code: 'GUONG', label: 'Gương' }],
  NOI_THAT: [{ code: 'VE_SINH', label: 'Vệ sinh nội thất' }, { code: 'GHE', label: 'Ghế, tựa lưng' }],
  PHU_KIEN: [{ code: 'GIAY_TO_XE', label: 'Giấy tờ xe' }, { code: 'PHU_KIEN_DU', label: 'Phụ kiện đủ (mũ, gương, cáp sạc nếu có)' }],
};

/** Số ảnh tối thiểu của nhóm (Mục 7.3 TN-12, `[PROPOSED]`): ngoại thất 4 ảnh, đồng hồ 1 ảnh. */
export const MIN_PHOTOS: Partial<Record<Group, number>> = { ODO: 1, NGOAI_THAT: 4 };

export type Condition = 'OK' | 'DAMAGED';
/** `ref` là ảnh đang chờ tải (`$upload`) hoặc mã tệp đã có trên máy chủ; chuỗi đi qua hàng đợi nguyên vẹn, không tải lại. */
export interface PhotoRef { ref: UploadRef | string; name: string }
export const photoId = (p: PhotoRef) => (typeof p.ref === 'string' ? p.ref : p.ref.$upload);
export interface SectionState {
  saved: boolean;
  odo: string;
  energy: string;
  items: Record<string, { condition: Condition; note: string }>;
  photos: PhotoRef[];
}
export type SectionMap = Record<Group, SectionState>;
export interface InspectionDraft {
  started: boolean;
  sections: SectionMap;
  /** `false`: chưa sửa gì trên máy này (bản vừa tạo hoặc chép từ máy chủ). */
  edited?: boolean;
  origin?: 'new' | 'server';
}
export interface ServerSection { items?: { code: string; condition: string; note?: string }[]; odo?: number; energyLevel?: number; photoFileIds?: string[] }

/** Bản nháp có công việc của NVVH thì được ưu tiên hơn dữ liệu máy chủ. Bản cũ không có cờ `edited` thì xét nội dung. */
export function hasLocalWork(d: InspectionDraft): boolean {
  return d.edited ?? GROUPS.some((g) => {
    const s = d.sections[g];
    return s.saved || s.photos.length > 0 || s.odo !== '' || s.energy !== '' || Object.values(s.items).some((i) => i.condition === 'DAMAGED' || i.note !== '');
  });
}

/** Dựng lại bản nháp từ các nhóm đã lưu trên máy chủ. */
export function draftFromServer(sections: Partial<Record<Group, ServerSection>>): InspectionDraft {
  const draft: InspectionDraft = { ...emptyDraft(), started: true, edited: false, origin: 'server' };
  for (const g of GROUPS) {
    const server = sections[g];
    if (!server) continue;
    const base = emptySection(g);
    draft.sections[g] = {
      saved: true,
      odo: server.odo === undefined ? '' : String(server.odo),
      energy: server.energyLevel === undefined ? '' : String(server.energyLevel),
      items: { ...base.items, ...Object.fromEntries((server.items ?? []).map((i) => [i.code, { condition: i.condition as Condition, note: i.note ?? '' }])) },
      photos: (server.photoFileIds ?? []).map((ref, n) => ({ ref, name: `Ảnh ${n + 1}` })),
    };
  }
  return draft;
}

export function emptySection(group: Group): SectionState {
  return {
    saved: false, odo: '', energy: '', photos: [],
    items: Object.fromEntries((GROUP_ITEMS[group] ?? []).map((i) => [i.code, { condition: 'OK' as Condition, note: '' }])),
  };
}
export function emptyDraft(): InspectionDraft {
  return { started: false, sections: Object.fromEntries(GROUPS.map((g) => [g, emptySection(g)])) as SectionMap };
}

/** Điều kiện hoàn thành của nhóm: số hợp lệ, đủ ảnh, mục hư hỏng có ghi chú và có ảnh. Trả lý do thiếu hoặc null. */
export function missingOf(group: Group, s: SectionState): string | null {
  if (group === 'ODO' && !(Number.isInteger(Number(s.odo)) && s.odo !== '' && Number(s.odo) >= 0)) return 'Nhập số km';
  if (group === 'NHIEN_LIEU') {
    const n = Number(s.energy);
    if (s.energy === '' || !Number.isInteger(n) || n < 0 || n > 100) return 'Nhập mức từ 0 đến 100';
  }
  const need = MIN_PHOTOS[group] ?? 0;
  if (s.photos.length < need) return `Cần ít nhất ${need} ảnh`;
  const damaged = Object.values(s.items).filter((i) => i.condition === 'DAMAGED');
  if (damaged.some((i) => i.note.trim().length < 3)) return 'Mục hư hỏng cần ghi chú';
  if (damaged.length > 0 && s.photos.length < 1) return 'Mục hư hỏng cần ít nhất 1 ảnh';
  return null;
}

/** Thân lệnh `PUT /inspections/{id}/sections/{group}`; ảnh là tham chiếu, thay bằng mã tệp khi đồng bộ. */
export function sectionBody(group: Group, s: SectionState) {
  const photos = s.photos.map((p) => p.ref);
  return {
    items: Object.entries(s.items).map(([code, v]) => ({
      code, condition: v.condition, ...(v.note.trim() && { note: v.note.trim() }), ...(v.condition === 'DAMAGED' && { photoFileIds: photos }),
    })),
    ...(group === 'ODO' && { odo: Number(s.odo) }),
    ...(group === 'NHIEN_LIEU' && { energyLevel: Number(s.energy) }),
    photoFileIds: photos,
  };
}
