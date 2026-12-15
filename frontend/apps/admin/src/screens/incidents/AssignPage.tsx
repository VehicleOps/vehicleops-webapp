import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { incidentTypeLabel } from '@vehicleops/domain';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, Button, Select } from '@vehicleops/ui';
import { ErrorBanner, fieldErrorsOf } from '../../ErrorBanner';
import type { AssignableUser, Incident, ListResponse } from '../../types';

const PAGE_SIZE = 50;

const KIND_BY_STATUS: Record<string, { kind: 'INCIDENT_VERIFICATION' | 'INCIDENT_ACTION'; label: string }> = {
  RECORDED: { kind: 'INCIDENT_VERIFICATION', label: 'Xác minh sự cố' },
  PROCESSED: { kind: 'INCIDENT_ACTION', label: 'Thực hiện phương án đã duyệt' },
};

/** QT-17 Phân công công việc: giao việc xác minh hoặc thực hiện phương án của một sự cố cho nhân viên vận hành. */
export function AssignPage() {
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const [incidentId, setIncidentId] = useState(params.get('incident') ?? '');
  const [assigneeId, setAssigneeId] = useState('');
  const [page, setPage] = useState(1);
  const incidents = useQuery({
    queryKey: ['incidents', 'assignable', page],
    queryFn: async () => (await internalApi.get<ListResponse<Incident>>('/incidents', { query: { status: 'RECORDED,PROCESSED', page, pageSize: PAGE_SIZE } })).data,
    placeholderData: (prev) => prev,
  });
  const listed = incidents.data?.items ?? [];
  const total = incidents.data?.meta?.total ?? listed.length;
  // Sự cố mở từ liên kết có thể nằm ngoài trang đang xem: nạp riêng theo mã để ô chọn luôn có lựa chọn đó.
  const inPage = listed.find((i) => i.id === incidentId);
  const linked = useQuery({
    queryKey: ['incidents', 'assignable-one', incidentId],
    enabled: Boolean(incidentId) && !incidents.isPending && !inPage,
    queryFn: async () => (await internalApi.get<Incident>(`/incidents/${incidentId}`)).data,
  });
  const incident = inPage ?? linked.data;
  const options = incident && !inPage ? [incident, ...listed] : listed;
  const kind = incident ? KIND_BY_STATUS[incident.status] : undefined;
  const staff = useQuery({
    queryKey: ['assignable-users', 'NVVH', incident?.branchId],
    enabled: Boolean(incident?.branchId),
    queryFn: async () => (await internalApi.get<{ items: AssignableUser[] }>('/assignable-users', { query: { role: 'NVVH', branchId: incident!.branchId } })).data.items,
  });
  const assign = useMutation({
    mutationFn: () => internalApi.post('/assignments', { body: { targetType: 'INCIDENT', targetId: incidentId, staffId: assigneeId } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['incidents'] }),
  });
  const errors = fieldErrorsOf(assign.error);
  // Hợp đồng API C-77: POST /assignments nhận { targetType, targetId, staffId }; loại việc suy từ trạng thái sự cố.
  const who = staff.data?.find((s) => s.id === assigneeId)?.name;

  if (assign.isSuccess) {
    return (
      <div className="stack">
        <Banner tone="good">Đã phân công {kind?.label.toLowerCase()} cho {who ?? 'nhân viên'}. Người được giao nhận thông báo và thấy việc ở mục Việc hôm nay.</Banner>
        <div><Button kind="secondary" onClick={() => { assign.reset(); setIncidentId(''); setAssigneeId(''); }}>Phân công việc khác</Button></div>
      </div>
    );
  }
  return (
    <div className="stack" style={{ maxWidth: 560 }}>
      <ErrorBanner error={Object.keys(errors).length ? null : assign.error} onReload={() => void incidents.refetch()} />
      {errors.staffId ? <Banner tone="attention">Người này không thuộc chi nhánh của sự cố hoặc không trong ca. Chọn người khác.</Banner> : null}
      <Select label="Sự cố" required value={incidentId} onChange={(e) => { setIncidentId(e.target.value); setAssigneeId(''); }} error={errors.targetId}>
        <option value="">Chọn sự cố</option>
        {options.map((i) => <option key={i.id} value={i.id}>{i.id} · {incidentTypeLabel(i.type)}{i.vehiclePlate ? ` · ${i.vehiclePlate}` : ''}</option>)}
      </Select>
      {total > PAGE_SIZE ? (
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <span className="text-small text-muted">Trang {page} · {total} sự cố</span>
          <Button kind="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Trang trước</Button>
          <Button kind="secondary" disabled={page * PAGE_SIZE >= total} onClick={() => setPage((p) => p + 1)}>Trang sau</Button>
        </div>
      ) : null}
      {linked.isError ? <Banner tone="attention">Không tìm thấy sự cố trong liên kết. Chọn sự cố từ danh sách.</Banner> : null}
      {incident && !kind ? <Banner tone="info">Sự cố này chưa cần phân công thêm.</Banner> : null}
      {kind ? <p className="text-muted" style={{ margin: 0 }}>Việc cần giao: {kind.label}.</p> : null}
      <Select label="Người thực hiện" required value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} disabled={!kind}>
        <option value="">Chọn nhân viên</option>
        {staff.data?.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.staffCode})</option>)}
      </Select>
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <Button disabled={!kind || !assigneeId} loading={assign.isPending} loadingLabel="Đang phân công..." onClick={() => assign.mutate()}>Phân công</Button>
      </div>
    </div>
  );
}
