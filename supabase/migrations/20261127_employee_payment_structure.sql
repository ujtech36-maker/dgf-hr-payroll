ALTER TABLE public.employees ADD COLUMN IF NOT EXISTS payment_structure varchar(3);
UPDATE public.employees SET payment_structure = CASE WHEN lower(coalesce(nationality, '')) = 'malaysian' THEN '8+3' ELSE '8+4' END WHERE payment_structure IS NULL;
