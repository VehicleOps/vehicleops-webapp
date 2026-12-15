/** Nhãn sáu nhóm thông tin của biên bản kiểm tra (BR-S08) và các mục kiểm, dùng chung cho Tác nghiệp và Khách hàng. */
export const INSPECTION_GROUP_LABEL = {
  ODO: 'Số km (ODO)',
  NHIEN_LIEU: 'Nhiên liệu hoặc pin',
  NGOAI_THAT: 'Ngoại thất (vỏ, lốp, đèn)',
  AN_TOAN: 'An toàn (phanh, còi, gương)',
  NOI_THAT: 'Nội thất',
  PHU_KIEN: 'Giấy tờ xe và phụ kiện',
} as const;

export const INSPECTION_ITEM_LABEL: Record<string, string> = {
  VO: 'Vỏ xe',
  LOP: 'Lốp',
  DEN: 'Đèn',
  PHANH: 'Phanh',
  COI: 'Còi',
  GUONG: 'Gương',
  VE_SINH: 'Vệ sinh nội thất',
  GHE: 'Ghế, tựa lưng',
  GIAY_TO_XE: 'Giấy tờ xe',
  PHU_KIEN_DU: 'Phụ kiện đủ (mũ, gương, cáp sạc nếu có)',
  OVERALL: 'Tình trạng chung',
};

export function inspectionGroupLabel(group: string): string {
  return (INSPECTION_GROUP_LABEL as Record<string, string>)[group] ?? group;
}

export function inspectionItemLabel(code: string): string {
  return INSPECTION_ITEM_LABEL[code] ?? code;
}

/** Chỉ dịch phần tự sinh từ biên bản, giữ nguyên ghi chú sau mã mục. */
export function incidentDescription(description: string): string {
  return description.replace(/^Hư hỏng phát hiện khi nhận lại: ([A-Z_]+)\.([A-Z_0-9]+)(?=,|$)/, (_, group: string, item: string) => {
    const section = INSPECTION_GROUP_LABEL[group as keyof typeof INSPECTION_GROUP_LABEL];
    const label = [section?.replace(/ \(.*\)$/, ''), INSPECTION_ITEM_LABEL[item]].filter(Boolean).join(' · ');
    return label ? `Hư hỏng phát hiện khi nhận lại · ${label}` : 'Hư hỏng phát hiện khi nhận lại';
  });
}

export function inspectionConditionLabel(condition: string): string {
  return condition === 'OK' ? 'Tốt' : condition === 'DAMAGED' ? 'Có hư hỏng' : condition;
}
