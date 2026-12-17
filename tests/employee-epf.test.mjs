import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateEmployeeEpf, getEmployeeEpfPart, isValidBirthDate } from '../src/app/utils/employeeEpf.ts';

const rates = { epfPartFEmployee: 2, epfPartFEmployer: 2 };
const citizen = { nationality: 'Malaysian', icNumber: '660515-14-1234', dateOfBirth: '1966-05-15' };
const foreigner = { nationality: 'Nepalese', icNumber: 'P12345', dateOfBirth: '1966-05-15' };

test('DOB changes the category at the wage-month age boundary', () => {
  assert.equal(getEmployeeEpfPart(citizen, '2026-05'), 'A');
  assert.equal(getEmployeeEpfPart(citizen, '2026-06'), 'E');
  assert.equal(getEmployeeEpfPart({ ...citizen, dateOfBirth: '1990-05-15' }, '2026-06'), 'A');
  assert.equal(getEmployeeEpfPart(foreigner, '2026-05'), 'F');
  assert.equal(getEmployeeEpfPart(foreigner, '2026-06'), 'F');
});

test('blank, null and dash DOB use the nationality default without inferring age from IC', () => {
  for (const dateOfBirth of [undefined, null, '', '-']) {
    assert.equal(getEmployeeEpfPart({ ...citizen, dateOfBirth }, '2026-06'), 'A');
    assert.equal(getEmployeeEpfPart({ ...foreigner, dateOfBirth }, '2026-06'), 'F');
  }
});

test('birth date validation checks real calendar dates', () => {
  assert.equal(isValidBirthDate('2000-02-29'), true);
  assert.equal(isValidBirthDate('2001-02-29'), false);
  assert.equal(isValidBirthDate('01-02-2000'), false);
});

test('EPF follows the published wage brackets for Parts A, C and E', () => {
  assert.deepEqual(calculateEmployeeEpf(3250, 'A', rates), { employee: 359, employer: 424 });
  assert.deepEqual(calculateEmployeeEpf(3250, 'C', rates), { employee: 180, employer: 212 });
  assert.deepEqual(calculateEmployeeEpf(3250, 'E', rates), { employee: 0, employer: 131 });
  assert.deepEqual(calculateEmployeeEpf(5000.01, 'C', rates), { employee: 281, employer: 306 });
  assert.deepEqual(calculateEmployeeEpf(21250, 'C', rates), { employee: 1169, employer: 1275 });
  assert.deepEqual(calculateEmployeeEpf(10, 'A', rates), { employee: 0, employer: 0 });
});

test('non-PR uses the configured Part F rate, with the existing whole-ringgit rounding', () => {
  assert.deepEqual(calculateEmployeeEpf(2011.31, 'F', rates), { employee: 41, employer: 41 });
  assert.deepEqual(calculateEmployeeEpf(2000.01, 'F', rates), { employee: 41, employer: 41 });
  assert.deepEqual(calculateEmployeeEpf(0, 'F', rates), { employee: 0, employer: 0 });
});
