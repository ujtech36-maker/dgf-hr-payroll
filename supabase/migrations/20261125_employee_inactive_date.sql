BEGIN;

ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS inactive_date date;
ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS monthly_allowance numeric(10,2) NOT NULL DEFAULT 0
    CHECK (monthly_allowance >= 0);
COMMENT ON COLUMN public.employees.inactive_date IS
  'Date the employee became Inactive, recorded automatically in Asia/Kuala_Lumpur. Cleared on activation.';

CREATE OR REPLACE FUNCTION public.set_employee_inactive_date()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.status = 'Inactive' THEN
    IF TG_OP = 'INSERT' THEN
      NEW.inactive_date := (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
    ELSIF OLD.status IS DISTINCT FROM NEW.status THEN
      NEW.inactive_date := (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
    ELSE
      NEW.inactive_date := OLD.inactive_date;
    END IF;
  ELSE
    NEW.inactive_date := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS employees_set_inactive_date ON public.employees;
CREATE TRIGGER employees_set_inactive_date
BEFORE INSERT OR UPDATE OF status, inactive_date ON public.employees
FOR EACH ROW EXECUTE FUNCTION public.set_employee_inactive_date();

-- Old last_working_day values are not deactivation dates. Keep that historical
-- column untouched, and do not invent dates for employees already inactive.
COMMIT;
