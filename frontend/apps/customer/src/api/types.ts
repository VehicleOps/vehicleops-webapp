/*
 * Kiểu dữ liệu tạm theo demo-api/README.md và CLAUDE.md Mục 12.
 * Thay bằng client sinh từ OpenAPI khi back-end có (Mục 12.4).
 */

export interface Me {
  id: string;
  role: string;
  roles: string[];
  aud: string;
  displayName: string;
  email: string | null;
  phone: string | null;
  branchIds: string[];
  status: string;
  version: number;
}

export interface LoginResponse {
  accessToken: string;
  expiresIn: number;
  aud: string;
  user: Me;
}

export interface ListResponse<T> {
  items: T[];
  meta?: { total: number; page?: number; pageSize?: number; unreadCount?: number };
}

export interface Branch {
  id: string;
  name: string;
  address: string;
  /** D-30 (ERD-23): back-end không lưu giờ mở cửa; giao diện dùng BRANCH_OPEN_HOURS khi thiếu. */
  openHours?: string;
  status: string;
}

export interface VehicleModel {
  id: string;
  name: string;
  type: string;
  seats: number;
  fuel: string;
  transmission?: string;
  dailyRate: number;
  depositAmount: number;
}

export interface PolicyParameter {
  key: string;
  value: number | string | boolean;
  unit: string;
}

export interface TermsVersion {
  consentDocuments?: { purpose: string; title: string; required: boolean; versionNo: number; content: string }[];
  id: string;
  kind: string;
  version: string;
  status: string;
  effectiveFrom: string;
}

export interface Consent {
  purpose: string;
  title: string;
  required: boolean;
  accepted: boolean;
  acceptedAt: string | null;
  termsVersion?: string | null;
  currentTermsVersion?: string;
  versionNo?: number | null;
  currentVersionNo?: number;
  needsReaccept: boolean;
}

export interface Quote {
  vehicleModelId: string;
  pickupBranchId: string;
  returnBranchId: string;
  pickupAt: string;
  returnAt: string;
  days: number;
  extraHours?: number;
  dailyRate: number;
  hourlyRate?: number;
  rentalAmount: number;
  depositAmount: number;
  totalAmount: number;
  priceListId: string;
  priceListVersion: number;
  quotedAt: string;
  holdMinutes: number;
}

export interface ReservationRequest {
  requestId: string;
  status: 'QUEUED' | 'PROCESSING' | 'SUCCEEDED' | 'REJECTED';
  rentalOrderId?: string;
  orderStatus?: string;
  reason?: string;
  suggestions?: { vehicleModelId: string; name: string; dailyRate: number }[];
}

export interface DepositView {
  id: string;
  status: string;
  amount: number;
  awaitingIncident?: boolean;
  holdbackAmount: number;
  debtAmount: number;
  refundAmount: number;
  forfeitAmount: number;
  deductedAmount: number;
}

export interface Order {
  id: string;
  status: string;
  version: number;
  vehicleModelId: string;
  pickupBranchId: string;
  returnBranchId: string;
  pickupAt: string;
  returnAt: string;
  returnedAt: string | null;
  holdExpiresAt: string | null;
  contractAccepted: boolean;
  /** Mã biên bản bàn giao, trả nhận mới nhất chưa hủy mà khách được xem; null khi chưa có (Mục 19.28, C-60). */
  pickupInspectionId?: string | null;
  handoverInspectionId?: string | null;
  returnInspectionId: string | null;
  lateFee: number;
  extensionAmount?: number;
  reviewed: boolean;
  cancelReason: string | null;
  rentalFeeDue?: number;
  pendingRentalRefund?: number;
  pendingCashRefund?: number;
  priceSnapshot: null | { oneWayFee?: number; dailyRate: number; hourlyRate?: number; days: number; extraHours?: number; rentalAmount: number; depositAmount: number };
  deposit: DepositView | null;
  vehicle: { plate?: string; modelName?: string } | null;
  allowedActions: string[];
}

export interface Contract {
  rentalOrderId: string;
  termsVersion: string;
  accepted: boolean;
  sections: string[];
}

export interface Payment {
  id: string;
  rentalOrderId: string;
  purpose: 'DEPOSIT' | 'DEBT';
  amount: number;
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'EXPIRED' | 'REFUNDING';
  depositStatus: string;
  orderStatus: string;
}

export interface CreatedPayment {
  id: string;
  status: string;
  amount: number;
  paymentUrl: string;
  expiresAt: string | null;
}

export interface CancellationQuote {
  rentalRefund?: number;
  rentalOrderId: string;
  cancellable: boolean;
  depositPaid: number;
  forfeitAmount: number;
  refundAmount: number;
  policy: { H: number; forfeitRate: number };
}

export interface TimelineItem {
  at: string;
  entityType: string;
  entityId: string;
  transition: string;
  label: string | null;
  actor: string;
}

export interface ExtensionQuote {
  rentalOrderId: string;
  currentReturnAt: string;
  newReturnAt: string;
  extraDays: number;
  extraHours?: number;
  dailyRate: number;
  hourlyRate?: number;
  extensionAmount: number;
  newRentalAmount: number;
}

export interface ExtensionResult extends ReservationRequest {
  newReturnAt?: string;
  extensionAmount?: number;
  maxReturnAt?: string | null;
  docsExpireAt?: string;
}

export interface Notification {
  id: string;
  title: string;
  link: string | null;
  createdAt: string;
  read: boolean;
}

export interface Incident {
  id: string;
  rentalOrderId: string | null;
  type: string;
  description: string;
  photoFileIds: string[];
  status: string;
  version: number;
  createdAt: string;
  result: { action: string; deductionAmount: number; message: string | null } | null;
  disputeDeadlineAt: string | null;
  canDispute?: boolean;
  canAccept?: boolean;
  dispute: { status: string; reason: string; response: string | null } | null;
}

export interface UploadTicket {
  fileId: string;
  uploadUrl: string;
  method: string;
  headers: Record<string, string>;
}

export interface InspectionSection {
  items?: { code: string; condition: string; note?: string }[];
  odo?: number;
  energyLevel?: number;
  photoFileIds?: string[];
}

export interface InspectionView {
  id: string;
  type: 'PICKUP' | 'HANDOVER' | 'RETURN';
  status: string;
  groups: string[];
  sections: Record<string, InspectionSection>;
}
