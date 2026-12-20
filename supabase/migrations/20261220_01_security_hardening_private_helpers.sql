-- 1. Create non-exposed private schema for internal helpers & backup tables
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

-- 2. Move one-off backup tables out of exposed public schema (preserving all rows safely)
ALTER TABLE IF EXISTS public.ta_backup_stale_attempts_20261220 SET SCHEMA private;
ALTER TABLE IF EXISTS public.ta_backup_stale_responses_20261220 SET SCHEMA private;
ALTER TABLE IF EXISTS public.ta_backup_second_correct_20261220 SET SCHEMA private;
ALTER TABLE IF EXISTS public.ta_backup_qa_content_20261220 SET SCHEMA private;
ALTER TABLE IF EXISTS public.ta_backup_qa_testq_20261220 SET SCHEMA private;
REVOKE ALL ON ALL TABLES IN SCHEMA private FROM PUBLIC, anon, authenticated;

-- 3. Lock down push_config (contains VAPID private key; service_role only)
REVOKE ALL ON TABLE public.push_config FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS ta_active_account ON public.push_config;

-- 4. Defense-in-depth SSRF protection on push_subscriptions.endpoint
ALTER TABLE public.push_subscriptions
  DROP CONSTRAINT IF EXISTS push_subscriptions_endpoint_https_chk;
ALTER TABLE public.push_subscriptions
  ADD CONSTRAINT push_subscriptions_endpoint_https_chk
  CHECK (
    endpoint ~* '^https://(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|push\.services\.mozilla\.com|[a-z0-9-]+\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com|[a-z0-9-]+\.push\.samsungosp\.com|[a-z0-9-]+\.webpush\.opera\.com)/'
  );

-- 5. Revoke direct RPC execution on SECURITY DEFINER trigger functions
REVOKE EXECUTE ON FUNCTION public.ta_guard_attempt_start() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.ta_guard_doubt() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.ta_guard_homework() FROM PUBLIC, anon, authenticated;

-- 6. Create internal helper functions in non-exposed private schema
CREATE OR REPLACE FUNCTION private.ta_account_active()
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = (SELECT auth.uid()) AND is_active IS TRUE
  );
$$;

CREATE OR REPLACE FUNCTION private.my_role()
RETURNS public.user_role
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT role FROM public.profiles
  WHERE id = (SELECT auth.uid()) AND is_active IS TRUE;
$$;

CREATE OR REPLACE FUNCTION private.is_staff()
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(private.my_role() IN ('admin'::public.user_role, 'teacher'::public.user_role), false);
$$;

CREATE OR REPLACE FUNCTION private.enrolled_in(p_class_id bigint)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.ta_account_active()
    AND (
      private.is_staff()
      OR EXISTS (
        SELECT 1 FROM public.enrollments
        WHERE user_id = (SELECT auth.uid()) AND class_id = p_class_id
      )
    );
$$;

CREATE OR REPLACE FUNCTION private.teacher_teaches_class(p_teacher uuid, p_class bigint)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.timetable_entries WHERE teacher_id = p_teacher AND class_id = p_class)
      OR EXISTS (SELECT 1 FROM public.notes             WHERE teacher_id = p_teacher AND class_id = p_class)
      OR EXISTS (SELECT 1 FROM public.materials         WHERE teacher_id = p_teacher AND class_id = p_class)
      OR EXISTS (SELECT 1 FROM public.tests             WHERE teacher_id = p_teacher AND class_id = p_class)
      OR EXISTS (SELECT 1 FROM public.assignments       WHERE teacher_id = p_teacher AND class_id = p_class);
$$;

CREATE OR REPLACE FUNCTION private.ta_require_answer_window(p_attempt_id bigint, p_question_id bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE a public.test_attempts; t public.tests; ts timestamptz;
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtextextended('ta-answer:' || p_attempt_id::text, 0)) THEN
    RAISE EXCEPTION 'Test is saving; retry';
  END IF;
  SELECT * INTO STRICT a FROM public.test_attempts WHERE id = p_attempt_id AND student_id = (SELECT auth.uid());
  SELECT * INTO STRICT t FROM public.tests WHERE id = a.test_id;
  ts := clock_timestamp();
  IF a.status <> 'in_progress' OR t.status <> 'published' OR t.starts_at > ts
     OR public.ta_attempt_deadline(a.started_at, t.duration_minutes, t.ends_at) <= ts
     OR NOT (private.is_staff() OR private.enrolled_in(t.class_id)) THEN
    RAISE EXCEPTION 'Test is not accepting answers';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.test_questions tq WHERE tq.test_id = t.id AND tq.question_id = p_question_id) THEN
    RAISE EXCEPTION 'Question is not in this test';
  END IF;
END;
$$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA private FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.ta_account_active() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.my_role() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.is_staff() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.enrolled_in(bigint) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.teacher_teaches_class(uuid, bigint) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.ta_require_answer_window(bigint, bigint) TO authenticated, service_role;

-- 7. Switch SECURITY INVOKER functions to private helpers
CREATE OR REPLACE FUNCTION public.ta_guard_response()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;
  PERFORM private.ta_require_answer_window(NEW.attempt_id, NEW.question_id);
  IF TG_OP = 'UPDATE' THEN
    IF (NEW.attempt_id, NEW.question_id) IS DISTINCT FROM (OLD.attempt_id, OLD.question_id) THEN
      RAISE EXCEPTION 'Cannot move an answer';
    END IF;
  END IF;
  NEW.answered_at := clock_timestamp();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.ta_fee_summary(p_month text)
RETURNS TABLE(paid numeric, due numeric, month_paid numeric, record_count bigint, unpaid_count bigint, partial_count bigint, paid_count bigint)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT coalesce(sum(r.paid_amount), 0),
         coalesce(sum(greatest(r.amount - r.paid_amount, 0)), 0),
         coalesce(sum(r.paid_amount) FILTER (WHERE r.period = p_month), 0),
         count(*),
         count(*) FILTER (WHERE r.status = 'unpaid'),
         count(*) FILTER (WHERE r.status = 'partial'),
         count(*) FILTER (WHERE r.status = 'paid')
  FROM public.fee_records r
  WHERE r.deleted_at IS NULL AND private.is_staff();
$$;

CREATE OR REPLACE FUNCTION public.ta_fee_page(
  p_class bigint, p_status text, p_search text, p_offset integer, p_size integer, p_with_ledger boolean DEFAULT true
)
RETURNS TABLE(id bigint, student_id uuid, class_id bigint, fee_type text, period text, amount numeric, paid_amount numeric, status text, due_date date, student_name text, student_phone text, ledger jsonb)
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT f.id, f.student_id, f.class_id, f.fee_type, f.period, f.amount, f.paid_amount, f.status, f.due_date, sp.full_name, sp.phone,
         CASE WHEN p_with_ledger THEN coalesce(
           (SELECT jsonb_agg(jsonb_build_object('id', p.id, 'amount', p.amount, 'note', p.note, 'created_at', p.created_at, 'collector', cp.full_name) ORDER BY p.created_at, p.id)
            FROM public.fee_payments p LEFT JOIN public.profiles cp ON cp.id = p.received_by
            WHERE p.fee_record_id = f.id),
           '[]'::jsonb
         ) ELSE '[]'::jsonb END
  FROM public.fee_records f
  LEFT JOIN public.profiles sp ON sp.id = f.student_id
  LEFT JOIN public.classes c ON c.id = f.class_id
  WHERE private.is_staff() AND f.deleted_at IS NULL
    AND (p_class IS NULL OR f.class_id = p_class)
    AND (p_status = 'all' OR f.status = CASE WHEN p_status = 'pending' THEN 'unpaid' ELSE p_status END)
    AND strpos(lower(concat_ws(' ', sp.full_name, f.period, f.fee_type, c.name)), lower(coalesce(p_search, ''))) > 0
  ORDER BY f.created_at DESC, f.id DESC
  OFFSET greatest(0, p_offset) LIMIT least(100, greatest(1, p_size));
$$;

CREATE OR REPLACE FUNCTION public.ta_fee_filtered_count(p_class bigint, p_status text, p_search text)
RETURNS bigint
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT count(*)
  FROM public.fee_records f
  LEFT JOIN public.profiles sp ON sp.id = f.student_id
  LEFT JOIN public.classes c ON c.id = f.class_id
  WHERE private.is_staff() AND f.deleted_at IS NULL
    AND (p_class IS NULL OR f.class_id = p_class)
    AND (p_status = 'all' OR f.status = CASE WHEN p_status = 'pending' THEN 'unpaid' ELSE p_status END)
    AND strpos(lower(concat_ws(' ', sp.full_name, f.period, f.fee_type, c.name)), lower(coalesce(p_search, ''))) > 0;
$$;

REVOKE EXECUTE ON FUNCTION public.ta_require_answer_window(bigint, bigint) FROM PUBLIC, anon, authenticated;
