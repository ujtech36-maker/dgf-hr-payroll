import type { Attendance, Branch, Employee, PayrollRecord } from '../context/PayrollContext';

type GazettedHoliday = { date: string; state_codes?: string[] };

const STATE_CODES: Record<string, string> = {
  johor: 'JHR', kedah: 'KDH', kelantan: 'KTN', melaka: 'MLK', 'negeri sembilan': 'NSN',
  pahang: 'PHG', perak: 'PRK', perlis: 'PLS', 'pulau pinang': 'PNG', penang: 'PNG',
  sabah: 'SBH', sarawak: 'SWK', selangor: 'SGR', terengganu: 'TRG',
  'kuala lumpur': 'KUL', kl: 'KUL', labuan: 'LBN', putrajaya: 'PJY',
};

export const usesPublicHolidays = (employee: Pick<Employee, 'nationality'>) =>
  employee.nationality?.trim().toLowerCase() === 'malaysian';

export function payrollMonthDays(month: string): number {
  const [year, monthNumber] = month.split('-').map(Number);
  return new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
}

export function missingPayrollDates(
  employee: Pick<Employee, 'dateOfJoin'>,
  month: string,
  recordedDates: ReadonlySet<string>,
  today: string,
): string[] {
  return Array.from({ length: payrollMonthDays(month) }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)
    .filter(date => date < today && (!employee.dateOfJoin || date >= employee.dateOfJoin) && !recordedDates.has(date));
}

export function countAbsenceDays(
  employee: Pick<Employee, 'nationality'>,
  missingDates: string[],
  branch: Pick<Branch, 'state'> | undefined,
  holidays: GazettedHoliday[],
  manualDates: ReadonlySet<string>,
): number {
  if (!usesPublicHolidays(employee)) return missingDates.length;
  const state = branch?.state?.trim().replace(/^(?:W\.P\.\s*|Wilayah Persekutuan\s+)/i, '') || '';
  const stateCode = STATE_CODES[state.toLowerCase()] || state.toUpperCase();
  return missingDates.filter(date => {
    if (manualDates.has(date)) return false;
    const dateHolidays = holidays.filter(holiday => holiday.date === date);
    if (dateHolidays.some(holiday =>
      !holiday.state_codes?.length || holiday.state_codes.includes('FED') || holiday.state_codes.includes(stateCode)
    )) return false;
    if (!Object.values(STATE_CODES).includes(stateCode) && dateHolidays.length > 0) {
      throw new Error('Set the branch state before calculating absences on a state-specific public holiday.');
    }
    return true;
  }).length;
}

export function readManualPayrollHolidays(): ReadonlySet<string> {
  try {
    const dates = JSON.parse(localStorage.getItem('manual_public_holidays') || '[]');
    return new Set(Array.isArray(dates) ? dates.filter(date => typeof date === 'string') : []);
  } catch {
    return new Set();
  }
}

export async function loadPayrollHolidays(year: string): Promise<GazettedHoliday[]> {
  const cacheKey = `gazetted_public_holidays_${year}`;
  try {
    const cached = JSON.parse(localStorage.getItem(cacheKey) || 'null');
    if (Array.isArray(cached) && cached.length > 0) return cached;
  } catch { /* use the same holiday source as Attendance */ }

  let holidays: GazettedHoliday[];
  try {
    const response = await fetch(`https://malaysia-holiday.dydxsoft.my/api/v1/holidays?year=${year}`);
    if (!response.ok) throw new Error();
    const { data } = await response.json();
    if (!Array.isArray(data) || !data.length) throw new Error();
    holidays = data;
  } catch {
    throw new Error(`Unable to verify ${year} public holidays. Payroll was not updated. Please try again.`);
  }
  try { localStorage.setItem(cacheKey, JSON.stringify(holidays)); } catch { /* cache is optional */ }
  return holidays;
}

export function payrollAttendance(payroll: PayrollRecord, attendance: Attendance): Attendance {
  if (payroll.attendanceSnapshot) return payroll.attendanceSnapshot;
  if (payroll.status === 'Paid' || payroll.status === 'Bank File Generated') return attendance;
  // Restore the saved deduction basis without changing the recorded unpaid leave count.
  const unattendanceDays = payroll.basicSalary > 0
    ? Math.round((payroll.salaryDeduction / payroll.basicSalary) * payrollMonthDays(payroll.month) * 100) / 100
    : undefined;
  return { ...attendance, unattendanceDays };
}
