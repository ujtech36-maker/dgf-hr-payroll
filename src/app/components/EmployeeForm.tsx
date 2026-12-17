import { useState, useEffect } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { Employee, Branch, Project } from '../context/PayrollContext';
import { malaysiaDate } from '../utils/employeeStatus';
import { isValidBirthDate } from '../utils/employeeEpf';

const SHIFT_OPTIONS = [
  { shift: '07:00-15:00', ot: '15:00-19:00', label: '7:00 AM - 3:00 PM' },
  { shift: '19:00-03:00', ot: '03:00-07:00', label: '7:00 PM - 3:00 AM' },
];

interface EmployeeFormProps {
  employee: Employee | null;
  branches: Branch[];
  projects?: Project[];
  employees?: Employee[];
  onSave: (employee: Partial<Employee>) => Promise<void>;
  onCancel: () => void;
}

export default function EmployeeForm({ employee, branches, projects = [], employees = [], onSave, onCancel }: EmployeeFormProps) {
  const defaultBranch = branches.find(b => b.status === 'Active') || branches[0];

  const [formData, setFormData] = useState<Partial<Employee>>({
    employeeNo: '',
    fullName: '',
    icNumber: '',
    position: 'Static Guard',
    branch: defaultBranch?.name || '',
    branchCode: defaultBranch?.code || '',
    projectId: '',
    basicSalary: 1700,
    monthlyAllowance: 0,
    bankName: '',
    accountNumber: '',
    epfNumber: '',
    socsoNumber: '',
    nationality: 'Malaysian',
    gender: '',
    dateOfJoin: '',
    dateOfBirth: '',
    telephoneNumber: '',
    residentialAddress: '',
    workShift: SHIFT_OPTIONS[0].shift,
    otShift: SHIFT_OPTIONS[0].ot,
    offDay: '',
    paymentStructure: '8+3',
    status: 'Active',
  });
  const [nationalityOptions, setNationalityOptions] = useState<string[]>([]);
  const [validationError, setValidationError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [nationalityOpen, setNationalityOpen] = useState(false);

  useEffect(() => {
    fetch('/CH_Nationality_List_20171130_v1.csv')
      .then(response => response.text())
      .then(csv => {
        const options = csv.split(/\r?\n/).slice(1).map(value => value.trim()).filter(Boolean);
        setNationalityOptions(Array.from(new Set(['Malaysian', ...options])));
      })
      .catch(() => setNationalityOptions(['Malaysian', 'International']));
  }, []);

  useEffect(() => {
    if (employee) {
      setFormData({
        ...employee,
        dateOfBirth: employee.dateOfBirth === '-' ? '' : employee.dateOfBirth ?? '',
        monthlyAllowance: Number(employee.monthlyAllowance) || 0,
        accountNumber: employee.bankName?.trim().toUpperCase() === 'CASH' ? '-' : employee.accountNumber,
        workShift: employee.workShift || SHIFT_OPTIONS[0].shift,
        otShift: employee.otShift || SHIFT_OPTIONS[0].ot,
        paymentStructure: employee.paymentStructure || (employee.nationality?.toLowerCase() === 'malaysian' ? '8+3' : '8+4'),
      });
    } else {
      // Reset to default branch when opening for new employee
      const defaultBranch = branches.find(b => b.status === 'Active') || branches[0];
      setFormData(prev => ({
        ...prev,
        branch: defaultBranch?.name || '',
        branchCode: defaultBranch?.code || '',
        dateOfJoin: '',
        dateOfBirth: '',
        paymentStructure: prev.nationality?.toLowerCase() === 'malaysian' ? '8+3' : '8+4',
      }));
    }
  }, [employee, branches]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: name === 'basicSalary' || name === 'monthlyAllowance' ? (value === '' ? 0 : Number(value)) : value,
      ...(name === 'bankName' ? {
        accountNumber: value === 'CASH' ? '-' : (prev.accountNumber === '-' ? '' : prev.accountNumber),
      } : {}),
      ...(name === 'status' ? { inactiveDate: value === 'Inactive' ? prev.inactiveDate || malaysiaDate() : '' } : {}),
    }));
  };

  const handleNationalityChange = (nationality: string) => {
    const citizen = nationality.trim().toLowerCase() === 'malaysian';
    setFormData(prev => ({
      ...prev, nationality,
      paymentStructure: citizen ? '8+3' : '8+4',
    }));
  };

  const handleBranchChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const branchCode = e.target.value;
    const selectedBranch = branches.find(b => b.code === branchCode);

    setFormData(prev => ({
      ...prev,
      branch: selectedBranch?.name || '',
      branchCode: branchCode,
      projectId: '', // reset project when branch changes
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    if (formData.dateOfBirth && (!isValidBirthDate(formData.dateOfBirth) || formData.dateOfBirth > malaysiaDate())) {
      setValidationError('Enter a valid date of birth that is not in the future.');
      return;
    }
    if (!Number.isFinite(Number(formData.monthlyAllowance ?? 0)) || Number(formData.monthlyAllowance ?? 0) < 0) {
      setValidationError('Monthly allowance must be a non-negative amount.');
      return;
    }
    const normalizedIc = (formData.icNumber || '').trim().toLowerCase();
    const duplicateIc = employees.some(emp => emp.id !== employee?.id && (emp.icNumber || '').trim().toLowerCase() === normalizedIc);
    if (normalizedIc && duplicateIc) {
      setValidationError('This IC/Passport Number is already registered to another employee.');
      return;
    }
    setValidationError('');
    const branch = branches.find(b => b.code === formData.branchCode);
    const guardCode = formData.position === 'Head Guard' ? 'HG' : formData.position === 'Mobile Guard' ? 'MG' : formData.position === 'Supervisor' ? 'SV' : 'SG';
    const nationalityCode = formData.nationality?.toLowerCase() === 'malaysian' ? 'M' : 'I';
    const prefix = `${guardCode}${nationalityCode}`;
    const existingNumber = employee?.employeeNo?.match(/(\d{3})$/)?.[1];
    const nextNumber = Math.max(0, ...employees
      .filter(emp => emp.id !== employee?.id && new RegExp(`^${prefix}\\d{3}$`).test(emp.employeeNo || ''))
      .map(emp => Number(emp.employeeNo.slice(prefix.length)) || 0)) + 1;
    setIsSaving(true);
    try {
      await onSave({ ...formData, employeeNo: `${prefix}${existingNumber || String(nextNumber).padStart(3, '0')}` });
    } catch (error) {
      setValidationError(error instanceof Error ? error.message : 'Unable to save the employee.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-2 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-lg shadow-xl max-w-2xl w-full my-4 sm:my-8 max-h-[95vh] overflow-y-auto">
        <div className="p-4 sm:p-6 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white">
          <h2 className="text-lg sm:text-xl font-bold text-slate-900">
            {employee ? 'Edit Employee' : 'Add New Employee'}
          </h2>
          <button onClick={onCancel} disabled={isSaving} className="p-1 hover:bg-slate-100 rounded">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
            {employee ? <div className="sm:col-span-2">
              <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-2">Employee ID</label>
              <input type="text" value={employee.employeeNo} readOnly className="w-full px-4 py-2 border border-slate-300 rounded-lg bg-slate-50" />
            </div> : null}
            <div>
              <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-2">
                Full Name <span className="text-red-600" aria-hidden="true">*</span>
              </label>
              <input
                type="text"
                name="fullName"
                value={formData.fullName}
                onChange={handleChange}
                required
                className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-2">
                IC/Passport Number <span className="text-red-600" aria-hidden="true">*</span>
              </label>
              <input
                type="text"
                name="icNumber"
                value={formData.icNumber}
                onChange={handleChange}
                required
                className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-2">
                Position <span className="text-red-600" aria-hidden="true">*</span>
              </label>
              <select
                name="position"
                value={formData.position}
                onChange={handleChange}
                required
                className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="Head Guard">Head Guard</option>
                <option value="Static Guard">Static Guard</option>
                <option value="Mobile Guard">Mobile Guard</option>
                <option value="Supervisor">Supervisor</option>
              </select>
            </div>

            <div>
              <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-2">
                Branch <span className="text-red-600" aria-hidden="true">*</span>
              </label>
              <select
                name="branchCode"
                value={formData.branchCode}
                onChange={handleBranchChange}
                required
                className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">Select Branch</option>
                {branches.filter(b => b.status === 'Active').map(branch => (
                  <option key={branch.code} value={branch.code}>
                    {branch.code} - {branch.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-2">
                Project (Optional)
              </label>
              <select
                name="projectId"
                value={formData.projectId || ''}
                onChange={handleChange}
                className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">No Project Assigned</option>
                {projects.filter(p => p.branchCode === formData.branchCode).map(proj => (
                  <option key={proj.id} value={proj.id}>
                    {proj.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-2">
                Basic Salary (RM) <span className="text-red-600" aria-hidden="true">*</span>
              </label>
              <input
                type="number"
                name="basicSalary"
                value={formData.basicSalary}
                onChange={handleChange}
                required
                step="0.01"
                className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-2">
                Bank <span className="text-red-600" aria-hidden="true">*</span>
              </label>
              <select
                name="bankName"
                value={formData.bankName}
                onChange={handleChange}
                required
                className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">Select Bank</option>
                <option value="MBB">MBB</option>
                <option value="TNG">TNG</option>
                <option value="CASH">CASH</option>
                <option value="Maybank">Maybank</option>
                <option value="CIMB">CIMB</option>
                <option value="Public Bank">Public Bank</option>
                <option value="RHB">RHB</option>
                <option value="Hong Leong Bank">Hong Leong Bank</option>
                <option value="AmBank">AmBank</option>
                <option value="Bank Rakyat">Bank Rakyat</option>
                <option value="HSBC">HSBC</option>
                <option value="OCBC">OCBC</option>
                <option value="UOB">UOB</option>
                <option value="Affin">Affin</option>
                <option value="Bank Islam">Bank Islam</option>
                <option value="BSN">BSN</option>
              </select>
            </div>

            <div>
              <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-2" htmlFor="employee-monthly-allowance">Monthly Allowance (RM)</label>
              <input id="employee-monthly-allowance" type="number" name="monthlyAllowance" value={formData.monthlyAllowance ?? 0} onChange={handleChange} min="0" step="0.01" className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>

            <div>
              <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-2">
                Account Number <span className="text-red-600" aria-hidden="true">*</span>
              </label>
              <input
                type="text"
                name="accountNumber"
                value={formData.accountNumber}
                readOnly={formData.bankName === 'CASH'}
                onChange={handleChange}
                required
                className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-2">
                EPF Number <span className="text-red-600" aria-hidden="true">*</span>
              </label>
              <input
                type="text"
                name="epfNumber"
                value={formData.epfNumber}
                onChange={handleChange}
                required
                className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-2">
                PERKESO Number <span className="text-red-600" aria-hidden="true">*</span>
              </label>
              <input
                type="text"
                name="socsoNumber"
                value={formData.socsoNumber}
                onChange={handleChange}
                required
                className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-2">Nationality <span className="text-red-600" aria-hidden="true">*</span></label>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNationalityOpen(prev => !prev)}
                  className="w-full px-4 py-2 border border-slate-300 rounded-lg bg-white text-left flex items-center justify-between focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <span>{formData.nationality || 'Select Nationality'}</span>
                  <ChevronDown className={`w-4 h-4 text-slate-500 transition-transform ${nationalityOpen ? 'rotate-180' : ''}`} />
                </button>
                {nationalityOpen && (
                  <div className="absolute top-full left-0 right-0 z-40 mt-1 max-h-52 overflow-y-auto rounded-lg border border-slate-300 bg-white shadow-lg">
                    {nationalityOptions.map(nationality => (
                      <button
                        type="button"
                        key={nationality}
                        onClick={() => {
                          handleNationalityChange(nationality);
                          setNationalityOpen(false);
                        }}
                        className={`block w-full px-4 py-2 text-left text-sm hover:bg-blue-50 ${formData.nationality === nationality ? 'bg-blue-100 text-blue-800 font-medium' : 'text-slate-700'}`}
                      >
                        {nationality}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div>
              <label htmlFor="employee-date-of-birth" className="block text-xs sm:text-sm font-medium text-slate-700 mb-2">Date of Birth (Optional)</label>
              <input id="employee-date-of-birth" type="date" name="dateOfBirth" value={formData.dateOfBirth || ''} max={malaysiaDate()} onChange={handleChange} className="w-full px-4 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-2">Date of Join <span className="text-red-600" aria-hidden="true">*</span></label>
              <input type="date" name="dateOfJoin" value={formData.dateOfJoin || ''} onChange={handleChange} className="w-full px-4 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-2">Payment Structure <span className="text-red-600" aria-hidden="true">*</span></label>
              <select name="paymentStructure" value={formData.paymentStructure || ''} onChange={handleChange} required className="w-full px-4 py-2 border border-slate-300 rounded-lg">
                <option value="8+3">8+3</option><option value="8+4">8+4</option>
              </select>
            </div>
            <div>
              <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-2">Gender <span className="text-red-600" aria-hidden="true">*</span></label>
              <select name="gender" value={formData.gender || ''} onChange={handleChange} className="w-full px-4 py-2 border border-slate-300 rounded-lg">
                <option value="">Select Gender</option><option value="Female">Female</option><option value="Male">Male</option>
              </select>
            </div>
            <div><label className="block text-xs sm:text-sm font-medium text-slate-700 mb-2">Telephone No. <span className="text-red-600" aria-hidden="true">*</span></label>
            <input type="text" name="telephoneNumber" value={formData.telephoneNumber || ''} onChange={handleChange} className="w-full px-4 py-2 border border-slate-300 rounded-lg" /></div>
            <div>
              <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-2">Shift <span className="text-red-600" aria-hidden="true">*</span></label>
              <select name="workShift" value={formData.workShift || SHIFT_OPTIONS[0].shift} onChange={e => {
                const option = SHIFT_OPTIONS.find(item => item.shift === e.target.value) || SHIFT_OPTIONS[0];
                setFormData(prev => ({ ...prev, workShift: option.shift, otShift: option.ot }));
              }} className="w-full px-4 py-2 border border-slate-300 rounded-lg">
                {SHIFT_OPTIONS.map(option => <option key={option.shift} value={option.shift}>{option.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-2">OT <span className="text-red-600" aria-hidden="true">*</span></label>
              <select name="otShift" value={formData.otShift || SHIFT_OPTIONS[0].ot} onChange={handleChange} className="w-full px-4 py-2 border border-slate-300 rounded-lg">
                {SHIFT_OPTIONS.map(option => <option key={option.ot} value={option.ot}>{option.ot === '15:00-19:00' ? '3:00 PM - 7:00 PM' : '3:00 AM - 7:00 AM'}</option>)}
              </select>
            </div>
            <div><label className="block text-xs sm:text-sm font-medium text-slate-700 mb-2">Offday</label><select name="offDay" value={formData.offDay || 'N/A'} onChange={handleChange} className="w-full px-4 py-2 border border-slate-300 rounded-lg"><option value="N/A">N/A</option>{['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map(day => <option key={day} value={day}>{day}</option>)}</select></div>
            <div className="sm:col-span-2">
              <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-2">Address</label>
              <textarea name="residentialAddress" value={formData.residentialAddress || ''} onChange={handleChange} rows={2} className="w-full px-4 py-2 border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs sm:text-sm font-medium text-slate-700 mb-2">
                Status <span className="text-red-600" aria-hidden="true">*</span>
              </label>
              <select
                name="status"
                value={formData.status}
                onChange={handleChange}
                required
                className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
            {formData.status === 'Inactive' && (
              <div>
                <label htmlFor="employee-inactive-date" className="block text-sm font-medium text-slate-700 mb-2">Last Working Day <span className="text-red-600">*</span></label>
                <input id="employee-inactive-date" name="inactiveDate" type="date" required value={formData.inactiveDate || ''} onChange={handleChange} max={malaysiaDate()} className="w-full px-4 py-2 border border-slate-300 rounded-lg" />
              </div>
            )}
          </div>

          {validationError && <p className="mt-4 text-sm text-red-600">{validationError}</p>}

          <div className="mt-4 sm:mt-6 flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-3">
            <button
              type="button"
              onClick={onCancel}
              disabled={isSaving}
              className="px-4 py-2 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors text-slate-700 text-sm sm:text-base"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-4 py-2 bg-blue-900 text-white rounded-lg hover:bg-blue-800 transition-colors text-sm sm:text-base disabled:opacity-60"
            >
              {isSaving ? 'Saving...' : employee ? 'Update Employee' : 'Add Employee'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
