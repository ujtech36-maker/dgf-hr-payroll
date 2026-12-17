BEGIN;

ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS payment_structure varchar(3);

UPDATE public.employees
SET payment_structure = CASE
  WHEN lower(trim(coalesce(nationality, ''))) = 'malaysian' THEN '8+3'
  ELSE '8+4'
END
WHERE payment_structure IS NULL OR payment_structure NOT IN ('8+3', '8+4');

ALTER TABLE public.employees
  DROP CONSTRAINT IF EXISTS employees_payment_structure_check;

ALTER TABLE public.employees
  ADD CONSTRAINT employees_payment_structure_check
  CHECK (payment_structure IN ('8+3', '8+4'));

NOTIFY pgrst, 'reload schema';

COMMIT;
