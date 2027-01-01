// Nạp mẫu xe, bảng giá và đội xe vào back-end thật (sau `pnpm seed:dev`).
// Đi qua API bằng tài khoản rom1 nên áp dụng đúng luật nghiệp vụ; chạy lại nhiều lần an toàn (bỏ qua cái đã có).
//
//   node deploy/nap-du-lieu-demo.mjs                    API ở http://localhost:3000/api/v1
//   API_URL=http://host:3000/api/v1 node deploy/nap-du-lieu-demo.mjs
//
// rom1 chỉ phụ trách chi nhánh Quận 1 và Quận 3 của seed nên đội xe chỉ nạp cho hai chi nhánh này.
// Chi nhánh nhận diện theo số điện thoại của seed (không theo tên) để vẫn đúng khi chi nhánh đã bị đổi tên.

const API = process.env.API_URL ?? 'http://localhost:3000/api/v1';
const PASSWORD = process.env.DEMO_PASSWORD ?? 'Demo@12345';

const MODELS = [
  { key: 'vios', brand: 'Toyota', modelName: 'Vios', modelYear: 2024, vehicleType: 'CAR', energySource: 'GASOLINE', seatingCapacity: 5, engineCc: 1496, dailyRate: 800000, hourlyRate: 120000, depositAmount: 5000000 },
  { key: 'accent', brand: 'Hyundai', modelName: 'Accent', modelYear: 2024, vehicleType: 'CAR', energySource: 'GASOLINE', seatingCapacity: 5, engineCc: 1497, dailyRate: 850000, hourlyRate: 130000, depositAmount: 5000000 },
  { key: 'vf5', brand: 'VinFast', modelName: 'VF 5', modelYear: 2025, vehicleType: 'CAR', energySource: 'ELECTRIC', seatingCapacity: 5, motorPowerKw: 70, dailyRate: 900000, hourlyRate: 140000, depositAmount: 5000000 },
  { key: 'vision', brand: 'Honda', modelName: 'Vision', modelYear: 2024, vehicleType: 'MOTORCYCLE', energySource: 'GASOLINE', seatingCapacity: 2, engineCc: 110, dailyRate: 150000, hourlyRate: 30000, depositAmount: 2000000 },
  { key: 'feliz', brand: 'VinFast', modelName: 'Feliz S', modelYear: 2025, vehicleType: 'MOPED', energySource: 'ELECTRIC', seatingCapacity: 2, motorPowerKw: 1.8, dailyRate: 180000, hourlyRate: 35000, depositAmount: 3000000 },
];

const FAR = '2028-12-31';
// Accent có giấy tờ hết hạn sớm để thấy cảnh báo "sắp hết hạn" ở Đội xe.
const VEHICLES = [
  { branch: '0281000001', model: 'vios', plate: '51A-123.45', odo: 12400 },
  { branch: '0281000001', model: 'vios', plate: '51A-234.56', odo: 8800 },
  { branch: '0281000001', model: 'accent', plate: '51A-678.90', odo: 30850, validUntil: '2027-01-10' },
  { branch: '0281000001', model: 'vision', plate: '59X1-123.45', odo: 8200 },
  { branch: '0281000001', model: 'vision', plate: '59X1-234.56', odo: 3100 },
  { branch: '0281000003', model: 'vf5', plate: '51K-246.80', odo: 5210 },
  { branch: '0281000003', model: 'feliz', plate: '59E1-678.90', odo: 2100 },
  { branch: '0281000003', model: 'vios', plate: '51A-345.67', odo: 15000 },
];

let token = '';
async function call(method, path, { body, headers } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}
function must(res, what, ok = [200, 201]) {
  if (!ok.includes(res.status)) throw new Error(`${what}: HTTP ${res.status} ${JSON.stringify(res.body)}`);
  return res.body;
}

const login = await call('POST', '/auth/login', { body: { identifier: 'rom1@vehicleops.local', password: PASSWORD } });
token = must(login, 'Đăng nhập rom1').accessToken;
if (!token) throw new Error('rom1 không có phiên: chạy pnpm seed:dev trước');

const branchList = must(await call('GET', '/branches'), 'Đọc chi nhánh').items;
const branches = new Map(branchList.map((b) => [b.phone, b]));
for (const phone of new Set(VEHICLES.map((v) => v.branch))) if (!branches.has(phone)) throw new Error(`Không thấy chi nhánh có số điện thoại ${phone}: chạy pnpm seed:dev trước`);

const modelIds = new Map();
const existing = must(await call('GET', '/vehicle-models'), 'Đọc mẫu xe').items;
for (const { key, ...m } of MODELS) {
  const found = existing.find((e) => e.brand.toLowerCase() === m.brand.toLowerCase() && e.modelName.toLowerCase() === m.modelName.toLowerCase());
  if (found) { modelIds.set(key, found.id); console.log(`= Mẫu xe đã có: ${m.brand} ${m.modelName}`); continue; }
  const created = must(await call('POST', '/vehicle-models', { body: m }), `Tạo mẫu ${m.modelName}`);
  modelIds.set(key, created.id);
  console.log(`+ Mẫu xe: ${m.brand} ${m.modelName} (${m.dailyRate.toLocaleString('vi-VN')} đ/ngày, cọc ${m.depositAmount.toLocaleString('vi-VN')} đ)`);
}

let seq = 0;
for (const v of VEHICLES) {
  seq += 1;
  const found = must(await call('GET', '/vehicles', {}), 'Đọc xe').items.find((x) => x.plate === v.plate);
  if (found) { console.log(`= Xe đã có: ${v.plate} (${found.status})`); continue; }
  const model = MODELS.find((m) => m.key === v.model);
  const created = must(await call('POST', '/vehicles', {
    body: { modelId: modelIds.get(v.model), branchId: branches.get(v.branch).id, plate: v.plate, vin: `MHFD${String(seq).padStart(13, '0')}`, odo: v.odo },
  }), `Tạo xe ${v.plate}`);
  const until = v.validUntil ?? FAR;
  const docs = [{ docType: 'REGISTRATION', docNumber: `DK-${v.plate}` }, { docType: 'LIABILITY_INSURANCE', docNumber: `BH-${v.plate}`, validUntil: until }];
  if (model.vehicleType === 'CAR') docs.push({ docType: 'TECHNICAL_INSPECTION', docNumber: `DKT-${v.plate}`, validUntil: until });
  for (const d of docs) must(await call('POST', `/vehicles/${created.id}/documents`, { body: d }), `Giấy tờ ${v.plate}`);
  must(await call('POST', `/vehicles/${created.id}/activate`, { headers: { 'if-match': created.etag } }), `Đưa ${v.plate} vào khai thác`);
  console.log(`+ Xe: ${v.plate} ${model.brand} ${model.modelName} @ ${branches.get(v.branch).name}, odo ${v.odo}, sẵn sàng`);
}
console.log('Xong.');
