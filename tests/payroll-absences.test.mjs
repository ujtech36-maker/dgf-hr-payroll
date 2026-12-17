import assert from 'node:assert/strict';
import test from 'node:test';
import {
  countAbsenceDays,
  missingPayrollDates,
  payrollAttendance,
  payrollMonthDays,
} from '../src/app/utils/payrollAbsences.ts';

test('only completed dates on or after joining can be absent', () => {
  const recorded = new Set(['2026-12-05', '2026-12-06', '2026-12-07']);
  assert.deepEqual(
    missingPayrollDates({ dateOfJoin: '2026-12-04' }, '2026-12', recorded, '2026-12-09'),
    ['2026-12-04', '2026-12-08'],
  );
  assert.equal(payrollMonthDays('2024-02'), 29);
});

test('missing dates on applicable federal, state and manual holidays are exempt', () => {
  const dates = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'];
  const holidays = [
    { date: dates[0], state_codes: ['FED'] },
    { date: dates[1], state_codes: ['KUL'] },
    { date: dates[2], state_codes: ['SGR'] },
  ];
  const manual = new Set([dates[3]]);
  assert.equal(countAbsenceDays({ nationality: 'Malaysian' }, dates, { state: 'W.P. Kuala Lumpur' }, holidays, manual), 1);
  assert.equal(countAbsenceDays({ nationality: 'Nepalese' }, dates, { state: 'W.P. Kuala Lumpur' }, holidays, manual), 4);
  assert.throws(() => countAbsenceDays({ nationality: 'Malaysian' }, dates, undefined, holidays, manual), /Set the branch state/);
});

test('saved deduction restores total unattendance and leaves recorded unpaid leave separate', () => {
  const attendance = { unpaidDays: 0.5 };
  const payroll = { month: '2026-12', basicSalary: 1700, salaryDeduction: 82.26 };
  assert.deepEqual(payrollAttendance(payroll, attendance), { unpaidDays: 0.5, unattendanceDays: 1.5 });
  const snapshot = { unpaidDays: 2, unattendanceDays: 0 };
  assert.strictEqual(payrollAttendance({ ...payroll, attendanceSnapshot: snapshot }, attendance), snapshot);
  assert.strictEqual(payrollAttendance({ ...payroll, status: 'Paid' }, attendance), attendance);
});
