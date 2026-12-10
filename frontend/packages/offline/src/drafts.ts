import { openDB } from 'idb';

/**
 * Bản nháp lưu IndexedDB để đóng và mở lại ứng dụng vẫn còn (TN-12e, Mục 11.4).
 * Khóa theo bản ghi, ví dụ `inspection:BB-0001`. Giá trị phải là dữ liệu thuần (không chứa hàm).
 */
export function createDraftStore(dbName = 'vehicleops-ops-drafts') {
  const db = openDB(dbName, 1, { upgrade: (d) => void d.createObjectStore('drafts') });
  return {
    async save<T>(key: string, value: T): Promise<void> {
      await (await db).put('drafts', { value, savedAt: new Date().toISOString() }, key);
    },
    async load<T>(key: string): Promise<{ value: T; savedAt: string } | undefined> {
      return (await (await db).get('drafts', key)) as { value: T; savedAt: string } | undefined;
    },
    async remove(key: string): Promise<void> {
      await (await db).delete('drafts', key);
    },
    async keys(): Promise<string[]> {
      return (await (await db).getAllKeys('drafts')) as string[];
    },
  };
}
export type DraftStore = ReturnType<typeof createDraftStore>;
