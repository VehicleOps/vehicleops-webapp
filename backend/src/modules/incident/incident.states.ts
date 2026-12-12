// D-43: sự cố ở các trạng thái này còn có thể phát sinh khấu trừ.
export const OPEN_INCIDENT_STATES = ['RECORDED', 'VERIFIED', 'PROPOSAL', 'DISPUTED'] as const;
