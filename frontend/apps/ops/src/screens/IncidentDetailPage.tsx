import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDateTime, formatMoney, incidentDescription, incidentTypeLabel, priorityPresentation, severityPresentation, statusPresentation } from '@vehicleops/domain';
import { internalApi } from '@vehicleops/internal-auth';
import { Banner, BottomActionBar, Button, ConfirmDialog, PhotoPicker, SkeletonList, StatusBadge, TextArea } from '@vehicleops/ui';
import { ErrorBanner, fieldErrorsOf } from '../ErrorBanner';
import { useNow, useOnlineNow } from '../lib';
import { usePhotoUploads } from '../photos';
import { useWorkQueue } from '../queries';
import type { Incident, Proposal, Vehicle } from '../types';
import { VerifyDeadline } from './IncidentListPage';

function useIncident(id: string) {
  return useQuery({
    queryKey: ['incidents', id],
    queryFn: async () => {
      const res = await internalApi.get<Incident>(`/incidents/${id}`);
      return { incident: res.data, etag: res.etag };
    },
    // Đã xác minh mà chưa có đề xuất: hỏi lại đến khi có (TN-17b, Mục 11.5).
    refetchInterval: (q) => (q.state.data?.incident.status === 'VERIFIED' ? 2000 : false),
  });
}

function Level({ kind, code }: { kind: 'severity' | 'priority'; code: string }) {
  const p = kind === 'severity' ? severityPresentation(code) : priorityPresentation(code);
  return <StatusBadge tone={p.tone} label={p.label} strong={p.strong} />;
}

/**
 * TN-17 Xác minh và xử lý sự cố: a xác minh trong hạn V, b chờ đề xuất, c chờ quản lý duyệt, d thực hiện phương án,
 * e đã xử lý. Đề xuất chỉ là gợi ý; quyết định là của quản lý. Cần mạng (Mục 11.4).
 */
export function IncidentDetailPage() {
  const { id = '' } = useParams();
  const queryClient = useQueryClient();
  const online = useOnlineNow();
  const now = useNow();
  const query = useIncident(id);
  const photos = usePhotoUploads('INCIDENT_PHOTO');
  const [findings, setFindings] = useState('');
  const [note, setNote] = useState('');
  const [confirmHold, setConfirmHold] = useState(false);
  const incident = query.data?.incident;
  const vehicle = useQuery({
    queryKey: ['vehicles', incident?.vehicleId],
    enabled: Boolean(incident?.vehicleId),
    queryFn: async () => (await internalApi.get<Vehicle>(`/vehicles/${incident?.vehicleId}`)).data,
  });
  const proposal = useQuery({
    queryKey: ['incidents', id, 'proposal'],
    enabled: incident?.status === 'PROPOSAL',
    queryFn: async () => (await internalApi.get<Proposal>(`/incidents/${id}/proposal`)).data,
  });
  const decided = incident?.status === 'PROCESSED' || incident?.status === 'DISPUTED' || incident?.status === 'CLOSED';
  const queue = useWorkQueue(decided);
  const assignment = decided ? queue.data?.incidentActions.find((a) => a.incidentId === id) : undefined;

  const refresh = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ['incidents'] }),
    queryClient.invalidateQueries({ queryKey: ['work-queue'] }),
  ]);
  const verify = useMutation({
    mutationFn: () => internalApi.post(`/incidents/${id}/verify`, {
      ...(query.data?.etag && { ifMatch: query.data.etag }),
      body: { findings: findings.trim(), ...(photos.fileIds.length && { photoFileIds: photos.fileIds }) },
    }),
    onSuccess: refresh,
  });
  // Tạm giữ xe sau khi sự cố đã được ghi nhận (kể cả sự cố ghi ngoại tuyến vừa đồng bộ, Mục 19.13).
  const hold = useMutation({
    mutationFn: async () => {
      const v = await internalApi.get<Vehicle>(`/vehicles/${incident?.vehicleId}`);
      await internalApi.post(`/vehicles/${incident?.vehicleId}/out-of-service`, { ...(v.etag && { ifMatch: v.etag }), body: { reason: incident?.description ?? '', incidentId: id } });
    },
    onSuccess: async () => {
      setConfirmHold(false);
      await queryClient.invalidateQueries({ queryKey: ['vehicles'] });
    },
  });
  const complete = useMutation({
    mutationFn: (assignmentId: string) => internalApi.post(`/assignments/${assignmentId}/complete`, { body: note.trim() ? { note: note.trim() } : {} }),
    onSuccess: refresh,
  });

  if (query.isPending) return <SkeletonList rows={4} />;
  if (query.isError || !incident) return <ErrorBanner error={query.error} onRetry={() => void query.refetch()} />;
  const status = statusPresentation('Incident', incident.status);
  const errors = fieldErrorsOf(verify.error);
  const failure = verify.error ?? complete.error;
  const reload = () => { verify.reset(); complete.reset(); void query.refetch(); };
  const findingsOk = findings.trim().length >= 5;
  const decision = incident.decision;

  return (
    <div className="stack">
      <Link to="/su-co" className="link">← Sự cố {incident.id}</Link>
      <div className="row row--between">
        <h1 className="text-h1" style={{ margin: 0 }}>Sự cố {incident.id}</h1>
        <span className="row"><VerifyDeadline incident={incident} now={now} /><StatusBadge tone={status.tone} label={status.label} /></span>
      </div>
      {!online ? <Banner tone="warning">Cần kết nối mạng để thực hiện bước này.</Banner> : null}
      <ErrorBanner error={failure && Object.keys(fieldErrorsOf(failure)).length === 0 ? failure : null} onReload={reload} onRetry={() => reload()} />

      <section className="card stack" aria-label="Ngữ cảnh sự cố">
        <dl className="kv">
          <dt>Loại</dt><dd>{incidentTypeLabel(incident.type)}</dd>
          <dt>Xe</dt><dd>{vehicle.data ? `${vehicle.data.modelName} · ${vehicle.data.plate}` : incident.vehiclePlate ?? incident.vehicleId ?? 'Chưa gắn xe'}</dd>
          {incident.customerName ? <><dt>Khách</dt><dd>{incident.customerName}</dd></> : null}
          {incident.returnedByName ? <><dt>Người trả xe</dt><dd>{incident.returnedByName}</dd></> : null}
          {incident.receivedByName ? <><dt>Nhân viên nhận xe lại</dt><dd>{incident.receivedByName}</dd></> : null}
          {incident.rentalOrderId ? <><dt>Đơn thuê</dt><dd><Link to={`/don/${incident.rentalOrderId}`} className="link">{incident.rentalOrderId}</Link></dd></> : null}
          <dt>Nguồn</dt><dd>{incident.source === 'SYSTEM' ? 'Hệ thống' : incident.source === 'CUSTOMER' ? 'Khách gửi' : 'Nhân viên ghi nhận'}</dd>
          {incident.reportedByName ? <><dt>Người ghi nhận</dt><dd>{incident.reportedByName}</dd></> : null}
          <dt>Ghi nhận lúc</dt><dd>{formatDateTime(incident.createdAt)}</dd>
          <dt>Mô tả</dt><dd>{incidentDescription(incident.description)}</dd>
          <dt>Ảnh</dt><dd>{incident.photoFileIds.length} ảnh</dd>
          {incident.verification?.findings ? <><dt>Kết quả xác minh</dt><dd>{incident.verification.findings}</dd></> : null}
        </dl>
      </section>

      {incident.vehicleId && vehicle.data && !['OUT_OF_SERVICE', 'RETIRED', 'IN_USE'].includes(vehicle.data.status) && ['RECORDED', 'VERIFIED', 'PROPOSAL'].includes(incident.status) ? (
        <div>
          <Button kind="secondary" disabled={!online} onClick={() => setConfirmHold(true)}>{online ? 'Tạm giữ xe' : 'Tạm giữ xe (cần mạng)'}</Button>
        </div>
      ) : null}
      {confirmHold ? (
        <ConfirmDialog title="Tạm giữ xe?" confirmLabel="Tạm giữ xe" kind="danger" pending={hold.isPending} onConfirm={() => hold.mutate()} onCancel={() => setConfirmHold(false)}>
          Xe chuyển sang ngưng khai thác cho đến khi có quyết định.
          <ErrorBanner error={hold.error} />
        </ConfirmDialog>
      ) : null}

      {incident.status === 'RECORDED' && incident.allowedActions?.includes('verify') ? (
        <>
          <section className="card stack" aria-label="Xác minh">
            <h2 className="text-h2" style={{ margin: 0 }}>Xác minh</h2>
            <TextArea label="Kết quả xác minh" required value={findings} onChange={(e) => setFindings(e.target.value)} error={errors.findings ?? (findings !== '' && !findingsOk ? 'Nhập ít nhất 5 ký tự.' : undefined)} />
            <PhotoPicker label="Ảnh xác minh" items={photos.items} max={6} onAdd={photos.add} onRemove={photos.remove} onRetry={photos.retry} error={errors.photoFileIds} />
          </section>
          <BottomActionBar>
            <Button size="lg" disabled={!findingsOk || photos.busy || photos.hasFailed || !online} loading={verify.isPending} loadingLabel="Đang gửi..." onClick={() => verify.mutate()}>Đủ căn cứ</Button>
          </BottomActionBar>
        </>
      ) : null}

      {incident.status === 'VERIFIED' ? <Banner tone="waiting">Đang chờ đề xuất xử lý. Nếu chưa có đề xuất từ hệ thống, mức nền theo luật sẽ được dùng.</Banner> : null}

      {incident.status === 'PROPOSAL' || decided ? (
        <>
          {incident.status === 'PROPOSAL' ? <Banner tone="waiting">Chờ quản lý duyệt phương án. Bạn sẽ nhận việc thực hiện sau khi quản lý quyết định.</Banner> : null}
          <ErrorBanner error={proposal.error} onRetry={() => void proposal.refetch()} />
          {proposal.data && !decision ? (
            <section className="card stack" aria-label="Đề xuất">
              <h2 className="text-h2" style={{ margin: 0 }}>{proposal.data.aiAvailable ? 'Đề xuất của AI' : 'Mức nền theo luật'}</h2>
              <div className="row"><Level kind="severity" code={proposal.data.severity} /><Level kind="priority" code={proposal.data.priority} /></div>
              <p style={{ margin: 0 }}>{proposal.data.suggestedAction}</p>
              {proposal.data.blocksOperation ? <Banner tone="attention">Đề xuất chặn khai thác xe.</Banner> : null}
              {!proposal.data.aiAvailable ? <p className="text-small text-muted" style={{ margin: 0 }}>Chưa có đề xuất bổ sung; hiện mức nền theo luật.</p> : null}
            </section>
          ) : null}
          {decision ? (
            <section className="card stack" aria-label="Phương án đã duyệt">
              <h2 className="text-h2" style={{ margin: 0 }}>Phương án đã duyệt</h2>
              <div className="row"><Level kind="severity" code={decision.severity} /><Level kind="priority" code={decision.priority} /></div>
              <p style={{ margin: 0 }}>{decision.action}</p>
              <dl className="kv">
                <dt>Khấu trừ</dt><dd>{formatMoney(decision.deductionAmount)}</dd>
                {decision.blocksOperation ? <><dt>Khai thác xe</dt><dd>Chặn khai thác</dd></> : null}
                {decision.customerMessage ? <><dt>Thông báo cho khách</dt><dd>{decision.customerMessage}</dd></> : null}
              </dl>
            </section>
          ) : null}
          {decided && <ErrorBanner error={queue.error} onRetry={() => void queue.refetch()} />}
          {assignment ? (
            <>
              <section className="card stack" aria-label="Thực hiện phương án">
                <h2 className="text-h2" style={{ margin: 0 }}>Thực hiện phương án</h2>
                <TextArea label="Ghi chú thực hiện" value={note} onChange={(e) => setNote(e.target.value)} />
              </section>
              <BottomActionBar>
                <Button size="lg" disabled={!online} loading={complete.isPending} loadingLabel="Đang gửi..." onClick={() => complete.mutate(assignment.assignmentId)}>Hoàn tất phương án</Button>
              </BottomActionBar>
            </>
          ) : null}
          {incident.status === 'PROCESSED' && queue.isSuccess && !assignment ? <Banner tone="good">Đã có quyết định xử lý.</Banner> : null}
          {incident.status === 'DISPUTED' ? <Banner tone="attention">Khách đang khiếu nại kết quả; quản lý sẽ giải quyết.</Banner> : null}
          {incident.status === 'CLOSED' ? <Banner tone="good">Sự cố đã đóng.</Banner> : null}
        </>
      ) : null}
    </div>
  );
}
