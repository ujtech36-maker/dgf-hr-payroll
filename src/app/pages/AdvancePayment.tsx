import { useState, useEffect } from 'react';
import { useBlocker } from 'react-router-dom';
import { usePayroll, Attendance, Employee } from '../context/PayrollContext';
import { Search, Eye, CheckSquare, Square, Calculator, CheckCircle, Upload, FileDown, AlertCircle, X, BadgeCheck, Printer, RefreshCw, Send } from 'lucide-react';
import { toast } from 'sonner';
import * as XLSX from 'xlsx';
import ConfirmDialog from '../components/ConfirmDialog';
import MonthPicker from '../components/MonthPicker';
import PDFViewer from '../components/PDFViewer';
import AdvanceSlipPreview from '../components/AdvanceSlipPreview';
import AdvanceGeneratePreview from '../components/AdvanceGeneratePreview';
import AdvanceApprovePreview from '../components/AdvanceApprovePreview';
import BankUploadPreview from '../components/BankUploadPreview';
import AdvancePaymentHistoryPreview from '../components/AdvancePaymentHistoryPreview';
import { createAdvanceSlipPdf, printAdvanceSlipPdf } from '../utils/advanceSlipPdf';

export default function AdvancePayment() {
  const { employees, branches, attendance, advances, payrolls, settings, generateAdvances, generatePayroll, createSingleAdvance, regenerateAdvance, approveAdvance, sendAdvancesToFinance, markAdvanceBankFileGenerated, deleteAdvanceRecords, revertAdvances, getAttendanceCycle, createAttendanceCycle, getAdvanceAttendance } = usePayroll();
  const currentYearMonth = new Date().toISOString().slice(0, 7);
  const [selectedMonth, setSelectedMonth] = useState(currentYearMonth);
  const [selectedBranch, setSelectedBranch] = useState('ALL');
  const [selectedStatus, setSelectedStatus] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedEmployees, setSelectedEmployees] = useState<Set<string>>(new Set());
  const [viewingAdvance, setViewingAdvance] = useState<any>(null);
  const [showGeneratePreview, setShowGeneratePreview] = useState(false);
  const [showGenerateConfirm, setShowGenerateConfirm] = useState(false);
  const [showApprovePreview, setShowApprovePreview] = useState(false);
  const [showApproveConfirm, setShowApproveConfirm] = useState(false);
  const [showBankUploadConfirm, setShowBankUploadConfirm] = useState(false);
  const [showBankUploadPreview, setShowBankUploadPreview] = useState(false);
  const [showRevertAdvanceConfirm, setShowRevertAdvanceConfirm] = useState(false);
  const [isReverting, setIsReverting] = useState(false);
  const [bankUploadRecords, setBankUploadRecords] = useState<any[]>([]);
  const [individualGenerateConfirm, setIndividualGenerateConfirm] = useState<string | null>(null);
  const [individualApproveConfirm, setIndividualApproveConfirm] = useState<string | null>(null);
  const [showHistoryPreview, setShowHistoryPreview] = useState(false);
  const [historyFilterMonth, setHistoryFilterMonth] = useState('ALL');
  const [historyFilterEmployee, setHistoryFilterEmployee] = useState('ALL');
  const [historyFilterBranch, setHistoryFilterBranch] = useState('ALL');
  const [historyFilterLocation, setHistoryFilterLocation] = useState('ALL');
  const [historySearchTerm, setHistorySearchTerm] = useState('');
  const [needsRecalculation, setNeedsRecalculation] = useState(false);
  const [showNavigationWarning, setShowNavigationWarning] = useState(false);
  const [showRecalculatePreview, setShowRecalculatePreview] = useState(false);
  const [pendingPayrollUpdate, setPendingPayrollUpdate] = useState<{ month: string; branch?: string } | null>(null);
  const [recalculationChanges, setRecalculationChanges] = useState<Array<{
    employeeName: string;
    employeeNo: string;
    attendanceDays: number;
    oldEligibility: string;
    newEligibility: string;
    oldAmount: number;
    newAmount: number;
  }>>([]);
  const [modifiedEmployees, setModifiedEmployees] = useState<Set<string>>(new Set());
  const [currentPage, setCurrentPage] = useState(1);
  const advancesPerPage = 5;
  const [historyCurrentPage, setHistoryCurrentPage] = useState(1);
  const historyPerPage = 5;

  // Block navigation if there are unsaved recalculations
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      needsRecalculation && currentLocation.pathname !== nextLocation.pathname
  );

  // Show warning when navigation is blocked
  useEffect(() => {
    if (blocker.state === 'blocked') {
      setShowNavigationWarning(true);
    }
  }, [blocker.state]);

  // Persist needsRecalculation state in localStorage for current month
  // Use the same key as Attendance page for cross-page sync
  useEffect(() => {
    const key = `needsRecalculation_${selectedMonth}`;
    const saved = localStorage.getItem(key);
    if (saved === 'true') {
      setNeedsRecalculation(true);
    } else {
      setNeedsRecalculation(false);
    }
  }, [selectedMonth]);

  useEffect(() => {
    const key = `needsRecalculation_${selectedMonth}`;
    if (needsRecalculation) {
      localStorage.setItem(key, 'true');
    } else {
      localStorage.removeItem(key);
    }
  }, [needsRecalculation, selectedMonth]);

  // Clear modified employees tracking when month changes
  useEffect(() => {
    setModifiedEmployees(new Set());
  }, [selectedMonth]);

  // Calculate max days based on calculation period
  const getMaxDays = () => {
    const start = parseInt(settings.advanceCalculationStartDate);
    const end = parseInt(settings.advanceCalculationEndDate);
    return end - start + 1;
  };

  const filteredEmployees = employees.filter(emp => {
    // Advances are only processed for current employees.
    if (emp.status !== 'Active' || emp.archivedDate) return false;
    const query = searchTerm.trim().toLowerCase();
    const assignedBranch = branches.find(branch => branch.code === emp.branchCode);
    const matchesSearch = [emp.fullName, emp.employeeNo, emp.branchCode, emp.branch, assignedBranch?.name]
      .some(value => value?.toLowerCase().includes(query));
    const matchesBranch = selectedBranch === 'ALL' || emp.branchCode === selectedBranch;
    return matchesSearch && matchesBranch;
  });

  const getAttendance = (employeeId: string): Attendance => {
    return getAdvanceAttendance(employeeId, selectedMonth);
  };

  const formatHours = (value: number) => {
    const rounded = Math.round((Number(value) || 0) * 100) / 100;
    return rounded.toFixed(2).replace(/\.00$/, '');
  };

  const getAdvanceInfo = (employeeId: string) => {
    const att = getAttendance(employeeId);
    const adv = advances.find(a => a.employeeId === employeeId && a.month === selectedMonth);

    let eligibility: 'Full' | 'Half' | 'None' = 'None';
    let amount = 0;

    // A Not Generated row is only a placeholder. Its eligibility and amount
    // must remain live so attendance edits are reflected immediately.
    if (adv && adv.status !== 'Not Generated') {
      eligibility = adv.eligibility;
      amount = adv.amount;
    } else {
      if (att.attendanceDays >= settings.minFullAdvanceDays) {
        eligibility = 'Full';
        amount = settings.fullAdvance;
      } else if (att.attendanceDays >= settings.minHalfAdvanceDays) {
        eligibility = 'Half';
        amount = settings.halfAdvance;
      }
    }

    return {
      attendance: att,
      eligibility,
      amount,
      status: adv?.status || 'Not Generated',
      generated: !!adv,
    };
  };

  const filteredEmployeesWithStatus = filteredEmployees.filter(emp => {
    if (selectedStatus === 'ALL') return true;
    const info = getAdvanceInfo(emp.id);
    return info.status === selectedStatus;
  });

  // Pagination calculations
  const totalPages = Math.ceil(filteredEmployeesWithStatus.length / advancesPerPage);
  const startIndex = (currentPage - 1) * advancesPerPage;
  const endIndex = startIndex + advancesPerPage;
  const paginatedEmployees = filteredEmployeesWithStatus.slice(startIndex, endIndex);

  // Reset to page 1 when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, selectedBranch, selectedMonth, selectedStatus]);

  const toggleSelectEmployee = (employeeId: string) => {
    const newSelection = new Set(selectedEmployees);
    if (newSelection.has(employeeId)) {
      newSelection.delete(employeeId);
    } else {
      newSelection.add(employeeId);
    }
    setSelectedEmployees(newSelection);
  };

  const toggleSelectAll = () => {
    if (selectedEmployees.size === filteredEmployeesWithStatus.length) {
      setSelectedEmployees(new Set());
    } else {
      setSelectedEmployees(new Set(filteredEmployeesWithStatus.map(e => e.id)));
    }
  };

  const selectedRegenerationOnly = selectedEmployees.size > 0 && Array.from(selectedEmployees).every(empId =>
    getAdvanceInfo(empId).status === 'Regeneration Needed'
  );
  const hasLockedSelection = Array.from(selectedEmployees).some(empId =>
    ['Sent to Finance', 'Paid', 'Bank File Generated'].includes(getAdvanceInfo(empId).status)
  );

  const getFilteredHistoryRecords = () => {
    // Report every saved advance so history mirrors the live processing table.
    const allAdvances = advances.filter(a => a.status !== 'Not Generated');

    return allAdvances
      .filter(adv => {
        const matchesMonth = historyFilterMonth === 'ALL' || adv.month === historyFilterMonth;
        const employee = employees.find(e => e.id === adv.employeeId);
        if (!employee) return false;
        // CRITICAL: Exclude archived/deleted employees from history
        if (employee.status !== 'Active' || employee.archivedDate) return false;
        const query = historySearchTerm.trim().toLowerCase();
        const branch = branches.find(b => b.code === employee.branchCode);
        const matchesSearch = !query || [
          employee.fullName,
          employee.employeeNo,
          employee.branchCode,
          employee.branch,
          branch?.name,
          branch?.location,
          branch?.state,
        ].some(value => value?.toLowerCase().includes(query));
        const matchesEmployee = historyFilterEmployee === 'ALL' || employee.fullName === historyFilterEmployee;
        const matchesBranch = historyFilterBranch === 'ALL' || employee.branchCode === historyFilterBranch;
        const matchesLocation = historyFilterLocation === 'ALL' || branch?.location === historyFilterLocation || branch?.state === historyFilterLocation;
        return matchesMonth && matchesEmployee && matchesBranch && matchesLocation && matchesSearch;
      })
      .map(adv => {
        const employee = employees.find(e => e.id === adv.employeeId);
        if (!employee) return null;
        const branch = branches.find(b => b.code === employee.branchCode);
        return {
          month: adv.month,
          employeeNo: employee.employeeNo,
          employeeName: employee.fullName,
          icNumber: employee.icNumber || 'N/A',
          branch: employee.branchCode,
          location: branch?.location || branch?.state || '-',
          bankName: employee.bankName,
          accountNumber: employee.accountNumber,
          eligibility: adv.eligibility,
          amount: adv.amount,
          outstandingAmount: Math.max(0, adv.amount - Number(payrolls.find(p => p.employeeId === adv.employeeId && p.month === adv.month)?.advance || 0)),
          repaymentStatus: Number(payrolls.find(p => p.employeeId === adv.employeeId && p.month === adv.month)?.advance || 0) >= adv.amount ? 'Deducted in Payroll' : adv.status === 'Generated' ? 'Pending Approval' : 'Outstanding',
          paymentDate: adv.paymentDate || '-',
          status: adv.status === 'Paid' ? 'Paid' : adv.status,
        };
      })
      .filter((record): record is NonNullable<typeof record> => record !== null)
      .sort((a, b) => b.month.localeCompare(a.month) || a.employeeName.localeCompare(b.employeeName));
  };

  // History pagination
  const allHistoryRecords = getFilteredHistoryRecords();
  const historyTotalPages = Math.ceil(allHistoryRecords.length / historyPerPage);
  const historyStartIndex = (historyCurrentPage - 1) * historyPerPage;
  const historyEndIndex = historyStartIndex + historyPerPage;
  const paginatedHistoryRecords = allHistoryRecords.slice(historyStartIndex, historyEndIndex);

  // Reset history page when filters change
  useEffect(() => {
    setHistoryCurrentPage(1);
  }, [historyFilterMonth, historyFilterEmployee, historyFilterBranch, historyFilterLocation, historySearchTerm]);

  // Generate payroll only after approved advance state has been committed.
  useEffect(() => {
    if (!pendingPayrollUpdate) return;
    const timer = window.setTimeout(() => {
      setPendingPayrollUpdate(null);
      void generatePayroll(pendingPayrollUpdate.month, pendingPayrollUpdate.branch).catch(error => {
        toast.error(error instanceof Error ? error.message : 'Unable to update payroll.');
      });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [advances, generatePayroll, pendingPayrollUpdate]);

  const handlePrintHistory = () => {
    const records = getFilteredHistoryRecords();
    const totalAmount = records.reduce((sum, r) => sum + r.amount, 0);
    const printWindow = window.open('', '_blank');
    if (printWindow) {
      const content = `
<!DOCTYPE html>
<html>
<head>
  <title>Advance Payment History Report</title>
  <style>
    @page { margin: 20mm; }
    body { font-family: Arial, sans-serif; padding: 0; margin: 0; color: #000; font-size: 10pt; }
    .header { text-align: center; margin-bottom: 20px; border-bottom: 3px double #000; padding-bottom: 15px; }
    .company { font-size: 16pt; font-weight: bold; margin: 0 0 5px 0; }
    .title { text-align: center; margin: 20px 0; font-size: 13pt; font-weight: bold; text-decoration: underline; }
    table { width: 100%; border-collapse: collapse; margin: 20px 0; font-size: 9pt; }
    th, td { border: 1px solid #000; padding: 6px 4px; text-align: left; }
    th { background-color: #e8e8e8; font-weight: bold; text-transform: uppercase; }
    .text-right { text-align: right; }
    .text-center { text-align: center; }
    @media print { button { display: none; } }
  </style>
</head>
<body>
  <div class="header">
    <div class="company">JASA SERVICES &amp; TECHNOLOGY SDN BHD</div>
    <div style="font-size: 9pt; color: #333;">Advance Payment History Report</div>
  </div>
  <div class="title">ADVANCE PAYMENT HISTORY</div>
  <p style="font-size: 9pt; margin-bottom: 15px;">Report Date: ${new Date().toLocaleDateString('en-MY')} | Total Records: ${records.length} | Total Amount: RM ${totalAmount.toFixed(2)}</p>
  <table>
    <thead>
      <tr>
        <th>No.</th>
        <th>Month</th>
        <th>Employee No</th>
        <th>Employee Name</th>
        <th>IC Number</th>
        <th>Branch</th>
        <th>Bank Name</th>
        <th>Account Number</th>
        <th class="text-center">Eligibility</th>
        <th class="text-right">Amount (RM)</th>
        <th class="text-right">Outstanding (RM)</th>
        <th class="text-center">Repayment</th>
        <th class="text-center">Payment Date</th>
        <th class="text-center">Status</th>
      </tr>
    </thead>
    <tbody>
      ${records.map((record, index) => `
        <tr>
          <td class="text-center">${index + 1}</td>
          <td>${record.month}</td>
          <td>${record.employeeNo}</td>
          <td>${record.employeeName}</td>
          <td>${record.icNumber}</td>
          <td>${record.branch}</td>
          <td>${record.bankName}</td>
          <td>${record.accountNumber}</td>
          <td class="text-center">${record.eligibility}</td>
          <td class="text-right">${record.amount.toFixed(2)}</td>
          <td class="text-right">${record.outstandingAmount.toFixed(2)}</td>
          <td class="text-center">${record.repaymentStatus}</td>
          <td class="text-center">${record.paymentDate}</td>
          <td class="text-center">${record.status}</td>
        </tr>
      `).join('')}
    </tbody>
    <tfoot>
      <tr style="background-color: #f5f5f5; font-weight: bold;">
        <td colspan="9" class="text-right">TOTAL AMOUNT:</td>
        <td class="text-right">RM ${totalAmount.toFixed(2)}</td>
        <td colspan="4"></td>
      </tr>
    </tfoot>
  </table>
</body>
</html>
      `;
      printWindow.document.write(content);
      printWindow.document.close();
      printWindow.print();
      toast.success('Print dialog opened');
    }
  };

  const handleDownloadHistoryPDF = () => {
    handlePrintHistory();
    toast.success('PDF download initiated');
  };

  const handleDownloadHistoryExcel = () => {
    const records = getFilteredHistoryRecords();
    const worksheet = XLSX.utils.json_to_sheet(
      records.map((record, index) => ({
        'No.': index + 1,
        'Month': record.month,
        'Employee No': record.employeeNo,
        'Employee Name': record.employeeName,
        'IC Number': record.icNumber,
        'Branch': record.branch,
        'Bank Name': record.bankName,
        'Account Number': record.accountNumber,
        'Eligibility': record.eligibility,
        'Amount (RM)': record.amount.toFixed(2),
        'Outstanding (RM)': record.outstandingAmount.toFixed(2),
        'Repayment': record.repaymentStatus,
        'Payment Date': record.paymentDate,
        'Status': record.status,
      }))
    );
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Advance Payment History');
    XLSX.writeFile(workbook, `advance-payment-history-${new Date().toISOString().split('T')[0]}.xlsx`);
    toast.success('Excel file downloaded');
  };

  const handleRecalculate = () => {
    // Load modified employees from localStorage (synced from Attendance page)
    const savedModifiedEmployees = localStorage.getItem(`modifiedEmployees_${selectedMonth}`);
    let employeesToCheck = new Set(modifiedEmployees);

    if (savedModifiedEmployees) {
      try {
        const employeeIds = JSON.parse(savedModifiedEmployees);
        employeeIds.forEach((id: string) => employeesToCheck.add(id));
      } catch {
        // ignore parse errors
      }
    }

    // Calculate what WOULD change before actually recalculating
    const changes: Array<{
      employeeName: string;
      employeeNo: string;
      attendanceDays: number;
      oldEligibility: string;
      newEligibility: string;
      oldAmount: number;
      newAmount: number;
    }> = [];

    // Only check modified employees
    employeesToCheck.forEach(empId => {
      const att = getAdvanceAttendance(empId, selectedMonth);

      const employee = employees.find(e => e.id === empId);
      if (!employee || employee.archivedDate) return;

      // Get current advance data
      const currentAdvance = advances.find(a => a.employeeId === empId && a.month === selectedMonth);

      // Calculate new eligibility and amount based on current attendance
      let newEligibility: 'Full' | 'Half' | 'None' = 'None';
      let newAmount = 0;

      if (att.attendanceDays >= settings.minFullAdvanceDays) {
        newEligibility = 'Full';
        newAmount = settings.fullAdvance;
      } else if (att.attendanceDays >= settings.minHalfAdvanceDays) {
        newEligibility = 'Half';
        newAmount = settings.halfAdvance;
      }

      // Track all modified employees, even if no change in eligibility/amount
      changes.push({
        employeeName: employee.fullName,
        employeeNo: employee.employeeNo,
        attendanceDays: att.attendanceDays,
        oldEligibility: currentAdvance?.eligibility || 'None',
        newEligibility: newEligibility,
        oldAmount: currentAdvance?.amount || 0,
        newAmount: newAmount,
      });
    });

    if (changes.length === 0) {
      toast.info('No modified employees found.');
      setNeedsRecalculation(false);
      setModifiedEmployees(new Set());
      return;
    }

    // Show preview dialog
    setRecalculationChanges(changes);
    setShowRecalculatePreview(true);
  };

  const confirmRecalculate = () => {
    // Delete advance records for modified employees to reset their status to "Not Generated"
    const modifiedEmpArray = Array.from(modifiedEmployees);
    if (modifiedEmpArray.length > 0) {
      deleteAdvanceRecords(modifiedEmpArray, selectedMonth);
    }

    // Recalculate advance records only. Payroll is updated after advances are approved.
    generateAdvances(selectedMonth, true);

    // Clear recalculation flags and modified employees tracking
    setNeedsRecalculation(false);
    setModifiedEmployees(new Set());
    setShowRecalculatePreview(false);
    setShowNavigationWarning(false);

    // Clear from localStorage to sync with Attendance page
    localStorage.removeItem(`needsRecalculation_${selectedMonth}`);
    localStorage.removeItem(`modifiedEmployees_${selectedMonth}`);

    // Dispatch custom event to notify Attendance page
    window.dispatchEvent(new CustomEvent('recalculationComplete', { detail: { month: selectedMonth } }));

    toast.success('Advance payment and payroll recalculated successfully.');

    // If navigation was blocked and we're recalculating, proceed with navigation
    if (blocker.state === 'blocked') {
      blocker.proceed();
    }
  };

  const handleNavigationProceed = () => {
    // Leave WITHOUT recalculating - keep needsRecalculation flag so button still shows
    setShowNavigationWarning(false);
    // DON'T clear needsRecalculation - user chose to leave without saving
    if (blocker.state === 'blocked') {
      blocker.proceed();
    }
  };

  const handleNavigationCancel = () => {
    setShowNavigationWarning(false);
    if (blocker.state === 'blocked') {
      blocker.reset();
    }
  };

  const handleRecalculateAndProceed = () => {
    // Close navigation warning, then show preview dialog
    setShowNavigationWarning(false);
    // This will show the preview dialog - confirmRecalculate() will handle navigation proceed
    handleRecalculate();
  };

  const handleCancelRecalculatePreview = () => {
    setShowRecalculatePreview(false);
    // If navigation was blocked and user cancels preview, show navigation warning again
    if (blocker.state === 'blocked') {
      setShowNavigationWarning(true);
    }
  };

  const handleGenerateSelected = () => {
    if (selectedEmployees.size === 0) {
      toast.error('Please select employees.');
      return;
    }

    // Auto-create attendance cycle if it doesn't exist
    const cycle = getAttendanceCycle(selectedMonth, selectedBranch === 'ALL' ? undefined : selectedBranch);
    if (!cycle) {
      const targetBranch = selectedBranch === 'ALL' ? 'ALL' : selectedBranch;
      createAttendanceCycle({
        month: selectedMonth,
        branch: targetBranch,
        status: 'Draft',
        generatedFor: selectedBranch === 'ALL' ? 'All Active Employees' : 'Selected Branch',
        copiedFromPreviousMonth: false,
        completedDate: null,
      });
      toast.success('Attendance cycle created automatically for ' + selectedMonth);
    }

    setShowGeneratePreview(true);
  };

  const handleGeneratePreviewContinue = () => {
    setShowGeneratePreview(false);
    setShowGenerateConfirm(true);
  };

  const confirmGenerate = async () => {
    if (hasLockedSelection) {
      toast.error('Advances sent to Finance or completed cannot be regenerated.');
      return;
    }
    const employeeIds = Array.from(selectedEmployees).filter(empId => {
      const status = getAdvanceInfo(empId).status;
      return status === 'Not Generated' || status === 'Regeneration Needed';
    });
    if (employeeIds.length === 0) {
      toast.error('Select advances that are Not Generated or need regeneration.');
      return;
    }

    // Regeneration updates the existing record; normal generation creates a new
    // record. Never create a duplicate for a Regeneration Needed advance.
    try {
    for (const empId of employeeIds) {
      if (getAdvanceInfo(empId).status === 'Regeneration Needed') {
        await regenerateAdvance(empId, selectedMonth);
      } else {
        createSingleAdvance(empId, selectedMonth);
      }
    }

    toast.success(`${selectedRegenerationOnly ? 'Advance payment regenerated' : 'Advance payment generated'} for ${employeeIds.length} employee(s).`);
    setShowGenerateConfirm(false);
    setSelectedEmployees(new Set());
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to regenerate advances.');
    }
  };

  const handleRevertAdvances = async () => {
    if (isReverting) return;
    if (hasLockedSelection) {
      toast.error('Advances sent to Finance or completed cannot be reverted.');
      return;
    }
    const employeeIds = Array.from(selectedEmployees).filter(employeeId =>
      advances.some(advance => advance.employeeId === employeeId && advance.month === selectedMonth)
    );
    if (employeeIds.length === 0) {
      toast.error('Select employees with saved advances to revert.');
      return;
    }
    setIsReverting(true);
    try {
      await revertAdvances(employeeIds, selectedMonth);
      setSelectedEmployees(new Set());
      setShowRevertAdvanceConfirm(false);
      toast.success(`${employeeIds.length} advance(s) reverted to Not Generated. Attendance refreshed.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to revert advance payments.');
    } finally {
      setIsReverting(false);
    }
  };

  const handleApproveSelected = () => {
    if (selectedEmployees.size === 0) {
      toast.error('Please select employees.');
      return;
    }

    // Approval must never generate records for unselected employees. Require
    // every selected employee to have an existing Generated advance first.
    const needsGeneration = Array.from(selectedEmployees).some(empId => {
      const adv = advances.find(a => a.employeeId === empId && a.month === selectedMonth);
      return !adv || adv.status !== 'Generated';
    });

    if (needsGeneration) {
      toast.error('Only employees with Generated advance status can be approved. Generate the selected employees first.');
      return;
    }

    setShowApprovePreview(true);
  };

  const handleApprovePreviewContinue = () => {
    setShowApprovePreview(false);
    setShowApproveConfirm(true);
  };

  const confirmApprove = () => {
    let approvedCount = 0;
    selectedEmployees.forEach(empId => {
      const adv = advances.find(a => a.employeeId === empId && a.month === selectedMonth);
      if (adv && adv.status === 'Generated') {
        approveAdvance(empId, selectedMonth);
        approvedCount += 1;
      }
    });
    if (approvedCount > 0) {
      setPendingPayrollUpdate({
        month: selectedMonth,
        branch: selectedBranch === 'ALL' ? undefined : selectedBranch,
      });
    }
    toast.success('Advance payment approved and payroll updated successfully.');
    setShowApproveConfirm(false);
    setSelectedEmployees(new Set());
  };

  const handleSendToFinance = () => {
    const employeeIds = Array.from(selectedEmployees).filter(empId => {
      const advance = advances.find(item => item.employeeId === empId && item.month === selectedMonth);
      return advance?.status === 'Approved';
    });
    if (employeeIds.length === 0) {
      toast.error('Select approved advances to send to Finance.');
      return;
    }
    sendAdvancesToFinance(employeeIds, selectedMonth);
    setSelectedEmployees(new Set());
    toast.success(`${employeeIds.length} advance payment(s) sent to Finance.`);
  };

  const handleGenerateBankUpload = () => {
    if (selectedEmployees.size === 0) {
      toast.error('Please select employees.');
      return;
    }

    const allPaid = Array.from(selectedEmployees).every(empId => {
      const adv = advances.find(a => a.employeeId === empId && a.month === selectedMonth);
      return adv && adv.status === 'Paid';
    });

    if (!allPaid) {
      toast.error('All selected employees must have Paid status.');
      return;
    }

    setShowBankUploadConfirm(true);
  };

  const confirmBankUpload = () => {
    const monthDate = new Date(selectedMonth + '-01');
    const monthYear = monthDate.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }).replace(' ', '').toUpperCase();
    let referenceCounter = 1;

    const records = Array.from(selectedEmployees).map(empId => {
      const employee = employees.find(e => e.id === empId);
      const adv = advances.find(a => a.employeeId === empId && a.month === selectedMonth);

      if (!employee || !adv) return null;

      const record = {
        employeeNo: employee.employeeNo,
        employeeName: employee.fullName,
        branch: employee.branchCode,
        bankName: employee.bankName,
        bankAccountNumber: employee.accountNumber,
        paymentAmount: adv.amount,
        paymentType: 'Advance' as const,
        paymentDate: `${selectedMonth}-20`,
        paymentReference: `DGF-ADV-${monthYear}-${String(referenceCounter++).padStart(3, '0')}`,
        paymentStatus: 'Paid'
      };

      markAdvanceBankFileGenerated(empId, selectedMonth);
      return record;
    }).filter(Boolean);

    setBankUploadRecords(records);
    setShowBankUploadConfirm(false);
    setShowBankUploadPreview(true);
    toast.success('Bank file generated successfully.');
  };

  const handleExportCSV = () => {
    const headers = ['No.', 'Employee No', 'Employee Name', 'Branch', 'Bank Name', 'Account Number', 'Amount (RM)', 'Type', 'Reference No', 'Status'];
    const csvContent = [
      headers.join(','),
      ...bankUploadRecords.map((record, index) => [
        index + 1,
        record.employeeNo,
        `"${record.employeeName}"`,
        record.branch,
        record.bankName,
        record.bankAccountNumber,
        record.paymentAmount.toFixed(2),
        record.paymentType,
        record.paymentReference,
        record.paymentStatus
      ].join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bank-upload-advance-${selectedMonth}.csv`;
    a.click();
    toast.success('Selected records exported successfully.');
  };

  const handleExportExcel = () => {
    toast.success('Selected records exported successfully.');
  };

  const handleDownloadBankPDF = () => {
    window.print();
    toast.success('Selected records exported successfully.');
  };

  const handleViewAdvance = (employeeId: string) => {
    const employee = employees.find(e => e.id === employeeId);
    const info = getAdvanceInfo(employeeId);
    const att = info.attendance;

    if (employee) {
      // Create advance object even if not generated yet
      const adv = advances.find(a => a.employeeId === employeeId && a.month === selectedMonth) || {
        id: `temp-${employeeId}`,
        employeeId: employeeId,
        month: selectedMonth,
        eligibility: info.eligibility,
        amount: info.amount,
        status: info.status as any,
      };
      setViewingAdvance({ employee, advance: adv, attendance: att });
    }
  };

  const attendanceDataMap = new Map();
  filteredEmployeesWithStatus.forEach(emp => {
    attendanceDataMap.set(emp.id, getAttendance(emp.id));
  });

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="flex flex-col gap-4">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-slate-900">Advance Payment</h1>
          <p className="text-sm md:text-base text-slate-600 mt-1">Generate, approve and process employee advance payments</p>
        </div>

        {/* Filters Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <MonthPicker value={selectedMonth} onChange={setSelectedMonth} />

          <select
            value={selectedBranch}
            onChange={(e) => setSelectedBranch(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="ALL">All Branches</option>
            {branches.filter(b => b.status === 'Active').map(branch => (
              <option key={branch.code} value={branch.code}>{branch.code} - {branch.name}</option>
            ))}
          </select>

          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="ALL">All Status</option>
            <option value="Not Generated">Not Generated</option>
            <option value="Generated">Generated</option>
            <option value="Approved">Approved for Payment</option>
            <option value="Regeneration Needed">Regeneration Needed</option>
            <option value="Sent to Finance">Sent to Finance</option>
            {/* <option value="Paid">Paid</option> */}
            {/* <option value="Bank File Generated">Bank File Generated</option> */}
          </select>
        </div>

        {/* Action Buttons Row */}
        <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          <button
            onClick={handleGenerateSelected}
            disabled={selectedEmployees.size === 0 || hasLockedSelection || Array.from(selectedEmployees).some(empId => {
              const info = getAdvanceInfo(empId);
              return info.status === 'Generated' || info.status === 'Approved' || info.status === 'Paid' || info.status === 'Bank File Generated';
            })}
            className="px-3 py-2 rounded-lg text-sm font-medium transition-colors bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
            title={Array.from(selectedEmployees).some(empId => {
              const info = getAdvanceInfo(empId);
              return info.status === 'Generated' || info.status === 'Approved' || info.status === 'Paid' || info.status === 'Bank File Generated' || info.status === 'Sent to Finance';
            }) ? 'Only Not Generated or Regeneration Needed advances can be generated' : ''}
          >
            {selectedRegenerationOnly ? 'Regenerate Advance' : 'Generate Advances'} {selectedEmployees.size > 0 ? `(${selectedEmployees.size})` : ''}
          </button>
          <button
            onClick={handleApproveSelected}
            disabled={selectedEmployees.size === 0 || needsRecalculation}
            className="px-3 py-2 rounded-lg text-sm font-medium transition-colors bg-green-600 text-white hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed"
            title={needsRecalculation ? 'Please recalculate before approving' : ''}
          >
            Approve Advance {selectedEmployees.size > 0 ? `(${selectedEmployees.size})` : ''}
          </button>
          <button
            onClick={handleSendToFinance}
            disabled={selectedEmployees.size === 0 || !Array.from(selectedEmployees).some(empId => advances.some(a => a.employeeId === empId && a.month === selectedMonth && a.status === 'Approved'))}
            className="px-3 py-2 rounded-lg text-sm font-medium transition-colors bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Send className="inline-block w-4 h-4 mr-1" /> Send to Finance
          </button>
          <button
            onClick={() => setShowRevertAdvanceConfirm(true)}
            disabled={isReverting || !advances.some(advance => advance.month === selectedMonth && selectedEmployees.has(advance.employeeId))}
            className="px-3 py-2 rounded-lg text-sm font-medium transition-colors bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed"
            title="Revert only selected employees' saved advances"
          >
            {isReverting ? 'Reverting...' : 'Revert Advance'}
          </button>
        </div>
      </div>

      {/* Search Bar */}
      <div className="bg-white border-b border-slate-200 px-6 py-3">
        <div className="flex items-center justify-between gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search by name or employee number..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {needsRecalculation && (
            <div className="bg-orange-50 border border-orange-200 rounded-lg px-3 py-2 flex items-center gap-2">
              <Calculator className="w-4 h-4 text-orange-600" />
              <span className="text-sm text-orange-800">Recalculation required</span>
              <button
                onClick={handleRecalculate}
                className="ml-2 px-3 py-1 bg-orange-600 text-white rounded-lg hover:bg-orange-700 text-xs"
              >
                Recalculate
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="px-6 py-2 bg-slate-50 border-b border-slate-200 text-xs text-slate-600 flex flex-wrap gap-x-5 gap-y-1">
        <span><strong>Days</strong>: eligible attendance days</span>
        <span><strong>OT</strong>: normal-day overtime hours</span>
        <span><strong>RD</strong>: rest-day overtime hours</span>
        <span><strong>PH</strong>: public-holiday overtime hours</span>
        <span><strong>Unpaid</strong>: unpaid-leave days</span>
      </div>

      {/* Advance Table */}
      <div className="bg-white rounded-lg shadow overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1200px]">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 text-center w-12">
                  <button onClick={toggleSelectAll}>
                    {selectedEmployees.size === filteredEmployeesWithStatus.length && filteredEmployeesWithStatus.length > 0 ? (
                      <CheckSquare className="w-5 h-5 text-blue-600" />
                    ) : (
                      <Square className="w-5 h-5 text-slate-400" />
                    )}
                  </button>
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Employee</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Branch</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">Attendance Summary (1-10th of the month)</th>
                <th className="px-4 py-3 text-center text-xs font-medium text-slate-500 uppercase tracking-wider">Eligibility</th>
                <th className="px-4 py-3 text-right text-xs font-medium text-slate-500 uppercase tracking-wider">Advance Amount</th>
                <th className="px-4 py-3 text-center text-xs font-medium text-slate-500 uppercase tracking-wider">Status</th>
                <th className="px-4 py-3 text-center text-xs font-medium text-slate-500 uppercase tracking-wider">Actions</th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-slate-200">
              {paginatedEmployees.map((employee, index) => {
                const info = getAdvanceInfo(employee.id);
                const att = info.attendance;

                return (
                  <tr key={`employee-${employee.id}-${index}`} className="hover:bg-slate-50">
                    <td className="px-4 py-3 text-center">
                      <button onClick={() => toggleSelectEmployee(employee.id)}>
                        {selectedEmployees.has(employee.id) ? (
                          <CheckSquare className="w-5 h-5 text-blue-600" />
                        ) : (
                          <Square className="w-5 h-5 text-slate-400" />
                        )}
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <div>
                        <p className="text-sm font-medium text-slate-900">{employee.fullName}</p>
                        <p className="text-xs text-slate-500">{employee.employeeNo}</p>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-sm text-slate-600">{employee.branch}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1 text-xs">
                        <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                          Days {att.attendanceDays}
                        </span>
                        <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                          OT {formatHours(att.otHours)}h
                        </span>
                        <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                          RD {formatHours(att.restDayHours)}h
                        </span>
                        <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                          PH {formatHours(att.publicHolidayHours)}h
                        </span>
                        <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                          Unpaid {att.unpaidDays}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className={`text-xs font-medium ${
                        info.eligibility === 'Full' ? 'text-green-700' :
                        info.eligibility === 'Half' ? 'text-orange-700' :
                        'text-red-700'
                      }`}>
                        {info.eligibility}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-green-600">
                      RM {info.amount.toFixed(2)}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className={`text-xs font-medium ${
                        info.status === 'Bank File Generated' ? 'text-indigo-700' :
                        info.status === 'Sent to Finance' ? 'text-emerald-700' :
                        info.status === 'Regeneration Needed' ? 'text-orange-700' :
                        info.status === 'Paid' ? 'text-emerald-700' :
                        info.status === 'Approved' ? 'text-green-700' :
                        info.status === 'Generated' ? 'text-blue-700' :
                        'text-slate-600'
                      }`}>
                        {info.status === 'Paid' ? 'Paid' :
                         info.status === 'Approved' ? 'Approved for Payment' :
                         info.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-center gap-2">
                        {(info.status === 'Paid' || info.status === 'Bank File Generated') ? (
                          <>
                            <button
                              onClick={() => handleViewAdvance(employee.id)}
                              className="p-1 text-purple-600 hover:bg-purple-50 rounded"
                              title="View Advance Slip"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <button
                              disabled
                              className="p-1 text-slate-400 bg-slate-50 rounded cursor-not-allowed opacity-40"
                              title="Locked - Payment Completed"
                            >
                              <CheckCircle className="w-4 h-4" />
                            </button>
                            <button
                              className="p-1 text-emerald-600 bg-emerald-50 rounded cursor-default"
                              title="Payment Completed"
                              disabled
                            >
                              <BadgeCheck className="w-4 h-4" />
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              onClick={() => handleViewAdvance(employee.id)}
                              className="p-1 text-purple-600 hover:bg-purple-50 rounded"
                              title="Preview Advance Slip"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            {info.status === 'Regeneration Needed' ? (
                              <button
                                onClick={async () => {
                                  try {
                                    await regenerateAdvance(employee.id, selectedMonth);
                                    toast.success(`Advance regenerated for ${employee.fullName}`);
                                  } catch (error) {
                                    toast.error(error instanceof Error ? error.message : 'Unable to regenerate advance.');
                                  }
                                }}
                                className="p-1 text-orange-600 hover:bg-orange-50 rounded"
                                title="Regenerate Advance"
                              >
                                <RefreshCw className="w-4 h-4" />
                              </button>
                            ) : (
                            info.status === 'Not Generated' ? (
                              <button
                                onClick={() => setIndividualGenerateConfirm(employee.id)}
                                className="p-1 text-blue-600 hover:bg-blue-50 rounded"
                                title={needsRecalculation ? 'Please recalculate before generating' : 'Generate Advance'}
                                disabled={needsRecalculation}
                              >
                                <Calculator className={`w-4 h-4 ${needsRecalculation ? 'opacity-30' : ''}`} />
                              </button>
                            ) : (
                              <button
                                onClick={() => setIndividualApproveConfirm(employee.id)}
                                className="p-1 text-green-600 hover:bg-green-50 rounded"
                                title={needsRecalculation ? 'Please recalculate before approving' : 'Approve Advance'}
                                disabled={info.status !== 'Generated' || needsRecalculation}
                              >
                                <CheckCircle className={`w-4 h-4 ${info.status !== 'Generated' || needsRecalculation ? 'opacity-30' : ''}`} />
                              </button>
                            )
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* Pagination */}
          {filteredEmployeesWithStatus.length > 0 && totalPages > 1 && (
            <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between">
              <div className="text-sm text-slate-600">
                Showing {startIndex + 1} to {Math.min(endIndex, filteredEmployeesWithStatus.length)} of {filteredEmployeesWithStatus.length} employees
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                  disabled={currentPage === 1}
                  className="px-3 py-1 border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed text-sm"
                >
                  Previous
                </button>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map(page => (
                  <button
                    key={page}
                    onClick={() => setCurrentPage(page)}
                    className={`px-3 py-1 rounded-lg text-sm ${
                      currentPage === page
                        ? 'bg-blue-900 text-white'
                        : 'border border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {page}
                  </button>
                ))}
                <button
                  onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                  disabled={currentPage === totalPages}
                  className="px-3 py-1 border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed text-sm"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Advance Payment History */}
      <div className="bg-white rounded-lg shadow">
        <div className="p-4 border-b border-slate-200">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-900">Advance Payment History</h3>
            <div className="flex gap-2">
              <button
                onClick={handlePrintHistory}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg hover:bg-slate-50 flex items-center gap-2"
              >
                <Printer className="w-4 h-4" />
                Print
              </button>
              <button
                onClick={handleDownloadHistoryPDF}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg hover:bg-slate-50 flex items-center gap-2"
              >
                <FileDown className="w-4 h-4" />
                PDF
              </button>
              <button
                onClick={handleDownloadHistoryExcel}
                className="px-3 py-2 text-sm bg-green-600 text-white rounded-lg hover:bg-green-700 flex items-center gap-2"
              >
                <FileDown className="w-4 h-4" />
                Excel
              </button>
            </div>
          </div>
        </div>
        <div className="p-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 mb-4">
            <input
              type="search"
              value={historySearchTerm}
              onChange={(e) => setHistorySearchTerm(e.target.value)}
              placeholder="Search"
              aria-label="Search advance payment history"
              className="px-3 py-2 border border-slate-300 rounded-lg text-xs"
            />
            <MonthPicker
              value={historyFilterMonth}
              onChange={setHistoryFilterMonth}
              allowAll={true}
              placeholder="Select month"
            />
            <select
              value={historyFilterEmployee}
              onChange={(e) => setHistoryFilterEmployee(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-xs"
            >
              <option value="ALL">All Employees</option>
              {employees.filter(emp => emp.status === 'Active' && !emp.archivedDate).map((emp, index) => (
                <option key={`emp-${emp.id}-${index}`} value={emp.fullName}>{emp.fullName}</option>
              ))}
            </select>
            <select
              value={historyFilterBranch}
              onChange={(e) => setHistoryFilterBranch(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-xs"
            >
              <option value="ALL">All Branches</option>
              {branches.filter(b => b.status === 'Active').map(branch => (
                <option key={branch.code} value={branch.code}>{branch.code} - {branch.name}</option>
              ))}
            </select>
            <select value={historyFilterLocation} onChange={(e) => setHistoryFilterLocation(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-lg text-xs">
              <option value="ALL">All Locations</option>
              {Array.from(new Set(branches.filter(b => b.status === 'Active').flatMap(b => [b.location, b.state].filter(Boolean)))).map(location => <option key={location} value={location}>{location}</option>)}
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 sticky top-0">
                <tr>
                  <th className="px-2 py-2 text-left font-semibold text-slate-700">Month</th>
                  <th className="px-2 py-2 text-left font-semibold text-slate-700">Employee No</th>
                  <th className="px-2 py-2 text-left font-semibold text-slate-700">Employee Name</th>
                  <th className="px-2 py-2 text-left font-semibold text-slate-700">IC Number</th>
                  <th className="px-2 py-2 text-left font-semibold text-slate-700">Branch</th>
                  <th className="px-2 py-2 text-left font-semibold text-slate-700">Location</th>
                  <th className="px-2 py-2 text-left font-semibold text-slate-700">Bank Name</th>
                  <th className="px-2 py-2 text-left font-semibold text-slate-700">Account Number</th>
                  <th className="px-2 py-2 text-center font-semibold text-slate-700">Eligibility</th>
                  <th className="px-2 py-2 text-right font-semibold text-slate-700">Amount (RM)</th>
                  <th className="px-2 py-2 text-right font-semibold text-slate-700">Outstanding (RM)</th>
                  <th className="px-2 py-2 text-center font-semibold text-slate-700">Repayment</th>
                  <th className="px-2 py-2 text-center font-semibold text-slate-700">Payment Date</th>
                  <th className="px-2 py-2 text-center font-semibold text-slate-700">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {paginatedHistoryRecords.map((record, index) => (
                  <tr key={`history-${index}`} className="hover:bg-slate-50">
                    <td className="px-2 py-2 text-slate-900">{record.month}</td>
                    <td className="px-2 py-2 text-slate-900">{record.employeeNo}</td>
                    <td className="px-2 py-2 text-slate-900">{record.employeeName}</td>
                    <td className="px-2 py-2 text-slate-700">{record.icNumber}</td>
                    <td className="px-2 py-2 text-slate-700">{record.branch}</td>
                    <td className="px-2 py-2 text-slate-700">{record.location}</td>
                    <td className="px-2 py-2 text-slate-700">{record.bankName}</td>
                    <td className="px-2 py-2 text-slate-700">{record.accountNumber}</td>
                    <td className="px-2 py-2 text-center">
                      <span className="text-xs font-medium text-green-700">
                        {record.eligibility}
                      </span>
                    </td>
                    <td className="px-2 py-2 text-right font-semibold text-slate-900">RM {record.amount.toFixed(2)}</td>
                    <td className="px-2 py-2 text-right font-semibold text-orange-700">RM {record.outstandingAmount.toFixed(2)}</td>
                    <td className="px-2 py-2 text-center text-slate-600">{record.repaymentStatus}</td>
                    <td className="px-2 py-2 text-center text-slate-600">{record.paymentDate}</td>
                    <td className="px-2 py-2 text-center">
                      <span className="text-xs font-medium text-emerald-700">
                        {record.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* History Pagination */}
          {allHistoryRecords.length > 0 && historyTotalPages > 1 && (
            <div className="mt-3 flex items-center justify-between">
              <div className="text-xs text-slate-600">
                Showing {historyStartIndex + 1} to {Math.min(historyEndIndex, allHistoryRecords.length)} of {allHistoryRecords.length} records
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setHistoryCurrentPage(prev => Math.max(1, prev - 1))}
                  disabled={historyCurrentPage === 1}
                  className="px-2 py-1 border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed text-xs"
                >
                  Previous
                </button>
                {Array.from({ length: historyTotalPages }, (_, i) => i + 1).map(page => (
                  <button
                    key={page}
                    onClick={() => setHistoryCurrentPage(page)}
                    className={`px-2 py-1 rounded-lg text-xs ${
                      historyCurrentPage === page
                        ? 'bg-blue-900 text-white'
                        : 'border border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {page}
                  </button>
                ))}
                <button
                  onClick={() => setHistoryCurrentPage(prev => Math.min(historyTotalPages, prev + 1))}
                  disabled={historyCurrentPage === historyTotalPages}
                  className="px-2 py-1 border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed text-xs"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Calculation Period Info */}
      <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
        <h4 className="font-semibold text-blue-900 mb-2">Advance Payment Calculation Period:</h4>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white rounded-lg p-3 border border-blue-100">
            <p className="text-xs text-blue-700 font-medium mb-1">Attendance Period</p>
            <p className="text-base font-bold text-blue-900">{settings.advanceCalculationStartDate} - {settings.advanceCalculationEndDate} of the month</p>
            <p className="text-xs text-blue-600 mt-1">Maximum {getMaxDays()} working days</p>
          </div>
          <div className="bg-white rounded-lg p-3 border border-blue-100">
            <p className="text-xs text-blue-700 font-medium mb-1">Eligibility Criteria</p>
            <p className="text-sm text-blue-900">
              <strong>Full Advance (RM {settings.fullAdvance.toFixed(2)}):</strong> {settings.minFullAdvanceDays}-{settings.advanceCalculationEndDate} days<br />
              <strong>Half Advance (RM {settings.halfAdvance.toFixed(2)}):</strong> {settings.minHalfAdvanceDays}-{settings.minFullAdvanceDays - 1} days<br />
              <strong>No Advance:</strong> 0-{settings.minHalfAdvanceDays - 1} days
            </p>
          </div>
          <div className="bg-white rounded-lg p-3 border border-blue-100">
            <p className="text-xs text-blue-700 font-medium mb-1">Payment Date</p>
            <p className="text-base font-bold text-blue-900">{settings.advancePaymentDate} of the month</p>
            <p className="text-xs text-blue-600 mt-1">Fixed payment schedule</p>
          </div>
        </div>
        <div className="mt-3 bg-blue-100 border border-blue-200 rounded p-2">
          <p className="text-xs text-blue-800">
            <strong>Note:</strong> Attendance days input is limited to maximum {getMaxDays()} days based on the calculation period ({settings.advanceCalculationStartDate} to {settings.advanceCalculationEndDate}). This ensures accurate advance payment eligibility calculation.
          </p>
        </div>
      </div>

      {/* Modals */}
      {showGeneratePreview && (
        <AdvanceGeneratePreview
          selectedEmployees={filteredEmployees.filter(e => selectedEmployees.has(e.id))}
          attendanceData={attendanceDataMap}
          settings={settings}
          month={selectedMonth}
          onConfirm={handleGeneratePreviewContinue}
          onCancel={() => setShowGeneratePreview(false)}
        />
      )}

      {showGenerateConfirm && (
        <ConfirmDialog
          title="Confirm Advance Generation"
          message={`Are you sure you want to generate advance payments for ${selectedEmployees.size} employee${selectedEmployees.size > 1 ? 's' : ''}?`}
          warningBox="This action will create official advance payment records."
          onConfirm={confirmGenerate}
          onCancel={() => setShowGenerateConfirm(false)}
          confirmText="Yes, Generate Advance"
          cancelText="No, Cancel"
          confirmStyle="success"
        />
      )}

      {showApprovePreview && (() => {
        const advancesMap = new Map();
        filteredEmployees.filter(e => selectedEmployees.has(e.id)).forEach(emp => {
          const info = getAdvanceInfo(emp.id);
          advancesMap.set(emp.id, {
            eligibility: info.eligibility,
            amount: info.amount,
            status: info.status,
          });
        });

        return (
          <AdvanceApprovePreview
            selectedEmployees={filteredEmployees.filter(e => selectedEmployees.has(e.id))}
            advances={advancesMap}
            month={selectedMonth}
            onConfirm={handleApprovePreviewContinue}
            onCancel={() => setShowApprovePreview(false)}
          />
        );
      })()}

      {showApproveConfirm && (
        <ConfirmDialog
          title="Confirm Advance Approval"
          message={`Are you sure you want to approve advance payments for ${selectedEmployees.size} employee${selectedEmployees.size > 1 ? 's' : ''}?`}
          warningBox="⚠️ WARNING: Once you approve these advances, you will NOT be able to edit attendance records for these employees again. This action will approve advance payment records and allow payment processing."
          onConfirm={confirmApprove}
          onCancel={() => setShowApproveConfirm(false)}
          confirmText="Yes, Approve Advance"
          cancelText="No, Cancel"
          confirmStyle="success"
        />
      )}

      {showRevertAdvanceConfirm && (
        <ConfirmDialog
          title="Revert Selected Advances"
          message={`Revert the selected employees' saved advances for ${selectedMonth} to Not Generated? Other employees' advances will not be changed.`}
          warningBox="Selected advance records will be removed from the database. Attendance will be reloaded, not deleted, and eligibility will be calculated again."
          onConfirm={handleRevertAdvances}
          onCancel={() => { if (!isReverting) setShowRevertAdvanceConfirm(false); }}
          confirmText={isReverting ? 'Reverting...' : 'Yes, Revert Advance'}
          cancelText="Cancel"
          confirmStyle="danger"
        />
      )}

      {viewingAdvance && (
        <PDFViewer
          title="Advance Payment Slip"
          onClose={() => setViewingAdvance(null)}
          onPrint={() => printAdvanceSlipPdf(createAdvanceSlipPdf(viewingAdvance.employee, viewingAdvance.advance, viewingAdvance.attendance, settings))}
          onDownload={() => createAdvanceSlipPdf(viewingAdvance.employee, viewingAdvance.advance, viewingAdvance.attendance, settings).save(`Advance_${viewingAdvance.employee.employeeNo}_${viewingAdvance.advance.month}.pdf`)}
        >
          <AdvanceSlipPreview
            employee={viewingAdvance.employee}
            advance={viewingAdvance.advance}
            attendance={viewingAdvance.attendance}
          />
        </PDFViewer>
      )}

      {showBankUploadConfirm && (
        <ConfirmDialog
          title="Generate Bank File"
          message={`This will generate a bank transfer file for ${selectedEmployees.size} paid employee${selectedEmployees.size > 1 ? 's' : ''}.`}
          warningBox="This file will contain official payment records for bank processing."
          onConfirm={confirmBankUpload}
          onCancel={() => setShowBankUploadConfirm(false)}
          confirmText="Yes, Generate File"
          cancelText="Cancel"
          confirmStyle="warning"
        />
      )}

      {showBankUploadPreview && (
        <BankUploadPreview
          records={bankUploadRecords}
          onClose={() => {
            setShowBankUploadPreview(false);
            setSelectedEmployees(new Set());
          }}
          onExportCSV={handleExportCSV}
          onExportExcel={handleExportExcel}
          onDownloadPDF={handleDownloadBankPDF}
        />
      )}

      {/* Recalculation Preview Dialog */}
      {showRecalculatePreview && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-4xl w-full max-h-[90vh] overflow-hidden">
            {/* Header */}
            <div className="bg-gradient-to-r from-orange-600 to-orange-500 px-6 py-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="bg-white/20 p-2 rounded-lg">
                  <Calculator className="w-6 h-6 text-white" />
                </div>
                <div>
                  <h3 className="text-xl font-bold text-white">Recalculation Preview</h3>
                  <p className="text-orange-100 text-sm">Review changes before saving</p>
                </div>
              </div>
              <button
                onClick={handleCancelRecalculatePreview}
                className="text-white/80 hover:text-white transition-colors p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Content */}
            <div className="p-6 overflow-y-auto max-h-[calc(90vh-180px)]">
              <div className="bg-orange-50 border border-orange-200 rounded-lg p-4 mb-4">
                <div className="flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 text-orange-600 mt-0.5 flex-shrink-0" />
                  <div>
                    <p className="font-medium text-orange-900">
                      {recalculationChanges.length} employee{recalculationChanges.length > 1 ? 's' : ''} will be recalculated
                    </p>
                    <p className="text-sm text-orange-700 mt-1">
                      The following employees have modified attendance and will have their advance and payroll recalculated:
                    </p>
                  </div>
                </div>
              </div>

              {/* Changes Table */}
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs font-medium text-slate-600 uppercase">No.</th>
                      <th className="px-4 py-3 text-left text-xs font-medium text-slate-600 uppercase">Employee</th>
                      <th className="px-4 py-3 text-center text-xs font-medium text-slate-600 uppercase">Attendance Days</th>
                      <th className="px-4 py-3 text-center text-xs font-medium text-slate-600 uppercase">Current Eligibility</th>
                      <th className="px-4 py-3 text-center text-xs font-medium text-slate-600 uppercase">New Eligibility</th>
                      <th className="px-4 py-3 text-right text-xs font-medium text-slate-600 uppercase">Current Amount</th>
                      <th className="px-4 py-3 text-right text-xs font-medium text-slate-600 uppercase">New Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {recalculationChanges.map((change, index) => {
                      const hasChange = change.oldEligibility !== change.newEligibility || change.oldAmount !== change.newAmount;
                      return (
                        <tr key={index} className={`hover:bg-slate-50 ${hasChange ? 'bg-amber-50' : ''}`}>
                          <td className="px-4 py-3 text-center">
                            <span className="text-sm font-medium text-slate-500">#{index + 1}</span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <div>
                                <p className="font-medium text-slate-900">{change.employeeName}</p>
                                <p className="text-xs text-slate-500">{change.employeeNo}</p>
                              </div>
                              {hasChange && (
                                <span className="px-2 py-0.5 bg-orange-100 text-orange-700 text-xs font-medium rounded-full border border-orange-300">
                                  Changed
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-center">
                            <span className="inline-flex items-center justify-center w-10 h-10 bg-blue-100 text-blue-700 rounded-full font-semibold text-sm">
                              {change.attendanceDays}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-center">
                            <span className={`px-3 py-1 text-xs rounded-full ${
                              change.oldEligibility === 'Full' ? 'bg-green-100 text-green-700' :
                              change.oldEligibility === 'Half' ? 'bg-yellow-100 text-yellow-700' :
                              'bg-slate-100 text-slate-600'
                            }`}>
                              {change.oldEligibility}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-center">
                            <span className={`px-3 py-1 text-xs font-medium rounded-full ${
                              change.newEligibility === 'Full' ? 'bg-green-100 text-green-700' :
                              change.newEligibility === 'Half' ? 'bg-yellow-100 text-yellow-700' :
                              'bg-slate-100 text-slate-600'
                            }`}>
                              {change.newEligibility}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <span className="text-sm text-slate-700">RM {change.oldAmount.toFixed(2)}</span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <span className={`text-sm font-medium ${hasChange ? 'text-orange-700' : 'text-slate-700'}`}>
                              RM {change.newAmount.toFixed(2)}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Footer */}
            <div className="bg-slate-50 px-6 py-4 flex items-center justify-end gap-3 border-t border-slate-200">
              <button
                onClick={handleCancelRecalculatePreview}
                className="px-4 py-2 text-slate-700 hover:bg-slate-200 rounded-lg transition-colors font-medium"
              >
                Cancel
              </button>
              <button
                onClick={confirmRecalculate}
                className="px-6 py-2 bg-orange-600 text-white rounded-lg hover:bg-orange-700 transition-colors font-medium flex items-center gap-2"
              >
                <CheckCircle className="w-4 h-4" />
                Confirm & Save Changes
              </button>
            </div>
          </div>
        </div>
      )}

      {individualGenerateConfirm && (() => {
        const employee = employees.find(e => e.id === individualGenerateConfirm);
        if (!employee) return null;
        const info = getAdvanceInfo(individualGenerateConfirm);
        return (
          <ConfirmDialog
            title="Generate Advance Payment"
            message={`Generate advance payment for ${employee.fullName}?`}
            warningBox={`Eligibility: ${info.eligibility} | Amount: RM ${info.amount.toFixed(2)}`}
            onConfirm={() => {
              createSingleAdvance(individualGenerateConfirm, selectedMonth);
              toast.success(`Advance generated for ${employee.fullName}`);
              setIndividualGenerateConfirm(null);
            }}
            onCancel={() => setIndividualGenerateConfirm(null)}
            confirmText="Generate Advance"
            confirmStyle="primary"
          />
        );
      })()}

      {individualApproveConfirm && (() => {
        const employee = employees.find(e => e.id === individualApproveConfirm);
        if (!employee) return null;
        return (
          <ConfirmDialog
            title="Approve Advance Payment"
            message={`Are you sure you want to approve advance payment for ${employee.fullName}?`}
            warningBox="⚠️ WARNING: Once you approve this advance, you will NOT be able to edit attendance records for this employee again. This action will approve the advance payment and allow payment processing."
            onConfirm={() => {
              approveAdvance(individualApproveConfirm, selectedMonth);
              setPendingPayrollUpdate({
                month: selectedMonth,
                branch: selectedBranch === 'ALL' ? undefined : selectedBranch,
              });
              toast.success(`Advance approved for ${employee.fullName}`);
              setIndividualApproveConfirm(null);
            }}
            onCancel={() => setIndividualApproveConfirm(null)}
            confirmText="Yes, Approve Advance"
            cancelText="Cancel"
            confirmStyle="success"
          />
        );
      })()}

      {showHistoryPreview && (() => {
        // Get filtered employees based on current filters (month, branch, status)
        const historyRecords = filteredEmployeesWithStatus
          .map(employee => {
            const adv = advances.find(a => a.employeeId === employee.id && a.month === selectedMonth);
            if (!adv) return null;

            return {
              month: adv.month,
              employeeNo: employee.employeeNo,
              employeeName: employee.fullName,
              icNumber: employee.icNumber || 'N/A',
              branch: employee.branchCode,
              bankName: employee.bankName,
              accountNumber: employee.accountNumber,
              eligibility: adv.eligibility,
              amount: adv.amount,
              paymentDate: adv.paymentDate || '-',
              status: adv.status === 'Paid' ? 'Paid' :
                     adv.status === 'Approved' ? 'Approved for Payment' :
                     adv.status,
            };
          })
          .filter((record): record is NonNullable<typeof record> => record !== null);

        return (
          <AdvancePaymentHistoryPreview
            records={historyRecords}
            onClose={() => setShowHistoryPreview(false)}
          />
        );
      })()}

      {/* Navigation Warning Dialog */}
      {showNavigationWarning && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-md w-full overflow-hidden">
            {/* Header */}
            <div className="bg-gradient-to-r from-orange-600 to-orange-500 px-6 py-4">
              <div className="flex items-center gap-3">
                <div className="bg-white/20 p-2 rounded-lg">
                  <AlertCircle className="w-6 h-6 text-white" />
                </div>
                <div>
                  <h3 className="text-xl font-bold text-white">Unsaved Recalculation</h3>
                  <p className="text-orange-100 text-sm">Review your options</p>
                </div>
              </div>
            </div>

            {/* Content */}
            <div className="p-6">
              <p className="text-slate-700 mb-6">
                You have made changes to attendance data that require recalculation. If you leave without recalculating, the advance payment amounts may be incorrect.
              </p>

              <div className="flex flex-col gap-3">
                <button
                  onClick={handleRecalculateAndProceed}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium"
                >
                  <Calculator className="w-4 h-4" />
                  Recalculate and Continue
                </button>
                <button
                  onClick={handleNavigationProceed}
                  className="w-full px-4 py-2.5 bg-slate-100 text-slate-700 rounded-lg hover:bg-slate-200 transition-colors text-sm font-medium"
                >
                  Leave Without Recalculating
                </button>
                <button
                  onClick={handleNavigationCancel}
                  className="w-full px-4 py-2.5 border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors text-sm font-medium"
                >
                  Stay on This Page
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
