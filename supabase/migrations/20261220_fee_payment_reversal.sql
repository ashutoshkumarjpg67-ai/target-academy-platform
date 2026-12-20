-- v99: reverse ONE wrong fee payment (ledger entry) atomically.
-- Mirrors ta_record_fee_payment guards: staff only, admin or teacher of
-- the class, row lock, tacc.fee_rpc flag for the balance guard trigger,
-- audit log entry. The payment row is deleted and paid_amount/status
-- recomputed in the same transaction.
CREATE OR REPLACE FUNCTION public.ta_reverse_fee_payment(p_payment_id bigint, p_reason text)
RETURNS TABLE(paid_amount numeric, reversed_amount numeric)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE f public.fee_records; p public.fee_payments; total numeric; prior_flag text;
BEGIN
  IF NOT public.is_staff() OR p_payment_id IS NULL OR coalesce(btrim(p_reason), '') = '' THEN
    RAISE EXCEPTION 'Staff login and a reason are required';
  END IF;
  SELECT * INTO p FROM public.fee_payments WHERE id = p_payment_id FOR UPDATE;
  IF p.id IS NULL THEN RAISE EXCEPTION 'Payment not found'; END IF;
  SELECT * INTO f FROM public.fee_records WHERE id = p.fee_record_id FOR UPDATE;
  IF f.id IS NULL OR f.deleted_at IS NOT NULL
     OR NOT coalesce(public.my_role() = 'admin' OR public.teacher_teaches_class(auth.uid(), f.class_id), false) THEN
    RAISE EXCEPTION 'Not allowed for this fee record';
  END IF;
  DELETE FROM public.fee_payments WHERE id = p.id;
  prior_flag := current_setting('tacc.fee_rpc', true);
  PERFORM set_config('tacc.fee_rpc', 'on', true);
  UPDATE public.fee_records fr
     SET paid_amount = greatest(0, fr.paid_amount - p.amount),
         status = CASE WHEN greatest(0, fr.paid_amount - p.amount) >= fr.amount THEN 'paid'
                       WHEN greatest(0, fr.paid_amount - p.amount) > 0 THEN 'partial'
                       ELSE 'unpaid' END,
         updated_at = clock_timestamp()
   WHERE fr.id = f.id RETURNING fr.paid_amount INTO total;
  PERFORM set_config('tacc.fee_rpc', coalesce(prior_flag, ''), true);
  INSERT INTO public.audit_logs(actor_id, action, entity, entity_id, meta)
  VALUES (auth.uid(), 'fee_payment_reversed', 'fee_records', f.id::text,
          jsonb_build_object('amount', p.amount, 'paid_amount', total,
                             'student_id', f.student_id, 'payment_id', p.id,
                             'reason', btrim(p_reason)));
  RETURN QUERY SELECT total, p.amount;
END;
$$;
REVOKE ALL ON FUNCTION public.ta_reverse_fee_payment(bigint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ta_reverse_fee_payment(bigint, text) TO authenticated;
