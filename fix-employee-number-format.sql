-- Run this once in Supabase SQL Editor.
-- New format: [Guard Type][Nationality][001-999]
-- Examples: SGM001 (Static Guard, Malaysian), SGI001 (Static Guard, International)

BEGIN;

CREATE OR REPLACE FUNCTION public.assign_employee_number()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  category_prefix text;
  next_number integer;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.employee_no = OLD.employee_no THEN
    RETURN NEW;
  END IF;

  IF NEW.employee_no !~ '^[A-Z]{2}[MI][0-9]{3}$' THEN
    RAISE EXCEPTION 'Employee number must follow [GuardType][Nationality][001-999]';
  END IF;

  category_prefix := left(NEW.employee_no, 3);
  PERFORM pg_advisory_xact_lock(hashtext('employee-number:' || category_prefix));

  SELECT coalesce(max(right(employee_no, 3)::integer), 0) + 1
    INTO next_number
    FROM public.employees
   WHERE employee_no ~ ('^' || category_prefix || '[0-9]{3}$')
     AND id IS DISTINCT FROM NEW.id;

  IF right(NEW.employee_no, 3)::integer <> next_number THEN
    RAISE EXCEPTION 'Next employee number for % is %',
      category_prefix,
      category_prefix || lpad(next_number::text, 3, '0');
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS employees_assign_number ON public.employees;
CREATE TRIGGER employees_assign_number
BEFORE INSERT OR UPDATE OF employee_no ON public.employees
FOR EACH ROW EXECUTE FUNCTION public.assign_employee_number();

COMMIT;

-- Verify the active validator accepts the new format.
SELECT proname
FROM pg_proc
WHERE pronamespace = 'public'::regnamespace
  AND proname = 'assign_employee_number';
