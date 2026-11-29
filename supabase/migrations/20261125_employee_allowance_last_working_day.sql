BEGIN;
ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS last_working_day date,
  ADD COLUMN IF NOT EXISTS monthly_allowance numeric(10,2) NOT NULL DEFAULT 0
    CHECK (monthly_allowance >= 0);
COMMENT ON COLUMN public.employees.last_working_day IS
  'Actual last working day for a resigned employee; not the branch deactivation date.';
COMMIT;
