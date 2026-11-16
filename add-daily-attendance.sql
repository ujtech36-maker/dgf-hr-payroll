-- Run once in the Supabase SQL Editor.
-- This stores date-level attendance shared by the calendar and timesheet.

CREATE TABLE IF NOT EXISTS public.daily_attendance (
  id VARCHAR(120) PRIMARY KEY,
  employee_id UUID NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  day_type VARCHAR(30) NOT NULL CHECK (day_type IN ('Normal Day', 'Rest Day', 'Public Holiday')),
  ot_hours DECIMAL(5,2) NOT NULL DEFAULT 0,
  leave_type VARCHAR(30) NOT NULL DEFAULT 'None',
  leave_paid BOOLEAN NOT NULL DEFAULT FALSE,
  override_log TEXT,
  duration DECIMAL(5,2),
  has_ot BOOLEAN NOT NULL DEFAULT FALSE,
  clock_in TIME,
  clock_out TIME,
  remarks TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  CONSTRAINT daily_attendance_employee_date_key UNIQUE (employee_id, date)
);

CREATE INDEX IF NOT EXISTS idx_daily_attendance_employee_date
  ON public.daily_attendance (employee_id, date);
CREATE INDEX IF NOT EXISTS idx_daily_attendance_date
  ON public.daily_attendance (date);

DROP TRIGGER IF EXISTS update_daily_attendance_updated_at ON public.daily_attendance;
CREATE TRIGGER update_daily_attendance_updated_at
  BEFORE UPDATE ON public.daily_attendance
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE public.daily_attendance ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "anon_full_access_daily_attendance" ON public.daily_attendance;
CREATE POLICY "anon_full_access_daily_attendance"
  ON public.daily_attendance FOR ALL TO anon
  USING (true) WITH CHECK (true);
