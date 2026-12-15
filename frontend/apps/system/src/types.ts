export interface ListResponse<T> { items: T[]; meta?: { total: number } }
export interface Account { id: string; staffCode: string; fullName: string; email: string | null; phone: string | null; role: string; roles: string[]; branchIds: string[]; status: 'ACTIVE' | 'LOCKED'; version: number; etag?: string; createdAt: string | null; lastLoginAt: string | null }
export interface CustomerAccount { etag?: string; version?: number; id: string; fullName: string; email: string | null; phone: string | null; status: 'ACTIVE' | 'LOCKED'; createdAt: string | null; lastLoginAt: string | null }
export interface Branch { id: string; name: string; address: string; phone?: string; openHours?: string; manager?: { id: string; staffCode: string; fullName: string; phone: string | null } | null; status: 'ACTIVE' | 'INACTIVE'; version: number; etag?: string; vehicleCount?: number; managers?: { staffCode: string; fullName: string; phone: string | null }[] }
export interface AuditEvent { at: string; entityType: string; entityId: string; transition: string; from: string | null; to: string | null; actor: string | null; actorName?: string | null; actorRole?: string | null }
export interface Integration {
  provider: 'vnpay' | 'email' | 'llm'; enabled: boolean; version: number; updatedAt: string | null; lastTest: { at: string; ok: boolean } | null;
  [key: string]: unknown;
}
export interface TestResult { provider: string; ok: boolean; testedAt: string; checks: { code: string; ok: boolean; detail?: string }[] }
