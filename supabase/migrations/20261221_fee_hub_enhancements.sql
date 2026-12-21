-- Target Academy — Fee Hub v116 Database Enhancements (Idempotent, Non-Destructive)
-- NOTE: Requires explicit owner approval before applying to production Supabase.
-- Frontend (v116) is 100% backward-compatible both before and after this migration.
--
-- 1. Partial unique index on fee_records (WHERE deleted_at IS NULL) so soft-deleted
--    records never permanently block recreating a fee for the same student & period.
-- 2. Optional p_note parameter on ta_record_fee_payment (DEFAULT 'Cash') to store
--    payment mode (Cash/UPI/Bank/Cheque) & remarks atomically while keeping 3-arg
--    backward compatibility for cached clients.
-- 3. Optional p_class filter + accurate IST actual-collection month_paid on
--    ta_fee_summary (counts real fee_payments received in that IST month across
--    monthly, admission, exam, yearly, and arrears payments).

BEGIN;

-- 1. Replace full unique constraint with partial unique index for active rows only
ALTER TABLE public.fee_records
  DROP CONSTRAINT IF EXISTS fee_records_student_id_fee_type_period_key;

CREATE UNIQUE INDEX IF NOT EXISTS idx_fee_records_active_unique
  ON public.fee_records (student_id, fee_type, period)
  WHERE deleted_at IS NULL;

-- Index for fast IST monthly collection aggregation
CREATE INDEX IF NOT EXISTS idx_fee_payments_created_at
  ON public.fee_payments (created_at DESC);

-- 2. Upgrade ta_record_fee_payment with optional p_note (mode + remark)
DROP FUNCTION IF EXISTS public.ta_record_fee_payment(bigint, numeric, uuid);

CREATE OR REPLACE FUNCTION public.ta_record_fee_payment(
  p_fee_id bigint,
  p_amount numeric,
  p_request uuid,
  p_note text DEFAULT 'Cash'
)
RETURNS TABLE(paid_amount numeric, receipt_number bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  f public.fee_records;
  p public.fee_payments;
  total numeric;
  receipt bigint;
  prior_flag text;
  clean_note text;
BEGIN
  IF NOT private.is_staff()
     OR p_request IS NULL
     OR NOT coalesce(p_amount > 0 AND p_amount < 'Infinity'::numeric, false) THEN
    RAISE EXCEPTION 'Valid payment and staff login required';
  END IF;

  SELECT * INTO f FROM public.fee_records WHERE id = p_fee_id FOR UPDATE;
  IF f.id IS NULL OR f.deleted_at IS NOT NULL
     OR NOT coalesce(private.my_role() = 'admin' OR private.teacher_teaches_class(auth.uid(), f.class_id), false) THEN
    RAISE EXCEPTION 'Fee record not available';
  END IF;

  SELECT * INTO p FROM public.fee_payments WHERE ta_request_id = p_request;
  IF FOUND THEN
    IF (p.fee_record_id, p.received_by, p.amount) IS DISTINCT FROM (p_fee_id, auth.uid(), p_amount) THEN
      RAISE EXCEPTION 'Payment request already used';
    END IF;
    RETURN QUERY SELECT f.paid_amount, p.id;
    RETURN;
  END IF;

  IF p_amount > f.amount - f.paid_amount THEN
    RAISE EXCEPTION 'Payment exceeds the remaining balance';
  END IF;

  clean_note := coalesce(nullif(left(btrim(p_note), 160), ''), 'Cash');

  INSERT INTO public.fee_payments(fee_record_id, student_id, amount, received_by, note, ta_request_id)
  VALUES (f.id, f.student_id, p_amount, auth.uid(), clean_note, p_request)
  RETURNING id INTO receipt;

  prior_flag := current_setting('tacc.fee_rpc', true);
  PERFORM set_config('tacc.fee_rpc', 'on', true);
  UPDATE public.fee_records fr
     SET paid_amount = fr.paid_amount + p_amount,
         status = CASE WHEN fr.paid_amount + p_amount >= fr.amount THEN 'paid' ELSE 'partial' END,
         updated_at = clock_timestamp()
   WHERE fr.id = f.id
   RETURNING fr.paid_amount INTO total;
  PERFORM set_config('tacc.fee_rpc', coalesce(prior_flag, ''), true);

  INSERT INTO public.audit_logs(actor_id, action, entity, entity_id, meta)
  VALUES (
    auth.uid(),
    'fee_payment_recorded',
    'fee_records',
    f.id::text,
    jsonb_build_object(
      'amount', p_amount,
      'paid_amount', total,
      'student_id', f.student_id,
      'receipt_number', receipt,
      'note', clean_note
    )
  );

  RETURN QUERY SELECT total, receipt;
END;
$function$;

REVOKE ALL ON FUNCTION public.ta_record_fee_payment(bigint, numeric, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ta_record_fee_payment(bigint, numeric, uuid, text) TO authenticated;

-- 3. Upgrade ta_fee_summary with optional p_class filter + accurate IST monthly collection
DROP FUNCTION IF EXISTS public.ta_fee_summary(text);

CREATE OR REPLACE FUNCTION public.ta_fee_summary(
  p_month text,
  p_class bigint DEFAULT NULL
)
RETURNS TABLE(
  paid numeric,
  due numeric,
  month_paid numeric,
  record_count bigint,
  unpaid_count bigint,
  partial_count bigint,
  paid_count bigint
)
LANGUAGE sql
STABLE
SET search_path TO ''
AS $function$
  SELECT
    coalesce(sum(r.paid_amount), 0) AS paid,
    coalesce(sum(greatest(r.amount - r.paid_amount, 0)), 0) AS due,
    coalesce((
      SELECT sum(fp.amount)
      FROM public.fee_payments fp
      JOIN public.fee_records fr ON fr.id = fp.fee_record_id
      WHERE private.is_staff()
        AND fr.deleted_at IS NULL
        AND (p_class IS NULL OR fr.class_id = p_class)
        AND to_char(fp.created_at AT TIME ZONE 'Asia/Kolkata', 'Mon YYYY') = p_month
    ), 0) AS month_paid,
    count(*) AS record_count,
    count(*) FILTER (WHERE r.status = 'unpaid') AS unpaid_count,
    count(*) FILTER (WHERE r.status = 'partial') AS partial_count,
    count(*) FILTER (WHERE r.status = 'paid') AS paid_count
  FROM public.fee_records r
  WHERE r.deleted_at IS NULL
    AND private.is_staff()
    AND (p_class IS NULL OR r.class_id = p_class);
$function$;

REVOKE ALL ON FUNCTION public.ta_fee_summary(text, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.ta_fee_summary(text, bigint) TO authenticated;

COMMIT;
