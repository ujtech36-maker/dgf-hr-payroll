import type { Employee } from '../context/PayrollContext';

export function malaysiaDate(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(item => item.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function withEmployeeStatusDate<T extends Pick<Employee, 'status' | 'inactiveDate'>>(
  employee: T,
  previous?: Pick<Employee, 'status' | 'inactiveDate'>,
  now = new Date(),
): T & { inactiveDate: string } {
  return {
    ...employee,
    inactiveDate: employee.status === 'Inactive'
      ? previous?.status === 'Inactive' ? employee.inactiveDate ?? previous.inactiveDate ?? '' : malaysiaDate(now)
      : '',
  };
}

export function formatEmployeeStatus(employee: Pick<Employee, 'status' | 'inactiveDate'>): string {
  return employee.status;
}
