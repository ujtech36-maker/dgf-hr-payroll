-- Finance payroll snapshots.
-- payroll_records remains the editable payroll source. Records submitted to
-- Finance are stored in this table and the application prefers this snapshot
-- for the employee/month pair.

CREATE TABLE IF NOT EXISTS public.payroll_records_finance (
  LIKE public.payroll_records INCLUDING DEFAULTS INCLUDING CONSTRAINTS
);

ALTER TABLE public.payroll_records_finance
  ADD COLUMN IF NOT EXISTS attendance_snapshot JSONB,
  ADD COLUMN IF NOT EXISTS daily_attendance_snapshot JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE UNIQUE INDEX IF NOT EXISTS payroll_records_finance_employee_month_key
  ON public.payroll_records_finance (employee_id, month);

CREATE INDEX IF NOT EXISTS idx_payroll_records_finance_month
  ON public.payroll_records_finance (month);

CREATE INDEX IF NOT EXISTS idx_payroll_records_finance_status
  ON public.payroll_records_finance (status);

DROP TRIGGER IF EXISTS update_payroll_records_finance_updated_at
  ON public.payroll_records_finance;

CREATE TRIGGER update_payroll_records_finance_updated_at
  BEFORE UPDATE ON public.payroll_records_finance
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE public.payroll_records_finance ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "finance_payroll_select" ON public.payroll_records_finance;
DROP POLICY IF EXISTS "finance_payroll_insert" ON public.payroll_records_finance;
DROP POLICY IF EXISTS "finance_payroll_update" ON public.payroll_records_finance;

CREATE POLICY "finance_payroll_select"
  ON public.payroll_records_finance
  FOR SELECT TO anon, authenticated
  USING (status IN ('Paid', 'Bank File Generated'));

CREATE POLICY "finance_payroll_insert"
  ON public.payroll_records_finance
  FOR INSERT TO anon, authenticated
  WITH CHECK (status IN ('Paid', 'Bank File Generated'));

CREATE POLICY "finance_payroll_update"
  ON public.payroll_records_finance
  FOR UPDATE TO anon, authenticated
  USING (status IN ('Paid', 'Bank File Generated'))
  WITH CHECK (status IN ('Paid', 'Bank File Generated'));

-- Preserve already submitted records without deleting the editable source.
INSERT INTO public.payroll_records_finance
SELECT payroll_records.*, NULL::jsonb, '[]'::jsonb
FROM public.payroll_records
WHERE status IN ('Paid', 'Bank File Generated')
ON CONFLICT (employee_id, month) DO NOTHING;

-- Backfill the immutable attendance snapshots for records that were already
-- submitted before this table existed. The monthly summary preserves the
-- payroll calculation inputs while the daily JSON keeps the date-level detail
-- available to the payroll view without reading live attendance afterwards.
UPDATE public.payroll_records_finance AS finance
SET
  attendance_snapshot = jsonb_build_object(
    'employeeId', finance.employee_id,
    'month', finance.month,
    'attendanceDays', COALESCE(attendance.attendance_days, 0),
    'normalDays', COALESCE(attendance.attendance_days, 0),
    'restDays', 0,
    'publicHolidays', 0,
    'otHours', COALESCE(attendance.ot_hours, 0),
    'restDayHours', COALESCE(attendance.rest_day_hours, 0),
    'publicHolidayHours', COALESCE(attendance.public_holiday_hours, 0),
    'otReplacement', COALESCE(attendance.ot_replacement, 0),
    'unpaidDays', COALESCE(attendance.unpaid_days, 0),
    'mcDays', COALESCE(attendance.mc_days, 0),
    'annualLeaveDays', COALESCE(attendance.annual_leave_days, 0),
    'hospitalisationDays', COALESCE(attendance.hospitalisation_days, 0),
    'maternityDays', COALESCE(attendance.maternity_days, 0)
  ),
  daily_attendance_snapshot = COALESCE(
    (
      SELECT jsonb_agg(to_jsonb(daily) ORDER BY daily.date)
      FROM public.daily_attendance AS daily
      WHERE daily.employee_id = finance.employee_id
        AND daily.date >= (finance.month || '-01')::date
        AND daily.date < ((finance.month || '-01')::date + INTERVAL '1 month')
    ),
    '[]'::jsonb
  )
FROM public.attendance AS attendance
WHERE attendance.employee_id = finance.employee_id
  AND attendance.month = finance.month
  AND finance.attendance_snapshot IS NULL;
