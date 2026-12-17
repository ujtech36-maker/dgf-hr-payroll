import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateNetPay } from '../src/lib/payrollCalculations.ts';

test('deductions cannot make net pay negative', () => {
  assert.equal(calculateNetPay(1700, 1900), 0);
  assert.equal(calculateNetPay(1700, 1700), 0);
});

test('positive net pay is unchanged', () => {
  assert.equal(calculateNetPay(1700, 175), 1525);
});
