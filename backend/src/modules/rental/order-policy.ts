import { type AccessScope, canAccessBranch } from '../../platform/access/scope';

type Owned = { customer_id: string; pickup_branch_id: string; return_branch_id: string; status: string };

export const canSeeOrder = (scope: AccessScope, order: Owned): boolean =>
  scope.audience === 'customer'
    ? order.customer_id === scope.customerId
    : canAccessBranch(scope, order.pickup_branch_id) || canAccessBranch(scope, order.return_branch_id);

// Người hủy được: chính khách, NVVH hoặc ROM của chi nhánh nhận.
export const canCancelFor = (scope: AccessScope, order: Owned): boolean =>
  scope.audience === 'customer'
    ? order.customer_id === scope.customerId
    : (scope.activeRole === 'NVVH' || scope.activeRole === 'ROM') && canAccessBranch(scope, order.pickup_branch_id);

// Khách không tự hủy sau giờ nhận (UC-07); nhân viên vẫn hủy được, ví dụ giấy tờ không đạt tại quầy.
export const cancellable = (scope: AccessScope, order: Owned & { pickup_at: Date }, now: Date): boolean =>
  order.status === 'CONFIRMED' && canCancelFor(scope, order) && (scope.audience !== 'customer' || order.pickup_at > now);

// Chỉ liệt kê lệnh đã có; các phase sau bổ sung lệnh của mình.
export function allowedActions(scope: AccessScope, order: Owned & { pickup_at: Date; contract: { confirmed_at: Date | null } | null; service_review?: object | null }, now: Date): string[] {
  const actions: string[] = [];
  if (order.status === 'CONFIRMED' && !order.contract && canCancelFor(scope, order)) actions.push('contract/accept');
  if (order.status === 'CONFIRMED' && scope.activeRole === 'ROM' && canAccessBranch(scope, order.pickup_branch_id)) actions.push('vehicle-swap');
  if (cancellable(scope, order, now)) actions.push('cancel');
  const renter = scope.audience === 'customer' ? order.customer_id === scope.customerId : scope.activeRole === 'NVVH' && canSeeOrder(scope, order);
  if (order.status === 'IN_PROGRESS' && renter) actions.push('extend');
  if (['OPERATIONALLY_CLOSED', 'SETTLED'].includes(order.status) && scope.audience === 'customer' && renter && !order.service_review) actions.push('review');
  if ((order.status === 'IN_PROGRESS' || order.status === 'OVERDUE') && scope.activeRole === 'NVVH' && canAccessBranch(scope, order.return_branch_id)) actions.push('return');
  if (order.status === 'PENDING_APPROVAL' && scope.activeRole === 'ROM' && canAccessBranch(scope, order.pickup_branch_id)) actions.push('approve', 'reject');
  return actions;
}
