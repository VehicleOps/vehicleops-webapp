import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@vehicleops/api-client';
import { formatDate, statusPresentation } from '@vehicleops/domain';
import { internalApi } from '@vehicleops/internal-auth';
import { Button, DataTable, Drawer, EmptyState, Select, SkeletonList, StatusBadge, TextInput } from '@vehicleops/ui';
import { ErrorBanner, fieldErrorsOf } from '../../ErrorBanner';
import { BRANCH_PARAM, useBranches, useNow } from '../../lib';
import type { ListResponse, Vehicle, FleetModel } from '../../types';

const STATUSES = ['AVAILABLE', 'RESERVED', 'IN_USE', 'RETURNED_INSPECTING', 'CLEANING', 'MAINTENANCE', 'OUT_OF_SERVICE', 'RETIRED'];

/** Số ngày nhắc trước khi hết hạn giấy tờ (tham số N, đọc từ API). */
export function useDocsReminderDays() {
  return useQuery({
    queryKey: ['policy-parameters', 'N'],
    queryFn: async () => {
      const list = (await internalApi.get<{ key: string; value: number }[]>('/policy-parameters')).data;
      return list.find((p) => p.key === 'N')?.value ?? null;
    },
  });
}

/** Hạn giấy tờ: quá hạn → attention, sắp hết hạn (trong N ngày) → warning (Mục 9.6). */
export function DocsExpiry({ date, days }: { date?: string | null; days?: number | null }) {
  const now = useNow(60_000);
  if (!date) return <span className="text-muted">Chưa có giấy tờ</span>;
  const left = Math.floor((new Date(`${date}T23:59:59+07:00`).getTime() - now) / 86400e3);
  if (left < 0) return <StatusBadge tone="attention" label={`Hết hạn ${formatDate(date)}`} />;
  if (days != null && left <= days) return <StatusBadge tone="warning" label={`Sắp hết hạn ${formatDate(date)}`} />;
  return <span>{formatDate(date)}</span>;
}

/** QT-10a Hồ sơ phương tiện và QT-10c ngăn kéo thêm xe. */
export function VehiclesPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const branchId = params.get(BRANCH_PARAM) ?? '';
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const days = useDocsReminderDays();
  const branches = useBranches();
  const query = useQuery({
    queryKey: ['vehicles', 'list', status, branchId, page],
    queryFn: async () => (await internalApi.get<ListResponse<Vehicle>>('/vehicles', { query: { page, pageSize: 20, ...(status && { status }), ...(branchId && { branchId }) } })).data,
    placeholderData: (prev) => prev,
  });
  const rows = query.data?.items ?? [];
  const total = query.data?.meta?.total ?? 0;
  const branchName = (id: string) => branches.data?.find((b) => b.id === id)?.name.replace(/^Chi nhánh /, 'CN ') ?? id;

  return (
    <div className="stack">
      <div className="row row--between">
        <div className="filter-bar">
          <Select label="Trạng thái" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">Tất cả</option>
            {STATUSES.map((s) => <option key={s} value={s}>{statusPresentation('Vehicle', s).label}</option>)}
          </Select>
        </div>
        <Button onClick={() => setAdding(true)}>Thêm phương tiện</Button>
      </div>
      <ErrorBanner error={query.error} onRetry={() => void query.refetch()} />
      {query.isPending ? <SkeletonList rows={5} /> : null}
      {query.isSuccess && rows.length === 0 ? <EmptyState title="Chưa có phương tiện" body="Thêm phương tiện đầu tiên cho chi nhánh." /> : null}
      {rows.length > 0 ? (
        <DataTable caption="Phương tiện" rows={rows} rowKey={(v) => v.id} onRowClick={(v) => navigate(`/doi-xe/phuong-tien/${v.id}`)}
          columns={[
            { key: 'plate', header: 'Biển số', render: (v) => v.plate },
            { key: 'model', header: 'Mẫu xe', render: (v) => v.modelName },
            { key: 'branch', header: 'Chi nhánh', render: (v) => branchName(v.branchId) },
            { key: 'status', header: 'Trạng thái', render: (v) => <StatusBadge {...statusPresentation('Vehicle', v.status)} /> },
            { key: 'odo', header: 'ODO', render: (v) => `${v.odo.toLocaleString('vi-VN')} km` },
            { key: 'docs', header: 'Hạn đăng kiểm, bảo hiểm', render: (v) => <DocsExpiry date={v.docsExpireAt} days={days.data} /> },
          ]} />
      ) : null}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <span className="text-small text-muted">Trang {page} · {total} xe</span>
        <Button kind="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Trang trước</Button>
        <Button kind="secondary" disabled={page * 20 >= total} onClick={() => setPage((p) => p + 1)}>Trang sau</Button>
      </div>
      {adding ? <AddVehicleDrawer onClose={() => setAdding(false)} defaultBranch={branchId} /> : null}
    </div>
  );
}

function AddVehicleDrawer({ onClose, defaultBranch }: { onClose: () => void; defaultBranch: string }) {
  const queryClient = useQueryClient();
  const branches = useBranches();
  const models = useQuery({
    queryKey: ['vehicle-models', 'admin'],
    queryFn: async () => (await internalApi.get<ListResponse<FleetModel>>('/vehicle-models', { anonymous: true })).data.items,
  });
  const [modelId, setModelId] = useState('');
  const [branchId, setBranchId] = useState(defaultBranch);
  const [vin, setVin] = useState('');
  const [color, setColor] = useState('');
  const modern = models.data?.some((m) => m.id === modelId && 'brand' in m);
  const [plate, setPlate] = useState('');
  const [odo, setOdo] = useState('0');
  const create = useMutation({
    mutationFn: () => internalApi.post('/vehicles', { body: { modelId, branchId, ...(modern && { vin: vin.trim().toUpperCase(), ...(color.trim() && { color: color.trim() }) }), plate: plate.trim().toUpperCase(), odo: Number(odo) } }),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ['vehicles'] }); onClose(); },
  });
  const errors = fieldErrorsOf(create.error);
  const ready = models.data?.some((m) => m.id === modelId) && (!modern || /^[A-HJ-NPR-Z0-9]{17}$/i.test(vin.trim())) && Number.isInteger(Number(odo)) && branchId && plate.trim() && odo !== '' && Number(odo) >= 0;
  return (
    <Drawer title="Thêm phương tiện" onClose={onClose} footer={<>
      <Button kind="secondary" onClick={onClose}>Hủy</Button>
      <Button disabled={!ready} loading={create.isPending} loadingLabel="Đang lưu..." onClick={() => create.mutate()}>Thêm phương tiện</Button>
    </>}>
      <div className="stack">
        <ErrorBanner error={create.error && Object.keys(errors).length === 0 && !(create.error instanceof ApiError && create.error.status === 409) ? create.error : null} />
        {create.error instanceof ApiError && create.error.status === 409 ? <p className="text-attention" role="alert">{create.error.code === 'VIN_ALREADY_EXISTS' ? 'Số khung đã có trong hồ sơ.' : 'Biển số đã có trong hồ sơ.'}</p> : null}
        <Select label="Mẫu xe" required value={modelId} onChange={(e) => setModelId(e.target.value)} error={errors.modelId}>
          <option value="">Chọn mẫu xe</option>
          {models.data?.map((m) => <option key={m.id} value={m.id}>{'brand' in m ? `${m.brand} ${m.modelName} · ${m.modelYear}` : m.name}</option>)}
        </Select>
        <Select label="Chi nhánh" required value={branchId} onChange={(e) => setBranchId(e.target.value)} error={errors.branchId}>
          <option value="">Chọn chi nhánh</option>
          {branches.data?.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </Select>
        <ErrorBanner error={models.error} onRetry={() => void models.refetch()} />
        {modern && <>
          <TextInput label="Số khung" required maxLength={17} hint="17 chữ số hoặc chữ cái, trừ I, O và Q." value={vin} onChange={(e) => setVin(e.target.value)} error={errors.vin} />
          <TextInput label="Màu xe" maxLength={40} value={color} onChange={(e) => setColor(e.target.value)} error={errors.color} />
        </>}
        <TextInput label="Biển số" required value={plate} onChange={(e) => setPlate(e.target.value)} hint="Ví dụ 51A-123.45" error={errors.plate} />
        <TextInput label="ODO hiện tại (km)" required type="number" min={0} value={odo} onChange={(e) => setOdo(e.target.value)} error={errors.odo} />
        <p className="text-small text-muted" style={{ margin: 0 }}>Xe mới ở trạng thái ngưng khai thác cho đến khi có giấy tờ còn hiệu lực và được đưa vào khai thác.</p>
      </div>
    </Drawer>
  );
}
