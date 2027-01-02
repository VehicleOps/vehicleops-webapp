import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { useMutationState, useQuery } from '@tanstack/react-query';
import { formatDateTimeWithRelative, inboxSummaryText, inboxTypeLabel, priorityPresentation } from '@vehicleops/domain';
import { EmptyState, SkeletonList, StatusBadge } from '@vehicleops/ui';
import { inboxQuery } from '../layout/AdminLayout';
import { BRANCH_PARAM, useBranches, useNow } from '../lib';
import type { InboxItem, InboxType } from '../types';
import { ErrorBanner } from '../ErrorBanner';
import { OrderApprovalPane } from './OrderApprovalPane';
import { MaintenanceDuePane } from './MaintenanceDuePane';
import { DebtPane, DisputePane, MaintenanceDecisionPane, ObjectionPane } from './DecisionPanes';
import { ProposalPane } from './ProposalPane';

export const itemKey = (i: Pick<InboxItem, 'type' | 'entityId'>) => `${i.type}~${i.entityId}`;

/** Mục kế tiếp sau khi mục hiện tại rời danh sách (Mục 7.4 QT-01, bước 6). */
function nextAfter(items: InboxItem[], key: string | undefined): InboxItem | undefined {
  const idx = items.findIndex((i) => itemKey(i) === key);
  return items[idx + 1] ?? items[idx - 1] ?? undefined;
}

/**
 * QT-01 Hộp thư quyết định: danh sách 320 px và khung chi tiết đổi theo loại. Trên điện thoại là hai màn nối tiếp.
 * Chọn mục qua đường dẫn `/hop-thu/<loại>~<mã>`, lọc theo loại qua `?type=`, chi nhánh qua `?branch=`.
 */
export function InboxPage() {
  const { itemId } = useParams();
  const [params, setParams] = useSearchParams();
  const branchId = params.get(BRANCH_PARAM) ?? '';
  const typeFilter = params.get('type') ?? '';
  const now = useNow();
  const inbox = useQuery(inboxQuery(branchId));
  const branches = useBranches();
  const items = useMemo(() => inbox.data?.items ?? [], [inbox.data]);
  const shown = useMemo(() => (typeFilter ? items.filter((i) => i.type === typeFilter) : items), [items, typeFilter]);
  const selected = items.find((i) => itemKey(i) === itemId);

  // Sau khi chính người dùng quyết định, sự kiện đẩy làm mới hộp thư và mục rời danh sách. Giữ lại mục đang chọn để
  // khung chi tiết còn hiện kết quả và nút "Tiếp tục"; nếu mục biến mất mà người dùng chưa thao tác (người khác đã xử lý) thì báo như cũ.
  const doneCount = useMutationState({ filters: { status: 'success' } }).length;
  const [held, setHeld] = useState<{ key: string; item: InboxItem; next: InboxItem | undefined; baseline: number } | null>(null);
  if (selected && itemId && (!held || held.key !== itemId || held.item !== selected)) {
    setHeld({ key: itemId, item: selected, next: nextAfter(shown, itemId), baseline: held?.key === itemId ? held.baseline : doneCount });
  }
  const heldVisible = !selected && held && held.key === itemId && doneCount > held.baseline ? held : null;
  const navigate = useNavigate();
  const firstKey = shown[0] ? itemKey(shown[0]) : undefined;
  // Màn rộng: mở sẵn mục đầu danh sách (API đã xếp theo mức khẩn). Điện thoại giữ hai màn nối tiếp.
  useEffect(() => {
    if (itemId || !firstKey || !window.matchMedia?.('(min-width: 1024px)').matches) return;
    navigate({ pathname: `/hop-thu/${firstKey}`, search: params.toString() }, { replace: true });
  }, [itemId, firstKey, navigate, params]);
  const counts = inbox.data?.meta.countsByType ?? {};
  const search = params.toString() ? `?${params.toString()}` : '';
  const branchName = (id: string) => branches.data?.find((b) => b.id === id)?.name.replace(/^Chi nhánh /, 'CN ') ?? id;

  const setFilter = (type: string) => {
    const next = new URLSearchParams(params);
    if (type) next.set('type', type); else next.delete('type');
    setParams(next);
  };

  return (
    <div className={`inbox${itemId ? ' inbox--detail' : ''}`}>
      <div className="inbox__list-col stack">
        <h1 className="text-h1" style={{ marginBlock: 0 }}>Hộp thư quyết định</h1>
        <div className="inbox__filters" role="group" aria-label="Lọc theo loại">
          <button type="button" className={`chip${typeFilter === '' ? ' chip--on' : ''}`} onClick={() => setFilter('')}>Tất cả ({inbox.data?.meta.totalPending ?? 0})</button>
          {(Object.keys(counts) as InboxType[]).map((t) => (
            <button key={t} type="button" className={`chip${typeFilter === t ? ' chip--on' : ''}`} onClick={() => setFilter(t)}>{inboxTypeLabel(t)} ({counts[t]})</button>
          ))}
        </div>
        <ErrorBanner error={inbox.error} onRetry={() => void inbox.refetch()} />
        {inbox.isPending ? <SkeletonList rows={4} /> : null}
        {inbox.isSuccess && shown.length === 0 ? <EmptyState title="Không còn việc cần quyết định" body="Việc mới sẽ hiện ở đây khi có đơn, sự cố hoặc khiếu nại cần bạn xử lý." /> : null}
        <ul className="inbox__list">
          {shown.map((i) => {
            const p = priorityPresentation(i.priority);
            return (
              <li key={itemKey(i)}>
                <Link to={`/hop-thu/${itemKey(i)}${search}`} className={`inbox__row${itemKey(i) === itemId ? ' inbox__row--on' : ''}`} aria-current={itemKey(i) === itemId ? 'true' : undefined}>
                  <span className="row" style={{ justifyContent: 'space-between' }}>
                    <span className="text-small-strong">{i.typeLabel ?? inboxTypeLabel(i.type)}</span>
                    <StatusBadge tone={p.tone} label={p.label} strong={p.strong} />
                  </span>
                  <span className="text-body-strong">{i.entityId}</span>
                  <span className="text-body">{inboxSummaryText(i.summary)}</span>
                  <span className="text-small text-muted">{branchName(i.branchId)}</span>
                  <span className="text-small text-muted">Gửi lúc {formatDateTimeWithRelative(i.sentAt, new Date(now))}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="inbox__detail">
        {itemId ? <Link to={`/hop-thu${search}`} className={`link inbox__back${selected ? ' inbox__back--listed' : ''}`}>← Hộp thư quyết định</Link> : null}
        {selected ? <DetailPane item={selected} next={nextAfter(shown, itemId)} search={search} />
          : heldVisible ? <DetailPane item={heldVisible.item} next={heldVisible.next} search={search} />
          : itemId && inbox.isSuccess ? <EmptyState title="Mục này đã được xử lý" body="Mục không còn trong hộp thư, có thể người khác đã quyết định." /> : null}
      </div>
    </div>
  );
}

function DetailPane({ item, next, search }: { item: InboxItem; next: InboxItem | undefined; search: string }) {
  const done = { nextTo: next ? `/hop-thu/${itemKey(next)}${search}` : `/hop-thu${search}` };
  switch (item.type) {
    case 'PENDING_APPROVAL': return <OrderApprovalPane key={item.entityId} orderId={item.entityId} {...done} />;
    case 'AI_PROPOSAL': return <ProposalPane key={item.entityId} incidentId={item.entityId} {...done} />;
    case 'DISPUTE': return <DisputePane key={item.entityId} incidentId={item.entityId} {...done} />;
    case 'MAINTENANCE_FLAG': return item.flagKind === 'DUE' ? <MaintenanceDuePane key={item.entityId} vehicleId={item.entityId} {...done} /> : <MaintenanceDecisionPane key={item.entityId} orderId={item.entityId} {...done} />;
    case 'OVERDUE_DEBT': return <DebtPane key={item.entityId} depositId={item.entityId} {...done} />;
    case 'INSPECTION_OBJECTION': return <ObjectionPane key={item.entityId} inspectionId={item.entityId} {...done} />;
    default:
      return (
        <section className="card stack">
          <h2 className="text-h2" style={{ margin: 0 }}>{inboxTypeLabel(item.type)} · {item.entityId}</h2>
          <p style={{ margin: 0 }}>{inboxSummaryText(item.summary)}</p>
          <p className="text-muted" style={{ margin: 0 }}>Màn xử lý loại việc này chưa có trên giao diện.</p>
        </section>
      );
  }
}
