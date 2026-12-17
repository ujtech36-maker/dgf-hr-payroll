BEGIN;

ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS date_of_birth date,
  ADD COLUMN IF NOT EXISTS is_permanent_resident boolean NOT NULL DEFAULT false;

ALTER TABLE public.payroll_records
  ADD COLUMN IF NOT EXISTS epf_part text CHECK (epf_part IN ('A', 'C', 'E', 'F'));

ALTER TABLE IF EXISTS public.payroll_records_finance
  ADD COLUMN IF NOT EXISTS epf_part text CHECK (epf_part IN ('A', 'C', 'E', 'F'));

NOTIFY pgrst, 'reload schema';

COMMIT;
