/* Kiểu tạm theo demo-api (CLAUDE.md Mục 12.4); thay bằng client sinh từ OpenAPI. */
/** Biển số và mẫu xe đi kèm mã xe để giao diện không phải hiện mã nội bộ. */
export interface VehicleRef { vehiclePlate?: string | null; modelName?: string | null }
export interface WorkOrderItem extends VehicleRef { rentalOrderId: string; status: string; pickupAt: string; returnAt: string; vehicleId: string | null; customerName?: string | null }
export interface WorkQueue {
  refunds?: WorkOrderItem[];
  settlements?: WorkOrderItem[];
  date: string;
  branchIds: string[];
  pickups: WorkOrderItem[];
  returns: WorkOrderItem[];
  overdue: WorkOrderItem[];
  readinessChecks: (VehicleRef & { vehicleId: string; status: string })[];
  incidentsToVerify: (VehicleRef & { incidentId: string; type: string; verifyDeadlineAt: string | null; createdAt?: string; description?: string; reportedByName?: string | null; customerName?: string | null })[];
  maintenanceOrders: (VehicleRef & { maintenanceOrderId: string; status: string; vehicleId: string; assignedToMe: boolean; reason?: string; createdAt?: string; createdByName?: string | null })[];
  incidentActions: (VehicleRef & { assignmentId: string; incidentId: string; description?: string | null })[];
}
export interface Handover {
  id: string;
  shift?: { id: string };
  branchId: string;
  submittedBy: string;
  status: 'DRAFT' | 'SUBMITTED' | 'DISCREPANCY' | 'ESCALATED' | 'ACKNOWLEDGED' | 'RESOLVED';
  version: number;
  notes: string;
  submittedAt: string | null;
  deadlineAt: string | null;
}
export interface ListResponse<T> { items: T[]; meta?: { total: number } }

export interface Deposit { awaitingIncident?: boolean; heldAmount?: number; id: string; status: string; amount: number; holdbackAmount: number; holdbackUntil?: string | null; debtAmount: number; refundAmount: number; forfeitAmount?: number; deductedAmount?: number }
export interface Deduction { id: string; kind: string; incidentId: string | null; reason?: string; amount: number; status: string }
export type DepositDetail = Deposit & { deductions: Deduction[]; pendingCashRefund: number; pendingRentalRefund: number };
export interface Settlement { rentalOrderId: string; deposit: Deposit | null; deductions: Deduction[]; refunds: { id: string; amount: number; reason: string; status: string }[]; lateFee: number }
export interface RiskAssessment { score: number; threshold: number }
export interface Order {
  returnedByName?: string | null;
  pickupInspectionId?: string | null;
  returnInspectionId?: string | null;
  id: string;
  status: string;
  version: number;
  customerId: string;
  customerName?: string | null;
  customerPhone?: string | null;
  /** Rủi ro RP-02, chỉ nhân viên nhận. `null`: khách mới, chưa đủ dữ liệu; không có trường: chức năng đang tắt. */
  customerRisk?: RiskAssessment | null;
  channel: string;
  vehicleModelId: string;
  vehicleId: string | null;
  vehicle: { plate: string; modelName: string } | null;
  pickupBranchId: string;
  holdExpiresAt?: string | null;
  returnBranchId: string;
  pickupAt: string;
  returnAt: string;
  returnedAt: string | null;
  contractAccepted: boolean;
  lateFee: number;
  rentalFeeDue?: number;
  pendingRentalRefund?: number;
  pendingCashRefund?: number;
  priceSnapshot: null | { oneWayFee?: number; dailyRate: number; hourlyRate?: number; days: number; extraHours?: number; rentalAmount: number; depositAmount: number };
  deposit: Deposit | null;
  allowedActions: string[];
}
export interface ReadinessCondition { code: string; ok: boolean }
export interface Readiness { orderId: string; ready: boolean; conditions: ReadinessCondition[] }
export interface TimelineItem { at: string; entityType: string; entityId: string; transition: string; label: string | null; actor: string; actorName?: string | null }
export interface UploadTicket { fileId: string; uploadUrl: string; method: string; headers: Record<string, string> }

export interface Vehicle { id: string; modelName: string; plate: string; branchId: string; status: string; odo: number; energyLevel: number; docsExpireAt: string | null; version: number }
export interface CleaningItem { code: string; label: string; done: boolean }
export interface CleaningChecklist { vehicleId: string; items: CleaningItem[] }
export interface ReadinessPreview { vehicleId: string; status: string; C2: boolean | null; C4: boolean; C5: boolean; C6: boolean; detail: { energyLevel: number; energyMin: number; openIncidentIds: string[]; maintenanceDue?: boolean; flaggedMaintenanceIds: string[]; docsExpireAt: string | null } }
export interface ReadinessResult { result: 'PASSED' | 'FAILED_DOCUMENTS' | 'FAILED_MAINTENANCE'; failed?: string[]; maintenanceOrderId?: string; vehicle: { id: string; status: string } }
export interface Proposal { incidentId: string; generatedBy: string; aiAvailable: boolean; severity: string; priority: string; suggestedAction: string; blocksOperation?: boolean; rationale: string }
export interface Decision { adjusted?: boolean; action: string; severity: string; priority: string; deductionAmount: number; blocksOperation?: boolean; reason: string | null; customerMessage?: string; decidedBy: string; decidedAt: string }
export interface Incident {
  id: string; rentalOrderId: string | null; vehicleId: string | null; branchId: string; type: string; description: string; photoFileIds: string[];
  status: 'RECORDED' | 'VERIFIED' | 'PROPOSAL' | 'PROCESSED' | 'DISPUTED' | 'CLOSED'; version: number; createdAt: string; source: string;
  vehiclePlate?: string | null; customerName?: string | null; returnedByName?: string | null; receivedByName?: string | null; reportedByName?: string | null;
  allowedActions: string[]; reportedBy: string | null; verifyDeadlineAt: string | null; verification: { findings: string; by: string; at: string } | null;
  proposal: Proposal | null; decision: Decision | null; processedAt: string | null;
}

export interface MaintenanceOrder extends VehicleRef {
  createdByName?: string | null;
  id: string; vehicleId: string; branchId: string; reason: string; source: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'AT_GARAGE' | 'COMPLETED' | 'CANCELLED'; version: number; createdBy: string; createdAt: string;
  assigneeId: string | null; garageName?: string; garageContact?: string; result?: string; consecutive?: number; actualCost?: number; odo?: number;
}
export interface HandoverSummary {
  cashCollected: number; cashBalance?: number; openOrders: string[]; pendingPickups: string[]; vehiclesAtBranch: { id: string; status: string }[]; openIncidents: string[];
}
export interface ShiftHandover extends Handover {
  summary: HandoverSummary;
  discrepancies: { type: string; description: string }[];
  cashInDrawer?: number;
  ackBy?: string;
  resolution?: string;
}

export interface AssignableUser { id: string; staffCode: string; name: string }

export interface Refund {
  id: string; rentalOrderId: string; amount: number; reason: string; channel: 'VNPAY' | 'CASH'; status: 'PENDING' | 'SUCCEEDED' | 'FAILED';
  requestedAt: string | null; processedAt: string | null; completedAt: string | null; completedByName: string | null; manualMethod: 'CASH' | 'BANK_TRANSFER' | null; reference: string | null;
}
