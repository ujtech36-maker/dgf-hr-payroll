import { jsPDF } from 'jspdf';
import type { Employee, AdvancePayment, PayrollSettings } from '../context/PayrollContext';

export function createAdvanceSlipPdf(employee: Employee, advance: AdvancePayment, attendance: { attendanceDays: number }, settings: PayrollSettings): jsPDF {
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const left = 10; const width = 190; const center = 105;
  const month = new Date(`${advance.month}-01T12:00:00`).toLocaleDateString('en-MY', { month: 'long', year: 'numeric' });
  const paymentDay = Math.min(Number(settings.advancePaymentDate) || 20, new Date(Number(advance.month.slice(0, 4)), Number(advance.month.slice(5, 7)), 0).getDate());
  const paymentDate = advance.paymentDate || `${advance.month}-${String(paymentDay).padStart(2, '0')}`;
  const displayDate = new Date(`${paymentDate}T12:00:00`).toLocaleDateString('en-MY', { day: 'numeric', month: 'long', year: 'numeric' });
  const end = settings.advanceCalculationEndDate;
  const fullStart = settings.minFullAdvanceDays;
  const halfStart = settings.minHalfAdvanceDays;
  const text = (value: string, x: number, y: number, size = 9, bold = false, color: [number, number, number] = [30, 41, 59]) => {
    const align = x === center ? 'center' : x >= 170 ? 'right' : 'left';
    pdf.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size).setTextColor(...color).text(value || '-', x, y, { align });
  };
  const section = (title: string, y: number) => {
    pdf.setFillColor(30, 64, 175).roundedRect(left, y, width, 10, 2, 2, 'F');
    pdf.setFont('helvetica', 'bold').setFontSize(9).setTextColor(255, 255, 255).text(title, left + 5, y + 6.5);
  };

  text('UJTECH', center, 16, 18, true, [30, 64, 175]);
  text('JASA SERVICES & TECHNOLOGY SDN BHD', center, 27, 11, true);
  text('Company Registration No: 202001234567 (1234567-A)', center, 33, 7, false, [71, 85, 105]);
  text('Security Services Provider', center, 38, 7, false, [71, 85, 105]);
  pdf.setDrawColor(203, 213, 225).setLineWidth(0.3).line(20, 42, 190, 42);
  text('ADVANCE PAYMENT SLIP', center, 48, 11, true);
  text(`For the period of ${month}`, center, 54, 8, false, [71, 85, 105]);
  pdf.setDrawColor(30, 41, 59).setLineWidth(0.6).line(left, 60, 200, 60);

  pdf.setFillColor(248, 250, 252).roundedRect(left, 66, width, 55, 3, 3, 'F');
  text('EMPLOYEE INFORMATION', left + 5, 74, 8, true);
  const col2 = 108;
  const pair = (label: string, value: string, x: number, y: number) => { text(label, x, y, 8, false, [71, 85, 105]); text(value || '-', x, y + 6, 9, true); };
  pair('Employee No:', employee.employeeNo, left + 5, 84); pair('Full Name:', employee.fullName, col2, 84);
  pair('IC/Passport Number:', employee.icNumber || '-', left + 5, 96); pair('Position:', employee.position, col2, 96);
  pair('Branch:', `${employee.branchCode} - ${employee.branch}`, left + 5, 108); pair('Bank Account:', `${employee.bankName || '-'} - ${employee.bankName?.toUpperCase() === 'CASH' ? '-' : employee.accountNumber || '-'}`, col2, 108);

  section(`ATTENDANCE SUMMARY (${settings.advanceCalculationStartDate}TH - ${end}TH ${month.toUpperCase()})`, 125);
  pdf.setDrawColor(30, 64, 175).setLineWidth(0.3).roundedRect(left, 125, width, 27, 2, 2, 'S');
  text('Days Attended:', 30, 140, 9, false, [71, 85, 105]); text(`${attendance.attendanceDays} / ${end}`, 175, 141, 13, true, [22, 163, 74]);
  text('Eligibility Status:', 30, 148, 9, false, [71, 85, 105]); text(`${advance.eligibility} Advance`, 175, 149, 9, true, [22, 101, 52]);

  const advanceY = 157;
  section('ADVANCE PAYMENT DETAILS', advanceY);
  pdf.setFillColor(239, 246, 255).roundedRect(left, advanceY + 10, width, 38, 2, 2, 'F');
  pdf.setDrawColor(30, 64, 175).setLineWidth(0.5).roundedRect(left, advanceY, width, 48, 2, 2, 'S');
  text('Advance Amount:', 30, advanceY + 18, 9, false, [71, 85, 105]); text(`RM ${Number(advance.amount).toFixed(2)}`, 175, advanceY + 19, 16, true, [30, 64, 175]);
  text('Payment Date:', 30, advanceY + 30, 8, false, [71, 85, 105]); text(displayDate, 175, advanceY + 30, 8, true);
  text('Status:', 30, advanceY + 39, 8, false, [71, 85, 105]); text(advance.status, 175, advanceY + 39, 8, true, advance.status === 'Approved' ? [22, 101, 52] : [71, 85, 105]);

  const rulesY = 210;
  pdf.setFillColor(255, 251, 235).roundedRect(left, rulesY, width, 27, 2, 2, 'F');
  pdf.setDrawColor(245, 158, 11).setLineWidth(0.3).roundedRect(left, rulesY, width, 27, 2, 2, 'S');
  text('Advance Payment Eligibility Rules:', left + 5, rulesY + 8, 8, true, [146, 64, 14]);
  text(`• Full Advance (RM${Number(settings.fullAdvance).toFixed(2)}): ${fullStart}-${end} days attendance`, left + 5, rulesY + 14, 6.5, false, [146, 64, 14]);
  text(`• Half Advance (RM${Number(settings.halfAdvance).toFixed(2)}): ${halfStart}-${fullStart - 1} days attendance`, left + 5, rulesY + 19, 6.5, false, [146, 64, 14]);
  text(`• No Advance (RM0.00): 0-${halfStart - 1} days attendance`, left + 5, rulesY + 24, 6.5, false, [146, 64, 14]);

  if (advance.status === 'Approved' || advance.status === 'Sent to Finance') {
    // Keep the mark visible without making it look like foreground content.
    pdf.saveGraphicsState();
    pdf.setGState(new pdf.GState({ opacity: 0.16 }));
    pdf.setFont('helvetica', 'bold').setFontSize(40).setTextColor(148, 163, 184);
    pdf.text('APPROVED', center, 202, { align: 'center', angle: 35 });
    pdf.restoreGraphicsState();
  }

  pdf.setDrawColor(148, 163, 184).setLineWidth(0.3).line(left, 243, 92, 243).line(118, 243, 200, 243);
  text('Approved By:', left, 249, 7, false, [71, 85, 105]); text('Acknowledged By:', 118, 249, 7, false, [71, 85, 105]);
  text('HR Department', left, 256, 8, true); text(employee.fullName, 118, 256, 8, true);
  text('Signature & Date', left, 262, 7, false, [71, 85, 105]); text('Signature & Date', 118, 262, 7, false, [71, 85, 105]);
  pdf.setDrawColor(30, 41, 59).setLineWidth(0.5).line(left, 266, 200, 266);
  text('This is a computer generated advance payment slip. No signature is required for draft version.', center, 271, 6.2, true, [71, 85, 105]);
  text('For any queries, please contact Human Resources Department', center, 275, 6.2, false, [71, 85, 105]);
  text('Jasa Services & Technology Sdn Bhd | Our Business Is Protecting You', center, 279, 6.2, false, [71, 85, 105]);
  return pdf;
}

export function printAdvanceSlipPdf(pdf: jsPDF): void {
  pdf.autoPrint();
  const url = URL.createObjectURL(pdf.output('blob'));
  window.open(url, '_blank', 'noopener,noreferrer');
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}
