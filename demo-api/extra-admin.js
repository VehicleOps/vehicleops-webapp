// VehicleOps mock API -- endpoint cho Phan he Quan tri / chinh sach / he thong (ROM, Giam doc, IT Admin)
// va cac kich ban dung san du lieu (POST /demo/scenarios/{name}).
'use strict';

const GROUPS = ['ODO', 'NHIEN_LIEU', 'NGOAI_THAT', 'AN_TOAN', 'NOI_THAT', 'PHU_KIEN'];
const PRIORITY_RANK = { MOST_URGENT: 0, URGENT: 1, NOT_URGENT: 2, NOT_NEEDED: 3 };
const SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'VERY_HIGH'];
const PRIORITIES = Object.keys(PRIORITY_RANK);
const INTERNAL_ROLES = ['NVVH', 'ROM', 'GIAM_DOC', 'IT_ADMIN'];

module.exports = (H) => {
  const { dom, send, problem, invalid, readBody, checkIfMatch, etag, nid, audit, now } = H;
  const db = () => H.db;
  const iso = (ms) => new Date(ms).toISOString();
  const day = (ms) => new Date(ms).toISOString().slice(0, 10);
  const page = (url) => ({ n: Math.max(1, Number(url.searchParams.get('page') || 1)), size: Math.min(100, Math.max(1, Number(url.searchParams.get('pageSize') || 20))) });
  const paged = (res, list, url, map = (x) => x, extraMeta = {}) => { const { n, size } = page(url); return send(res, 200, { items: list.slice((n - 1) * size, n * size).map(map), meta: { total: list.length, page: n, pageSize: size, ...extraMeta } }); };
  const inBranch = (u, b) => (u.branches || []).includes(b);
  const customerById = (id) => Object.values(H.USERS).find((x) => x.id === id && x.role === 'CUSTOMER');
  const vehicleView = (v) => ({ id: v.id, modelId: v.modelId, modelName: db().models[v.modelId].name, branchId: v.branchId, plate: v.plate, status: v.status,
    odo: v.odo, energyLevel: v.energyLevel, docsExpireAt: v.docsExpireAt, documents: v.documents, statusReason: v.statusReason || null, maintenanceDue: dom.maintenanceDue(v).due, maintenanceDeferredUntil: v.maintenanceDeferredUntil || null, version: v.version });
  const depositView = (d) => { const o = db().orders[d.orderId]; return { id: d.id, rentalOrderId: d.orderId, customerId: o.customerId, branchId: o.returnBranchId, status: d.status, amount: d.amount,
    deductedAmount: d.deductedAmount || 0, holdbackAmount: d.holdbackAmount || 0, holdbackUntil: d.holdbackUntil || null, debtAmount: d.debtAmount || 0, debtSince: d.debtSince || null,
    refundAmount: d.refundAmount || 0, forfeitAmount: d.forfeitAmount || 0, writtenOffAmount: d.writtenOffAmount || 0, version: d.version,
    reminders: (d.reminders || []).map((x) => ({ ...x, byName: (dom.userById(x.by) || {}).name || null })), reviewAfter: d.reviewAfter || null,
    writtenOff: d.writeOffBy ? { by: d.writeOffBy, byName: (dom.userById(d.writeOffBy) || {}).name || null, at: d.writeOffAt || null, reason: d.writeOffReason || null } : null }; };
  const needReason = (b, field = 'reason', min = 5) => (typeof b[field] === 'string' && b[field].trim().length >= min ? null : { field, code: b[field] ? 'TOO_SHORT' : 'REQUIRED' });
  const romOnly = (res, u, what) => (u.role === 'ROM' ? false : (problem(res, 403, 'FORBIDDEN', `Chỉ ROM ${what}`), true));
  const debtOverdue = (d) => d.status === 'DEBT' && d.debtSince && now().getTime() - new Date(d.debtSince).getTime() >= dom.HOLDBACK_DAYS * 86400e3;
  const orderInScope = (u, o) => ['GIAM_DOC', 'IT_ADMIN'].includes(u.role) || inBranch(u, o.pickupBranchId) || inBranch(u, o.returnBranchId);

  // ================================================================ du lieu cho bao cao
  function reportPeriod(url) {
    const to = url.searchParams.get('to') ? new Date(url.searchParams.get('to')).getTime() : now().getTime();
    const from = url.searchParams.get('from') ? new Date(url.searchParams.get('from')).getTime() : to - 7 * 86400e3;
    return { from, to };
  }
  function opsKpis(branchIds, from, to) {
    const orders = Object.values(db().orders).filter((o) => branchIds.includes(o.pickupBranchId) && new Date(o.createdAt || o.pickupAt).getTime() >= from && new Date(o.createdAt || o.pickupAt).getTime() < to);
    const revenueOrders = orders.filter((o) => ['RETURNED', 'OPERATIONALLY_CLOSED', 'SETTLED', 'IN_PROGRESS', 'OVERDUE'].includes(o.status));
    const revenue = dom.sum(revenueOrders.map((o) => o.priceSnapshot.rentalAmount + (o.extensions || []).reduce((t, x) => t + x.amount, 0) + (o.lateFee || 0)));
    const incidents = db().incidents.filter((i) => branchIds.includes(i.branchId) && new Date(i.createdAt).getTime() >= from && new Date(i.createdAt).getTime() < to);
    const vehicles = Object.values(db().vehicles).filter((v) => branchIds.includes(v.branchId));
    const periodMs = Math.max(1, to - from);
    const rentedMs = dom.sum(db().holds.filter((h) => vehicles.some((v) => v.id === h.vehicleId) && h.from < to && from < h.to).map((h) => Math.min(h.to, to) - Math.max(h.from, from)));
    const returned = orders.filter((o) => o.returnedAt);
    const turnaround = returned.map((o) => (new Date(o.returnedAt).getTime() - new Date(o.pickupAt).getTime()) / 3600e3);
    return {
      revenue, orders: orders.length, utilizationRate: vehicles.length ? Math.min(1, +(rentedMs / (periodMs * vehicles.length)).toFixed(3)) : 0,
      averageRentalHours: turnaround.length ? +(dom.sum(turnaround) / turnaround.length).toFixed(1) : null,
      incidents: incidents.length, overdueOrders: orders.filter((o) => o.status === 'OVERDUE' || (o.lateFee || 0) > 0).length,
      cancelledOrders: orders.filter((o) => ['CANCELLED', 'NO_SHOW', 'REJECTED'].includes(o.status)).length,
    };
  }
  const delta = (cur, prev) => (typeof cur !== 'number' || typeof prev !== 'number' ? { value: cur, previous: prev ?? null, changePercent: null } : { value: cur, previous: prev, changePercent: prev === 0 ? null : +(((cur - prev) / prev) * 100).toFixed(1) });

  // ================================================================ kich ban dung san du lieu
  const FIX = () => ({ kh1: customerById('KH-1'), kh2: customerById('KH-2') });
  function mkOrder({ customer, vehicleId, status, pickupOffsetH, returnOffsetH, deposit = 'HELD', handover = true, branch = 'CN-Q1' }) {
    const v = db().vehicles[vehicleId]; const m = db().models[v.modelId];
    const pickupAt = iso(now().getTime() + pickupOffsetH * 3600e3); const returnAt = iso(now().getTime() + returnOffsetH * 3600e3);
    const o = { id: nid('DT'), createdAt: iso(now().getTime() - 3 * 86400e3), customerId: customer.id, channel: 'ONLINE', createdBy: customer.id, modelId: m.id, vehicleId: v.id,
      pickupBranchId: branch, returnBranchId: branch, pickupAt, returnAt, version: 1, contractAccepted: true, documentsVerified: true, status,
      priceSnapshot: H.snapshotFor(m, pickupAt, returnAt), holdExpiresAt: null };
    db().orders[o.id] = o;
    db().holds.push({ vehicleId: v.id, orderId: o.id, from: new Date(pickupAt).getTime(), to: new Date(returnAt).getTime() + H.BUFFER_H * 3600e3, active: !['RETURNED', 'OPERATIONALLY_CLOSED', 'SETTLED'].includes(status) });
    const d = { id: nid('DEP'), orderId: o.id, status: deposit, amount: m.deposit, version: 1 }; d.txnRef = `TXN-${d.id}`; db().deposits[d.id] = d; o.depositId = d.id;
    if (handover) {
      const sections = Object.fromEntries(GROUPS.map((g) => [g, { items: [{ code: 'OVERALL', condition: 'OK' }], odo: g === 'ODO' ? v.odo : undefined, energyLevel: g === 'NHIEN_LIEU' ? v.energyLevel : undefined }]));
      const id = `INSP-${nid('S')}`; db().inspections[id] = { id, orderId: o.id, type: 'HANDOVER', status: 'CONFIRMED', version: 3, groups: [...GROUPS], sections };
    }
    return o;
  }
  const resetVehicle = (id, status) => { const v = db().vehicles[id]; v.status = status; v.version++; return v; };
  function addReturnInspection(o, changes = []) {
    const sections = Object.fromEntries(GROUPS.map((g) => [g, { items: [{ code: 'OVERALL', condition: 'OK' }] }]));
    for (const c of changes) sections[c.group] = { items: [{ code: c.code, condition: c.after, note: c.note || null }] };
    const v = db().vehicles[o.vehicleId]; sections.ODO.odo = v.odo; sections.NHIEN_LIEU.energyLevel = v.energyLevel;
    const id = `INSP-${nid('S')}`; db().inspections[id] = { id, orderId: o.id, type: 'RETURN', status: 'RECORDED', version: 3, groups: [...GROUPS], sections };
    return db().inspections[id];
  }
  const freeVehicle = (preferred) => {
    for (const id of preferred) { const v = db().vehicles[id]; if (v && ['AVAILABLE'].includes(v.status) && !db().holds.some((h) => h.active && h.vehicleId === id && h.to > now().getTime())) return v; }
    const model = db().models[db().vehicles[preferred[0]].modelId];
    const n = Object.keys(db().vehicles).length + 1; const id = `XE-${String(n).padStart(2, '0')}`;
    db().vehicles[id] = { id, modelId: model.id, branchId: 'CN-Q1', plate: `51B-${300 + n}.${10 + n}`, status: 'AVAILABLE', version: 1, odo: 8000 + n * 100, lastServiceOdo: 8000 + n * 100, energyLevel: 85, docsExpireAt: '2027-06-30', documents: [] };
    return db().vehicles[id];
  };
  H.demo = {
    'pending-approval': () => { const { kh2 } = FIX(); const m = db().models.VIOS; const pa = iso(now().getTime() + 48 * 3600e3);
      const o = { id: nid('DT'), createdAt: now().toISOString(), customerId: kh2.id, channel: 'ONLINE', createdBy: kh2.id, modelId: m.id, vehicleId: null, pickupBranchId: 'CN-Q1', returnBranchId: 'CN-Q1',
        pickupAt: pa, returnAt: iso(now().getTime() + 96 * 3600e3), version: 1, contractAccepted: false, documentsVerified: false, status: 'PENDING_APPROVAL',
        priceSnapshot: H.snapshotFor(m, 0, 2 * 86400e3) };
      db().orders[o.id] = o; audit('RentalOrder', o.id, 'R01', null, 'PENDING_APPROVAL', 'SYSTEM'); dom.notifyRom(`Đơn ${o.id} chờ duyệt`, '/hop-thu-quyet-dinh'); return { rentalOrderId: o.id }; },
    'in-progress': () => { const { kh1 } = FIX(); const v = freeVehicle(['XE-01']); resetVehicle(v.id, 'IN_USE');
      const o = mkOrder({ customer: kh1, vehicleId: v.id, status: 'IN_PROGRESS', pickupOffsetH: -20, returnOffsetH: 28 }); return { rentalOrderId: o.id, vehicleId: v.id }; },
    overdue: () => { const { kh1 } = FIX(); const v = freeVehicle(['XE-02', 'XE-01']); resetVehicle(v.id, 'IN_USE');
      const o = mkOrder({ customer: kh1, vehicleId: v.id, status: 'OVERDUE', pickupOffsetH: -52, returnOffsetH: -4 }); return { rentalOrderId: o.id, vehicleId: v.id }; },
    returned: () => { const { kh1 } = FIX(); const v = freeVehicle(['XE-01', 'XE-02']); v.odo += 240; v.energyLevel = 55; resetVehicle(v.id, 'RETURNED_INSPECTING');
      const o = mkOrder({ customer: kh1, vehicleId: v.id, status: 'RETURNED', pickupOffsetH: -30, returnOffsetH: -2 }); o.returnedAt = now().toISOString();
      const insp = addReturnInspection(o, [{ group: 'NGOAI_THAT', code: 'FRONT_BUMPER', after: 'SCRATCHED', note: 'Trầy cản trước' }]);
      return { rentalOrderId: o.id, vehicleId: v.id, returnInspectionId: insp.id }; },
    'incident-proposal': () => { const r = H.demo['in-progress'](); const o = db().orders[r.rentalOrderId];
      const i = dom.createIncident({ orderId: o.id, vehicleId: o.vehicleId, branchId: o.returnBranchId, type: 'DAMAGE', description: 'Khách báo va quệt nhẹ cản sau khi đỗ xe', source: 'CUSTOMER', reportedBy: o.customerId });
      i.verification = { findings: 'Trầy xước cản sau khoảng 15 cm, chưa ảnh hưởng vận hành', photoFileIds: [], by: 'NVVH-Q1', at: now().toISOString() };
      audit('Incident', i.id, 'I02', 'RECORDED', 'VERIFIED', 'NVVH-Q1'); i.proposal = dom.proposalFor(i); i.status = 'PROPOSAL'; i.version += 2; audit('Incident', i.id, 'I03', 'VERIFIED', 'PROPOSAL', 'SYSTEM (RP-01)');
      return { ...r, incidentId: i.id }; },
    'debt': () => { const { kh1 } = FIX(); const v = freeVehicle(['XE-01', 'XE-02']); resetVehicle(v.id, 'CLEANING');
      const o = mkOrder({ customer: kh1, vehicleId: v.id, status: 'SETTLED', pickupOffsetH: -300, returnOffsetH: -240, deposit: 'DEBT' }); o.status = 'OPERATIONALLY_CLOSED'; o.returnedAt = iso(now().getTime() - 240 * 3600e3);
      const d = dom.dep(o); d.deductedAmount = d.amount; d.debtAmount = 2200000; d.holdbackAmount = 0; d.refundAmount = 0; d.debtSince = iso(now().getTime() - 9 * 86400e3);
      dom.addDeduction(o, { reason: 'Sửa chữa hư hỏng cản trước', amount: d.amount + 2200000 }).status = 'APPLIED'; return { rentalOrderId: o.id, depositId: d.id }; },
    settled: () => { const { kh1 } = FIX(); const v = freeVehicle(['XE-01', 'XE-02']);
      const o = mkOrder({ customer: kh1, vehicleId: v.id, status: 'SETTLED', pickupOffsetH: -200, returnOffsetH: -150, deposit: 'REFUNDED' }); o.returnedAt = iso(now().getTime() - 150 * 3600e3); o.settledAt = o.returnedAt;
      const d = dom.dep(o); d.refundAmount = d.amount; d.deductedAmount = 0; return { rentalOrderId: o.id }; },
    'refund-failed': () => { const r = H.demo.settled(); const o = db().orders[r.rentalOrderId]; const d = dom.dep(o); d.paidVia = 'VNPAY';
      const rf = dom.requestRefund(o, d, d.amount, 'DEPOSIT_SETTLEMENT'); rf.simulateGatewayFailure = true; dom.schedule(); return { rentalOrderId: o.id, refundId: rf.id, refundStatus: rf.status }; },
    'refund-cash': () => { const r = H.demo.settled(); const o = db().orders[r.rentalOrderId]; o.channel = 'COUNTER'; const d = dom.dep(o); d.paidVia = 'CASH';
      const rf = dom.requestRefund(o, d, d.amount, 'DEPOSIT_SETTLEMENT'); return { rentalOrderId: o.id, refundId: rf.id, refundStatus: rf.status }; },
    history: () => { const out = []; for (let k = 0; k < 4; k++) out.push(H.demo.settled().rentalOrderId); return { rentalOrderIds: out }; },
    'maintenance-flag': () => { const v = db().vehicles['XE-04']; let mo = null; for (let k = 0; k < db().policy.L.value; k++) mo = dom.createMaintenance({ vehicle: v, reason: 'Kiểm tra định kỳ (kịch bản)', source: 'SCHEDULED', createdBy: 'ROM-1' });
      mo.consecutive = db().policy.L.value; mo.needsRomAttention = true;                       // các lệnh tạo trong cùng một mili giây nên đặt thẳng
      dom.setVehicle(v, 'MAINTENANCE', 'V11', 'ROM-1'); return { maintenanceOrderId: mo.id, vehicleId: v.id, consecutive: mo.consecutive }; },
    'vehicle-docs-expiring': () => { const v = db().vehicles['XE-02']; v.docsExpireAt = day(now().getTime() + 5 * 86400e3); v.version++; return { vehicleId: v.id, docsExpireAt: v.docsExpireAt }; },
  };

  return async function adminRoutes({ req, res, u, m, path, url }) {
    if (!u) return false;
    let r;
    const body = async () => (await readBody(req)) || {};

    // ================================================================ don thue: duyet, tu choi, huy phia co so, doi xe
    if (m === 'POST' && (r = path.match(/^\/rental-orders\/([\w-]+)\/(approve|reject|vehicle-swap|cancel)$/)) && (u.role === 'ROM' || r[2] !== 'cancel')) {
      const act = r[2]; const o = db().orders[r[1]]; if (!o) return problem(res, 404, 'NOT_FOUND', 'Không có đơn'), true;
      if (u.role !== 'ROM') return problem(res, 403, 'FORBIDDEN', `Chỉ ROM ${act === 'approve' ? 'duyệt' : act === 'reject' ? 'từ chối' : 'đổi xe'} đơn`), true;
      if (!inBranch(u, o.pickupBranchId)) return problem(res, 403, 'FORBIDDEN', `Đơn ${o.id} thuộc chi nhánh ngoài phạm vi`), true;
      if (checkIfMatch(req, res, o, () => H.orderView(o))) return true;
      const b = await body(); const wrong = () => problem(res, 409, 'INVALID_TRANSITION', `Không có chuyển trạng thái "${act}" từ ${o.status}`, { currentStatus: o.status });
      if (act === 'approve') {                                          // R02/R03 (async, kiem tra lai kha dung)
        if (o.status !== 'PENDING_APPROVAL') return wrong(), true;
        const rec = { id: nid('REQ'), status: 'QUEUED', body: b, actor: u, createdAt: now().toISOString() }; db().requests[rec.id] = rec;
        H.enqueue(o.modelId, () => {
          rec.status = 'PROCESSING';
          if (o.status !== 'PENDING_APPROVAL') { rec.status = 'REJECTED'; rec.result = { reason: 'ORDER_NOT_PENDING', currentStatus: o.status }; return; }
          const from = new Date(o.pickupAt).getTime(); const to = new Date(o.returnAt).getTime() + H.BUFFER_H * 3600e3;
          const veh = H.findFreeVehicle(o.modelId, o.pickupBranchId, from, to);
          if (!veh) { rec.status = 'REJECTED'; rec.result = { reason: 'NO_VEHICLE_AVAILABLE', suggestions: H.suggestions(o.modelId, o.pickupBranchId, from, to) }; return; }
          o.vehicleId = veh.id; o.holdExpiresAt = null; o.approvedBy = u.id;
          db().holds.push({ vehicleId: veh.id, orderId: o.id, from, to, active: true });
          const d = { id: nid('DEP'), orderId: o.id, status: 'PENDING', amount: db().models[o.modelId].deposit, version: 1 }; d.txnRef = `TXN-${d.id}`; db().deposits[d.id] = d; o.depositId = d.id;
          dom.setOrder(o, 'CONFIRMED', 'R03', u.id); audit('Deposit', d.id, 'D01', null, 'PENDING', 'SYSTEM');
          H.notify(o.customerId, `Đơn ${o.id} đã được duyệt, vui lòng ký hợp đồng và đặt cọc`, `/don/${o.id}/hop-dong`);
          rec.status = 'SUCCEEDED'; rec.result = { rentalOrderId: o.id, orderStatus: o.status };
        });
        return send(res, 202, { requestId: rec.id, status: 'QUEUED' }, { Location: `${H.BASE}/reservation-requests/${rec.id}`, 'Retry-After': '1' }), true;
      }
      if (act === 'reject') {                                           // R04
        const e = needReason(b); if (e) return invalid(res, [e]), true;
        if (o.status !== 'PENDING_APPROVAL') return wrong(), true;
        o.rejectReason = b.reason.trim(); dom.setOrder(o, 'REJECTED', 'R04', u.id);
        H.notify(o.customerId, `Đơn ${o.id} chưa thể xác nhận. ${b.customerMessage || 'Vui lòng chọn khung giờ hoặc mẫu xe khác.'}`, `/don/${o.id}`);
        return send(res, 200, H.orderView(o), { ETag: etag(o) }), true;
      }
      if (act === 'cancel') {                                           // R05 phia co so: hoan toan bo coc
        const e = needReason(b); if (e) return invalid(res, [e]), true;
        if (o.status !== 'CONFIRMED') return wrong(), true;
        dom.setOrder(o, 'CANCELLED', 'R05', u.id); o.cancelReason = 'FACILITY_CANCELLED'; o.cancelNote = b.reason.trim();
        dom.releaseHolds(o.id); dom.settleCancelledOrder(o, 0, u.id);
        const v = o.vehicleId && db().vehicles[o.vehicleId]; if (v && v.status === 'RESERVED') dom.setVehicle(v, 'AVAILABLE', 'V03', u.id);
        H.notify(o.customerId, `Đơn ${o.id} được hủy từ phía cơ sở, cọc hoàn toàn bộ. ${b.customerMessage || ''}`.trim(), `/don/${o.id}`);
        return send(res, 200, H.orderViewFor(u, o), { ETag: etag(o) }), true;
      }
      // vehicle-swap (V03 + R03 giu nguyen trang thai don)
      const e = needReason(b); if (e) return invalid(res, [e]), true;
      if (o.status !== 'CONFIRMED') return wrong(), true;
      const own = db().holds.find((h) => h.orderId === o.id && h.active); const from = own ? own.from : new Date(o.pickupAt).getTime(); const to = own ? own.to : new Date(o.returnAt).getTime() + H.BUFFER_H * 3600e3;
      const freeFor = (v) => v.branchId === o.pickupBranchId && v.status === 'AVAILABLE' && !db().holds.some((h) => h.active && h.vehicleId === v.id && h.orderId !== o.id && h.from < to && from < h.to);
      let nv = null;
      if (b.vehicleId) { nv = db().vehicles[b.vehicleId]; if (!nv || nv.modelId !== o.modelId) return invalid(res, [{ field: 'vehicleId', code: nv ? 'DIFFERENT_MODEL' : 'UNKNOWN' }]), true; }
      else if (b.vehicleModelId) { if (!db().models[b.vehicleModelId] || db().models[b.vehicleModelId].type !== db().models[o.modelId].type) return invalid(res, [{ field: 'vehicleModelId', code: 'DIFFERENT_TYPE' }]), true;
        nv = Object.values(db().vehicles).find((v) => v.modelId === b.vehicleModelId && freeFor(v)); }
      else nv = Object.values(db().vehicles).find((v) => v.modelId === o.modelId && v.id !== o.vehicleId && freeFor(v));
      if (!nv || nv.id === o.vehicleId || !freeFor(nv)) return problem(res, 409, 'NO_VEHICLE_AVAILABLE', 'Không còn xe trống thay thế trong khung giờ', { suggestions: H.suggestions(o.modelId, o.pickupBranchId, from, to) }), true;
      const old = o.vehicleId && db().vehicles[o.vehicleId]; if (own) own.active = false;
      db().holds.push({ vehicleId: nv.id, orderId: o.id, from, to, active: true });
      if (old && old.status === 'RESERVED') dom.setVehicle(old, 'AVAILABLE', 'V03', u.id);
      o.swappedFrom = o.vehicleId; o.vehicleId = nv.id; o.modelId = nv.modelId; o.version++; audit('RentalOrder', o.id, '-', 'CONFIRMED', 'CONFIRMED', u.id);
      H.notify(o.customerId, `Đơn ${o.id}: cơ sở đã đổi xe cho chuyến của bạn. ${b.customerMessage || ''}`.trim(), `/don/${o.id}`);
      return send(res, 200, H.orderView(o), { ETag: etag(o) }), true;
    }
    if (m === 'GET' && (r = path.match(/^\/rental-orders\/([\w-]+)\/vehicle-swap-options$/)) && u.role === 'ROM') {
      const o = db().orders[r[1]]; if (!o) return problem(res, 404, 'NOT_FOUND', 'Không có đơn'), true;
      if (!inBranch(u, o.pickupBranchId)) return problem(res, 403, 'FORBIDDEN', 'Đơn ngoài phạm vi'), true;
      const own = db().holds.find((h) => h.orderId === o.id && h.active); const from = own ? own.from : new Date(o.pickupAt).getTime(); const to = own ? own.to : new Date(o.returnAt).getTime() + H.BUFFER_H * 3600e3;
      const cur = db().models[o.modelId];
      const free = Object.values(db().vehicles).filter((v) => v.id !== o.vehicleId && v.branchId === o.pickupBranchId && v.status === 'AVAILABLE' && db().models[v.modelId].type === cur.type
        && !db().holds.some((h) => h.active && h.vehicleId === v.id && h.orderId !== o.id && h.from < to && from < h.to));
      return send(res, 200, { sameModel: free.filter((v) => v.modelId === o.modelId).map(vehicleView), otherModels: [...new Set(free.filter((v) => v.modelId !== o.modelId).map((v) => v.modelId))]
        .map((id) => ({ vehicleModelId: id, name: db().models[id].name, dailyRate: db().models[id].dailyRate, rateDifference: db().models[id].dailyRate - cur.dailyRate })) }), true;
    }
    if (m === 'GET' && (r = path.match(/^\/customers\/([\w-]+)\/rental-history$/))) {
      if (!['ROM', 'NVVH', 'GIAM_DOC'].includes(u.role)) return problem(res, 403, 'FORBIDDEN', 'Vai trò không xem lịch sử thuê của khách'), true;
      const c = customerById(r[1]); if (!c) return problem(res, 404, 'NOT_FOUND', 'Không có khách hàng'), true;
      const orders = Object.values(db().orders).filter((o) => o.customerId === c.id && orderInScope(u, o)).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      const incidents = db().incidents.filter((i) => i.rentalOrderId && db().orders[i.rentalOrderId] && db().orders[i.rentalOrderId].customerId === c.id);
      const debt = dom.sum(Object.values(db().deposits).filter((d) => db().orders[d.orderId].customerId === c.id && d.status === 'DEBT').map((d) => d.debtAmount || 0));
      const summary = { totalOrders: orders.length, completedOrders: orders.filter((o) => ['OPERATIONALLY_CLOSED', 'SETTLED'].includes(o.status)).length,
        lateReturns: orders.filter((o) => (o.lateFee || 0) > 0).length, cancelledOrders: orders.filter((o) => ['CANCELLED', 'NO_SHOW'].includes(o.status)).length, incidents: incidents.length, outstandingDebt: debt };
      const out = { customer: { id: c.id, fullName: c.name }, summary, items: orders.map((o) => ({ rentalOrderId: o.id, status: o.status, pickupAt: o.pickupAt, returnAt: o.returnAt, rentalAmount: o.priceSnapshot.rentalAmount, lateFee: o.lateFee || 0 })) };
      if (u.role === 'ROM') out.riskAssessment = { score: c.risk, threshold: db().policy.THETA.value, requiresApproval: c.risk > db().policy.THETA.value, source: 'BONUS_MALUS',
        factors: [{ code: 'LATE_RETURNS', count: summary.lateReturns }, { code: 'INCIDENTS', count: summary.incidents }, { code: 'CANCELLATIONS', count: summary.cancelledOrders }, { code: 'OUTSTANDING_DEBT', amount: debt }] };
      return send(res, 200, out), true;
    }

    // ================================================================ bien ban bi phan doi (K07)
    if (m === 'POST' && (r = path.match(/^\/inspections\/([\w-]+)\/(confirm-with-objection|request-revision)$/))) {
      const i = db().inspections[r[1]]; if (!i) return problem(res, 404, 'NOT_FOUND', 'Không có biên bản'), true;
      const o = db().orders[i.orderId];
      if (u.role !== 'ROM') return problem(res, 403, 'FORBIDDEN', 'Chỉ ROM quyết định biên bản bị phản đối'), true;
      if (!inBranch(u, o.returnBranchId)) return problem(res, 403, 'FORBIDDEN', 'Biên bản ngoài phạm vi'), true;
      if (checkIfMatch(req, res, i, () => i)) return true;
      if (i.type !== 'RETURN' || !i.objection || !i.escalated || !['IN_PROGRESS', 'RECORDED'].includes(i.status)) return problem(res, 409, 'INVALID_TRANSITION', `Biên bản đang ở ${i.status}, chưa ở trạng thái chờ ROM quyết định`, { currentStatus: i.status }), true;
      const b = await body(); const e = needReason(b, 'note', 3); if (e) return invalid(res, [e]), true;
      if (r[2] === 'request-revision') {
        i.status = 'IN_PROGRESS'; i.escalated = false; i.revisionNote = b.note.trim(); i.version++; audit('Inspection', i.id, 'K03', 'RECORDED', 'IN_PROGRESS', u.id);
        dom.notifyBranch(o.returnBranchId, `ROM yêu cầu lập lại biên bản ${i.id}`, `/bien-ban/${i.id}`);
        i.managerDecision = { kind: 'REQUEST_REVISION', decidedBy: u.id, decidedAt: now().toISOString() };
        return send(res, 200, { id: i.id, status: i.status, etag: etag(i), decision: { ...i.managerDecision, decidedByName: dom.userById(u.id).name } }, { ETag: etag(i) }), true;
      }
      const errors = [];
      if (o.status !== 'RETURNED') errors.push({ code: 'ORDER_NOT_RETURNED', target: 'rentalOrder' });
      if (i.groups.length < 6) errors.push({ code: 'INSPECTION_INCOMPLETE', target: 'inspection' });
      if (!dom.diffOf(i)) errors.push({ code: 'HANDOVER_INSPECTION_MISSING', target: 'inspection' });
      if (errors.length) return problem(res, 422, 'GUARD_FAILED', 'Return preconditions are not met', { errors }), true;
      i.managerNote = b.note.trim(); i.managerDecision = { kind: 'CONFIRM_WITH_OBJECTION', decidedBy: u.id, decidedAt: now().toISOString() }; const done = dom.completeReturn(i, u.id, 'K07'); const d = dom.dep(o);
      return send(res, 200, { decision: { ...i.managerDecision, decidedByName: dom.userById(u.id).name }, inspection: { id: i.id, status: i.status, etag: etag(i) }, rentalOrder: { id: o.id, status: o.status, etag: etag(o) }, deposit: d ? { id: d.id, status: d.status } : null, incidentIds: done.incidentIds }, { ETag: etag(i) }), true;
    }

    // ================================================================ su co: quyet dinh (I04) va giai quyet khieu nai (I06)
    if (m === 'POST' && (r = path.match(/^\/incidents\/([\w-]+)\/(decision|resolve)$/))) {
      const i = db().incidents.find((x) => x.id === r[1]); if (!i) return problem(res, 404, 'NOT_FOUND', 'Không có sự cố'), true;
      if (u.role !== 'ROM') return problem(res, 403, 'FORBIDDEN', 'Chỉ ROM quyết định sự cố'), true;
      if (!dom.canSeeIncident(u, i)) return problem(res, 403, 'FORBIDDEN', 'Sự cố ngoài phạm vi'), true;
      if (i.reportedBy === u.id || (i.verification && i.verification.by === u.id)) return problem(res, 403, 'FORBIDDEN', 'Người ghi nhận hoặc xác minh không được quyết định (BR-S14)'), true;
      if (checkIfMatch(req, res, i, () => dom.incidentView(u, i))) return true;
      const b = await body(); const o = i.rentalOrderId ? db().orders[i.rentalOrderId] : null; const wrong = (need) => problem(res, 409, 'INVALID_TRANSITION', `Không có chuyển trạng thái "${r[2]}" từ ${i.status}`, { currentStatus: i.status, requiredStatus: need });
      if (r[2] === 'decision') {
        if (i.status !== 'PROPOSAL') return wrong('PROPOSAL'), true;
        const errs = [];
        if (!['APPROVE', 'ADJUST', 'REJECT'].includes(b.decision)) errs.push({ field: 'decision', code: 'INVALID_VALUE' });
        if (['ADJUST', 'REJECT'].includes(b.decision)) { const e = needReason(b, 'reason'); if (e) errs.push(e); }
        if (b.decision === 'REJECT') {
          if (typeof b.action !== 'string' || !b.action.trim()) errs.push({ field: 'action', code: 'REQUIRED' });
          if (!SEVERITIES.includes(b.severity)) errs.push({ field: 'severity', code: b.severity ? 'INVALID_VALUE' : 'REQUIRED' });
          if (!PRIORITIES.includes(b.priority)) errs.push({ field: 'priority', code: b.priority ? 'INVALID_VALUE' : 'REQUIRED' });
        }
        if (['ADJUST', 'REJECT'].includes(b.decision)) {
          if (b.severity !== undefined && !SEVERITIES.includes(b.severity)) errs.push({ field: 'severity', code: 'INVALID_VALUE' });
          if (b.priority !== undefined && !PRIORITIES.includes(b.priority)) errs.push({ field: 'priority', code: 'INVALID_VALUE' });
          if (b.deductionAmount !== undefined && (!Number.isInteger(b.deductionAmount) || b.deductionAmount < 0 || b.deductionAmount > 200000000)) errs.push({ field: 'deductionAmount', code: 'OUT_OF_RANGE' });
        }
        if (errs.length) return invalid(res, errs), true;
        const p = i.proposal; const adj = b.decision === 'ADJUST'; const rej = b.decision === 'REJECT';   // REJECT: ROM bác đề xuất AI và tự xác định phương án (BR-S12)
        const amount = (adj || rej) && b.deductionAmount !== undefined ? b.deductionAmount : rej ? 0 : p.suggestedDeductionAmount;
        i.decision = { action: (adj || rej) && b.action ? String(b.action).trim() : p.suggestedAction, severity: (adj || rej) && b.severity ? b.severity : p.severity, priority: (adj || rej) && b.priority ? b.priority : p.priority,
          deductionAmount: amount, decidedBy: u.id, decidedAt: now().toISOString(), adjusted: adj, rejectedAiProposal: rej, reason: (adj || rej) ? b.reason.trim() : null, customerMessage: b.customerMessage || `Sự cố đã được xử lý${amount ? `, khoản khấu trừ ${amount.toLocaleString('vi-VN')} đ` : ''}.`, decidedBy: u.id, decidedAt: now().toISOString() };
        i.status = 'PROCESSED'; i.processedAt = now().toISOString(); i.version++; audit('Incident', i.id, 'I04', 'PROPOSAL', 'PROCESSED', u.id);
        if (o && amount > 0) {
          const x = dom.addDeduction(o, { incidentId: i.id, reason: `Sự cố ${i.type}`, amount });
          const d = dom.dep(o); if (d && ['HOLDBACK', 'DEBT'].includes(d.status)) dom.deductNow(o, x);
        }
        if (o) H.notify(o.customerId, i.decision.customerMessage, `/su-co/${i.id}`);
        return send(res, 200, dom.incidentView(u, i), { ETag: etag(i) }), true;
      }
      // resolve: I06
      if (i.status !== 'DISPUTED') return wrong('DISPUTED'), true;
      const errs = []; if (!['UPHOLD', 'ADJUST'].includes(b.outcome)) errs.push({ field: 'outcome', code: 'INVALID_VALUE' });
      const old = i.decision ? i.decision.deductionAmount : 0;
      if (b.outcome === 'ADJUST') { if (!Number.isInteger(b.newAmount) || b.newAmount < 0) errs.push({ field: 'newAmount', code: 'INVALID_VALUE' }); else if (b.newAmount > old) errs.push({ field: 'newAmount', code: 'AMOUNT_INCREASE_NOT_ALLOWED' }); }
      if (errs.length) return invalid(res, errs), true;
      const msg = b.customerMessage || (b.outcome === 'UPHOLD' ? 'Sau khi xem xét, kết quả xử lý được giữ nguyên.' : 'Sau khi xem xét, khoản khấu trừ đã được điều chỉnh.');
      if (b.outcome === 'ADJUST' && o && b.newAmount < old) {
        const diff = old - b.newAmount; const d = dom.dep(o);
        if (d) {
          if (d.status === 'HOLDBACK') { d.holdbackAmount += diff; d.deductedAmount -= diff; }
          else if (d.status === 'DEBT') { const cut = Math.min(diff, d.debtAmount); d.debtAmount -= cut; if (d.debtAmount === 0 && !dom.pendingIncidents(o).length) { dom.setDeposit(d, 'CLEARED', 'D14', u.id); dom.finishOrder(o); } const back = diff - cut; if (back > 0) { d.deductedAmount -= back; dom.requestRefund(o, d, back, 'DISPUTE_ADJUSTED'); } }
          else { d.deductedAmount = Math.max(0, (d.deductedAmount || 0) - diff); d.refundAmount = (d.refundAmount || 0) + diff; dom.requestRefund(o, d, diff, 'DISPUTE_ADJUSTED'); }
          d.version++;
        }
        i.decision.deductionAmount = b.newAmount;
      }
      const dsp = i.disputes[0]; if (dsp) { dsp.status = 'RESOLVED'; dsp.response = msg; dsp.resolvedBy = u.id; dsp.resolvedAt = now().toISOString(); }
      i.status = 'CLOSED'; i.version++; audit('Incident', i.id, 'I06', 'DISPUTED', 'CLOSED', u.id);
      if (o) H.notify(o.customerId, msg, `/su-co/${i.id}`);
      return send(res, 200, dom.incidentView(u, i), { ETag: etag(i) }), true;
    }

    // ================================================================ hop thu quyet dinh
    if (m === 'GET' && path === '/decision-inbox') {
      if (romOnly(res, u, 'xem hộp thư quyết định')) return true;
      const q = url.searchParams; const types = (q.get('type') || '').split(',').filter(Boolean); const items = [];
      const ok = (b) => inBranch(u, b) && (!q.get('branchId') || q.get('branchId') === b);
      for (const o of Object.values(db().orders)) if (o.status === 'PENDING_APPROVAL' && ok(o.pickupBranchId))
        items.push({ type: 'PENDING_APPROVAL', entityType: 'RentalOrder', entityId: o.id, branchId: o.pickupBranchId, typeLabel: 'Đơn chờ duyệt', summary: `Đơn chờ duyệt, mẫu ${db().models[o.modelId].name}`, priority: 'URGENT', sentAt: o.createdAt });
      for (const i of db().incidents) {
        if (!ok(i.branchId)) continue;
        if (i.status === 'PROPOSAL') items.push({ type: 'AI_PROPOSAL', entityType: 'Incident', entityId: i.id, branchId: i.branchId, typeLabel: 'Đề xuất phương án sự cố', summary: `Đề xuất phương án sự cố: ${dom.INCIDENT_TYPE_LABELS[i.type] || dom.INCIDENT_TYPE_LABELS.OTHER}`, priority: i.proposal.priority, sentAt: i.createdAt });
        if (i.status === 'DISPUTED') items.push({ type: 'DISPUTE', entityType: 'Incident', entityId: i.id, branchId: i.branchId, typeLabel: 'Khiếu nại', summary: 'Khách khiếu nại kết quả xử lý sự cố', priority: 'URGENT', sentAt: i.disputes[0] ? i.disputes[0].createdAt || i.createdAt : i.createdAt });
      }
      for (const mo of db().maintenance) if (mo.needsRomAttention && ['OPEN', 'IN_PROGRESS'].includes(mo.status) && ok(mo.branchId))
        items.push({ type: 'MAINTENANCE_FLAG', entityType: 'MaintenanceOrder', entityId: mo.id, branchId: mo.branchId, typeLabel: 'Quyết định bảo dưỡng', flagKind: 'CONSECUTIVE', summary: `Xe ${(db().vehicles[mo.vehicleId] || {}).plate || mo.vehicleId} có ${mo.consecutive} lệnh bảo dưỡng liên tiếp`, priority: 'URGENT', sentAt: mo.createdAt });
      for (const v of Object.values(db().vehicles)) { const md = dom.maintenanceDue(v); if (md.due && ok(v.branchId))
        items.push({ type: 'MAINTENANCE_FLAG', entityType: 'Vehicle', entityId: v.id, branchId: v.branchId, typeLabel: 'Quyết định bảo dưỡng', flagKind: 'DUE', summary: `Xe ${v.plate} đến hạn bảo dưỡng định kỳ (đã chạy ${md.kmSinceService.toLocaleString('vi-VN')} km từ lần trước)`, priority: 'NOT_URGENT', sentAt: v.updatedAt || '2026-01-01T00:00:00.000Z' }); }
      for (const i of Object.values(db().inspections)) { const o = db().orders[i.orderId]; if (i.type === 'RETURN' && i.escalated && i.objection && ['IN_PROGRESS', 'RECORDED'].includes(i.status) && ok(o.returnBranchId))
        items.push({ type: 'INSPECTION_OBJECTION', entityType: 'Inspection', entityId: i.id, branchId: o.returnBranchId, typeLabel: 'Biên bản bị phản đối', summary: 'Biên bản nhận lại bị khách phản đối', priority: 'URGENT', sentAt: i.escalatedAt || i.objection.at }); }
      for (const d of Object.values(db().deposits)) { const o = db().orders[d.orderId]; if (debtOverdue(d) && !dom.pendingIncidents(o).length && ok(o.returnBranchId) && !(d.reviewAfter && new Date(d.reviewAfter).getTime() > now().getTime()))
        items.push({ type: 'OVERDUE_DEBT', entityType: 'Deposit', entityId: d.id, branchId: o.returnBranchId, typeLabel: 'Công nợ quá hạn', summary: `Công nợ ${d.debtAmount.toLocaleString('vi-VN')} đ quá thời hạn giữ cọc`, priority: 'NOT_URGENT', sentAt: d.debtSince }); }
      // Bàn giao ca có chênh lệch hoặc quá hạn xử lý ở mục Ca làm việc (QT-04, QT-05, QT-13), không nằm trong hộp thư quyết định.
      const counts = {}; items.forEach((x) => { counts[x.type] = (counts[x.type] || 0) + 1; });
      const list = items.filter((x) => !types.length || types.includes(x.type)).sort((a, b) => (PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]) || String(a.sentAt).localeCompare(String(b.sentAt)));
      return paged(res, list, url, (x) => x, { countsByType: counts, totalPending: items.length }), true;
    }

    // ================================================================ phuong tien: ROM
    if (m === 'POST' && path === '/vehicles') {
      if (romOnly(res, u, 'thêm phương tiện')) return true;
      const b = await body(); const errs = [];
      if (!b.modelId || !db().models[b.modelId]) errs.push({ field: 'modelId', code: b.modelId ? 'UNKNOWN' : 'REQUIRED' });
      if (!b.branchId || !db().branches[b.branchId] || !inBranch(u, b.branchId)) errs.push({ field: 'branchId', code: b.branchId ? 'UNKNOWN' : 'REQUIRED' });
      if (typeof b.plate !== 'string' || !/^\d{2}[A-Z]{1,2}-\d{3}\.\d{2}$/.test(b.plate.trim())) errs.push({ field: 'plate', code: 'INVALID_FORMAT' });
      if (!Number.isInteger(b.odo) || b.odo < 0) errs.push({ field: 'odo', code: 'INVALID_VALUE' });
      if (errs.length) return invalid(res, errs), true;
      if (Object.values(db().vehicles).some((v) => v.plate === b.plate.trim())) return problem(res, 409, 'PLATE_ALREADY_EXISTS', 'Biển số đã có trong hồ sơ'), true;
      const id = `XE-${String(Object.keys(db().vehicles).length + 1).padStart(2, '0')}`;
      const v = { id, modelId: b.modelId, branchId: b.branchId, plate: b.plate.trim(), status: 'OUT_OF_SERVICE', statusReason: 'NOT_ACTIVATED', version: 1, odo: b.odo, lastServiceOdo: b.odo, energyLevel: 100, docsExpireAt: null, documents: [] };
      db().vehicles[id] = v; audit('Vehicle', id, '-', null, 'OUT_OF_SERVICE', u.id);
      return send(res, 201, vehicleView(v), { ETag: etag(v), Location: `${H.BASE}/vehicles/${id}` }), true;
    }
    if ((r = path.match(/^\/vehicles\/([\w-]+)\/(documents|activate|restore|retire)$/)) && (m === 'POST' || (m === 'GET' && r[2] === 'documents'))) {
      const v = db().vehicles[r[1]]; if (!v) return problem(res, 404, 'NOT_FOUND', 'Không có phương tiện'), true;
      if (!['ROM', 'NVVH'].includes(u.role) || !inBranch(u, v.branchId)) return problem(res, 403, 'FORBIDDEN', 'Ngoài phạm vi'), true;
      const act = r[2];
      if (m === 'GET') return send(res, 200, { vehicleId: v.id, docsExpireAt: v.docsExpireAt, items: v.documents }), true;
      if (u.role !== 'ROM') return problem(res, 403, 'FORBIDDEN', 'Chỉ ROM thao tác hồ sơ xe'), true;
      const b = await body();
      if (act === 'documents') {
        const errs = [];
        if (!['REGISTRATION', 'INSURANCE'].includes(b.type)) errs.push({ field: 'type', code: 'INVALID_VALUE' });
        if (!b.number) errs.push({ field: 'number', code: 'REQUIRED' });
        if (!b.expiresAt || isNaN(Date.parse(b.expiresAt))) errs.push({ field: 'expiresAt', code: b.expiresAt ? 'INVALID_DATE' : 'REQUIRED' });
        if (errs.length) return invalid(res, errs), true;
        v.documents = v.documents.filter((x) => x.type !== b.type); v.documents.push({ type: b.type, number: b.number, expiresAt: b.expiresAt.slice(0, 10), updatedAt: now().toISOString() });
        v.docsExpireAt = v.documents.map((x) => x.expiresAt).sort()[0]; v.version++;
        return send(res, 201, { vehicleId: v.id, docsExpireAt: v.docsExpireAt, items: v.documents }), true;
      }
      if (checkIfMatch(req, res, v, () => vehicleView(v))) return true;
      const wrong = (need) => problem(res, 409, 'INVALID_TRANSITION', `Không có chuyển trạng thái "${act}" từ ${v.status}`, { currentStatus: v.status, requiredStatus: need });
      const validDocs = v.docsExpireAt && v.docsExpireAt >= day(now().getTime());
      if (act === 'activate') {                                         // V01
        if (v.status !== 'OUT_OF_SERVICE' || v.statusReason !== 'NOT_ACTIVATED') return wrong('OUT_OF_SERVICE (chưa đưa vào khai thác)'), true;
        if (!validDocs) return problem(res, 422, 'GUARD_FAILED', 'Thiếu giấy tờ xe còn hiệu lực', { errors: [{ code: 'VEHICLE_DOCUMENTS_INVALID', target: 'documents' }] }), true;
        v.statusReason = null; dom.setVehicle(v, 'AVAILABLE', 'V01', u.id);
      } else if (act === 'restore') {                                   // V14
        if (v.status !== 'OUT_OF_SERVICE' || v.statusReason === 'NOT_ACTIVATED') return wrong('OUT_OF_SERVICE (đang ngưng khai thác)'), true;
        if (!validDocs) return problem(res, 422, 'GUARD_FAILED', 'Giấy tờ xe chưa còn hiệu lực', { errors: [{ code: 'VEHICLE_DOCUMENTS_INVALID', target: 'documents' }] }), true;
        v.statusReason = null; dom.setVehicle(v, 'CLEANING', 'V14', u.id);
      } else {                                                          // retire V16 (OUT_OF_SERVICE -> RETIRED); tu MAINTENANCE di qua huy lenh bao duong (V15)
        const e = needReason(b); if (e) return invalid(res, [e]), true;
        if (v.status !== 'OUT_OF_SERVICE') return wrong('OUT_OF_SERVICE (xe đang ở bảo dưỡng thì thanh lý qua hủy lệnh bảo dưỡng)'), true;
        const future = db().holds.filter((h) => h.active && h.vehicleId === v.id && h.to > now().getTime());
        if (future.length) return problem(res, 409, 'SCHEDULE_CONFLICT', 'Xe còn đơn đã giữ chỗ', { orderIds: future.map((h) => h.orderId) }), true;
        v.statusReason = b.reason.trim(); dom.setVehicle(v, 'RETIRED', 'V16', u.id);
      }
      return send(res, 200, vehicleView(v), { ETag: etag(v) }), true;
    }
    if (m === 'PATCH' && (r = path.match(/^\/vehicles\/([\w-]+)$/))) {
      const v = db().vehicles[r[1]]; if (!v) return problem(res, 404, 'NOT_FOUND', 'Không có phương tiện'), true;
      if (u.role !== 'ROM' || !inBranch(u, v.branchId)) return problem(res, 403, 'FORBIDDEN', 'Chỉ ROM sửa hồ sơ xe trong chi nhánh được gán'), true;
      if (checkIfMatch(req, res, v, () => vehicleView(v))) return true;
      const b = await body(); const errs = [];
      if (b.plate !== undefined && (typeof b.plate !== 'string' || !/^\d{2}[A-Z]{1,2}-\d{3}\.\d{2}$/.test(b.plate.trim()))) errs.push({ field: 'plate', code: 'INVALID_FORMAT' });
      if (b.branchId !== undefined && (!db().branches[b.branchId] || !inBranch(u, b.branchId))) errs.push({ field: 'branchId', code: 'UNKNOWN' });
      if (errs.length) return invalid(res, errs), true;
      if (b.plate && Object.values(db().vehicles).some((x) => x.id !== v.id && x.plate === b.plate.trim())) return problem(res, 409, 'PLATE_ALREADY_EXISTS', 'Biển số đã có trong hồ sơ'), true;
      if (b.branchId && b.branchId !== v.branchId) {
        if (v.status !== 'AVAILABLE') return problem(res, 409, 'INVALID_TRANSITION', `Chỉ chuyển chi nhánh khi xe sẵn sàng, hiện ${v.status}`, { currentStatus: v.status }), true;
        if (db().holds.some((h) => h.active && h.vehicleId === v.id && h.to > now().getTime())) return problem(res, 409, 'SCHEDULE_CONFLICT', 'Xe còn đơn đã giữ chỗ'), true;
        v.branchId = b.branchId;
      }
      if (b.plate) v.plate = b.plate.trim(); v.version++;
      return send(res, 200, vehicleView(v), { ETag: etag(v) }), true;
    }

    // ================================================================ lenh bao duong: ROM
    if (m === 'POST' && (r = path.match(/^\/vehicles\/([\w-]+)\/maintenance-deferral$/))) {        // "Hẹn ngày" (QT-08a): ROM hoãn cờ đến hạn đến một ngày trong 30 ngày tới [PROPOSED]
      if (romOnly(res, u, 'hẹn ngày bảo dưỡng')) return true;
      const v = db().vehicles[r[1]]; if (!v) return problem(res, 404, 'NOT_FOUND', 'Không có phương tiện'), true;
      if (!inBranch(u, v.branchId)) return problem(res, 403, 'FORBIDDEN', 'Xe ngoài phạm vi'), true;
      if (checkIfMatch(req, res, v, () => vehicleView(v))) return true;
      const b = await body(); const errs = []; const e = needReason(b); if (e) errs.push(e);
      const t = Date.parse(b.deferUntil);
      if (!b.deferUntil) errs.push({ field: 'deferUntil', code: 'REQUIRED' });
      else if (Number.isNaN(t) || t <= now().getTime()) errs.push({ field: 'deferUntil', code: 'MUST_BE_FUTURE' });
      else if (t > now().getTime() + 30 * 86400e3) errs.push({ field: 'deferUntil', code: 'OUT_OF_RANGE' });
      if (errs.length) return invalid(res, errs), true;
      if (!dom.maintenanceDue(v).due) return problem(res, 409, 'INVALID_TRANSITION', 'Xe không có cờ đến hạn bảo dưỡng để hẹn ngày'), true;
      v.maintenanceDeferredUntil = new Date(t).toISOString(); v.maintenanceDeferral = { reason: b.reason.trim(), by: u.id, at: now().toISOString() }; v.version++;
      audit('Vehicle', v.id, 'MAINT_DEFER', v.status, v.status, u.id);
      return send(res, 200, { ...vehicleView(v), maintenanceDeferredUntil: v.maintenanceDeferredUntil }, { ETag: etag(v) }), true;
    }
    if (m === 'GET' && (r = path.match(/^\/files\/([\w-]+)$/))) {                              // xem ảnh bằng chứng: URL ký sẵn sống 5 phút [PROPOSED]
      const f = db().files[r[1]]; if (!f) return problem(res, 404, 'NOT_FOUND', 'Không có tệp'), true;
      const staff = ['NVVH', 'ROM'].includes(u.role) || (u.role === 'GIAM_DOC' && f.purpose !== 'IDENTITY_DOCUMENT');
      // Khách xem được ảnh và chữ ký của biên bản thuộc đơn của mình khi biên bản đã gửi cho khách (C-61, Mục 19.28); giấy tờ tùy thân thì không.
      const inInspection = u.role === 'CUSTOMER' && f.purpose !== 'IDENTITY_DOCUMENT' && Object.values(db().inspections).some((i) => {
        const o = db().orders[i.orderId]; if (!o || o.customerId !== u.id || !['RECORDED', 'CONFIRMED', 'COMPARED'].includes(i.status)) return false;
        const ids = [...Object.values(i.sections || {}).flatMap((x) => x.photoFileIds || []), ...(i.photoFileIds || []), ...((i.verification && i.verification.photoFileIds) || []), i.customerSignatureFileId];
        return ids.includes(f.id);
      });
      if (!(staff || f.ownerId === u.id || inInspection)) return problem(res, 403, 'FORBIDDEN', 'Không có quyền xem tệp này'), true;
      if (f.status !== 'UPLOADED') return problem(res, 409, 'INVALID_TRANSITION', 'Tệp chưa được tải lên', { currentStatus: f.status }), true;
      const expiresAt = new Date(now().getTime() + 300e3).toISOString();
      return send(res, 200, { id: f.id, purpose: f.purpose, contentType: f.contentType, sizeBytes: f.sizeBytes, downloadUrl: `http://${req.headers.host}/demo/storage/${f.id}?exp=${encodeURIComponent(expiresAt)}`, expiresAt }), true;
    }
    if (m === 'POST' && path === '/maintenance-orders') {
      if (romOnly(res, u, 'lập lệnh bảo dưỡng')) return true;
      const b = await body(); const v = db().vehicles[b.vehicleId]; const errs = [];
      if (!v) errs.push({ field: 'vehicleId', code: b.vehicleId ? 'UNKNOWN' : 'REQUIRED' });
      const e = needReason(b); if (e) errs.push(e);
      if (b.assigneeId) { const a = dom.userById(b.assigneeId); if (!a || !H.hasRole(a, 'NVVH') || !(v && a.branches.includes(v.branchId))) errs.push({ field: 'assigneeId', code: 'NOT_ELIGIBLE' }); }
      if (errs.length) return invalid(res, errs), true;
      if (!inBranch(u, v.branchId)) return problem(res, 403, 'FORBIDDEN', 'Xe ngoài phạm vi'), true;
      if (v.status !== 'AVAILABLE') return problem(res, 409, 'INVALID_TRANSITION', `Chỉ lập lệnh định kỳ cho xe sẵn sàng, hiện ${v.status}`, { currentStatus: v.status }), true;
      const soon = db().holds.filter((h) => h.active && h.vehicleId === v.id && h.from < now().getTime() + 48 * 3600e3 && h.to > now().getTime());
      if (soon.length) return problem(res, 409, 'SCHEDULE_CONFLICT', 'Xe có đơn trong 48 giờ tới', { orderIds: soon.map((h) => h.orderId) }), true;
      dom.setVehicle(v, 'MAINTENANCE', 'V11', u.id);
      const mo = dom.createMaintenance({ vehicle: v, reason: b.reason.trim(), source: 'SCHEDULED', createdBy: u.id }); mo.plannedAt = b.plannedAt || null;
      if (b.assigneeId) { mo.assigneeId = b.assigneeId; dom.notifyBranch(v.branchId, `Bạn được giao lệnh bảo dưỡng ${mo.id}`, `/bao-duong/${mo.id}`); }
      return send(res, 201, mo, { ETag: etag(mo), Location: `${H.BASE}/maintenance-orders/${mo.id}` }), true;
    }
    const cancelMaintenance = (mo, v, retire, reason, actor) => {
      const from = mo.status; mo.status = 'CANCELLED'; mo.cancelReason = reason; mo.version++;
      audit('MaintenanceOrder', mo.id, retire ? 'M08' : 'M07', from, 'CANCELLED', actor);
      if (v && v.status === 'MAINTENANCE') {
        if (retire) { v.statusReason = reason; dom.setVehicle(v, 'RETIRED', 'V15', actor); }
        else dom.setVehicle(v, 'CLEANING', 'V12', actor);
      }
    };
    if (m === 'POST' && (r = path.match(/^\/maintenance-orders\/([\w-]+)\/(assign|cancel|decision)$/))) {
      const mo = db().maintenance.find((x) => x.id === r[1]); if (!mo) return problem(res, 404, 'NOT_FOUND', 'Không có lệnh bảo dưỡng'), true;
      if (u.role !== 'ROM' || !inBranch(u, mo.branchId)) return problem(res, 403, 'FORBIDDEN', 'Chỉ ROM của chi nhánh thao tác lệnh này'), true;
      if (checkIfMatch(req, res, mo, () => mo)) return true;
      const b = await body(); const v = db().vehicles[mo.vehicleId];
      const wrong = () => problem(res, 409, 'INVALID_TRANSITION', `Không có chuyển trạng thái "${r[2]}" từ ${mo.status}`, { currentStatus: mo.status });
      if (r[2] === 'assign') {
        if (!['OPEN', 'IN_PROGRESS'].includes(mo.status)) return wrong(), true;
        const a = b.assigneeId ? dom.userById(b.assigneeId) : null;
        if (!a || !H.hasRole(a, 'NVVH') || !a.branches.includes(mo.branchId)) return invalid(res, [{ field: 'assigneeId', code: b.assigneeId ? 'NOT_ELIGIBLE' : 'REQUIRED' }]), true;
        mo.assigneeId = a.id; mo.version++; H.notify(a.id, `Bạn được giao lệnh bảo dưỡng ${mo.id}`, `/bao-duong/${mo.id}`);
        return send(res, 200, mo, { ETag: etag(mo) }), true;
      }
      if (r[2] === 'cancel') {                                          // M07 (lập nhầm, V12) hoặc M08 (thanh lý, V15)
        const e = needReason(b); if (e) return invalid(res, [e]), true;
        if (b.retire !== undefined && typeof b.retire !== 'boolean') return invalid(res, [{ field: 'retire', code: 'INVALID_VALUE' }]), true;
        const retire = b.retire === true;
        if (!(retire ? ['OPEN', 'IN_PROGRESS', 'AT_GARAGE'] : ['OPEN', 'IN_PROGRESS']).includes(mo.status)) return wrong(), true;
        cancelMaintenance(mo, v, retire, b.reason.trim(), u.id);
        return send(res, 200, { maintenanceOrder: mo, vehicle: v ? { id: v.id, status: v.status, etag: etag(v) } : null }, { ETag: etag(mo) }), true;
      }
      // decision: quyet dinh co bao duong (QT-08)
      if (!['CONTINUE', 'RETIRE'].includes(b.decision)) return invalid(res, [{ field: 'decision', code: 'INVALID_VALUE' }]), true;
      if (!mo.needsRomAttention) return problem(res, 409, 'INVALID_TRANSITION', 'Lệnh không có cờ chờ ROM quyết định'), true;
      const e = needReason(b); if (e) return invalid(res, [e]), true;
      mo.needsRomAttention = false; mo.romDecision = { decision: b.decision, reason: b.reason.trim(), by: u.id, at: now().toISOString() }; mo.version++;
      if (b.decision === 'RETIRE' && v && ['OPEN', 'IN_PROGRESS', 'AT_GARAGE'].includes(mo.status)) cancelMaintenance(mo, v, true, b.reason.trim(), u.id);
      return send(res, 200, { maintenanceOrder: { ...mo, romDecision: { ...mo.romDecision, byName: dom.userById(u.id).name } }, vehicle: v ? { id: v.id, status: v.status } : null }, { ETag: etag(mo) }), true;
    }

    // ================================================================ coc va cong no
    if (m === 'GET' && path === '/deposits') {
      if (!['ROM', 'GIAM_DOC'].includes(u.role)) return problem(res, 403, 'FORBIDDEN', 'Chỉ ROM và Giám đốc xem danh sách cọc'), true;
      const q = url.searchParams; const st = (q.get('status') || '').split(',').filter(Boolean);
      const list = Object.values(db().deposits).filter((d) => { const o = db().orders[d.orderId]; return inBranch(u, o.returnBranchId) && (!q.get('branchId') || o.returnBranchId === q.get('branchId'))
        && (!st.length || st.includes(d.status)) && (q.get('overdue') !== 'true' || debtOverdue(d)) && (!q.get('customerId') || o.customerId === q.get('customerId')); }).sort((a, b) => b.id.localeCompare(a.id));
      return paged(res, list, url, (d) => ({ ...depositView(d), overdueDebt: debtOverdue(d) })), true;
    }
    if (m === 'POST' && (r = path.match(/^\/deposits\/([\w-]+)\/reminders$/))) {          // "Tiếp tục thu" (QT-22a): ghi một lần nhắc, báo khách, ẩn mục khỏi Hộp thư 7 ngày [PROPOSED]
      const d = db().deposits[r[1]]; if (!d) return problem(res, 404, 'NOT_FOUND', 'Không có khoản cọc'), true;
      const o = db().orders[d.orderId];
      if (u.role !== 'ROM' || !inBranch(u, o.returnBranchId)) return problem(res, 403, 'FORBIDDEN', 'Chỉ ROM của chi nhánh nhắc công nợ'), true;
      if (checkIfMatch(req, res, d, () => depositView(d))) return true;
      const b = await body(); if (b.note !== undefined && (typeof b.note !== 'string' || b.note.length > 500)) return invalid(res, [{ field: 'note', code: 'INVALID_VALUE' }]), true;
      if (d.status !== 'DEBT') return problem(res, 409, 'INVALID_TRANSITION', `Không có thao tác "reminders" từ ${d.status}`, { currentStatus: d.status }), true;
      const at = now().toISOString(); (d.reminders ||= []).push({ at, by: u.id, note: b.note ? b.note.trim() : null });
      d.reviewAfter = new Date(now().getTime() + 7 * 86400e3).toISOString(); d.version++;
      H.notify(o.customerId, `Bạn còn công nợ ${d.debtAmount.toLocaleString('vi-VN')} đ cho đơn ${o.id}. Vui lòng thanh toán sớm.`, `/don/${o.id}`);
      return send(res, 201, { ...depositView(d), overdueDebt: debtOverdue(d) }, { ETag: etag(d) }), true;
    }
    if ((r = path.match(/^\/deposits\/([\w-]+)(\/write-off)?$/)) && (m === 'GET' || (m === 'POST' && r[2]))) {
      const d = db().deposits[r[1]]; if (!d) return problem(res, 404, 'NOT_FOUND', 'Không có khoản cọc'), true;
      const o = db().orders[d.orderId];
      if (!['ROM', 'GIAM_DOC'].includes(u.role) || !inBranch(u, o.returnBranchId)) return problem(res, 403, 'FORBIDDEN', 'Ngoài phạm vi'), true;
      if (m === 'GET') return send(res, 200, { ...depositView(d), overdueDebt: debtOverdue(d), deductions: db().deductions.filter((x) => x.orderId === o.id) }, { ETag: etag(d) }), true;
      if (u.role !== 'ROM') return problem(res, 403, 'FORBIDDEN', 'Chỉ ROM xóa nợ'), true;
      if (checkIfMatch(req, res, d, () => depositView(d))) return true;
      const b = await body(); const e = needReason(b); if (e) return invalid(res, [e]), true;
      if (d.status !== 'DEBT') return problem(res, 409, 'INVALID_TRANSITION', `Không có chuyển trạng thái "write-off" từ ${d.status}`, { currentStatus: d.status }), true;
      const errors = [];
      if (!debtOverdue(d)) errors.push({ code: 'DEBT_WITHIN_HOLD_PERIOD', target: 'deposit' });
      if (dom.pendingIncidents(o).length) errors.push({ code: 'PENDING_INCIDENTS', target: 'rentalOrder' });
      if (errors.length) return problem(res, 422, 'GUARD_FAILED', 'Chưa đủ điều kiện xóa nợ', { errors }), true;
      dom.writeOffDebt(o, u.id, b.reason.trim());
      return send(res, 200, { ...depositView(d), rentalOrderStatus: o.status }, { ETag: etag(d) }), true;
    }

    // ================================================================ vi pham giao thong
    if (m === 'POST' && path === '/traffic-violations/reconciliations') {
      if (romOnly(res, u, 'đối chiếu vi phạm giao thông')) return true;
      const b = await body(); const errs = [];
      if (typeof b.plate !== 'string' || !b.plate.trim()) errs.push({ field: 'plate', code: 'REQUIRED' });
      if (!b.violatedAt || isNaN(Date.parse(b.violatedAt))) errs.push({ field: 'violatedAt', code: b.violatedAt ? 'INVALID_DATE' : 'REQUIRED' });
      if (b.amount !== undefined && (!Number.isInteger(b.amount) || b.amount <= 0)) errs.push({ field: 'amount', code: 'INVALID_VALUE' });
      if (errs.length) return invalid(res, errs), true;
      const v = Object.values(db().vehicles).find((x) => x.plate === b.plate.trim());
      const at = new Date(b.violatedAt).getTime();
      const o = v && Object.values(db().orders).find((x) => x.vehicleId === v.id && ['IN_PROGRESS', 'OVERDUE', 'RETURNED', 'OPERATIONALLY_CLOSED', 'SETTLED'].includes(x.status)
        && new Date(x.pickupAt).getTime() <= at && at <= new Date(x.returnedAt || (x.status === 'OVERDUE' ? now().toISOString() : x.returnAt)).getTime());
      const result = !v ? 'PLATE_NOT_FOUND' : o ? 'MATCHED' : 'OUTSIDE_RENTAL';
      const vio = { id: nid('VP'), plate: b.plate.trim(), vehicleId: v ? v.id : null, violatedAt: new Date(at).toISOString(), amount: b.amount || null, result, orderId: o ? o.id : null, status: 'PENDING_CONFIRMATION', createdBy: u.id, createdAt: now().toISOString() };
      db().violations.push(vio);
      const c = o && customerById(o.customerId);
      return send(res, 201, { id: vio.id, result, amount: vio.amount, rentalOrderId: o ? o.id : null, customer: c ? { id: c.id, fullName: c.name } : null,
        draftNotice: o ? `Phương tiện thuê theo đơn ${o.id} bị ghi nhận vi phạm giao thông lúc ${vio.violatedAt}. Vui lòng xác nhận khoản phạt.` : null }), true;
    }
    if (m === 'POST' && (r = path.match(/^\/traffic-violations\/([\w-]+)\/confirm$/))) {
      if (romOnly(res, u, 'xác nhận vi phạm giao thông')) return true;
      const vio = db().violations.find((x) => x.id === r[1]); if (!vio) return problem(res, 404, 'NOT_FOUND', 'Không có bản ghi vi phạm'), true;
      if (vio.status !== 'PENDING_CONFIRMATION') return problem(res, 409, 'INVALID_TRANSITION', `Bản ghi đang ở ${vio.status}`, { currentStatus: vio.status }), true;
      const b = await body(); const amount = b.amount !== undefined ? b.amount : vio.amount;
      if (vio.result !== 'MATCHED') return problem(res, 422, 'GUARD_FAILED', vio.result === 'OUTSIDE_RENTAL' ? 'Vi phạm ngoài thời gian thuê, cơ sở chịu' : 'Biển số không có trong hồ sơ', { errors: [{ code: vio.result, target: 'violation' }] }), true;
      if (!Number.isInteger(amount) || amount <= 0) return invalid(res, [{ field: 'amount', code: 'REQUIRED' }]), true;
      const o = db().orders[vio.orderId]; const d = dom.dep(o);
      if (d && ['REFUNDED', 'CLEARED', 'WRITTEN_OFF', 'FORFEITED'].includes(d.status)) return problem(res, 422, 'GUARD_FAILED', 'Cọc đã quyết toán, không còn khoản giữ dự phòng để khấu trừ', { errors: [{ code: 'DEPOSIT_ALREADY_SETTLED', target: 'deposit' }] }), true;
      const veh = db().vehicles[vio.vehicleId];
      const inc = dom.createIncident({ orderId: o.id, vehicleId: vio.vehicleId, branchId: veh ? veh.branchId : o.returnBranchId, type: 'TRAFFIC_VIOLATION', description: `Vi phạm giao thông lúc ${vio.violatedAt}, biển số ${vio.plate}`,
        source: 'SYSTEM', reportedBy: 'SYSTEM', extra: { suggestedDeductionAmount: amount, violationId: vio.id } });          // I01; tiếp tục xác minh (I02) và ROM quyết định (I04) như mọi sự cố
      vio.status = 'CONFIRMED'; vio.amount = amount; vio.incidentId = inc.id; vio.confirmedBy = u.id;
      H.notify(o.customerId, b.notice || `Phương tiện thuê theo đơn ${o.id} bị ghi nhận vi phạm giao thông, mức phạt ${amount.toLocaleString('vi-VN')} đ. Cơ sở sẽ xử lý và thông báo kết quả.`, `/don/${o.id}`);
      return send(res, 200, { id: vio.id, status: vio.status, incidentId: inc.id, suggestedDeductionAmount: amount }), true;
    }

    // ================================================================ phan cong, du bao nhu cau (ca lam viec nam o server.js)
    if (m === 'POST' && path === '/assignments') {
      if (romOnly(res, u, 'phân công')) return true;
      const b = await body(); const errs = []; const a = b.assigneeId ? dom.userById(b.assigneeId) : null;
      if (!['INCIDENT_ACTION', 'INCIDENT_VERIFICATION'].includes(b.kind)) errs.push({ field: 'kind', code: 'INVALID_VALUE' });
      const inc = db().incidents.find((x) => x.id === b.incidentId); if (!inc) errs.push({ field: 'incidentId', code: b.incidentId ? 'UNKNOWN' : 'REQUIRED' });
      if (!a || !H.hasRole(a, 'NVVH') || (inc && !a.branches.includes(inc.branchId))) errs.push({ field: 'assigneeId', code: a ? 'NOT_ELIGIBLE' : 'REQUIRED' });
      if (errs.length) return invalid(res, errs), true;
      if (!inBranch(u, inc.branchId)) return problem(res, 403, 'FORBIDDEN', 'Sự cố ngoài phạm vi'), true;
      const s = { id: nid('PC'), kind: b.kind, incidentId: inc.id, branchId: inc.branchId, assigneeId: a.id, status: 'OPEN', dueAt: b.dueAt || null, note: b.note || null, createdBy: u.id, createdAt: now().toISOString() };
      db().assignments.push(s); H.notify(a.id, `Bạn được phân công việc cho sự cố ${inc.id}`, `/su-co/${inc.id}`);
      return send(res, 201, s), true;
    }
    if (m === 'GET' && path === '/demand-forecasts') {
      if (!['ROM', 'GIAM_DOC'].includes(u.role)) return problem(res, 403, 'FORBIDDEN', 'Chỉ ROM và Giám đốc xem dự báo nhu cầu'), true;
      const bid = url.searchParams.get('branchId'); const days = Math.min(30, Math.max(1, Number(url.searchParams.get('days') || 7)));
      const items = [];
      for (const b of Object.values(db().branches)) { if (bid && b.id !== bid) continue; if (!inBranch(u, b.id)) continue;
        for (let k = 0; k < days; k++) { const dt = new Date(now().getTime() + k * 86400e3); const wk = [0, 6].includes(dt.getUTCDay());
          items.push({ branchId: b.id, date: day(dt.getTime()), expectedOrders: (wk ? 6 : 3) + (b.id === 'CN-Q1' ? 1 : 0), level: wk ? 'HIGH' : 'NORMAL', source: 'AI_FORECAST', note: 'Chỉ tham khảo' }); } }
      return send(res, 200, { generatedAt: now().toISOString(), items }), true;
    }

    // ================================================================ bao cao
    if (m === 'GET' && path === '/reports/operations') {
      if (!['ROM', 'GIAM_DOC'].includes(u.role)) return problem(res, 403, 'FORBIDDEN', 'Chỉ ROM và Giám đốc xem báo cáo'), true;
      const { from, to } = reportPeriod(url); const bid = url.searchParams.get('branchId');
      if (bid && !inBranch(u, bid)) return problem(res, 403, 'FORBIDDEN', 'Chi nhánh ngoài phạm vi'), true;
      if (to <= from) return invalid(res, [{ field: 'to', code: 'BEFORE_FROM' }]), true;
      const ids = bid ? [bid] : u.branches; const cur = opsKpis(ids, from, to);
      const cmp = (url.searchParams.get('compare') || url.searchParams.get('compareTo')) === 'previous' ? opsKpis(ids, from - (to - from), from) : null;
      const series = []; for (let t = from; t < to; t += 86400e3) { const k = opsKpis(ids, t, Math.min(to, t + 86400e3)); series.push({ date: day(t), revenue: k.revenue, orders: k.orders, incidents: k.incidents }); }
      const empty = cur.orders === 0 && cur.incidents === 0;
      return send(res, 200, { from: iso(from), to: iso(to), branchIds: ids, empty, kpis: Object.fromEntries(Object.keys(cur).map((k) => [k, delta(cur[k], cmp ? cmp[k] : undefined)])), series,
        highlights: Object.entries(cmp ? cur : {}).filter(([k, v]) => typeof v === 'number' && cmp[k] > 0 && Math.abs(v - cmp[k]) / cmp[k] >= 0.5).map(([k]) => k) }), true;
    }
    if (m === 'GET' && path === '/reports/service-reviews') {
      if (!['ROM', 'GIAM_DOC'].includes(u.role)) return problem(res, 403, 'FORBIDDEN', 'Chỉ ROM và Giám đốc xem báo cáo'), true;
      const { from, to } = reportPeriod(url); const bid = url.searchParams.get('branchId'); const ids = bid ? [bid] : u.branches;
      const pick = (a, b) => db().reviews.filter((x) => ids.includes(x.branchId) && new Date(x.createdAt).getTime() >= a && new Date(x.createdAt).getTime() < b);
      const stat = (list) => ({ count: list.length, average: list.length ? +(dom.sum(list.map((x) => x.rating)) / list.length).toFixed(2) : null, distribution: [1, 2, 3, 4, 5].map((n) => ({ rating: n, count: list.filter((x) => x.rating === n).length })) });
      const cur = pick(from, to);
      return send(res, 200, { from: iso(from), to: iso(to), branchIds: ids, current: stat(cur), previous: stat(pick(from - (to - from), from)),
        recentComments: cur.filter((x) => Object.values(x.comments || {}).some(Boolean)).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 10).map((x) => ({ rating: x.rating, comments: x.comments, at: x.createdAt, branchId: x.branchId })) }), true;
    }

    // ================================================================ dich vu ben ngoai (HT-07, HT-08, HT-09)
    if (path === '/integrations' || /^\/integrations\/[\w-]+(\/test)?$/.test(path)) {
      if (u.role !== 'IT_ADMIN') return problem(res, 403, 'FORBIDDEN', 'Chỉ IT Admin cấu hình dịch vụ bên ngoài'), true;
      const SECRETS = { vnpay: 'secretKey', email: 'password', llm: 'apiKey' };
      const view = (c) => { const out = { ...c }; const sk = SECRETS[c.provider]; delete out[sk]; out[`${sk}Set`] = !!c[sk]; return out; };    // khóa bí mật không bao giờ trả lại
      if (m === 'GET' && path === '/integrations') return send(res, 200, Object.values(db().integrations).map(view)), true;
      const mm = path.match(/^\/integrations\/([\w-]+)(\/test)?$/); const c = mm && db().integrations[mm[1]];
      if (!c) return problem(res, 404, 'NOT_FOUND', 'Không có nhà cung cấp dịch vụ'), true;
      const validate = (b, cur) => {
        const errs = []; const v = (k) => (b[k] !== undefined ? b[k] : cur[k]);
        if (c.provider === 'vnpay') {
          if (!/^[A-Z0-9]{6,16}$/.test(v('merchantCode') || '')) errs.push({ field: 'merchantCode', code: 'INVALID_FORMAT' });
          if (!['SANDBOX', 'PRODUCTION'].includes(v('environment'))) errs.push({ field: 'environment', code: 'INVALID_VALUE' });
          if (!/^https?:\/\/[^\s]+$/.test(v('ipnUrl') || '')) errs.push({ field: 'ipnUrl', code: 'INVALID_FORMAT' });
          if (b.secretKey !== undefined && b.secretKey !== '' && (typeof b.secretKey !== 'string' || b.secretKey.length < 8)) errs.push({ field: 'secretKey', code: 'TOO_SHORT' });
        } else if (c.provider === 'email') {
          if (!/^[\w.-]+\.[a-z]{2,}$/i.test(v('host') || '')) errs.push({ field: 'host', code: 'INVALID_FORMAT' });
          if (!Number.isInteger(v('port')) || v('port') < 1 || v('port') > 65535) errs.push({ field: 'port', code: 'OUT_OF_RANGE' });
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v('fromAddress') || '')) errs.push({ field: 'fromAddress', code: 'INVALID_FORMAT' });
          if (typeof v('useTls') !== 'boolean') errs.push({ field: 'useTls', code: 'INVALID_VALUE' });
        } else {
          if (!['ANTHROPIC', 'OPENAI', 'LOCAL'].includes(v('vendor'))) errs.push({ field: 'vendor', code: 'INVALID_VALUE' });
          if (typeof v('model') !== 'string' || !v('model').trim()) errs.push({ field: 'model', code: 'REQUIRED' });
          if (!/^https?:\/\/[^\s]+$/.test(v('endpoint') || '')) errs.push({ field: 'endpoint', code: 'INVALID_FORMAT' });
          if (!Number.isInteger(v('timeoutSeconds')) || v('timeoutSeconds') < 5 || v('timeoutSeconds') > 120) errs.push({ field: 'timeoutSeconds', code: 'OUT_OF_RANGE' });
        }
        if (b.enabled !== undefined && typeof b.enabled !== 'boolean') errs.push({ field: 'enabled', code: 'INVALID_VALUE' });
        return errs;
      };
      if (m === 'GET' && !mm[2]) return send(res, 200, view(c), { ETag: etag(c) }), true;
      if (m === 'PUT' && !mm[2]) {
        if (checkIfMatch(req, res, c, () => view(c))) return true;
        const b = await body(); const sk = SECRETS[c.provider]; const errs = validate(b, c);
        if (errs.length) return invalid(res, errs), true;
        const allowed = { vnpay: ['merchantCode', 'ipnUrl', 'environment', 'secretKey', 'enabled'], email: ['host', 'port', 'username', 'password', 'fromAddress', 'useTls', 'enabled'], llm: ['vendor', 'model', 'endpoint', 'apiKey', 'timeoutSeconds', 'enabled'] }[c.provider];
        const changed = [];
        for (const k of allowed) if (b[k] !== undefined && !(k === sk && b[k] === '') && b[k] !== c[k]) { c[k] = b[k]; changed.push(k); }   // bỏ trống khóa bí mật: giữ khóa cũ
        if (changed.length) { c.version++; c.updatedAt = now().toISOString(); c.updatedBy = u.id; c.lastTest = null;
          db().audit.push({ at: c.updatedAt, entityType: 'Integration', entityId: c.provider, transition: '-', from: null, to: `đổi: ${changed.join(', ')}`, actor: u.id }); }   // chỉ ghi tên trường, không ghi giá trị
        return send(res, 200, view(c), { ETag: etag(c) }), true;
      }
      if (m === 'POST' && mm[2]) {                                       // HT-07b: kiem tra ket noi
        const checks = []; const add = (code, ok, detail) => checks.push({ code, ok, ...(detail ? { detail } : {}) });
        const errs = validate({}, c); add('CONFIG_COMPLETE', !errs.length, errs.map((e) => e.field).join(', ') || undefined);
        if (!errs.length) {
          if (!c.enabled) add('SERVICE_ENABLED', false, 'Dịch vụ đang tắt');
          else if (c.provider === 'vnpay') {
            add('ENVIRONMENT_REACHABLE', c.environment === 'SANDBOX', c.environment === 'SANDBOX' ? undefined : 'Mock không kết nối được môi trường PRODUCTION');
            add('SIGNATURE_SELF_TEST', !!c.secretKey, c.secretKey ? undefined : 'Chưa có khóa bí mật');
          } else if (c.provider === 'email') {
            add('SERVER_REACHABLE', [25, 465, 587].includes(c.port), [25, 465, 587].includes(c.port) ? undefined : `Cổng ${c.port} không phản hồi`);
            add('CREDENTIALS_ACCEPTED', !!c.password, c.password ? undefined : 'Chưa có mật khẩu');
          } else {
            add('ENDPOINT_REACHABLE', c.vendor !== 'LOCAL' || /localhost|127\.0\.0\.1/.test(c.endpoint), 'Máy chủ cục bộ không phản hồi');
            add('API_KEY_ACCEPTED', !!c.apiKey, c.apiKey ? undefined : 'Chưa có khóa API');
          }
        }
        const ok = checks.every((x) => x.ok); c.lastTest = { at: now().toISOString(), ok, by: u.id };
        return send(res, 200, { provider: c.provider, ok, checks, testedAt: c.lastTest.at }), true;
      }
    }

    // ================================================================ tai khoan noi bo (IT Admin)
    if (path === '/accounts' || /^\/accounts\/[\w-]+(\/(lock|unlock|role-assignments|password-reset))?$/.test(path)) {
      if (u.role !== 'IT_ADMIN') return problem(res, 403, 'FORBIDDEN', 'Chỉ IT Admin quản lý tài khoản'), true;
      const internalOf = (x) => ({ id: x.id, staffCode: x.staffCode || x.id, fullName: x.name, email: x.email || null, phone: x.phone || null, role: x.role, roles: H.rolesOf(x), branchIds: x.branches || [],
        status: (db().accounts[x.id] || {}).locked ? 'LOCKED' : 'ACTIVE', version: (db().accounts[x.id] || {}).version || 1, etag: `"v${(db().accounts[x.id] || {}).version || 1}"`,
        createdAt: (db().accounts[x.id] || {}).createdAt || null, lastLoginAt: (db().accounts[x.id] || {}).lastLoginAt || null });
      const COMBOS = [['NVVH', 'ROM'], ['GIAM_DOC', 'ROM']];                // BR-S38: chỉ hai tổ hợp kiêm nhiệm được phép
      const rolesIn = (b, fallback) => (Array.isArray(b.roles) ? b.roles : b.role ? [b.role] : fallback || []);
      const checkRole = (roles, branchIds) => {
        const errs = []; const set = [...new Set(roles)].sort();
        if (!set.length || set.some((r) => !INTERNAL_ROLES.includes(r))) errs.push({ field: 'roles', code: 'INVALID_VALUE' });
        else if (set.length > 1) {
          if (set.includes('IT_ADMIN')) errs.push({ field: 'roles', code: 'IT_ADMIN_CANNOT_COMBINE' });
          else if (!COMBOS.some((c) => c.join() === set.join())) errs.push({ field: 'roles', code: 'ROLE_COMBINATION_NOT_ALLOWED' });
        }
        if (set.length === 1 && set[0] === 'IT_ADMIN' && branchIds.length) errs.push({ field: 'branchIds', code: 'NOT_ALLOWED_FOR_ROLE' });
        if (set.some((r) => ['NVVH', 'ROM', 'GIAM_DOC'].includes(r)) && !branchIds.length) errs.push({ field: 'branchIds', code: 'REQUIRED' });
        if (branchIds.some((x) => !db().branches[x])) errs.push({ field: 'branchIds', code: 'UNKNOWN' });
        return errs;
      };
      const dropSessions = (acc) => { let n = 0; for (const [t, s] of Object.entries(db().sessions)) if (s.userKey === acc.userKey) { delete db().sessions[t]; delete db().activeRole[t]; n++; } return n; };
      if (m === 'GET' && path === '/accounts') {
        const q = (url.searchParams.get('q') || '').toLowerCase(); const role = url.searchParams.get('role');
        const list = Object.values(H.USERS).filter((x) => x.role !== 'CUSTOMER' && (!role || H.hasRole(x, role)) && (!q || `${x.name} ${x.email || ''} ${x.id}`.toLowerCase().includes(q)));
        return paged(res, list, url, internalOf), true;
      }
      if (m === 'POST' && path === '/accounts') {
        const b = await body(); const errs = []; const branchIds = Array.isArray(b.branchIds) ? b.branchIds : [];
        if (typeof b.fullName !== 'string' || b.fullName.trim().length < 2) errs.push({ field: 'fullName', code: 'REQUIRED' });
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email || '')) errs.push({ field: 'email', code: 'INVALID_FORMAT' });
        const roles = rolesIn(b); errs.push(...checkRole(roles, branchIds));
        if (errs.length) return errs.some((e) => e.field === 'roles' && e.code !== 'INVALID_VALUE') ? problem(res, 422, 'GUARD_FAILED', 'Tổ hợp vai trò không hợp lệ', { errors: errs.map((e) => ({ code: e.code, target: e.field })) }) : invalid(res, errs), true;
        if (H.findAccountByIdentifier(b.email)) return problem(res, 409, 'ACCOUNT_ALREADY_EXISTS', 'Email đã được dùng'), true;
        const maxCode = Math.max(0, ...Object.values(H.USERS).map((y) => { const mt = /^NV-(\d{4})$/.exec(y.staffCode || ''); return mt ? Number(mt[1]) : 0; }));
        const staffCode = 'NV-' + String(maxCode + 1).padStart(4, '0');      // máy chủ cấp mã, bỏ qua staffCode nếu client gửi
        const x = { id: staffCode, staffCode, role: roles[0], roles: roles.length > 1 ? roles : undefined, name: b.fullName.trim(), email: b.email.toLowerCase(), phone: b.phone ? H.normPhone(b.phone) : undefined, branches: roles.includes('IT_ADMIN') ? undefined : branchIds };
        H.USERS[`acct-${x.id}`] = x; db().accounts[x.id] = { userKey: `acct-${x.id}`, password: H.DEMO_PASSWORD || 'Demo@12345', locked: false, version: 1, mustChangePassword: true, createdAt: now().toISOString(), lastLoginAt: null };
        return send(res, 201, internalOf(x), { Location: `${H.BASE}/accounts/${x.id}` }), true;
      }
      const mm = path.match(/^\/accounts\/([\w-]+)(?:\/(lock|unlock|role-assignments|password-reset))?$/); const x = Object.values(H.USERS).find((y) => y.id === mm[1]);
      if (!x) return problem(res, 404, 'NOT_FOUND', 'Không có tài khoản'), true;
      const acc = db().accounts[x.id];
      if (m === 'GET' && !mm[2]) return send(res, 200, internalOf(x), { ETag: `"v${acc.version}"` }), true;
      if (m === 'PATCH' && !mm[2]) {
        if (x.role === 'CUSTOMER') return problem(res, 403, 'FORBIDDEN', 'Dùng màn tài khoản khách hàng'), true;
        const b = await body(); const errs = [];
        if (b.fullName !== undefined && (typeof b.fullName !== 'string' || b.fullName.trim().length < 2)) errs.push({ field: 'fullName', code: 'INVALID_VALUE' });
        if (b.email !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email)) errs.push({ field: 'email', code: 'INVALID_FORMAT' });
        if (errs.length) return invalid(res, errs), true;
        if (b.email && b.email.toLowerCase() !== x.email) { const dup = H.findAccountByIdentifier(b.email); if (dup && dup.id !== x.id) return problem(res, 409, 'ACCOUNT_ALREADY_EXISTS', 'Email đã được dùng'), true; x.email = b.email.toLowerCase(); }
        if (b.fullName) x.name = b.fullName.trim(); if (b.phone) x.phone = H.normPhone(b.phone); acc.version++;
        return send(res, 200, internalOf(x), { ETag: `"v${acc.version}"` }), true;
      }
      if (m === 'POST' && ['lock', 'unlock'].includes(mm[2])) {
        const b = await body();
        if (mm[2] === 'lock') { const e = needReason(b); if (e) return invalid(res, [e]), true; if (x.id === u.id) return problem(res, 422, 'GUARD_FAILED', 'Không tự khóa tài khoản của mình', { errors: [{ code: 'CANNOT_LOCK_SELF', target: 'account' }] }), true; }
        if ((mm[2] === 'lock') === !!acc.locked) return problem(res, 409, 'INVALID_TRANSITION', acc.locked ? 'Tài khoản đã bị khóa' : 'Tài khoản chưa bị khóa', { currentStatus: acc.locked ? 'LOCKED' : 'ACTIVE' }), true;
        acc.locked = mm[2] === 'lock'; acc.lockReason = acc.locked ? b.reason.trim() : null; acc.version++;
        const revoked = acc.locked ? dropSessions(acc) : 0;
        audit('Account', x.id, acc.locked ? 'LOCK' : 'UNLOCK', acc.locked ? 'ACTIVE' : 'LOCKED', acc.locked ? 'LOCKED' : 'ACTIVE', u.id);
        return send(res, 200, { ...internalOf(x), sessionsRevoked: revoked }, { ETag: `"v${acc.version}"` }), true;
      }
      if (m === 'POST' && mm[2] === 'role-assignments') {
        if (x.role === 'CUSTOMER') return problem(res, 403, 'FORBIDDEN', 'Khách hàng không có vai trò nội bộ'), true;
        const b = await body(); const roles = [...new Set(rolesIn(b, H.rolesOf(x)))]; const branchIds = Array.isArray(b.branchIds) ? b.branchIds : (x.branches || []);
        const errs = checkRole(roles, branchIds); if (errs.length) return problem(res, 422, 'GUARD_FAILED', 'Tổ hợp vai trò và chi nhánh không hợp lệ, vai trò cũ giữ nguyên', { errors: errs.map((e) => ({ code: e.code, target: e.field })) }), true;
        if (x.id === u.id && !roles.includes('IT_ADMIN')) return problem(res, 422, 'GUARD_FAILED', 'Không tự bỏ vai trò quản trị của mình', { errors: [{ code: 'CANNOT_CHANGE_SELF', target: 'roles' }] }), true;
        const keepsRom = roles.includes('ROM');
        const orphaned = (H.rolesOf(x).includes('ROM') ? (x.branches || []) : []).filter((bid) => (!keepsRom || !branchIds.includes(bid))
          && db().branches[bid]?.status === 'ACTIVE'
          && !Object.values(H.USERS).some((y) => y.id !== x.id && H.rolesOf(y).includes('ROM') && (y.branches || []).includes(bid) && !db().accounts[y.id]?.locked));
        if (orphaned.length) return problem(res, 422, 'GUARD_FAILED', `Chi nhánh ${orphaned.join(', ')} sẽ không còn quản lý vận hành`, { errors: [{ code: 'BRANCH_WITHOUT_MANAGER', target: 'branchIds' }] }), true;
        x.role = roles[0]; x.roles = roles.length > 1 ? roles : undefined; x.branches = roles.includes('IT_ADMIN') ? undefined : branchIds; acc.version++;
        const revoked = dropSessions(acc);   // đăng nhập lại để nhận quyền mới
        return send(res, 200, { ...internalOf(x), sessionsRevoked: revoked }, { ETag: `"v${acc.version}"` }), true;
      }
      if (m === 'POST' && mm[2] === 'password-reset') {              // HT-03b: hỗ trợ truy cập, IT Admin đã xác thực nên được báo rõ kết quả
        if (!x.email) return problem(res, 422, 'GUARD_FAILED', 'Tài khoản chưa có email để gửi liên kết', { errors: [{ code: 'NO_EMAIL', target: 'email' }] }), true;
        if (acc.locked) return problem(res, 422, 'GUARD_FAILED', 'Tài khoản đang bị khóa, mở khóa trước khi gửi liên kết', { errors: [{ code: 'ACCOUNT_LOCKED', target: 'account' }] }), true;
        db().resetTokens['pr_' + require('crypto').randomBytes(12).toString('hex')] = { identifier: x.email, userKey: acc.userKey, expiresAt: now().getTime() + 30 * 60e3 };
        audit('Account', x.id, 'PASSWORD_RESET_SENT', '-', '-', u.id);
        const [lp, dom2] = x.email.split('@'); return send(res, 202, { sentTo: `${lp.slice(0, 2)}***@${dom2}`, expiresInMinutes: 30 }), true;
      }
    }
    return false;
  };
};
