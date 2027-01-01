import { useQuery } from '@tanstack/react-query';
import { ApiError } from '@vehicleops/api-client';
import { internalApi, isDemoApi } from '@vehicleops/internal-auth';
import type { Incident, Vehicle, WorkOrderItem, Handover, ListResponse, Order, Readiness, WorkQueue } from './types';

export function useVehicle(id: string, enabled = true) {
  return useQuery({
    enabled, refetchOnMount: 'always',
    queryKey: ['vehicles', id],
    queryFn: async () => {
      const res = await internalApi.get<Vehicle>(`/vehicles/${id}`);
      return { vehicle: res.data, etag: res.etag };
    },
  });
}

async function listAll<T>(path: string, query: Record<string, string> = {}) {
  const rows: T[] = [];
  for (let page = 1; ; page++) {
    const { data } = await internalApi.get<ListResponse<T>>(path, { query: { ...query, page, pageSize: 100 } });
    rows.push(...data.items);
    if (!data.items.length || !data.meta || rows.length >= data.meta.total) return rows;
  }
}

const listByStatus = <T,>(path: string, status: string) => listAll<T>(path, { status });

/** Mọi xe còn khai thác trong phạm vi, cho ô chọn xe. Tải sẵn khi có mạng để service worker giữ bản dùng ngoại tuyến. */
export function useBranchVehicles() {
  return useQuery({
    queryKey: ['vehicles', 'branch'],
    // Không lọc `status` ở máy chủ: tham số này giới hạn 30 ký tự.
    queryFn: async () => (await listAll<Vehicle>('/vehicles')).filter((v) => v.status !== 'RETIRED'),
  });
}

/** Đơn của một xe còn gắn được sự cố: đang thuê, quá hạn hoặc đã nhận lại chưa tất toán. */
export function useVehicleRentals(vehicle: Vehicle | undefined) {
  return useQuery({
    enabled: vehicle !== undefined,
    queryKey: ['orders', 'of-vehicle', vehicle?.id],
    queryFn: async () => (await listAll<Order>('/rental-orders', { status: 'IN_PROGRESS,OVERDUE,RETURNED,OPERATIONALLY_CLOSED', q: vehicle?.plate ?? '' }))
      .filter((o) => o.vehicleId === vehicle?.id),
  });
}

// Khi chưa có API tổng hợp, chỉ lấy những việc suy ra được từ các danh sách trong phạm vi tài khoản.
async function loadWorkQueue(): Promise<WorkQueue> {
  try {
    return (await internalApi.get<WorkQueue>('/work-queue')).data;
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 404)) throw error;
  }
  const [orders, vehicles, incidents] = await Promise.all([
    listByStatus<Order>('/rental-orders', 'CONFIRMED,IN_PROGRESS,OVERDUE,RETURNED,OPERATIONALLY_CLOSED,CANCELLED,SETTLED'),
    listByStatus<Vehicle>('/vehicles', 'RETURNED_INSPECTING,CLEANING'),
    listByStatus<Incident>('/incidents', 'RECORDED'),
  ]);
  const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });
  const date = day.format(new Date());
  const row = (o: Order): WorkOrderItem => ({
    rentalOrderId: o.id, vehicleId: o.vehicleId, status: o.status, pickupAt: o.pickupAt, returnAt: o.returnAt,
    vehiclePlate: o.vehicle?.plate ?? null, modelName: o.vehicle?.modelName ?? null, customerName: o.customerName ?? null,
  });
  return {
    date, branchIds: [], maintenanceOrders: [], incidentActions: [],
    pickups: orders.filter((o) => o.status === 'CONFIRMED' && day.format(new Date(o.pickupAt)) <= date).map(row),
    returns: orders.filter((o) => o.status === 'RETURNED' || (o.status === 'IN_PROGRESS' && day.format(new Date(o.returnAt)) <= date)).map(row),
    overdue: orders.filter((o) => o.status === 'OVERDUE').map(row),
    refunds: orders.filter((o) => o.pendingRentalRefund || o.pendingCashRefund).map(row),
    settlements: orders.filter((o) => o.status === 'OPERATIONALLY_CLOSED' && !o.pendingCashRefund).map(row),
    readinessChecks: vehicles.map((v) => ({ vehicleId: v.id, status: v.status, vehiclePlate: v.plate, modelName: v.modelName })),
    incidentsToVerify: incidents.filter((i) => i.allowedActions.includes('verify')).map((i) => ({
      incidentId: i.id, type: i.type, verifyDeadlineAt: i.verifyDeadlineAt, createdAt: i.createdAt,
      description: i.description, vehiclePlate: i.vehiclePlate ?? null,
    })),
  };
}

/** Việc trong ngày của chi nhánh được gán (TN-00, TN-01). */
export function useWorkQueue(enabled = true) {
  return useQuery({
    queryKey: ['work-queue'],
    enabled,
    queryFn: loadWorkQueue,
  });
}

export interface CurrentShift {
  shiftId: string | null;
  openingBalance: number | null;
  balance: number | null;
  pendingHandoverId: string | null;
}

export function useCurrentShift() {
  return useQuery({
    queryKey: ['current-shift'], enabled: !isDemoApi(), refetchOnMount: 'always',
    refetchInterval: (q) => q.state.data?.shiftId && q.state.data.openingBalance === null ? 15000 : false,
    queryFn: async () => (await internalApi.get<CurrentShift>('/shifts/current')).data,
  });
}

/** Bàn giao của ca hiện tại (TN-00). */
export function useCurrentHandovers() {
  return useQuery({
    queryKey: ['shift-handovers', 'current'],
    queryFn: async () => {
      try {
        return (await internalApi.get<ListResponse<Handover>>('/shift-handovers', { query: { scope: 'current' } })).data.items;
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return [];
        throw error;
      }
    },
  });
}

/** Một đơn kèm ETag để gửi `If-Match` ở thao tác ghi (Mục 11.3). */
export function useOrder(id: string, enabled = true) {
  return useQuery({
    enabled,
    queryKey: ['orders', id],
    queryFn: async () => {
      const res = await internalApi.get<Order>(`/rental-orders/${id}`, { cache: 'no-store' });
      return { order: res.data, etag: res.etag };
    },
  });
}

export function useReadiness(id: string) {
  return useQuery({
    queryKey: ['orders', id, 'readiness'],
    queryFn: async () => (await internalApi.get<Readiness>(`/rental-orders/${id}/handover-readiness`)).data,
  });
}
