import type { DailyAttendance, Employee } from '../context/PayrollContext';

export function isNepaleseEmployee(employee?: Pick<Employee, 'nationality'>): boolean {
  return ['nepal', 'nepali', 'nepalese'].includes((employee?.nationality || '').trim().toLowerCase());
}

export function isForeignEmployee(employee?: Pick<Employee, 'nationality'>): boolean {
  return (employee?.nationality || '').trim().toLowerCase() !== 'malaysian';
}

export function employeeDayType(employee: Pick<Employee, 'nationality'> | undefined, dayType: DailyAttendance['dayType']): DailyAttendance['dayType'] {
  const isMalaysian = (employee?.nationality || '').trim().toLowerCase() === 'malaysian';
  return isNepaleseEmployee(employee) || (dayType === 'Rest Day' && !isMalaysian) ? 'Normal Day' : dayType;
}
