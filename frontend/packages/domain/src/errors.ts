/** Phần của Problem Details mà tầng giao diện cần (CLAUDE.md Mục 12.1). */
export interface ProblemLike {
  status: number;
  code?: string;
  retryAfterSeconds?: number;
}

export type ErrorKind =
  | 'validation'
  | 'unauthenticated'
  | 'forbidden'
  | 'not-found'
  | 'invalid-transition'
  | 'schedule-conflict'
  | 'version-conflict'
  | 'guard-failed'
  | 'precondition'
  | 'rate-limited'
  | 'connection';

export interface ErrorPresentation {
  kind: ErrorKind;
  message: string;
}

/** Nhãn tiếng Việt cho các điều kiện `GUARD_FAILED` đã biết (Mục 13.1). */
export const GUARD_LABEL: Record<string, string> = {
  DEPOSIT_NOT_HELD: 'Chưa giữ cọc',
  DEPOSIT_HELD: 'Chưa giữ cọc',
  CONTRACT_ACCEPTED: 'Khách chưa chấp nhận hợp đồng',
  CONTRACT_NOT_ACCEPTED: 'Khách chưa chấp nhận hợp đồng',
};

/** Ánh xạ mã lỗi HTTP và `code` sang kiểu xử lý và thông báo (Mục 13.1). */
export function describeProblem(problem: ProblemLike): ErrorPresentation {
  const { status, code } = problem;
  if (status === 400) {
    return { kind: 'validation', message: 'Thông tin chưa hợp lệ. Kiểm tra các trường được đánh dấu.' };
  }
  if (status === 401) {
    return { kind: 'unauthenticated', message: 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.' };
  }
  if (status === 403) {
    return { kind: 'forbidden', message: 'Bạn không có quyền thực hiện thao tác này.' };
  }
  if (status === 404) {
    return { kind: 'not-found', message: 'Không tìm thấy nội dung này.' };
  }
  if (status === 409) {
    if (code === 'SCHEDULE_CONFLICT') {
      return { kind: 'schedule-conflict', message: 'Lịch vừa thay đổi, không còn trống như trước.' };
    }
    return {
      kind: 'invalid-transition',
      message: 'Thao tác không còn phù hợp với trạng thái hiện tại.',
    };
  }
  if (status === 412) {
    return {
      kind: 'version-conflict',
      message: 'Bản ghi vừa được cập nhật bởi người khác, vui lòng tải lại.',
    };
  }
  if (status === 422) {
    return { kind: 'guard-failed', message: 'Chưa đủ điều kiện để thực hiện thao tác này.' };
  }
  if (status === 428) {
    return { kind: 'precondition', message: 'Đã có lỗi hệ thống. Hãy thử lại sau.' };
  }
  if (status === 429) {
    const wait = problem.retryAfterSeconds;
    return {
      kind: 'rate-limited',
      message: wait
        ? `Thao tác quá nhiều lần, thử lại sau ${wait} giây.`
        : 'Thao tác quá nhiều lần, thử lại sau ít phút.',
    };
  }
  return { kind: 'connection', message: 'Mất kết nối. Thao tác chưa được gửi; thử lại khi có mạng.' };
}

/** Nhãn một điều kiện `GUARD_FAILED`; mã chưa có nhãn được trả nguyên để không che lỗi. */
export function guardLabel(code: string): string {
  return GUARD_LABEL[code] ?? code;
}

/** Thông báo dưới ô cho mã lỗi theo trường (`errors[].code`, Mục 13.1 dòng 400). */
const FIELD_CODE_MESSAGE: Record<string, string> = {
  UNKNOWN_FILE: 'Không tìm thấy tệp. Vui lòng tải lại.',
  FILE_TYPE_MISMATCH: 'Định dạng tệp không khớp. Hãy chọn tệp khác.',
  REQUIRED: 'Chưa nhập thông tin này.',
  INVALID_FORMAT: 'Định dạng chưa đúng.',
  TOO_SHORT: 'Mật khẩu cần có ít nhất 8 ký tự.',
  TOO_LONG: 'Mật khẩu quá dài.',
  TOO_MANY: 'Đã quá số lượng cho phép.',
  TOO_COMMON: 'Mật khẩu này quá phổ biến, hãy chọn mật khẩu khác.',
  LESS_THAN_PREVIOUS: 'Số km không được nhỏ hơn số km đã ghi trước đó.',
  OUT_OF_RANGE: 'Giá trị chưa nằm trong khoảng cho phép.',
  INVALID_VALUE: 'Giá trị chưa hợp lệ.',
};

/** Thông báo cho một lỗi theo trường: ưu tiên `message` của API, sau đó theo mã, cuối cùng là câu chung. */
export function fieldErrorMessage(error: { code?: string | undefined; message?: string | undefined }): string {
  if (error.message) return error.message;
  return (error.code && FIELD_CODE_MESSAGE[error.code]) || 'Thông tin chưa hợp lệ.';
}

const GUARD_MESSAGES: Record<string, string> = {
  FILE_NOT_UPLOADED: 'Tệp chưa tải lên xong. Vui lòng kiểm tra lại.',
  FILE_TYPE_MISMATCH: 'Định dạng tệp không khớp. Hãy chọn tệp khác.',
  PICKUP_TIME_PASSED: 'Đã qua giờ nhận xe. Vui lòng liên hệ cơ sở.',
  READINESS_CHECK_MISMATCH: 'Điều kiện đã thay đổi. Hãy tải lại trước khi xác nhận.',
  NO_OUTSTANDING_DEBT: 'Đơn không còn công nợ phải thu.',
  AMOUNT_OUT_OF_RANGE: 'Số tiền vượt quá công nợ còn lại.',
  INSUFFICIENT_CASH: 'Két không đủ tiền mặt để chi khoản này',
  CASH_FLOAT_NOT_OPEN: 'Vào Ca của tôi để nhập tiền mặt đầu ca hoặc tiếp nhận bàn giao trước khi thu chi.',
  CASH_FLOAT_ALREADY_OPEN: 'Ca này đã mở két. Hãy kiểm tra lại Ca của tôi.',
  HANDOVER_REQUIRED: 'Hãy tiếp nhận bàn giao hoặc chờ xử lý chênh lệch trước khi thu chi.',
  NO_OPEN_SHIFT: 'Bạn chưa có ca đang mở tại chi nhánh này. Hãy liên hệ quản lý để kiểm tra ca làm việc.',
  RENTAL_FEE_NOT_PAID: 'Chưa thu đủ tiền thuê',
  RENTAL_FEE_PAID: 'Đơn đã thu tiền thuê. Vui lòng hủy tại quầy.',
  INSPECTION_ALREADY_EXISTS: 'Đã có biên bản cho đơn này. Hãy mở lại biên bản hiện có.',
  ODOMETER_BELOW_PICKUP: 'Số km nhận lại phải từ số km khi giao xe trở lên.',
  RECOVERY_REQUIRED: 'Cần quản lý xác nhận đã thu hồi xe.',
  V06_REQUIRED: 'Cần ghi nhận xe ngưng khai thác trong lượt thuê này.',
  ACTIVE_RENTAL: 'Xe còn lượt thuê đang diễn ra.',
  NO_RENTAL_ORDER: 'Sự cố không gắn với đơn thuê. Hãy bỏ khoản khấu trừ.',
  CHARGE_ALREADY_PAID: 'Khách đã trả trực tiếp khoản phí này. Hãy kiểm tra lịch sử thu tiền của đơn vì màn này chưa hỗ trợ hoàn khoản đã thu.',
  DEBT_ALREADY_PAID: 'Mức giảm bao gồm cả công nợ khách đã trả. Hãy kiểm tra lịch sử thu tiền của đơn vì màn này chưa hỗ trợ hoàn phần nợ đã thu.',
  DEPOSIT_NOT_AVAILABLE: 'Đơn thuê không còn tiền cọc để khấu trừ.',
  DEPOSIT_NOT_HELD: 'Chưa giữ cọc',
  DEPOSIT_HELD: 'Chưa giữ cọc',
  CONTRACT_ACCEPTED: 'Khách chưa chấp nhận hợp đồng',
  CONTRACT_NOT_ACCEPTED: 'Khách chưa chấp nhận hợp đồng',
  RENTER_DOCUMENTS_INVALID: 'Giấy tờ của khách chưa hợp lệ',
  IT_ADMIN_CANNOT_COMBINE: 'Quản trị hệ thống không được kiêm vai trò nào khác',
  ROLE_COMBINATION_NOT_ALLOWED: 'Chỉ được kiêm nhiệm Quản lý vận hành với Nhân viên vận hành, hoặc Giám đốc với Quản lý vận hành',
  NOT_ALLOWED_FOR_ROLE: 'Vai trò này không gán chi nhánh',
  CANNOT_LOCK_SELF: 'Không thể tự khóa tài khoản của mình',
  CANNOT_CHANGE_SELF: 'Không thể tự bỏ vai trò quản trị của mình',
  VEHICLE_DOCUMENTS_INVALID: 'Giấy tờ xe chưa còn hiệu lực',
  RENTER_DOCUMENTS_VALID: 'Giấy tờ của khách chưa hợp lệ',
  INSPECTION_INCOMPLETE: 'Biên bản chưa đủ sáu nhóm thông tin',
  INSPECTION_RECORDED: 'Chưa có biên bản bàn giao',
  AMOUNT_MISMATCH: 'Số tiền nhận chưa bằng số phải thu',
  DOCUMENT_EXPIRED: 'Giấy tờ đã hết hạn',
  UNDERAGE: 'Người thuê chưa đủ tuổi lái loại xe này',
  SUBSTITUTION_NOT_IN_CONTRACT: 'Hợp đồng đã ký chưa có điều khoản thay xe khác mẫu',
  LICENSE_CLASS_INSUFFICIENT: 'Hạng GPLX không lái được xe thuê',
  LICENSE_EXPIRED: 'GPLX hết hạn trước giờ nhận xe',
  HANDOVER_INSPECTION_MISSING: 'Chưa có biên bản bàn giao đã xác nhận',
  HANDOVER_REPORT_REQUIRED: 'Giao xe cho garage cần biên bản kèm ảnh',
  ROM_APPROVAL_REQUIRED: 'Cần quản lý khác đồng ý chuyển garage',
  CONSECUTIVE_DECISION_REQUIRED: 'Chờ quản lý quyết định tiếp tục sửa',
  MAINTENANCE_ALREADY_OPEN: 'Xe đã có lệnh bảo dưỡng đang mở.',
  NOT_ASSIGNED: 'Quản lý chưa phân công lệnh này cho bạn',
  READINESS_CHECK_FAILED: 'Điều kiện sẵn sàng chưa đạt',
  INSPECTION_NOT_COMPARED: 'Biên bản nhận lại chưa được đối chiếu',
  ORDER_OVERDUE: 'Đơn đã quá hạn nên không gia hạn được',
  ORDER_NOT_RETURNED: 'Đơn chưa được nhận lại',
  DEBT_WITHIN_HOLD_PERIOD: 'Khoản nợ còn trong thời gian giữ cọc dự phòng',
  PENDING_INCIDENTS: 'Đơn còn sự cố chưa xử lý xong',
  BRANCH_WITHOUT_MANAGER: 'Chi nhánh đang hoạt động phải có ít nhất một quản lý vận hành',
  BRANCH_MANAGER_EXISTS: 'Chi nhánh đã có quản lý vận hành',
  ACCOUNT_LOCKED: 'Tài khoản đang bị khóa. Hãy mở khóa trước khi tiếp tục.',
  NO_EMAIL: 'Tài khoản chưa có email để nhận liên kết đặt lại mật khẩu.',
};

/** Nhãn tiếng Việt cho mã điều kiện của lỗi 422 `GUARD_FAILED` (Mục 13.1). Mã lạ rơi về câu chung. */
export function guardMessage(code: string): string {
  return GUARD_MESSAGES[code] ?? 'Chưa đủ điều kiện để thực hiện thao tác này';
}
