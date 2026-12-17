import React, { useState } from 'react';
import { usePayroll } from '../context/PayrollContext';
import MonthPicker, { formatMonthDisplay } from '../components/MonthPicker';
import { BarChart2, FileText, Download } from 'lucide-react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';

export default function Reporting() {
  const { payrolls, employees, branches } = usePayroll();
  const currentYearMonth = new Date().toISOString().slice(0, 7);
  const [selectedMonth, setSelectedMonth] = useState(currentYearMonth);
  const [activeTab, setActiveTab] = useState<'management' | 'journal'>('management');
  const [journalBranch, setJournalBranch] = useState('ALL');

  // Filter payrolls for the selected month
  const monthPayrolls = payrolls.filter(p => p.month === selectedMonth);

  // --- Management Report Data ---
  const managementData = branches.map(branch => {
    const branchEmployees = employees.filter(e => e.branchCode === branch.code && e.status === 'Active' && !e.archivedDate);
    const branchPayrolls = monthPayrolls.filter(p => branchEmployees.some(e => e.id === p.employeeId));
    
    const headcount = branchPayrolls.length;
    const totalBasicSalary = branchPayrolls.reduce((sum, p) => sum + (Number(p.basicSalary) || 0), 0);
    const totalAllowance = branchPayrolls.reduce((sum, p) => sum + (Number(p.monthlyAllowance) || 0), 0);
    const totalGross = branchPayrolls.reduce((sum, p) => sum + p.grossEarnings, 0);
    const totalDeductions = branchPayrolls.reduce((sum, p) => sum + (Number(p.totalDeduction) || 0), 0);
    const totalNet = totalGross - totalDeductions;
    const totalOT = branchPayrolls.reduce((sum, p) => sum + p.otPay, 0);
    const totalEmployeeEPF = branchPayrolls.reduce((sum, p) => sum + (Number(p.epfEmployee) || 0), 0);
    const totalEmployeeSOCSO = branchPayrolls.reduce((sum, p) => sum + (Number(p.socsoEmployee) || 0), 0);
    const totalEmployeeEIS = branchPayrolls.reduce((sum, p) => sum + (Number(p.sipEmployee) || 0), 0);
    const totalAdvance = branchPayrolls.reduce((sum, p) => sum + (Number(p.advance) || 0), 0);
    const totalEmployerEPF = branchPayrolls.reduce((sum, p) => sum + p.epfEmployer, 0);
    const totalEmployerSOCSO = branchPayrolls.reduce((sum, p) => sum + (p.socsoEmployer || 0), 0);
    const totalEmployerEIS = branchPayrolls.reduce((sum, p) => sum + (p.sipEmployer || 0), 0);
    const totalEmployerContributions = totalEmployerEPF + totalEmployerSOCSO + totalEmployerEIS;
    const totalPayrollCost = totalGross + totalEmployerContributions;
    
    return {
      branchName: branch.name,
      branchCode: branch.code,
      headcount,
      totalBasicSalary,
      totalAllowance,
      totalGross,
      totalDeductions,
      totalNet,
      totalOT,
      totalEmployeeEPF,
      totalEmployeeSOCSO,
      totalEmployeeEIS,
      totalAdvance,
      totalEmployerEPF,
      totalEmployerSOCSO,
      totalEmployerEIS,
      totalEmployerContributions,
      totalPayrollCost,
    };
  }).filter(data => data.headcount > 0);

  const managementRows = [
    { label: 'Employees', key: 'headcount', negative: false },
    { label: 'Basic Salary (RM)', key: 'totalBasicSalary', negative: false },
    { label: 'Monthly Allowance (RM)', key: 'totalAllowance', negative: false },
    { label: 'OT Pay (RM)', key: 'totalOT', negative: false },
    { label: 'Gross Payroll (RM)', key: 'totalGross', negative: false, strong: true },
    { label: 'Employee EPF (- RM)', key: 'totalEmployeeEPF', negative: true },
    { label: 'Employee SOCSO (- RM)', key: 'totalEmployeeSOCSO', negative: true },
    { label: 'Employee EIS (- RM)', key: 'totalEmployeeEIS', negative: true },
    { label: 'Advance (- RM)', key: 'totalAdvance', negative: true },
    { label: 'Employee Deductions (- RM)', key: 'totalDeductions', negative: true, strong: true },
    { label: 'Net Payroll Paid (RM)', key: 'totalNet', negative: false, strong: true },
    { label: 'Employer EPF (RM)', key: 'totalEmployerEPF', negative: false },
    { label: 'Employer SOCSO (RM)', key: 'totalEmployerSOCSO', negative: false },
    { label: 'Employer EIS (RM)', key: 'totalEmployerEIS', negative: false },
    { label: 'Employer Contributions (RM)', key: 'totalEmployerContributions', negative: false, strong: true },
    { label: 'Total Payroll Cost (RM)', key: 'totalPayrollCost', negative: false, strong: true },
  ] as const;

  const getManagementValue = (row: typeof managementRows[number], data: typeof managementData[number]) => {
    const value = Number(data[row.key] || 0);
    return row.negative ? -Math.abs(value) : value;
  };

  const managementSummary = managementData.reduce((summary, data) => ({
    headcount: summary.headcount + data.headcount,
    basicSalary: summary.basicSalary + data.totalBasicSalary,
    allowance: summary.allowance + data.totalAllowance,
    ot: summary.ot + data.totalOT,
    gross: summary.gross + data.totalGross,
    employeeEPF: summary.employeeEPF + data.totalEmployeeEPF,
    employeeSOCSO: summary.employeeSOCSO + data.totalEmployeeSOCSO,
    employeeEIS: summary.employeeEIS + data.totalEmployeeEIS,
    advance: summary.advance + data.totalAdvance,
    deductions: summary.deductions + data.totalDeductions,
    net: summary.net + data.totalNet,
    employerEPF: summary.employerEPF + data.totalEmployerEPF,
    employerSOCSO: summary.employerSOCSO + data.totalEmployerSOCSO,
    employerEIS: summary.employerEIS + data.totalEmployerEIS,
    employerContributions: summary.employerContributions + data.totalEmployerContributions,
    payrollCost: summary.payrollCost + data.totalPayrollCost,
  }), {
    headcount: 0,
    basicSalary: 0,
    allowance: 0,
    ot: 0,
    gross: 0,
    employeeEPF: 0,
    employeeSOCSO: 0,
    employeeEIS: 0,
    advance: 0,
    deductions: 0,
    net: 0,
    employerEPF: 0,
    employerSOCSO: 0,
    employerEIS: 0,
    employerContributions: 0,
    payrollCost: 0,
  });

  // --- Salary Journal Data ---
  const journalData = monthPayrolls.map(p => {
    const emp = employees.find(e => e.id === p.employeeId);
    if (!emp || emp.status !== 'Active' || emp.archivedDate) return null;
    return {
      employeeName: emp?.fullName || 'Unknown',
      employeeNo: emp?.employeeNo || '-',
      branchCode: emp?.branchCode || '-',
      basicSalary: p.basicSalary,
      monthlyAllowance: p.monthlyAllowance || 0,
      otPay: p.otPay,
      reimbursements: (p.reimbursements || []).reduce((sum, r) => sum + r.amount, 0),
      grossEarnings: p.grossEarnings,
      epfEmployee: p.epfEmployee,
      socsoEmployee: p.socsoEmployee,
      sipEmployee: p.sipEmployee,
      totalDeduction: p.totalDeduction,
      netSalary: p.netSalary,
    };
  }).filter((row): row is NonNullable<typeof row> => Boolean(row) && (journalBranch === 'ALL' || row.branchCode === journalBranch));

  const handleExportPDF = () => {
    const doc = new jsPDF({ orientation: activeTab === 'management' ? 'landscape' : 'portrait' });
    doc.setFontSize(16);
    doc.text(`Payroll Report - ${formatMonthDisplay(selectedMonth)}`, 14, 20);
    
    let y = 30;
    
    if (activeTab === 'management') {
      doc.setFontSize(12);
      doc.text('Management Report', 14, y);
      const tableData = managementData.map(data => [
        `${data.branchCode} - ${data.branchName}`,
        String(data.headcount),
        data.totalBasicSalary.toFixed(2),
        data.totalAllowance.toFixed(2),
        data.totalOT.toFixed(2),
        data.totalGross.toFixed(2),
        `-${data.totalEmployeeEPF.toFixed(2)}`,
        `-${data.totalEmployeeSOCSO.toFixed(2)}`,
        `-${data.totalEmployeeEIS.toFixed(2)}`,
        `-${data.totalAdvance.toFixed(2)}`,
        `-${data.totalDeductions.toFixed(2)}`,
        data.totalNet.toFixed(2),
        data.totalEmployerEPF.toFixed(2),
        data.totalEmployerSOCSO.toFixed(2),
        data.totalEmployerEIS.toFixed(2),
        data.totalEmployerContributions.toFixed(2),
        data.totalPayrollCost.toFixed(2),
      ]);
      tableData.push([
        'TOTAL',
        String(managementSummary.headcount),
        managementSummary.basicSalary.toFixed(2),
        managementSummary.allowance.toFixed(2),
        managementSummary.ot.toFixed(2),
        managementSummary.gross.toFixed(2),
        `-${managementSummary.employeeEPF.toFixed(2)}`,
        `-${managementSummary.employeeSOCSO.toFixed(2)}`,
        `-${managementSummary.employeeEIS.toFixed(2)}`,
        `-${managementSummary.advance.toFixed(2)}`,
        `-${managementSummary.deductions.toFixed(2)}`,
        managementSummary.net.toFixed(2),
        managementSummary.employerEPF.toFixed(2),
        managementSummary.employerSOCSO.toFixed(2),
        managementSummary.employerEIS.toFixed(2),
        managementSummary.employerContributions.toFixed(2),
        managementSummary.payrollCost.toFixed(2),
      ]);
      
      autoTable(doc, {
        startY: y + 5,
        head: [['Branch', 'Employees', 'Basic Salary (RM)', 'Allowance (RM)', 'OT Pay (RM)', 'Gross Payroll (RM)', 'Employee EPF (- RM)', 'Employee SOCSO (- RM)', 'Employee EIS (- RM)', 'Advance (- RM)', 'Employee Deductions (- RM)', 'Net Payroll Paid (RM)', 'Employer EPF (RM)', 'Employer SOCSO (RM)', 'Employer EIS (RM)', 'Employer Contributions (RM)', 'Total Payroll Cost (RM)']],
        body: tableData,
        styles: { fontSize: 5.5, cellPadding: 1.5, overflow: 'linebreak' },
        headStyles: { fillColor: [30, 64, 175], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 5.2 },
        columnStyles: {
          0: { cellWidth: 52, fontStyle: 'bold' },
          1: { cellWidth: 14, halign: 'center' },
        },
        didParseCell: data => {
          if (data.section === 'body') {
            if (data.row.index === tableData.length - 1) {
              data.cell.styles.fillColor = [241, 245, 249];
              data.cell.styles.fontStyle = 'bold';
            }
            if (data.column.index >= 6 && data.column.index <= 10) data.cell.styles.textColor = [185, 28, 28];
          }
        },
      });
      const managementTableBottom = (doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 5;
      doc.setFontSize(7);
      doc.setTextColor(71, 85, 105);
      doc.text('Total Payroll Cost (RM) = Gross Payroll (RM) + Employer Contributions (RM).', 14, managementTableBottom + 8);
    } else if (activeTab === 'journal') {
      doc.setFontSize(12);
      doc.text('Salary Journal', 14, y);
      const tableData = journalData.map(d => [
        d.employeeName,
        d.basicSalary.toFixed(2),
        d.otPay.toFixed(2),
        d.grossEarnings.toFixed(2),
        d.totalDeduction.toFixed(2),
        d.netSalary.toFixed(2)
      ]);
      
      autoTable(doc, {
        startY: y + 5,
        head: [['Employee', 'Basic', 'OT', 'Gross', 'Deductions', 'Net']],
        body: tableData,
      });
    }
    
    doc.save(`Payroll_${activeTab}_Report_${selectedMonth}.pdf`);
  };

  const handleExportExcel = () => {
    let ws;
    if (activeTab === 'management') {
      const headers = ['Branch', 'Employees', 'Basic Salary (RM)', 'Allowance (RM)', 'OT Pay (RM)', 'Gross Payroll (RM)', 'Employee EPF (- RM)', 'Employee SOCSO (- RM)', 'Employee EIS (- RM)', 'Advance (- RM)', 'Employee Deductions (- RM)', 'Net Payroll Paid (RM)', 'Employer EPF (RM)', 'Employer SOCSO (RM)', 'Employer EIS (RM)', 'Employer Contributions (RM)', 'Total Payroll Cost (RM)'];
      const branchRows = managementData.map(data => [
        `${data.branchCode} - ${data.branchName}`,
        data.headcount,
        data.totalBasicSalary,
        data.totalAllowance,
        data.totalOT,
        data.totalGross,
        -Math.abs(data.totalEmployeeEPF),
        -Math.abs(data.totalEmployeeSOCSO),
        -Math.abs(data.totalEmployeeEIS),
        -Math.abs(data.totalAdvance),
        -Math.abs(data.totalDeductions),
        data.totalNet,
        data.totalEmployerEPF,
        data.totalEmployerSOCSO,
        data.totalEmployerEIS,
        data.totalEmployerContributions,
        data.totalPayrollCost,
      ]);
      branchRows.push([
        'TOTAL',
        managementSummary.headcount,
        managementSummary.basicSalary,
        managementSummary.allowance,
        managementSummary.ot,
        managementSummary.gross,
        -Math.abs(managementSummary.employeeEPF),
        -Math.abs(managementSummary.employeeSOCSO),
        -Math.abs(managementSummary.employeeEIS),
        -Math.abs(managementSummary.advance),
        -Math.abs(managementSummary.deductions),
        managementSummary.net,
        managementSummary.employerEPF,
        managementSummary.employerSOCSO,
        managementSummary.employerEIS,
        managementSummary.employerContributions,
        managementSummary.payrollCost,
      ]);
      ws = XLSX.utils.aoa_to_sheet([
        ['Management Report'],
        ['Payroll Month', formatMonthDisplay(selectedMonth)],
        [],
        headers,
        ...branchRows,
      ]);
      ws['!cols'] = [
        { wch: 30 }, { wch: 11 }, { wch: 16 }, { wch: 16 }, { wch: 13 }, { wch: 17 },
        { wch: 17 }, { wch: 19 }, { wch: 17 }, { wch: 14 }, { wch: 23 }, { wch: 19 },
        { wch: 16 }, { wch: 19 }, { wch: 16 }, { wch: 23 }, { wch: 20 },
      ];
    } else {
      ws = XLSX.utils.json_to_sheet(journalData);
    }
    
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Report");
    XLSX.writeFile(wb, `Payroll_${activeTab}_Report_${selectedMonth}.xlsx`);
  };

  return (
    <div className="w-full max-w-[1800px] mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-white p-6 rounded-lg border border-slate-200 shadow-sm">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{activeTab === 'management' ? 'Management Report' : 'Salary Journal'} - {formatMonthDisplay(selectedMonth)}</h1>
          <p className="text-slate-600 mt-1">Selected payroll month: {formatMonthDisplay(selectedMonth)}</p>
        </div>
        <div className="flex items-center gap-4">
          <MonthPicker
            selectedMonth={selectedMonth}
            onChange={setSelectedMonth}
            minDate="2020-01"
            maxDate="2030-12"
          />
          {activeTab === 'journal' && (
            <select
              value={journalBranch}
              onChange={(event) => setJournalBranch(event.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-purple-500"
              aria-label="Filter salary journal by branch"
            >
              <option value="ALL">All Branches</option>
              {branches.filter(branch => branch.status === 'Active').map(branch => (
                <option key={branch.code} value={branch.code}>{branch.code} - {branch.name}</option>
              ))}
            </select>
          )}
          <button
            onClick={handleExportPDF}
            className="flex items-center gap-2 px-4 py-2 bg-slate-800 text-white rounded-lg hover:bg-slate-900"
          >
            <Download className="w-4 h-4" />
            PDF
          </button>
          <button
            onClick={handleExportExcel}
            className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700"
          >
            <FileText className="w-4 h-4" />
            Excel
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200 bg-white px-2 rounded-t-lg">
        <button
          onClick={() => setActiveTab('management')}
          className={`flex items-center gap-2 px-6 py-4 font-medium text-sm border-b-2 transition-colors ${
            activeTab === 'management' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          <BarChart2 className="w-4 h-4" />
          Management Report
        </button>
        <button
          onClick={() => setActiveTab('journal')}
          className={`flex items-center gap-2 px-6 py-4 font-medium text-sm border-b-2 transition-colors ${
            activeTab === 'journal' ? 'border-purple-600 text-purple-600' : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          <FileText className="w-4 h-4" />
          Salary Journal
        </button>
      </div>

      {/* Content */}
      <div className="bg-white rounded-b-lg border border-slate-200 shadow-sm overflow-hidden">
        {activeTab === 'management' && (
          <div>
            <div className="overflow-x-auto">
              <table className="w-full table-fixed text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                  <tr>
                    <th style={{ width: '14%' }} className="sticky left-0 z-20 h-16 bg-slate-50 border-r-2 border-slate-300 p-0">
                      <div className="flex h-16 items-end px-2 pb-2">
                        <span>Branch</span>
                      </div>
                    </th>
                    {managementRows.map(row => (
                      <th key={row.label} style={{ width: '5.375%' }} className={`border-r border-slate-200 px-2 py-3 text-right align-bottom ${row.strong ? 'text-blue-900' : ''}`}>
                        <span className="block break-words leading-tight">{row.label}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {managementData.length === 0 ? (
                    <tr><td colSpan={managementRows.length + 1} className="px-6 py-12 text-center text-slate-500">No payroll data for this month.</td></tr>
                  ) : (
                    <>
                      {managementData.map(data => (
                        <tr key={data.branchCode} className="hover:bg-slate-50">
                          <td className="sticky left-0 z-10 bg-white border-r-2 border-slate-300 px-2 py-3 font-semibold text-slate-900 break-words">{data.branchCode} - {data.branchName}</td>
                          {managementRows.map(row => (
                            <td key={`${data.branchCode}-${row.label}`} className={`border-r border-slate-200 px-2 py-3 text-right whitespace-nowrap ${row.negative ? 'text-red-600' : row.strong ? 'font-semibold text-slate-900' : 'text-slate-700'}`}>
                              {row.key === 'headcount' ? data.headcount : getManagementValue(row, data).toFixed(2)}
                            </td>
                          ))}
                        </tr>
                      ))}
                      <tr className="border-t-2 border-slate-300 bg-slate-50 font-bold">
                        <td className="sticky left-0 z-10 bg-slate-50 border-r-2 border-slate-300 px-2 py-3 text-slate-900">TOTAL</td>
                        {managementRows.map(row => (
                          <td key={`total-${row.label}`} className={`border-r border-slate-200 px-2 py-3 text-right whitespace-nowrap ${row.negative ? 'text-red-600' : 'text-slate-900'}`}>
                            {row.key === 'headcount'
                              ? managementSummary.headcount
                              : managementData.reduce((sum, data) => sum + getManagementValue(row, data), 0).toFixed(2)}
                          </td>
                        ))}
                      </tr>
                    </>
                  )}
                </tbody>
              </table>
            </div>
            <div className="border-t border-slate-200 bg-slate-50 px-6 py-4 text-xs text-slate-600">
              <p><span className="font-semibold text-slate-700">Total Payroll Cost (RM)</span> = Gross Payroll (RM) + Employer Contributions (RM).</p>
            </div>
          </div>
        )}

        {activeTab === 'journal' && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-purple-50 text-purple-900 font-semibold border-b border-purple-200">
                <tr>
                  <th className="px-6 py-4">Employee</th>
                  <th className="px-6 py-4 text-right">Basic (RM)</th>
                  <th className="px-6 py-4 text-right">OT (RM)</th>
                  <th className="px-6 py-4 text-right">Reimbursements</th>
                  <th className="px-6 py-4 text-right font-bold border-r border-purple-200">Gross</th>
                  <th className="px-6 py-4 text-right">Deductions</th>
                  <th className="px-6 py-4 text-right font-bold text-blue-900">Net Pay</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {journalData.length === 0 ? (
                  <tr><td colSpan={7} className="px-6 py-12 text-center text-slate-500">No payroll data for this month.</td></tr>
                ) : (
                  journalData.map((d, i) => (
                    <tr key={i} className="hover:bg-slate-50">
                      <td className="px-6 py-4">
                        <div className="font-medium text-slate-900">{d.employeeName}</div>
                        <div className="text-xs text-slate-500">{d.branchCode}</div>
                      </td>
                      <td className="px-6 py-4 text-right">{d.basicSalary.toFixed(2)}</td>
                      <td className="px-6 py-4 text-right">{d.otPay.toFixed(2)}</td>
                      <td className="px-6 py-4 text-right">{d.reimbursements.toFixed(2)}</td>
                      <td className="px-6 py-4 text-right font-bold border-r border-slate-100">{d.grossEarnings.toFixed(2)}</td>
                      <td className="px-6 py-4 text-right text-red-600">-{d.totalDeduction.toFixed(2)}</td>
                      <td className="px-6 py-4 text-right font-bold text-blue-700">{d.netSalary.toFixed(2)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
