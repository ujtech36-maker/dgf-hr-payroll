-- Restore missing joining dates from Staff Details KN & Cenviro (1).xlsx.
-- Does not create employees or change existing non-empty joining dates.
BEGIN;
ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS date_of_join date;
CREATE TEMP TABLE staff_join_dates (
  ic_key text PRIMARY KEY,
  joining_date date NOT NULL
) ON COMMIT DROP;
INSERT INTO staff_join_dates (ic_key, joining_date) VALUES
  ('920820045194', DATE '2026-10-01'),
  ('BA0155938', DATE '2024-03-09'),
  ('PA0098276', DATE '2023-08-02'),
  ('09619087', DATE '2023-08-02'),
  ('PA4586020', DATE '2026-02-26'),
  ('PA3252116', DATE '2025-11-13'),
  ('10726447', DATE '2025-12-12'),
  ('PA1428767', DATE '2024-05-18'),
  ('PA1230413', DATE '2023-08-02'),
  ('PA0562660', DATE '2024-03-09'),
  ('PA3924128', DATE '2026-05-13');

DO $$
BEGIN
  IF EXISTS (
    SELECT source.ic_key
    FROM staff_join_dates source
    JOIN public.employees employee ON
      regexp_replace(upper(coalesce(employee.ic_number, '')), '[^A-Z0-9]', '', 'g') = source.ic_key
    GROUP BY source.ic_key HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Multiple employees share an IC/passport in the source. Resolve duplicates before restoring dates.';
  END IF;
END $$;

UPDATE public.employees employee
SET date_of_join = source.joining_date
FROM staff_join_dates source
WHERE regexp_replace(upper(coalesce(employee.ic_number, '')), '[^A-Z0-9]', '', 'g') = source.ic_key
  AND employee.date_of_join IS NULL;

SELECT employee.employee_no, employee.full_name,
       source.joining_date AS spreadsheet_join_date,
       employee.date_of_join AS saved_join_date
FROM public.employees employee
JOIN staff_join_dates source ON
  regexp_replace(upper(coalesce(employee.ic_number, '')), '[^A-Z0-9]', '', 'g') = source.ic_key
ORDER BY employee.full_name;
COMMIT;
