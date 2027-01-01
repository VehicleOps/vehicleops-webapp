// Dựng dữ liệu cố định trong mock (POST /demo/*) rồi trả các ID dùng cho route động.
export async function seed(base) {
  const call = async (method, path, { token, body, headers } = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) console.log('seed', method, path, res.status, json.code ?? '', json.detail ?? '');
    return json;
  };
  const scenario = (name) => call('POST', `/demo/scenarios/${name}`);
  await call('POST', '/demo/reset');
  await scenario('pending-approval');
  const ids = {};
  ids.inProgress = (await scenario('in-progress')).rentalOrderId;
  await scenario('overdue');
  const returned = await scenario('returned');
  ids.returned = returned.rentalOrderId;
  ids.returnInspection = returned.returnInspectionId;
  ids.incident = (await scenario('incident-proposal')).incidentId;
  await scenario('debt');
  ids.settled = (await scenario('settled')).rentalOrderId;
  ids.maintenance = (await scenario('maintenance-flag')).maintenanceOrderId;
  await scenario('history');

  const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10) + 'T09:00';
  ids.from = day(3);
  ids.to = day(5);
  const booking = { modelId: 'VISION', vehicleModelId: 'VISION', branchId: 'CN-Q1', pickupBranchId: 'CN-Q1', returnBranchId: 'CN-Q1', pickupAt: `${day(6)}:00+07:00`, returnAt: `${day(8)}:00+07:00` };
  const req = await call('POST', '/api/v1/rental-orders', { token: 'kh1', body: booking, headers: { 'Idempotency-Key': 'perf-seed-booking' } });
  for (let i = 0; i < 20 && !ids.confirmed; i++) {
    await new Promise((r) => setTimeout(r, 500));
    const res = await call('GET', `/api/v1/reservation-requests/${req.id ?? req.requestId}`, { token: 'kh1' });
    ids.confirmed = res.result?.rentalOrderId ?? res.rentalOrderId ?? res.result?.orderId;
  }
  const handover = await call('POST', '/api/v1/shift-handovers', { token: 'nvvh-q1', body: { branchId: 'CN-Q1', notes: 'Bàn giao đo hiệu năng', cashAmount: 0 }, headers: { 'Idempotency-Key': 'perf-seed-handover' } });
  ids.handover = handover.id;
  if (handover.id) {
    await call('POST', `/api/v1/shift-handovers/${handover.id}/submit`, { token: 'nvvh-q1', body: {}, headers: { 'If-Match': `"v${handover.version}"`, 'Idempotency-Key': 'perf-seed-handover-submit' } });
  }
  return ids;
}
