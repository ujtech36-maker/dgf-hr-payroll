import { supabase, isSupabaseAvailable } from './supabase';
import type { Employee, Branch, Attendance, AttendanceCycle, AdvancePayment, PayrollRecord, PayrollSettings, Project, DailyAttendance } from '../app/context/PayrollContext';

// =============================================
// EMPLOYEES
// =============================================

export async function fetchEmployees(): Promise<Employee[]> {
  if (!isSupabaseAvailable() || !supabase) throw new Error("Database connection is unavailable.");

  const { data, error } = await supabase
    .from('employees')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) throw new Error("fetchEmployees failed: " + error.message);

  return data.map(emp => ({
    id: emp.id,
    employeeNo: emp.employee_no,
    fullName: emp.full_name,
    icNumber: emp.ic_number || '',
    position: emp.position,
    branch: emp.branch,
    branchCode: emp.branch_code,
    basicSalary: Number(emp.basic_salary),
    bankName: emp.bank_name || '',
    accountNumber: emp.bank_name?.trim().toUpperCase() === 'CASH' ? '-' : (emp.account_number || ''),
    epfNumber: emp.epf_number || '',
    socsoNumber: emp.socso_number || '',
    status: emp.status as 'Active' | 'Inactive',
    createdDate: emp.created_date || undefined,
    archivedDate: emp.archived_date || undefined,
    projectId: emp.project_id || undefined,
    nationality: emp.nationality || '',
    stateCode: emp.state_code || '',
    dateOfJoin: emp.date_of_join || undefined,
    dateOfBirth: emp.date_of_birth || undefined,
    inactiveDate: emp.inactive_date || undefined,
    monthlyAllowance: Number(emp.monthly_allowance) || 0,
    gender: emp.gender || '',
    telephoneNumber: emp.telephone_number || '',
    residentialAddress: emp.residential_address || '',
    normalOtMonthlyTarget: emp.normal_ot_monthly_target == null ? undefined : Number(emp.normal_ot_monthly_target),
    workShift: emp.work_shift || '',
    otShift: emp.ot_shift || '',
    offDay: emp.off_day || 'N/A',
    paymentStructure: emp.payment_structure === '8+3' ? '8+3' : emp.payment_structure === '8+4' ? '8+4' : undefined,
  }));
}

export async function createEmployee(employee: Employee): Promise<boolean> {
  if (!isSupabaseAvailable() || !supabase) return false;

  const { error } = await supabase
    .from('employees')
    .insert({
      id: employee.id,
      employee_no: employee.employeeNo,
      full_name: employee.fullName,
      ic_number: employee.icNumber,
      position: employee.position,
      branch: employee.branch,
      branch_code: employee.branchCode,
      basic_salary: employee.basicSalary,
      bank_name: employee.bankName || null,
      account_number: employee.bankName?.trim().toUpperCase() === 'CASH' ? '-' : (employee.accountNumber || null),
      epf_number: employee.epfNumber || null,
      socso_number: employee.socsoNumber || null,
      status: employee.status,
      created_date: employee.createdDate || null,
      date_of_join: employee.dateOfJoin || null,
      ...(employee.dateOfBirth && employee.dateOfBirth !== '-' ? { date_of_birth: employee.dateOfBirth } : {}),
      inactive_date: employee.inactiveDate || null,
      monthly_allowance: employee.monthlyAllowance ?? 0,
      archived_date: employee.archivedDate || null,
      project_id: employee.projectId || null,
      payment_structure: employee.paymentStructure || (employee.nationality?.toLowerCase() === 'malaysian' ? '8+3' : '8+4'),
      nationality: employee.nationality || null,
      state_code: employee.stateCode || null,
      gender: employee.gender || null,
      telephone_number: employee.telephoneNumber || null,
      residential_address: employee.residentialAddress || null,
      normal_ot_monthly_target: employee.normalOtMonthlyTarget ?? null,
      work_shift: employee.workShift || null,
      ot_shift: employee.otShift || null,
      off_day: employee.offDay || null
    });

  if (error) {
    console.error('Error creating employee:', error);
    return false;
  }
  return true;
}

export async function batchCreateEmployees(employees: Employee[]): Promise<Employee[]> {
  if (!isSupabaseAvailable() || !supabase || employees.length === 0) return [];

  const rows = employees.map(employee => ({
    id: employee.id,
    employee_no: employee.employeeNo,
    full_name: employee.fullName,
    ic_number: employee.icNumber,
    position: employee.position,
    branch: employee.branch,
    branch_code: employee.branchCode,
    basic_salary: employee.basicSalary,
    bank_name: employee.bankName || null,
    account_number: employee.bankName?.trim().toUpperCase() === 'CASH' ? '-' : (employee.accountNumber || null),
    epf_number: employee.epfNumber || null,
    socso_number: employee.socsoNumber || null,
    status: employee.status,
    created_date: employee.createdDate || null,
    date_of_join: employee.dateOfJoin || null,
    inactive_date: employee.inactiveDate || null,
    monthly_allowance: employee.monthlyAllowance ?? 0,
    archived_date: employee.archivedDate || null,
    project_id: employee.projectId || null,
    nationality: employee.nationality || null,
    state_code: employee.stateCode || null,
    gender: employee.gender || null,
    telephone_number: employee.telephoneNumber || null,
    residential_address: employee.residentialAddress || null,
    normal_ot_monthly_target: employee.normalOtMonthlyTarget ?? null,
    work_shift: employee.workShift || null,
    ot_shift: employee.otShift || null,
    off_day: employee.offDay || null,
  }));

  const savedEmployees: Employee[] = [];
  for (let index = 0; index < rows.length; index += 1) {
    let row = rows[index];
    let lastError: any = null;

    // Employee-number validation is enforced by a database trigger. If a
    // stale browser backup calculated the number incorrectly, use the exact
    // next number requested by the database and retry this row.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const { data, error } = await supabase.from('employees').insert(row).select('id, employee_no').single();
      if (!error) {
        savedEmployees.push({ ...employees[index], employeeNo: data?.employee_no || row.employee_no });
        lastError = null;
        break;
      }
      lastError = error;
      const expected = error.message.match(/Next employee number for [A-Z]+ is ([A-Z]+\d{3})/i)?.[1];
      if (!expected) break;
      row = { ...row, employee_no: expected };
    }

    if (lastError) {
      console.error('Error creating employees in batch:', lastError);
      throw new Error(`Employee batch could not be saved to the database: ${lastError.message}`);
    }
  }
  return savedEmployees;
}

export async function updateEmployee(id: string, updates: Partial<Employee>): Promise<boolean> {
  if (!isSupabaseAvailable() || !supabase) {
    throw new Error('Database connection is unavailable. Check the staging Supabase configuration.');
  }

  const dbUpdates: any = {};
  if (updates.employeeNo) dbUpdates.employee_no = updates.employeeNo;
  if (updates.fullName) dbUpdates.full_name = updates.fullName;
  if (updates.icNumber !== undefined) dbUpdates.ic_number = updates.icNumber;
  if (updates.position) dbUpdates.position = updates.position;
  if (updates.branch) dbUpdates.branch = updates.branch;
  if (updates.branchCode) dbUpdates.branch_code = updates.branchCode;
  if (updates.basicSalary !== undefined) dbUpdates.basic_salary = updates.basicSalary;
  if (updates.bankName !== undefined) dbUpdates.bank_name = updates.bankName;
  if (updates.accountNumber !== undefined) dbUpdates.account_number = updates.accountNumber;
  if (updates.bankName?.trim().toUpperCase() === 'CASH') dbUpdates.account_number = '-';
  if (updates.epfNumber !== undefined) dbUpdates.epf_number = updates.epfNumber;
  if (updates.socsoNumber !== undefined) dbUpdates.socso_number = updates.socsoNumber;
  if (updates.status) dbUpdates.status = updates.status;
  if (updates.createdDate !== undefined) dbUpdates.created_date = updates.createdDate;
  if (updates.dateOfJoin !== undefined) dbUpdates.date_of_join = updates.dateOfJoin || null;
  if (updates.dateOfBirth !== undefined) {
    dbUpdates.date_of_birth = updates.dateOfBirth === '-' ? null : updates.dateOfBirth || null;
  }
  if (updates.inactiveDate !== undefined) dbUpdates.inactive_date = updates.inactiveDate || null;
  if (updates.paymentStructure !== undefined) dbUpdates.payment_structure = updates.paymentStructure;
  if (updates.monthlyAllowance !== undefined) dbUpdates.monthly_allowance = updates.monthlyAllowance;
  if ('archivedDate' in updates) dbUpdates.archived_date = updates.archivedDate; // Allow null to clear the field
  if ('projectId' in updates) dbUpdates.project_id = updates.projectId || null;
  if (updates.nationality !== undefined) dbUpdates.nationality = updates.nationality;
  if (updates.stateCode !== undefined) dbUpdates.state_code = updates.stateCode;
  if (updates.gender !== undefined) dbUpdates.gender = updates.gender;
  if (updates.telephoneNumber !== undefined) dbUpdates.telephone_number = updates.telephoneNumber;
  if (updates.residentialAddress !== undefined) dbUpdates.residential_address = updates.residentialAddress;
  if (updates.normalOtMonthlyTarget !== undefined) dbUpdates.normal_ot_monthly_target = updates.normalOtMonthlyTarget;
  if (updates.workShift !== undefined) dbUpdates.work_shift = updates.workShift;
  if (updates.otShift !== undefined) dbUpdates.ot_shift = updates.otShift;
  if (updates.offDay !== undefined) dbUpdates.off_day = updates.offDay;

  const { error } = await supabase
    .from('employees')
    .update(dbUpdates)
    .eq('id', id);

  if (error) {
    console.error('Error updating employee:', error);
    throw new Error(`Unable to update employee in the database: ${error.message}`);
  }
  return true;
}

export async function deleteEmployee(id: string): Promise<boolean> {
  if (!isSupabaseAvailable() || !supabase) return false;

  const { error } = await supabase
    .from('employees')
    .delete()
    .eq('id', id);

  if (error) {
    console.error('Error deleting employee:', error);
    return false;
  }
  return true;
}

// =============================================
// PROJECTS
// =============================================

export async function fetchProjects(): Promise<Project[]> {
  if (!isSupabaseAvailable() || !supabase) throw new Error("Database connection is unavailable.");
  const { data, error } = await supabase
    .from('projects')
    .select('*')
    .order('name');
  if (error) throw new Error("fetchProjects failed: " + error.message);
  return data.map(p => ({
    id: p.id,
    name: p.name,
    branchCode: p.branch_code,
    payStructure: p.pay_structure as '8+3' | '8+4',
    status: p.status as 'Active' | 'Inactive',
    customOtMultiplier: p.custom_ot_multiplier,
  }));
}

export async function createProject(project: Project): Promise<boolean> {
  if (!isSupabaseAvailable() || !supabase) return false;
  const { error } = await supabase
    .from('projects')
    .insert({
      id: project.id,
      name: project.name,
      branch_code: project.branchCode,
      pay_structure: project.payStructure,
      status: project.status,
      custom_ot_multiplier: project.customOtMultiplier || null,
    });
  if (error) {
    console.error('Error creating project:', error);
    return false;
  }
  return true;
}

export async function updateProject(id: string, updates: Partial<Project>): Promise<boolean> {
  if (!isSupabaseAvailable() || !supabase) return false;
  const dbUpdates: any = {};
  if (updates.name) dbUpdates.name = updates.name;
  if (updates.branchCode) dbUpdates.branch_code = updates.branchCode;
  if (updates.payStructure) dbUpdates.pay_structure = updates.payStructure;
  if (updates.status) dbUpdates.status = updates.status;
  if (updates.customOtMultiplier !== undefined) dbUpdates.custom_ot_multiplier = updates.customOtMultiplier;
  const { error } = await supabase
    .from('projects')
    .update(dbUpdates)
    .eq('id', id);
  if (error) {
    console.error('Error updating project:', error);
    return false;
  }
  return true;
}

export async function deleteProject(id: string): Promise<boolean> {
  if (!isSupabaseAvailable() || !supabase) return false;
  const { error } = await supabase
    .from('projects')
    .delete()
    .eq('id', id);
  if (error) {
    console.error('Error deleting project:', error);
    return false;
  }
  return true;
}

// =============================================
// BRANCHES
// =============================================

export async function fetchBranches(): Promise<Branch[]> {
  if (!isSupabaseAvailable() || !supabase) throw new Error("Database connection is unavailable.");

  const { data, error } = await supabase
    .from('branches')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) throw new Error("fetchBranches failed: " + error.message);

  return data.map(br => ({
    code: br.code,
    name: br.name,
    createdAt: br.created_at || undefined,
    location: br.location || '',
    state: br.state || '',
    address: br.address || '',
    contact: br.contact || '',
    email: br.email || '',
    contactPerson: br.contact_person || '',
    otRate: Number(br.ot_rate),
    restDayRate: Number(br.rest_day_rate),
    publicHolidayRate: Number(br.public_holiday_rate),
    status: br.status as 'Active' | 'Inactive',
  }));
}

export async function saveBranch(branch: Branch): Promise<boolean> {
  if (!isSupabaseAvailable() || !supabase) return false;

  const { error } = await supabase
    .from('branches')
    .upsert({
      code: branch.code,
      name: branch.name,
      location: branch.location,
      state: branch.state,
      address: branch.address,
      contact: branch.contact,
      email: branch.email,
      contact_person: branch.contactPerson,
      ot_rate: branch.otRate,
      rest_day_rate: branch.restDayRate,
      public_holiday_rate: branch.publicHolidayRate,
      status: branch.status,
    }, {
      onConflict: 'code'
    });

  if (error) {
    if (error.code === 'PGRST205' || error.message.includes('Could not find')) {
      console.warn('%c⚠️ Branches table does not exist in database', 'color: #f59e0b; font-weight: bold;');
      console.warn('%c📋 To enable database persistence:', 'color: #3b82f6; font-weight: bold;');
      console.warn('%c1. Open Supabase Dashboard: https://app.supabase.com', 'color: #3b82f6;');
      console.warn('%c2. Go to SQL Editor → New Query', 'color: #3b82f6;');
      console.warn('%c3. Run the SQL from add-branches-table.sql file', 'color: #3b82f6;');
      console.warn('%c4. Refresh this page', 'color: #3b82f6;');
      console.warn('%c', 'color: #10b981;');
      console.warn('%c💡 Branches will still work (saved locally) but won\'t persist in database', 'color: #10b981;');
    } else {
      console.error('Error saving branch:', error);
    }
    return false;
  }
  return true;
}

export async function deleteBranch(code: string): Promise<boolean> {
  if (!isSupabaseAvailable() || !supabase) return false;

  const { error } = await supabase
    .from('branches')
    .delete()
    .eq('code', code);

  if (error) {
    console.error('Error deleting branch:', error);
    return false;
  }
  return true;
}

// =============================================
// ATTENDANCE
// =============================================

export async function fetchAttendance(): Promise<Attendance[]> {
  if (!isSupabaseAvailable() || !supabase) throw new Error("Database connection is unavailable.");

  const { data, error } = await supabase
    .from('attendance')
    .select('*')
    .order('month', { ascending: false });

  if (error) throw new Error("fetchAttendance failed: " + error.message);

  return data.map(att => ({
    employeeId: att.employee_id,
    month: att.month,
    attendanceDays: Number(att.attendance_days),
    otHours: Number(att.ot_hours),
    restDayHours: Number(att.rest_day_hours),
    publicHolidayHours: Number(att.public_holiday_hours) || 0,
    otReplacement: Number(att.ot_replacement) || 0,
    unpaidDays: Number(att.unpaid_days) || 0,
    mcDays: Number(att.mc_days) || 0,
    annualLeaveDays: Number(att.annual_leave_days) || 0,
    hospitalisationDays: Number(att.hospitalisation_days) || 0,
    maternityDays: Number(att.maternity_days) || 0,
  }));
}

export async function saveAttendance(attendance: Attendance): Promise<boolean> {
  if (!isSupabaseAvailable() || !supabase) return false;

  const { error } = await supabase
    .from('attendance')
    .upsert({
      employee_id: attendance.employeeId,
      month: attendance.month,
      attendance_days: attendance.attendanceDays,
      ot_hours: attendance.otHours,
      rest_day_hours: attendance.restDayHours,
      public_holiday_hours: attendance.publicHolidayHours || 0,
      ot_replacement: attendance.otReplacement || 0,
      unpaid_days: attendance.unpaidDays || 0,
      mc_days: attendance.mcDays || 0,
      annual_leave_days: attendance.annualLeaveDays || 0,
      hospitalisation_days: attendance.hospitalisationDays || 0,
      maternity_days: attendance.maternityDays || 0,
      updated_at: new Date().toISOString()
    }, {
      onConflict: 'employee_id,month'
    });

  if (error) {
    console.error('Error saving attendance:', error);
    return false;
  }
  return true;
}

export async function deleteAttendanceByMonth(month: string): Promise<boolean> {
  if (!isSupabaseAvailable() || !supabase) return false;

  const { error } = await supabase
    .from('attendance')
    .delete()
    .eq('month', month);

  if (error) {
    console.error('Error deleting monthly attendance:', error);
    return false;
  }
  return true;
}

// Daily attendance is the source used by the calendar and employee timesheet.
// Keep it separate from the monthly summary so date-level edits are shared across devices.
export async function fetchDailyAttendance(employeeId?: string, month?: string): Promise<DailyAttendance[]> {
  if (!isSupabaseAvailable() || !supabase) throw new Error("Database connection is unavailable.");

  let query = supabase
    .from('daily_attendance')
    .select('*')
    .order('date', { ascending: true })
    .order('id', { ascending: true });
  if (employeeId) query = query.eq('employee_id', employeeId);
  if (month) {
    const [year, monthNumber] = month.split('-').map(Number);
    const end = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
    query = query.gte('date', `${month}-01`).lte('date', `${month}-${end}`);
  }
  const pageSize = 500;
  const rows = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await query.range(offset, offset + pageSize - 1);
    if (error) throw new Error("fetchDailyAttendance failed: " + error.message);
    rows.push(...(data || []));
    if (!data || data.length < pageSize) break;
  }

  return rows.map((row: any) => ({
    id: row.id,
    employeeId: row.employee_id,
    date: row.date,
    dayType: row.day_type,
    otHours: Number(row.ot_hours) || 0,
    leaveType: row.leave_type || 'None',
    leavePaid: Boolean(row.leave_paid),
    overrideLog: row.override_log || undefined,
    duration: row.duration == null ? undefined : Number(row.duration),
    hasOT: row.has_ot == null ? undefined : Boolean(row.has_ot),
    clockIn: row.clock_in || undefined,
    clockOut: row.clock_out || undefined,
    remarks: row.remarks || undefined,
  }));
}

export async function saveDailyAttendance(records: DailyAttendance[]): Promise<boolean> {
  if (!isSupabaseAvailable() || !supabase || records.length === 0) return false;

  const dbRecords = records.map(record => ({
    id: record.id,
    employee_id: record.employeeId,
    date: record.date,
    day_type: record.dayType,
    ot_hours: record.otHours || 0,
    leave_type: record.leaveType || 'None',
    leave_paid: record.leavePaid ?? false,
    override_log: record.overrideLog || null,
    duration: record.duration ?? null,
    has_ot: record.hasOT ?? false,
    clock_in: record.clockIn || null,
    clock_out: record.clockOut || null,
    remarks: record.remarks || null,
  }));

  const { error } = await supabase
    .from('daily_attendance')
    .upsert(dbRecords, { onConflict: 'id' });

  if (error) {
    console.error('Error saving daily attendance:', error);
    return false;
  }
  return true;
}

export async function deleteDailyAttendance(ids: string[]): Promise<boolean> {
  if (!isSupabaseAvailable() || !supabase || ids.length === 0) return false;

  const { error } = await supabase
    .from('daily_attendance')
    .delete()
    .in('id', ids);

  if (error) {
    console.error('Error deleting daily attendance:', error);
    return false;
  }
  return true;
}

export async function deleteDailyAttendanceByMonth(month: string): Promise<boolean> {
  if (!isSupabaseAvailable() || !supabase) return false;

  const [year, monthNumber] = month.split('-').map(Number);
  const nextMonthDate = new Date(Date.UTC(year, monthNumber, 1));
  const nextMonth = `${nextMonthDate.getUTCFullYear()}-${String(nextMonthDate.getUTCMonth() + 1).padStart(2, '0')}-01`;

  const { error } = await supabase
    .from('daily_attendance')
    .delete()
    .gte('date', `${month}-01`)
    .lt('date', nextMonth);

  if (error) {
    console.error('Error deleting monthly daily attendance:', error);
    return false;
  }
  return true;
}

// =============================================
// ATTENDANCE CYCLES
// =============================================

export async function fetchAttendanceCycles(): Promise<AttendanceCycle[]> {
  if (!isSupabaseAvailable() || !supabase) throw new Error("Database connection is unavailable.");

  const { data, error } = await supabase
    .from('attendance_cycles')
    .select('*')
    .order('month', { ascending: false });

  if (error) throw new Error("fetchAttendanceCycles failed: " + error.message);

  return data.map(cycle => ({
    id: cycle.id,
    month: cycle.month,
    branch: cycle.branch,
    status: cycle.status as AttendanceCycle['status'],
    createdDate: cycle.created_date,
    completedDate: cycle.completed_date || undefined,
    generatedFor: cycle.generated_for as 'All Active Employees' | 'Selected Branch',
    copiedFromPreviousMonth: cycle.copied_from_previous_month,
  }));
}

export async function createAttendanceCycle(cycle: AttendanceCycle): Promise<boolean> {
  if (!isSupabaseAvailable() || !supabase) return false;

  const { error } = await supabase
    .from('attendance_cycles')
    .insert({
      id: cycle.id,
      month: cycle.month,
      branch: cycle.branch,
      status: cycle.status,
      created_date: cycle.createdDate,
      completed_date: cycle.completedDate || null,
      generated_for: cycle.generatedFor,
      copied_from_previous_month: cycle.copiedFromPreviousMonth,
    });

  if (error) {
    console.error('Error creating attendance cycle:', error);
    return false;
  }
  return true;
}

export async function updateAttendanceCycle(id: string, updates: Partial<AttendanceCycle>): Promise<boolean> {
  if (!isSupabaseAvailable() || !supabase) return false;

  const dbUpdates: any = {};
  if (updates.status) dbUpdates.status = updates.status;
  if (updates.completedDate) dbUpdates.completed_date = updates.completedDate;

  const { error } = await supabase
    .from('attendance_cycles')
    .update(dbUpdates)
    .eq('id', id);

  if (error) {
    console.error('Error updating attendance cycle:', error);
    return false;
  }
  return true;
}

// =============================================
// ADVANCE PAYMENTS
// =============================================

export async function fetchAdvancePayments(): Promise<AdvancePayment[]> {
  if (!isSupabaseAvailable() || !supabase) throw new Error("Database connection is unavailable.");

  const { data, error } = await supabase
    .from('advance_payments')
    .select('*')
    .order('month', { ascending: false });

  if (error) throw new Error("fetchAdvancePayments failed: " + error.message);

  return data.map(adv => ({
    employeeId: adv.employee_id,
    month: adv.month,
    attendanceRange: adv.attendance_range || '',
    eligibility: adv.eligibility as 'Full' | 'Half' | 'None',
    amount: Number(adv.amount),
    status: adv.status as AdvancePayment['status'],
    paymentDate: adv.payment_date || undefined,
  }));
}

export async function saveAdvancePayment(advance: AdvancePayment): Promise<boolean> {
  if (!isSupabaseAvailable() || !supabase) return false;

  const { error } = await supabase
    .from('advance_payments')
    .upsert({
      employee_id: advance.employeeId,
      month: advance.month,
      attendance_range: advance.attendanceRange,
      eligibility: advance.eligibility,
      amount: advance.amount,
      status: advance.status,
      payment_date: advance.paymentDate || null,
    }, {
      onConflict: 'employee_id,month'
    });

  if (error) {
    console.error('Error saving advance payment:', error);
    throw new Error(`Unable to save advance (${error.code}): ${error.message}${error.code === '23514' ? ' Apply supabase/migrations/20261117_advance_payment_statuses.sql in Supabase SQL Editor.' : ''}`);
  }
  return true;
}

// =============================================
// PAYROLL RECORDS
// =============================================

const FINANCE_PAYROLL_STATUSES = new Set(['Paid', 'Bank File Generated']);
const isFinancePayroll = (payroll: PayrollRecord) => FINANCE_PAYROLL_STATUSES.has(payroll.status);

const payrollToDbRecord = (payroll: PayrollRecord, includeAttendanceSnapshot = false) => ({
  employee_id: payroll.employeeId,
  month: payroll.month,
  basic_salary: payroll.basicSalary,
  monthly_allowance: payroll.monthlyAllowance || 0,
  ot_pay: payroll.otPay,
  rest_day_pay: payroll.restDayPay,
  public_holiday_pay: payroll.publicHolidayPay,
  ot_replacement_pay: payroll.otReplacementPay,
  gross_earnings: payroll.grossEarnings,
  gross_salary: payroll.grossSalary || payroll.grossEarnings,
  epf_employee: payroll.epfEmployee,
  ...(payroll.epfPart ? { epf_part: payroll.epfPart } : {}),
  epf_employer: payroll.epfEmployer,
  socso_employee: payroll.socsoEmployee,
  socso_employer: payroll.socsoEmployer,
  sip_employee: payroll.sipEmployee,
  sip_employer: payroll.sipEmployer,
  skbbk_employee: payroll.skbbkEmployee || 0,
  skbbk_employer: payroll.skbbkEmployer || 0,
  reimbursements: payroll.reimbursements || [],
  uniform_deduction: payroll.uniformDeduction || 0,
  advance: payroll.advance,
  salary_deduction: payroll.salaryDeduction,
  total_deduction: payroll.totalDeduction,
  net_salary: payroll.netSalary,
  status: payroll.status,
  payment_method: payroll.paymentMethod || null,
  payment_date: payroll.paymentDate || null,
  payment_reference: payroll.paymentReference || null,
  manual_adjustment: payroll.manualAdjustment || 0,
  ...(includeAttendanceSnapshot ? {
    attendance_snapshot: payroll.attendanceSnapshot || null,
    daily_attendance_snapshot: payroll.dailyAttendanceSnapshot || [],
  } : {}),
});

const dbRecordToPayroll = (pr: any): PayrollRecord => ({
  employeeId: pr.employee_id,
  month: pr.month,
  basicSalary: Number(pr.basic_salary) || 0,
  monthlyAllowance: Number(pr.monthly_allowance) || 0,
  otPay: Number(pr.ot_pay) || 0,
  restDayPay: Number(pr.rest_day_pay) || 0,
  publicHolidayPay: Number(pr.public_holiday_pay) || 0,
  otReplacementPay: Number(pr.ot_replacement_pay) || 0,
  grossEarnings: Number(pr.gross_earnings) || 0,
  grossSalary: Number(pr.gross_salary) || 0,
  epfEmployee: Number(pr.epf_employee) || 0,
  epfPart: ['A', 'C', 'E', 'F'].includes(pr.epf_part) ? pr.epf_part : undefined,
  epfEmployer: Number(pr.epf_employer) || 0,
  socsoEmployee: Number(pr.socso_employee) || 0,
  socsoEmployer: Number(pr.socso_employer) || 0,
  sipEmployee: Number(pr.sip_employee) || 0,
  sipEmployer: Number(pr.sip_employer) || 0,
  skbbkEmployee: Number(pr.skbbk_employee) || 0,
  skbbkEmployer: Number(pr.skbbk_employer) || 0,
  reimbursements: typeof pr.reimbursements === 'string' ? JSON.parse(pr.reimbursements) : pr.reimbursements || [],
  uniformDeduction: Number(pr.uniform_deduction) || 0,
  advance: Number(pr.advance) || 0,
  salaryDeduction: Number(pr.salary_deduction) || 0,
  totalDeduction: Number(pr.total_deduction) || 0,
  netSalary: FINANCE_PAYROLL_STATUSES.has(pr.status)
    ? Number(pr.net_salary) || 0
    : Math.max(0, Number(pr.net_salary) || 0),
  status: pr.status as PayrollRecord['status'],
  paymentMethod: pr.payment_method as PayrollRecord['paymentMethod'],
  paymentDate: pr.payment_date || undefined,
  paymentReference: pr.payment_reference || undefined,
  manualAdjustment: Number(pr.manual_adjustment) || 0,
  attendanceSnapshot: pr.attendance_snapshot || undefined,
  dailyAttendanceSnapshot: typeof pr.daily_attendance_snapshot === 'string'
    ? JSON.parse(pr.daily_attendance_snapshot)
    : pr.daily_attendance_snapshot || undefined,
});

export async function fetchPayrollRecords(): Promise<PayrollRecord[]> {
  if (!isSupabaseAvailable() || !supabase) throw new Error("Database connection is unavailable.");

  const { data, error } = await supabase
    .from('payroll_records')
    .select('*')
    .order('month', { ascending: false });

  if (error) throw new Error("fetchPayrollRecords failed: " + error.message);

  const regularPayrolls = data.map(dbRecordToPayroll);
  const { data: financeData, error: financeError } = await supabase
    .from('payroll_records_finance')
    .select('*')
    .order('month', { ascending: false });
  if (financeError) {
    console.warn('payroll_records_finance is unavailable; using payroll_records only.', financeError.message);
    return regularPayrolls;
  }
  const financePayrolls = (financeData || []).map(dbRecordToPayroll);
  const financeKeys = new Set(financePayrolls.map(payroll => `${payroll.employeeId}:${payroll.month}`));
  return [...financePayrolls, ...regularPayrolls.filter(payroll => !financeKeys.has(`${payroll.employeeId}:${payroll.month}`))];
}

export async function savePayrollRecord(payroll: PayrollRecord): Promise<boolean> {
  if (!isSupabaseAvailable() || !supabase) return false;

  const { error } = await supabase
    .from(isFinancePayroll(payroll) ? 'payroll_records_finance' : 'payroll_records')
    .upsert(payrollToDbRecord(payroll, isFinancePayroll(payroll)), {
      onConflict: 'employee_id,month'
    });

  if (error) {
    console.error('Error saving payroll record:', error);
    return false;
  }
  return true;
}

// =============================================
// PAYROLL SETTINGS
// =============================================

export async function fetchPayrollSettings(): Promise<PayrollSettings | null> {
  if (!isSupabaseAvailable() || !supabase) throw new Error("Database connection is unavailable.");

  const { data: rows, error } = await supabase
    .from('payroll_settings')
    .select('*')
    .limit(1);

  if (error) throw new Error("fetchPayrollSettings failed: " + error.message);

  if (!rows || rows.length === 0) return null;
  const data = rows[0];

  if (!data) return null;

  return {
    basicSalary: Number(data.basic_salary),
    fullAdvance: Number(data.full_advance),
    halfAdvance: Number(data.half_advance),
    minFullAdvanceDays: data.min_full_advance_days,
    minHalfAdvanceDays: data.min_half_advance_days,
    epfRate: Number(data.epf_rate),
    socsoEmployee: Number(data.socso_employee),
    socsoEmployer: Number(data.socso_employer),
    sipRate: Number(data.sip_rate),
    otRate: Number(data.ot_rate),
    restDayRate: Number(data.rest_day_rate),
    publicHolidayRate: Number(data.public_holiday_rate),
    salaryDate: data.salary_date,
    advanceCalculationStartDate: data.advance_calculation_start_date,
    advanceCalculationEndDate: data.advance_calculation_end_date,
    advancePaymentDate: data.advance_payment_date,
    epfPartAEmployee: data.epf_part_a_employee !== undefined ? Number(data.epf_part_a_employee) : 11,
    epfPartAEmployer: data.epf_part_a_employer !== undefined ? Number(data.epf_part_a_employer) : 13,
    epfPartCEmployee: data.epf_part_c_employee !== undefined ? Number(data.epf_part_c_employee) : 5.5,
    epfPartCEmployer: data.epf_part_c_employer !== undefined ? Number(data.epf_part_c_employer) : 6.5,
    epfPartEEmployee: data.epf_part_e_employee !== undefined ? Number(data.epf_part_e_employee) : 0,
    epfPartEEmployer: data.epf_part_e_employer !== undefined ? Number(data.epf_part_e_employer) : 4,
    epfPartFEmployee: data.epf_part_f_employee !== undefined ? Number(data.epf_part_f_employee) : 2,
    epfPartFEmployer: data.epf_part_f_employer !== undefined ? Number(data.epf_part_f_employer) : 2,
    mcDays: data.mc_days !== undefined && data.mc_days !== null ? data.mc_days : 14,
    hospitalisationDays: data.hospitalisation_days !== undefined && data.hospitalisation_days !== null ? data.hospitalisation_days : 60,
    annualLeaveDays: data.annual_leave_days !== undefined && data.annual_leave_days !== null ? data.annual_leave_days : 8,
    maternityDays: data.maternity_days !== undefined && data.maternity_days !== null ? data.maternity_days : 90,
    eightPlusFourData: data.eight_plus_four_data || JSON.stringify([
      { dayType: 'Normal Day', hourlyRate: 8.1731, multiplier: 1.00, hours: 8.00 },
      { dayType: 'Normal Day OT', hourlyRate: 8.1731, multiplier: 1.50, hours: 4.00 },
      { dayType: 'Rest Day', hourlyRate: 8.1731, multiplier: 1.00, hours: 8.00 },
      { dayType: 'Rest Day OT', hourlyRate: 8.1731, multiplier: 2.00, hours: 4.00 },
      { dayType: 'Public Holiday', hourlyRate: 8.1731, multiplier: 2.00, hours: 8.00 },
      { dayType: 'Public Holiday OT', hourlyRate: 8.1731, multiplier: 3.00, hours: 4.00 }
    ]),
    eightPlusThreeData: data.eight_plus_three_data || JSON.stringify([
      { dayType: 'Normal Day', hourlyRate: 8.1731, multiplier: 1.00, hours: 8.00 },
      { dayType: 'Normal Day OT', hourlyRate: 8.1731, multiplier: 1.50, hours: 3.00 },
      { dayType: 'Rest Day', hourlyRate: 8.1731, multiplier: 1.00, hours: 8.00 },
      { dayType: 'Rest Day OT', hourlyRate: 8.1731, multiplier: 2.00, hours: 3.00 },
      { dayType: 'Public Holiday', hourlyRate: 8.1731, multiplier: 2.00, hours: 8.00 },
      { dayType: 'Public Holiday OT', hourlyRate: 8.1731, multiplier: 3.00, hours: 3.00 }
    ]),
    socsoTableData: data.socso_table_data || '',
    eisTableData: data.eis_table_data || '',
    skbbkTableData: data.skbbk_table_data || '',
    defaultUniformDeduction: data.default_uniform_reimbursement !== undefined && data.default_uniform_reimbursement !== null
      ? Number(data.default_uniform_reimbursement)
      : 100,
    annualLeaveProRata: !!data.annual_leave_pro_rata,
    statutoryTableUploaded: !!data.statutory_table_uploaded,
  };
}

export async function updatePayrollSettings(settings: Partial<PayrollSettings>): Promise<boolean> {
  if (!isSupabaseAvailable() || !supabase) return false;

  const dbUpdates: any = {};
  if (settings.basicSalary !== undefined) dbUpdates.basic_salary = settings.basicSalary;
  if (settings.fullAdvance !== undefined) dbUpdates.full_advance = settings.fullAdvance;
  if (settings.halfAdvance !== undefined) dbUpdates.half_advance = settings.halfAdvance;
  if (settings.minFullAdvanceDays !== undefined) dbUpdates.min_full_advance_days = settings.minFullAdvanceDays;
  if (settings.minHalfAdvanceDays !== undefined) dbUpdates.min_half_advance_days = settings.minHalfAdvanceDays;
  if (settings.epfRate !== undefined) dbUpdates.epf_rate = settings.epfRate;
  if (settings.socsoEmployee !== undefined) dbUpdates.socso_employee = settings.socsoEmployee;
  if (settings.socsoEmployer !== undefined) dbUpdates.socso_employer = settings.socsoEmployer;
  if (settings.sipRate !== undefined) dbUpdates.sip_rate = settings.sipRate;
  if (settings.otRate !== undefined) dbUpdates.ot_rate = settings.otRate;
  if (settings.restDayRate !== undefined) dbUpdates.rest_day_rate = settings.restDayRate;
  if (settings.publicHolidayRate !== undefined) dbUpdates.public_holiday_rate = settings.publicHolidayRate;
  if (settings.salaryDate !== undefined) dbUpdates.salary_date = settings.salaryDate;
  if (settings.advanceCalculationStartDate !== undefined) dbUpdates.advance_calculation_start_date = settings.advanceCalculationStartDate;
  if (settings.advanceCalculationEndDate !== undefined) dbUpdates.advance_calculation_end_date = settings.advanceCalculationEndDate;
  if (settings.advancePaymentDate !== undefined) dbUpdates.advance_payment_date = settings.advancePaymentDate;
  if (settings.epfPartAEmployee !== undefined) dbUpdates.epf_part_a_employee = settings.epfPartAEmployee;
  if (settings.epfPartAEmployer !== undefined) dbUpdates.epf_part_a_employer = settings.epfPartAEmployer;
  if (settings.epfPartCEmployee !== undefined) dbUpdates.epf_part_c_employee = settings.epfPartCEmployee;
  if (settings.epfPartCEmployer !== undefined) dbUpdates.epf_part_c_employer = settings.epfPartCEmployer;
  if (settings.epfPartEEmployee !== undefined) dbUpdates.epf_part_e_employee = settings.epfPartEEmployee;
  if (settings.epfPartEEmployer !== undefined) dbUpdates.epf_part_e_employer = settings.epfPartEEmployer;
  if (settings.epfPartFEmployee !== undefined) dbUpdates.epf_part_f_employee = settings.epfPartFEmployee;
  if (settings.epfPartFEmployer !== undefined) dbUpdates.epf_part_f_employer = settings.epfPartFEmployer;
  if (settings.mcDays !== undefined) dbUpdates.mc_days = settings.mcDays;
  if (settings.hospitalisationDays !== undefined) dbUpdates.hospitalisation_days = settings.hospitalisationDays;
  if (settings.annualLeaveDays !== undefined) dbUpdates.annual_leave_days = settings.annualLeaveDays;
  if (settings.maternityDays !== undefined) dbUpdates.maternity_days = settings.maternityDays;
  if (settings.eightPlusFourData !== undefined) dbUpdates.eight_plus_four_data = settings.eightPlusFourData;
  if (settings.eightPlusThreeData !== undefined) dbUpdates.eight_plus_three_data = settings.eightPlusThreeData;
  if (settings.socsoTableData !== undefined) dbUpdates.socso_table_data = settings.socsoTableData;
  if (settings.eisTableData !== undefined) dbUpdates.eis_table_data = settings.eisTableData;
  if (settings.skbbkTableData !== undefined) dbUpdates.skbbk_table_data = settings.skbbkTableData;
  if (settings.defaultUniformDeduction !== undefined) dbUpdates.default_uniform_reimbursement = settings.defaultUniformDeduction;
  if (settings.annualLeaveProRata !== undefined) dbUpdates.annual_leave_pro_rata = settings.annualLeaveProRata;
  if (settings.statutoryTableUploaded !== undefined) dbUpdates.statutory_table_uploaded = settings.statutoryTableUploaded;

  // Update the existing settings row (there should only be one).
  const { data: updatedRows, error } = await supabase
    .from('payroll_settings')
    .update(dbUpdates)
    .neq('id', '00000000-0000-0000-0000-000000000000')
    .select('id');

  if (error) {
    console.error('Error updating payroll settings:', error);
    throw new Error(`Unable to save payroll settings: ${error.message}`);
  }

  // A new staging database may have the table but no seed row. Create it on
  // the first save so policy edits persist instead of silently updating zero rows.
  if (!updatedRows || updatedRows.length === 0) {
    const { error: insertError } = await supabase
      .from('payroll_settings')
      .insert(dbUpdates);
    if (insertError) {
      console.error('Error creating initial payroll settings row:', insertError);
      throw new Error(`Unable to save payroll settings: ${insertError.message}`);
    }
  }
  return true;
}

// =============================================
// BATCH OPERATIONS
// =============================================

export async function batchSaveAttendance(attendanceList: Attendance[]): Promise<boolean> {
  if (!isSupabaseAvailable() || !supabase) return false;

  const dbRecords = attendanceList.map(att => ({
    employee_id: att.employeeId,
    month: att.month,
    attendance_days: att.attendanceDays,
    ot_hours: att.otHours,
    rest_day_hours: att.restDayHours,
    public_holiday_hours: att.publicHolidayHours,
    ot_replacement: att.otReplacement,
    unpaid_days: att.unpaidDays,
  }));

  const { error } = await supabase
    .from('attendance')
    .upsert(dbRecords, {
      onConflict: 'employee_id,month'
    });

  if (error) {
    console.error('Error batch saving attendance:', error);
    return false;
  }
  return true;
}

export async function batchSaveAdvances(advances: AdvancePayment[]): Promise<boolean> {
  if (!isSupabaseAvailable() || !supabase) return false;

  // The UI can still contain stale local advances after an employee was
  // removed from staging. Preflight the foreign keys so one orphaned record
  // does not reject the whole regeneration batch.
  const employeeIds = Array.from(new Set(advances.map(adv => adv.employeeId)));
  const { data: employeeRows, error: employeeLookupError } = await supabase
    .from('employees')
    .select('id')
    .in('id', employeeIds);

  if (employeeLookupError) {
    console.error('Error checking advance employee references:', employeeLookupError);
    throw new Error(`Unable to verify advance employees: ${employeeLookupError.message}`);
  }

  const validEmployeeIds = new Set((employeeRows || []).map(row => row.id));
  const uniqueAdvances = new Map<string, AdvancePayment>();
  advances.forEach(advance => {
    if (validEmployeeIds.has(advance.employeeId)) {
      uniqueAdvances.set(`${advance.employeeId}|${advance.month}`, advance);
    }
  });
  const dbRecords = Array.from(uniqueAdvances.values()).map(adv => ({
    employee_id: adv.employeeId,
    month: adv.month,
    attendance_range: adv.attendanceRange,
    eligibility: adv.eligibility,
    amount: adv.amount,
    status: adv.status,
    payment_date: adv.paymentDate || null,
  }));

  // All affected records were local-only/orphaned in this database.
  if (dbRecords.length === 0) return true;

  const { error } = await supabase
    .from('advance_payments')
    .upsert(dbRecords, {
      onConflict: 'employee_id,month'
    });

  if (error) {
    console.error('Error batch saving advances:', error);
    throw new Error(`Unable to save advances (${error.code}): ${error.message}${error.code === '23514' ? ' Apply supabase/migrations/20261117_advance_payment_statuses.sql in Supabase SQL Editor.' : ''}`);
  }
  return true;
}

export async function deleteAdvancePayments(employeeIds: string[], month: string): Promise<boolean> {
  if (!isSupabaseAvailable() || !supabase || employeeIds.length === 0) return false;

  const { error } = await supabase
    .from('advance_payments')
    .delete()
    .in('employee_id', employeeIds)
    .eq('month', month);

  if (error) {
    console.error('Error deleting advance payments:', error);
    return false;
  }
  return true;
}

export async function deleteAllAdvancePayments(month: string): Promise<boolean> {
  if (!isSupabaseAvailable() || !supabase) return false;

  const { error } = await supabase
    .from('advance_payments')
    .delete()
    .eq('month', month);

  if (error) {
    console.error('Error deleting monthly advance payments:', error);
    return false;
  }
  return true;
}

export async function batchSavePayrolls(payrolls: PayrollRecord[]): Promise<boolean> {
  if (!isSupabaseAvailable() || !supabase) return false;

  const editablePayrolls = payrolls.filter(payroll => !isFinancePayroll(payroll));
  const financePayrolls = payrolls.filter(isFinancePayroll);

  if (editablePayrolls.length > 0) {
    const { error } = await supabase.from('payroll_records').upsert(editablePayrolls.map(payroll => payrollToDbRecord(payroll)), {
      onConflict: 'employee_id,month'
    });
    if (error) {
      console.error('Error batch saving payrolls:', error);
      return false;
    }
  }

  if (financePayrolls.length > 0) {
    const { error } = await supabase.from('payroll_records_finance').upsert(financePayrolls.map(payroll => payrollToDbRecord(payroll, true)), {
      onConflict: 'employee_id,month'
    });
    if (error) {
      console.error('Error saving finance payrolls:', error);
      return false;
    }
  }
  return true;
}
