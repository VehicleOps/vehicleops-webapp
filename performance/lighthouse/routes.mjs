// Màn hình được đo. ID lấy từ dữ liệu mock dựng ở seed.mjs; `{x}` được thay bằng giá trị seed trả về.
export const APPS = { customer: 5271, ops: 5272, admin: 5273, policy: 5274, system: 5275 };

const q = 'branch=CN-Q3&from={from}&to={to}';
const group = (app, role, paths) => paths.map((path) => ({ app, role, path }));

export const ROUTES = [
  ...group('customer', null, ['/', `/tim-xe?${q}`, `/mau-xe/VF5?${q}`, '/dang-nhap', '/dang-ky', '/quen-mat-khau', '/dat-lai-mat-khau/khong-hop-le', '/khong-co-trang']),
  ...group('customer', 'kh1', [
    `/dat-xe?model=VF5&${q}`, '/don', '/don/{settled}', '/don/{confirmed}/hop-dong', '/don/{inProgress}/bien-ban', '/don/{inProgress}/gia-han',
    '/don/{inProgress}/su-co/moi', '/don/{settled}/danh-gia', '/su-co/{incident}', '/thong-bao', '/tai-khoan', '/tai-khoan/sua', '/tai-khoan/mat-khau', '/tai-khoan/dong-y',
  ]),
  ...group('ops', null, ['/dang-nhap']),
  ...group('ops', 'nvvh-q1', [
    '/ca', '/viec-hom-nay', '/tao-don', '/don/{inProgress}', '/don/{inProgress}/dong-thoi-gian', '/don/{confirmed}/giao-xe/kiem-tra', '/don/{confirmed}/giao-xe/giay-to',
    '/don/{confirmed}/thu-tien', '/don/{inProgress}/nhan-lai', '/don/{returned}/doi-chieu?bb={returnInspection}', '/don/{returned}/quyet-toan', '/don/{inProgress}/gia-han',
    '/bien-ban/{returnInspection}', '/bien-ban/{returnInspection}/xac-nhan', '/xe/XE-06/san-sang', '/su-co', '/su-co/moi', '/su-co/{incident}', '/bao-duong/{maintenance}', '/ca/ban-giao', '/ca/tiep-nhan/{handover}',
  ]),
  ...group('admin', null, ['/dang-nhap']),
  ...group('admin', 'rom1', [
    '/hop-thu', '/don', '/don/tien-coc', '/don/{inProgress}', '/don/{confirmed}/doi-xe', '/ca', '/ca/{handover}', '/doi-xe/phuong-tien', '/doi-xe/phuong-tien/XE-01',
    '/doi-xe/mau-xe', '/doi-xe/bang-gia', '/doi-xe/bao-duong', '/doi-xe/lich', '/su-co/danh-sach', '/su-co/{incident}/xet-duyet', '/su-co/vi-pham', '/su-co/phan-cong',
    '/bao-cao/van-hanh', '/bao-cao/danh-gia',
  ]),
  ...group('policy', null, ['/dang-nhap']),
  ...group('policy', 'gd1', ['/tham-so', '/tham-so-ai', '/dieu-khoan', '/lich-su', '/bao-cao/van-hanh', '/bao-cao/danh-gia']),
  ...group('system', null, ['/dang-nhap']),
  ...group('system', 'it1', ['/tai-khoan', '/chi-nhanh', '/dich-vu/vnpay', '/dich-vu/email', '/dich-vu/llm', '/nhat-ky']),
];
