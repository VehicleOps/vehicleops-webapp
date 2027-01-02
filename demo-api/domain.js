// VehicleOps mock API -- nghiep vu dung chung cho cac tep extra-*.js
// (quyet toan coc, khau tru, su co, lenh bao duong, tac vu dinh thoi). Du lieu o bo nho, khong co CSDL.
'use strict';

module.exports = (H) => {
  const HOLDBACK_RATE = 0.2;          // ty le giu coc du phong (BR-P05) -- hang so cua mock, khong phai tham so chinh sach
  const HOLDBACK_DAYS = 7;

  const db = () => H.db;
  const userById = (id) => Object.values(H.USERS).find((x) => x.id === id);
  const iso = (ms) => new Date(ms).toISOString();
  const dep = (o) => db().deposits[o.depositId];
  const sum = (a) => a.reduce((s, x) => s + x, 0);

  function setVehicle(v, to, code, actor) {
    const from = v.status; v.status = to; v.version++;
    H.audit('Vehicle', v.id, code, from, to, actor);
  }
  function setOrder(o, to, code, actor) {
    const from = o.status; o.status = to; o.version++;
    H.audit('RentalOrder', o.id, code, from, to, actor);
  }
  function setDeposit(d, to, code, actor) {
    const from = d.status; d.status = to; d.version++;
    H.audit('Deposit', d.id, code, from, to, actor);
  }
  function requestRefund(o, d, amount, reason) {
    if (amount <= 0) return null;
    const channel = d.paidVia || (o.channel === 'ONLINE' ? 'VNPAY' : 'CASH');
    const r = { id: H.nid('RF'), depositId: d.id, orderId: o.id, amount, reason, channel, status: 'PENDING', requestedAt: H.now().toISOString() };
    db().refunds.push(r);
    if (channel === 'CASH') notifyBranch(o.returnBranchId || o.pickupBranchId, `Đơn ${o.id} có khoản hoàn ${amount.toLocaleString('vi-VN')} đ cần chi tại quầy`, `/don/${o.id}`);
    return r;
  }
  H.schedulers.push(() => {                                       // goi API hoan tien cua VNPay cho khoan hoan dang cho
    const out = [];
    for (const r of db().refunds.filter((x) => x.status === 'PENDING' && x.channel === 'VNPAY')) {
      const fail = r.simulateGatewayFailure === true;
      r.status = fail ? 'FAILED' : 'SUCCEEDED'; r.processedAt = H.now().toISOString(); if (fail) r.failureCode = 'GATEWAY_REJECTED';
      H.audit('Refund', r.id, '-', 'PENDING', r.status, 'VNPAY');
      if (fail) notifyRom(`Hoàn tiền ${r.id} của đơn ${r.orderId} không thành công, cần hoàn thủ công`, `/don/${r.orderId}`);
      else { const o = db().orders[r.orderId]; if (o) H.notify(o.customerId, `Đã hoàn ${r.amount.toLocaleString('vi-VN')} VNĐ cho đơn ${o.id}`, `/don/${o.id}`); }
      out.push(`REFUND:${r.id}:${r.status}`);
    }
    return out;
  });
  function holdsOf(orderId) { return db().holds.filter((h) => h.orderId === orderId); }
  function releaseHolds(orderId) { holdsOf(orderId).forEach((h) => (h.active = false)); }
  function staffOfBranch(branchId, role = 'NVVH') {
    return Object.values(H.USERS).filter((u) => H.hasRole(u, role) && (u.branches || []).includes(branchId));
  }
  function notifyBranch(branchId, title, link, role = 'NVVH') {
    staffOfBranch(branchId, role).forEach((u) => H.notify(u.id, title, link));
  }
  function notifyRom(title, link) { Object.values(H.USERS).filter((u) => H.hasRole(u, 'ROM')).forEach((u) => H.notify(u.id, title, link)); }

  // ------------------------------------------------------------ khau tru va quyet toan coc
  function addDeduction(o, { incidentId = null, reason, amount, kind = 'INCIDENT' }) {
    const x = { id: H.nid('KT'), orderId: o.id, customerId: o.customerId, incidentId, kind, reason, amount, status: 'OPEN', createdAt: H.now().toISOString() };
    db().deductions.push(x); return x;
  }
  function finishOrder(o) {
    const d = dep(o);
    if (o.status === 'OPERATIONALLY_CLOSED' && d && ['REFUNDED', 'CLEARED', 'WRITTEN_OFF'].includes(d.status)) {
      setOrder(o, 'SETTLED', 'R13', 'SYSTEM'); o.settledAt = H.now().toISOString();
      H.notify(o.customerId, `Đơn ${o.id} đã tất toán`, `/don/${o.id}`);
    }
  }
  // D05 -> D06 / D07 / D10 (R12 da chay truoc do)
  function settleDeposit(o) {
    const d = dep(o); if (!d || d.status !== 'HELD') return;
    setDeposit(d, 'SETTLING', 'D05', 'SYSTEM');
    const open = db().deductions.filter((x) => x.orderId === o.id && x.status === 'OPEN');
    const ded = sum(open.map((x) => x.amount));
    d.deductedAmount = 0; d.debtAmount = 0; d.holdbackAmount = 0; d.refundAmount = 0;
    const pend = pendingIncidents(o).length;
    if (!ded && !pend) {
      d.refundAmount = d.amount; setDeposit(d, 'REFUNDED', 'D10', 'SYSTEM');
      requestRefund(o, d, d.amount, 'DEPOSIT_SETTLEMENT');
      H.notify(o.customerId, `Đã hoàn cọc đơn ${o.id}`, `/don/${o.id}`);
      finishOrder(o); return;
    }
    open.forEach((x) => (x.status = 'APPLIED'));
    if (ded <= d.amount) {
      const hold = pend ? d.amount - ded : Math.min(d.amount - ded, Math.round(d.amount * HOLDBACK_RATE));   // con su co cho xu ly: giu het phan con lai
      d.deductedAmount = ded; d.holdbackAmount = hold; d.refundAmount = d.amount - ded - hold;
      d.holdbackUntil = iso(H.now().getTime() + HOLDBACK_DAYS * 86400e3);
      setDeposit(d, 'HOLDBACK', 'D06', 'SYSTEM');
      requestRefund(o, d, d.refundAmount, 'DEPOSIT_SETTLEMENT');
      H.notify(o.customerId, `Đơn ${o.id}: đã khấu trừ ${ded.toLocaleString('vi-VN')} đ từ cọc`, `/don/${o.id}`);
    } else {
      d.deductedAmount = d.amount; d.debtAmount = ded - d.amount;
      d.debtSince = H.now().toISOString(); setDeposit(d, 'DEBT', 'D07', 'SYSTEM');
      H.notify(o.customerId, `Đơn ${o.id} còn công nợ ${d.debtAmount.toLocaleString('vi-VN')} đ`, `/don/${o.id}`);
    }
  }
  // Khau tru phat sinh sau khi da quyet toan (D08, D13)
  function deductNow(o, x) {
    const d = dep(o); if (!d) return;
    if (d.status === 'HOLDBACK') {
      H.audit('Deposit', d.id, 'D08', 'HOLDBACK', 'SETTLING', 'SYSTEM');
      const take = Math.min(x.amount, d.holdbackAmount);
      d.holdbackAmount -= take; d.deductedAmount += take;
      const rest = x.amount - take;
      if (rest > 0) { d.debtAmount += rest; d.debtSince = H.now().toISOString(); d.status = 'DEBT'; H.audit('Deposit', d.id, 'D07', 'SETTLING', 'DEBT', 'SYSTEM'); }
      else H.audit('Deposit', d.id, 'D06', 'SETTLING', 'HOLDBACK', 'SYSTEM');
      x.status = 'APPLIED'; d.version++;
      H.notify(o.customerId, `Đơn ${o.id}: khấu trừ thêm ${x.amount.toLocaleString('vi-VN')} đ`, `/don/${o.id}`);
    } else if (d.status === 'DEBT') {
      d.debtAmount += x.amount; x.status = 'APPLIED'; d.version++;
      H.audit('Deposit', d.id, 'D13', 'DEBT', 'DEBT', 'SYSTEM');
      H.notify(o.customerId, `Đơn ${o.id}: công nợ tăng thêm ${x.amount.toLocaleString('vi-VN')} đ`, `/don/${o.id}`);
    }
  }
  const pendingIncidents = (o) => db().incidents.filter((i) => i.rentalOrderId === o.id && ['RECORDED', 'VERIFIED', 'PROPOSAL'].includes(i.status));
  // D12 (tra mot phan) / D14 (tra het) -- tu VNPay hoac tien mat
  function payDebt(o, amount, actor) {
    const d = dep(o);
    if (!d || d.status !== 'DEBT') return { error: 'NO_OUTSTANDING_DEBT' };
    if (!Number.isInteger(amount) || amount <= 0 || amount > d.debtAmount) return { error: 'AMOUNT_OUT_OF_RANGE' };
    d.debtAmount -= amount; d.version++;
    if (d.debtAmount === 0 && !pendingIncidents(o).length) { setDeposit(d, 'CLEARED', 'D14', actor); finishOrder(o); }
    else H.audit('Deposit', d.id, 'D12', 'DEBT', 'DEBT', actor);
    return { ok: true, depositStatus: d.status, debtAmount: d.debtAmount };
  }
  // Bảo dưỡng định kỳ theo quãng đường [PROPOSED]: xe máy 3.000 km, ô tô 5.000 km kể từ lần bảo dưỡng trước; ROM hẹn ngày thì tạm ẩn cờ
  const SERVICE_INTERVAL_KM = { XE_MAY: 3000, XE_MAY_DIEN: 3000, O_TO: 5000, O_TO_DIEN: 5000 };
  function maintenanceDue(v) {
    const m = db().models[v.modelId]; const km = SERVICE_INTERVAL_KM[m && m.type] || 5000;
    const since = v.odo - (v.lastServiceOdo ?? v.odo);
    const open = db().maintenance.some((x) => x.vehicleId === v.id && ['OPEN', 'IN_PROGRESS', 'AT_GARAGE'].includes(x.status));
    return { due: since >= km && !open && !['RETIRED', 'OUT_OF_SERVICE', 'MAINTENANCE'].includes(v.status), intervalKm: km, kmSinceService: since };
  }
  function writeOffDebt(o, userId, reason) {
    const d = dep(o);
    if (!d || d.status !== 'DEBT') return { error: 'NO_OUTSTANDING_DEBT' };
    if (pendingIncidents(o).length) return { error: 'PENDING_INCIDENTS' };
    d.writtenOffAmount = d.debtAmount; d.writeOffReason = reason; d.writeOffBy = userId; d.writeOffAt = H.now().toISOString(); d.debtAmount = 0;
    setDeposit(d, 'WRITTEN_OFF', 'D15', userId); finishOrder(o); return { ok: true };
  }
  // Huy don: ap dung chinh sach huy cho coc (D03, D04, D11)
  function settleCancelledOrder(o, forfeitRate, actor) {
    const d = dep(o); if (!d) return;
    if (d.status === 'PENDING') { setDeposit(d, 'CANCELLED', 'D11', actor); return; }
    if (d.status !== 'HELD') return;
    const hoursBefore = (new Date(o.pickupAt) - H.now()) / 3600e3;
    const late = hoursBefore < db().policy.H.value;
    const forfeit = late ? Math.round(d.amount * forfeitRate / 100) : 0;
    d.forfeitAmount = forfeit; d.refundAmount = d.amount - forfeit;
    setDeposit(d, forfeit > 0 ? 'FORFEITED' : 'REFUNDED', forfeit > 0 ? 'D04' : 'D03', actor);
    requestRefund(o, d, d.refundAmount, 'ORDER_CANCELLED');
  }

  // ------------------------------------------------------------ su co (I01 den I07)
  const TYPE_RULES = {
    DAMAGE:            { severity: 'MEDIUM', priority: 'URGENT', action: 'Kiểm tra hư hỏng, lập báo giá sửa chữa và khấu trừ theo biên bản', deduction: 1500000 },
    ACCIDENT:          { severity: 'HIGH', priority: 'MOST_URGENT', action: 'Liên hệ khách, đưa xe về chi nhánh, lập hồ sơ bảo hiểm', deduction: 3000000 },
    BREAKDOWN:         { severity: 'MEDIUM', priority: 'URGENT', action: 'Cử NVVH hỗ trợ tại chỗ hoặc đổi xe', deduction: 0 },
    TRAFFIC_VIOLATION: { severity: 'LOW', priority: 'NOT_URGENT', action: 'Xác nhận vi phạm và khấu trừ mức phạt', deduction: 0 },
    VEHICLE_LOST:      { severity: 'VERY_HIGH', priority: 'MOST_URGENT', action: 'Báo cơ quan chức năng, tạm ngưng khai thác xe', deduction: 0 },
    OTHER:             { severity: 'LOW', priority: 'NOT_NEEDED', action: 'Ghi nhận và theo dõi', deduction: 0 },
  };
  const INCIDENT_TYPE_LABELS = { DAMAGE: 'Hư hỏng', ACCIDENT: 'Tai nạn', BREAKDOWN: 'Xe hỏng giữa đường', TRAFFIC_VIOLATION: 'Vi phạm giao thông', VEHICLE_LOST: 'Mất xe hoặc tạm giữ xe', OTHER: 'Khác' };
  const SEVERITY_ORDER = ['LOW', 'MEDIUM', 'HIGH', 'VERY_HIGH'];
  function createIncident({ orderId = null, vehicleId = null, branchId, type = 'OTHER', description, photoFileIds = [], source, reportedBy, extra = {} }) {
    const t = TYPE_RULES[type] ? type : 'OTHER';
    const inc = {
      id: H.nid('SC'), rentalOrderId: orderId, vehicleId, branchId, type: t, description, photoFileIds, source, reportedBy,
      status: 'RECORDED', version: 1, createdAt: H.now().toISOString(),
      verifyDeadlineAt: iso(H.now().getTime() + db().policy.V.value * 3600e3),
      disputes: [], ...extra,
    };
    db().incidents.push(inc);
    H.audit('Incident', inc.id, 'I01', null, 'RECORDED', reportedBy);
    notifyBranch(branchId, `Sự cố ${inc.id} cần xác minh trong ${db().policy.V.value} giờ`, `/su-co/${inc.id}`);
    return inc;
  }
  function proposalFor(inc) {
    const r = TYPE_RULES[inc.type];
    const ai = db().policy.RP01_ENABLED.value === 1 && !db().aiOutage;      // RP-01 tat hoac khong phan hoi: chi con muc nen theo luat
    const baseline = { severity: r.severity, priority: r.priority, suggestedAction: r.action, suggestedDeductionAmount: inc.suggestedDeductionAmount ?? r.deduction };
    // Mock giả lập RP-01: giữ phương án nền, nâng một bậc mức độ khi sự cố hư hỏng có từ 3 ảnh bằng chứng (chỉ để minh họa hai cột khác nhau)
    const bump = inc.type === 'DAMAGE' && (inc.photoFileIds || []).length >= 3 && r.severity !== 'VERY_HIGH';
    const aiOut = ai ? { ...baseline, severity: bump ? SEVERITY_ORDER[SEVERITY_ORDER.indexOf(r.severity) + 1] : r.severity,
      rationale: `Phân loại theo loại sự cố ${INCIDENT_TYPE_LABELS[inc.type] || inc.type} và nội dung nhân viên xác minh.` } : null;
    const eff = aiOut || baseline;   // phần tử cấp trên cùng là phương án có hiệu lực (AI nếu có, nếu không là mức nền)
    return { incidentId: inc.id, generatedBy: ai ? 'RP-01' : 'RULES', aiAvailable: ai, baseline, ai: aiOut,
      severity: eff.severity, priority: eff.priority, suggestedAction: eff.suggestedAction, suggestedDeductionAmount: eff.suggestedDeductionAmount,
      rationale: ai ? aiOut.rationale : 'Chưa có đề xuất từ chức năng AI; hiển thị mức nền theo luật.' };
  }
  function incidentView(u, inc) {
    const base = { id: inc.id, rentalOrderId: inc.rentalOrderId, vehicleId: inc.vehicleId, branchId: inc.branchId, type: inc.type, description: inc.description,
      photoFileIds: inc.photoFileIds, status: inc.status, version: inc.version, createdAt: inc.createdAt, source: inc.source, typeLabel: INCIDENT_TYPE_LABELS[inc.type] || INCIDENT_TYPE_LABELS.OTHER };
    if (u.role !== 'CUSTOMER') {                                                   // nhân viên cần biển số và tên khách ngay trên danh sách (AC-13)
      const vh = inc.vehicleId && db().vehicles[inc.vehicleId]; const od = inc.rentalOrderId && db().orders[inc.rentalOrderId]; const cu = od && userById(od.customerId);
      base.vehiclePlate = vh ? vh.plate : null; base.customerName = cu ? cu.name : null;
      const rb = od && od.returnedBy && userById(od.returnedBy); base.receivedByName = rb ? rb.name : null; base.returnedByName = (od && od.returnedByName) || null;
    }
    if (u.role === 'CUSTOMER') {
      const closesAt = inc.processedAt ? iso(new Date(inc.processedAt).getTime() + db().policy.K.value * 86400e3) : null;
      return { ...base, vehicleId: undefined, result: inc.decision ? { action: inc.decision.action, deductionAmount: inc.decision.deductionAmount, message: inc.decision.customerMessage } : null,
        disputeDeadlineAt: closesAt, canDispute: inc.status === 'PROCESSED' && !inc.disputes.length && !!closesAt && new Date(closesAt) > H.now(),
        canAccept: inc.status === 'PROCESSED', allowedActions: [...(inc.status === 'PROCESSED' ? ['accept'] : []), ...(inc.status === 'PROCESSED' && !inc.disputes.length && !!closesAt && new Date(closesAt) > H.now() ? ['dispute'] : [])], dispute: inc.disputes[0] ? { status: inc.disputes[0].status, reason: inc.disputes[0].reason, response: inc.disputes[0].response || null } : null };
    }
    const nameOf = (id) => (id === 'SYSTEM' ? 'Hệ thống' : (userById(id) || {}).name || null);
    const allowed = []; const blocked = [];
    if (u.role === 'NVVH' && inc.status === 'RECORDED' && canSeeIncident(u, inc)) allowed.push('verify');
    if (u.role === 'ROM' && canSeeIncident(u, inc) && ((inc.status === 'PROPOSAL') || (inc.status === 'DISPUTED'))) {
      const act = inc.status === 'PROPOSAL' ? 'decision' : 'resolve';                                  // BR-S14: người ghi nhận hoặc xác minh không quyết định
      if (inc.reportedBy === u.id || (inc.verification && inc.verification.by === u.id)) blocked.push({ action: act, code: 'CONFLICT_OF_DUTY' }); else allowed.push(act);
    }
    return { ...base, reportedBy: inc.reportedBy, reportedByName: nameOf(inc.reportedBy), verifiedByName: inc.verification ? nameOf(inc.verification.by) : null, allowedActions: allowed, blockedActions: blocked, verifyDeadlineAt: inc.verifyDeadlineAt, verification: inc.verification || null,
      proposal: inc.proposal || null, decision: inc.decision ? { ...inc.decision, decidedByName: nameOf(inc.decision.decidedBy) } : null, processedAt: inc.processedAt || null,
      disputes: inc.disputes.map((x) => ({ ...x, resolvedByName: x.resolvedBy ? nameOf(x.resolvedBy) : null })) };
  }
  function canSeeIncident(u, inc) {
    if (u.role === 'CUSTOMER') { const o = inc.rentalOrderId && db().orders[inc.rentalOrderId]; return !!o && o.customerId === u.id; }
    if (u.role === 'NVVH') return u.branches.includes(inc.branchId);
    if (u.role === 'ROM') return u.branches.includes(inc.branchId);
    return u.role === 'GIAM_DOC' || u.role === 'IT_ADMIN';
  }

  // ------------------------------------------------------------ lenh bao duong (M01 tro di)
  function holdMaintenance(mo, from) {
    const to = from + 86400e3;
    mo.scheduledStartAt = new Date(from).toISOString();
    mo.scheduledEndAt = new Date(to).toISOString();
    db().holds.push({ vehicleId: mo.vehicleId, maintenanceOrderId: mo.id, from, to, active: true });
  }
  function releaseMaintenance(mo) {
    for (const h of db().holds) if (h.maintenanceOrderId === mo.id) h.active = false;
  }
  function createMaintenance({ vehicle, reason, source, createdBy, linkedIncidentId = null }) {
    const prev = db().maintenance.filter((m) => m.vehicleId === vehicle.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const consecutive = (prev.length && prev[0].status !== 'CANCELLED' ? (prev[0].consecutive || 1) : 0) + 1;
    const m = { id: H.nid('BD'), vehicleId: vehicle.id, branchId: vehicle.branchId, reason, source, status: 'OPEN', version: 1, createdBy,
      createdAt: H.now().toISOString(), assigneeId: null, previousOrderId: prev[0] ? prev[0].id : null, consecutive, linkedIncidentId };
    db().maintenance.push(m);
    H.audit('MaintenanceOrder', m.id, 'M01', null, 'OPEN', createdBy);
    if (consecutive >= db().policy.L.value) { m.needsRomAttention = true; notifyRom(`Xe ${vehicle.id} đã có ${consecutive} lệnh bảo dưỡng liên tiếp`, `/doi-xe/bao-duong`); }
    return m;
  }

  // ------------------------------------------------------------ doi chieu bien ban nhan lai (K05) va dong van hanh (R12)
  function diffOf(i) {
    const hand = Object.values(db().inspections).find((x) => x.orderId === i.orderId && x.type === 'HANDOVER' && ['CONFIRMED', 'COMPARED'].includes(x.status));
    if (!hand) return null;
    const out = [];
    for (const g of Object.keys(i.sections || {})) {
      for (const it of (i.sections[g].items || [])) {
        const before = ((hand.sections || {})[g] || { items: [] }).items.find((x) => x.code === it.code);
        const bc = before ? before.condition : 'OK';
        if (it.condition && it.condition !== bc) out.push({ group: g, code: it.code, before: bc, after: it.condition, note: it.note || null, photoFileIds: it.photoFileIds || [] });
      }
    }
    const odo = (i.sections || {}).ODO && hand.sections && hand.sections.ODO && i.sections.ODO.odo !== undefined && hand.sections.ODO.odo !== undefined ? i.sections.ODO.odo - hand.sections.ODO.odo : null;
    return { inspectionId: i.id, handoverInspectionId: hand.id, differences: out, odoDelta: odo };
  }
  // K04 (hoac K07) da dat; chay K05, R12, D05..D10 trong cung mot yeu cau
  function completeReturn(i, actor, code = 'K04') {
    const o = db().orders[i.orderId]; const v = db().vehicles[o.vehicleId]; const d0 = diffOf(i);
    const from = i.status; i.status = 'CONFIRMED'; i.version++; H.audit('Inspection', i.id, code, from, 'CONFIRMED', actor);
    const incidentIds = [];
    for (const df of d0.differences) {
      incidentIds.push(createIncident({ orderId: o.id, vehicleId: v.id, branchId: o.returnBranchId, type: 'DAMAGE',
        description: `Hư hỏng phát hiện khi nhận lại: ${df.group}.${df.code}${df.note ? `, ${df.note}` : ''}`, photoFileIds: df.photoFileIds, source: 'SYSTEM', reportedBy: 'SYSTEM' }).id);
    }
    i.status = 'COMPARED'; i.version++; H.audit('Inspection', i.id, 'K05', 'CONFIRMED', 'COMPARED', 'SYSTEM');
    setOrder(o, 'OPERATIONALLY_CLOSED', 'R12', 'SYSTEM'); settleDeposit(o);
    return { incidentIds, differences: d0.differences };
  }

  // ------------------------------------------------------------ dong thoi gian
  const LABELS = {
    R01: 'Đơn chờ ROM duyệt', R02: 'Đơn được xác nhận', R03: 'ROM xác nhận đơn', R04: 'ROM từ chối đơn', R05: 'Đơn bị hủy', R06: 'Khách không đến nhận',
    R07: 'Giao xe', R08: 'Gia hạn đơn', R09: 'Quá hạn trả xe', R10: 'Nhận lại xe', R11: 'Nhận lại xe trễ hạn', R12: 'Đóng vận hành', R13: 'Tất toán',
    D01: 'Tạo yêu cầu cọc', D02: 'Đã giữ cọc', D03: 'Hoàn cọc do hủy đơn', D04: 'Mất một phần cọc do hủy muộn', D05: 'Bắt đầu quyết toán cọc',
    D06: 'Khấu trừ cọc, giữ dự phòng', D07: 'Phát sinh công nợ', D08: 'Khấu trừ thêm từ cọc dự phòng', D09: 'Hoàn cọc dự phòng', D10: 'Hoàn cọc',
    D11: 'Hủy yêu cầu cọc', D12: 'Thanh toán một phần công nợ', D13: 'Công nợ tăng thêm', D14: 'Đã thanh toán đủ công nợ', D15: 'Xóa nợ',
    K01: 'Bắt đầu lập biên bản', K02: 'Gửi biên bản', K03: 'Biên bản bị phản đối, mở lại', K04: 'Khách xác nhận biên bản', K05: 'Đối chiếu biên bản', K06: 'Hủy biên bản', K07: 'ROM xác nhận biên bản kèm ý kiến khách',
    I01: 'Ghi nhận sự cố', I02: 'Xác minh sự cố', I03: 'Hệ thống đề xuất phương án', I04: 'ROM quyết định phương án', I05: 'Khách khiếu nại', I06: 'ROM giải quyết khiếu nại', I07: 'Sự cố được đóng',
    V04: 'Xe được giao', V05: 'Xe được trả',
  };
  // Ten hien thi cua nguoi thuc hien; tac vu nen khong co ho so nguoi dung.
  function actorLabel(a) {
    if (/^(SYSTEM|SCHEDULER|DEMO)/.test(String(a))) return 'Hệ thống';
    if (/^VNPAY/.test(String(a))) return 'Cổng thanh toán';
    return (userById(a) || {}).name || null;
  }
  function timelineFor(u, o) {
    const ids = new Set([o.id, o.depositId]);
    Object.values(db().inspections).filter((i) => i.orderId === o.id).forEach((i) => ids.add(i.id));
    db().incidents.filter((i) => i.rentalOrderId === o.id).forEach((i) => ids.add(i.id));
    const mapActor = (a) => {
      if (u.role !== 'CUSTOMER') return a;
      if (a === u.id) return 'YOU';
      return /^(SYSTEM|SCHEDULER|VNPAY|DEMO)/.test(String(a)) ? 'SYSTEM' : 'STAFF';
    };
    return db().audit.filter((a) => ids.has(a.entityId) && a.transition !== '-')
      .map((a) => ({ at: a.at, entityType: a.entityType, entityId: a.entityId, transition: a.transition, label: LABELS[a.transition] || null, from: a.from, to: a.to, actor: mapActor(a.actor), ...(u.role !== 'CUSTOMER' && { actorName: actorLabel(a.actor) }) }));
  }

  // ------------------------------------------------------------ tac vu dinh thoi (them vao POST /demo/clock/advance)
  function schedule() {
    const out = [];
    const t = H.now().getTime(); const p = db().policy;
    for (const mo of db().maintenance) {
      const v = db().vehicles[mo.vehicleId];
      if (mo.status === 'OPEN' && Date.parse(mo.scheduledStartAt) <= t && v?.status === 'AVAILABLE') {
        setVehicle(v, 'MAINTENANCE', 'V11', 'SYSTEM');
      }
    }
    for (const o of Object.values(db().orders)) {
      // R06: qua gio nhan cong thoi gian cho W ma khach khong den
      if (o.status === 'CONFIRMED' && t > new Date(o.pickupAt).getTime() + p.W.value * 60e3) {
        setOrder(o, 'NO_SHOW', 'R06', 'SCHEDULER'); releaseHolds(o.id);
        const d = dep(o);
        if (d && d.status === 'HELD') { d.forfeitAmount = Math.round(d.amount * p.FORFEIT_RATE.value / 100); d.refundAmount = d.amount - d.forfeitAmount; setDeposit(d, 'FORFEITED', 'D04', 'SCHEDULER'); requestRefund(o, d, d.refundAmount, 'NO_SHOW'); }
        else if (d && d.status === 'PENDING') setDeposit(d, 'CANCELLED', 'D11', 'SCHEDULER');
        const v = o.vehicleId && db().vehicles[o.vehicleId];
        if (v && v.status === 'RESERVED') setVehicle(v, 'AVAILABLE', 'V03', 'SCHEDULER');
        H.notify(o.customerId, `Đơn ${o.id} được ghi nhận là không đến nhận xe`, `/don/${o.id}`); out.push(`R06:${o.id}`);
      }
      // R09: qua gio tra cong thoi gian an han G
      if (o.status === 'IN_PROGRESS' && t > new Date(o.returnAt).getTime() + p.G.value * 60e3) {
        setOrder(o, 'OVERDUE', 'R09', 'SCHEDULER');
        H.notify(o.customerId, `Đơn ${o.id} đã quá hạn trả xe, phí trễ bắt đầu tính`, `/don/${o.id}`);
        notifyBranch(o.returnBranchId, `Đơn ${o.id} quá hạn trả xe`, `/viec-hom-nay`); out.push(`R09:${o.id}`);
      }
    }
    // D09: het thoi gian giu coc du phong va khong con su co cho xu ly
    for (const o of Object.values(db().orders)) {
      const d = dep(o);
      if (d && d.status === 'HOLDBACK' && t > new Date(d.holdbackUntil).getTime() && !pendingIncidents(o).length) {
        d.refundAmount += d.holdbackAmount; requestRefund(o, d, d.holdbackAmount, 'HOLDBACK_RELEASED'); d.holdbackAmount = 0;
        setDeposit(d, 'REFUNDED', 'D09', 'SCHEDULER'); finishOrder(o); out.push(`D09:${o.id}`);
      }
    }
    // I07: het K ngay khong khieu nai
    for (const i of db().incidents) {
      if (i.status === 'PROCESSED' && t > new Date(i.processedAt).getTime() + p.K.value * 86400e3) {
        i.status = 'CLOSED'; i.version++; H.audit('Incident', i.id, 'I07', 'PROCESSED', 'CLOSED', 'SCHEDULER (het han khieu nai, BR-P04)'); out.push(`I07:${i.id}`);
      }
    }
    for (const h of H.schedulers) out.push(...h());
    return out;
  }

  return { HOLDBACK_RATE, HOLDBACK_DAYS, TYPE_RULES, userById, iso, dep, sum, setVehicle, setOrder, setDeposit, requestRefund, holdsOf, releaseHolds,
    staffOfBranch, notifyBranch, notifyRom, addDeduction, finishOrder, settleDeposit, deductNow, payDebt, writeOffDebt, settleCancelledOrder, pendingIncidents,
    createIncident, proposalFor, INCIDENT_TYPE_LABELS, maintenanceDue, incidentView, canSeeIncident, createMaintenance, holdMaintenance, releaseMaintenance, diffOf, completeReturn, timelineFor, schedule };
};
