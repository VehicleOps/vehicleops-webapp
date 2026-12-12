// Thang Bonus-Malus: baseline của RP-02 (FR-16). Báo cáo chỉ nêu cơ chế (hạng khởi điểm, lên khi có sự cố,
// xuống khi thuê không sự cố), các con số dưới đây là đề xuất D-35 chờ nhóm xác nhận. Kết quả theo phần trăm (C-76).
const START = 20;
const PER_INCIDENT = 20;
const PER_CLEAN_RENTAL = 5;

export interface RatedRental {
  liableIncidents: number;
}

// Danh sách theo thứ tự thời gian. Giới hạn 0–100 sau mỗi lượt, nên điểm sạch không để dành được.
// null: chưa đủ dữ liệu, đơn không bị chuyển chờ duyệt (R02).
export function bonusMalus(rentals: RatedRental[]): number | null {
  if (rentals.length === 0) return null;
  return rentals.reduce((score, { liableIncidents }) => {
    const change = liableIncidents > 0 ? PER_INCIDENT * liableIncidents : -PER_CLEAN_RENTAL;
    return Math.min(100, Math.max(0, score + change));
  }, START);
}
