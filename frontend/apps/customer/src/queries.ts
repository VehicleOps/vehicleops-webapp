import { rentalModel, type RentalModelResponse } from '@vehicleops/domain';
import { useQuery } from '@tanstack/react-query';
import { api } from './api/client';
import type { Branch, Consent, ListResponse, Order, PolicyParameter } from './api/types';

/** Sự đồng ý dữ liệu của khách: banner ở khung trang và việc giữ khung xương ở lần tải đầu dùng chung truy vấn này. */
export const consentsQuery = {
  queryKey: ['me', 'consents'],
  queryFn: async () => (await api.get<ListResponse<Consent>>('/me/consents')).data,
};

export function useConsents(enabled = true) {
  return useQuery({ ...consentsQuery, enabled });
}

export function useBranches() {
  return useQuery({
    queryKey: ['branches'],
    queryFn: async () => (await api.get<ListResponse<Branch>>('/branches', { anonymous: true })).data.items,
  });
}

export function useVehicleModels() {
  return useQuery({
    queryKey: ['vehicle-models'],
    queryFn: async () => (await api.get<ListResponse<RentalModelResponse>>('/vehicle-models', { anonymous: true })).data.items.map(rentalModel),
  });
}

/** Tham số chính sách hiển thị cho khách (H, G, M, mức mất cọc...). Không viết cứng (CLAUDE.md Mục 1.5). */
export function usePolicyParameters() {
  return useQuery({
    queryKey: ['policy-parameters'],
    queryFn: async () => {
      const list = (await api.get<PolicyParameter[]>('/policy-parameters', { anonymous: true })).data;
      return Object.fromEntries(list.map((p) => [p.key, p])) as Record<string, PolicyParameter | undefined>;
    },
  });
}

/** Một đơn kèm ETag để gửi `If-Match` ở thao tác ghi (CLAUDE.md Mục 11.3). */
export function useOrder(id: string, options?: { refetchInterval?: number | false }) {
  return useQuery({
    queryKey: ['orders', id],
    queryFn: async () => {
      const res = await api.get<Order>(`/rental-orders/${id}`, { cache: 'no-store' });
      return { order: res.data, etag: res.etag };
    },
    ...(options?.refetchInterval !== undefined && { refetchInterval: options.refetchInterval }),
  });
}
