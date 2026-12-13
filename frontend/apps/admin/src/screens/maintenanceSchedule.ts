import { ApiError } from '@vehicleops/api-client';
import { fieldErrorsOf } from '../ErrorBanner';

export function maintenanceDate(days: number): string {
  return new Date(Date.now() + days * 86400e3 + 7 * 3600e3).toISOString().slice(0, 10);
}

export function maintenanceErrors(error: unknown) {
  const fields = fieldErrorsOf(error);
  if (error instanceof ApiError) {
    const code = error.fieldErrors.find((e) => e.field === 'scheduledStartAt')?.code;
    if (error.code === 'SCHEDULE_CONFLICT' || code === 'SCHEDULE_CONFLICT') {
      fields.scheduledStartAt = 'Xe có lịch khác trong khoảng bảo dưỡng. Hãy chọn ngày khác.';
    } else if (code === 'INVALID_VALUE') {
      fields.scheduledStartAt = 'Chọn ngày từ hôm nay đến 30 ngày tới.';
    }
  }
  return fields;
}
