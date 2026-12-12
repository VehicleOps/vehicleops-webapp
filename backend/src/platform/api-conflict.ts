import { ApiExtension } from '@nestjs/swagger';

// Mã 409 một thao tác có thể trả; addProblemResponses (app.setup) đổi thành phản hồi trong OpenAPI.
export const ApiConflict = (...codes: string[]) => ApiExtension('x-conflict-codes', { codes });
