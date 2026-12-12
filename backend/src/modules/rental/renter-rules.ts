// BR-L03: ngưỡng tuổi theo hạng mẫu xe yêu cầu; xe gắn máy (NONE) 16, hạng A1, A, B đủ 18.
export const minimumAge = (requiredClass: string): number => (requiredClass === 'NONE' ? 16 : 18);

// Hai ngày dạng yyyy-mm-dd. Sinh 29/02 thì tới 01/03 của năm không nhuận mới đủ tuổi.
export function oldEnough(dateOfBirth: string, on: string, years: number): boolean {
  const birthday = `${Number(dateOfBirth.slice(0, 4)) + years}${dateOfBirth.slice(4)}`;
  return birthday <= on;
}
