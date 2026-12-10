export interface PolicyParam {
  key: string; group: 'BUSINESS' | 'AI'; value: number; unit: string; min: number; max: number; valueType: 'NUMBER' | 'BOOLEAN';
  version: number; effectiveFrom?: string;
}
export interface TermsVersion { id: string; kind: string; version: string; status: string; effectiveFrom: string; content?: string }
export interface AuditEvent { at: string; entityType: string; entityId: string; transition: string; from: string | null; to: string | null; actor: string }
export interface Branch { id: string; name: string }
