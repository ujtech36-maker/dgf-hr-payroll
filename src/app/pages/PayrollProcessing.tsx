import { useState, useMemo, useEffect } from 'react';
import { usePayroll, Employee, Attendance, PayrollRecord } from '../context/PayrollContext';
import { Download, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import MonthPicker from '../components/MonthPicker';
import EmployeeListPanel from '../components/EmployeeListPanel';
import PayrollWorkspace from '../components/PayrollWorkspace';
import PayslipModal from '../components/PayslipModal';
import PayrollGeneratePreview from '../components/PayrollGeneratePreview';
import ConfirmDialog from '../components/ConfirmDialog';
import { payrollAttendance } from '../utils/payrollAbsences';

export default function PayrollProcessing() {
  const { 
    employees, 
    branches, 
    projects,
    payrolls, 
    advances,
    settings,
    generatePayroll, 
    regeneratePayroll,
    finalizePayroll,
    payPayroll,
    submitPayrollToFinance,
    updatePayroll,
    revertPayrollToDraft,
    updatePayrollAdjustments,
    saveAttendance,
    getMonthlyAttendance
  } = usePayroll();
  const currentYearMonth = new Date().toISOString().slice(0, 7);
  const [selectedMonth, setSelectedMonth] = useState(currentYearMonth);
  const [selectedBranch, setSelectedBranch] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('ALL');

  const [selectedEmployees, setSelectedEmployees] = useState<Set<string>>(new Set());
  const [activeEmployeeId, setActiveEmployeeId] = useState<string | null>(null);
  const [editingAttendance, setEditingAttendance] = useState<Partial<Attendance> | null>(null);
  
  const [attendanceNeedsRecalculation, setNeedsRecalculation] = useState(false);
  const [pendingAdjustmentRegeneration, setPendingAdjustmentRegeneration] = useState<string | null>(null);
  const isSubmittedToFinance = (payroll?: PayrollRecord) => Boolean(payroll && (payroll.status === 'Paid' || payroll.status === 'Bank File Generated'));
  const hasAssignedProject = (employee: Employee) => Boolean(
    employee.projectId && projects.some(project => project.id === employee.projectId)
  );
  const hasAssignedProjectForEmployee = (employeeId: string) => {
    const employee = employees.find(candidate => candidate.id === employeeId);
    return Boolean(employee && hasAssignedProject(employee));
  };
  const hasPayrollForSelectedMonth = payrolls.some(payroll =>
    payroll.month === selectedMonth &&
    !isSubmittedToFinance(payroll) &&
    hasAssignedProjectForEmployee(payroll.employeeId)
  );
  const advanceAmountChanged = hasPayrollForSelectedMonth && payrolls.some(payroll => {
    if (payroll.month !== selectedMonth || isSubmittedToFinance(payroll)) return false;
    const currentAdvance = advances.find(advance =>
      advance.employeeId === payroll.employeeId && advance.month === selectedMonth
    );
    const payrollEligible = currentAdvance && ['Approved', 'Sent to Finance', 'Paid', 'Bank File Generated'].includes(currentAdvance.status);
    return !!payrollEligible && Math.abs(Number(currentAdvance.amount) - Number(payroll.advance || 0)) >= 0.01;
  });
  const uniformDeductionChanged = hasPayrollForSelectedMonth && payrolls.some(payroll => {
    if (payroll.month !== selectedMonth || isSubmittedToFinance(payroll) || Number(payroll.uniformDeduction || 0) <= 0) return false;
    return Math.abs(Number(payroll.uniformDeduction || 0) - Number(settings.defaultUniformDeduction || 0)) >= 0.01;
  });
  const paymentPolicyChanged = hasPayrollForSelectedMonth && payrolls.some(payroll => {
    if (payroll.month !== selectedMonth || isSubmittedToFinance(payroll) || !hasAssignedProjectForEmployee(payroll.employeeId)) return false;
    const employee = employees.find(candidate => candidate.id === payroll.employeeId);
    if (!employee) return false;

    // Older/database-loaded payroll rows may not contain the optional policy
    // snapshot fields. They cannot be compared reliably, so do not keep the
    // regeneration banner open for them.
    const policySnapshotKeys: Array<keyof PayrollRecord> = [
      'normalOtHourlyRate', 'normalOtMultiplier', 'restDayHourlyRate', 'restDayMultiplier',
      'restDayOtHourlyRate', 'restDayOtMultiplier', 'publicHolidayHourlyRate',
      'publicHolidayMultiplier', 'publicHolidayOtHourlyRate', 'publicHolidayOtMultiplier',
    ];
    if (!policySnapshotKeys.every(key => payroll[key] !== undefined)) return false;

    const payStructure = (employee.nationality || '').trim().toLowerCase() === 'malaysian' ? '8+3' : '8+4';
    if (payroll.payStructure && payroll.payStructure !== payStructure) return true;

    let rows: Array<{ dayType?: string; hourlyRate?: number; multiplier?: number }> = [];
    try {
      rows = JSON.parse(payStructure === '8+3' ? settings.eightPlusThreeData : settings.eightPlusFourData);
    } catch {
      return false;
    }
    const row = (dayType: string) => rows.find(candidate => candidate.dayType === dayType);
    const current = {
      normalOtHourlyRate: Number(row('Normal Day OT')?.hourlyRate || 0),
      normalOtMultiplier: Number(row('Normal Day OT')?.multiplier || 0),
      restDayHourlyRate: Number(row('Rest Day')?.hourlyRate || 0),
      restDayMultiplier: Number(row('Rest Day')?.multiplier || 0),
      restDayOtHourlyRate: Number(row('Rest Day OT')?.hourlyRate || 0),
      restDayOtMultiplier: Number(row('Rest Day OT')?.multiplier || 0),
      publicHolidayHourlyRate: Number(row('Public Holiday')?.hourlyRate || 0),
      publicHolidayMultiplier: Number(row('Public Holiday')?.multiplier || 0),
      publicHolidayOtHourlyRate: Number(row('Public Holiday OT')?.hourlyRate || 0),
      publicHolidayOtMultiplier: Number(row('Public Holiday OT')?.multiplier || 0),
    };

    const saved = {
      normalOtHourlyRate: Number(payroll.normalOtHourlyRate || 0),
      normalOtMultiplier: Number(payroll.normalOtMultiplier || 0),
      restDayHourlyRate: Number(payroll.restDayHourlyRate || 0),
      restDayMultiplier: Number(payroll.restDayMultiplier || 0),
      restDayOtHourlyRate: Number(payroll.restDayOtHourlyRate || 0),
      restDayOtMultiplier: Number(payroll.restDayOtMultiplier || 0),
      publicHolidayHourlyRate: Number(payroll.publicHolidayHourlyRate || 0),
      publicHolidayMultiplier: Number(payroll.publicHolidayMultiplier || 0),
      publicHolidayOtHourlyRate: Number(payroll.publicHolidayOtHourlyRate || 0),
      publicHolidayOtMultiplier: Number(payroll.publicHolidayOtMultiplier || 0),
    };

    return (Object.keys(current) as Array<keyof typeof current>).some(key =>
      Math.abs(saved[key] - current[key]) >= 0.0001
    );
  });
  const needsRecalculation = hasPayrollForSelectedMonth && (attendanceNeedsRecalculation || advanceAmountChanged || uniformDeductionChanged || paymentPolicyChanged || payrolls.some(payroll => {
    if (payroll.month !== selectedMonth || isSubmittedToFinance(payroll)) return false;
    const employee = employees.find(employee => employee.id === payroll.employeeId);
    return employee && Math.abs((Number(employee.monthlyAllowance) || 0) - (payroll.monthlyAllowance || 0)) >= 0.01;
  }));
  const advancesNeedRegeneration = advances.filter(advance =>
    hasPayrollForSelectedMonth &&
    advance.month === selectedMonth && advance.status === 'Regeneration Needed' &&
    payrolls.some(payroll => payroll.employeeId === advance.employeeId && payroll.month === selectedMonth && !isSubmittedToFinance(payroll)) &&
    employees.some(employee => employee.id === advance.employeeId && employee.status === 'Active' && !employee.archivedDate && hasAssignedProject(employee))
  );
  const [payslipEmployeeId, setPayslipEmployeeId] = useState<string | null>(null);
  const [previewRecords, setPreviewRecords] = useState<PayrollRecord[] | null>(null);
  const [finalizeConfirmEmployeeId, setFinalizeConfirmEmployeeId] = useState<string | null>(null);
  const [showRegenerationConfirm, setShowRegenerationConfirm] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [regenerationChanges, setRegenerationChanges] = useState<string[]>([]);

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
    const handleRecalculationRequired = (event: Event) => {
      const detail = (event as CustomEvent<{ month?: string; employeeId?: string }>).detail;
      if (detail?.month !== selectedMonth) return;
      if (detail.employeeId) {
        const affectedPayroll = payrolls.find(payroll =>
          payroll.employeeId === detail.employeeId && payroll.month === selectedMonth
        );
        if (!affectedPayroll || isSubmittedToFinance(affectedPayroll)) return;
      }
      setNeedsRecalculation(true);
    };
    window.addEventListener('payrollRecalculationRequired', handleRecalculationRequired);
    return () => window.removeEventListener('payrollRecalculationRequired', handleRecalculationRequired);
  }, [payrolls, selectedMonth]);

  useEffect(() => {
    if (!pendingAdjustmentRegeneration) return;
    const employeeId = pendingAdjustmentRegeneration;
    if (!payrolls.some(payroll => payroll.employeeId === employeeId && payroll.month === selectedMonth)) return;

    setPendingAdjustmentRegeneration(null);
    void generatePayroll(selectedMonth, undefined, false, employeeId).then(records => {
      if (records.length > 0) toast.success('Employee payroll regenerated successfully');
    }).catch(error => toast.error(error instanceof Error ? error.message : 'Unable to regenerate payroll.'));
  }, [pendingAdjustmentRegeneration, payrolls, selectedMonth, generatePayroll]);

  const filteredEmployees = useMemo(() => {
    return employees.filter(emp => {
      if (emp.archivedDate || emp.status !== 'Active' || !hasAssignedProject(emp)) return false;
      const matchesSearch = emp.fullName.toLowerCase().includes(searchTerm.toLowerCase()) || 
                           emp.employeeNo.includes(searchTerm);
      const matchesBranch = selectedBranch === 'ALL' || emp.branchCode === selectedBranch;

      const payroll = payrolls.find(p => p.employeeId === emp.id && p.month === selectedMonth);
      const status = payroll ? payroll.status : 'Draft';
      const matchesStatus = selectedStatus === 'ALL' || status === selectedStatus;

      return matchesSearch && matchesBranch && matchesStatus;
    });
  }, [employees, payrolls, projects, searchTerm, selectedBranch, selectedMonth, selectedStatus]);

  const handleToggleSelect = (employeeId: string) => {
    const newSelection = new Set(selectedEmployees);
    if (newSelection.has(employeeId)) {
      newSelection.delete(employeeId);
    } else {
      newSelection.add(employeeId);
    }
    setSelectedEmployees(newSelection);
  };

  const handleToggleSelectAll = () => {
    setActiveEmployeeId(null);
    if (selectedEmployees.size === filteredEmployees.length) {
      setSelectedEmployees(new Set());
    } else {
      setSelectedEmployees(new Set(filteredEmployees.map(e => e.id)));
    }
  };

  const activeEmployee = activeEmployeeId ? employees.find(e => e.id === activeEmployeeId) : undefined;
  const activePayroll = activeEmployeeId ? payrolls.find(p => p.employeeId === activeEmployeeId && p.month === selectedMonth) : undefined;
  const activeAdvance = activeEmployeeId ? advances.find(a => a.employeeId === activeEmployeeId && a.month === selectedMonth) : undefined;

  const getAttendanceRecord = (employeeId: string) => {
    const payroll = getPayrollRecord(employeeId);
    const attendance = getMonthlyAttendance(employeeId, selectedMonth);
    return payroll ? payrollAttendance(payroll, attendance) : attendance;
  };

  const getPayrollRecord = (employeeId: string) => {
    return payrolls.find(p => p.employeeId === employeeId && p.month === selectedMonth);
  };

  const handleMultiAttendanceSave = (changes: Map<string, Attendance>) => {
    changes.forEach((data, empId) => {
      saveAttendance({ ...data, employeeId: empId, month: selectedMonth });
    });
    setNeedsRecalculation(true);
    toast.success(`Attendance updated for ${changes.size} employees`);
  };

  const handleFinalizeSelectedPayroll = () => {
    if (needsRecalculation) {
      toast.error('Recalculate payroll before finalizing selected employees.');
      return;
    }

    const eligibleIds = Array.from(selectedEmployees).filter(employeeId => {
      const payroll = getPayrollRecord(employeeId);
      return payroll && !['Finalized', 'Paid', 'Bank File Generated'].includes(payroll.status);
    });

    if (eligibleIds.length === 0) {
      toast.error('No eligible payroll records selected for finalization.');
      return;
    }

    eligibleIds.forEach(employeeId => finalizePayroll(employeeId, selectedMonth));
    toast.success(`${eligibleIds.length} payroll record(s) finalized`);
  };

  const handleExportSelectedPayrollPDF = () => {
    const selectedRecords = Array.from(selectedEmployees)
      .map(employeeId => {
        const employee = employees.find(candidate => candidate.id === employeeId);
        const payroll = getPayrollRecord(employeeId);
        return employee && payroll ? { employee, payroll } : null;
      })
      .filter((record): record is { employee: Employee; payroll: PayrollRecord } => Boolean(record));

    if (selectedRecords.length === 0) {
      toast.error('Select employees with generated payroll records first.');
      return;
    }

    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const money = (value: number | undefined) => Number(value ?? 0).toFixed(2);
    const reimbursementTotal = (payroll: PayrollRecord) =>
      (payroll.reimbursements || []).reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const totals = selectedRecords.reduce((summary, { payroll }) => ({
      gross: summary.gross + Number(payroll.grossSalary ?? payroll.grossEarnings ?? 0),
      reimbursements: summary.reimbursements + reimbursementTotal(payroll),
      deductions: summary.deductions + Number(payroll.totalDeduction ?? 0),
      net: summary.net + Number(payroll.netSalary ?? 0),
    }), { gross: 0, reimbursements: 0, deductions: 0, net: 0 });

    const renderHeader = (pageLabel: string) => {
      doc.setFontSize(16);
      doc.setTextColor(15, 23, 42);
      doc.text('Payroll Summary', 14, 16);
      doc.setFontSize(10);
      doc.setTextColor(71, 85, 105);
      doc.text(`Payroll Month: ${selectedMonth}`, 14, 23);
      doc.text(`Selected Employees: ${selectedRecords.length}`, 14, 29);
      doc.setFontSize(7);
      doc.text('Gross = Basic + Allowance + Reimbursement + OT', 14, 35);
      doc.text('Total deductions = EPF + SOCSO + EIS + Advance + Uniform + Unpaid', 14, 40);
      doc.text(pageLabel, 196, 16, { align: 'right' });
    };

    renderHeader(`Employees 1-${selectedRecords.length}`);
    const pageRecords = selectedRecords;
    autoTable(doc, {
        startY: 45,
        head: [['Employee', 'Payment', 'Earnings (RM)', 'Deductions (RM)', 'Net Pay (RM)', 'Status']],
        body: pageRecords.map(({ employee, payroll }) => {
          const reimbursementLines = (payroll.reimbursements || []).map(item => `${item.type}: ${money(item.amount)}`);
          const earnings = [
            `Basic ${money(payroll.basicSalary)}`,
            `Allowance ${money(payroll.monthlyAllowance)}`,
            `Reimbursement ${money(reimbursementTotal(payroll))}`,
            ...reimbursementLines,
            `OT ${money(payroll.otPay)}`,
            '',
          ].join('\n');
          const deductions = [
            `EPF ${money(payroll.epfEmployee)}`,
            `SOCSO ${money(payroll.socsoEmployee)}`,
            `EIS ${money(payroll.sipEmployee)}`,
            `Advance ${money(payroll.advance)}`,
            `Uniform ${money(payroll.uniformDeduction)}`,
            `Unpaid ${money(payroll.salaryDeduction)}`,
            '',
          ].join('\n');
          return [
            `${employee.fullName}\n${employee.employeeNo}\n${employee.branchCode} - ${employee.branch || '-'}`,
            `${employee.bankName || '-'}\n${employee.accountNumber || '-'}`,
            earnings,
            deductions,
            money(payroll.netSalary),
            payroll.status === 'Paid' || payroll.status === 'Bank File Generated' ? 'Submit to Finance' : payroll.status || 'Draft',
          ];
        }),
        margin: { left: 14, right: 14 },
        tableWidth: 'wrap',
        styles: { fontSize: 7, cellPadding: 2, overflow: 'linebreak', valign: 'top' },
        headStyles: { fillColor: [30, 64, 175], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7 },
        columnStyles: { 0: { cellWidth: 40 }, 1: { cellWidth: 30 }, 2: { cellWidth: 42 }, 3: { cellWidth: 38 }, 4: { cellWidth: 18, halign: 'right', fontStyle: 'bold' }, 5: { cellWidth: 14, halign: 'right' } },
        didParseCell: data => {
          if (data.column.index === 4 && data.section === 'body') {
            data.cell.styles.fillColor = [220, 252, 231];
            data.cell.styles.fontStyle = 'bold';
          }
          if (data.section === 'body' && [2, 3].includes(data.column.index)) {
            const payroll = pageRecords[data.row.index]?.payroll;
            if (!payroll) return;
            const detailCount = data.column.index === 2
              ? 4 + (payroll.reimbursements || []).length
              : 6;
            data.cell.text = [];
            data.cell.styles.minCellHeight = (detailCount + 2) * 3.5 + 4;
          }
        },
        didDrawCell: data => {
          if (data.section !== 'body' || ![2, 3].includes(data.column.index)) return;
          const payroll = pageRecords[data.row.index]?.payroll;
          if (!payroll) return;
          const lines = data.column.index === 2
            ? [
                ['Basic', money(payroll.basicSalary)],
                ['Allowance', money(payroll.monthlyAllowance)],
                ['Reimbursement', money(reimbursementTotal(payroll))],
                ...(payroll.reimbursements || []).map(item => [item.type, money(item.amount)] as [string, string]),
                ['OT', money(payroll.otPay)],
              ]
            : [
                ['EPF', money(payroll.epfEmployee)],
                ['SOCSO', money(payroll.socsoEmployee)],
                ['EIS', money(payroll.sipEmployee)],
                ['Advance', money(payroll.advance)],
                ['Uniform', money(payroll.uniformDeduction)],
                ['Unpaid', money(payroll.salaryDeduction)],
              ];
          const left = data.cell.x + data.cell.padding('left');
          const right = data.cell.x + data.cell.width - data.cell.padding('right');
          const lineHeight = 3.5;
          let y = data.cell.y + data.cell.padding('top') + 3;
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(7);
          doc.setTextColor(15, 23, 42);
          lines.forEach(([label, amount]) => {
            doc.text(`${label}:`, left, y);
            doc.text(amount, right, y, { align: 'right' });
            y += lineHeight;
          });
          y += lineHeight;
          doc.setFont('helvetica', 'bold');
          doc.text(data.column.index === 2 ? 'Gross:' : 'Total:', left, y);
          doc.text(data.column.index === 2 ? money(payroll.grossSalary ?? payroll.grossEarnings) : money(payroll.totalDeduction), right, y, { align: 'right' });
        },
    });

    doc.addPage();
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text('Payroll Totals', 14, 16);
    autoTable(doc, {
      startY: 24,
      margin: { left: 14, right: 14 },
      head: [['Description', 'Amount (RM)']],
      body: [
        ['Gross Payroll', money(totals.gross)],
        ['Reimbursements Included', money(totals.reimbursements)],
        ['Employee Deductions', `(${money(totals.deductions)})`],
        ['Net Payroll Paid', money(totals.net)],
      ],
      styles: { fontSize: 9, cellPadding: 3 },
      headStyles: { fillColor: [30, 64, 175], textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: { 0: { cellWidth: 130 }, 1: { halign: 'right', cellWidth: 45 } },
    });

    const reimbursementRows = selectedRecords.flatMap(({ employee, payroll }) =>
      (payroll.reimbursements || []).map(item => [employee.employeeNo, employee.fullName, employee.branch || '-', item.type, money(item.amount)])
    );
    if (reimbursementRows.length > 0) {
      doc.addPage();
      doc.setFontSize(14);
      doc.setTextColor(15, 23, 42);
      doc.text('Reimbursement Details', 14, 16);
      doc.setFontSize(9);
      doc.setTextColor(71, 85, 105);
      doc.text(`Payroll Month: ${selectedMonth}`, 14, 22);
      autoTable(doc, {
        startY: 28,
        margin: { left: 14, right: 14 },
        head: [['Employee No.', 'Employee Name', 'Branch', 'Reimbursement Type', 'Amount (RM)']],
        body: reimbursementRows,
        styles: { fontSize: 8, cellPadding: 2.5, overflow: 'linebreak' },
        headStyles: { fillColor: [30, 64, 175], textColor: [255, 255, 255], fontStyle: 'bold' },
        columnStyles: { 4: { halign: 'right' } },
      });
    }

    doc.save(`payroll-summary-${selectedMonth}.pdf`);
    toast.success('Payroll summary PDF downloaded');
  };

  const handleRecalculate = async () => {
    if (isGenerating || isRegenerating) return;
    setIsGenerating(true);
    try {
      const records = await generatePayroll(selectedMonth, selectedBranch !== 'ALL' ? selectedBranch : undefined, true);
      if (records.length === 0) {
        setPreviewRecords(null);
        toast.error('No attendance recorded for employees in this month and branch. Record attendance before generating payroll.');
        return;
      }
      setPreviewRecords(records);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to calculate payroll.');
    } finally {
      setIsGenerating(false);
    }
  };

  const getRegenerationChanges = (editablePayrolls: PayrollRecord[]) => {
    const changedItems = new Set<string>();
    if (attendanceNeedsRecalculation) changedItems.add('Attendance records');
    if (advanceAmountChanged || advancesNeedRegeneration.length > 0) changedItems.add('Advance payment');
    if (uniformDeductionChanged) changedItems.add('Uniform deduction');
    if (paymentPolicyChanged) changedItems.add('Payment policy');
    if (editablePayrolls.some(payroll => {
      const employee = employees.find(candidate => candidate.id === payroll.employeeId);
      return employee && Math.abs((Number(employee.monthlyAllowance) || 0) - (payroll.monthlyAllowance || 0)) >= 0.01;
    })) changedItems.add('Monthly allowance');
    return Array.from(changedItems);
  };

  const handleRegeneratePayroll = () => {
    const editablePayrolls = payrolls.filter(payroll =>
      payroll.month === selectedMonth &&
      !isSubmittedToFinance(payroll) &&
      hasAssignedProjectForEmployee(payroll.employeeId)
    );
    if (editablePayrolls.length === 0) {
      setNeedsRecalculation(false);
      localStorage.removeItem(`needsRecalculation_${selectedMonth}`);
      toast.info('Payroll regeneration is unavailable. Submit to Finance and Paid payrolls are locked.');
      return;
    }

    setRegenerationChanges(getRegenerationChanges(editablePayrolls));
    setShowRegenerationConfirm(true);
  };

  const confirmRegeneratePayroll = async () => {
    if (isRegenerating) return;
    setShowRegenerationConfirm(false);
    setIsRegenerating(true);
    try {
      const records = await regeneratePayroll(selectedMonth, advancesNeedRegeneration.map(advance => advance.employeeId));
      if (records.length === 0) {
        toast.info('No editable payroll records to regenerate for this month.');
        return;
      }
      setPreviewRecords(null);
      setNeedsRecalculation(false);
      localStorage.removeItem(`needsRecalculation_${selectedMonth}`);
      const updatedItems = regenerationChanges;
      toast.success(
        updatedItems.length > 0
          ? `Payroll regenerated successfully. Updated ${updatedItems.join(', ')}.`
          : 'Payroll regenerated successfully. Payroll calculations are up to date.'
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to regenerate payroll.');
    } finally {
      setIsRegenerating(false);
    }
  };

  const confirmGeneratePayroll = async () => {
    if (isGenerating || isRegenerating) return;
    setPreviewRecords(null);
    setIsGenerating(true);
    try {
      const records = await generatePayroll(selectedMonth, selectedBranch !== 'ALL' ? selectedBranch : undefined);
      if (records.length === 0) {
        toast.error('No attendance recorded. Payroll was not generated.');
        return;
      }
      setNeedsRecalculation(false);
      localStorage.removeItem(`needsRecalculation_${selectedMonth}`);
      toast.success('Payroll generated successfully');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to generate payroll.');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-100px)] -mx-6 -mt-6">
      <div className="bg-white border-b border-slate-200 px-6 py-4 flex-shrink-0">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl md:text-2xl font-bold text-slate-900">Payroll Processing</h1>
            <p className="text-sm md:text-base text-slate-600 mt-1">Manage and process employee payroll</p>
          </div>
          {(needsRecalculation || advancesNeedRegeneration.length > 0 || isRegenerating) && (
            <button
              type="button"
              onClick={handleRegeneratePayroll}
              disabled={isRegenerating || isGenerating}
              className="ml-auto inline-flex items-center gap-2 rounded-lg bg-orange-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-orange-700 disabled:opacity-60"
            >
              <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
              {isRegenerating ? 'Regenerating Payroll...' : 'Regenerate Payroll'}
            </button>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <MonthPicker value={selectedMonth} onChange={month => {
            if (!isRegenerating && !isGenerating) setSelectedMonth(month);
          }} />
          
          <select
            value={selectedBranch}
            disabled={isGenerating}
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
            <option value="Draft">Draft</option>
            <option value="Finalized">Finalized</option>
            <option value="Paid">Submit to Finance</option>
          </select>

          <button
            onClick={handleRecalculate}
            disabled={isRegenerating || isGenerating}
            className="ml-auto px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm font-medium disabled:opacity-50"
          >
            {isGenerating ? 'Calculating Payroll...' : 'Generate Payroll'}
          </button>
          <button
            onClick={() => {
              if (selectedEmployees.size === 0) {
                toast.error('Select payroll records first.');
                return;
              }
              submitPayrollToFinance(Array.from(selectedEmployees), selectedMonth);
              toast.success('Selected payroll records finalised and sent to Finance.');
            }}
            disabled={selectedEmployees.size === 0 || isRegenerating || isGenerating}
            className="px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Finalise &amp; Send to Finance
          </button>
        </div>
      </div>

      <div className="flex flex-1 overflow-hidden">
        <EmployeeListPanel
          employees={filteredEmployees}
          selectedEmployees={selectedEmployees}
          activeEmployeeId={activeEmployeeId}
          searchTerm={searchTerm}
          onSearchChange={setSearchTerm}
          onEmployeeClick={setActiveEmployeeId}
          onToggleSelect={handleToggleSelect}
          onToggleSelectAll={handleToggleSelectAll}
          renderEmployeeStatus={(employee) => {
            const payroll = getPayrollRecord(employee.id);
            const status = payroll?.status || 'Draft';
            return (
              <span className={`shrink-0 px-2 py-0.5 rounded text-[10px] font-medium ${
                status === 'Paid' ? 'bg-emerald-100 text-emerald-700' :
                status === 'Finalized' ? 'bg-indigo-100 text-indigo-700' :
                status === 'Generated' ? 'bg-blue-100 text-blue-700' :
                'bg-slate-100 text-slate-600'
              }`}>
                {status === 'Paid' ? 'Submit to Finance' : status}
              </span>
            );
          }}
          renderEmployeeSummary={(employee) => {
            const payroll = getPayrollRecord(employee.id);
            if (!payroll) return null;
            return (
              <div className="flex items-center gap-4 mt-2 pt-2 border-t border-slate-100">
                <div>
                  <p className="text-[10px] text-slate-500">Gross</p>
                  <p className="text-xs font-medium text-slate-900">RM {payroll.grossSalary.toFixed(2)}</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-500">Deductions</p>
                  <p className="text-xs font-medium text-red-600">RM {payroll.totalDeduction.toFixed(2)}</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-500">Net Pay</p>
                  <p className="text-xs font-bold text-green-600">RM {payroll.netSalary.toFixed(2)}</p>
                </div>
              </div>
            );
          }}
        />

        <PayrollWorkspace
          employee={activeEmployee}
          payroll={activePayroll}
          editingAttendance={editingAttendance}
          needsRecalculation={needsRecalculation || advancesNeedRegeneration.length > 0 || isRegenerating || isGenerating}
          onEditAttendance={() => {
            if (activeEmployee) {
              setEditingAttendance(getAttendanceRecord(activeEmployee.id));
            }
          }}
          onAttendanceChange={(field, value) => {
            setEditingAttendance(prev => prev ? { ...prev, [field]: value } : null);
          }}
          onSaveAttendance={() => {
            if (editingAttendance && activeEmployee) {
              saveAttendance({
                ...getAttendanceRecord(activeEmployee.id),
                ...editingAttendance,
                employeeId: activeEmployee.id,
                month: selectedMonth
              } as Attendance);
              setEditingAttendance(null);
              setNeedsRecalculation(true);
              toast.success('Attendance updated');
            }
          }}
          onCancelAttendanceEdit={() => setEditingAttendance(null)}
          onRecalculate={handleRecalculate}
          onEditPayroll={() => {}}
          onViewPayroll={(id) => setPayslipEmployeeId(id)}
          onFinalize={() => {
            if (activeEmployee) {
              setFinalizeConfirmEmployeeId(activeEmployee.id);
            }
          }}
          onRevertToDraft={() => {
            if (activeEmployee) {
              revertPayrollToDraft(activeEmployee.id, selectedMonth);
              toast.success('Payroll reverted to draft');
            }
          }}
          onPay={() => {
            if (activeEmployee) {
              payPayroll(activeEmployee.id, selectedMonth);
              toast.success('Payroll submitted to Finance');
            }
          }}
          onAdjustments={(reimbursements, uniformDeduction) => {
            if (activeEmployee) {
              const employeeId = activeEmployee.id;
              const currentPayroll = getPayrollRecord(employeeId);
              if (currentPayroll && ['Paid', 'Bank File Generated'].includes(currentPayroll.status)) {
                toast.error('This payroll was submitted to Finance and is locked.');
                return;
              }
              updatePayrollAdjustments(employeeId, selectedMonth, reimbursements, uniformDeduction);
              setPendingAdjustmentRegeneration(employeeId);
            }
          }}
          selectedEmployees={selectedEmployees}
          allEmployees={filteredEmployees}
          getPayrollRecord={getPayrollRecord}
          getAttendance={getAttendanceRecord}
          payrolls={payrolls.filter(p => p.month === selectedMonth)}
          selectedMonth={selectedMonth}
          advanceAmount={activeAdvance?.amount || 0}
          onMultiAttendanceSave={handleMultiAttendanceSave}
          onMultiRecalculate={handleRecalculate}
          onMultiFinalize={handleFinalizeSelectedPayroll}
          onMultiExportPDF={handleExportSelectedPayrollPDF}
          onMultiAttendanceCancel={() => {}}
        />
      </div>

      {/* Payslip Modal */}
      {payslipEmployeeId && (() => {
        const emp = employees.find(e => e.id === payslipEmployeeId);
        const pr = payrolls.find(p => p.employeeId === payslipEmployeeId && p.month === selectedMonth);
        const att = getAttendanceRecord(payslipEmployeeId);
        const br = branches.find(b => b.code === emp?.branchCode);
        if (!emp || !pr) return null;
        return (
          <PayslipModal
            employee={emp}
            payroll={pr}
            attendance={att}
            branch={br}
            month={selectedMonth}
            onClose={() => setPayslipEmployeeId(null)}
          />
        );
      })()}

      {previewRecords && (
        <PayrollGeneratePreview
          previewRecords={previewRecords}
          employees={employees}
          projects={projects}
          month={selectedMonth}
          onConfirm={confirmGeneratePayroll}
          onCancel={() => setPreviewRecords(null)}
        />
      )}

      {finalizeConfirmEmployeeId && (
        <ConfirmDialog
          isOpen={!!finalizeConfirmEmployeeId}
          title="Finalize Payroll"
          message="Are you sure you want to finalize this payroll? It can be reverted to draft later if needed, but it will lock the current calculations."
          onConfirm={() => {
            finalizePayroll(finalizeConfirmEmployeeId, selectedMonth);
            toast.success('Payroll finalized');
            setFinalizeConfirmEmployeeId(null);
          }}
          onCancel={() => setFinalizeConfirmEmployeeId(null)}
          confirmText="Finalize"
        />
      )}

      {showRegenerationConfirm && (
        <ConfirmDialog
          title="Confirm Payroll Regeneration"
          message={`The following changes will be applied to editable payrolls across all branches for ${selectedMonth}:`}
          details={regenerationChanges.length > 0 ? regenerationChanges : ['Payroll calculations']}
          warningBox="Submit to Finance payrolls are locked and will not be changed."
          onConfirm={confirmRegeneratePayroll}
          onCancel={() => setShowRegenerationConfirm(false)}
          confirmText="Confirm Regeneration"
          confirmStyle="warning"
        />
      )}
    </div>
  );
}
