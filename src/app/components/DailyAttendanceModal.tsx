import React, { useState } from 'react';
import { X, Save, AlertTriangle, CheckSquare, Square, CheckCircle2, Trash2 } from 'lucide-react';
import { usePayroll } from '../context/PayrollContext';
import { Employee, DailyAttendance, Branch, Project } from '../context/PayrollContext';
import { toast } from 'sonner';
import { isForeignEmployee, isNepaleseEmployee } from '../utils/employeeDayType';

const STATE_CODES: Record<string, string> = {
  Johor: 'JHR', Kedah: 'KDH', Kelantan: 'KTN', Melaka: 'MLK', 'Negeri Sembilan': 'NSN',
  Pahang: 'PHG', Perak: 'PRK', Perlis: 'PLS', 'Pulau Pinang': 'PNG', Penang: 'PNG', Sabah: 'SBH',
  Sarawak: 'SWK', Selangor: 'SGR', Terengganu: 'TRG', 'Kuala Lumpur': 'KUL', KL: 'KUL', 'W.P. Kuala Lumpur': 'KUL', 'Wilayah Persekutuan Kuala Lumpur': 'KUL',
  'W.P. Labuan': 'LBN', 'Wilayah Persekutuan Labuan': 'LBN', 'W.P. Putrajaya': 'PJY', 'Wilayah Persekutuan Putrajaya': 'PJY'
};

const STATE_NAMES: Record<string, string> = Object.fromEntries(
  Object.entries(STATE_CODES).map(([name, code]) => [code, name === 'Pulau Pinang' ? 'Penang' : name.replace('Wilayah Persekutuan ', '')])
);

type GazettedHoliday = { date: string; name: string; state_codes?: string[] };

interface DailyAttendanceModalProps {
  date?: string;
  dayType?: 'Normal Day' | 'Rest Day' | 'Public Holiday';
  dates?: string[];
  getDayType?: (date: string) => 'Normal Day' | 'Rest Day' | 'Public Holiday';
  employees: Employee[];
  branches: Branch[];
  projects: Project[];
  dailyRecords: DailyAttendance[];
  onSave: (records: DailyAttendance[]) => void;
  onDelete: (ids: string[]) => void;
  onClose: () => void;
}

export default function DailyAttendanceModal({
  date,
  dayType,
  dates,
  getDayType,
  employees,
  branches,
  projects,
  dailyRecords,
  onSave,
  onDelete,
  onClose
}: DailyAttendanceModalProps) {
  const { settings, advances } = usePayroll();
  const selectedDates = dates && dates.length > 0 ? dates : (date ? [date] : []);
  const primaryDate = selectedDates[0] || new Date().toISOString().slice(0, 10);
  const primaryDayType = dayType || getDayType?.(primaryDate) || 'Normal Day';
  const [selectedBranch, setSelectedBranch] = useState<string>('ALL');
  const [selectedProject, setSelectedProject] = useState<string>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  
  // Local state for edits
  const [edits, setEdits] = useState<Record<string, Partial<DailyAttendance>>>({});
  
  // Bulk Fill State
  const [selectedEmployees, setSelectedEmployees] = useState<Set<string>>(new Set());
  const [advanceConfirmation, setAdvanceConfirmation] = useState<{ message: string; action: () => void } | null>(null);

  const getGeneratedAdvanceImpacts = (employeeIds: string[], recordDates: string[]) => {
    const affectedMonths = new Set(recordDates.map(recordDate => recordDate.slice(0, 7)));
    return employeeIds
      .map(employeeId => {
        const employee = employees.find(item => item.id === employeeId);
        const generated = advances.find(advance =>
          advance.employeeId === employeeId &&
          affectedMonths.has(advance.month) &&
          advance.status !== 'Not Generated'
        );
        return generated && employee ? employee.fullName : null;
      })
      .filter((name): name is string => Boolean(name));
  };

  const getEmployeeDayType = (employeeId: string, recordDate: string) => {
    const employee = employees.find(item => item.id === employeeId);
    if (isNepaleseEmployee(employee)) return 'Normal Day' as const;
    const isMalaysian = (employee?.nationality || '').trim().toLowerCase() === 'malaysian';
    if (!isMalaysian && (getDayType?.(recordDate) || primaryDayType) === 'Rest Day') return 'Normal Day' as const;
    const branch = branches.find(item => item.code === employee?.branchCode);
    const stateCode = branch?.state ? STATE_CODES[branch.state] || branch.state.toUpperCase() : '';
    try {
      const holidays = JSON.parse(localStorage.getItem('gazetted_public_holidays') || '[]') as Array<{ date: string; state_codes?: string[] }>;
      if (isMalaysian && holidays.some(holiday => holiday.date === recordDate && (!holiday.state_codes?.length || holiday.state_codes.includes('FED') || holiday.state_codes.includes(stateCode)))) return 'Public Holiday' as const;

      // A state-specific holiday must not leak into employees assigned to other states.
      // Preserve Sunday/rest-day classification when the employee is not covered.
      if (holidays.some(holiday => holiday.date === recordDate && holiday.state_codes?.length && !holiday.state_codes.includes('FED'))) {
        return getDayType?.(recordDate) === 'Rest Day' ? 'Rest Day' as const : 'Normal Day' as const;
      }
    } catch { /* fall back to the calendar day type */ }
    return getDayType?.(recordDate) || primaryDayType;
  };

  const getEmployeeHoliday = (employee: Employee, recordDate: string): GazettedHoliday | undefined => {
    if ((employee.nationality || '').trim().toLowerCase() !== 'malaysian') return undefined;
    const branch = branches.find(item => item.code === employee.branchCode);
    const stateCode = branch?.state ? STATE_CODES[branch.state] || branch.state.toUpperCase() : '';
    try {
      const holidays = JSON.parse(localStorage.getItem('gazetted_public_holidays') || '[]') as GazettedHoliday[];
      return holidays.find(holiday => holiday.date === recordDate && (!holiday.state_codes?.length || holiday.state_codes.includes('FED') || holiday.state_codes.includes(stateCode)));
    } catch {
      return undefined;
    }
  };

  const getEmployeeSchedule = (employeeId: string) => {
    const employee = employees.find(item => item.id === employeeId);
    const workShift = employee?.workShift || '07:00-15:00';
    const isMalaysian = (employee?.nationality || '').trim().toLowerCase() === 'malaysian';
    // Malaysian staff use 8+3; foreign staff use 8+4. The OT end time is
    // derived from that rule so old employee records cannot keep a 4-hour OT.
    const otShift = isMalaysian
      ? (workShift === '19:00-03:00' ? '03:00-06:00' : '15:00-18:00')
      : (workShift === '19:00-03:00' ? '03:00-07:00' : '15:00-19:00');
    const [clockIn = '07:00'] = workShift.split('-');
    const [, otEnd = '19:00'] = otShift.split('-');
    const [, shiftEnd = '15:00'] = workShift.split('-');
    return { clockIn, clockOut: otEnd || shiftEnd };
  };

  const formatHolidayDetails = (holiday: GazettedHoliday) => {
    const states = (holiday.state_codes || []).filter(code => code !== 'FED').map(code => STATE_NAMES[code] || code);
    return `${holiday.name}${states.length ? ` - ${states.join(', ')}` : ' - Federal'}`;
  };

  const primaryHolidays = (() => {
    try {
      const holidays = JSON.parse(localStorage.getItem('gazetted_public_holidays') || '[]') as GazettedHoliday[];
      return holidays.filter(holiday => holiday.date === primaryDate);
    } catch {
      return [] as GazettedHoliday[];
    }
  })();

  // Filter employees
  const filteredEmployees = employees.filter(emp => {
    if (emp.archivedDate || emp.status !== 'Active') return false;
    if (!emp.projectId) return false;
    const matchesBranch = selectedBranch === 'ALL' || emp.branchCode === selectedBranch;
    const matchesProject = selectedProject === 'ALL' || emp.projectId === selectedProject;
    const matchesSearch = emp.fullName.toLowerCase().includes(searchTerm.toLowerCase()) || emp.employeeNo.includes(searchTerm);
    
    return matchesBranch && matchesProject && matchesSearch;
  });

  const getRecord = (empId: string, recordDate = primaryDate): DailyAttendance => {
    const recordDayType = getEmployeeDayType(empId, recordDate);
    const schedule = getEmployeeSchedule(empId);
    const employee = employees.find(item => item.id === empId);
    const isMalaysian = (employee?.nationality || '').trim().toLowerCase() === 'malaysian';
    const legacyOtEnd = employee?.workShift === '19:00-03:00' ? '07:00' : '19:00';
    const normalizeDefaultTimes = (record: DailyAttendance): DailyAttendance => (
      isMalaysian && record.clockIn === schedule.clockIn && record.clockOut === legacyOtEnd
        ? { ...record, clockOut: schedule.clockOut }
        : record
    );
    const syncCalendarHoliday = (record: DailyAttendance): DailyAttendance => {
      // Refresh a previously saved normal-day record when the current state
      // holiday calendar says this Malaysian employee has a public holiday.
      if (recordDayType === 'Public Holiday' && record.dayType === 'Normal Day') {
        return { ...record, dayType: 'Public Holiday' };
      }
      if (recordDayType !== 'Public Holiday' && record.dayType === 'Public Holiday') {
        return { ...record, dayType: recordDayType };
      }
      return record;
    };
    const normalizeForeignLeave = (record: DailyAttendance): DailyAttendance => {
      if (isForeignEmployee(employee) && !['None', 'Unpaid Leave'].includes(record.leaveType)) {
        return { ...record, leaveType: 'Unpaid Leave', leavePaid: false };
      }
      return record;
    };
    // Check local edits first
    if (edits[empId]) {
      const record = {
        id: `${empId}_${recordDate}`,
        employeeId: empId,
        date: recordDate,
        dayType: recordDayType,
        otHours: 0,
        clockIn: schedule.clockIn,
        clockOut: schedule.clockOut,
        leaveType: 'None' as const,
        leavePaid: false,
        hasOT: true,
        ...dailyRecords.find(r => r.id === `${empId}_${recordDate}`),
        ...edits[empId]
      };
      const normalized = normalizeForeignLeave(syncCalendarHoliday(normalizeDefaultTimes(record)));
      return normalized.leaveType !== 'None' ? { ...normalized, leaveType: normalized.leaveType === 'Rest' ? 'None' : normalized.leaveType, hasOT: false, otHours: 0 } : normalized;
    }
    // Check global state
    const existing = dailyRecords.find(r => r.id === `${empId}_${recordDate}`);
    if (existing) {
      const withDefaultTimes = normalizeForeignLeave(syncCalendarHoliday(normalizeDefaultTimes({ ...schedule, hasOT: existing.hasOT ?? true, ...existing })));
      return existing.leaveType !== 'None' ? { ...withDefaultTimes, leaveType: existing.leaveType === 'Rest' ? 'None' : existing.leaveType, hasOT: false, otHours: 0 } : withDefaultTimes;
    }
    return {
      id: `${empId}_${recordDate}`,
      employeeId: empId,
      date: recordDate,
      dayType: recordDayType,
      otHours: 0,
      clockIn: schedule.clockIn,
      clockOut: schedule.clockOut,
      leaveType: 'None',
      leavePaid: false,
      hasOT: true
    };
  };

  const handleFieldChange = (empId: string, field: keyof DailyAttendance, value: any) => {
    setEdits(prev => ({
      ...prev,
      [empId]: {
        ...prev[empId],
        ...(field === 'clockIn' || field === 'clockOut' ? { hasOT: true } : {}),
        ...(field === 'leaveType' && value !== 'None'
          ? { leaveType: value, hasOT: false, otHours: 0 }
          : { [field]: value })
      }
    }));
  };

  const calculateHours = (clockIn?: string, clockOut?: string, employee?: Employee) => {
    if (!clockIn || !clockOut) return { total: 0, overtime: 0 };
    const [inHour, inMinute] = clockIn.split(':').map(Number);
    const [outHour, outMinute] = clockOut.split(':').map(Number);
    let endMinutes = outHour * 60 + outMinute;
    const startMinutes = inHour * 60 + inMinute;
    if (endMinutes <= startMinutes) endMinutes += 24 * 60;
    const actualTotal = (endMinutes - startMinutes) / 60;
    // Attendance records reflect the actual clock-in/out span. OT is the time
    // beyond eight regular hours and is not capped by the default pay structure.
    const total = Math.max(0, actualTotal);
    return total > 0 ? { total, overtime: Math.max(0, total - 8) } : { total: 0, overtime: 0 };
  };

  const calculateLeaveEligibility = (emp: Employee, leaveType: string) => {
    if (leaveType === 'None' || leaveType === 'Unpaid Leave') return { allowed: true, paid: false, reason: '' };
    
    // Check previous records in the year
    const year = primaryDate.substring(0, 4);
    const yearRecords = dailyRecords.filter(r => r.employeeId === emp.id && r.date.startsWith(year) && r.date !== primaryDate);
    
    if (leaveType === 'Annual') {
      let allowedAnnualLeave = settings.annualLeaveDays;

      if (settings.annualLeaveProRata && (emp.dateOfJoin || emp.createdDate)) {
        const createdDate = new Date(emp.dateOfJoin || emp.createdDate!);
        const currentDate = new Date(primaryDate);
        const monthsWorked = Math.max(0, (currentDate.getFullYear() - createdDate.getFullYear()) * 12 + (currentDate.getMonth() - createdDate.getMonth()));
        
        allowedAnnualLeave = Math.floor((settings.annualLeaveDays / 12) * Math.max(1, monthsWorked));
      }
      
      const annualTaken = yearRecords.filter(r => r.leaveType === 'Annual' && r.leavePaid).reduce((sum, r) => sum + (r.duration || 1), 0);
      if (annualTaken >= allowedAnnualLeave) {
        return { allowed: false, paid: false, reason: `Exceeded ${allowedAnnualLeave} days limit (Pro-rated)` };
      }
      return { allowed: true, paid: true, reason: '' };
    }
    
    if (leaveType === 'MC') {
      const mcTaken = yearRecords.filter(r => r.leaveType === 'MC' && r.leavePaid).reduce((sum, r) => sum + (r.duration || 1), 0);
      if (mcTaken >= settings.mcDays) {
        return { allowed: false, paid: false, reason: `Exceeded ${settings.mcDays} days limit` };
      }
      return { allowed: true, paid: true, reason: '' };
    }

    if (leaveType === 'Hospitalization') {
      const hospTaken = yearRecords.filter(r => r.leaveType === 'Hospitalization' && r.leavePaid).reduce((sum, r) => sum + (r.duration || 1), 0);
      if (hospTaken >= settings.hospitalisationDays) {
        return { allowed: false, paid: false, reason: `Exceeded ${settings.hospitalisationDays} days limit` };
      }
      return { allowed: true, paid: true, reason: '' };
    }

    if (leaveType === 'Maternity') {
      const matTaken = yearRecords.filter(r => r.leaveType === 'Maternity' && r.leavePaid).reduce((sum, r) => sum + (r.duration || 1), 0);
      if (matTaken >= settings.maternityDays) {
        return { allowed: false, paid: false, reason: `Exceeded ${settings.maternityDays} days limit` };
      }
      return { allowed: true, paid: true, reason: '' };
    }
    
    return { allowed: true, paid: false, reason: '' };
  };

  const getLeaveBalances = (emp: Employee) => {
    const year = primaryDate.substring(0, 4);
    const yearRecords = dailyRecords.filter(r => r.employeeId === emp.id && r.date.startsWith(year));
    
    const annualTaken = yearRecords.filter(r => r.leaveType === 'Annual' && r.leavePaid).reduce((sum, r) => sum + (r.duration || 1), 0);
    const mcTaken = yearRecords.filter(r => r.leaveType === 'MC' && r.leavePaid).reduce((sum, r) => sum + (r.duration || 1), 0);
    const unpaidTaken = yearRecords.filter(r => r.leaveType !== 'None' && r.leaveType !== 'Rest' && !r.leavePaid).reduce((sum, r) => sum + (r.duration || 1), 0);
    
    let allowedAnnualLeave = settings.annualLeaveDays;

    if (settings.annualLeaveProRata && (emp.dateOfJoin || emp.createdDate)) {
      const createdDate = new Date(emp.dateOfJoin || emp.createdDate!);
      const currentDate = new Date(primaryDate);
      const monthsWorked = Math.max(0, (currentDate.getFullYear() - createdDate.getFullYear()) * 12 + (currentDate.getMonth() - createdDate.getMonth()));
      allowedAnnualLeave = Math.floor((settings.annualLeaveDays / 12) * Math.max(1, monthsWorked));
    }

    return {
      annual: Math.max(0, allowedAnnualLeave - annualTaken),
      annualLimit: allowedAnnualLeave,
      mc: Math.max(0, settings.mcDays - mcTaken),
      unpaid: unpaidTaken
    };
  };

  const toggleEmployeeSelection = (id: string) => {
    const newSelection = new Set(selectedEmployees);
    if (newSelection.has(id)) newSelection.delete(id);
    else newSelection.add(id);
    setSelectedEmployees(newSelection);
  };

  const toggleAllSelection = () => {
    if (selectedEmployees.size === filteredEmployees.length && filteredEmployees.length > 0) {
      setSelectedEmployees(new Set());
    } else {
      setSelectedEmployees(new Set(filteredEmployees.map(e => e.id)));
    }
  };

  const handleConfirmSelected = () => {
    const updates: Record<string, Partial<DailyAttendance>> = {};
    selectedEmployees.forEach(id => {
      const record = getRecord(id);
      updates[id] = { ...record };
    });
    
    setEdits(prev => ({
      ...prev,
      ...updates
    }));
    
    setSelectedEmployees(new Set());
  };

  const saveAttendanceChanges = () => {
    // Process all edits and auto-calculate leave paid status & OT
    const finalRecords: DailyAttendance[] = [];
    
    Object.keys(edits).forEach(empId => {
      const emp = employees.find(e => e.id === empId);
      if (!emp) return;
      
      const record = getRecord(empId);
      const hours = calculateHours(record.clockIn, record.clockOut, emp);

      if (isForeignEmployee(emp) && !['None', 'Unpaid Leave'].includes(record.leaveType)) {
        record.leaveType = 'Unpaid Leave';
        record.leavePaid = false;
      }
      
      if (record.leaveType !== 'None') {
        const eligibility = calculateLeaveEligibility(emp, record.leaveType);
        record.leavePaid = eligibility.allowed && eligibility.paid;
        
        record.hasOT = false;
        record.otHours = 0;

        if (!eligibility.allowed && record.leaveType !== 'Unpaid Leave') {
          toast.warning(`${emp.fullName} exceeded ${record.leaveType} limit. Marked as Unpaid.`);
        }
      } else {
        record.leavePaid = false;
        record.duration = 1; // Full day if present
        
        // Automatic OT assignment based on project
        if (emp.projectId) {
          const project = projects.find(p => p.id === emp.projectId);
          if (project) {
        record.otHours = hours.overtime;
          }
        } else {
          record.otHours = 0; // Default for no project
        }
      }
      
      selectedDates.forEach(recordDate => {
        finalRecords.push({
          ...record,
          id: `${empId}_${recordDate}`,
          date: recordDate,
          // Keep an admin-selected Malaysian rest day on the date-level record.
          // The calendar no longer infers rest day from Sunday.
          dayType: record.dayType
        });
      });
    });
    
    if (finalRecords.length > 0) {
      onSave(finalRecords);
      toast.warning(`Attendance saved for ${finalRecords.length} record(s). Advance and payroll amounts may have changed.`);
    }
    onClose();
  };

  const deleteAttendanceRecord = (empId: string) => {
    const ids = selectedDates
      .map(recordDate => `${empId}_${recordDate}`)
      .filter(id => dailyRecords.some(record => record.id === id));
    if (ids.length === 0) {
      toast.info('There is no saved attendance record to delete for this employee.');
      return;
    }
    const employee = employees.find(item => item.id === empId);
    if (!window.confirm(`Delete the saved attendance record for ${employee?.fullName || 'this employee'}?`)) return;
    onDelete(ids);
  };

  const deleteSelectedAttendance = () => {
    const ids = Array.from(selectedEmployees).flatMap(empId =>
      selectedDates
        .map(recordDate => `${empId}_${recordDate}`)
        .filter(id => dailyRecords.some(record => record.id === id))
    );
    if (ids.length === 0) {
      toast.info('There are no saved attendance records to delete for the selected employees.');
      return;
    }
    if (!window.confirm(`Delete ${ids.length} saved attendance record(s) for the selected employees?`)) return;
    onDelete(ids);
  };

  const handleSave = () => {
    const impactedEmployees = getGeneratedAdvanceImpacts(Object.keys(edits), selectedDates);
    if (impactedEmployees.length > 0) {
      setAdvanceConfirmation({
        message: `Attendance changes for ${impactedEmployees.join(', ')} will affect an existing advance payment. The advance will require regeneration before approval. Continue?`,
        action: saveAttendanceChanges,
      });
      return;
    }
    saveAttendanceChanges();
  };

  const handleDelete = (empId: string) => {
    const impactedEmployees = getGeneratedAdvanceImpacts([empId], selectedDates);
    if (impactedEmployees.length > 0) {
      setAdvanceConfirmation({
        message: 'Deleting this attendance will make the employee absent and affect the existing advance payment. The advance will require regeneration. Continue?',
        action: () => deleteAttendanceRecord(empId),
      });
      return;
    }
    deleteAttendanceRecord(empId);
  };

  const handleDeleteSelected = () => {
    const impactedEmployees = getGeneratedAdvanceImpacts(Array.from(selectedEmployees), selectedDates);
    if (impactedEmployees.length > 0) {
      setAdvanceConfirmation({
        message: `Deleting attendance for ${impactedEmployees.join(', ')} will affect existing advance payments and require regeneration. Continue?`,
        action: deleteSelectedAttendance,
      });
      return;
    }
    deleteSelectedAttendance();
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-[96rem] max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-slate-200">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">
              {selectedDates.length > 1
                ? `Daily Attendance: ${selectedDates.length} selected days`
                : `Daily Attendance: ${new Date(primaryDate).toLocaleDateString('en-MY', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}`}
            </h2>
            <div className="flex items-center gap-2 mt-2">
              <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                primaryDayType === 'Public Holiday' ? 'bg-red-100 text-red-700' :
                primaryDayType === 'Rest Day' ? 'bg-amber-100 text-amber-700' :
                'bg-blue-100 text-blue-700'
              }`}>
                {selectedDates.length > 1 ? 'Multiple Day Types' : primaryDayType}
              </span>
            </div>
            {primaryDayType === 'Public Holiday' && primaryHolidays.length > 0 && (
              <div className="mt-2 text-sm font-medium text-red-700">
                {primaryHolidays.map(holiday => formatHolidayDetails(holiday)).join(' • ')}
              </div>
            )}
          </div>
          <button onClick={onClose} className="p-2 hover:bg-slate-100 rounded-full transition-colors">
            <X className="w-6 h-6 text-slate-500" />
          </button>
        </div>

        {/* Filters */}
        <div className="p-4 border-b border-slate-200 bg-slate-50 flex gap-4">
          <input
            type="text"
            placeholder="Search employee..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="flex-1 px-4 py-2 rounded-lg border border-slate-300 focus:ring-2 focus:ring-blue-500"
          />
          <select
            value={selectedBranch}
            onChange={(e) => setSelectedBranch(e.target.value)}
            className="w-48 px-4 py-2 rounded-lg border border-slate-300 focus:ring-2 focus:ring-blue-500"
          >
            <option value="ALL">All Branches</option>
            {branches.filter(b => b.status === 'Active').map(b => (
              <option key={b.code} value={b.code}>{b.code} - {b.name}</option>
            ))}
          </select>
          <select
            value={selectedProject}
            onChange={(e) => setSelectedProject(e.target.value)}
            className="w-48 px-4 py-2 rounded-lg border border-slate-300 focus:ring-2 focus:ring-blue-500"
          >
            <option value="ALL">All Projects</option>
            {projects.filter(p => p.status === 'Active').map(p => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>

        {/* Bulk Actions */}
        {selectedEmployees.size > 0 && (
          <div className="mx-6 mt-4 flex items-center justify-between bg-blue-50 border border-blue-200 rounded-lg px-4 py-2">
            <span className="text-sm font-medium text-blue-900">{selectedEmployees.size} employees selected</span>
            <button
              onClick={handleConfirmSelected}
              className="flex items-center gap-2 px-3 py-1.5 bg-blue-600 text-white text-sm font-medium rounded hover:bg-blue-700 transition-colors"
            >
              <CheckCircle2 className="w-4 h-4" />
              Confirm Selected
            </button>
            <button
              onClick={handleDeleteSelected}
              className="flex items-center gap-2 px-3 py-1.5 bg-red-600 text-white text-sm font-medium rounded hover:bg-red-700 transition-colors"
            >
              <Trash2 className="w-4 h-4" />
              Delete Selected
            </button>
          </div>
        )}

        {/* Table Area */}
        <div className="flex-1 overflow-auto p-0 mt-4">
          <table className="w-full text-left border-collapse">
            <thead className="bg-slate-100 sticky top-0 z-10 shadow-sm">
              <tr>
                <th className="px-6 py-4 text-left w-12">
                  <button onClick={toggleAllSelection} className="text-slate-400 hover:text-blue-600">
                    {selectedEmployees.size === filteredEmployees.length && filteredEmployees.length > 0 ? (
                      <CheckSquare className="w-5 h-5 text-blue-600" />
                    ) : (
                      <Square className="w-5 h-5" />
                    )}
                  </button>
                </th>
                <th className="px-6 py-4 font-semibold text-slate-700">Employee</th>
                <th className="px-6 py-4 font-semibold text-slate-700">Project</th>
                <th className="px-6 py-4 font-semibold text-slate-700">Clock In / Out</th>
                <th className="px-6 py-4 font-semibold text-slate-700">Hours / OT</th>
                <th className="px-6 py-4 font-semibold text-slate-700">Leave / Status</th>
                <th className="px-6 py-4 font-semibold text-slate-700 text-right">Est. Daily Pay</th>
                <th className="px-6 py-4 font-semibold text-slate-700 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {filteredEmployees.map(emp => {
                const record = getRecord(emp.id);
                const employeeHoliday = getEmployeeHoliday(emp, primaryDate);
                const isEdited = !!edits[emp.id];
                const project = emp.projectId ? projects.find(p => p.id === emp.projectId) : null;
                const employeeDayType = record.dayType;
                const balances = getLeaveBalances(emp);
                const hours = calculateHours(record.clockIn, record.clockOut, emp);
                const isOvernight = Boolean(record.clockIn && record.clockOut && record.clockOut <= record.clockIn);
                
                let leaveWarning = '';
                if (record.leaveType !== 'None') {
                  const check = calculateLeaveEligibility(emp, record.leaveType);
                  if (!check.allowed) leaveWarning = check.reason;
                }

                // Salary Calculation
                const dailyBasic = emp.basicSalary / 26;
                const fallbackHourlyRate = dailyBasic / 8;
                let hourlyRate = fallbackHourlyRate;
                let baseMultiplier = 1;
                let baseHours = 8;
                let mult = 1.5;
                
                try {
                  const employeeStructure = (emp.nationality || '').trim().toLowerCase() === 'malaysian' ? '8+3' : '8+4';
                  const tableData = employeeStructure === '8+3' ? settings.eightPlusThreeData : employeeStructure === '8+4' ? settings.eightPlusFourData : (project?.payStructure === '8+3' ? settings.eightPlusThreeData : settings.eightPlusFourData);
                  if (tableData) {
                    const table = JSON.parse(tableData);
                    const baseType = employeeDayType === 'Rest Day' ? 'Rest Day' : employeeDayType === 'Public Holiday' ? 'Public Holiday' : 'Normal Day';
                    const rowType = employeeDayType === 'Normal Day' ? 'Normal Day OT' : employeeDayType === 'Rest Day' ? 'Rest Day OT' : 'Public Holiday OT';
                    const baseRow = table.find((r: any) => r.dayType === baseType);
                    const row = table.find((r: any) => r.dayType === rowType);
                    if (baseRow) {
                      hourlyRate = parseFloat(baseRow.hourlyRate) || fallbackHourlyRate;
                      baseMultiplier = parseFloat(baseRow.multiplier) || 1;
                      baseHours = parseFloat(baseRow.hours) || 8;
                    }
                    if (row && row.multiplier) {
                      mult = parseFloat(row.multiplier);
                    }
                  }
                } catch(e) {}

                if (employeeDayType === 'Normal Day' && project?.customOtMultiplier) {
                  mult = project.customOtMultiplier;
                }
                
                const otRate = hourlyRate * mult;
                const basePay = employeeDayType === 'Normal Day'
                  ? dailyBasic
                  : hourlyRate * baseHours * baseMultiplier;
                
                // OT is based on actual clocked hours; the project only supplies the multiplier.
                const activeOt = record.hasOT === true ? hours.overtime : 0;

                const duration = record.duration || 1;

                // Est Pay
                let estPay = 0;
                if (record.leaveType === 'None') {
                  estPay = basePay + (activeOt * otRate);
                } else if (record.leaveType === 'Rest') {
                  estPay = 0; // Show 0 for non-working rest day
                } else if (record.leavePaid || (record.leaveType !== 'Unpaid Leave' && calculateLeaveEligibility(emp, record.leaveType).allowed)) {
                  estPay = dailyBasic + (activeOt * otRate); // Paid leave retains the full daily basic pay.
                } else {
                  // Unpaid leave
                  estPay = (dailyBasic * (1 - duration)) + (activeOt * otRate);
                }

                return (
                  <tr key={emp.id} className={`hover:bg-slate-50 transition-colors ${isEdited ? 'bg-blue-50/30' : ''} ${selectedEmployees.has(emp.id) ? 'bg-blue-50/50' : ''}`}>
                    <td className="px-6 py-3">
                      <button onClick={() => toggleEmployeeSelection(emp.id)} className="text-slate-400 hover:text-blue-600">
                        {selectedEmployees.has(emp.id) ? (
                          <CheckSquare className="w-5 h-5 text-blue-600" />
                        ) : (
                          <Square className="w-5 h-5" />
                        )}
                      </button>
                    </td>
                    <td className="px-6 py-3">
                      <div className="font-medium text-slate-900">{emp.fullName}</div>
                      <div className="text-xs text-slate-500">{emp.employeeNo} • {emp.branch}</div>
                      {record.dayType === 'Rest Day' && (emp.nationality || '').trim().toLowerCase() === 'malaysian' && (
                        <div className="mt-1 inline-flex rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">Rest Day</div>
                      )}
                      {employeeHoliday && (
                        <div className="mt-1 inline-flex items-center gap-1 rounded bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700" title={formatHolidayDetails(employeeHoliday)}>
                          PH
                        </div>
                      )}
                    </td>
                    <td className="px-6 py-3">
                      {project ? (
                        <div>
                          <div className="text-sm font-medium text-slate-800">{project.name}</div>
                          {record.leaveType === 'None' && (
                            <div className="flex items-center gap-1 mt-1">
                              {hours.overtime > 0 && <div className="text-[10px] text-blue-600 font-medium bg-blue-50 px-2 py-0.5 rounded">
                                OT: {hours.overtime.toFixed(2)} hrs
                              </div>}
                              <div className={`text-[10px] font-medium px-2 py-0.5 rounded ${project.customOtMultiplier && employeeDayType === 'Normal Day' ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600'}`}>
                                @ {mult}x
                              </div>
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400 italic">No Project Assigned</span>
                      )}
                    </td>
                    <td className="px-6 py-3">
                      <div className="flex items-center gap-1">
                        <input type="time" value={record.clockIn || (record.dayType === 'Rest Day' ? '' : '07:00')} onChange={(e) => handleFieldChange(emp.id, 'clockIn', e.target.value)} className="w-28 px-2 py-1.5 border border-slate-300 rounded text-xs" />
                        <span className="text-slate-400">to</span>
                        <input type="time" value={record.clockOut || (record.dayType === 'Rest Day' ? '' : '15:00')} onChange={(e) => handleFieldChange(emp.id, 'clockOut', e.target.value)} className="w-28 px-2 py-1.5 border border-slate-300 rounded text-xs" />
                      </div>
                      {isOvernight && <span className="block mt-1 text-[10px] text-slate-500">Clock out: next day</span>}
                    </td>
                    <td className="px-6 py-3 text-sm whitespace-nowrap">
                      <div className="font-medium text-slate-700">{Math.max(0, hours.total - hours.overtime).toFixed(2)}h + {hours.overtime.toFixed(2)}h OT = {hours.total.toFixed(2)}h</div>
                    </td>
                    <td className="px-6 py-3">
                      <div className="flex flex-col gap-1.5">
                        <select
                          value={record.dayType === 'Rest Day' ? 'Rest Day' : record.leaveType === 'Rest' ? 'None' : record.leaveType}
                          onChange={(e) => {
                            const val = e.target.value;
                            const isMalaysian = (emp.nationality || '').trim().toLowerCase() === 'malaysian';
                            if (val === 'Rest Day') {
                              if (!isMalaysian) return;
                              handleFieldChange(emp.id, 'dayType', 'Rest Day');
                              handleFieldChange(emp.id, 'leaveType', 'None');
                              handleFieldChange(emp.id, 'clockIn', '');
                              handleFieldChange(emp.id, 'clockOut', '');
                              handleFieldChange(emp.id, 'hasOT', false);
                              handleFieldChange(emp.id, 'otHours', 0);
                            } else {
                              handleFieldChange(emp.id, 'dayType', getEmployeeDayType(emp.id, primaryDate));
                              handleFieldChange(emp.id, 'leaveType', val);
                              if (val === 'None') handleFieldChange(emp.id, 'hasOT', calculateHours(record.clockIn, record.clockOut, emp).overtime > 0);
                            }
                            if (val !== 'None' && record.duration === undefined) {
                              handleFieldChange(emp.id, 'duration', 1);
                            }
                          }}
                          className="w-48 px-3 py-1.5 border border-slate-300 rounded focus:ring-2 focus:ring-blue-500 text-sm"
                        >
                          <option value="None">Working (Present)</option>
                          {!isForeignEmployee(emp) && <>
                            <option value="Annual">Annual Leave</option>
                            <option value="MC">Medical Leave (MC)</option>
                            <option value="Hospitalization">Hospitalization</option>
                            <option value="Maternity">Maternity Leave</option>
                          </>}
                          <option value="Unpaid Leave">Unpaid Leave</option>
                        </select>

                        {(emp.nationality || '').trim().toLowerCase() === 'malaysian' && (
                          <label className="flex items-center gap-2 text-xs font-medium text-amber-800">
                            <input
                              type="checkbox"
                              checked={record.dayType === 'Rest Day'}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  const schedule = getEmployeeSchedule(emp.id);
                                  handleFieldChange(emp.id, 'dayType', 'Rest Day');
                                  handleFieldChange(emp.id, 'leaveType', 'None');
                                  // Keep the employee's shift and configured OT window when
                                  // a Malaysian rest day is selected (for example 07:00-19:00).
                                  handleFieldChange(emp.id, 'clockIn', schedule.clockIn);
                                  handleFieldChange(emp.id, 'clockOut', schedule.clockOut);
                                  handleFieldChange(emp.id, 'hasOT', true);
                                  handleFieldChange(emp.id, 'otHours', calculateHours(schedule.clockIn, schedule.clockOut, emp).overtime);
                                } else {
                                  handleFieldChange(emp.id, 'dayType', getEmployeeDayType(emp.id, primaryDate));
                                }
                              }}
                              className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                            />
                            Rest Day
                          </label>
                        )}
                        {record.leaveType !== 'None' && record.leaveType !== 'Rest' && (
                          <div className="flex items-center gap-2 mt-1">
                            <select
                              value={record.duration || 1}
                              onChange={(e) => handleFieldChange(emp.id, 'duration', parseFloat(e.target.value))}
                              className="w-24 px-2 py-1 text-xs border border-slate-300 rounded focus:ring-2 focus:ring-blue-500"
                            >
                              <option value={1}>Full Day</option>
                              <option value={0.5}>Half Day</option>
                            </select>
                          </div>
                        )}

                        <div className="flex items-center justify-between">
                          <div className="text-[10px] text-slate-500 font-medium space-x-2">
                            {!isForeignEmployee(emp) && <>
                              <span>AL: {balances.annual}/{balances.annualLimit}</span>
                              <span>MC: {balances.mc}/{settings.mcDays}</span>
                            </>}
                            {record.leaveType === 'Unpaid Leave' && <span className="text-red-500">Unpaid: {balances.unpaid}</span>}
                          </div>
                          {record.leaveType !== 'None' && (
                            leaveWarning || record.leaveType === 'Unpaid Leave' ? (
                              <div className="flex items-center gap-1 text-red-600 text-[10px] font-bold">
                                <AlertTriangle className="w-3 h-3" />
                                UNPAID {leaveWarning ? `(${leaveWarning})` : ''}
                              </div>
                            ) : (
                              <div className="text-green-600 text-[10px] font-bold">
                                PAID LEAVE
                              </div>
                            )
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-3 text-right">
                      <div className="font-semibold text-slate-800">
                        RM {estPay.toFixed(2)}
                      </div>
                      {activeOt > 0 && (
                        <div className="text-[10px] text-slate-500">
                          (Incl. RM {(activeOt * otRate).toFixed(2)} OT)
                        </div>
                      )}
                    </td>
                    <td className="px-6 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleDelete(emp.id)}
                        disabled={!selectedDates.some(recordDate => dailyRecords.some(record => record.id === `${emp.id}_${recordDate}`))}
                        className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-red-600 border border-red-200 rounded hover:bg-red-50 disabled:opacity-40 disabled:cursor-not-allowed"
                        title="Delete saved attendance"
                      >
                        <Trash2 className="w-4 h-4" />
                        Delete
                      </button>
                    </td>
                  </tr>
                );
              })}
              {filteredEmployees.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-6 py-12 text-center text-slate-500">
                    No employees found for the selected criteria.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-3 rounded-b-xl">
          <button
            onClick={onClose}
            className="px-5 py-2 text-slate-600 font-medium hover:bg-slate-200 rounded-lg transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={Object.keys(edits).length === 0}
            className="flex items-center gap-2 px-6 py-2 bg-blue-600 text-white font-medium rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
          >
            <Save className="w-4 h-4" />
            Save Changes ({Object.keys(edits).length})
          </button>
        </div>
      </div>
      {advanceConfirmation && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/45 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
            <div className="flex items-start gap-3 p-5 border-b border-slate-200">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-slate-900">Advance payment affected</h3>
                <p className="mt-1 text-sm leading-5 text-slate-600">{advanceConfirmation.message}</p>
              </div>
            </div>
            <div className="flex justify-end gap-3 bg-slate-50 p-4">
              <button
                type="button"
                onClick={() => setAdvanceConfirmation(null)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const action = advanceConfirmation.action;
                  setAdvanceConfirmation(null);
                  action();
                }}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
              >
                Continue
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
