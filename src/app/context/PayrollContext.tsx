import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { getSOCSOContribution, getSIPContribution, getContributionSalary, getGrossContributionSalary } from '../utils/contributionTables';
import { calculateEmployeeEpf, getEmployeeEpfPart, type EpfPart } from '../utils/employeeEpf';
import * as db from '../../lib/database';
import { calculateNetPay } from '../../lib/payrollCalculations';
import { employeeDayType, isForeignEmployee, isNepaleseEmployee } from '../utils/employeeDayType';
import { malaysiaDate, withEmployeeStatusDate } from '../utils/employeeStatus';
import { countAbsenceDays, loadPayrollHolidays, missingPayrollDates, payrollAttendance, payrollMonthDays, readManualPayrollHolidays, usesPublicHolidays } from '../utils/payrollAbsences';

const createLocalId = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `local-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
};

export interface Branch {
  code: string;
  name: string;
  createdAt?: string;
  location: string;
  state?: string;
  address: string;
  contact: string;
  email: string;
  contactPerson: string;
  otRate: number;
  restDayRate: number;
  publicHolidayRate: number;
  status: 'Active' | 'Inactive';
}

export interface Project {
  id: string;
  name: string;
  branchCode: string;
  payStructure: '8+3' | '8+4';
  status: 'Active' | 'Inactive';
  customOtMultiplier?: number;
}

export interface DatabaseStatus {
  isConnected: boolean;
  isBranchesTableMissing: boolean;
}

export interface Employee {
  id: string;
  employeeNo: string;
  fullName: string;
  icNumber: string;
  position: string;
  branch: string;
  branchCode: string;
  projectId?: string;
  basicSalary: number;
  bankName: string;
  accountNumber: string;
  epfNumber: string;
  socsoNumber: string;
  status: 'Active' | 'Inactive';
  createdDate?: string; // Date when employee was added to system (YYYY-MM-DD)
  archivedDate?: string; // Date when employee was archived/deleted (YYYY-MM-DD)
  nationality?: string;
  stateCode?: string;
  dateOfJoin?: string;
  dateOfBirth?: string | null;
  inactiveDate?: string;
  monthlyAllowance?: number;
  gender?: string;
  telephoneNumber?: string;
  residentialAddress?: string;
  normalOtMonthlyTarget?: number;
  workShift?: string;
  otShift?: string;
  offDay?: string;
  paymentStructure?: '8+3' | '8+4';
}

export interface Attendance {
  employeeId: string;
  month: string;
  attendanceDays: number;
  normalDays?: number;
  restDays?: number;
  publicHolidays?: number;
  otHours: number;
  restDayHours: number;
  publicHolidayHours: number;
  otReplacement: number;
  unpaidDays: number;
  unattendanceDays?: number;
  mcDays?: number;
  annualLeaveDays?: number;
  hospitalisationDays?: number;
  maternityDays?: number;
}

export interface DailyAttendance {
  id: string; // employeeId_date
  employeeId: string;
  date: string; // YYYY-MM-DD
  dayType: 'Normal Day' | 'Rest Day' | 'Public Holiday';
  otHours: number;
  leaveType: 'None' | 'Rest' | 'Annual' | 'Maternity' | 'MC' | 'Hospitalization' | 'Unpaid Leave';
  leavePaid: boolean;
  overrideLog?: string;
  duration?: number;
  hasOT?: boolean;
  clockIn?: string;
  clockOut?: string;
  remarks?: string;
}

export interface AttendanceCycle {
  id: string;
  month: string;
  branch: string;
  status: 'Not Created' | 'Draft' | 'Attendance Completed' | 'Ready for Advance' | 'Completed' | 'Locked';
  createdDate: string;
  completedDate?: string;
  generatedFor: 'All Active Employees' | 'Selected Branch';
  copiedFromPreviousMonth: boolean;
}

export interface AdvancePayment {
  employeeId: string;
  month: string;
  attendanceRange: string;
  eligibility: 'Full' | 'Half' | 'None';
  amount: number;
  status: 'Not Generated' | 'Generated' | 'Approved' | 'Regeneration Needed' | 'Sent to Finance' | 'Paid' | 'Bank File Generated';
  paymentDate?: string;
}

const LOCKED_ADVANCE_STATUSES: AdvancePayment['status'][] = [
  'Sent to Finance',
  'Paid',
  'Bank File Generated',
];

const LOCKED_PAYROLL_STATUSES: PayrollRecord['status'][] = [
  'Paid',
  'Bank File Generated',
];

export interface PayrollRecord {
  employeeId: string;
  month: string;
  basicSalary: number;
  monthlyAllowance?: number;
  otPay: number;
  restDayPay: number;
  publicHolidayPay: number;
  otReplacementPay: number;
  grossEarnings: number;
  grossSalary?: number;
  epfEmployee: number;
  epfPart?: EpfPart;
  socsoEmployee: number;
  sipEmployee: number;
  skbbkEmployee: number;
  advance: number;
  salaryDeduction: number;
  totalDeduction: number;
  netSalary: number;
  epfEmployer: number;
  socsoEmployer: number;
  sipEmployer: number;
  skbbkEmployer: number;
  status: 'Draft' | 'Generated' | 'Approved' | 'Finalized' | 'Paid' | 'Bank File Generated';
  paymentMethod?: 'Bank Transfer' | 'Cash' | 'Cheque';
  paymentDate?: string;
  paymentReference?: string;
  manualAdjustment?: number;
  reimbursements?: { type: string; amount: number }[];
  uniformDeduction?: number;
  anomalies?: string[];
  projectName?: string;
  payStructure?: '8+3' | '8+4';
  normalOtHourlyRate?: number;
  normalOtMultiplier?: number;
  restDayHourlyRate?: number;
  restDayMultiplier?: number;
  restDayHoursPerDay?: number;
  restDayOtHourlyRate?: number;
  restDayOtMultiplier?: number;
  publicHolidayHourlyRate?: number;
  publicHolidayMultiplier?: number;
  publicHolidayHoursPerDay?: number;
  publicHolidayOtHourlyRate?: number;
  publicHolidayOtMultiplier?: number;
  daysInMonth?: number;
  statutoryBasis?: number;
  attendanceSnapshot?: Attendance;
  dailyAttendanceSnapshot?: DailyAttendance[];
}

export interface WorkDayRate {
  dayType: string;
  hourlyRate: number;
  multiplier: number;
  hours: number;
  previewDays?: number;
}

export interface PayrollSettings {
  basicSalary: number;
  fullAdvance: number;
  halfAdvance: number;
  minFullAdvanceDays: number;
  minHalfAdvanceDays: number;
  epfRate: number;
  epfEmployerRate: number;
  socsoEmployee: number;
  socsoEmployer: number;
  sipRate: number;
  otRate: number;
  restDayRate: number;
  publicHolidayRate: number;
  salaryDate: number;
  advanceCalculationStartDate: number;
  advanceCalculationEndDate: number;
  advancePaymentDate: number;
  defaultUniformDeduction: number;
  epfPartAEmployee: number;
  epfPartAEmployer: number;
  epfPartCEmployee: number;
  epfPartCEmployer: number;
  epfPartEEmployee: number;
  epfPartEEmployer: number;
  epfPartFEmployee: number;
  epfPartFEmployer: number;
  mcDays: number;
  hospitalisationDays: number;
  annualLeaveDays: number;
  maternityDays: number;
  eightPlusFourData: string;
  eightPlusThreeData: string;
  socsoTableData: string;
  eisTableData: string;
  skbbkTableData: string;
  annualLeaveProRata: boolean;
  statutoryTableUploaded: boolean;
}

interface PayrollContextType {
  employees: Employee[];
  branches: Branch[];
  projects: Project[];
  attendance: Attendance[];
  dailyAttendance: DailyAttendance[];
  attendanceCycles: AttendanceCycle[];
  advances: AdvancePayment[];
  payrolls: PayrollRecord[];
  settings: PayrollSettings;
  isLoading: boolean;
  loadError: string | null;
  retryLoad: () => void;
  addEmployee: (employee: Employee) => Promise<boolean>;
  addEmployees: (employees: Employee[]) => Promise<boolean>;
  replaceImportedEmployee: (employee: Employee) => Promise<void>;
  updateEmployee: (id: string, employee: Partial<Employee>) => Promise<boolean>;
  deleteEmployee: (id: string) => void;
  archiveEmployee: (id: string) => void;
  addBranch: (branch: Branch) => Promise<boolean>;
  updateBranch: (code: string, updates: Partial<Branch>) => Promise<boolean>;
  deleteBranch: (code: string) => Promise<boolean>;
  addProject: (project: Project) => void;
  updateProject: (id: string, updates: Partial<Project>) => void;
  deleteProject: (id: string) => void;
  saveAttendance: (attendance: Attendance) => void;
  saveDailyAttendance: (records: DailyAttendance[]) => void;
  deleteDailyAttendance: (ids: string[]) => void;
  emptyAttendanceMonth: (month: string) => Promise<boolean>;
  getMonthlyAttendance: (employeeId: string, month: string) => Attendance;
  getPayrollAttendanceSummary: (employee: Employee, month: string) => Promise<Attendance>;
  getAdvanceAttendance: (employeeId: string, month: string) => Attendance;
  createAttendanceCycle: (cycle: Omit<AttendanceCycle, 'id' | 'createdDate'>) => void;
  getAttendanceCycle: (month: string, branch?: string) => AttendanceCycle | undefined;
  completeAttendanceCycle: (month: string, branch: string) => void;
  generateAdvances: (month: string, forceRecalculate?: boolean, employeeIds?: string[]) => void;
  createSingleAdvance: (employeeId: string, month: string) => void;
  regenerateAdvance: (employeeId: string, month: string) => Promise<AdvancePayment | undefined>;
  approveAdvance: (employeeId: string, month: string) => void;
  sendAdvancesToFinance: (employeeIds: string[], month: string) => void;
  payAdvance: (employeeId: string, month: string) => void;
  markAdvanceBankFileGenerated: (employeeId: string, month: string) => void;
  deleteAdvanceRecords: (employeeIds: string[], month: string) => void;
  revertAdvanceMonth: (month: string) => Promise<boolean>;
  revertAdvances: (employeeIds: string[], month: string) => Promise<void>;
  generatePayroll: (month: string, branchCode?: string, dryRun?: boolean, employeeId?: string) => Promise<PayrollRecord[]>;
  regeneratePayroll: (month: string, advancesToRefresh: string[]) => Promise<PayrollRecord[]>;
  finalizePayroll: (employeeId: string, month: string) => void;
  updatePayrollAdjustments: (employeeId: string, month: string, reimbursements: {type: string, amount: number}[], uniformDeduction: number) => void;
  approvePayroll: (employeeId: string, month: string) => void;
  payPayroll: (employeeId: string, month: string) => void;
  updatePayroll: (employeeId: string, month: string, updates: Partial<PayrollRecord>) => void;
  generatePaymentList: (employeeIds: string[], month: string) => void;
  confirmPayment: (employeeIds: string[], month: string) => void;
  markAsPaid: (employeeIds: string[], month: string) => void;
  submitPayrollToFinance: (employeeIds: string[], month: string) => void;
  revertPayrollToDraft: (employeeId: string, month: string) => void;
  updateSettings: (settings: Partial<PayrollSettings>) => Promise<void>;
  getCalculatedAttendance: (employeeId: string, month: string) => Attendance;
}

const PayrollContext = createContext<PayrollContextType | undefined>(undefined);


const initialSettings: PayrollSettings = {
  basicSalary: 1700,
  fullAdvance: 400,
  halfAdvance: 250,
  minFullAdvanceDays: 7,
  minHalfAdvanceDays: 5,
  epfRate: 11,
  epfEmployerRate: 13,
  socsoEmployee: 0.5,
  socsoEmployer: 1.75,
  sipRate: 0.2,
  otRate: 7.5,
  restDayRate: 15,
  publicHolidayRate: 22.5,
  salaryDate: 7,
  advanceCalculationStartDate: 1,
  advanceCalculationEndDate: 10,
  advancePaymentDate: 20,
  defaultUniformDeduction: 100,
  epfPartAEmployee: 11,
  epfPartAEmployer: 13,
  epfPartCEmployee: 5.5,
  epfPartCEmployer: 6.5,
  epfPartEEmployee: 0,
  epfPartEEmployer: 4,
  epfPartFEmployee: 2,
  epfPartFEmployer: 2,
  mcDays: 14,
  hospitalisationDays: 60,
  annualLeaveDays: 8,
  maternityDays: 90,
  eightPlusFourData: JSON.stringify([
    { dayType: 'Normal Day', hourlyRate: 8.1731, multiplier: 1.00, hours: 8.00 },
    { dayType: 'Normal Day OT', hourlyRate: 8.1731, multiplier: 1.50, hours: 4.00 },
    { dayType: 'Rest Day', hourlyRate: 8.1731, multiplier: 1.00, hours: 8.00 },
    { dayType: 'Rest Day OT', hourlyRate: 8.1731, multiplier: 2.00, hours: 4.00 },
    { dayType: 'Public Holiday', hourlyRate: 8.1731, multiplier: 2.00, hours: 8.00 },
    { dayType: 'Public Holiday OT', hourlyRate: 8.1731, multiplier: 3.00, hours: 4.00 }
  ]),
  eightPlusThreeData: JSON.stringify([
    { dayType: 'Normal Day', hourlyRate: 8.1731, multiplier: 1.00, hours: 8.00 },
    { dayType: 'Normal Day OT', hourlyRate: 8.1731, multiplier: 1.50, hours: 3.00 },
    { dayType: 'Rest Day', hourlyRate: 8.1731, multiplier: 1.00, hours: 8.00 },
    { dayType: 'Rest Day OT', hourlyRate: 8.1731, multiplier: 2.00, hours: 3.00 },
    { dayType: 'Public Holiday', hourlyRate: 8.1731, multiplier: 2.00, hours: 8.00 },
    { dayType: 'Public Holiday OT', hourlyRate: 8.1731, multiplier: 3.00, hours: 3.00 }
  ]),
  socsoTableData: '',
  eisTableData: '',
  skbbkTableData: '',
  annualLeaveProRata: false,
  statutoryTableUploaded: false,
};

export const PayrollProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const pendingAttendanceWrites = useRef<Promise<boolean>[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [attendance, setAttendance] = useState<Attendance[]>([]);
  const [dailyAttendance, setDailyAttendance] = useState<DailyAttendance[]>([]);
  const [attendanceCycles, setAttendanceCycles] = useState<AttendanceCycle[]>([]);
  const [advances, setAdvances] = useState<AdvancePayment[]>([]);
  const [payrolls, setPayrolls] = useState<PayrollRecord[]>([]);
  const [settings, setSettings] = useState<PayrollSettings>(initialSettings);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [pendingPayrollRefreshMonths, setPendingPayrollRefreshMonths] = useState<string[]>([]);
  const retryLoad = () => {
    setIsLoading(true);
    setLoadError(null);
    setLoadAttempt(attempt => attempt + 1);
  };

  useEffect(() => {
    let cancelled = false;
    const loadData = async () => {
      setIsLoading(true);
      setLoadError(null);
      try {
        const [loadedEmployees, loadedBranches, loadedProjects, loadedAttendance,
          loadedDaily, loadedCycles, loadedAdvances, loadedPayrolls, loadedSettings] = await Promise.all([
          db.fetchEmployees(), db.fetchBranches(), db.fetchProjects(), db.fetchAttendance(),
          db.fetchDailyAttendance(), db.fetchAttendanceCycles(), db.fetchAdvancePayments(),
          db.fetchPayrollRecords(), db.fetchPayrollSettings(),
        ]);
        if (cancelled) return;
        // Empty results are authoritative; never restore sample or cached records.
        setEmployees(loadedEmployees.map(employee => {
          const workShift = employee.workShift || '07:00-15:00';
          return {
            ...employee,
            workShift,
            otShift: employee.otShift || (workShift === '19:00-03:00' ? '03:00-07:00' : '15:00-19:00'),
          };
        }));
        setBranches(loadedBranches);
        setProjects(loadedProjects);
        setAttendance(loadedAttendance);
        setDailyAttendance(loadedDaily);
        setAttendanceCycles(loadedCycles);
        setAdvances(loadedAdvances);
        setPayrolls(loadedPayrolls);
        setSettings(loadedSettings || initialSettings);
      } catch (error) {
        if (!cancelled) {
          console.error('Failed to load payroll data:', error);
          setLoadError(error instanceof Error ? error.message : 'Unable to load data from the database.');
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };
    void loadData();
    return () => { cancelled = true; };
  }, [loadAttempt]);

  // Sync employees to localStorage whenever they change
  useEffect(() => {
    if (!isLoading) {
      localStorage.setItem('payroll_employees', JSON.stringify(employees));
      console.log('%c💾 Employees synced to localStorage:', 'color: #3b82f6;', employees.length);
    }
  }, [employees, isLoading]);

  // Sync branches to localStorage whenever they change
  useEffect(() => {
    if (branches.length > 0) {
      localStorage.setItem('payroll_branches', JSON.stringify(branches));
      console.log('%c💾 Branches synced to localStorage:', 'color: #3b82f6;', branches.length);
    }
  }, [branches]);

  // Sync payrolls to localStorage as a durable fallback when Supabase writes are blocked by RLS.
  useEffect(() => {
    if (!isLoading) {
      localStorage.setItem('payroll_records', JSON.stringify(payrolls));
      console.log('%c💾 Payrolls synced to localStorage:', 'color: #3b82f6;', payrolls.length);
    }
  }, [payrolls, isLoading]);

  useEffect(() => {
    if (!isLoading) {
      localStorage.setItem('payroll_daily_attendance', JSON.stringify(dailyAttendance));
      console.log('%c💾 Daily attendance synced to localStorage:', 'color: #3b82f6;', dailyAttendance.length);
    }
  }, [dailyAttendance, isLoading]);

  const addEmployee = async (employee: Employee) => {
    // Auto-set createdDate to today if not provided
    const employeeWithDate = withEmployeeStatusDate({
      ...employee,
      createdDate: employee.createdDate || new Date().toISOString().split('T')[0],
    });

    const saved = await db.createEmployee(employeeWithDate).catch(error => {
      console.error('Failed to create employee:', error);
      return false;
    });
    if (!saved) return false;
    setEmployees(prevEmployees => [employeeWithDate, ...prevEmployees]);
    return true;
  };

  const addEmployees = async (newEmployees: Employee[]) => {
    const employeesWithDate = newEmployees.map(employee => withEmployeeStatusDate({
      ...employee,
      createdDate: employee.createdDate || new Date().toISOString().split('T')[0],
    }));
    setEmployees(prevEmployees => [...employeesWithDate.reverse(), ...prevEmployees]);
    try {
      const savedEmployees = await db.batchCreateEmployees(employeesWithDate);
      if (savedEmployees.length !== employeesWithDate.length) {
        throw new Error('Employee batch could not be saved to the database.');
      }
      setEmployees(prevEmployees => prevEmployees.map(employee =>
        savedEmployees.find(saved => saved.id === employee.id) || employee
      ));
    } catch (error) {
      setEmployees(prevEmployees => prevEmployees.filter(employee => !employeesWithDate.some(created => created.id === employee.id)));
      throw error;
    }
    return true;
  };

  const replaceImportedEmployee = async (employee: Employee) => {
    employee = withEmployeeStatusDate(employee, employees.find(existing => existing.id === employee.id));
    if (!await db.updateEmployee(employee.id, employee)) {
      throw new Error(`Unable to replace employee ${employee.fullName} in the database.`);
    }
    setEmployees(prev => prev.map(existing => existing.id === employee.id ? employee : existing));
  };

  const updateEmployee = async (id: string, updates: Partial<Employee>) => {
    const employeeBeforeEdit = employees.find(employee => employee.id === id);
    const epfProfileChanged = !!employeeBeforeEdit &&
      (['dateOfBirth', 'nationality'] as const)
        .some(field => updates[field] !== undefined && updates[field] !== (employeeBeforeEdit[field] ?? ''));
    if (updates.status !== undefined) {
      updates = { ...updates, ...withEmployeeStatusDate({ status: updates.status, inactiveDate: updates.inactiveDate }, employeeBeforeEdit) };
    }
    const saved = await db.updateEmployee(id, updates).catch(error => {
      console.error('Failed to update employee:', error);
      throw error instanceof Error ? error : new Error('Unable to update employee in the database.');
    });
    if (!saved) return false;
    setEmployees(prevEmployees => prevEmployees.map(emp => emp.id === id ? { ...emp, ...updates } : emp));

    if (epfProfileChanged) {
      const affectedMonths = new Set(payrolls
        .filter(payroll => payroll.employeeId === id && !LOCKED_PAYROLL_STATUSES.includes(payroll.status))
        .map(payroll => payroll.month));
      affectedMonths.forEach(month => {
        localStorage.setItem(`needsRecalculation_${month}`, 'true');
        window.dispatchEvent(new CustomEvent('payrollRecalculationRequired', { detail: { month, employeeId: id } }));
      });
    }
    const salaryChanged = (updates.basicSalary !== undefined && updates.basicSalary !== employeeBeforeEdit?.basicSalary) ||
      (updates.monthlyAllowance !== undefined && updates.monthlyAllowance !== (employeeBeforeEdit?.monthlyAllowance ?? 0));
    const affectedPayrollMonths = salaryChanged
      ? Array.from(new Set(payrolls
        .filter(payroll => payroll.employeeId === id && !['Paid', 'Bank File Generated'].includes(payroll.status))
        .map(payroll => payroll.month)))
      : [];
    if (affectedPayrollMonths.length > 0) {
      setPendingPayrollRefreshMonths(prev => Array.from(new Set([...prev, ...affectedPayrollMonths])));
    }
    return true;
  };

  const deleteEmployee = (id: string) => {
    setEmployees(prevEmployees => prevEmployees.filter(emp => emp.id !== id));
    console.log('💾 Deleting employee from database:', id);
    db.deleteEmployee(id)
      .then(() => console.log('✅ Employee deleted:', id))
      .catch(err => {
        console.error('❌ Failed to delete employee from database:', err);
      });
  };

  const archiveEmployee = (id: string) => {
    const archivedDate = new Date().toISOString().split('T')[0];
    const statusUpdate = withEmployeeStatusDate({ status: 'Inactive' as const }, employees.find(employee => employee.id === id));
    setEmployees(prevEmployees => prevEmployees.map(emp =>
      emp.id === id ? { ...emp, archivedDate, ...statusUpdate } : emp
    ));
    console.log('📦 Archiving employee:', id);
    db.updateEmployee(id, { archivedDate, ...statusUpdate })
      .then(() => console.log('✅ Employee archived:', id))
      .catch(err => {
        console.error('❌ Failed to archive employee in database:', err);
      });
  };

  const addBranch = async (branch: Branch): Promise<boolean> => {
    try {
      const branchWithCreatedAt = {
        ...branch,
        createdAt: branch.createdAt || new Date().toISOString(),
      };
      console.log('%c💾 Saving new branch...', 'color: #3b82f6; font-weight: bold;', {
        code: branchWithCreatedAt.code,
        name: branchWithCreatedAt.name,
        currentBranchCount: branches.length
      });

      // ALWAYS update local state first (for immediate UI update)
      setBranches(prevBranches => {
        const updated = [branchWithCreatedAt, ...prevBranches.filter(existing => existing.code !== branchWithCreatedAt.code)];
        console.log('%c📝 Local state updated:', 'color: #10b981;', updated.length, 'branches');
        return updated;
      });

      // Then try to save to database
      const dbSuccess = await db.saveBranch(branchWithCreatedAt);

      if (dbSuccess) {
        console.log('%c✅ Branch saved to database successfully!', 'color: #10b981; font-weight: bold;', branchWithCreatedAt.name);

        // Reload from database to sync
        const allBranches = await db.fetchBranches();
        if (allBranches.length > 0) {
          setBranches([branchWithCreatedAt, ...allBranches.filter(existing => existing.code !== branchWithCreatedAt.code)]);
          console.log('%c🔄 Synced from database:', 'color: #3b82f6;', allBranches.length, 'branches');
        }
      } else {
        console.warn('%c⚠️ Database save failed, but branch saved locally', 'color: #f59e0b; font-weight: bold;');
        console.warn('%c💡 Run add-branches-table.sql in Supabase to enable database persistence', 'color: #3b82f6;');
      }

      return true; // Return true since local state is updated
    } catch (err) {
      console.error('%c❌ Error during branch save:', 'color: #ef4444; font-weight: bold;', err);
      // Even on error, if local state was updated, consider it a partial success
      return true;
    }
  };

  const updateBranch = (code: string, updates: Partial<Branch>) => {
    setBranches(prevBranches => {
      const updated = prevBranches.map(br => {
        if (br.code === code) {
          const updatedBranch = { ...br, ...updates };
          // Save to database
          db.saveBranch(updatedBranch).catch(err => {
            console.error('Failed to update branch in database:', err);
          });

          // If branch name changed, update all employees assigned to this branch
          if (updates.name && updates.name !== br.name) {
            setEmployees(prevEmployees => {
              const updatedEmployees = prevEmployees.map(emp => {
                if (emp.branchCode === code) {
                  const updatedEmployee = { ...emp, branch: updates.name };
                  // Update employee in database
                  db.updateEmployee(emp.id, updatedEmployee).catch(err => {
                    console.error('Failed to update employee branch name in database:', err);
                  });
                  return updatedEmployee;
                }
                return emp;
              });
              return updatedEmployees;
            });
          }

          if (updates.status === 'Inactive' && br.status !== 'Inactive') {
            setEmployees(prevEmployees => prevEmployees.map(emp => {
              if (emp.branchCode !== code || emp.status === 'Inactive') return emp;
              const updatedEmployee = withEmployeeStatusDate({ ...emp, status: 'Inactive' as const }, emp);
              db.updateEmployee(emp.id, { status: updatedEmployee.status, inactiveDate: updatedEmployee.inactiveDate }).catch(err => {
                console.error('Failed to deactivate branch employee in database:', err);
              });
              return updatedEmployee;
            }));
          }

          // Branch deactivation temporarily disables its assigned staff. When the
          // branch is activated again, restore non-archived staff to Active so
          // they become available for attendance, assignments, and payroll again.
          if (updates.status === 'Active' && br.status === 'Inactive') {
            setEmployees(prevEmployees => prevEmployees.map(emp => {
              if (emp.branchCode !== code || emp.archivedDate || emp.status === 'Active') return emp;
              const updatedEmployee = withEmployeeStatusDate({ ...emp, status: 'Active' as const }, emp);
              db.updateEmployee(emp.id, { status: updatedEmployee.status, inactiveDate: updatedEmployee.inactiveDate }).catch(err => {
                console.error('Failed to reactivate branch employee in database:', err);
              });
              return updatedEmployee;
            }));
          }

          return updatedBranch;
        }
        return br;
      });
      return updated;
    });
  };

  const deleteBranch = (code: string) => {
    setBranches(prevBranches => prevBranches.filter(br => br.code !== code));
    db.deleteBranch(code).catch(err => {
      console.error('Failed to delete branch from database:', err);
    });
  };

  const addProject = (project: Project) => {
    const updated = [...projects, project];
    setProjects(updated);
    localStorage.setItem('payroll_projects', JSON.stringify(updated));
    db.createProject(project).catch(err => console.error('Failed to save project to DB:', err));
  };

  const updateProject = (id: string, updates: Partial<Project>) => {
    const updated = projects.map(p => p.id === id ? { ...p, ...updates } : p);
    setProjects(updated);
    localStorage.setItem('payroll_projects', JSON.stringify(updated));
    db.updateProject(id, updates).catch(err => console.error('Failed to update project in DB:', err));
  };

  const deleteProject = (id: string) => {
    const updated = projects.filter(p => p.id !== id);
    setProjects(updated);
    localStorage.setItem('payroll_projects', JSON.stringify(updated));
    db.deleteProject(id).catch(err => console.error('Failed to delete project from DB:', err));
  };

  const buildMonthlyAttendance = (
    employeeId: string,
    month: string,
    sourceDailyAttendance: DailyAttendance[] = dailyAttendance,
    sourceAttendance: Attendance[] = attendance
  ): Attendance => {
    const legacy = sourceAttendance.find(a => a.employeeId === employeeId && a.month === month);
    const employeeDaily = sourceDailyAttendance.filter(d => d.employeeId === employeeId && d.date.startsWith(month));
    const emptyAttendance: Attendance = {
      employeeId,
      month,
      attendanceDays: 0,
      normalDays: 0,
      restDays: 0,
      publicHolidays: 0,
      otHours: 0,
      restDayHours: 0,
      publicHolidayHours: 0,
      otReplacement: 0,
      unpaidDays: 0,
      mcDays: 0,
      annualLeaveDays: 0,
      hospitalisationDays: 0,
      maternityDays: 0,
    };

    if (employeeDaily.length === 0) {
      return emptyAttendance;
    }

    const monthly: Attendance = {
      employeeId,
      month,
      attendanceDays: 0,
      normalDays: 0,
      restDays: 0,
      publicHolidays: 0,
      otHours: 0,
      restDayHours: 0,
      publicHolidayHours: 0,
      otReplacement: legacy?.otReplacement || 0,
      unpaidDays: 0,
      mcDays: 0,
      annualLeaveDays: 0,
      hospitalisationDays: 0,
      maternityDays: 0,
    };

    const employee = employees.find(item => item.id === employeeId);
    employeeDaily.forEach(savedRecord => {
      const record = {
        ...savedRecord,
        // Older calendar rows may not have these fields. Treat them as a
        // normal paid attendance record instead of accidentally counting the
        // day as unpaid and excluding it from advance eligibility.
        leaveType: savedRecord.leaveType || 'None' as DailyAttendance['leaveType'],
        leavePaid: savedRecord.leavePaid ?? true,
        dayType: employeeDayType(employee, savedRecord.dayType),
        ...(isForeignEmployee(employee) && !['None', 'Unpaid Leave', 'Rest'].includes(savedRecord.leaveType || 'None')
          ? { leaveType: 'Unpaid Leave' as const, leavePaid: false }
          : {})
      };
      const duration = record.duration || 1;

      if (record.leaveType !== 'None' && record.leaveType !== 'Rest') {
        if (!record.leavePaid) {
          monthly.unpaidDays += duration;
        } else {
          monthly.attendanceDays += duration;
          if (record.leaveType === 'Annual') monthly.annualLeaveDays = (monthly.annualLeaveDays || 0) + duration;
          if (record.leaveType === 'MC') monthly.mcDays = (monthly.mcDays || 0) + duration;
          if (record.leaveType === 'Hospitalization') monthly.hospitalisationDays = (monthly.hospitalisationDays || 0) + duration;
          if (record.leaveType === 'Maternity') monthly.maternityDays = (monthly.maternityDays || 0) + duration;
        }
      } else {
        monthly.attendanceDays += duration;
        if (record.dayType === 'Normal Day') monthly.normalDays = (monthly.normalDays || 0) + duration;
        if (record.dayType === 'Rest Day') monthly.restDays = (monthly.restDays || 0) + duration;
        if (record.dayType === 'Public Holiday') monthly.publicHolidays = (monthly.publicHolidays || 0) + duration;
      }

      if (record.dayType === 'Normal Day') monthly.otHours += record.otHours;
      else if (record.dayType === 'Rest Day') monthly.restDayHours += record.otHours;
      else if (record.dayType === 'Public Holiday') monthly.publicHolidayHours += record.otHours;
    });

    return monthly;
  };

  const getMonthlyAttendance = (employeeId: string, month: string): Attendance => {
    return getCalculatedAttendance(employeeId, month);
  };

  const getAdvanceAttendance = (employeeId: string, month: string): Attendance => {
    const startDay = Math.min(31, Math.max(1, Number(settings.advanceCalculationStartDate) || 1));
    const endDay = Math.min(31, Math.max(startDay, Number(settings.advanceCalculationEndDate) || 10));
    const periodDailyAttendance = dailyAttendance.filter(record => {
      if (record.employeeId !== employeeId || !record.date.startsWith(month)) return false;
      const day = Number(record.date.slice(8, 10));
      return day >= startDay && day <= endDay;
    });
    return buildMonthlyAttendance(employeeId, month, periodDailyAttendance, attendance);
  };

  const upsertAttendanceRecords = (records: Attendance[]) => {
    if (records.length === 0) return;

    setAttendance(prevAttendance => {
      const updated = [...prevAttendance];
      records.forEach(record => {
        const existing = updated.findIndex(att => att.employeeId === record.employeeId && att.month === record.month);
        if (existing >= 0) updated[existing] = record;
        else updated.push(record);
      });
      return updated;
    });

    db.batchSaveAttendance(records).catch(err => {
      console.error('Failed to sync attendance records to database:', err);
    });
  };

  const saveAttendance = (newAttendance: Attendance) => {
    setAttendance(prevAttendance => {
      const existing = prevAttendance.findIndex(
        att => att.employeeId === newAttendance.employeeId && att.month === newAttendance.month
      );

      if (existing >= 0) {
        const updated = [...prevAttendance];
        updated[existing] = newAttendance;
        return updated;
      } else {
        return [...prevAttendance, newAttendance];
      }
    });

    // Save to database
    db.saveAttendance(newAttendance).catch(err => {
      console.error('Failed to save attendance to database:', err);
    });

    const existingPayroll = payrolls.find(payroll =>
      payroll.employeeId === newAttendance.employeeId && payroll.month === newAttendance.month
    );
    if (existingPayroll && !LOCKED_PAYROLL_STATUSES.includes(existingPayroll.status)) {
      localStorage.setItem(`needsRecalculation_${newAttendance.month}`, 'true');
      window.dispatchEvent(new CustomEvent('payrollRecalculationRequired', {
        detail: { month: newAttendance.month, employeeId: newAttendance.employeeId },
      }));
    }
  };

  const saveDailyAttendance = (records: DailyAttendance[]) => {
    const mergedDailyAttendance = [...dailyAttendance];
    records = records.map(record => ({
      ...record,
      dayType: employeeDayType(employees.find(employee => employee.id === record.employeeId), record.dayType),
    }));
    records.forEach(record => {
      const index = mergedDailyAttendance.findIndex(r => r.id === record.id);
      if (index >= 0) {
        mergedDailyAttendance[index] = record;
      } else {
        mergedDailyAttendance.push(record);
      }
    });

    setDailyAttendance(mergedDailyAttendance);
    localStorage.setItem('payroll_daily_attendance', JSON.stringify(mergedDailyAttendance));

    // Persist the date-level records in Supabase so another device can load them.
    const attendanceWrite = db.saveDailyAttendance(records).catch(err => {
      console.error('Failed to save daily attendance to database:', err);
      return false;
    });
    pendingAttendanceWrites.current.push(attendanceWrite);

    const affectedKeys = new Set(records.map(record => `${record.employeeId}|${record.date.slice(0, 7)}`));
    const syncedMonthlyAttendance = Array.from(affectedKeys).map(key => {
      const [employeeId, month] = key.split('|');
      return buildMonthlyAttendance(employeeId, month, mergedDailyAttendance, attendance);
    });
    upsertAttendanceRecords(syncedMonthlyAttendance);

    // Attendance edits invalidate generated advances. Keep the prior amount visible,
    // but require an explicit regeneration so the approval/audit trail is clear.
    const advancesToSync = Array.from(affectedKeys).map(key => {
      const [employeeId, month] = key.split('|');
      const existingAdvance = advances.find(item => item.employeeId === employeeId && item.month === month);
      if (!existingAdvance || existingAdvance.status === 'Not Generated' || LOCKED_ADVANCE_STATUSES.includes(existingAdvance.status)) return null;
      return { ...existingAdvance, status: 'Regeneration Needed' as const };
    }).filter(Boolean) as AdvancePayment[];

    if (advancesToSync.length > 0) {
      setAdvances(prev => prev.map(advance => advancesToSync.find(updated => updated.employeeId === advance.employeeId && updated.month === advance.month) || advance));
      db.batchSaveAdvances(advancesToSync).catch(err => {
        console.error('Failed to sync advance eligibility after attendance change:', err);
      });
    }

    // Auto-create attendance cycle if it doesn't exist for the affected months
    const payrollRegenerationMonths = Array.from(new Set(
      records
        .filter(record => {
          const payroll = payrolls.find(item =>
            item.employeeId === record.employeeId && item.month === record.date.slice(0, 7)
          );
          return payroll && !LOCKED_PAYROLL_STATUSES.includes(payroll.status);
        })
        .map(record => record.date.slice(0, 7))
    ));
    const affectedMonths = Array.from(new Set(records.map(r => r.date.slice(0, 7))));
    payrollRegenerationMonths.forEach(targetMonth => {
      localStorage.setItem(`needsRecalculation_${targetMonth}`, 'true');
      window.dispatchEvent(new CustomEvent('payrollRecalculationRequired', {
        detail: { month: targetMonth },
      }));
    });
    
    affectedMonths.forEach(targetMonth => {
      const existingCycle = attendanceCycles.find(c => c.month === targetMonth && c.branch === 'ALL');
      if (!existingCycle) {
        const newCycle: AttendanceCycle = {
          id: createLocalId(),
          month: targetMonth,
          branch: 'ALL',
          status: 'Draft',
          createdDate: new Date().toISOString().split('T')[0],
          generatedFor: 'All Active Employees',
          copiedFromPreviousMonth: false,
        };

        // Get target active employees to build default attendance records for them
        const targetEmployees = employees
          .filter(e => e.status === 'Active' && !e.archivedDate)
          .filter(e => {
            // If employee has no createdDate, include them (legacy employees)
            if (!e.createdDate) return true;
            // Only include if employee was created on or before this month
            return e.createdDate <= targetMonth + '-01';
          });

        // Determine which employees already have monthly attendance in this batch or in state
        const newAttendanceRecords: Attendance[] = [];
        targetEmployees.forEach(emp => {
          // Check if this employee's attendance is already in the batch being saved
          const isSavedInBatch = syncedMonthlyAttendance.some(att => att.employeeId === emp.id && att.month === targetMonth);
          if (isSavedInBatch) return;

          // Check if it already exists in the global attendance state
          const existsInGlobal = attendance.some(att => att.employeeId === emp.id && att.month === targetMonth);
          if (existsInGlobal) return;

          // Otherwise create a default zeroed record
          newAttendanceRecords.push({
            employeeId: emp.id,
            month: targetMonth,
            attendanceDays: 0,
            otHours: 0,
            restDayHours: 0,
            publicHolidayHours: 0,
            otReplacement: 0,
            unpaidDays: 0,
            mcDays: 0,
            annualLeaveDays: 0,
            hospitalisationDays: 0,
            maternityDays: 0,
          });
        });

        // Update cycles state
        setAttendanceCycles(prev => [...prev, newCycle]);
        db.createAttendanceCycle(newCycle).catch(err => {
          console.error('Failed to auto-create attendance cycle in database:', err);
        });

        if (newAttendanceRecords.length > 0) {
          setAttendance(prev => [...prev, ...newAttendanceRecords]);
          db.batchSaveAttendance(newAttendanceRecords).catch(err => {
            console.error('Failed to auto-save default attendance records in database:', err);
          });
        }
      }
    });
  };

  const deleteDailyAttendance = (ids: string[]) => {
    if (ids.length === 0) return;

    const recordsToDelete = dailyAttendance.filter(record => ids.includes(record.id));
    const remainingDailyAttendance = dailyAttendance.filter(record => !ids.includes(record.id));

    setDailyAttendance(remainingDailyAttendance);
    localStorage.setItem('payroll_daily_attendance', JSON.stringify(remainingDailyAttendance));
    const attendanceWrite = db.deleteDailyAttendance(ids).catch(err => {
      console.error('Failed to delete daily attendance from database:', err);
      return false;
    });
    pendingAttendanceWrites.current.push(attendanceWrite);

    const affectedKeys = new Set(recordsToDelete.map(record => `${record.employeeId}|${record.date.slice(0, 7)}`));
    const syncedMonthlyAttendance = Array.from(affectedKeys).map(key => {
      const [employeeId, month] = key.split('|');
      return buildMonthlyAttendance(employeeId, month, remainingDailyAttendance, attendance);
    });
    upsertAttendanceRecords(syncedMonthlyAttendance);

    // Deleting attendance also changes the advance eligibility. Keep the
    // previously generated amount for audit visibility, but require an explicit
    // regeneration before it can be approved again.
    const advancesToInvalidate = Array.from(affectedKeys)
      .map(key => {
        const [employeeId, month] = key.split('|');
        const existingAdvance = advances.find(item => item.employeeId === employeeId && item.month === month);
        if (!existingAdvance || existingAdvance.status === 'Not Generated' || LOCKED_ADVANCE_STATUSES.includes(existingAdvance.status)) return null;
        return { ...existingAdvance, status: 'Regeneration Needed' as const };
      })
      .filter(Boolean) as AdvancePayment[];

    if (advancesToInvalidate.length > 0) {
      setAdvances(prev => prev.map(advance =>
        advancesToInvalidate.find(updated => updated.employeeId === advance.employeeId && updated.month === advance.month) || advance
      ));
      db.batchSaveAdvances(advancesToInvalidate).catch(err => {
        console.error('Failed to mark advance for regeneration after attendance deletion:', err);
      });
    }

    // A deletion changes the payroll inputs just like an attendance edit.
    // Only editable payrolls should receive the regeneration flag; submitted
    // finance snapshots remain locked to their original attendance.
    Array.from(affectedKeys).forEach(key => {
      const [employeeId, month] = key.split('|');
      const payroll = payrolls.find(item => item.employeeId === employeeId && item.month === month);
      if (!payroll || LOCKED_PAYROLL_STATUSES.includes(payroll.status)) return;
      localStorage.setItem(`needsRecalculation_${month}`, 'true');
      window.dispatchEvent(new CustomEvent('payrollRecalculationRequired', {
        detail: { month, employeeId },
      }));
    });
  };

  const emptyAttendanceMonth = async (month: string) => {
    const previousDailyAttendance = dailyAttendance;
    const previousAttendance = attendance;
    const remainingDailyAttendance = dailyAttendance.filter(record => !record.date.startsWith(month));
    const remainingAttendance = attendance.filter(record => record.month !== month);

    setDailyAttendance(remainingDailyAttendance);
    setAttendance(remainingAttendance);
    localStorage.setItem('payroll_daily_attendance', JSON.stringify(remainingDailyAttendance));

    const [dailyDeleted, monthlyDeleted] = await Promise.all([
      db.deleteDailyAttendanceByMonth(month),
      db.deleteAttendanceByMonth(month),
    ]);

    if (!dailyDeleted || !monthlyDeleted) {
      setDailyAttendance(previousDailyAttendance);
      setAttendance(previousAttendance);
      localStorage.setItem('payroll_daily_attendance', JSON.stringify(previousDailyAttendance));
      throw new Error('Unable to empty attendance for this month in the database.');
    }

    const hasEditablePayroll = payrolls.some(payroll =>
      payroll.month === month && !LOCKED_PAYROLL_STATUSES.includes(payroll.status)
    );
    if (hasEditablePayroll) {
      localStorage.setItem(`needsRecalculation_${month}`, 'true');
      window.dispatchEvent(new CustomEvent('payrollRecalculationRequired', {
        detail: { month },
      }));
    }

    return true;
  };

  const createAttendanceCycle = (cycleData: Omit<AttendanceCycle, 'id' | 'createdDate'>) => {
    const newCycle: AttendanceCycle = {
      ...cycleData,
      id: createLocalId(),
      createdDate: new Date().toISOString().split('T')[0],
    };

    // Get all active employees for this cycle. Attendance periods are selected
    // explicitly by the admin, so creation date must not hide valid records.
    const targetEmployees = (cycleData.generatedFor === 'All Active Employees'
      ? employees.filter(e => e.status === 'Active' && !e.archivedDate)
      : employees.filter(e => e.status === 'Active' && !e.archivedDate && e.branchCode === cycleData.branch));

    let newAttendance: Attendance[] = [];

    // Copy previous month data if requested
    if (cycleData.copiedFromPreviousMonth) {
      const [year, month] = cycleData.month.split('-').map(Number);
      const prevMonth = new Date(year, month - 2, 1);
      const prevMonthStr = `${prevMonth.getFullYear()}-${String(prevMonth.getMonth() + 1).padStart(2, '0')}`;

      // For each target employee, copy their previous month data or create new
      newAttendance = targetEmployees.map(emp => {
        const prevAtt = attendance.find(a => a.employeeId === emp.id && a.month === prevMonthStr);
        if (prevAtt) {
          return {
            ...prevAtt,
            month: cycleData.month,
          };
        } else {
          // If no previous data, create new with zeros
          return {
            employeeId: emp.id,
            month: cycleData.month,
            attendanceDays: 0,
            otHours: 0,
            restDayHours: 0,
            publicHolidayHours: 0,
            otReplacement: 0,
            unpaidDays: 0,
          };
        }
      });
    } else {
      // Create new attendance records with zeros for all target employees
      newAttendance = targetEmployees.map(emp => ({
        employeeId: emp.id,
        month: cycleData.month,
        attendanceDays: 0,
        otHours: 0,
        restDayHours: 0,
        publicHolidayHours: 0,
        otReplacement: 0,
        unpaidDays: 0,
      }));
    }

    // Add new attendance records and cycle
    setAttendance(prev => [...prev, ...newAttendance]);
    setAttendanceCycles(prev => [...prev, newCycle]);

    // Save to database
    db.createAttendanceCycle(newCycle).catch(err => {
      console.error('Failed to save attendance cycle to database:', err);
    });

    db.batchSaveAttendance(newAttendance).catch(err => {
      console.error('Failed to save attendance records to database:', err);
    });
  };

  const getAttendanceCycle = (month: string, branch?: string) => {
    return attendanceCycles.find(c => c.month === month && (branch ? c.branch === branch : c.branch === 'ALL'));
  };

  const completeAttendanceCycle = (month: string, branch: string) => {
    let updatedCycle: AttendanceCycle | null = null;

    setAttendanceCycles(prevCycles => prevCycles.map(c => {
      if (c.month === month && c.branch === branch) {
        updatedCycle = { ...c, status: 'Attendance Completed' as const, completedDate: new Date().toISOString().split('T')[0] };
        return updatedCycle;
      }
      return c;
    }));

    // Save to database
    if (updatedCycle) {
      db.updateAttendanceCycle(updatedCycle.id, {
        status: updatedCycle.status,
        completedDate: updatedCycle.completedDate,
      }).catch(err => {
        console.error('Failed to update attendance cycle in database:', err);
      });
    }
  };

  const generateAdvances = (month: string, forceRecalculate: boolean = false, employeeIds?: string[]) => {
    // Calculate records before updating React state so the exact same payload is persisted to Supabase.
    let monthAttendance: Attendance[] = employees.map(emp => getAdvanceAttendance(emp.id, month));
    if (employeeIds && employeeIds.length > 0) {
      monthAttendance = monthAttendance.filter(a => employeeIds.includes(a.employeeId));
    }

    const currentAdvances = advances;
    const monthDate = new Date(month + '-01');
    const monthName = monthDate.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
    const advancesToSave = monthAttendance.map(att => {
      const existingAdvance = currentAdvances.find(a => a.employeeId === att.employeeId && a.month === month);
      const employee = employees.find(e => e.id === att.employeeId);
      if (!employee || employee.archivedDate) return null;
      if (!forceRecalculate && existingAdvance) return null;
      if (forceRecalculate && !existingAdvance) return null;
      if (existingAdvance && LOCKED_ADVANCE_STATUSES.includes(existingAdvance.status)) return null;

      const eligibility: 'Full' | 'Half' | 'None' = att.attendanceDays >= settings.minFullAdvanceDays
        ? 'Full'
        : att.attendanceDays >= settings.minHalfAdvanceDays ? 'Half' : 'None';
      const amount = eligibility === 'Full' ? settings.fullAdvance : eligibility === 'Half' ? settings.halfAdvance : 0;

      return {
        employeeId: att.employeeId,
        month,
        attendanceRange: `1st-10th ${monthName}`,
        eligibility,
        amount,
        status: forceRecalculate ? existingAdvance!.status : 'Generated' as const,
        paymentDate: forceRecalculate ? existingAdvance!.paymentDate : undefined,
      };
    }).filter(Boolean) as AdvancePayment[];

    if (forceRecalculate) {
      const updatedEmployeeIds = advancesToSave.map(a => a.employeeId);
      setAdvances(prev => [
        ...prev.filter(a => a.month !== month || !updatedEmployeeIds.includes(a.employeeId)),
        ...advancesToSave,
      ]);
    } else if (advancesToSave.length > 0) {
      setAdvances(prev => [...prev, ...advancesToSave]);
    }

    // Save attendance records to state and database
    // Save advances to database
    if (advancesToSave.length > 0) {
      db.batchSaveAdvances(advancesToSave).catch(err => {
        console.error('Failed to save advances to database:', err);
      });
    }
  };

  const createSingleAdvance = (employeeId: string, month: string) => {
    const existingAdvance = advances.find(adv => adv.employeeId === employeeId && adv.month === month);
    if (existingAdvance) return;

    // Get employee attendance for eligibility calculation
    const att = getAdvanceAttendance(employeeId, month);
    const attendanceDays = att.attendanceDays || 0;

    // Calculate eligibility
    let eligibility: 'Full' | 'Half' | 'None' = 'None';
    let amount = 0;

    if (attendanceDays >= settings.minFullAdvanceDays) {
      eligibility = 'Full';
      amount = settings.fullAdvance;
    } else if (attendanceDays >= settings.minHalfAdvanceDays) {
      eligibility = 'Half';
      amount = settings.halfAdvance;
    }

    const monthDate = new Date(month + '-01');
    const monthName = monthDate.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });

    const newAdvance: AdvancePayment = {
      employeeId,
      month,
      attendanceRange: `1st-10th ${monthName}`,
      eligibility,
      amount,
      status: 'Generated',
    };

    // Add to advances state
    setAdvances(prev => [...prev, newAdvance]);

    // Save to database
    db.saveAdvancePayment(newAdvance).catch(err => {
      console.error('Failed to save advance to database:', err);
    });
  };

  const regenerateAdvance = async (employeeId: string, month: string) => {
    const currentAdvance = advances.find(adv => adv.employeeId === employeeId && adv.month === month);
    if (!currentAdvance) return;
    if (LOCKED_ADVANCE_STATUSES.includes(currentAdvance.status)) {
      throw new Error('This advance was sent to Finance or completed and cannot be regenerated.');
    }
    const writes = pendingAttendanceWrites.current.splice(0);
    const results = await Promise.all(writes);
    if (results.some(saved => !saved)) {
      throw new Error('An attendance change was not saved. Save attendance successfully before regenerating.');
    }
    const savedDaily = await db.fetchDailyAttendance(employeeId, month);
    const startDay = Math.min(31, Math.max(1, Number(settings.advanceCalculationStartDate) || 1));
    const endDay = Math.min(31, Math.max(startDay, Number(settings.advanceCalculationEndDate) || 10));
    const att = buildMonthlyAttendance(employeeId, month, savedDaily.filter(record => {
      const day = Number(record.date.slice(8, 10));
      return day >= startDay && day <= endDay;
    }), []);
    const eligibility: 'Full' | 'Half' | 'None' = att.attendanceDays >= settings.minFullAdvanceDays
      ? 'Full'
      : att.attendanceDays >= settings.minHalfAdvanceDays ? 'Half' : 'None';
    const updatedAdvance: AdvancePayment = {
      ...currentAdvance,
      eligibility,
      amount: eligibility === 'Full' ? settings.fullAdvance : eligibility === 'Half' ? settings.halfAdvance : 0,
      status: 'Generated',
      paymentDate: undefined,
    };
    const saved = await db.saveAdvancePayment(updatedAdvance);
    if (!saved) throw new Error('Unable to save the regenerated advance. Please try again.');
    setDailyAttendance(prev => [
      ...prev.filter(record => record.employeeId !== employeeId || !record.date.startsWith(month)),
      ...savedDaily,
    ]);
    setAdvances(prev => prev.map(adv => adv.employeeId === employeeId && adv.month === month ? updatedAdvance : adv));
    return updatedAdvance;
  };

  const approveAdvance = (employeeId: string, month: string) => {
    const currentAdvance = advances.find(adv => adv.employeeId === employeeId && adv.month === month);
    if (!currentAdvance) return;
    const updatedAdvance: AdvancePayment = { ...currentAdvance, status: 'Approved', paymentDate: `${month}-20` };

    setAdvances(prevAdvances => prevAdvances.map(adv =>
      adv.employeeId === employeeId && adv.month === month ? updatedAdvance : adv
    ));

    // Save to database
    if (updatedAdvance) {
      db.saveAdvancePayment(updatedAdvance).catch(err => {
        console.error('Failed to save advance to database:', err);
      });
    }
  };

  const sendAdvancesToFinance = (employeeIds: string[], month: string) => {
    const updatedAdvances = advances
      .filter(adv => adv.month === month && employeeIds.includes(adv.employeeId) && adv.status === 'Approved')
      .map(adv => ({ ...adv, status: 'Sent to Finance' as const }));
    if (updatedAdvances.length === 0) return;
    setAdvances(prev => prev.map(adv => updatedAdvances.find(updated => updated.employeeId === adv.employeeId && updated.month === adv.month) || adv));
    db.batchSaveAdvances(updatedAdvances).catch(err => console.error('Failed to send advances to finance:', err));
  };

  const payAdvance = (employeeId: string, month: string) => {
    const currentAdvance = advances.find(adv => adv.employeeId === employeeId && adv.month === month);
    if (!currentAdvance) return;
    const updatedAdvance: AdvancePayment = { ...currentAdvance, status: 'Paid' };

    setAdvances(prevAdvances => prevAdvances.map(adv =>
      adv.employeeId === employeeId && adv.month === month ? updatedAdvance : adv
    ));

    // Save to database
    if (updatedAdvance) {
      db.saveAdvancePayment(updatedAdvance).catch(err => {
        console.error('Failed to save advance to database:', err);
      });
    }
  };

  const markAdvanceBankFileGenerated = (employeeId: string, month: string) => {
    const currentAdvance = advances.find(adv => adv.employeeId === employeeId && adv.month === month);
    if (!currentAdvance) return;
    const updatedAdvance: AdvancePayment = { ...currentAdvance, status: 'Bank File Generated' };

    setAdvances(prevAdvances => prevAdvances.map(adv =>
      adv.employeeId === employeeId && adv.month === month ? updatedAdvance : adv
    ));
    db.saveAdvancePayment(updatedAdvance).catch(err => {
      console.error('Failed to save bank-file advance status to database:', err);
    });
  };

  const deleteAdvanceRecords = (employeeIds: string[], month: string) => {
    const deletableIds = employeeIds.filter(employeeId => {
      const advance = advances.find(item => item.employeeId === employeeId && item.month === month);
      return !advance || !LOCKED_ADVANCE_STATUSES.includes(advance.status);
    });
    if (deletableIds.length === 0) return;
    setAdvances(prevAdvances => {
      const filtered = prevAdvances.filter(adv =>
        !(adv.month === month && deletableIds.includes(adv.employeeId))
      );
      return filtered;
    });
    db.deleteAdvancePayments(deletableIds, month).catch(err => {
      console.error('Failed to delete advance records from database:', err);
    });
  };

  const revertAdvanceMonth = async (month: string) => {
    if (advances.some(advance => advance.month === month && LOCKED_ADVANCE_STATUSES.includes(advance.status))) {
      throw new Error('Advances sent to Finance or completed cannot be reverted.');
    }
    const previousAdvances = advances;
    setAdvances(prev => prev.filter(advance => advance.month !== month));
    const deleted = await db.deleteAllAdvancePayments(month);
    if (!deleted) {
      setAdvances(previousAdvances);
      throw new Error('Unable to revert advance payments in the database.');
    }
    return true;
  };

  const revertAdvances = async (employeeIds: string[], month: string) => {
    const selectedIds = new Set(employeeIds);
    if (selectedIds.size === 0) return;
    const lockedSelections = advances.filter(advance =>
      selectedIds.has(advance.employeeId) && advance.month === month && LOCKED_ADVANCE_STATUSES.includes(advance.status)
    );
    if (lockedSelections.length > 0) {
      throw new Error('Advances sent to Finance or completed cannot be reverted.');
    }
    const writes = await Promise.all(pendingAttendanceWrites.current.splice(0));
    if (writes.some(saved => !saved)) {
      throw new Error('An attendance change was not saved. Save attendance successfully before reverting.');
    }
    // Refresh first so a failed attendance read never deletes an advance.
    const refreshedAttendance = (await Promise.all(
      [...selectedIds].map(employeeId => db.fetchDailyAttendance(employeeId, month))
    )).flat();
    const deleted = await db.deleteAdvancePayments([...selectedIds], month);
    if (!deleted) throw new Error('Unable to revert selected advances in the database.');
    setDailyAttendance(prev => [
      ...prev.filter(record => !selectedIds.has(record.employeeId) || !record.date.startsWith(month)),
      ...refreshedAttendance,
    ]);
    // With no saved advance, the page displays Not Generated and calculates live.
    setAdvances(prev => prev.filter(advance => advance.month !== month || !selectedIds.has(advance.employeeId)));
  };

  const getCalculatedAttendance = (employeeId: string, month: string): Attendance => {
    const financePayroll = payrolls.find(payroll =>
      payroll.employeeId === employeeId && payroll.month === month &&
      (payroll.status === 'Paid' || payroll.status === 'Bank File Generated')
    );
    if (financePayroll?.attendanceSnapshot) return financePayroll.attendanceSnapshot;

    const emp = employees.find(e => e.id === employeeId);
    if (!emp) {
      return {
        employeeId, month, attendanceDays: 0, normalDays: 0, otHours: 0, restDayHours: 0,
        publicHolidayHours: 0, otReplacement: 0, unpaidDays: 0, mcDays: 0, annualLeaveDays: 0, hospitalisationDays: 0, maternityDays: 0
      };
    }

    const empDaily = dailyAttendance.filter(d => d.employeeId === emp.id && d.date.startsWith(month));
    const project = emp.projectId ? projects.find(p => p.id === emp.projectId) : null;
    // Calculate from daily records when this employee has them. Do not let a
    // different employee's daily record force this employee to zero: older
    // monthly attendance rows are still valid fallbacks for advance eligibility
    // and must remain aligned with the summary shown to the admin.
    if (empDaily.length > 0) {
      let attendanceDays = 0, normalDays = 0, restDays = 0, publicHolidays = 0;
      let otHours = 0, restDayHours = 0, publicHolidayHours = 0;
      let unpaidDays = 0, mcDays = 0, annualLeaveDays = 0, hospitalisationDays = 0, maternityDays = 0;

      if (empDaily.length > 0) {

      empDaily.forEach(savedRecord => {
        const record = {
          ...savedRecord,
          leaveType: savedRecord.leaveType || 'None' as DailyAttendance['leaveType'],
          leavePaid: savedRecord.leavePaid ?? true,
          dayType: employeeDayType(emp, savedRecord.dayType),
          ...(isForeignEmployee(emp) && !['None', 'Unpaid Leave', 'Rest'].includes(savedRecord.leaveType || 'None')
            ? { leaveType: 'Unpaid Leave' as const, leavePaid: false }
            : {})
        };
        const duration = record.duration || 1;
        if (record.leaveType !== 'None' && record.leaveType !== 'Rest') {
          if (!record.leavePaid) unpaidDays += duration;
          else {
            attendanceDays += duration;
            if (record.leaveType === 'MC') mcDays += duration;
            if (record.leaveType === 'Annual') annualLeaveDays += duration;
            if (record.leaveType === 'Hospitalization') hospitalisationDays += duration;
            if (record.leaveType === 'Maternity') maternityDays += duration;
          }
        } else {
          attendanceDays += duration;
          if (record.dayType === 'Normal Day') normalDays += duration;
          if (record.dayType === 'Rest Day') restDays += duration;
          if (record.dayType === 'Public Holiday') publicHolidays += duration;
        }
        // Keep the actual recorded OT. The employee's 8+3/8+4 structure only
        // supplies default times and rates; it must not cap edited attendance.
        const recordedOtHours = Math.max(Number(record.otHours) || 0, 0);
        if (record.dayType === 'Normal Day') otHours += recordedOtHours;
        else if (record.dayType === 'Rest Day') restDayHours += recordedOtHours;
        else if (record.dayType === 'Public Holiday') publicHolidayHours += recordedOtHours;
      });
      }

      return { 
        employeeId: emp.id, 
        month, 
        attendanceDays, 
        normalDays, 
        restDays, 
        publicHolidays, 
        otHours, 
        restDayHours, 
        publicHolidayHours, 
        otReplacement: 0, 
        unpaidDays, 
        mcDays, 
        annualLeaveDays, 
        hospitalisationDays, 
        maternityDays 
      };
    }

    const legacy = attendance.find(a => a.employeeId === emp.id && a.month === month);
    
    const migrateOt = (val: number | undefined, defaultVal: number) => {
      if (val === undefined) return defaultVal;
      return val > 31 ? val / 8 : val;
    };

    if (legacy) {
      const normalDays = legacy.normalDays || legacy.attendanceDays || 0;
      const normalDaysOnly = employeeDayType(emp, 'Rest Day') === 'Normal Day';
      const foreignEmployee = isForeignEmployee(emp);
      return { 
        employeeId: emp.id, 
        month, 
        attendanceDays: legacy.attendanceDays ?? 0, 
        normalDays: normalDaysOnly ? legacy.attendanceDays ?? normalDays : normalDays,
        restDays: normalDaysOnly ? 0 : legacy.restDays ?? 0,
        publicHolidays: normalDaysOnly ? 0 : legacy.publicHolidays ?? 0,
        otHours: migrateOt(legacy.otHours, 0) + (normalDaysOnly ? migrateOt(legacy.restDayHours, 0) + migrateOt(legacy.publicHolidayHours, 0) : 0),
        restDayHours: normalDaysOnly ? 0 : migrateOt(legacy.restDayHours, 0),
        publicHolidayHours: normalDaysOnly ? 0 : migrateOt(legacy.publicHolidayHours, 0),
        otReplacement: legacy.otReplacement ?? 0, 
        unpaidDays: legacy.unpaidDays ?? 0, 
        mcDays: foreignEmployee ? 0 : legacy.mcDays ?? 0,
        annualLeaveDays: foreignEmployee ? 0 : legacy.annualLeaveDays ?? 0,
        hospitalisationDays: foreignEmployee ? 0 : legacy.hospitalisationDays ?? 0,
        maternityDays: foreignEmployee ? 0 : legacy.maternityDays ?? 0
      };
    }

    return {
      employeeId: emp.id, month, attendanceDays: 0, normalDays: 0, otHours: 0, restDayHours: 0,
      publicHolidayHours: 0, otReplacement: 0, unpaidDays: 0, mcDays: 0, annualLeaveDays: 0, hospitalisationDays: 0, maternityDays: 0
    };
  };

  const buildPayrollAttendanceSummaries = async (
    month: string,
    periodEmployees: Employee[],
    sourceDaily: DailyAttendance[],
    recordedDatesByEmployee: ReadonlyMap<string, ReadonlySet<string>>,
  ) => {
    const today = malaysiaDate();
    const manualHolidays = readManualPayrollHolidays();
    const attendanceInputs = periodEmployees.map(employee => ({
      employee,
      missingDates: missingPayrollDates(employee, month, recordedDatesByEmployee.get(employee.id) ?? new Set(), today),
    }));
    const holidays = attendanceInputs.some(({ employee, missingDates }) =>
      usesPublicHolidays(employee) && missingDates.some(date => !manualHolidays.has(date))
    ) ? await loadPayrollHolidays(month.slice(0, 4)) : [];
    return attendanceInputs.map(({ employee, missingDates }) => {
      const branch = branches.find(item => item.code === employee.branchCode);
      const summary = buildMonthlyAttendance(employee.id, month, sourceDaily);
      const absenceDays = countAbsenceDays(employee, missingDates, branch, holidays, manualHolidays);
      return { ...summary, unattendanceDays: summary.unpaidDays + absenceDays };
    });
  };

  const getPayrollAttendanceSummary = async (employee: Employee, month: string) => {
    const matchingPayroll = payrolls.find(record => record.employeeId === employee.id && record.month === month);
    if (matchingPayroll && LOCKED_PAYROLL_STATUSES.includes(matchingPayroll.status)) {
      return payrollAttendance(matchingPayroll, getMonthlyAttendance(employee.id, month));
    }
    const employeeDaily = dailyAttendance.filter(record => record.employeeId === employee.id && record.date.startsWith(`${month}-`));
    const recordedDates = new Set(employeeDaily.map(record => record.date));
    const [summary] = await buildPayrollAttendanceSummaries(month, [employee], employeeDaily, new Map([[employee.id, recordedDates]]));
    return summary;
  };

  const calculatePayroll = async (
    month: string,
    branchCode?: string,
    employeeId?: string,
    regeneration?: { savedDaily: DailyAttendance[]; currentAdvances: AdvancePayment[] },
  ): Promise<PayrollRecord[]> => {
    // ── Step 1: Build attendance from the same daily source used by Attendance/Advance tabs ──
    const sourceDaily = regeneration?.savedDaily ?? dailyAttendance;
    const recordedDatesByEmployee = new Map<string, Set<string>>();
    for (const record of sourceDaily) {
      if (!record.date.startsWith(`${month}-`)) continue;
      const recordedDates = recordedDatesByEmployee.get(record.employeeId) ?? new Set<string>();
      recordedDates.add(record.date);
      recordedDatesByEmployee.set(record.employeeId, recordedDates);
    }
    const existingPayrolls = new Map(payrolls
      .filter(payroll => payroll.month === month)
      .map(payroll => [payroll.employeeId, payroll]));
    const eligibleEmployees = employees
      .filter(employee => {
        const existing = existingPayrolls.get(employee.id);
        return employee.status === 'Active' &&
          !employee.archivedDate &&
          projects.some(project => project.id === employee.projectId) &&
          (!branchCode || employee.branchCode === branchCode) &&
          (!employeeId || employee.id === employeeId) &&
          (!existing || !LOCKED_PAYROLL_STATUSES.includes(existing.status)) &&
          // Existing drafts still need updating if their last attendance entry was deleted.
          (regeneration ? Boolean(existing) : Boolean(existing) || recordedDatesByEmployee.has(employee.id));
      });

    if (eligibleEmployees.length === 0) return [];

    const monthAttendance = await buildPayrollAttendanceSummaries(month, eligibleEmployees, sourceDaily, recordedDatesByEmployee);

    // ── Step 2: Days in the pay month ────────────────────────────────────────
    const daysInMonth = payrollMonthDays(month);

    // ── Parse pay structure tables from settings ──────────────────────────────
    let eightPlusFourTable: any[] = [];
    let eightPlusThreeTable: any[] = [];
    try { eightPlusFourTable = settings.eightPlusFourData ? JSON.parse(settings.eightPlusFourData) : []; } catch {}
    try { eightPlusThreeTable = settings.eightPlusThreeData ? JSON.parse(settings.eightPlusThreeData) : []; } catch {}

    const getTableRow = (table: WorkDayRate[], dayType: string, fallback: Partial<WorkDayRate> = {}): WorkDayRate => {
      const row = table.find(r => r.dayType === dayType);
      return {
        dayType,
        hourlyRate: Number(row?.hourlyRate ?? fallback.hourlyRate ?? 0),
        multiplier: Number(row?.multiplier ?? fallback.multiplier ?? 1),
        hours: Number(row?.hours ?? fallback.hours ?? 0),
      };
    };

    const calculateNewPayrolls = () => {
      return monthAttendance.map(att => {
        const employee = employees.find(e => e.id === att.employeeId);
        if (!employee || employee.status !== 'Active' || employee.archivedDate) return null;
        const existingPayroll = existingPayrolls.get(att.employeeId);
        const advance = (regeneration?.currentAdvances ?? advances).find(a =>
          a.employeeId === att.employeeId &&
          a.month === month &&
          ['Approved', 'Sent to Finance', 'Paid', 'Bank File Generated'].includes(a.status)
        );

        // ── Determine pay structure from project ──────────────────────────────
        const project = employee.projectId ? projects.find(p => p.id === employee.projectId) : null;
        const payStructure = (employee.nationality || '').trim().toLowerCase() === 'malaysian' ? '8+3' : '8+4';
        const table = payStructure === '8+3' ? eightPlusThreeTable : eightPlusFourTable;

        // ── Basic salary & rates ──────────────────────────────────────────────
        const basicSalary = employee.basicSalary;
        const monthlyAllowance = Math.max(0, Number(employee.monthlyAllowance) || 0);
        const dailyRate = basicSalary / daysInMonth;
        const employeeHourlyFallback = (basicSalary / 26) / 8;
        const normalOtRow = getTableRow(table, 'Normal Day OT', { hourlyRate: employeeHourlyFallback, multiplier: 1.5, hours: payStructure === '8+3' ? 3 : 4 });
        const restDayRow = getTableRow(table, 'Rest Day', { hourlyRate: employeeHourlyFallback, multiplier: 1, hours: 8 });
        const restDayOtRow = getTableRow(table, 'Rest Day OT', { hourlyRate: employeeHourlyFallback, multiplier: 2, hours: payStructure === '8+3' ? 3 : 4 });
        const phRow = getTableRow(table, 'Public Holiday', { hourlyRate: employeeHourlyFallback, multiplier: 2, hours: 8 });
        const phOtRow = getTableRow(table, 'Public Holiday OT', { hourlyRate: employeeHourlyFallback, multiplier: 3, hours: payStructure === '8+3' ? 3 : 4 });

        // ── Step 3: Unpaid days deduction ─────────────────────────────────────
        const unpaidDeduction = dailyRate * att.unattendanceDays;

        // ── Step 4: Calculate all wage components ─────────────────────────────
        // Normal Day OT: attendance hours × saved hourly rate × saved/custom multiplier.
        const normalOtMult = project?.customOtMultiplier ?? normalOtRow.multiplier;
        const otPay = att.otHours * normalOtRow.hourlyRate * normalOtMult;

        // Rest Day
        const restDayMult = restDayRow.multiplier;
        const restDayOtMult = restDayOtRow.multiplier;
        const restDayBasePay = (att.restDays || 0) * restDayRow.hours * restDayRow.hourlyRate * restDayMult;
        const restDayOtPay = att.restDayHours * restDayOtRow.hourlyRate * restDayOtMult;
        const restDayPay = restDayBasePay + restDayOtPay;

        // Public Holiday
        const phMult = phRow.multiplier;
        const phOtMult = phOtRow.multiplier;
        const phBasePay = (att.publicHolidays || 0) * phRow.hours * phRow.hourlyRate * phMult;
        const phOtPay = att.publicHolidayHours * phOtRow.hourlyRate * phOtMult;
        const publicHolidayPay = phBasePay + phOtPay;

        // OT Replacement (day-off in lieu): 1 day's pay = basic/26 per the flowchart note
        const otReplacementPay = att.otReplacement * (basicSalary / 26);

        // Reimbursements & adjustments (preserved from previous generate)
        let reimbursements = existingPayroll?.reimbursements || [];
        
        const configuredUniformDeduction = Math.max(0, Number(settings.defaultUniformDeduction) || 0);
        // When a uniform deduction is already applied, regeneration should pick up
        // the current company setting. Employees without one remain unchanged.
        let uniformDeduction = existingPayroll && Number(existingPayroll.uniformDeduction || 0) > 0
          ? configuredUniformDeduction
          : Number(existingPayroll?.uniformDeduction || 0);

        // Auto-add Uniform deduction if it's their first month and first time generating
        if (employee.createdDate && employee.createdDate.startsWith(month) && !existingPayroll) {
          uniformDeduction = configuredUniformDeduction;
        }
        
        const sumReimbursements = reimbursements.reduce((sum, r) => sum + r.amount, 0);
        const manualAdjustment = existingPayroll?.manualAdjustment || 0;

        // ── Step 5: Gross Pay ─────────────────────────────────────────────────
        const grossEarnings = basicSalary + monthlyAllowance + otPay + restDayPay + publicHolidayPay + otReplacementPay + sumReimbursements + manualAdjustment;

        // ── Step 6: EPF ───────────────────────────────────────────────────────
        // EPF is based on basic salary after unpaid-day deduction.
        const epfContributionBasis = Math.max(0, basicSalary - unpaidDeduction);
        // SOCSO/SIP continue to use gross earnings after unpaid-day deduction.
        const statutoryBasis = Math.max(0, grossEarnings - unpaidDeduction);
        const epfPart = getEmployeeEpfPart(employee, month);
        const { employee: epfEmployee, employer: epfEmployer } = calculateEmployeeEpf(epfContributionBasis, epfPart, settings);

        // ── Step 7: SOCSO / EIS ───────────────────────────────────────────────
        let socsoTableData: any;
        let eisTableData: any;
        try { socsoTableData = settings.socsoTableData ? JSON.parse(settings.socsoTableData) : undefined; } catch {}
        try { eisTableData = settings.eisTableData ? JSON.parse(settings.eisTableData) : undefined; } catch {}

        const socso = getSOCSOContribution(statutoryBasis, socsoTableData);
        const socsoEmployee = socso.employee;
        const socsoEmployer = socso.employer;

        const sip = isNepaleseEmployee(employee)
          ? { employee: 0, employer: 0 }
          : getSIPContribution(statutoryBasis, eisTableData);
        const sipEmployee = sip.employee;
        const sipEmployer = sip.employer;

        // ── Step 8: Total deductions & Net Pay ────────────────────────────────
        const totalDeduction = epfEmployee + socsoEmployee + sipEmployee + (advance?.amount || 0) + unpaidDeduction + uniformDeduction;
        const netSalary = calculateNetPay(grossEarnings, totalDeduction);

        // ── Step 9: Anomaly Detection ─────────────────────────────────────────
        const anomalies: string[] = [];

        const mcDays = att.mcDays || 0;
        const mcLimit = settings.mcDays || 14;
        if (mcDays > mcLimit) anomalies.push(`MC Overage (${mcDays}/${mcLimit} days)`);

        if (att.otHours > 104) anomalies.push(`OT Hours Excessive (${att.otHours}h > 104h)`);
        if (epfPart === 'E') anomalies.push('Employee EPF Exempt (Part E)');

        const prevMonthDate = new Date(month + '-01');
        prevMonthDate.setMonth(prevMonthDate.getMonth() - 1);
        const prevMonthStr = prevMonthDate.toISOString().slice(0, 7);
        const prevPayroll = payrolls.find(p => p.employeeId === employee.id && p.month === prevMonthStr);
        const prevAttendance = getCalculatedAttendance(employee.id, prevMonthStr);
        
        if (prevPayroll && prevPayroll.grossEarnings > 0 && prevAttendance.attendanceDays > 0) {
          const variance = Math.abs((grossEarnings - prevPayroll.grossEarnings) / prevPayroll.grossEarnings);
          if (variance > 0.20) anomalies.push(`Large Variance vs Last Month (${(variance * 100).toFixed(0)}%)`);
        }

        return {
          employeeId: att.employeeId,
          month,
          basicSalary,
          monthlyAllowance,
          otPay,
          restDayPay,
          publicHolidayPay,
          otReplacementPay,
          grossEarnings,
          grossSalary: grossEarnings,
          epfEmployee,
          epfPart,
          socsoEmployee,
          sipEmployee,
          advance: advance?.amount || 0,
          salaryDeduction: unpaidDeduction,
          totalDeduction,
          netSalary,
          epfEmployer,
          socsoEmployer,
          sipEmployer,
          status: (() => {
            if (!existingPayroll) return 'Draft' as const;
            if (existingPayroll.status === 'Finalized') {
              const isChanged = Math.abs(existingPayroll.grossEarnings - grossEarnings) > 0.01 || Math.abs(existingPayroll.totalDeduction - totalDeduction) > 0.01;
              if (isChanged) return 'Draft' as const;
            }
            return existingPayroll.status;
          })(),
          paymentMethod: existingPayroll?.paymentMethod,
          paymentDate: existingPayroll?.paymentDate,
          paymentReference: existingPayroll?.paymentReference,
          manualAdjustment,
          reimbursements,
          uniformDeduction,
          anomalies,
          projectName: project?.name || 'Unassigned',
          payStructure,
          normalOtHourlyRate: normalOtRow.hourlyRate,
          normalOtMultiplier: normalOtMult,
          restDayHourlyRate: restDayRow.hourlyRate,
          restDayMultiplier: restDayMult,
          restDayHoursPerDay: restDayRow.hours,
          restDayOtHourlyRate: restDayOtRow.hourlyRate,
          restDayOtMultiplier: restDayOtMult,
          publicHolidayHourlyRate: phRow.hourlyRate,
          publicHolidayMultiplier: phMult,
          publicHolidayHoursPerDay: phRow.hours,
          publicHolidayOtHourlyRate: phOtRow.hourlyRate,
          publicHolidayOtMultiplier: phOtMult,
          daysInMonth,
          statutoryBasis,
          attendanceSnapshot: att,
        };
      }).filter(Boolean) as PayrollRecord[];
    };

    return calculateNewPayrolls();
  };

  const applyGeneratedPayrolls = (month: string, payrollsToSave: PayrollRecord[]) => {
    setPayrolls(prevPayrolls => {
      const generatedIds = new Set(payrollsToSave.map(payroll => payroll.employeeId));
      const otherPayrolls = prevPayrolls.filter(p => p.month !== month || !generatedIds.has(p.employeeId));
      return [...otherPayrolls, ...payrollsToSave];
    });
  };

  const generatePayroll = async (month: string, branchCode?: string, dryRun = false, employeeId?: string): Promise<PayrollRecord[]> => {
    const payrollsToSave = await calculatePayroll(month, branchCode, employeeId);
    if (!dryRun && payrollsToSave.length > 0) {
      if (!await db.batchSavePayrolls(payrollsToSave)) {
        throw new Error('Unable to save payroll. Please try again.');
      }
      applyGeneratedPayrolls(month, payrollsToSave);
    }
    return payrollsToSave;
  };

  const regeneratePayroll = async (month: string, advancesToRefresh: string[]) => {
    const writes = await Promise.all(pendingAttendanceWrites.current.splice(0));
    if (writes.some(saved => !saved)) {
      throw new Error('An attendance change was not saved. Save attendance successfully before regenerating.');
    }

    const savedDaily = await db.fetchDailyAttendance(undefined, month);
    const refreshedAdvances = new Map<string, AdvancePayment>();
    for (const employeeId of advancesToRefresh) {
      const updated = await regenerateAdvance(employeeId, month);
      if (updated) refreshedAdvances.set(employeeId, updated);
    }
    const currentAdvances = advances.map(advance =>
      advance.month === month ? refreshedAdvances.get(advance.employeeId) ?? advance : advance
    );
    const records = await calculatePayroll(month, undefined, undefined, { savedDaily, currentAdvances });
    if (records.length === 0) return records;
    if (!await db.batchSavePayrolls(records)) {
      throw new Error('Unable to save regenerated payroll. Please try again.');
    }
    applyGeneratedPayrolls(month, records);
    const regeneratedIds = new Set(records.map(record => record.employeeId));
    const monthlySummaries = records.map(record => buildMonthlyAttendance(record.employeeId, month, savedDaily));
    setAttendance(prev => [
      ...prev.filter(record => record.month !== month || !regeneratedIds.has(record.employeeId)),
      ...monthlySummaries,
    ]);
    setDailyAttendance(prev => [
      ...prev.filter(record => !record.date.startsWith(`${month}-`)),
      ...savedDaily,
    ]);
    return records;
  };

  // Employee salary edits must flow through the same payroll calculation used
  // by Payroll Processing and Reporting once the employee state is updated.
  useEffect(() => {
    if (pendingPayrollRefreshMonths.length === 0) return;
    const monthsToRefresh = pendingPayrollRefreshMonths;
    setPendingPayrollRefreshMonths([]);
    monthsToRefresh.forEach(month => void generatePayroll(month).catch(error => {
      console.error('Unable to refresh payroll after an employee update:', error);
      localStorage.setItem(`needsRecalculation_${month}`, 'true');
      window.dispatchEvent(new CustomEvent('payrollRecalculationRequired', { detail: { month } }));
    }));
  }, [employees, pendingPayrollRefreshMonths]);

  const finalizePayroll = (employeeId: string, month: string) => {
    let updatedPayroll: PayrollRecord | null = null;

    setPayrolls(prevPayrolls => prevPayrolls.map(p => {
      if (p.employeeId === employeeId && p.month === month) {
        updatedPayroll = { ...p, status: 'Finalized' as const };
        return updatedPayroll;
      }
      return p;
    }));

    // Save to database
    if (updatedPayroll) {
      db.savePayrollRecord(updatedPayroll).catch(err => {
        console.error('Failed to save payroll to database:', err);
      });
    }
  };

  const approvePayroll = (employeeId: string, month: string) => {
    let updatedPayroll: PayrollRecord | null = null;

    setPayrolls(prevPayrolls => prevPayrolls.map(p => {
      if (p.employeeId === employeeId && p.month === month) {
        updatedPayroll = { ...p, status: 'Approved' as const };
        return updatedPayroll;
      }
      return p;
    }));

    // Save to database
    if (updatedPayroll) {
      db.savePayrollRecord(updatedPayroll).catch(err => {
        console.error('Failed to save payroll to database:', err);
      });
    }
  };

  const payPayroll = (employeeId: string, month: string) => {
    let updatedPayroll: PayrollRecord | null = null;

    setPayrolls(prevPayrolls => prevPayrolls.map(p => {
      if (p.employeeId === employeeId && p.month === month) {
        updatedPayroll = {
          ...p,
          status: 'Paid' as const,
          attendanceSnapshot: payrollAttendance(p, getCalculatedAttendance(employeeId, month)),
          dailyAttendanceSnapshot: dailyAttendance.filter(record => record.employeeId === employeeId && record.date.startsWith(month)),
        };
        return updatedPayroll;
      }
      return p;
    }));

    // Save to database
    if (updatedPayroll) {
      db.savePayrollRecord(updatedPayroll).catch(err => {
        console.error('Failed to save payroll to database:', err);
      });
    }
  };

  const submitPayrollToFinance = (employeeIds: string[], month: string) => {
    const updatedPayrolls: PayrollRecord[] = [];
    setPayrolls(prev => prev.map(payroll => {
      if (payroll.month !== month || !employeeIds.includes(payroll.employeeId)) return payroll;
      const updated = {
        ...payroll,
        status: 'Paid' as const,
        attendanceSnapshot: payrollAttendance(payroll, getCalculatedAttendance(payroll.employeeId, month)),
        dailyAttendanceSnapshot: dailyAttendance.filter(record => record.employeeId === payroll.employeeId && record.date.startsWith(month)),
      };
      updatedPayrolls.push(updated);
      return updated;
    }));
    if (updatedPayrolls.length > 0) {
      db.batchSavePayrolls(updatedPayrolls).catch(err => console.error('Failed to submit payroll to finance:', err));
    }
  };

  const revertPayrollToDraft = (employeeId: string, month: string) => {
    let updatedPayroll: PayrollRecord | null = null;

    setPayrolls(prevPayrolls => prevPayrolls.map(p => {
      if (p.employeeId === employeeId && p.month === month && ['Paid', 'Bank File Generated'].includes(p.status)) return p;
      if (p.employeeId === employeeId && p.month === month) {
        updatedPayroll = { ...p, status: 'Draft' as const };
        return updatedPayroll;
      }
      return p;
    }));

    if (updatedPayroll) {
      db.savePayrollRecord(updatedPayroll).catch(err => {
        console.error('Failed to save payroll to database:', err);
      });
    }
  };

  const updatePayroll = (employeeId: string, month: string, updates: Partial<PayrollRecord>) => {
    let updatedPayroll: PayrollRecord | null = null;

    setPayrolls(prevPayrolls => prevPayrolls.map(p => {
      if (p.employeeId === employeeId && p.month === month && ['Paid', 'Bank File Generated'].includes(p.status)) return p;
      if (p.employeeId === employeeId && p.month === month) {
        updatedPayroll = { ...p, ...updates, netSalary: Math.max(0, updates.netSalary ?? p.netSalary) };
        return updatedPayroll;
      }
      return p;
    }));

    // Save to database
    if (updatedPayroll) {
      db.savePayrollRecord(updatedPayroll).catch(err => {
        console.error('Failed to save payroll to database:', err);
      });
    }
  };

  const generatePaymentList = (employeeIds: string[], month: string) => {
    const updatedPayrolls: PayrollRecord[] = [];

    setPayrolls(prevPayrolls => prevPayrolls.map(p => {
      if (employeeIds.includes(p.employeeId) && p.month === month) {
        const updated = { ...p, status: 'Paid' as const };
        updatedPayrolls.push(updated);
        return updated;
      }
      return p;
    }));

    // Save to database
    if (updatedPayrolls.length > 0) {
      db.batchSavePayrolls(updatedPayrolls).catch(err => {
        console.error('Failed to save payrolls to database:', err);
      });
    }
  };

  const updatePayrollAdjustments = (employeeId: string, month: string, reimbursements: {type: string, amount: number}[], uniformDeduction: number) => {
    let updatedRecord: PayrollRecord | null = null;
    
    const newPayrolls = payrolls.map(p => {
      if (p.employeeId === employeeId && p.month === month && ['Finalized', 'Paid', 'Bank File Generated'].includes(p.status)) return p;
      if (p.employeeId === employeeId && p.month === month) {
        const sumReimbursements = reimbursements.reduce((sum, r) => sum + r.amount, 0);
        const oldSumReimbursements = (p.reimbursements || []).reduce((sum, r) => sum + r.amount, 0);
        
        const newGrossEarnings = p.grossEarnings - oldSumReimbursements + sumReimbursements;
        const newTotalDeduction = p.totalDeduction - (p.uniformDeduction || 0) + uniformDeduction;
        const newNetSalary = calculateNetPay(newGrossEarnings, newTotalDeduction);

        const updated = {
          ...p,
          reimbursements,
          uniformDeduction,
          grossEarnings: newGrossEarnings,
          grossSalary: newGrossEarnings, // keep in sync
          totalDeduction: newTotalDeduction,
          netSalary: newNetSalary
        };
        updatedRecord = updated;
        return updated;
      }
      return p;
    });

    if (updatedRecord) {
      setPayrolls(newPayrolls);
      db.batchSavePayrolls([updatedRecord]).catch(err => {
        console.error('Failed to save adjustments to database:', err);
      });
    }
  };

  const confirmPayment = (employeeIds: string[], month: string) => {
    const monthDate = new Date(month + '-01');
    const nextMonth = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, settings.salaryDate);
    const paymentDate = nextMonth.toISOString().split('T')[0];
    const updatedPayrolls: PayrollRecord[] = [];

    setPayrolls(prevPayrolls => prevPayrolls.map(p => {
      if (employeeIds.includes(p.employeeId) && p.month === month) {
        const updated = {
          ...p,
          status: 'Paid' as const,
          paymentMethod: 'Bank Transfer' as const,
          paymentDate,
        };
        updatedPayrolls.push(updated);
        return updated;
      }
      return p;
    }));

    // Save to database
    if (updatedPayrolls.length > 0) {
      db.batchSavePayrolls(updatedPayrolls).catch(err => {
        console.error('Failed to save payrolls to database:', err);
      });
    }
  };

  const markAsPaid = (employeeIds: string[], month: string) => {
    const updatedPayrolls: PayrollRecord[] = [];
    const updatedAdvances: AdvancePayment[] = [];

    setPayrolls(prevPayrolls => prevPayrolls.map(p => {
      if (employeeIds.includes(p.employeeId) && p.month === month) {
        const updated = { ...p, status: 'Paid' as const };
        updatedPayrolls.push(updated);
        return updated;
      }
      return p;
    }));

    setAdvances(prevAdvances => prevAdvances.map(adv => {
      if (employeeIds.includes(adv.employeeId) && adv.month === month) {
        const updated = { ...adv, status: 'Paid' as const };
        updatedAdvances.push(updated);
        return updated;
      }
      return adv;
    }));

    // Save to database
    if (updatedPayrolls.length > 0) {
      db.batchSavePayrolls(updatedPayrolls).catch(err => {
        console.error('Failed to save payrolls to database:', err);
      });
    }
    if (updatedAdvances.length > 0) {
      db.batchSaveAdvances(updatedAdvances).catch(err => {
        console.error('Failed to save advances to database:', err);
      });
    }
  };

  const updateSettings = async (newSettings: Partial<PayrollSettings>) => {
    for (const field of ['halfAdvance', 'fullAdvance'] as const) {
      if (newSettings[field] !== undefined && (!Number.isFinite(newSettings[field]) || newSettings[field]! < 0)) {
        throw new Error('Advance amounts must be valid, non-negative numbers.');
      }
    }
    const advancePolicyFields = ['halfAdvance', 'fullAdvance', 'minHalfAdvanceDays', 'minFullAdvanceDays', 'advanceCalculationStartDate', 'advanceCalculationEndDate', 'advancePaymentDate'] as const;
    const advancePolicyChanged = advancePolicyFields.some(field => newSettings[field] !== undefined && Number(newSettings[field]) !== Number(settings[field]));
    const affectedAdvances = advances.filter(advance =>
      advancePolicyChanged &&
      advance.status !== 'Not Generated' &&
      !LOCKED_ADVANCE_STATUSES.includes(advance.status)
    )
      .map(advance => ({ ...advance, status: 'Regeneration Needed' as const }));

    // Invalidate first: if settings cannot be saved, records remain safely
    // flagged rather than leaving previously approved amounts silently stale.
    if (affectedAdvances.length > 0) {
      if (!await db.batchSaveAdvances(affectedAdvances)) {
        throw new Error('Unable to mark affected advances for regeneration. Settings were not saved.');
      }
      setAdvances(prev => prev.map(advance => affectedAdvances.find(affected =>
        affected.employeeId === advance.employeeId && affected.month === advance.month
      ) || advance));
    }
    if (!await db.updatePayrollSettings({ ...settings, ...newSettings })) {
      throw new Error('Unable to save payroll settings. Please try again.');
    }
    setSettings(prev => ({ ...prev, ...newSettings }));
  };

  return (
    <PayrollContext.Provider
      value={{
        employees,
        branches,
        attendance,
        dailyAttendance,
        attendanceCycles,
        advances,
        payrolls,
        settings,
        isLoading,
        loadError,
        retryLoad,
        addEmployee,
        addEmployees,
        replaceImportedEmployee,
        updateEmployee,
        deleteEmployee,
        archiveEmployee,
        addBranch,
        updateBranch,
        deleteBranch,
        projects,
        addProject,
        updateProject,
        deleteProject,
        saveAttendance,
        saveDailyAttendance,
        deleteDailyAttendance,
        emptyAttendanceMonth,
        getMonthlyAttendance,
        getPayrollAttendanceSummary,
        getAdvanceAttendance,
        createAttendanceCycle,
        getAttendanceCycle,
        completeAttendanceCycle,
        generateAdvances,
        createSingleAdvance,
        regenerateAdvance,
        approveAdvance,
        sendAdvancesToFinance,
        payAdvance,
        markAdvanceBankFileGenerated,
        deleteAdvanceRecords,
        revertAdvanceMonth,
        revertAdvances,
        generatePayroll,
        regeneratePayroll,
        finalizePayroll,
        updatePayrollAdjustments,
        approvePayroll,
        payPayroll,
        updatePayroll,
        revertPayrollToDraft,
        generatePaymentList,
        confirmPayment,
        markAsPaid,
        submitPayrollToFinance,
        updateSettings,
        getCalculatedAttendance,
      }}
    >
      {children}
    </PayrollContext.Provider>
  );
};

export const usePayroll = () => {
  const context = useContext(PayrollContext);
  if (context === undefined) {
    throw new Error('usePayroll must be used within a PayrollProvider');
  }
  return context;
};
