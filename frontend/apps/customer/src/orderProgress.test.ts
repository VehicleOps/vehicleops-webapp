import { describe, expect, it } from 'vitest';
import { orderProgress } from './orderProgress';

describe('tiến trình đơn', () => {
  it.each([
    ['PENDING_APPROVAL', undefined, 1],
    ['CONFIRMED', 'PENDING', 2],
    ['CONFIRMED', 'HELD', 3],
    ['IN_PROGRESS', 'HELD', 4],
    ['OVERDUE', 'HELD', 4],
    ['RETURNED', 'SETTLING', 5],
    ['OPERATIONALLY_CLOSED', 'HOLDBACK', 5],
    ['SETTLED', 'REFUNDED', 6],
    ['REJECTED', undefined, null],
    ['CANCELLED', 'CANCELLED', null],
    ['NO_SHOW', 'FORFEITED', null],
  ] as const)('%s với cọc %s', (status, deposit, step) => {
    expect(orderProgress(status, deposit)).toBe(step);
  });
});
