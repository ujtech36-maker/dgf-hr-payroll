BEGIN;

ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS date_of_join date;

COMMENT ON COLUMN public.employees.date_of_join IS
  'Actual employment joining date, independent of record creation/import date. Optional.';

COMMIT;
