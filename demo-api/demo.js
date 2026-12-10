// Kich ban demo API VehicleOps tren mock server.
//   node demo.js            chay lan luot 9 canh, dung lai cho Enter giua cac buoc
//   node demo.js 4          chi chay canh 4 (moi canh tu tao du lieu, chay doc lap)
//   node demo.js --auto     chay het, khong dung (de tap duot)
'use strict';
const crypto = require('crypto');
const readline = require('readline');

const HOST = process.env.API || 'http://localhost:3000';
const BASE = `${HOST}/api/v1`;
const AUTO = process.argv.includes('--auto');
const ONLY = process.argv.slice(2).find((a) => /^\d+$/.test(a));
const VNPAY_SECRET = 'DEMO_SECRET_KEY';

const C = { dim: '\x1b[2m', b: '\x1b[1m', r: '\x1b[0m', g: '\x1b[32m', y: '\x1b[33m', red: '\x1b[31m', c: '\x1b[36m', m: '\x1b[35m' };
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const pause = (msg = 'Enter để tiếp tục') => AUTO ? Promise.resolve() : new Promise((r) => rl.question(`${C.dim}  ⏎ ${msg}${C.r}`, () => r()));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const title = (n, t, note) => console.log(`\n${C.b}${C.m}══ Cảnh ${n}. ${t} ══${C.r}\n${C.dim}${note}${C.r}`);
const say = (t) => console.log(`${C.y}» ${t}${C.r}`);

const SHOW_HEADERS = ['location', 'retry-after', 'etag', 'idempotent-replayed', 'content-type'];
async function call(method, path, { token, body, headers = {}, quiet = false, raw = false } = {}) {
  const url = raw ? `${HOST}${path}` : `${BASE}${path}`;
  const h = { ...headers };
  if (token) h.Authorization = `Bearer ${token}`;
  if (body) h['Content-Type'] = 'application/json';
  const res = await fetch(url, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text(); let json; try { json = JSON.parse(text); } catch { json = text; }
  if (!quiet) {
    const hs = Object.entries(h).filter(([k]) => k !== 'Content-Type').map(([k, v]) => `${k}: ${v}`).join('  ');
    const shownPath = (raw ? path : '/api/v1' + path).replace(/(vnp_SecureHash=)([0-9a-f]{12})[0-9a-f]+/, '$1$2…').replace(/vnp_TmnCode=[^&]*&|&vnp_TransactionStatus=[^&]*|&vnp_TransactionNo=[^&]*|&vnp_PayDate=[^&]*/g, '');
    console.log(`\n${C.c}${method} ${shownPath}${C.r}  ${C.dim}${hs}${C.r}`);
    if (body) console.log(`${C.dim}${JSON.stringify(body)}${C.r}`);
    const col = res.status < 300 ? C.g : res.status < 500 ? C.red : C.red;
    const shown = SHOW_HEADERS.filter((k) => res.headers.get(k) && !(k === 'content-type' && res.status < 300)).map((k) => `${k}: ${res.headers.get(k)}`).join('  ');
    console.log(`${col}${C.b}← ${res.status}${C.r}  ${C.dim}${shown}${C.r}`);
    console.log(typeof json === 'string' ? json : JSON.stringify(json, null, 2).split('\n').map((l) => '  ' + l).join('\n'));
  }
  return { status: res.status, headers: res.headers, body: json };
}
async function waitResult(requestId, token, quiet = false) {
  let r = await call('GET', `/reservation-requests/${requestId}`, { token, quiet });
  while (['QUEUED', 'PROCESSING'].includes(r.body.status)) {
    await sleep(Number(r.headers.get('retry-after') || 1) * 500);
    r = await call('GET', `/reservation-requests/${requestId}`, { token, quiet: true });
  }
  if (!quiet) { console.log(`${C.dim}  ... hỏi lại theo Retry-After cho tới khi xong${C.r}`); await call('GET', `/reservation-requests/${requestId}`, { token }); }
  return r.body;
}
const reset = () => call('POST', '/demo/reset', { raw: true, quiet: true });
const booking = (o = {}) => ({ vehicleModelId: 'VIOS', pickupBranchId: 'CN-Q1', returnBranchId: 'CN-Q1', pickupAt: '2026-12-10T09:00:00+07:00', returnAt: '2026-12-12T09:00:00+07:00', ...o });
async function bookQuiet(token, extra = {}) {
  const r = await call('POST', '/rental-orders', { token, body: booking(extra), quiet: true });
  const res = await waitResult(r.body.requestId, token, true); return res.rentalOrderId;
}
function vnpParams(txnRef, amount, extra = {}) {
  const q = { vnp_TmnCode: 'DEMO0001', vnp_TxnRef: txnRef, vnp_Amount: String(amount * 100), vnp_ResponseCode: '00', vnp_TransactionStatus: '00', vnp_TransactionNo: '14412345', vnp_PayDate: '20261210083000', ...extra };
  const data = Object.keys(q).sort().map((k) => `${k}=${encodeURIComponent(q[k]).replace(/%20/g, '+')}`).join('&');
  q.vnp_SecureHash = crypto.createHmac('sha512', VNPAY_SECRET).update(data).digest('hex');
  return q;
}
const ipnPath = (q) => `/api/v1/payments/vnpay/ipn?${new URLSearchParams(q)}`;
async function payDeposit(orderId, quiet = true) {
  const o = (await call('GET', `/rental-orders/${orderId}`, { token: 'kh1', quiet: true })).body;
  return call('GET', ipnPath(vnpParams(o.deposit.txnRef, o.deposit.amount)), { raw: true, quiet });
}

// Khách rủi ro thấp thứ hai, tạo tại quầy (KH-2 vượt ngưỡng nên đơn của khách này luôn chờ duyệt). /demo/reset giữ lại hồ sơ.
async function walkInCustomer() {
  const found = await call('GET', '/customer-accounts?phone=0911222333', { token: 'nvvh-q1', quiet: true });
  if (found.body.items.length) return found.body.items[0].id;
  return (await call('POST', '/customer-accounts', { token: 'nvvh-q1', body: { fullName: 'Lê Thảo', phone: '0911222333' }, quiet: true })).body.id;
}

// ================================================================== các cảnh
const scenes = {
  1: ['Đặt xe bất đồng bộ và idempotency', 'POST /rental-orders trả 202; kết quả lấy qua /reservation-requests (mẫu Asynchronous Request-Reply).', async () => {
    await reset();
    say('Khách KH-1 (tỷ lệ rủi ro 0,10) bấm "Xác nhận đặt xe". Máy khách gửi kèm Idempotency-Key.');
    const key = crypto.randomUUID();
    const r1 = await call('POST', '/rental-orders', { token: 'kh1', body: booking(), headers: { 'Idempotency-Key': key } });
    await pause('Khách bấm nút lần nữa vì mạng chậm: gửi lại cùng khóa');
    await call('POST', '/rental-orders', { token: 'kh1', body: booking(), headers: { 'Idempotency-Key': key } });
    say('Cùng requestId, header Idempotent-Replayed: không có yêu cầu thứ hai trong hàng đợi.');
    await pause('Màn KH-07a "Đang xử lý" hỏi lại theo Location');
    const res = await waitResult(r1.body.requestId, 'kh1');
    await pause('Xem đơn vừa tạo');
    await call('GET', `/rental-orders/${res.rentalOrderId}`, { token: 'kh1' });
    say('Đơn CONFIRMED (R02), có Price Snapshot, cọc PENDING (D01), hạn giữ chỗ tạm P = 15 phút, ETag "v1".');
  }],
  2: ['Hai khách đặt cùng lúc chiếc xe cuối cùng', 'Hàng đợi FIFO theo mẫu xe (BR-S35): đúng một yêu cầu thành công, yêu cầu kia nhận gợi ý (BR-S37).', async () => {
    await reset();
    const walkIn = await walkInCustomer();
    say('Mẫu VIOS ở CN-Q1 chỉ còn XE-01. KH-1 và NVVH-Q1 (tạo hộ cho khách tại quầy) gửi cùng lúc, khoảng thuê chồng lấn.');
    const [a, b] = await Promise.all([
      call('POST', '/rental-orders', { token: 'kh1', body: booking() }),
      call('POST', '/rental-orders', { token: 'nvvh-q1', body: booking({ customerId: walkIn, pickupAt: '2026-12-11T09:00:00+07:00', returnAt: '2026-12-13T09:00:00+07:00' }) }),
    ]);
    await pause('Lấy kết quả hai yêu cầu');
    await waitResult(a.body.requestId, 'kh1');
    await waitResult(b.body.requestId, 'nvvh-q1');
    say('Yêu cầu đến sau là REJECTED, không phải lỗi HTTP, kèm gợi ý mẫu ACCENT cùng loại còn xe.');
  }],
  3: ['Ngưỡng rủi ro: đơn chờ duyệt', 'Tỷ lệ rủi ro vượt θ = 0,30 thì đơn chờ ROM duyệt (R01), dù khách tự đặt hay NVVH tạo hộ tại quầy.', async () => {
    await reset();
    say('KH-2 có tỷ lệ rủi ro 0,45 tự đặt qua Phân hệ Khách hàng.');
    const r = await call('POST', '/rental-orders', { token: 'kh2', body: booking() });
    const res = await waitResult(r.body.requestId, 'kh2');
    await call('GET', `/rental-orders/${res.rentalOrderId}`, { token: 'kh2' });
    say('PENDING_APPROVAL, chưa giữ lịch, chưa có cọc. Phản hồi cho khách không chứa tỷ lệ rủi ro.');
    await pause('NVVH tạo hộ tại quầy cho cùng khách này');
    const c = await call('POST', '/rental-orders', { token: 'nvvh-q1', body: booking({ customerId: 'KH-2' }) });
    const counter = await waitResult(c.body.requestId, 'nvvh-q1');
    await call('GET', `/rental-orders/${counter.rentalOrderId}`, { token: 'nvvh-q1' });
    say('Đơn tại quầy cũng PENDING_APPROVAL; nhân viên thấy tỷ lệ rủi ro, khách chờ quản lý duyệt.');
  }],
  4: ['Thanh toán cọc qua IPN của VNPay', 'VNPay gọi GET /payments/vnpay/ipn; kiểm tra chữ ký, giao dịch, số tiền, đã xử lý chưa (RspCode 97, 01, 04, 02, 00).', async () => {
    await reset();
    const id = await bookQuiet('kh1');
    const o = (await call('GET', `/rental-orders/${id}`, { token: 'kh1', quiet: true })).body;
    say(`Đơn ${id} đang chờ cọc ${o.deposit.amount.toLocaleString('vi-VN')} đ, mã giao dịch ${o.deposit.txnRef}.`);
    say('(1) Kẻ gian sửa số tiền trên URL mà không ký lại:');
    const forged = vnpParams(o.deposit.txnRef, o.deposit.amount); forged.vnp_Amount = '100';
    await call('GET', ipnPath(forged), { raw: true });
    await pause('(2) Chữ ký đúng nhưng số tiền sai');
    await call('GET', ipnPath(vnpParams(o.deposit.txnRef, 1000000)), { raw: true });
    await pause('(3) IPN hợp lệ');
    await call('GET', ipnPath(vnpParams(o.deposit.txnRef, o.deposit.amount)), { raw: true });
    await pause('(4) VNPay gọi lại lần nữa (cơ chế retry tối đa 10 lần)');
    await call('GET', ipnPath(vnpParams(o.deposit.txnRef, o.deposit.amount)), { raw: true });
    await call('GET', `/rental-orders/${id}`, { token: 'kh1' });
    say('Cọc HELD (D02) đúng một lần; lần gọi lặp nhận 02 và không ghi lại.');
  }],
  5: ['Phân quyền theo chi nhánh và chủ sở hữu', 'Bản ghi ngoài phạm vi trả 403 (NFR-01, NFR-02); branchId do máy khách gửi chỉ là bộ lọc.', async () => {
    await reset();
    const id = await bookQuiet('kh1');
    say(`Đơn ${id} thuộc CN-Q1, của KH-1.`);
    await call('GET', `/rental-orders/${id}`, { token: 'nvvh-q3' });
    await pause('Khách khác đoán đúng mã đơn');
    await call('GET', `/rental-orders/${id}`, { token: 'kh2' });
    await pause('NVVH đúng chi nhánh');
    await call('GET', `/rental-orders/${id}`, { token: 'nvvh-q1', quiet: false });
  }],
  6: ['Giao xe: một lệnh, ba FSM, kiểm soát đồng thời', 'POST /inspections/{id}/confirm: 422 khi điều kiện chưa đạt, 428 khi thiếu If-Match, 412 khi hai thiết bị cùng bấm; thành công thì K04, V04, R07 trong một giao dịch.', async () => {
    await reset();
    const id = await bookQuiet('kh1');
    const inspId = 'INSP-' + crypto.randomUUID().slice(0, 8);
    say(`Đơn ${id} đã xác nhận nhưng chưa đặt cọc. NVVH lập biên bản bàn giao đủ sáu nhóm.`);
    let ins = await call('PUT', `/inspections/${inspId}`, { token: 'nvvh-q1', body: { rentalOrderId: id, type: 'HANDOVER', groups: ['ODO', 'NHIEN_LIEU', 'NGOAI_THAT', 'AN_TOAN', 'NOI_THAT', 'PHU_KIEN'] } });
    say('PUT với mã do thiết bị sinh: đồng bộ ngoại tuyến gửi lại bao nhiêu lần cũng chỉ một bản ghi.');
    ins = await call('POST', `/inspections/${inspId}/submit`, { token: 'nvvh-q1', headers: { 'If-Match': ins.headers.get('etag') }, quiet: true });
    await pause('Màn TN-19 kiểm tra trước giao xe');
    await call('GET', `/rental-orders/${id}/handover-readiness`, { token: 'nvvh-q1' });
    await pause('Thử giao xe khi chưa đủ điều kiện');
    await call('POST', `/inspections/${inspId}/confirm`, { token: 'nvvh-q1', headers: { 'If-Match': ins.headers.get('etag') }, body: { customerAcknowledged: true, customerSignatureFileId: 'FILE-CHU-KY-01' } });
    say('422 liệt kê từng điều kiện để giao diện hiện nút khắc phục.');
    await pause('Khắc phục: khách xác nhận hợp đồng, đặt cọc, NVVH kiểm tra giấy tờ');
    await call('POST', `/rental-orders/${id}/contract/accept`, { token: 'kh1', quiet: true });
    await payDeposit(id);
    await call('POST', `/demo/rental-orders/${id}/verify-documents`, { raw: true, quiet: true });
    await call('GET', `/rental-orders/${id}/handover-readiness`, { token: 'nvvh-q1' });
    await pause('Gửi lệnh mà quên If-Match');
    await call('POST', `/inspections/${inspId}/confirm`, { token: 'nvvh-q1', body: { customerAcknowledged: true, customerSignatureFileId: 'FILE-CHU-KY-01' } });
    await pause('Hai thiết bị cùng bấm "Khách xác nhận" với cùng phiên bản');
    const tag = ins.headers.get('etag');
    const [x, y] = await Promise.all([
      call('POST', `/inspections/${inspId}/confirm`, { token: 'nvvh-q1', headers: { 'If-Match': tag }, body: { customerAcknowledged: true, customerSignatureFileId: 'FILE-CHU-KY-01' }, quiet: true }),
      call('POST', `/inspections/${inspId}/confirm`, { token: 'nvvh-q1b', headers: { 'If-Match': tag }, body: { customerAcknowledged: true, customerSignatureFileId: 'FILE-CHU-KY-01' }, quiet: true }),
    ]);
    for (const [who, r] of [['Thiết bị 1', x], ['Thiết bị 2', y]]) {
      console.log(`\n${C.c}${who}: POST /api/v1/inspections/${inspId}/confirm  If-Match: ${tag}${C.r}`);
      console.log(`${r.status < 300 ? C.g : C.red}${C.b}← ${r.status}${C.r}`);
      console.log(JSON.stringify(r.body, null, 2).split('\n').map((l) => '  ' + l).join('\n'));
    }
    say('Một thiết bị thành công: biên bản CONFIRMED, xe IN_USE, đơn IN_PROGRESS. Thiết bị kia nhận 412 kèm bản mới nhất (banner "Đơn vừa được cập nhật", TN-04d).');
  }],
  7: ['Chuyển trạng thái không hợp lệ và thanh toán đến muộn', 'ETag cũ trả 412; hủy đơn không còn CONFIRMED trả 409 (BR-S03); hết hạn giữ chỗ rồi IPN mới đến thì vẫn ghi nhận, trả 00 và tạo hoàn tiền (BR-S36).', async () => {
    await reset();
    const id = await bookQuiet('kh1');
    say(`(1) Đơn ${id}: khách hủy, nhưng gửi If-Match cũ "v0".`);
    await call('POST', `/rental-orders/${id}/cancel`, { token: 'kh1', headers: { 'If-Match': '"v0"' } });
    await pause('(2) Tua đồng hồ giả lập 16 phút: tác vụ định thời hủy đơn chưa đặt cọc');
    await call('POST', '/demo/clock/advance?minutes=16', { raw: true });
    const o = (await call('GET', `/rental-orders/${id}`, { token: 'kh1' })).body;
    await pause('Khách hủy lại đơn đã bị hủy');
    await call('POST', `/rental-orders/${id}/cancel`, { token: 'kh1', headers: { 'If-Match': `"v${o.version}"` } });
    await pause('(3) Lúc này IPN thành công của VNPay mới đến');
    await call('GET', ipnPath(vnpParams(o.deposit.txnRef, o.deposit.amount)), { raw: true });
    await call('GET', '/refunds', { token: 'rom1' });
    say('Trả 00 để VNPay ngừng gọi lại, đồng thời tạo yêu cầu hoàn toàn bộ tiền cho khách.');
  }],
  8: ['Tách biệt nhiệm vụ và nhật ký kiểm toán', 'Người nhận ca không được là người gửi bàn giao (BR-S14); mọi chuyển trạng thái đều được lưu vết.', async () => {
    await reset();
    say('NVVH-Q1 lập và gửi bản bàn giao ca.');
    let h = await call('POST', '/shift-handovers', { token: 'nvvh-q1', body: { notes: 'Chìa dự phòng để ở ngăn bàn' } });
    await pause('Gửi bản bàn giao đi (bản nháp chưa ai tiếp nhận được)');
    h = await call('POST', `/shift-handovers/${h.body.id}/submit`, { token: 'nvvh-q1', headers: { 'If-Match': h.headers.get('etag') } });
    await pause('Chính NVVH-Q1 tự bấm tiếp nhận');
    await call('POST', `/shift-handovers/${h.body.id}/acknowledge`, { token: 'nvvh-q1', headers: { 'If-Match': h.headers.get('etag') } });
    await pause('NVVH ca sau tiếp nhận');
    await call('POST', `/shift-handovers/${h.body.id}/acknowledge`, { token: 'nvvh-q1b', headers: { 'If-Match': h.headers.get('etag') } });
    await pause('ROM xem nhật ký kiểm toán');
    await call('GET', `/audit-events?entityIds=${h.body.id}`, { token: 'rom1' });
    say('Mỗi dòng có mã chuyển trạng thái, trạng thái trước và sau, người thực hiện và thời điểm.');
  }],
  9: ['Chỉ Giám đốc đổi chính sách, sự kiện đẩy và thông báo', 'PUT /policy-parameters/{key}: ROM nhận 403, giá trị ngoài miền 400, Giám đốc đổi được và nhật ký GD-04 ghi lại; khách nhận thông báo kèm số chưa đọc.', async () => {
    await reset();
    const p = await call('GET', '/policy-parameters/G', { token: 'gd1' });
    say('ROM thử đổi ân hạn trả xe G.');
    await call('PUT', '/policy-parameters/G', { token: 'rom1', headers: { 'If-Match': p.headers.get('etag') }, body: { value: 45 } });
    await pause('Giám đốc nhập giá trị ngoài miền 0 đến 60');
    await call('PUT', '/policy-parameters/G', { token: 'gd1', headers: { 'If-Match': p.headers.get('etag') }, body: { value: 90 } });
    await pause('Giám đốc nhập giá trị hợp lệ');
    await call('PUT', '/policy-parameters/G', { token: 'gd1', headers: { 'If-Match': p.headers.get('etag') }, body: { value: 45 } });
    await call('GET', '/audit-events', { token: 'gd1' });
    say('Giám đốc chỉ thấy thay đổi tham số và văn bản điều khoản (GD-04).');
    await pause('Khách đặt xe rồi xem thông báo');
    await bookQuiet('kh1');
    await call('GET', '/notifications', { token: 'kh1' });
    await call('POST', '/notifications/read-all', { token: 'kh1' });
    say('Giao diện nhận sự kiện notification.created qua GET /events/stream (SSE) rồi tải lại danh sách này.');
  }],
};

(async () => {
  try { await fetch(`${HOST}/demo/reset`, { method: 'POST' }); }
  catch { console.error(`${C.red}Không kết nối được ${HOST}. Mở một cửa sổ khác và chạy: node server.js${C.r}`); process.exit(1); }
  const keys = ONLY ? [ONLY] : Object.keys(scenes);
  for (const k of keys) {
    const [t, note, fn] = scenes[k];
    title(k, t, note); await fn();
    if (k !== keys[keys.length - 1]) await pause('Sang cảnh tiếp theo');
  }
  console.log(`\n${C.g}${C.b}Hết kịch bản demo.${C.r}`); rl.close();
})().catch((e) => { console.error(e); process.exit(1); });
