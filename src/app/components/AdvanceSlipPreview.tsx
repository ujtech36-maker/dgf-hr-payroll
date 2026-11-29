import { Employee, AdvancePayment, usePayroll } from '../context/PayrollContext';

interface Props { employee: Employee; advance: AdvancePayment; attendance: { attendanceDays: number }; }

export default function AdvanceSlipPreview({ employee, advance, attendance }: Props) {
  const { settings } = usePayroll();
  const month = new Date(`${advance.month}-01T12:00:00`).toLocaleDateString('en-MY', { month: 'long', year: 'numeric' });
  const rawPaymentDate = advance.paymentDate || `${advance.month}-${String(settings.advancePaymentDate).padStart(2, '0')}`;
  const paymentDate = new Date(`${rawPaymentDate}T12:00:00`).toLocaleDateString('en-MY', { day: 'numeric', month: 'long', year: 'numeric' });
  const Field = ({ label, value }: { label: string; value: string }) => <div><dt className="text-slate-500">{label}</dt><dd className="font-semibold text-slate-900">{value || '-'}</dd></div>;
  return <article className="relative max-w-3xl mx-auto overflow-hidden bg-white p-6 sm:p-8 text-slate-900 text-sm">
    {(advance.status === 'Approved' || advance.status === 'Sent to Finance') && <div className="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 rotate-[-35deg] text-[5rem] font-black tracking-widest text-blue-100/80">APPROVED</div>}
    <header className="relative z-20 text-center">
      <p className="text-3xl font-black text-blue-900">UJTECH</p>
      <h1 className="mt-2 text-xl font-bold">JASA SERVICES &amp; TECHNOLOGY SDN BHD</h1>
      <p className="text-slate-600">Company Registration No: 202001234567 (1234567-A)</p>
      <p className="text-slate-600">Security Services Provider</p>
      <div className="my-4 border-t border-slate-300" />
      <h2 className="text-lg font-bold">ADVANCE PAYMENT SLIP</h2>
      <p className="mt-1 text-slate-600">For the period of {month}</p>
      <div className="mt-6 border-t-2 border-slate-800" />
    </header>
    <section className="relative z-20 mt-6 rounded-lg bg-slate-50 p-5"><h2 className="mb-4 font-bold">EMPLOYEE INFORMATION</h2><dl className="grid grid-cols-2 gap-4"><Field label="Employee No:" value={employee.employeeNo} /><Field label="Full Name:" value={employee.fullName} /><Field label="IC Number:" value={employee.icNumber || '-'} /><Field label="Position:" value={employee.position} /><Field label="Branch:" value={`${employee.branchCode} - ${employee.branch}`} /><Field label="Bank Account:" value={`${employee.bankName || '-'} - ${employee.bankName?.toUpperCase() === 'CASH' ? '-' : employee.accountNumber || '-'}`} /></dl></section>
    <section className="relative z-20 mt-5 overflow-hidden rounded-lg border border-blue-800"><h2 className="bg-blue-800 px-4 py-3 font-bold text-white">ATTENDANCE SUMMARY ({settings.advanceCalculationStartDate}TH - {settings.advanceCalculationEndDate}TH {month.toUpperCase()})</h2><div className="flex justify-between p-5"><span className="text-slate-600">Days Attended:</span><strong className="text-2xl text-green-600">{attendance.attendanceDays} / {settings.advanceCalculationEndDate}</strong></div><div className="flex justify-between px-5 pb-5"><span className="text-slate-600">Eligibility Status:</span><strong className="text-green-700">{advance.eligibility} Advance</strong></div></section>
    <section className="relative z-20 mt-5 overflow-hidden rounded-lg border border-blue-800 bg-blue-50"><h2 className="bg-blue-800 px-4 py-3 font-bold text-white">ADVANCE PAYMENT DETAILS</h2><div className="space-y-4 p-5"><div className="flex justify-between"><span>Advance Amount:</span><strong className="text-3xl text-blue-900">RM {Number(advance.amount).toFixed(2)}</strong></div><div className="flex justify-between"><span>Payment Date:</span><strong>{paymentDate}</strong></div><div className="flex justify-between"><span>Status:</span><strong className="text-green-700">{advance.status}</strong></div></div></section>
    <section className="relative z-20 mt-5 rounded-lg border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900"><h2 className="mb-2 font-bold">Advance Payment Eligibility Rules:</h2><p>Full Advance (RM{Number(settings.fullAdvance).toFixed(2)}): {settings.minFullAdvanceDays}-{settings.advanceCalculationEndDate} days attendance</p><p>Half Advance (RM{Number(settings.halfAdvance).toFixed(2)}): {settings.minHalfAdvanceDays}-{settings.minFullAdvanceDays - 1} days attendance</p><p>No Advance (RM0.00): 0-{settings.minHalfAdvanceDays - 1} days attendance</p><p>Payment will be made on the {settings.advancePaymentDate}th of the month</p><p>Advance will be deducted from salary on the 7th of following month</p></section>
    <footer className="relative z-20 mt-8"><div className="grid grid-cols-2 gap-8 text-xs"><div className="border-t border-slate-300 pt-3"><p>Approved By:</p><strong className="text-sm">HR Department</strong><div className="mt-3 border-t border-slate-300 pt-2">Signature &amp; Date</div></div><div className="border-t border-slate-300 pt-3"><p>Acknowledged By:</p><strong className="text-sm">{employee.fullName}</strong><div className="mt-3 border-t border-slate-300 pt-2">Signature &amp; Date</div></div></div><div className="mt-6 border-t border-slate-800 pt-4 text-center text-xs text-slate-500">This is a computer generated advance payment slip. No signature is required for draft version.<br />For any queries, please contact Human Resources Department<br />Jasa Services &amp; Technology Sdn Bhd | Our Business Is Protecting You</div></footer>
  </article>;
}
