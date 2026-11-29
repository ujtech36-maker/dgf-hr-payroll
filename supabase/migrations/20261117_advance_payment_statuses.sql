BEGIN;

SET LOCAL lock_timeout = '10s';

-- Replace only CHECK constraints dedicated to the status column.
-- Employee records, advance amounts and other constraints remain unchanged.
DO $$
DECLARE
  status_column smallint;
  status_constraint record;
BEGIN
  SELECT attnum INTO STRICT status_column
  FROM pg_attribute
  WHERE attrelid = 'public.advance_payments'::regclass
    AND attname = 'status' AND NOT attisdropped;

  FOR status_constraint IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.advance_payments'::regclass
      AND contype = 'c'
      AND conkey = ARRAY[status_column]::smallint[]
  LOOP
    EXECUTE format('ALTER TABLE public.advance_payments DROP CONSTRAINT %I', status_constraint.conname);
  END LOOP;

  ALTER TABLE public.advance_payments
    ADD CONSTRAINT advance_payments_status_check
    CHECK (status IN (
      'Not Generated', 'Generated', 'Approved', 'Paid', 'Bank File Generated',
      'Regeneration Needed', 'Sent to Finance'
    ));
END $$;

COMMIT;

-- Verify the installed rule.
SELECT conname, pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE conrelid = 'public.advance_payments'::regclass
  AND conname = 'advance_payments_status_check';
