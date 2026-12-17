import type { Employee, PayrollSettings } from '../context/PayrollContext';

export type EpfPart = 'A' | 'C' | 'E' | 'F';

type EpfEmployee = Pick<Employee, 'nationality' | 'dateOfBirth'>;

export function isValidBirthDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function getEmployeeEpfPart(employee: EpfEmployee, payrollMonth: string): EpfPart {
  const citizen = employee.nationality?.trim().toLowerCase() === 'malaysian';
  const birthDate = employee.dateOfBirth?.trim();
  if (!birthDate || !isValidBirthDate(birthDate)) return citizen ? 'A' : 'F';
  // Foreign employees use the non-citizen Part F schedule. Malaysian age-based
  // handling remains available when a valid date of birth is recorded.
  if (!citizen) return 'F';

  const referenceDate = `${payrollMonth}-01`;
  const age = Number(referenceDate.slice(0, 4)) - Number(birthDate.slice(0, 4)) -
    (referenceDate.slice(5) < birthDate.slice(5) ? 1 : 0);
  return age < 60 ? 'A' : 'E';
}

export function calculateEmployeeEpf(
  wages: number,
  part: EpfPart,
  settings: Pick<PayrollSettings, 'epfPartFEmployee' | 'epfPartFEmployer'>,
): { employee: number; employer: number } {
  const wageCents = Math.max(0, Math.round(wages * 100));
  const roundUpShare = (amountCents: number, rateBasisPoints: number) =>
    Math.ceil(amountCents * rateBasisPoints / 1_000_000);
  if (part === 'F') {
    return {
      employee: roundUpShare(wageCents, Math.round(settings.epfPartFEmployee * 100)),
      employer: roundUpShare(wageCents, Math.round(settings.epfPartFEmployer * 100)),
    };
  }
  if (wageCents <= 1_000) return { employee: 0, employer: 0 };

  // Verified equivalent to the Oct 2025 Third Schedule, Parts A, C and E.
  // Up to RM20,000 the amounts use the top of the applicable wage bracket.
  const highWage = wageCents > 500_000;
  const overTableLimit = wageCents > 2_000_000;
  const step = highWage ? 10_000 : 2_000;
  const basis = overTableLimit ? wageCents : Math.ceil(wageCents / step) * step;
  const employeeRate = part === 'A' ? 1100 : part === 'C' ? 550 : 0;
  const employerRate = part === 'A' ? (highWage ? 1200 : 1300) : part === 'C' ? (highWage ? 600 : 650) : 400;
  const employee = roundUpShare(basis, employeeRate);
  const employer = overTableLimit
    ? roundUpShare(basis, employeeRate + employerRate) - employee
    : roundUpShare(basis, employerRate);
  return { employee, employer };
}
