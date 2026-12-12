// VehicleOps mock API -- endpoint cho man khach (gia han, dong thoi gian, danh gia, coc, khau tru, su co)
// va cac lenh su co dung chung. Moi ham tra true neu da xu ly yeu cau.
'use strict';

module.exports = (H) => {
  const { dom, send, problem, invalid, readBody, checkIfMatch, etag, nid, notify, audit, now, canSeeOrder } = H;
  const db = () => H.db;
  const page = (url) => ({ n: Math.max(1, Number(url.searchParams.get('page') || 1)), size: Math.min(100, Math.max(1, Number(url.searchParams.get('pageSize') || 20))) });
  const paged = (res, list, url, map = (x) => x) => { const { n, size } = page(url); return send(res, 200, { items: list.slice((n - 1) * size, n * size).map(map), meta: { total: list.length, page: n, pageSize: size } }); };
  const MAX_PHOTOS = 6;   // [PROPOSED] số ảnh tối đa mỗi lần gửi sự cố hoặc khiếu nại
  const photoErrors = (ids) => [...((ids || []).length > MAX_PHOTOS ? [{ field: 'photoFileIds', code: 'TOO_MANY', max: MAX_PHOTOS }] : []), ...(ids || []).filter((f) => !db().files[f]).map((f) => ({ field: 'photoFileIds', code: 'UNKNOWN_FILE', value: f }))];

  // Gia han (R08): chay qua hang doi giu lich cua mau xe, tra 202 va theo doi qua /reservation-requests/{id}
  function processExtend(rec, orderId, newReturnAt) {
    rec.status = 'PROCESSING';
    const o = db().orders[orderId]; const v = db().vehicles[o.vehicleId];
    const reject = (reason, extra = {}) => { rec.status = 'REJECTED'; rec.result = { reason, ...extra }; };
    if (o.status !== 'IN_PROGRESS') return reject('ORDER_NOT_EXTENDABLE', { currentStatus: o.status });
    if (v.docsExpireAt && new Date(`${v.docsExpireAt}T23:59:59+07:00`) < newReturnAt) return reject('VEHICLE_DOCUMENT_EXPIRES', { docsExpireAt: v.docsExpireAt });
    const own = db().holds.find((h) => h.orderId === o.id && h.active);
    const to = newReturnAt.getTime() + H.BUFFER_H * 3600e3;
    const conflicts = db().holds.filter((h) => h.active && h.vehicleId === v.id && h.orderId !== o.id && h.from < to && (own ? own.to : new Date(o.returnAt).getTime()) < h.to);
    if (conflicts.length) {
      const maxMs = Math.min(...conflicts.map((h) => h.from)) - H.BUFFER_H * 3600e3;
      return reject('SCHEDULE_CONFLICT', { maxReturnAt: maxMs > new Date(o.returnAt).getTime() ? new Date(maxMs).toISOString() : null });
    }
    const amount = H.rentalCharge(newReturnAt - new Date(o.returnAt), o.priceSnapshot).amount;
    (o.extensions = o.extensions || []).push({ id: H.nid('GH'), oldReturnAt: o.returnAt, newReturnAt: newReturnAt.toISOString(), amount, createdAt: H.now().toISOString() });
    o.returnAt = newReturnAt.toISOString(); o.extensionCount = (o.extensionCount || 0) + 1;
    if (own) own.to = to;
    o.version++; audit('RentalOrder', o.id, 'R08', 'IN_PROGRESS', 'IN_PROGRESS', rec.actor.id);
    notify(o.customerId, `Đơn ${o.id} được gia hạn đến ${o.returnAt}`, `/don/${o.id}`);
    rec.status = 'SUCCEEDED'; rec.result = { rentalOrderId: o.id, orderStatus: o.status, newReturnAt: o.returnAt, extensionAmount: amount };
  }

  return async function customerRoutes({ req, res, u, m, path, url }) {
    if (!u) return false;
    let r;

    // ---- POST /rental-orders/{id}/extend
    if (m === 'POST' && (r = path.match(/^\/rental-orders\/([\w-]+)\/extend$/))) {
      if (!['CUSTOMER', 'NVVH'].includes(u.role)) return problem(res, 403, 'FORBIDDEN', 'Chỉ khách hàng và NVVH gia hạn đơn'), true;
      const o = db().orders[r[1]]; if (!o) return problem(res, 404, 'NOT_FOUND', 'Không có đơn'), true;
      if (!canSeeOrder(u, o)) return problem(res, 403, 'FORBIDDEN', `Đơn ${o.id} ngoài phạm vi`), true;
      const key = req.headers['idempotency-key'];
      if (u.role === 'NVVH' && !key) return invalid(res, [{ field: 'Idempotency-Key', code: 'REQUIRED' }], 'Lệnh của Tác nghiệp phải gửi Idempotency-Key'), true;
      const b = await readBody(req) || {}; const nr = new Date(b.returnAt);
      if (isNaN(nr)) return invalid(res, [{ field: 'returnAt', code: b.returnAt ? 'INVALID_DATE' : 'REQUIRED' }]), true;
      const fp = JSON.stringify([u.id, o.id, b]);
      if (key && db().idemOps[key]) {
        const prev = db().idemOps[key];
        if (prev.fp !== fp) return problem(res, 422, 'IDEMPOTENCY_KEY_REUSED', 'Cùng Idempotency-Key nhưng nội dung khác'), true;
        return send(res, 202, prev.body, { Location: `${H.BASE}/reservation-requests/${prev.body.requestId}`, 'Retry-After': '1', 'Idempotent-Replayed': 'true' }), true;
      }
      if (o.status === 'OVERDUE') return problem(res, 422, 'GUARD_FAILED', 'Đơn đã quá hạn, không gia hạn trực tuyến', { errors: [{ code: 'ORDER_OVERDUE', target: 'rentalOrder' }] }), true;
      if (o.status !== 'IN_PROGRESS') return problem(res, 409, 'INVALID_TRANSITION', `Không có chuyển trạng thái "extend" từ ${o.status}`, { currentStatus: o.status }), true;
      if (nr <= new Date(o.returnAt)) return invalid(res, [{ field: 'returnAt', code: 'BEFORE_CURRENT_RETURN' }]), true;
      const rec = { id: nid('REQ'), status: 'QUEUED', body: b, actor: u, createdAt: now().toISOString() };
      db().requests[rec.id] = rec;
      H.enqueue(o.modelId, () => processExtend(rec, o.id, nr));
      const body = { requestId: rec.id, status: 'QUEUED' };
      if (key) db().idemOps[key] = { fp, body };
      return send(res, 202, body, { Location: `${H.BASE}/reservation-requests/${rec.id}`, 'Retry-After': '1' }), true;
    }

    // ---- GET /rental-orders/{id}/timeline, /deposit
    if (m === 'GET' && (r = path.match(/^\/rental-orders\/([\w-]+)\/(timeline|deposit)$/))) {
      const o = db().orders[r[1]]; if (!o) return problem(res, 404, 'NOT_FOUND', 'Không có đơn'), true;
      if (!['CUSTOMER', 'NVVH', 'ROM'].includes(u.role)) return problem(res, 403, 'FORBIDDEN', 'Vai trò không xem được'), true;
      if (!canSeeOrder(u, o)) return problem(res, 403, 'FORBIDDEN', `Đơn ${o.id} thuộc chi nhánh hoặc khách hàng ngoài phạm vi của ${u.id}`), true;
      if (r[2] === 'timeline') return send(res, 200, { rentalOrderId: o.id, items: dom.timelineFor(u, o) }), true;
      const d = dom.dep(o);
      return send(res, 200, { rentalOrderId: o.id, deposit: d ? H.orderView(o).deposit : null,
        deductions: db().deductions.filter((x) => x.orderId === o.id).map((x) => ({ id: x.id, kind: x.kind, incidentId: x.incidentId, reason: x.reason, amount: x.amount, status: x.status, createdAt: x.createdAt })),
        refunds: db().refunds.filter((x) => x.orderId === o.id).map((x) => ({ id: x.id, amount: x.amount, reason: x.reason, channel: x.channel, status: x.status })),
        lateFee: o.lateFee || 0 }, d ? { ETag: etag(d) } : {}), true;
    }

    // ---- POST /rental-orders/{id}/reviews
    if (m === 'POST' && (r = path.match(/^\/rental-orders\/([\w-]+)\/reviews$/))) {
      if (u.role !== 'CUSTOMER') return problem(res, 403, 'FORBIDDEN', 'Chỉ khách hàng đánh giá'), true;
      const o = db().orders[r[1]]; if (!o) return problem(res, 404, 'NOT_FOUND', 'Không có đơn'), true;
      if (!canSeeOrder(u, o)) return problem(res, 403, 'FORBIDDEN', `Đơn ${o.id} không thuộc ${u.id}`), true;
      const b = await readBody(req) || {}; const errs = []; const star = (v) => Number.isInteger(v) && v >= 1 && v <= 5;
      if (!star(b.rating)) errs.push({ field: 'rating', code: b.rating === undefined ? 'REQUIRED' : 'OUT_OF_RANGE' });
      for (const k of ['vehicle', 'staff', 'overall']) if (b.ratings && b.ratings[k] !== undefined && !star(b.ratings[k])) errs.push({ field: `ratings.${k}`, code: 'OUT_OF_RANGE' });
      for (const k of ['vehicle', 'staff', 'overall']) if (b.comments && typeof b.comments[k] === 'string' && b.comments[k].length > 1000) errs.push({ field: `comments.${k}`, code: 'TOO_LONG' });
      if (errs.length) return invalid(res, errs), true;
      if (!['OPERATIONALLY_CLOSED', 'SETTLED'].includes(o.status)) return problem(res, 422, 'GUARD_FAILED', 'Chỉ đánh giá khi đơn đã đóng vận hành hoặc tất toán', { errors: [{ code: 'ORDER_NOT_RETURNED', target: 'rentalOrder' }] }), true;
      if (o.reviewId) return problem(res, 409, 'ALREADY_REVIEWED', 'Đơn đã được đánh giá'), true;
      const rv = { id: nid('DG'), orderId: o.id, customerId: u.id, branchId: o.returnBranchId, rating: b.rating, ratings: b.ratings || {}, comments: b.comments || {}, createdAt: now().toISOString() };
      db().reviews.push(rv); o.reviewId = rv.id; o.version++;
      return send(res, 201, rv), true;
    }

    // ---- GET /me/deductions
    if (m === 'GET' && path === '/me/deductions') {
      if (u.role !== 'CUSTOMER') return problem(res, 403, 'FORBIDDEN', 'Chỉ khách hàng'), true;
      const mine = db().deductions.filter((x) => x.customerId === u.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const debt = Object.values(db().orders).filter((o) => o.customerId === u.id).reduce((s, o) => s + ((dom.dep(o) && dom.dep(o).debtAmount) || 0), 0);
      return send(res, 200, { items: mine.map((x) => ({ id: x.id, orderId: x.orderId, incidentId: x.incidentId, kind: x.kind, reason: x.reason, amount: x.amount, status: x.status, createdAt: x.createdAt })),
        meta: { total: mine.length, outstandingDebt: debt } }), true;
    }

    // ---- Su co: tao, danh sach, chi tiet (khach va NVVH); xac minh va quyet dinh o extra-ops, extra-admin
    if (m === 'POST' && path === '/incidents') {
      if (!['CUSTOMER', 'NVVH'].includes(u.role)) return problem(res, 403, 'FORBIDDEN', 'Chỉ khách hàng và NVVH ghi nhận sự cố'), true;
      const key = req.headers['idempotency-key'];
      if (!key) return invalid(res, [{ field: 'Idempotency-Key', code: 'REQUIRED' }], 'Lệnh ghi nhận sự cố phải gửi Idempotency-Key'), true;
      const b = await readBody(req) || {}; const errs = [];
      if (typeof b.description !== 'string' || b.description.trim().length < 5) errs.push({ field: 'description', code: 'TOO_SHORT' });
      if (b.type !== undefined && (!dom.TYPE_RULES[b.type] || b.type === 'TRAFFIC_VIOLATION')) errs.push({ field: 'type', code: 'INVALID_VALUE' });   // phạt nguội do Hệ thống tạo (UC-21)
      if (!b.type) errs.push({ field: 'type', code: 'REQUIRED' });
      errs.push(...photoErrors(b.photoFileIds));
      if (errs.length) return invalid(res, errs), true;
      const fp = JSON.stringify([u.id, b]); const prev = db().idemOps[key];
      if (prev) { if (prev.fp !== fp) return problem(res, 422, 'IDEMPOTENCY_KEY_REUSED', 'Cùng Idempotency-Key nhưng nội dung khác'), true; return send(res, 201, prev.body, { Location: `${H.BASE}/incidents/${prev.body.id}`, 'Idempotent-Replayed': 'true' }), true; }
      let o = b.rentalOrderId ? db().orders[b.rentalOrderId] : null; let v = b.vehicleId ? db().vehicles[b.vehicleId] : null;
      if (b.rentalOrderId && !o) return invalid(res, [{ field: 'rentalOrderId', code: 'UNKNOWN' }]), true;
      if (u.role === 'CUSTOMER') {
        if (!o) return invalid(res, [{ field: 'rentalOrderId', code: 'REQUIRED' }]), true;
        if (!canSeeOrder(u, o)) return problem(res, 403, 'FORBIDDEN', `Đơn ${o.id} không thuộc ${u.id}`), true;
        if (!['IN_PROGRESS', 'OVERDUE'].includes(o.status)) return problem(res, 422, 'GUARD_FAILED', 'Chỉ báo sự cố khi đang thuê xe', { errors: [{ code: 'ORDER_NOT_ACTIVE', target: 'rentalOrder' }] }), true;
        v = db().vehicles[o.vehicleId];
      } else {
        if (!o && !v) return invalid(res, [{ field: 'rentalOrderId', code: 'REQUIRED' }], 'Cần rentalOrderId hoặc vehicleId'), true;
        if (o && !v) v = db().vehicles[o.vehicleId];
        const br = o ? o.pickupBranchId : v.branchId;
        if (!u.branches.includes(br)) return problem(res, 403, 'FORBIDDEN', 'Chi nhánh ngoài phạm vi được gán'), true;
      }
      const inc = dom.createIncident({ orderId: o ? o.id : null, vehicleId: v ? v.id : null, branchId: o ? o.pickupBranchId : v.branchId, type: b.type, description: b.description.trim(),
        photoFileIds: b.photoFileIds || [], source: u.role === 'CUSTOMER' ? 'CUSTOMER' : 'STAFF', reportedBy: u.id, extra: { occurredAt: b.occurredAt || now().toISOString() } });
      const body = dom.incidentView(u, inc); db().idemOps[key] = { fp, body };
      return send(res, 201, body, { Location: `${H.BASE}/incidents/${inc.id}`, ETag: etag(inc) }), true;
    }
    if (m === 'GET' && path === '/incidents') {
      const q = url.searchParams; const st = (q.get('status') || '').split(',').filter(Boolean);
      const list = db().incidents.filter((i) => dom.canSeeIncident(u, i) && (!st.length || st.includes(i.status)) && (!q.get('branchId') || i.branchId === q.get('branchId'))
        && (!q.get('rentalOrderId') || i.rentalOrderId === q.get('rentalOrderId'))).sort((a, b) => b.id.localeCompare(a.id));
      return paged(res, list, url, (i) => dom.incidentView(u, i)), true;
    }
    if (m === 'GET' && (r = path.match(/^\/incidents\/([\w-]+)$/))) {
      const i = db().incidents.find((x) => x.id === r[1]); if (!i) return problem(res, 404, 'NOT_FOUND', 'Không có sự cố'), true;
      if (!dom.canSeeIncident(u, i)) return problem(res, 403, 'FORBIDDEN', `Sự cố ${i.id} ngoài phạm vi của ${u.id}`), true;
      return send(res, 200, dom.incidentView(u, i), { ETag: etag(i) }), true;
    }
    // I07: khach chap nhan ket qua
    if (m === 'POST' && (r = path.match(/^\/incidents\/([\w-]+)\/accept$/))) {
      if (u.role !== 'CUSTOMER') return problem(res, 403, 'FORBIDDEN', 'Chỉ khách hàng chấp nhận kết quả'), true;
      const i = db().incidents.find((x) => x.id === r[1]); if (!i) return problem(res, 404, 'NOT_FOUND', 'Không có sự cố'), true;
      if (!dom.canSeeIncident(u, i)) return problem(res, 403, 'FORBIDDEN', `Sự cố ${i.id} ngoài phạm vi`), true;
      if (checkIfMatch(req, res, i, () => dom.incidentView(u, i))) return true;
      if (i.status !== 'PROCESSED') return problem(res, 409, 'INVALID_TRANSITION', `Không có chuyển trạng thái "accept" từ ${i.status}`, { currentStatus: i.status }), true;
      i.status = 'CLOSED'; i.version++; audit('Incident', i.id, 'I07', 'PROCESSED', 'CLOSED', u.id);
      return send(res, 200, dom.incidentView(u, i), { ETag: etag(i) }), true;
    }
    // I05: khach khieu nai trong K ngay
    if (m === 'POST' && (r = path.match(/^\/incidents\/([\w-]+)\/disputes$/))) {
      if (u.role !== 'CUSTOMER') return problem(res, 403, 'FORBIDDEN', 'Chỉ khách hàng khiếu nại'), true;
      const i = db().incidents.find((x) => x.id === r[1]); if (!i) return problem(res, 404, 'NOT_FOUND', 'Không có sự cố'), true;
      if (!dom.canSeeIncident(u, i)) return problem(res, 403, 'FORBIDDEN', `Sự cố ${i.id} ngoài phạm vi`), true;
      if (checkIfMatch(req, res, i, () => dom.incidentView(u, i))) return true;
      const b = await readBody(req) || {}; const errs = [];
      if (typeof b.reason !== 'string' || b.reason.trim().length < 5) errs.push({ field: 'reason', code: b.reason ? 'TOO_SHORT' : 'REQUIRED' });
      errs.push(...photoErrors(b.photoFileIds));
      if (errs.length) return invalid(res, errs), true;
      if (i.status !== 'PROCESSED') return problem(res, 409, 'INVALID_TRANSITION', `Không có chuyển trạng thái "dispute" từ ${i.status}`, { currentStatus: i.status }), true;
      const deadline = new Date(i.processedAt).getTime() + db().policy.K.value * 86400e3;
      if (now().getTime() > deadline) return problem(res, 422, 'GUARD_FAILED', 'Đã hết hạn khiếu nại', { errors: [{ code: 'DISPUTE_WINDOW_EXPIRED', target: 'incident', deadlineAt: new Date(deadline).toISOString() }] }), true;
      const dsp = { id: nid('KN'), reason: b.reason.trim(), photoFileIds: b.photoFileIds || [], status: 'OPEN', createdAt: now().toISOString(), createdBy: u.id };
      i.disputes.push(dsp); i.status = 'DISPUTED'; i.version++; audit('Incident', i.id, 'I05', 'PROCESSED', 'DISPUTED', u.id);
      dom.notifyRom(`Khiếu nại mới cho sự cố ${i.id}`, `/su-co/${i.id}`);
      return send(res, 201, dom.incidentView(u, i), { ETag: etag(i), Location: `${H.BASE}/incidents/${i.id}` }), true;
    }
    return false;
  };
};
