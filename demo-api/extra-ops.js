// VehicleOps mock API -- endpoint cho Phan he Tac nghiep (NVVH): khach tai quay, giay to, nhan lai xe, thu tien mat,
// phuong tien, bien ban kiem tra (phan con lai), xac minh su co, phan cong, ban giao ca, lenh bao duong, viec trong ngay.
'use strict';

module.exports = (H) => {
  const { dom, send, problem, invalid, readBody, checkIfMatch, etag, nid, notify, audit, now } = H;
  const db = () => H.db;
  const iso = (ms) => new Date(ms).toISOString();
  const page = (url) => ({ n: Math.max(1, Number(url.searchParams.get('page') || 1)), size: Math.min(100, Math.max(1, Number(url.searchParams.get('pageSize') || 20))) });
  const paged = (res, list, url, map = (x) => x) => { const { n, size } = page(url); return send(res, 200, { items: list.slice((n - 1) * size, n * size).map(map), meta: { total: list.length, page: n, pageSize: size } }); };
  const customerById = (id) => Object.values(H.USERS).find((x) => x.id === id && x.role === 'CUSTOMER');
  const vehicleView = (v) => ({ id: v.id, modelId: v.modelId, modelName: db().models[v.modelId].name, branchId: v.branchId, plate: v.plate, status: v.status,
    odo: v.odo, energyLevel: v.energyLevel, docsExpireAt: v.docsExpireAt, documents: v.documents, maintenanceDue: dom.maintenanceDue(v).due, version: v.version });
  const orderRef = (o) => ({ id: o.id, status: o.status, etag: etag(o) });
  const inBranch = (u, branchId) => u.role === 'ROM' || (u.branches || []).includes(branchId);
  const ensure = (res, cond, status, code, detail, extra) => (cond ? false : (problem(res, status, code, detail, extra), true));
  const today = () => now().toISOString().slice(0, 10);

  // ---- ban giao ca: tom tat tu du lieu goc (H01)
  function handoverSummary(u, branchId) {
    const orders = Object.values(db().orders);
    const since = now().getTime() - 12 * 3600e3;
    return {
      cashCollected: dom.sum(db().cashEntries.filter((c) => c.userId === u.id && new Date(c.at).getTime() > since).map((c) => c.amount)),
      openOrders: orders.filter((o) => ['IN_PROGRESS', 'OVERDUE'].includes(o.status) && o.returnBranchId === branchId).map((o) => o.id),
      pendingPickups: orders.filter((o) => o.status === 'CONFIRMED' && o.pickupBranchId === branchId).map((o) => o.id),
      vehiclesAtBranch: Object.values(db().vehicles).filter((v) => v.branchId === branchId).map((v) => ({ id: v.id, status: v.status })),
      openIncidents: db().incidents.filter((i) => i.branchId === branchId && i.status !== 'CLOSED').map((i) => i.id),
    };
  }
  const vnDate = (iso) => new Date(Date.parse(iso) + 7 * 3600e3).toISOString().slice(0, 10);
  const nm = (id) => (id ? (dom.userById(id) || {}).name || null : null);
  const actorName = (id) => (id === 'SYSTEM' ? 'Hệ thống' : nm(id));
  // Bien so va mau xe di kem ma xe, de man nhan vien khong phai hien ma noi bo (TN-00, TN-01, TN-18).
  const vehicleRef = (id) => { const v = id ? db().vehicles[id] : null; return { vehiclePlate: v ? v.plate : null, modelName: v && db().models[v.modelId] ? db().models[v.modelId].name : null }; };
  const declaredFor = (h, type) => (type === 'CASH' ? (h.cashInDrawer ?? (h.summary || {}).cashCollected ?? null) : type === 'VEHICLE' ? ((h.summary || {}).vehiclesAtBranch || []).length : null);
  const handoverView = (h) => {
    const at = h.submittedAt || h.createdAt; const sh = Object.values(db().shifts).find((s) => s.branchId === h.branchId && s.date === vnDate(at) && (s.staffIds || []).includes(h.submittedBy)) || null;
    const ackByName = nm(h.ackBy); const assigneeName = nm(h.assigneeId);
    return { ...h, branchName: (db().branches[h.branchId] || {}).name || null, shift: sh ? { id: sh.id, date: sh.date, startTime: sh.startTime, endTime: sh.endTime } : null,
      submittedByName: nm(h.submittedBy), ackByName, assigneeName, receiverName: ackByName || assigneeName, reportedByName: nm(h.reportedBy), resolvedByName: nm(h.resolvedBy), responsiblePersonName: nm(h.responsiblePersonId),
      comparison: (h.discrepancies || []).map((x) => { const declared = declaredFor(h, x.type); const counted = Number.isInteger(x.countedValue) ? x.countedValue : null;
        return { type: x.type, description: x.description, declaredValue: declared, countedValue: counted, difference: declared !== null && counted !== null ? counted - declared : null, photoFileIds: x.photoFileIds || [] }; }) };
  };
  const handovers = () => Object.values(db().handovers);
  H.schedulers.push(() => {                                       // H05: qua han T ma chua co nguoi tiep nhan
    const out = [];
    for (const h of handovers()) {
      if (h.status === 'SUBMITTED' && now().getTime() > new Date(h.deadlineAt).getTime()) {
        h.status = 'ESCALATED'; h.version++; audit('ShiftHandover', h.id, 'H05', 'SUBMITTED', 'ESCALATED', 'SCHEDULER (quá hạn T, BR-S22)');
        dom.notifyRom(`Bàn giao ca ${h.id} chưa có người tiếp nhận`, `/ca/${h.id}`); out.push(`H05:${h.id}`);
      }
    }
    return out;
  });

  return async function opsRoutes({ req, res, u, m, path, url }) {
    if (!u) return false;
    let r;
    const body = async () => (await readBody(req)) || {};

    // ================================================================ khach tai quay, giay to
    if (path === '/customer-accounts' && ['GET', 'POST'].includes(m)) {
      if (u.role === 'IT_ADMIN' && m === 'GET') {
        const q = (url.searchParams.get('q') || '').toLowerCase();
        const list = Object.values(H.USERS).filter((x) => x.role === 'CUSTOMER' && (!q || `${x.name} ${x.email || ''} ${x.phone || ''}`.toLowerCase().includes(q)));
        return paged(res, list, url, (x) => ({ id: x.id, fullName: x.name, email: x.email || null, phone: x.phone || null, status: (db().accounts[x.id] || {}).locked ? 'LOCKED' : 'ACTIVE', version: (db().accounts[x.id] || {}).version || 1, etag: `"v${(db().accounts[x.id] || {}).version || 1}"`, createdAt: (db().accounts[x.id] || {}).createdAt || null, lastLoginAt: (db().accounts[x.id] || {}).lastLoginAt || null })), true;
      }
      if (u.role !== 'NVVH') return problem(res, 403, 'FORBIDDEN', 'Chỉ NVVH tìm hoặc tạo hồ sơ khách tại quầy'), true;
      if (m === 'GET') {
        const ph = H.normPhone(url.searchParams.get('phone'));
        if (!/^0\d{9}$/.test(ph)) return invalid(res, [{ field: 'phone', code: 'INVALID_FORMAT' }], 'Tìm theo số điện thoại đầy đủ'), true;
        const c = Object.values(H.USERS).find((x) => x.role === 'CUSTOMER' && x.phone === ph);
        const risk = c ? H.riskOf(c) : undefined;
        return send(res, 200, { items: c ? [{ id: c.id, fullName: c.name, phone: c.phone, email: c.email || null, ...(risk !== undefined && { riskAssessment: risk }) }] : [] }), true;
      }
      const b = await body(); const errs = [];
      if (typeof b.fullName !== 'string' || b.fullName.trim().length < 2) errs.push({ field: 'fullName', code: 'REQUIRED' });
      if (!/^0\d{9}$/.test(H.normPhone(b.phone))) errs.push({ field: 'phone', code: 'INVALID_FORMAT' });
      if (b.email !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email)) errs.push({ field: 'email', code: 'INVALID_FORMAT' });
      if (errs.length) return invalid(res, errs), true;
      const dup = H.findAccountByIdentifier(b.phone) || (b.email && H.findAccountByIdentifier(b.email));
      if (dup) return problem(res, 409, 'ACCOUNT_ALREADY_EXISTS', 'Số điện thoại hoặc email đã có hồ sơ', { existingCustomerId: dup.id }), true;
      const id = `KH-${Object.values(H.USERS).filter((x) => x.role === 'CUSTOMER').length + 1}`;
      H.USERS[`acct-${id}`] = { id, role: 'CUSTOMER', name: b.fullName.trim(), risk: 0.10, isNew: true, phone: H.normPhone(b.phone), email: b.email || null };
      db().accounts[id] = { userKey: `acct-${id}`, password: null, locked: false, version: 1, createdAt: now().toISOString(), lastLoginAt: null };
      return send(res, 201, { id, fullName: b.fullName.trim(), phone: H.normPhone(b.phone), email: b.email || null }, { Location: `${H.BASE}/customer-accounts/${id}` }), true;
    }
    if (m === 'POST' && (r = path.match(/^\/customer-accounts\/([\w-]+)\/identity-documents$/))) {
      if (u.role !== 'NVVH') return problem(res, 403, 'FORBIDDEN', 'Chỉ NVVH ghi nhận giấy tờ'), true;
      const c = customerById(r[1]); if (!c) return problem(res, 404, 'NOT_FOUND', 'Không có hồ sơ khách'), true;
      const b = await body(); const errs = [];
      if (!['CCCD', 'GPLX'].includes(b.type)) errs.push({ field: 'type', code: 'INVALID_VALUE' });
      if (!b.frontFileId || !db().files[b.frontFileId]) errs.push({ field: 'frontFileId', code: b.frontFileId ? 'UNKNOWN_FILE' : 'REQUIRED' });
      if (b.backFileId && !db().files[b.backFileId]) errs.push({ field: 'backFileId', code: 'UNKNOWN_FILE' });
      if (b.expiresAt !== undefined && isNaN(Date.parse(b.expiresAt))) errs.push({ field: 'expiresAt', code: 'INVALID_DATE' });
      const docNumber = String(b.docNumber || '').replace(/[\s.-]/g, '').toUpperCase();
      if (!/^[A-Z0-9]{6,20}$/.test(docNumber)) errs.push({ field: 'docNumber', code: docNumber ? 'INVALID_FORMAT' : 'REQUIRED' });
      if (b.type === 'GPLX' && !b.licenseClass) errs.push({ field: 'licenseClass', code: 'REQUIRED' });
      if (b.type === 'GPLX' && !b.expiresAt && !['A1', 'A', 'A2'].includes(b.licenseClass)) errs.push({ field: 'expiresAt', code: 'REQUIRED' });
      if (b.rentalOrderId && b.identityMatch !== true) errs.push({ field: 'identityMatch', code: 'REQUIRED' });
      if (errs.length) return invalid(res, errs), true;
      const doc = { id: nid('GT'), customerId: c.id, type: b.type, frontFileId: b.frontFileId, backFileId: b.backFileId || null, expiresAt: b.expiresAt || null, capturedBy: u.id, capturedAt: now().toISOString() };
      db().identityDocs.push(doc);
      const valid = (t) => db().identityDocs.some((x) => x.customerId === c.id && x.type === t && (!x.expiresAt || new Date(x.expiresAt) > now()));
      const documentsVerified = valid('CCCD') && valid('GPLX');
      let o = null;
      if (b.rentalOrderId) {
        o = db().orders[b.rentalOrderId];
        if (!o || o.customerId !== c.id) return invalid(res, [{ field: 'rentalOrderId', code: 'UNKNOWN' }]), true;
        if (b.expiresAt && new Date(b.expiresAt) <= now()) return problem(res, 422, 'GUARD_FAILED', 'Giấy tờ đã hết hạn', { errors: [{ code: 'DOCUMENT_EXPIRED', target: b.type }] }), true;
        if (documentsVerified) { o.documentsVerified = true; o.version++; }
      }
      return send(res, 201, { id: doc.id, type: doc.type, docNumberMasked: '*'.repeat(docNumber.length - 4) + docNumber.slice(-4), expiresAt: doc.expiresAt, documentsVerified, rentalOrderId: o ? o.id : null }), true;
    }

    // ================================================================ nhan lai xe (V05, R10/R11)
    if (m === 'POST' && (r = path.match(/^\/rental-orders\/([\w-]+)\/return$/))) {
      if (u.role !== 'NVVH') return problem(res, 403, 'FORBIDDEN', 'Chỉ NVVH nhận lại xe'), true;
      const o = db().orders[r[1]]; if (!o) return problem(res, 404, 'NOT_FOUND', 'Không có đơn'), true;
      if (!u.branches.includes(o.returnBranchId)) return problem(res, 403, 'FORBIDDEN', `Đơn ${o.id} trả tại chi nhánh ngoài phạm vi của ${u.id}`), true;
      if (checkIfMatch(req, res, o, () => H.orderView(o))) return true;
      const b = await body(); const v = db().vehicles[o.vehicleId]; const errs = [];
      if (!Number.isInteger(b.odo)) errs.push({ field: 'odo', code: 'REQUIRED' }); else if (b.odo < v.odo) errs.push({ field: 'odo', code: 'LESS_THAN_PREVIOUS' });
      if (!Number.isInteger(b.energyLevel) || b.energyLevel < 0 || b.energyLevel > 100) errs.push({ field: 'energyLevel', code: 'OUT_OF_RANGE' });
      const returner = typeof b.returnedByName === 'string' ? b.returnedByName.trim() : '';
      if (returner && (returner.length < 2 || returner.length > 100)) errs.push({ field: 'returnedByName', code: 'INVALID_LENGTH' });
      if (errs.length) return invalid(res, errs), true;
      if (!['IN_PROGRESS', 'OVERDUE'].includes(o.status)) return problem(res, 409, 'INVALID_TRANSITION', `Không có chuyển trạng thái "return" từ ${o.status}`, { currentStatus: o.status }), true;
      const late = o.status === 'OVERDUE' || now().getTime() > new Date(o.returnAt).getTime();
      const lc = late ? H.lateCharge(o.returnAt, now(), o.priceSnapshot) : { lateHours: 0, amount: 0 }; const hours = lc.lateHours;
      v.odo = b.odo; v.energyLevel = b.energyLevel; dom.setVehicle(v, 'RETURNED_INSPECTING', 'V05', u.id);
      const wasOverdue = o.status === 'OVERDUE';
      o.returnedAt = now().toISOString(); o.returnedBy = u.id; o.returnedByName = returner || null; o.lateFee = lc.amount;
      dom.setOrder(o, 'RETURNED', wasOverdue ? 'R11' : 'R10', u.id);
      if (o.lateFee > 0) dom.addDeduction(o, { reason: `Phí trả xe trễ ${hours} giờ`, amount: o.lateFee, kind: 'LATE_FEE' });
      dom.releaseHolds(o.id);
      H.notify(o.customerId, `Đơn ${o.id}: đã nhận lại xe`, `/don/${o.id}`);
      return send(res, 200, { rentalOrder: orderRef(o), vehicle: { id: v.id, status: v.status, etag: etag(v) }, lateFee: o.lateFee, lateHours: hours }, { ETag: etag(o) }), true;
    }

    // ================================================================ thu tien mat tai quay (D02, D12, D14)
    if (m === 'POST' && path === '/payments/cash') {
      if (u.role !== 'NVVH') return problem(res, 403, 'FORBIDDEN', 'Chỉ NVVH thu tiền tại quầy'), true;
      const key = req.headers['idempotency-key'];
      if (!key) return invalid(res, [{ field: 'Idempotency-Key', code: 'REQUIRED' }], 'Lệnh thu tiền phải gửi Idempotency-Key'), true;
      const b = await body(); const errs = [];
      if (!b.rentalOrderId) errs.push({ field: 'rentalOrderId', code: 'REQUIRED' });
      if (!['DEPOSIT', 'DEBT'].includes(b.purpose)) errs.push({ field: 'purpose', code: 'INVALID_VALUE' });
      if (!Number.isInteger(b.amount) || b.amount <= 0) errs.push({ field: 'amount', code: 'INVALID_VALUE' });
      if (errs.length) return invalid(res, errs), true;
      const fp = JSON.stringify([u.id, b]); const prev = db().idemOps[`cash:${key}`];
      if (prev) { if (prev.fp !== fp) return problem(res, 422, 'IDEMPOTENCY_KEY_REUSED', 'Cùng Idempotency-Key nhưng nội dung khác'), true; return send(res, 201, prev.body, { 'Idempotent-Replayed': 'true' }), true; }
      const o = db().orders[b.rentalOrderId]; if (!o) return problem(res, 404, 'NOT_FOUND', 'Không có đơn'), true;
      if (!H.canSeeOrder(u, o)) return problem(res, 403, 'FORBIDDEN', `Đơn ${o.id} ngoài phạm vi`), true;
      const d = dom.dep(o);
      if (b.purpose === 'DEPOSIT') {
        if (o.status !== 'CONFIRMED' || !d || d.status !== 'PENDING') return problem(res, 409, 'INVALID_TRANSITION', `Đơn ở ${o.status}, cọc ${d ? d.status : 'chưa có'}: không thu cọc được`, { currentStatus: o.status }), true;
        if (b.amount !== d.amount) return problem(res, 422, 'GUARD_FAILED', 'Số tiền không khớp mức cọc', { errors: [{ code: 'AMOUNT_MISMATCH', target: 'amount', expected: d.amount }] }), true;
        d.paidVia = 'CASH'; dom.setDeposit(d, 'HELD', 'D02', u.id); o.holdExpiresAt = null; o.version++;
        H.notify(o.customerId, `Đã nhận tiền cọc đơn ${o.id} tại quầy`, `/don/${o.id}`);
      } else {
        const rs = dom.payDebt(o, b.amount, u.id);
        if (rs.error) return problem(res, 422, 'GUARD_FAILED', 'Không thu được công nợ', { errors: [{ code: rs.error, target: 'amount' }] }), true;
      }
      const shift = Object.values(db().shifts).filter((s) => (s.staffIds || []).includes(u.id)).pop();
      const ce = { id: nid('TM'), shiftId: shift ? shift.id : null, userId: u.id, orderId: o.id, purpose: b.purpose, amount: b.amount, at: now().toISOString() };
      db().cashEntries.push(ce);
      const out = { paymentId: ce.id, method: 'CASH', purpose: b.purpose, amount: b.amount, shiftId: ce.shiftId, depositStatus: d ? d.status : null };
      db().idemOps[`cash:${key}`] = { fp, body: out };
      return send(res, 201, out), true;
    }

    // ================================================================ phuong tien
    if (m === 'GET' && path === '/vehicles/schedule') {                  // QT-11: lich toan chi nhanh (ROM)
      if (u.role !== 'ROM') return problem(res, 403, 'FORBIDDEN', 'Chỉ ROM xem lịch phân bổ'), true;
      const bid = url.searchParams.get('branchId');
      const from = url.searchParams.get('from') ? new Date(url.searchParams.get('from')).getTime() : now().getTime() - 86400e3;
      const to = url.searchParams.get('to') ? new Date(url.searchParams.get('to')).getTime() : now().getTime() + 14 * 86400e3;
      const items = Object.values(db().vehicles).filter((v) => !bid || v.branchId === bid).map((v) => ({
        vehicle: vehicleView(v),
        bookings: db().holds.filter((h) => h.active && h.vehicleId === v.id && h.from < to && from < h.to).map((h) => ({ orderId: h.orderId, from: iso(h.from), to: iso(h.to), status: db().orders[h.orderId].status })),
        maintenance: db().maintenance.filter((x) => x.vehicleId === v.id && ['OPEN', 'IN_PROGRESS', 'AT_GARAGE'].includes(x.status)).map((x) => ({ id: x.id, status: x.status })),
      }));
      return send(res, 200, { from: iso(from), to: iso(to), items }), true;
    }
    if (m === 'GET' && path === '/vehicles') {
      if (!['NVVH', 'ROM'].includes(u.role)) return problem(res, 403, 'FORBIDDEN', 'Chỉ NVVH và ROM xem danh sách phương tiện'), true;
      const q = url.searchParams; const st = (q.get('status') || '').split(',').filter(Boolean);
      const list = Object.values(db().vehicles).filter((v) => inBranch(u, v.branchId) && (!q.get('branchId') || v.branchId === q.get('branchId')) && (!st.length || st.includes(v.status)) && (!q.get('modelId') || v.modelId === q.get('modelId')));
      return paged(res, list, url, vehicleView), true;
    }
    if ((r = path.match(/^\/vehicles\/([\w-]+)(\/[\w-]+)?$/)) && !['schedule'].includes(r[1])) {
      const v = db().vehicles[r[1]]; const sub = r[2] || '';
      const opsSubs = ['', '/timeline', '/readings', '/out-of-service', '/send-to-cleaning', '/send-to-maintenance', '/cleaning-checklist', '/readiness-checks'];
      if (opsSubs.includes(sub)) {
        if (!['NVVH', 'ROM'].includes(u.role)) return problem(res, 403, 'FORBIDDEN', 'Chỉ NVVH và ROM thao tác phương tiện'), true;
        if (!v) return problem(res, 404, 'NOT_FOUND', 'Không có phương tiện'), true;
        if (!inBranch(u, v.branchId)) return problem(res, 403, 'FORBIDDEN', `Phương tiện ${v.id} thuộc chi nhánh ngoài phạm vi`), true;
        if (m === 'GET' && sub === '') return send(res, 200, vehicleView(v), { ETag: etag(v) }), true;
        if (m === 'GET' && sub === '/timeline') {
          const ids = new Set([v.id, ...db().maintenance.filter((x) => x.vehicleId === v.id).map((x) => x.id), ...db().incidents.filter((x) => x.vehicleId === v.id).map((x) => x.id)]);
          return send(res, 200, { vehicleId: v.id, items: db().audit.filter((a) => ids.has(a.entityId) && a.transition !== '-').map((a) => ({ at: a.at, entityType: a.entityType, entityId: a.entityId, transition: a.transition, label: null, from: a.from, to: a.to, actor: a.actor })) }), true;
        }
        if (m === 'GET' && sub === '/cleaning-checklist') return send(res, 200, db().cleaning[v.id] || { vehicleId: v.id, items: CLEAN_ITEMS.map((x) => ({ ...x, done: false })) }), true;
        if (m === 'PATCH' && sub === '/readings') {
          if (u.role !== 'NVVH') return problem(res, 403, 'FORBIDDEN', 'Chỉ NVVH ghi chỉ số'), true;
          if (checkIfMatch(req, res, v, () => vehicleView(v))) return true;
          const b = await body(); const errs = [];
          if (b.odo !== undefined && (!Number.isInteger(b.odo) || b.odo < v.odo)) errs.push({ field: 'odo', code: 'LESS_THAN_PREVIOUS' });
          if (b.energyLevel !== undefined && (!Number.isInteger(b.energyLevel) || b.energyLevel < 0 || b.energyLevel > 100)) errs.push({ field: 'energyLevel', code: 'OUT_OF_RANGE' });
          if (errs.length) return invalid(res, errs), true;
          if (b.odo !== undefined) v.odo = b.odo; if (b.energyLevel !== undefined) v.energyLevel = b.energyLevel; v.version++;
          return send(res, 200, vehicleView(v), { ETag: etag(v) }), true;
        }
        if (m === 'PUT' && sub === '/cleaning-checklist') {
          if (u.role !== 'NVVH') return problem(res, 403, 'FORBIDDEN', 'Chỉ NVVH ghi danh mục vệ sinh'), true;
          const b = await body(); const items = Array.isArray(b.items) ? b.items : [];
          const bad = items.filter((x) => !CLEAN_ITEMS.some((c) => c.code === x.code));
          if (!items.length || bad.length) return invalid(res, [{ field: 'items', code: items.length ? 'UNKNOWN_ITEM' : 'REQUIRED' }]), true;
          const cur = db().cleaning[v.id] || { vehicleId: v.id, items: CLEAN_ITEMS.map((x) => ({ ...x, done: false })) };
          for (const it of items) cur.items.find((x) => x.code === it.code).done = !!it.done;
          cur.updatedBy = u.id; cur.updatedAt = now().toISOString(); db().cleaning[v.id] = cur;
          return send(res, 200, cur), true;
        }
        if (m === 'POST' && sub === '/out-of-service') {                // V06: xe bi giu, mat, khong thu hoi duoc
          if (checkIfMatch(req, res, v, () => vehicleView(v))) return true;
          const b = await body(); if (!b.reason || String(b.reason).trim().length < 5) return invalid(res, [{ field: 'reason', code: 'REQUIRED' }]), true;
          if (v.status !== 'IN_USE') return problem(res, 409, 'INVALID_TRANSITION', `Không có chuyển trạng thái "out-of-service" từ ${v.status}`, { currentStatus: v.status }), true;
          const o = Object.values(db().orders).find((x) => x.vehicleId === v.id && ['IN_PROGRESS', 'OVERDUE'].includes(x.status));
          let inc = null;
          if (b.incidentId !== undefined) {                              // liên kết sự cố đã ghi nhận (TN-16b), không tạo sự cố thứ hai
            inc = db().incidents.find((x) => x.id === b.incidentId);
            if (!inc || inc.vehicleId !== v.id) return invalid(res, [{ field: 'incidentId', code: inc ? 'NOT_THIS_VEHICLE' : 'UNKNOWN' }]), true;
          }
          dom.setVehicle(v, 'OUT_OF_SERVICE', 'V06', u.id);
          if (!inc) inc = dom.createIncident({ orderId: o ? o.id : null, vehicleId: v.id, branchId: v.branchId, type: 'VEHICLE_LOST', description: String(b.reason).trim(), source: 'STAFF', reportedBy: u.id });
          return send(res, 200, { vehicle: { id: v.id, status: v.status, etag: etag(v) }, incidentId: inc.id }, { ETag: etag(v) }), true;
        }
        if (m === 'POST' && sub === '/send-to-cleaning') {             // V07
          if (u.role !== 'NVVH') return problem(res, 403, 'FORBIDDEN', 'Chỉ NVVH chuyển xe đi vệ sinh'), true;
          if (checkIfMatch(req, res, v, () => vehicleView(v))) return true;
          if (v.status !== 'RETURNED_INSPECTING') return problem(res, 409, 'INVALID_TRANSITION', `Không có chuyển trạng thái "send-to-cleaning" từ ${v.status}`, { currentStatus: v.status }), true;
          const cmp = Object.values(db().inspections).find((i) => i.type === 'RETURN' && i.status === 'COMPARED' && db().orders[i.orderId].vehicleId === v.id);
          if (!cmp) return problem(res, 422, 'GUARD_FAILED', 'Biên bản nhận lại chưa được đối chiếu', { errors: [{ code: 'INSPECTION_NOT_COMPARED', target: 'inspection' }] }), true;
          dom.setVehicle(v, 'CLEANING', 'V07', u.id);
          return send(res, 200, vehicleView(v), { ETag: etag(v) }), true;
        }
        if (m === 'POST' && sub === '/send-to-maintenance') {          // V08 + M01
          if (checkIfMatch(req, res, v, () => vehicleView(v))) return true;
          const b = await body(); if (!b.reason || String(b.reason).trim().length < 5) return invalid(res, [{ field: 'reason', code: 'REQUIRED' }]), true;
          if (v.status !== 'RETURNED_INSPECTING') return problem(res, 409, 'INVALID_TRANSITION', `Không có chuyển trạng thái "send-to-maintenance" từ ${v.status}`, { currentStatus: v.status }), true;
          dom.setVehicle(v, 'MAINTENANCE', 'V08', u.id);
          const mo = dom.createMaintenance({ vehicle: v, reason: String(b.reason).trim(), source: 'RETURN_INSPECTION', createdBy: u.id });
          return send(res, 201, { vehicle: { id: v.id, status: v.status, etag: etag(v) }, maintenanceOrder: mo }, { ETag: etag(v), Location: `${H.BASE}/maintenance-orders/${mo.id}` }), true;
        }
        const readinessOf = () => {                                    // C2, C4, C5, C6 do máy chủ tính; C1, C3 do NVVH đánh dấu
          const open = db().incidents.filter((x) => x.vehicleId === v.id && ['RECORDED', 'VERIFIED', 'PROPOSAL'].includes(x.status));
          const flagged = db().maintenance.filter((x) => x.vehicleId === v.id && x.needsRomAttention && ['OPEN', 'IN_PROGRESS'].includes(x.status));
          const min = db().policy.ENERGY_MIN.value;
          const due = dom.maintenanceDue(v).due;                        // cờ đến hạn bảo dưỡng chưa được ROM quyết định cũng chặn C5
          return { C2: v.energyLevel >= min, C4: !open.length, C5: !flagged.length && !due, C6: !!v.docsExpireAt && v.docsExpireAt >= today(),
            detail: { energyLevel: v.energyLevel, energyMin: min, openIncidentIds: open.map((x) => x.id), flaggedMaintenanceIds: flagged.map((x) => x.id), maintenanceDue: due, docsExpireAt: v.docsExpireAt || null } };
        };
        if (m === 'GET' && sub === '/readiness-checks') return send(res, 200, { vehicleId: v.id, status: v.status, ...readinessOf() }), true;   // [PROPOSED] xem trước kết quả máy chủ tính
        if (m === 'POST' && sub === '/readiness-checks') {             // V09 / V10 / V13
          if (u.role !== 'NVVH') return problem(res, 403, 'FORBIDDEN', 'Chỉ NVVH xác nhận kiểm tra sẵn sàng'), true;
          if (checkIfMatch(req, res, v, () => vehicleView(v))) return true;
          const b = await body(); const checks = { ...(b.checks || {}) };
          if (b.confirmed !== true) return invalid(res, [{ field: 'confirmed', code: 'REQUIRED' }], 'NVVH phải xác nhận kết quả kiểm tra'), true;
          const missing = ['C1', 'C3'].filter((k) => typeof checks[k] !== 'boolean');                 // NVVH chỉ gửi C1 (vệ sinh, an toàn) và C3 (phụ kiện)
          if (missing.length) return invalid(res, missing.map((k) => ({ field: `checks.${k}`, code: 'REQUIRED' }))), true;
          const calc = readinessOf(); for (const k of ['C2', 'C4', 'C5', 'C6']) checks[k] = calc[k];       // giá trị client gửi cho C2, C4, C5, C6 bị bỏ qua
          if (v.status !== 'CLEANING') return problem(res, 409, 'INVALID_TRANSITION', `Không có chuyển trạng thái "readiness-checks" từ ${v.status}`, { currentStatus: v.status }), true;
          const failed = Object.keys(checks).filter((k) => !checks[k]).sort();
          db().readiness.push({ id: nid('KS'), vehicleId: v.id, checks, failed, by: u.id, at: now().toISOString() }); const detail = calc.detail;
          if (!failed.length) { dom.setVehicle(v, 'AVAILABLE', 'V09', u.id); return send(res, 200, { result: 'PASSED', checks, detail, vehicle: { id: v.id, status: v.status, etag: etag(v) } }, { ETag: etag(v) }), true; }
          if (failed.includes('C6')) { dom.setVehicle(v, 'OUT_OF_SERVICE', 'V13', u.id); dom.notifyRom(`Xe ${v.id} hết hạn giấy tờ, ngưng khai thác`, `/doi-xe/phuong-tien`); return send(res, 200, { result: 'FAILED_DOCUMENTS', checks, detail, failed, vehicle: { id: v.id, status: v.status, etag: etag(v) } }, { ETag: etag(v) }), true; }
          if (failed.some((k) => ['C1', 'C4', 'C5'].includes(k))) {
            dom.setVehicle(v, 'MAINTENANCE', 'V10', u.id);
            const mo = dom.createMaintenance({ vehicle: v, reason: `Kiểm tra sẵn sàng không đạt: ${failed.join(', ')}`, source: 'READINESS_CHECK', createdBy: u.id });
            return send(res, 200, { result: 'FAILED_MAINTENANCE', checks, detail, failed, vehicle: { id: v.id, status: v.status, etag: etag(v) }, maintenanceOrderId: mo.id }, { ETag: etag(v) }), true;
          }
          return problem(res, 422, 'GUARD_FAILED', 'Điều kiện sẵn sàng chưa thỏa', { checks, detail, errors: failed.map((k) => ({ code: 'READINESS_CHECK_FAILED', target: k })) }), true;
        }
      }
    }

    // ================================================================ bien ban kiem tra (phan con lai)
    if ((r = path.match(/^\/inspections\/([\w-]+)(\/[\w-]+(?:\/[\w-]+)?)?$/))) {
      const i = db().inspections[r[1]]; const sub = r[2] || '';
      const isRoot = m === 'PUT' && sub === '';
      if (!isRoot && ['', '/diff', '/void', '/dispute', '/escalate', '/confirm'].concat(sub.startsWith('/sections/') ? [sub] : []).includes(sub) && (m === 'GET' || m === 'POST' || m === 'PUT')) {
        if (!i) { if (sub === '/confirm' || m === 'POST' || m === 'GET' || m === 'PUT') return problem(res, 404, 'NOT_FOUND', 'Không có biên bản'), true; }
        const o = db().orders[i.orderId];
        if (!H.canSeeOrder(u, o)) return problem(res, 403, 'FORBIDDEN', 'Biên bản ngoài phạm vi'), true;
        const view = () => ({ id: i.id, rentalOrderId: i.orderId, type: i.type, status: i.status, version: i.version, groups: i.groups, sections: i.sections || {}, objection: i.objection || null, escalated: !!i.escalated, voidReason: i.voidReason || null, customerSignatureFileId: i.customerSignatureFileId || null });
        const diff = () => dom.diffOf(i);
        if (m === 'GET' && sub === '') return send(res, 200, view(), { ETag: etag(i) }), true;
        if (m === 'GET' && sub === '/diff') {
          if (i.type !== 'RETURN') return problem(res, 409, 'INVALID_TRANSITION', 'Chỉ biên bản nhận lại có đối chiếu'), true;
          const d = diff(); if (!d) return problem(res, 422, 'GUARD_FAILED', 'Chưa có biên bản bàn giao đã xác nhận', { errors: [{ code: 'HANDOVER_INSPECTION_MISSING', target: 'inspection' }] }), true;
          return send(res, 200, d), true;
        }
        if (m === 'PUT' && sub.startsWith('/sections/')) {              // idempotent, dung cho dong bo ngoai tuyen
          if (u.role !== 'NVVH') return problem(res, 403, 'FORBIDDEN', 'Chỉ NVVH ghi biên bản'), true;
          if (i.createdBy && i.createdBy !== u.id) return problem(res, 403, 'FORBIDDEN', 'Chỉ người lập biên bản được ghi các nhóm thông tin'), true;
          const g = sub.split('/')[2]; if (!/^[A-Z_]+$/.test(g)) return invalid(res, [{ field: 'group', code: 'INVALID_VALUE' }]), true;
          if (i.status !== 'IN_PROGRESS') return problem(res, 409, 'INVALID_TRANSITION', `Biên bản đang ở ${i.status}, không sửa được`, { currentStatus: i.status }), true;
          const b = await body(); const errs = [];
          for (const it of (b.items || [])) for (const f of (it.photoFileIds || [])) if (!db().files[f]) errs.push({ field: 'photoFileIds', code: 'UNKNOWN_FILE', value: f });
          if (errs.length) return invalid(res, errs), true;
          (i.sections ||= {})[g] = { items: b.items || [], odo: b.odo, energyLevel: b.energyLevel, photoFileIds: b.photoFileIds || [], updatedAt: now().toISOString() };
          if (!i.groups.includes(g)) i.groups.push(g);
          i.version++; return send(res, 200, view(), { ETag: etag(i) }), true;
        }
        if (m === 'POST' && sub === '/void') {                           // K06
          if (u.role !== 'NVVH') return problem(res, 403, 'FORBIDDEN', 'Chỉ NVVH hủy phiên lập biên bản'), true;
          if (checkIfMatch(req, res, i, view)) return true;
          const b = await body(); if (!b.reason || String(b.reason).trim().length < 3) return invalid(res, [{ field: 'reason', code: 'REQUIRED' }]), true;
          if (!['IN_PROGRESS', 'RECORDED'].includes(i.status)) return problem(res, 409, 'INVALID_TRANSITION', `Không có chuyển trạng thái "void" từ ${i.status}`, { currentStatus: i.status }), true;
          const from = i.status; i.status = 'VOIDED'; i.voidReason = String(b.reason).trim(); i.version++; audit('Inspection', i.id, 'K06', from, 'VOIDED', u.id);
          return send(res, 200, view(), { ETag: etag(i) }), true;
        }
        if (m === 'POST' && sub === '/dispute') {                        // K03: khach khong dong y
          if (!['NVVH', 'CUSTOMER'].includes(u.role)) return problem(res, 403, 'FORBIDDEN', 'Chỉ khách hàng hoặc NVVH ghi nhận ý kiến phản đối'), true;
          if (checkIfMatch(req, res, i, view)) return true;
          const b = await body(); if (!b.reason || String(b.reason).trim().length < 3) return invalid(res, [{ field: 'reason', code: 'REQUIRED' }]), true;
          if (i.status !== 'RECORDED') return problem(res, 409, 'INVALID_TRANSITION', `Không có chuyển trạng thái "dispute" từ ${i.status}`, { currentStatus: i.status }), true;
          i.objection = { reason: String(b.reason).trim(), by: u.id, at: now().toISOString(), count: ((i.objection || {}).count || 0) + 1 };
          i.status = 'IN_PROGRESS'; i.version++; audit('Inspection', i.id, 'K03', 'RECORDED', 'IN_PROGRESS', u.id);
          return send(res, 200, view(), { ETag: etag(i) }), true;
        }
        if (m === 'POST' && sub === '/escalate') {                       // bao quan ly khi khach van khong dong y
          if (u.role !== 'NVVH') return problem(res, 403, 'FORBIDDEN', 'Chỉ NVVH báo quản lý'), true;
          if (!['IN_PROGRESS', 'RECORDED'].includes(i.status) || !i.objection) return problem(res, 409, 'INVALID_TRANSITION', 'Chỉ báo quản lý khi khách đã phản đối biên bản', { currentStatus: i.status }), true;
          i.escalated = true; i.escalatedAt = now().toISOString(); i.version++;
          dom.notifyRom(`Biên bản ${i.id} bị khách phản đối, cần xử lý`, `/bien-ban/${i.id}`);
          return send(res, 200, view(), { ETag: etag(i) }), true;
        }
        if (m === 'POST' && sub === '/confirm' && i.type === 'RETURN') {  // K04 -> K05 -> R12 -> D05..D10
          if (u.role !== 'NVVH') return problem(res, 403, 'FORBIDDEN', 'Lệnh chạy trên thiết bị của NVVH, kèm xác nhận của khách'), true;
          if (checkIfMatch(req, res, i, view)) return true;
          const cb = await body();
          if (!cb.customerAcknowledged || !cb.customerSignatureFileId) return problem(res, 400, 'VALIDATION_ERROR', 'Cần khách đánh dấu đã xem và chữ ký của khách', { errors: [
            ...(!cb.customerAcknowledged ? [{ field: 'customerAcknowledged', code: 'REQUIRED' }] : []), ...(!cb.customerSignatureFileId ? [{ field: 'customerSignatureFileId', code: 'REQUIRED' }] : []) ] }), true;
          if (i.status !== 'RECORDED') return problem(res, 409, 'INVALID_TRANSITION', `Biên bản đang ở ${i.status}, không còn RECORDED`), true;
          const errors = [];
          if (o.status !== 'RETURNED') errors.push({ code: 'ORDER_NOT_RETURNED', target: 'rentalOrder' });
          const d0 = diff(); if (!d0) errors.push({ code: 'HANDOVER_INSPECTION_MISSING', target: 'inspection' });
          if (errors.length) return problem(res, 422, 'GUARD_FAILED', 'Return preconditions are not met', { errors }), true;
          i.customerSignatureFileId = cb.customerSignatureFileId;
          const done = dom.completeReturn(i, u.id, 'K04'); const incidentIds = done.incidentIds; d0.differences = done.differences;
          const d = dom.dep(o);
          return send(res, 200, { inspection: { id: i.id, status: i.status, etag: etag(i) }, rentalOrder: orderRef(o), deposit: d ? { id: d.id, status: d.status, debtAmount: d.debtAmount, holdbackAmount: d.holdbackAmount, refundAmount: d.refundAmount } : null, incidentIds, differences: d0.differences }), true;
        }
      }
    }

    // ================================================================ su co: NVVH xac minh (I02 -> I03)
    if (m === 'POST' && (r = path.match(/^\/incidents\/([\w-]+)\/verify$/))) {
      if (u.role !== 'NVVH') return problem(res, 403, 'FORBIDDEN', 'Chỉ NVVH xác minh sự cố'), true;
      const i = db().incidents.find((x) => x.id === r[1]); if (!i) return problem(res, 404, 'NOT_FOUND', 'Không có sự cố'), true;
      if (!dom.canSeeIncident(u, i)) return problem(res, 403, 'FORBIDDEN', `Sự cố ${i.id} thuộc chi nhánh ngoài phạm vi`), true;
      if (checkIfMatch(req, res, i, () => dom.incidentView(u, i))) return true;
      const b = await body(); const errs = [];
      if (typeof b.findings !== 'string' || b.findings.trim().length < 5) errs.push({ field: 'findings', code: b.findings ? 'TOO_SHORT' : 'REQUIRED' });
      if (b.type !== undefined && !dom.TYPE_RULES[b.type]) errs.push({ field: 'type', code: 'INVALID_VALUE' });
      for (const f of (b.photoFileIds || [])) if (!db().files[f]) errs.push({ field: 'photoFileIds', code: 'UNKNOWN_FILE', value: f });
      if (errs.length) return invalid(res, errs), true;
      if (i.status !== 'RECORDED') return problem(res, 409, 'INVALID_TRANSITION', `Không có chuyển trạng thái "verify" từ ${i.status}`, { currentStatus: i.status }), true;
      if (b.type) i.type = b.type;
      i.verification = { findings: b.findings.trim(), photoFileIds: b.photoFileIds || [], by: u.id, at: now().toISOString() };
      i.photoFileIds = [...i.photoFileIds, ...(b.photoFileIds || [])];
      i.status = 'VERIFIED'; i.version++; audit('Incident', i.id, 'I02', 'RECORDED', 'VERIFIED', u.id);
      i.proposal = dom.proposalFor(i); i.status = 'PROPOSAL'; i.version++; audit('Incident', i.id, 'I03', 'VERIFIED', 'PROPOSAL', 'SYSTEM (RP-01)');
      dom.notifyRom(`Sự cố ${i.id} chờ duyệt phương án`, `/su-co/${i.id}`);
      return send(res, 200, dom.incidentView(u, i), { ETag: etag(i) }), true;
    }
    if (m === 'GET' && (r = path.match(/^\/incidents\/([\w-]+)\/proposal$/))) {
      if (!['NVVH', 'ROM'].includes(u.role)) return problem(res, 403, 'FORBIDDEN', 'Chỉ NVVH và ROM xem đề xuất'), true;
      const i = db().incidents.find((x) => x.id === r[1]); if (!i) return problem(res, 404, 'NOT_FOUND', 'Không có sự cố'), true;
      if (!dom.canSeeIncident(u, i)) return problem(res, 403, 'FORBIDDEN', 'Sự cố ngoài phạm vi'), true;
      if (!i.proposal) return problem(res, 404, 'NOT_FOUND', 'Sự cố chưa có đề xuất'), true;
      return send(res, 200, i.proposal), true;
    }

    // ================================================================ phan cong
    if (m === 'GET' && path === '/assignments') {
      if (!['NVVH', 'ROM'].includes(u.role)) return problem(res, 403, 'FORBIDDEN', 'Chỉ NVVH và ROM xem phân công'), true;
      const q = url.searchParams; const st = (q.get('status') || '').split(',').filter(Boolean);
      const list = db().assignments.filter((a) => (u.role === 'ROM' ? inBranch(u, a.branchId) : a.assigneeId === u.id) && (!st.length || st.includes(a.status))
        && (!q.get('assigneeId') || a.assigneeId === q.get('assigneeId'))).sort((a, b) => b.id.localeCompare(a.id));
      return paged(res, list, url), true;
    }
    if (m === 'POST' && (r = path.match(/^\/assignments\/([\w-]+)\/complete$/))) {
      const a = db().assignments.find((x) => x.id === r[1]); if (!a) return problem(res, 404, 'NOT_FOUND', 'Không có phân công'), true;
      if (u.role !== 'NVVH' || a.assigneeId !== u.id) return problem(res, 403, 'FORBIDDEN', 'Chỉ người được phân công hoàn tất'), true;
      if (a.kind !== 'INCIDENT_ACTION') return problem(res, 422, 'GUARD_FAILED', 'Loại phân công này hoàn tất qua lệnh nghiệp vụ riêng', { errors: [{ code: 'WRONG_KIND', target: a.kind }] }), true;
      if (a.status !== 'OPEN') return problem(res, 409, 'INVALID_TRANSITION', `Phân công đang ở ${a.status}`, { currentStatus: a.status }), true;
      const b = await body(); a.status = 'DONE'; a.completedAt = now().toISOString(); a.note = b.note || null;
      return send(res, 200, a), true;
    }

    // ================================================================ ban giao ca (H01 den H07)
    if (path === '/shift-handovers' || /^\/shift-handovers\/[\w-]+(\/[\w-]+)?$/.test(path)) {
      if (!['NVVH', 'ROM'].includes(u.role)) return problem(res, 403, 'FORBIDDEN', 'Chỉ NVVH và ROM thao tác bàn giao ca'), true;
      if (m === 'POST' && path === '/shift-handovers') {
        if (u.role !== 'NVVH') return problem(res, 403, 'FORBIDDEN', 'Chỉ NVVH lập bàn giao ca'), true;
        const b = await body(); const branchId = u.branches[0];
        const open = handovers().find((h) => h.branchId === branchId && h.submittedBy === u.id && ['DRAFT', 'SUBMITTED'].includes(h.status));
        if (open) return problem(res, 409, 'INVALID_TRANSITION', `Đã có bàn giao ${open.id} đang mở`, { currentStatus: open.status, existingId: open.id }), true;
        const h = { id: nid('BG'), branchId, submittedBy: u.id, status: 'DRAFT', version: 1, notes: b.notes || '', summary: handoverSummary(u, branchId), createdAt: now().toISOString(), discrepancies: [], submittedAt: null, deadlineAt: null };
        db().handovers[h.id] = h; audit('ShiftHandover', h.id, 'H01', null, 'DRAFT', u.id);
        return send(res, 201, handoverView(h), { ETag: etag(h), Location: `${H.BASE}/shift-handovers/${h.id}` }), true;
      }
      if (m === 'GET' && path === '/shift-handovers') {
        const q = url.searchParams; const st = (q.get('status') || '').split(',').filter(Boolean);
        if (q.get('date') && !/^\d{4}-\d{2}-\d{2}$/.test(q.get('date'))) return invalid(res, [{ field: 'date', code: 'INVALID_FORMAT' }]), true;
        let list = handovers().filter((h) => inBranch(u, h.branchId) && (!q.get('branchId') || h.branchId === q.get('branchId')) && (!st.length || st.includes(h.status))
          && (!q.get('date') || vnDate(h.submittedAt || h.createdAt) === q.get('date')));
        if (q.get('scope') === 'current') list = list.filter((h) => ['DRAFT', 'SUBMITTED', 'DISCREPANCY', 'ESCALATED'].includes(h.status));
        return paged(res, list.sort((a, b) => b.id.localeCompare(a.id)), url, handoverView), true;
      }
      if ((r = path.match(/^\/shift-handovers\/([\w-]+)(?:\/([\w-]+))?$/))) {
        const h = db().handovers[r[1]]; const act = r[2] || '';
        if (!h) return problem(res, 404, 'NOT_FOUND', 'Không có bàn giao'), true;
        if (!inBranch(u, h.branchId)) return problem(res, 403, 'FORBIDDEN', 'Ngoài phạm vi chi nhánh'), true;
        if (m === 'GET' && act === '') return send(res, 200, handoverView(h), { ETag: etag(h) }), true;
        const wrongState = (need) => problem(res, 409, 'INVALID_TRANSITION', `Không có chuyển trạng thái "${act || 'sửa'}" từ ${h.status}`, { currentStatus: h.status, requiredStatus: need });
        if (m === 'PATCH' && act === '') {
          if (u.id !== h.submittedBy) return problem(res, 403, 'FORBIDDEN', 'Chỉ người lập bàn giao sửa ghi chú'), true;
          if (checkIfMatch(req, res, h, () => handoverView(h))) return true;
          if (h.status !== 'DRAFT') return wrongState('DRAFT'), true;
          const b = await body(); const errs = [];
          if (b.notes === undefined && b.cashInDrawer === undefined) errs.push({ field: 'notes', code: 'REQUIRED' });
          if (b.notes !== undefined && (typeof b.notes !== 'string' || b.notes.length > 2000)) errs.push({ field: 'notes', code: typeof b.notes === 'string' ? 'TOO_LONG' : 'INVALID_VALUE' });
          if (b.cashInDrawer !== undefined && !(Number.isInteger(b.cashInDrawer) && b.cashInDrawer >= 0)) errs.push({ field: 'cashInDrawer', code: 'INVALID_VALUE' });
          if (errs.length) return invalid(res, errs), true;
          if (b.notes !== undefined) h.notes = b.notes;
          if (b.cashInDrawer !== undefined) h.cashInDrawer = b.cashInDrawer;                // tiền mặt NVVH đếm trong két; summary.cashCollected là số máy chủ tổng hợp
          h.version++; return send(res, 200, handoverView(h), { ETag: etag(h) }), true;
        }
        if (m === 'POST' && act === 'submit') {                          // H02
          if (u.id !== h.submittedBy) return problem(res, 403, 'FORBIDDEN', 'Chỉ NVVH ca trước gửi bàn giao'), true;
          if (checkIfMatch(req, res, h, () => handoverView(h))) return true;
          if (h.status !== 'DRAFT') return wrongState('DRAFT'), true;
          h.status = 'SUBMITTED'; h.submittedAt = now().toISOString(); h.deadlineAt = iso(now().getTime() + db().policy.T.value * 60e3); h.version++;
          audit('ShiftHandover', h.id, 'H02', 'DRAFT', 'SUBMITTED', u.id);
          dom.notifyBranch(h.branchId, `Có bàn giao ca ${h.id} cần tiếp nhận`, `/ca/tiep-nhan/${h.id}`);
          return send(res, 200, handoverView(h), { ETag: etag(h) }), true;
        }
        if (m === 'POST' && ['acknowledge', 'discrepancies'].includes(act)) {   // H03, H04
          if (u.role !== 'NVVH') return problem(res, 403, 'FORBIDDEN', 'Chỉ NVVH ca sau tiếp nhận'), true;
          if (h.submittedBy === u.id) return problem(res, 403, 'FORBIDDEN', 'Người tiếp nhận ca không được là người đã gửi bàn giao (BR-S14)'), true;
          if (checkIfMatch(req, res, h, () => handoverView(h))) return true;
          if (h.status !== 'SUBMITTED') return wrongState('SUBMITTED'), true;
          if (act === 'acknowledge') { h.status = 'ACKNOWLEDGED'; h.ackBy = u.id; h.version++; audit('ShiftHandover', h.id, 'H03', 'SUBMITTED', 'ACKNOWLEDGED', u.id); return send(res, 200, handoverView(h), { ETag: etag(h) }), true; }
          const b = await body(); const items = Array.isArray(b.items) ? b.items : [];
          const errs = []; items.forEach((x, k) => { if (!['CASH', 'KEYS', 'VEHICLE', 'OTHER'].includes(x.type)) errs.push({ field: `items[${k}].type`, code: 'INVALID_VALUE' }); if (x.countedValue !== undefined && !(Number.isInteger(x.countedValue) && x.countedValue >= 0)) errs.push({ field: `items[${k}].countedValue`, code: 'INVALID_VALUE' }); if (x.photoFileIds !== undefined && (!Array.isArray(x.photoFileIds) || x.photoFileIds.length > 6 || x.photoFileIds.some((f) => !db().files[f]))) errs.push({ field: `items[${k}].photoFileIds`, code: 'INVALID_VALUE' }); if (!x.description || String(x.description).length < 3) errs.push({ field: `items[${k}].description`, code: 'REQUIRED' }); });
          if (!items.length) errs.push({ field: 'items', code: 'REQUIRED' });
          if (errs.length) return invalid(res, errs), true;
          h.discrepancies = items; h.reportedBy = u.id; h.status = 'DISCREPANCY'; h.version++; audit('ShiftHandover', h.id, 'H04', 'SUBMITTED', 'DISCREPANCY', u.id);
          dom.notifyRom(`Bàn giao ca ${h.id} có chênh lệch`, `/ca/${h.id}`);
          return send(res, 200, handoverView(h), { ETag: etag(h) }), true;
        }
        if (m === 'POST' && act === 'resolve') {                         // H06, H07
          if (u.role !== 'ROM') return problem(res, 403, 'FORBIDDEN', 'Chỉ ROM giải quyết bàn giao ca'), true;
          if (checkIfMatch(req, res, h, () => handoverView(h))) return true;
          if (!['DISCREPANCY', 'ESCALATED'].includes(h.status)) return wrongState('DISCREPANCY hoặc ESCALATED'), true;
          const b = await body(); const errs = [];
          if (typeof b.resolution !== 'string' || b.resolution.trim().length < 3) errs.push({ field: 'resolution', code: 'REQUIRED' });
          if (h.status === 'ESCALATED') {
            const target = b.assigneeId ? dom.userById(b.assigneeId) : null;
            if (!b.selfAcknowledge && !(target && H.hasRole(target, 'NVVH') && target.branches.includes(h.branchId) && target.id !== h.submittedBy)) errs.push({ field: 'assigneeId', code: b.assigneeId ? 'NOT_ELIGIBLE' : 'REQUIRED' });
          }
          if (errs.length) return invalid(res, errs), true;
          const from = h.status;
          h.resolution = b.resolution.trim(); h.responsiblePersonId = b.responsiblePersonId || null; h.assigneeId = b.assigneeId || null; h.resolvedBy = u.id; h.status = 'RESOLVED'; h.version++;
          audit('ShiftHandover', h.id, from === 'DISCREPANCY' ? 'H06' : 'H07', from, 'RESOLVED', u.id);
          return send(res, 200, handoverView(h), { ETag: etag(h) }), true;
        }
      }
    }

    // ================================================================ lenh bao duong cho NVVH
    const moOut = (mo) => ({ ...mo, ...vehicleRef(mo.vehicleId), vehicleStatus: db().vehicles[mo.vehicleId]?.status, createdByName: actorName(mo.createdBy),
      ...(mo.romDecision && { romDecision: { ...mo.romDecision, byName: (dom.userById(mo.romDecision.by) || {}).name || null } }) });
    if (m === 'GET' && path === '/maintenance-orders') {
      if (!['NVVH', 'ROM'].includes(u.role)) return problem(res, 403, 'FORBIDDEN', 'Chỉ NVVH và ROM xem lệnh bảo dưỡng'), true;
      const q = url.searchParams; const st = (q.get('status') || '').split(',').filter(Boolean);
      const list = db().maintenance.filter((x) => inBranch(u, x.branchId) && (!q.get('branchId') || x.branchId === q.get('branchId')) && (!st.length || st.includes(x.status))
        && (!q.get('assigneeId') || x.assigneeId === q.get('assigneeId')) && (!q.get('vehicleId') || x.vehicleId === q.get('vehicleId'))).sort((a, b) => b.id.localeCompare(a.id));
      return paged(res, list, url, moOut), true;
    }
    if ((r = path.match(/^\/maintenance-orders\/([\w-]+)(?:\/([\w-]+))?$/)) && (m === 'GET' || ['start', 'send-to-garage', 'complete'].includes(r[2]))) {
      if (!['NVVH', 'ROM'].includes(u.role)) return problem(res, 403, 'FORBIDDEN', 'Chỉ NVVH và ROM thao tác lệnh bảo dưỡng'), true;
      const mo = db().maintenance.find((x) => x.id === r[1]); if (!mo) return problem(res, 404, 'NOT_FOUND', 'Không có lệnh bảo dưỡng'), true;
      if (!inBranch(u, mo.branchId)) return problem(res, 403, 'FORBIDDEN', 'Lệnh thuộc chi nhánh ngoài phạm vi'), true;
      const act = r[2]; const v = db().vehicles[mo.vehicleId];
      if (m === 'GET') return send(res, 200, moOut(mo), { ETag: etag(mo) }), true;
      if (u.role !== 'NVVH') return problem(res, 403, 'FORBIDDEN', 'Chỉ NVVH thực hiện lệnh này'), true;
      if (checkIfMatch(req, res, mo, () => mo)) return true;
      const b = await body(); const wrong = (need) => problem(res, 409, 'INVALID_TRANSITION', `Không có chuyển trạng thái "${act}" từ ${mo.status}`, { currentStatus: mo.status, requiredStatus: need });
      const activate = () => {
        if (mo.needsRomAttention) {
          problem(res, 422, 'GUARD_FAILED', 'Chờ quản lý quyết định tiếp tục sửa', { errors: [{ code: 'CONSECUTIVE_DECISION_REQUIRED', target: 'maintenanceOrder' }] });
          return false;
        }
        if (mo.status !== 'OPEN') return true;
        if (!['AVAILABLE', 'MAINTENANCE'].includes(v.status)) {
          problem(res, 409, 'INVALID_TRANSITION', 'Xe chưa thể bảo dưỡng');
          return false;
        }
        const start = now().getTime();
        if (Date.parse(mo.scheduledStartAt) > start) {
          if (db().holds.some((h) => h.active && h.vehicleId === v.id && h.maintenanceOrderId !== mo.id && h.from < start + 86400e3 && h.to > start)) {
            problem(res, 409, 'SCHEDULE_CONFLICT', 'Xe có lịch khác');
            return false;
          }
          dom.releaseMaintenance(mo);
          dom.holdMaintenance(mo, start);
        }
        if (v.status === 'AVAILABLE') dom.setVehicle(v, 'MAINTENANCE', 'V11', u.id);
        return true;
      };
      if (act === 'start') {                                              // M02
        if (mo.status !== 'OPEN') return wrong('OPEN'), true;
        if (mo.assigneeId !== u.id) return problem(res, 422, 'GUARD_FAILED', 'ROM chưa phân công lệnh cho nhân viên này', { errors: [{ code: 'NOT_ASSIGNED', target: 'maintenanceOrder' }] }), true;
        if (!activate()) return true;
        mo.status = 'IN_PROGRESS'; mo.startedAt = now().toISOString(); mo.version++; audit('MaintenanceOrder', mo.id, 'M02', 'OPEN', 'IN_PROGRESS', u.id);
        return send(res, 200, mo, { ETag: etag(mo) }), true;
      }
      if (act === 'send-to-garage') {                                     // M03, M04
        if (!['OPEN', 'IN_PROGRESS'].includes(mo.status)) return wrong('OPEN hoặc IN_PROGRESS'), true;
        const errs = [];
        for (const field of ['garageName', 'garageContact']) {
          if (typeof b[field] !== 'string' || !b[field].trim()) errs.push({ field, code: 'REQUIRED' });
          else if (b[field].length > 150) errs.push({ field, code: 'TOO_LONG' });
        }
        if (!Array.isArray(b.handoverPhotoFileIds) || !b.handoverPhotoFileIds.length) errs.push({ field: 'handoverPhotoFileIds', code: 'REQUIRED' });
        if (errs.length) return invalid(res, errs), true;
        if (mo.status === 'IN_PROGRESS') { const rom = b.romApprovedBy ? dom.userById(b.romApprovedBy) : null; if (!rom || !H.hasRole(rom, 'ROM') || rom.id === u.id) return problem(res, 422, 'GUARD_FAILED', 'Cần ROM khác người thực hiện đồng ý chuyển garage (BR-S14)', { errors: [{ code: 'ROM_APPROVAL_REQUIRED', target: 'romApprovedBy' }] }), true; }
        if (!activate()) return true;
        const from = mo.status; mo.status = 'AT_GARAGE'; mo.garageName = b.garageName.trim(); mo.garageContact = b.garageContact.trim(); mo.handoverPhotoFileIds = b.handoverPhotoFileIds; mo.version++;
        audit('MaintenanceOrder', mo.id, from === 'OPEN' ? 'M03' : 'M04', from, 'AT_GARAGE', u.id);
        return send(res, 200, mo, { ETag: etag(mo) }), true;
      }
      if (!['IN_PROGRESS', 'AT_GARAGE'].includes(mo.status)) return wrong('IN_PROGRESS hoặc AT_GARAGE'), true;  // complete: M05, M06
      const errs = [];
      if (typeof b.result !== 'string' || b.result.trim().length < 3) errs.push({ field: 'result', code: 'REQUIRED' });
      if (mo.status === 'AT_GARAGE' && (!Array.isArray(b.receiptPhotoFileIds) || !b.receiptPhotoFileIds.length)) errs.push({ field: 'receiptPhotoFileIds', code: 'REQUIRED' });
      if (b.actualCost !== undefined && !(Number.isInteger(b.actualCost) && b.actualCost >= 0)) errs.push({ field: 'actualCost', code: 'INVALID_VALUE' });
      if (b.odo === undefined) errs.push({ field: 'odo', code: 'REQUIRED' });
      else if (!Number.isInteger(b.odo) || b.odo < 0 || b.odo > 2_000_000_000) errs.push({ field: 'odo', code: 'INVALID_VALUE' });
      else if (v && b.odo < v.odo) errs.push({ field: 'odo', code: 'LESS_THAN_PREVIOUS' });
      if (errs.length) return invalid(res, errs), true;
      if (b.actualCost !== undefined) mo.actualCost = b.actualCost;
      mo.odo = b.odo;
      if (v) v.lastServiceOdo = v.odo = b.odo;
      dom.releaseMaintenance(mo);
      const from = mo.status; mo.status = 'COMPLETED'; mo.result = b.result.trim(); mo.receiptPhotoFileIds = b.receiptPhotoFileIds || []; mo.completedAt = now().toISOString(); mo.version++;
      audit('MaintenanceOrder', mo.id, from === 'IN_PROGRESS' ? 'M05' : 'M06', from, 'COMPLETED', u.id);
      if (v && v.status === 'MAINTENANCE') dom.setVehicle(v, 'CLEANING', 'V12', u.id);
      return send(res, 200, { maintenanceOrder: mo, vehicle: v ? { id: v.id, status: v.status, etag: etag(v) } : null }, { ETag: etag(mo) }), true;
    }

    // ================================================================ chon nguoi (quan ly dong y, nguoi tiep nhan ca)  [PROPOSED]
    if (m === 'GET' && path === '/assignable-users') {
      if (!['NVVH', 'ROM'].includes(u.role)) return problem(res, 403, 'FORBIDDEN', 'Chỉ NVVH và ROM'), true;
      const role = url.searchParams.get('role'); const branchId = url.searchParams.get('branchId') || (u.branches || [])[0];
      if (!['ROM', 'NVVH'].includes(role)) return invalid(res, [{ field: 'role', code: role ? 'INVALID_VALUE' : 'REQUIRED' }]), true;
      if (!inBranch(u, branchId)) return problem(res, 403, 'FORBIDDEN', 'Ngoài phạm vi chi nhánh'), true;
      const items = Object.values(H.USERS).filter((x) => H.hasRole(x, role) && x.id !== u.id && (role === 'ROM' || (x.branches || []).includes(branchId)) && !((db().accounts[x.id] || {}).locked))
        .map((x) => ({ id: x.id, staffCode: x.staffCode || x.id, name: x.name }));
      return send(res, 200, { role, branchId, items }), true;
    }

    // ================================================================ viec trong ngay (TN-00, TN-01)
    if (m === 'GET' && path === '/work-queue') {
      if (u.role !== 'NVVH') return problem(res, 403, 'FORBIDDEN', 'Chỉ NVVH'), true;
      const mine = Object.values(db().orders).filter((o) => H.canSeeOrder(u, o));
      const nameOf = (id) => (dom.userById(id) || {}).name || null;
      const pick = (f) => mine.filter(f).map((o) => ({ rentalOrderId: o.id, status: o.status, pickupAt: o.pickupAt, returnAt: o.returnAt, vehicleId: o.vehicleId, ...vehicleRef(o.vehicleId), customerName: nameOf(o.customerId) }));
      return send(res, 200, { date: today(), branchIds: u.branches,
        pickups: pick((o) => o.status === 'CONFIRMED'), returns: pick((o) => o.status === 'IN_PROGRESS' || o.status === 'RETURNED'), overdue: pick((o) => o.status === 'OVERDUE'),
        readinessChecks: Object.values(db().vehicles).filter((v) => u.branches.includes(v.branchId) && v.status === 'CLEANING').map((v) => ({ vehicleId: v.id, status: v.status, ...vehicleRef(v.id) })),
        incidentsToVerify: db().incidents.filter((i) => u.branches.includes(i.branchId) && i.status === 'RECORDED').map((i) => ({ incidentId: i.id, type: i.type, verifyDeadlineAt: i.verifyDeadlineAt, createdAt: i.createdAt, description: i.description, reportedByName: actorName(i.reportedBy), ...vehicleRef(i.vehicleId),
          customerName: i.rentalOrderId && db().orders[i.rentalOrderId] ? nameOf(db().orders[i.rentalOrderId].customerId) : null })),
        maintenanceOrders: db().maintenance.filter((x) => u.branches.includes(x.branchId) && ['OPEN', 'IN_PROGRESS'].includes(x.status) && (!x.assigneeId || x.assigneeId === u.id)).map((x) => ({ maintenanceOrderId: x.id, status: x.status, vehicleId: x.vehicleId, assignedToMe: x.assigneeId === u.id, reason: x.reason, createdAt: x.createdAt, createdByName: actorName(x.createdBy), ...vehicleRef(x.vehicleId) })),
        incidentActions: db().assignments.filter((a) => a.assigneeId === u.id && a.status === 'OPEN').map((a) => { const i = db().incidents.find((x) => x.id === a.incidentId); return { assignmentId: a.id, incidentId: a.incidentId, description: i ? i.description : null, ...vehicleRef(i && i.vehicleId) }; }) }), true;
    }
    return false;
  };
};

const CLEAN_ITEMS = [
  { code: 'INTERIOR_CLEANED', label: 'Vệ sinh nội thất' },
  { code: 'EXTERIOR_WASHED', label: 'Rửa ngoại thất' },
  { code: 'TRASH_REMOVED', label: 'Dọn rác, vật dụng của khách' },
  { code: 'LOST_ITEMS_CHECKED', label: 'Kiểm tra đồ khách bỏ quên' },
];
