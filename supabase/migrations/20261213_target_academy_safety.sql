-- Apply as the database owner. This does not change Supabase Auth signup settings.
BEGIN;

-- C2: retain teacher grading and correction-request resubmission. Drop legacy broad policy.
DROP POLICY IF EXISTS submissions_own ON public.submissions;
DROP POLICY IF EXISTS submissions_student_select ON public.submissions;
CREATE POLICY submissions_student_select ON public.submissions FOR SELECT TO authenticated USING (student_id = (select auth.uid()));
DROP POLICY IF EXISTS submissions_student_insert ON public.submissions;
CREATE POLICY submissions_student_insert ON public.submissions FOR INSERT TO authenticated
WITH CHECK (student_id = (select auth.uid()) AND marks IS NULL AND feedback IS NULL AND status = 'submitted'
  AND EXISTS (SELECT 1 FROM public.assignments a WHERE a.id = assignment_id AND public.enrolled_in(a.class_id)));
DROP POLICY IF EXISTS submissions_student_update ON public.submissions;
CREATE POLICY submissions_student_update ON public.submissions FOR UPDATE TO authenticated
USING (student_id = (select auth.uid()) AND status IN ('submitted','correction_requested'))
WITH CHECK (student_id = (select auth.uid()) AND status IN ('submitted','correction_requested'));

-- C2: row policies separately grant staff writes; only instructors can change grading fields.
CREATE OR REPLACE FUNCTION public.ta_guard_homework() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR public.is_staff() THEN RETURN NEW; END IF;
  IF (NEW.id,NEW.student_id,NEW.assignment_id,NEW.marks,NEW.feedback) IS DISTINCT FROM
     (OLD.id,OLD.student_id,OLD.assignment_id,OLD.marks,OLD.feedback)
     OR OLD.status NOT IN ('submitted','correction_requested') OR NEW.status <> 'submitted' THEN
    RAISE EXCEPTION 'Only submission text and files can be resubmitted';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS ta_guard_homework ON public.submissions;
CREATE TRIGGER ta_guard_homework BEFORE UPDATE ON public.submissions FOR EACH ROW EXECUTE FUNCTION public.ta_guard_homework();

-- L1: a student cannot insert a pre-answered doubt or change the server/staff answer fields.
DROP POLICY IF EXISTS doubts_insert ON public.doubts;
CREATE POLICY doubts_insert ON public.doubts FOR INSERT TO authenticated WITH CHECK (
 student_id = (select auth.uid()) AND status = 'open' AND answer_text IS NULL AND answered_by IS NULL
 AND answered_at IS NULL AND ai_answer IS NULL AND ai_answered_at IS NULL);
DROP POLICY IF EXISTS doubts_staff_answer ON public.doubts;
CREATE POLICY doubts_staff_answer ON public.doubts FOR UPDATE TO authenticated
USING (public.is_staff() OR student_id = (select auth.uid()))
WITH CHECK (public.is_staff() OR student_id = (select auth.uid()));
CREATE OR REPLACE FUNCTION public.ta_guard_doubt() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR public.is_staff() THEN RETURN NEW; END IF;
  IF (to_jsonb(NEW) - 'question_text' - 'status') IS DISTINCT FROM (to_jsonb(OLD) - 'question_text' - 'status')
     OR (NEW.status IS DISTINCT FROM OLD.status AND NEW.status <> 'closed') THEN
    RAISE EXCEPTION 'Only the question can be edited or closed';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS ta_guard_doubt ON public.doubts;
CREATE TRIGGER ta_guard_doubt BEFORE UPDATE ON public.doubts FOR EACH ROW EXECUTE FUNCTION public.ta_guard_doubt();

-- C3/M5: one authoritative deadline, matching the existing unlimited-duration conventions.
CREATE OR REPLACE FUNCTION public.ta_attempt_deadline(p_started timestamptz, p_minutes int, p_ends timestamptz)
RETURNS timestamptz LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
 SELECT least(p_ends, CASE WHEN p_minutes > 0 AND p_minutes < 10000 THEN p_started + make_interval(mins => p_minutes) END);
$$;

-- H6: class archive marker used by the app and test start gate. Existing results stay linked.
ALTER TABLE public.classes ADD COLUMN IF NOT EXISTS archived_at timestamptz;

-- C3: no client-supplied start time/score; count and serialize attempts at the source.
CREATE OR REPLACE FUNCTION public.ta_guard_attempt_start() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE t public.tests; n int; ts timestamptz;
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF NEW.student_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Not your attempt'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.test_id::text || ':' || NEW.student_id::text, 0));
  SELECT * INTO STRICT t FROM public.tests WHERE id = NEW.test_id;
  ts := clock_timestamp();
  IF t.status <> 'published' OR NOT (public.is_staff() OR public.enrolled_in(t.class_id))
     OR t.starts_at > ts OR t.ends_at <= ts
     OR EXISTS (SELECT 1 FROM public.classes c WHERE c.id=t.class_id AND c.archived_at IS NOT NULL) THEN RAISE EXCEPTION 'Test is not open'; END IF;
  SELECT count(*) INTO n FROM public.test_attempts a WHERE a.test_id=t.id AND a.student_id=NEW.student_id;
  IF t.max_attempts > 0 AND n >= t.max_attempts THEN RAISE EXCEPTION 'No attempts remaining'; END IF;
  IF EXISTS (SELECT 1 FROM public.test_attempts a WHERE a.test_id=t.id AND a.student_id=NEW.student_id AND a.status='in_progress') THEN
    RAISE EXCEPTION 'Resume or submit the existing attempt';
  END IF;
  NEW.started_at := ts;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS ta_guard_attempt_start ON public.test_attempts;
CREATE TRIGGER ta_guard_attempt_start BEFORE INSERT ON public.test_attempts FOR EACH ROW EXECUTE FUNCTION public.ta_guard_attempt_start();
DROP POLICY IF EXISTS attempts_own_insert ON public.test_attempts;
CREATE POLICY attempts_own_insert ON public.test_attempts FOR INSERT TO authenticated
WITH CHECK (student_id=(select auth.uid()) AND status='in_progress' AND submitted_at IS NULL
 AND score IS NULL AND max_score IS NULL AND percent IS NULL AND passed IS NULL AND time_taken_seconds IS NULL);

-- C3: students may save/clear answers within the time window, but cannot write scoring fields or delete rows.
-- Clearing a choice before the cutoff remains allowed as part of normal test-taking.
DROP POLICY IF EXISTS responses_via_attempt ON public.attempt_responses;
DROP POLICY IF EXISTS ta_responses_read ON public.attempt_responses;
CREATE POLICY ta_responses_read ON public.attempt_responses FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.test_attempts a WHERE a.id=attempt_id AND (a.student_id=(select auth.uid()) OR public.is_staff())));
DROP POLICY IF EXISTS ta_responses_insert ON public.attempt_responses;
CREATE POLICY ta_responses_insert ON public.attempt_responses FOR INSERT TO authenticated
WITH CHECK (EXISTS (SELECT 1 FROM public.test_attempts a WHERE a.id=attempt_id AND a.student_id=(select auth.uid()) AND a.status='in_progress'));
DROP POLICY IF EXISTS ta_responses_update ON public.attempt_responses;
CREATE POLICY ta_responses_update ON public.attempt_responses FOR UPDATE TO authenticated
USING (EXISTS (SELECT 1 FROM public.test_attempts a WHERE a.id=attempt_id AND a.student_id=(select auth.uid()) AND a.status='in_progress'))
WITH CHECK (EXISTS (SELECT 1 FROM public.test_attempts a WHERE a.id=attempt_id AND a.student_id=(select auth.uid()) AND a.status='in_progress'));
REVOKE DELETE, INSERT, UPDATE ON public.attempt_responses FROM PUBLIC, anon, authenticated;
GRANT INSERT (attempt_id,question_id,answer,marked_for_review,answered_at),
 UPDATE (attempt_id,question_id,answer,marked_for_review,answered_at) ON public.attempt_responses TO authenticated;

-- C3: serialize answer writes with submission, and pin a practice answer after feedback is released.
ALTER TABLE public.attempt_responses ADD COLUMN IF NOT EXISTS ta_feedback_revealed boolean NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION public.ta_guard_response() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF current_user NOT IN ('authenticated','anon') THEN RETURN NEW; END IF;
  -- The lock is taken by the definer helper so students need no attempt UPDATE grants.
  PERFORM public.ta_require_answer_window(NEW.attempt_id,NEW.question_id);
  IF TG_OP='UPDATE' THEN
    IF (NEW.attempt_id,NEW.question_id) IS DISTINCT FROM (OLD.attempt_id,OLD.question_id) THEN RAISE EXCEPTION 'Cannot move an answer'; END IF;
    IF OLD.ta_feedback_revealed AND NEW.answer IS DISTINCT FROM OLD.answer THEN RAISE EXCEPTION 'Answer is locked after feedback'; END IF;
  END IF;
  NEW.answered_at := clock_timestamp();
  RETURN NEW;
END;
$$;
CREATE OR REPLACE FUNCTION public.ta_require_answer_window(p_attempt_id bigint,p_question_id bigint) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE a public.test_attempts; t public.tests; ts timestamptz;
BEGIN
  -- Same order as submit/reveal. A try-lock avoids row/advisory lock inversion on UPSERT.
  IF NOT pg_try_advisory_xact_lock(hashtextextended('ta-answer:' || p_attempt_id::text, 0)) THEN RAISE EXCEPTION 'Test is saving; retry'; END IF;
  SELECT * INTO STRICT a FROM public.test_attempts WHERE id=p_attempt_id AND student_id=auth.uid();
  SELECT * INTO STRICT t FROM public.tests WHERE id=a.test_id;
  ts := clock_timestamp();
  IF a.status <> 'in_progress' OR t.status <> 'published' OR t.starts_at > ts
     OR public.ta_attempt_deadline(a.started_at,t.duration_minutes,t.ends_at) <= ts
     OR NOT (public.is_staff() OR public.enrolled_in(t.class_id)) THEN RAISE EXCEPTION 'Test is not accepting answers'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.test_questions tq WHERE tq.test_id=t.id AND tq.question_id=p_question_id)
    THEN RAISE EXCEPTION 'Question is not in this test'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.ta_require_answer_window(bigint,bigint) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ta_require_answer_window(bigint,bigint) TO authenticated;
DROP TRIGGER IF EXISTS ta_guard_response ON public.attempt_responses;
CREATE TRIGGER ta_guard_response BEFORE INSERT OR UPDATE ON public.attempt_responses FOR EACH ROW EXECUTE FUNCTION public.ta_guard_response();

-- M5/L2: remove the unused view that bypassed table access checks.
DROP VIEW IF EXISTS public.questions_student;

-- L4: explicit matching layout, with a one-time backfill limited to the old generated format.
ALTER TABLE public.questions ADD COLUMN IF NOT EXISTS ta_match_layout boolean;
UPDATE public.questions SET ta_match_layout = (qtype = 'mcq_single' AND question_text ~ '^Match the following.*[“"].*[”"].*matches with:? *$')
 WHERE ta_match_layout IS NULL;
ALTER TABLE public.questions ALTER COLUMN ta_match_layout SET DEFAULT false, ALTER COLUMN ta_match_layout SET NOT NULL;

-- M5: paper requires a currently open attempt for enrolled learners. Keep the old return shape for cached clients.

-- Paper gate, original API and version with an explicit layout field
create or replace function public.get_test_questions(p_test_id bigint)
returns table (
  question_id bigint, qtype text, question_text text, image_path text,
  options jsonb, marks numeric, sort_order int
)
language plpgsql security definer set search_path = public
as $$
declare v_test public.tests; ts timestamptz := statement_timestamp();
begin
  select * into v_test from public.tests where id = p_test_id;
  if v_test is null then raise exception 'test not found'; end if;
  if not public.is_staff() then
    if v_test.status <> 'published' then raise exception 'test not available'; end if;
    if not public.enrolled_in(v_test.class_id) then raise exception 'not enrolled'; end if;
    if v_test.starts_at > ts or v_test.ends_at <= ts or not exists (
      select 1 from public.test_attempts a where a.test_id = v_test.id and a.student_id = auth.uid()
      and a.status = 'in_progress' and coalesce(public.ta_attempt_deadline(a.started_at,v_test.duration_minutes,v_test.ends_at), 'infinity') > ts
    ) then raise exception 'No open attempt'; end if;
  end if;
  return query
    select q.id, q.qtype, q.question_text, q.image_path, q.options,
           coalesce(tq.marks, q.marks), tq.sort_order
    from public.test_questions tq
    join public.questions q on q.id = tq.question_id
    where tq.test_id = p_test_id
    order by case when v_test.shuffle_questions then random() else tq.sort_order end;
end;
$$;

create or replace function public.get_test_questions_v2(p_test_id bigint)
returns table (
  question_id bigint, qtype text, question_text text, image_path text,
  options jsonb, marks numeric, sort_order int, ta_match_layout boolean
)
language plpgsql security definer set search_path = public
as $$
declare v_test public.tests; ts timestamptz := statement_timestamp();
begin
  select * into v_test from public.tests where id = p_test_id;
  if v_test is null then raise exception 'test not found'; end if;
  if not public.is_staff() then
    if v_test.status <> 'published' then raise exception 'test not available'; end if;
    if not public.enrolled_in(v_test.class_id) then raise exception 'not enrolled'; end if;
    if v_test.starts_at > ts or v_test.ends_at <= ts or not exists (
      select 1 from public.test_attempts a where a.test_id = v_test.id and a.student_id = auth.uid()
      and a.status = 'in_progress' and coalesce(public.ta_attempt_deadline(a.started_at,v_test.duration_minutes,v_test.ends_at), 'infinity') > ts
    ) then raise exception 'No open attempt'; end if;
  end if;
  return query
    select q.id, q.qtype, q.question_text, q.image_path, q.options,
           coalesce(tq.marks, q.marks), tq.sort_order, q.ta_match_layout
    from public.test_questions tq
    join public.questions q on q.id = tq.question_id
    where tq.test_id = p_test_id
    order by case when v_test.shuffle_questions then random() else tq.sort_order end;
end;
$$;

-- C3: only the saved answer in an open practice attempt can reveal feedback
create or replace function public.reveal_answer(p_attempt_id bigint, p_question_id bigint)
returns table (correct_answer jsonb, explanation text, is_correct boolean)
language plpgsql security definer set search_path = public
as $$
declare v_attempt public.test_attempts; v_q public.questions; v_ans jsonb; v_ready boolean;
begin
  perform public.ta_require_answer_window(p_attempt_id,p_question_id);
  select * into v_attempt from public.test_attempts where id = p_attempt_id;
  if v_attempt is null then raise exception 'attempt not found'; end if;
  if v_attempt.student_id <> auth.uid() and not public.is_staff() then
    raise exception 'not your attempt';
  end if;
  select t.instant_feedback into v_ready from public.tests t where t.id=v_attempt.test_id;
  if not coalesce(v_ready,false) then raise exception 'Practice only'; end if;
  update public.attempt_responses ar set ta_feedback_revealed=true
    where ar.attempt_id=p_attempt_id and ar.question_id=p_question_id and ar.answer IS NOT NULL AND ar.answer <> 'null'::jsonb
    returning ar.answer into v_ans;
  if v_ans is null then raise exception 'answer first'; end if;
  select * into v_q from public.questions where id = p_question_id;
  if v_q is null then raise exception 'question not found'; end if;
  return query select v_q.correct_answer, v_q.explanation,
    case
      when v_q.qtype in ('mcq_single','true_false')
        then (v_q.correct_answer ->> 0) = (v_ans ->> 0)
      else null
    end;
end;
$$;

-- C3/M3: staff-protected scoring, frozen deadlines and normalized answers
create or replace function public.submit_attempt(p_attempt_id bigint)
returns public.test_attempts
language plpgsql security definer set search_path = public
as $$
declare
  v_attempt public.test_attempts;
  v_test public.tests;
  v_score numeric := 0;
  v_max numeric := 0;
  r record;
  ts timestamptz;
  deadline timestamptz;
  v_correct boolean;
begin
  perform pg_advisory_xact_lock(hashtextextended('ta-answer:' || p_attempt_id::text, 0));
  select * into v_attempt from public.test_attempts where id = p_attempt_id for update;
  if v_attempt is null then raise exception 'attempt not found'; end if;
  if v_attempt.student_id is distinct from auth.uid() then raise exception 'not your attempt'; end if;
  if v_attempt.status <> 'in_progress' then raise exception 'already submitted'; end if;

  select * into v_test from public.tests where id = v_attempt.test_id;

  if not (public.is_staff() or public.enrolled_in(v_test.class_id)) then raise exception 'Not enrolled'; end if;
  ts := clock_timestamp();
  deadline := public.ta_attempt_deadline(v_attempt.started_at,v_test.duration_minutes,v_test.ends_at);
  -- A delayed submit can finalize the already frozen answers, never extend their write window.
  if v_test.starts_at > ts then raise exception 'Test has not started'; end if;
  for r in
    select q.id as qid, q.qtype, q.correct_answer,
           coalesce(tq.marks, q.marks) as qmarks,
           ar.answer
    from public.test_questions tq
    join public.questions q on q.id = tq.question_id
    left join public.attempt_responses ar
      on ar.attempt_id = p_attempt_id and ar.question_id = q.id
    where tq.test_id = v_attempt.test_id
  loop
    v_max := v_max + r.qmarks;
    if r.answer is not null and r.answer <> 'null'::jsonb and r.qtype in ('mcq_single','true_false','fill_blank','mcq_multi') then
      v_correct := CASE
       WHEN r.qtype = 'fill_blank' THEN EXISTS (
        SELECT 1 FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(r.correct_answer)='array' THEN r.correct_answer ELSE jsonb_build_array(r.correct_answer) END) AS k(val)
        WHERE lower(btrim(k.val)) = lower(btrim(CASE WHEN jsonb_typeof(r.answer)='array' THEN r.answer->>0 ELSE r.answer#>>'{}' END)))
       WHEN r.qtype = 'mcq_multi' AND jsonb_typeof(r.answer)='array' AND jsonb_typeof(r.correct_answer)='array' THEN
        (SELECT array_agg(v ORDER BY v) FROM jsonb_array_elements_text(r.answer) AS x(v)) =
        (SELECT array_agg(v ORDER BY v) FROM jsonb_array_elements_text(r.correct_answer) AS x(v))
       ELSE r.answer = r.correct_answer END;
      if v_correct then
        update public.attempt_responses
          set is_correct = true, marks_awarded = r.qmarks
          where attempt_id = p_attempt_id and question_id = r.qid;
        v_score := v_score + r.qmarks;
      else
        update public.attempt_responses
          set is_correct = false, marks_awarded = -v_test.negative_marking
          where attempt_id = p_attempt_id and question_id = r.qid;
        v_score := v_score - v_test.negative_marking;
      end if;
    end if;
    -- Text responses are left for staff grading.
  end loop;

  update public.test_attempts
    set status = case when ts >= deadline then 'auto_submitted' else 'submitted' end,
        submitted_at = ts,
        score = greatest(v_score, 0),
        max_score = v_max,
        percent = case when v_max > 0 then round((greatest(v_score,0) / v_max) * 100, 2) else 0 end,
        passed = case when v_max > 0 then (greatest(v_score,0) / v_max) * 100 >= v_test.passing_percent else false end,
        time_taken_seconds = greatest(0, extract(epoch from (least(ts,deadline) - v_attempt.started_at)))::int
    where id = p_attempt_id
    returning * into v_attempt;
  return v_attempt;
end;
$$;

-- C3: review only this attempt’s test and respect release rules during live testing
create or replace function public.get_attempt_review(p_attempt_id bigint)
returns table (
  question_id bigint, qtype text, question_text text, options jsonb,
  correct_answer jsonb, explanation text, my_answer jsonb,
  is_correct boolean, marks_awarded numeric, q_marks numeric
)
language plpgsql security definer set search_path = public
as $$
declare v_attempt public.test_attempts; v_test public.tests;
begin
  select * into v_attempt from public.test_attempts where id = p_attempt_id;
  if v_attempt is null then raise exception 'attempt not found'; end if;
  if v_attempt.student_id <> auth.uid() and not public.is_staff() then
    raise exception 'not your attempt';
  end if;
  if v_attempt.status = 'in_progress' then raise exception 'test still running'; end if;
  select * into v_test from public.tests where id = v_attempt.test_id;
  if not public.is_staff() then
    if v_test.instant_feedback IS NOT TRUE AND
      (EXISTS (SELECT 1 FROM public.test_attempts active WHERE active.test_id=v_test.id AND active.student_id=auth.uid() AND active.status='in_progress' AND coalesce(public.ta_attempt_deadline(active.started_at,v_test.duration_minutes,v_test.ends_at),'infinity') > now())
      OR ((v_test.ends_at IS NOT NULL AND now() < v_test.ends_at) OR (v_test.ends_at IS NULL AND (v_test.max_attempts <= 0 OR (SELECT count(*) FROM public.test_attempts used WHERE used.test_id=v_test.id AND used.student_id=auth.uid()) < v_test.max_attempts))))
    THEN raise exception 'result not released yet'; END IF;
    if v_test.result_release = 'manual' and not v_test.results_released then
      raise exception 'result not released yet';
    end if;
    if v_test.result_release = 'after_end' and v_test.ends_at is not null and now() < v_test.ends_at then
      raise exception 'result not released yet';
    end if;
  end if;
  return query
    select q.id, q.qtype, q.question_text, q.options, q.correct_answer, q.explanation,
           ar.answer, ar.is_correct, ar.marks_awarded, coalesce(tq.marks, q.marks)
    from public.test_questions tq
    join public.questions q on q.id = tq.question_id
    left join public.attempt_responses ar
      on ar.attempt_id = p_attempt_id and ar.question_id = q.id
    where tq.test_id = v_attempt.test_id
    order by tq.sort_order;
end;
$$;

-- M6: students only see leaderboard entries from enrolled classes
create or replace function public.get_leaderboard(p_class_id bigint default null)
returns table(student_id uuid, full_name text, tests_given int, avg_pct numeric)
language sql
security definer
set search_path = public
as $$
  select a.student_id, p.full_name, count(*)::int as tests_given,
         round(avg(a.percent)) as avg_pct
  from public.test_attempts a
  join public.tests t on t.id = a.test_id
  join public.profiles p on p.id = a.student_id
  where auth.uid() is not null AND a.status in ('submitted','auto_submitted') AND a.percent IS NOT NULL
    AND (public.is_staff() OR (public.enrolled_in(t.class_id) AND t.status = 'published'))
    and (p_class_id is null or t.class_id = p_class_id)
  group by a.student_id, p.full_name
  order by avg(a.percent) desc, count(*) desc
  limit 50;
$$;
REVOKE ALL ON FUNCTION public.get_test_questions(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_test_questions(bigint) TO authenticated;
REVOKE ALL ON FUNCTION public.get_test_questions_v2(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_test_questions_v2(bigint) TO authenticated;
REVOKE ALL ON FUNCTION public.reveal_answer(bigint,bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reveal_answer(bigint,bigint) TO authenticated;
REVOKE ALL ON FUNCTION public.submit_attempt(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_attempt(bigint) TO authenticated;
REVOKE ALL ON FUNCTION public.get_attempt_review(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_attempt_review(bigint) TO authenticated;
REVOKE ALL ON FUNCTION public.get_leaderboard(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_leaderboard(bigint) TO authenticated;

-- H5: suspend access to public app tables and storage without changing or deleting signup accounts.
CREATE OR REPLACE FUNCTION public.ta_account_active() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id=auth.uid() AND is_active IS TRUE);
$$;
REVOKE ALL ON FUNCTION public.ta_account_active() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ta_account_active() TO authenticated;
DO $$
DECLARE r record;
BEGIN
 FOR r IN SELECT n.nspname,c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE c.relrowsecurity AND ((n.nspname='public' AND c.relname<>'ta_ai_usage') OR (n.nspname='storage' AND c.relname='objects'))
 LOOP
  EXECUTE format('DROP POLICY IF EXISTS ta_active_account ON %I.%I',r.nspname,r.relname);
  EXECUTE format('CREATE POLICY ta_active_account ON %I.%I AS RESTRICTIVE FOR ALL TO authenticated USING ((select public.ta_account_active())) WITH CHECK ((select public.ta_account_active()))',r.nspname,r.relname);
 END LOOP;
END;
$$;
-- H5: definer functions that rely on these helpers must not treat a suspended user as staff or enrolled.
CREATE OR REPLACE FUNCTION public.my_role() RETURNS public.user_role LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT role FROM public.profiles WHERE id=auth.uid() AND is_active IS TRUE;
$$;
CREATE OR REPLACE FUNCTION public.enrolled_in(p_class_id bigint) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT public.ta_account_active() AND (public.is_staff() OR EXISTS (SELECT 1 FROM public.enrollments WHERE user_id=auth.uid() AND class_id=p_class_id));
$$;

-- H4: retain the existing two-step admin confirmation, but delete the login as well as the profile.
CREATE OR REPLACE FUNCTION public.ta_delete_account(p_user_id uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF public.my_role() IS DISTINCT FROM 'admin'::public.user_role OR p_user_id=auth.uid() THEN RAISE EXCEPTION 'Another active admin is required'; END IF;
  DELETE FROM auth.users WHERE id=p_user_id;
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.ta_delete_account(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ta_delete_account(uuid) TO authenticated;
DROP POLICY IF EXISTS profiles_admin_delete ON public.profiles;

-- H6: avoid live history cascades. Class archive hides it from new work without deleting enrollments/results.

CREATE OR REPLACE FUNCTION public.ta_block_history_delete() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
 IF current_user IN ('authenticated','anon') THEN RAISE EXCEPTION 'Archive instead of deleting history'; END IF;
 RETURN OLD;
END;
$$;
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['classes','questions','tests'] LOOP
  EXECUTE format('DROP TRIGGER IF EXISTS ta_block_history_delete ON public.%I',t);
  EXECUTE format('CREATE TRIGGER ta_block_history_delete BEFORE DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.ta_block_history_delete()',t);
 END LOOP;
END;
$$;

-- C4/M11: staff-only totals across all visible fee records, independent of the page/API row cap.
CREATE OR REPLACE FUNCTION public.ta_fee_summary(p_month text) RETURNS TABLE(paid numeric,due numeric,month_paid numeric,record_count bigint,unpaid_count bigint,partial_count bigint,paid_count bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
 SELECT coalesce(sum(r.paid_amount),0),coalesce(sum(greatest(r.amount-r.paid_amount,0)),0),coalesce(sum(r.paid_amount) FILTER (WHERE r.period=p_month),0),count(*),count(*) FILTER (WHERE r.status='unpaid'),count(*) FILTER (WHERE r.status='partial'),count(*) FILTER (WHERE r.status='paid')
 FROM public.fee_records r WHERE r.deleted_at IS NULL AND public.is_staff();
$$;
REVOKE ALL ON FUNCTION public.ta_fee_summary(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ta_fee_summary(text) TO authenticated;

-- M2: explicit session slot preserves existing records as slot 1 and allows separate same-day batch slots.
ALTER TABLE public.attendance ADD COLUMN IF NOT EXISTS session_slot smallint NOT NULL DEFAULT 1;
ALTER TABLE public.attendance DROP CONSTRAINT IF EXISTS attendance_student_id_on_date_key;
CREATE UNIQUE INDEX IF NOT EXISTS ta_attendance_per_slot ON public.attendance (student_id,class_id,on_date,session_slot);

-- L5: keep historical data and reject invalid amounts on future inserts and updates.
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.fee_records'::regclass AND conname='ta_fee_positive') THEN
  ALTER TABLE public.fee_records ADD CONSTRAINT ta_fee_positive CHECK (amount > 0 AND amount < 'Infinity'::numeric AND paid_amount >= 0 AND paid_amount <= amount) NOT VALID;
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.fee_plans'::regclass AND conname='ta_fee_plan_positive') THEN
  ALTER TABLE public.fee_plans ADD CONSTRAINT ta_fee_plan_positive CHECK (amount > 0 AND amount < 'Infinity'::numeric) NOT VALID;
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.attendance'::regclass AND conname='ta_attendance_slot') THEN
  ALTER TABLE public.attendance ADD CONSTRAINT ta_attendance_slot CHECK (session_slot BETWEEN 1 AND 12);
 END IF;
END $$;

-- M4: reject unsafe new material and live-class links without changing existing records.
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.materials'::regclass AND conname='ta_material_link') THEN
  ALTER TABLE public.materials ADD CONSTRAINT ta_material_link CHECK (external_url IS NULL OR external_url ~* '^https?://[^[:space:]/]+') NOT VALID;
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.live_classes'::regclass AND conname='ta_live_link') THEN
  ALTER TABLE public.live_classes ADD CONSTRAINT ta_live_link CHECK (meet_link ~* '^https?://[^[:space:]/]+') NOT VALID;
 END IF;
END $$;

-- C4/M11: a bounded, consistently ordered fee page with names and collector details. RLS remains in force.
CREATE OR REPLACE FUNCTION public.ta_fee_page(p_class bigint, p_status text, p_search text, p_offset integer, p_size integer, p_with_ledger boolean DEFAULT true)
RETURNS TABLE(id bigint,student_id uuid,class_id bigint,fee_type text,period text,amount numeric,paid_amount numeric,status text,due_date date,student_name text,student_phone text,ledger jsonb)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
 SELECT f.id,f.student_id,f.class_id,f.fee_type,f.period,f.amount,f.paid_amount,f.status,f.due_date,sp.full_name,sp.phone,
 CASE WHEN p_with_ledger THEN coalesce((SELECT jsonb_agg(jsonb_build_object('id',p.id,'amount',p.amount,'note',p.note,'created_at',p.created_at,'collector',cp.full_name) ORDER BY p.created_at,p.id)
   FROM public.fee_payments p LEFT JOIN public.profiles cp ON cp.id=p.received_by WHERE p.fee_record_id=f.id),'[]'::jsonb) ELSE '[]'::jsonb END
 FROM public.fee_records f
 LEFT JOIN public.profiles sp ON sp.id=f.student_id
 LEFT JOIN public.classes c ON c.id=f.class_id
 WHERE public.is_staff() AND f.deleted_at IS NULL AND (p_class IS NULL OR f.class_id=p_class)
 AND (p_status='all' OR f.status=CASE WHEN p_status='pending' THEN 'unpaid' ELSE p_status END)
 AND strpos(lower(concat_ws(' ', sp.full_name,f.period,f.fee_type,c.name)),lower(coalesce(p_search,'')))>0
 ORDER BY f.created_at DESC,f.id DESC OFFSET greatest(0,p_offset) LIMIT least(100,greatest(1,p_size));
$$;
REVOKE ALL ON FUNCTION public.ta_fee_page(bigint,text,text,integer,integer,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ta_fee_page(bigint,text,text,integer,integer,boolean) TO authenticated;

-- H1: record a payment exactly once per request, lock the balance, and reuse the existing ledger trigger contract.
ALTER TABLE public.fee_payments ADD COLUMN IF NOT EXISTS ta_request_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS ta_payment_request_once ON public.fee_payments(ta_request_id);
CREATE OR REPLACE FUNCTION public.ta_record_fee_payment(p_fee_id bigint,p_amount numeric,p_request uuid)
RETURNS TABLE(paid_amount numeric,receipt_number bigint) LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE f public.fee_records; p public.fee_payments; total numeric; receipt bigint; prior_flag text;
BEGIN
 IF NOT public.is_staff() OR p_request IS NULL OR NOT coalesce(p_amount > 0 AND p_amount < 'Infinity'::numeric,false) THEN
  RAISE EXCEPTION 'Valid payment and staff login required'; END IF;
 SELECT * INTO f FROM public.fee_records WHERE id=p_fee_id FOR UPDATE;
 IF f.id IS NULL OR f.deleted_at IS NOT NULL OR NOT coalesce(public.my_role()='admin' OR public.teacher_teaches_class(auth.uid(),f.class_id),false) THEN
   RAISE EXCEPTION 'Fee record not available'; END IF;
 SELECT * INTO p FROM public.fee_payments WHERE ta_request_id=p_request;
 IF FOUND THEN
   IF (p.fee_record_id,p.received_by,p.amount) IS DISTINCT FROM (p_fee_id,auth.uid(),p_amount) THEN RAISE EXCEPTION 'Payment request already used'; END IF;
   RETURN QUERY SELECT f.paid_amount,p.id; RETURN;
 END IF;
 IF p_amount > f.amount-f.paid_amount THEN RAISE EXCEPTION 'Payment exceeds the remaining balance'; END IF;
 INSERT INTO public.fee_payments(fee_record_id,student_id,amount,received_by,note,ta_request_id)
 VALUES(f.id,f.student_id,p_amount,auth.uid(),'app payment',p_request) RETURNING id INTO receipt;
 prior_flag := current_setting('tacc.fee_rpc',true);
 PERFORM set_config('tacc.fee_rpc','on',true);
 UPDATE public.fee_records fr SET paid_amount=fr.paid_amount+p_amount,
   status=CASE WHEN fr.paid_amount+p_amount >= fr.amount THEN 'paid' ELSE 'partial' END, updated_at=clock_timestamp()
 WHERE fr.id=f.id RETURNING fr.paid_amount INTO total;
 PERFORM set_config('tacc.fee_rpc',coalesce(prior_flag,''),true);
 INSERT INTO public.audit_logs(actor_id,action,entity,entity_id,meta) VALUES (auth.uid(),'fee_payment_recorded','fee_records',f.id::text,jsonb_build_object('amount',p_amount,'paid_amount',total,'student_id',f.student_id,'receipt_number',receipt));
 RETURN QUERY SELECT total,receipt;
END;
$$;
REVOKE ALL ON FUNCTION public.ta_record_fee_payment(bigint,numeric,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.ta_record_fee_payment(bigint,numeric,uuid) TO authenticated;

-- H3: quota is consumed atomically by an Edge Function using service_role after it verifies the caller's JWT.
CREATE TABLE IF NOT EXISTS public.ta_ai_usage (
 actor uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 feature text NOT NULL,
 day date NOT NULL,
 count integer NOT NULL CHECK (count>0),
 PRIMARY KEY (actor,feature,day)
);
ALTER TABLE public.ta_ai_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ta_ai_usage FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.ta_consume_ai_quota(p_actor uuid,p_feature text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r public.user_role; quota int; used int;
BEGIN
 SELECT role INTO r FROM public.profiles WHERE id=p_actor AND is_active IS TRUE;
 IF r IS NULL OR (p_feature='push' AND r NOT IN ('teacher','admin')) THEN RETURN false; END IF;
 quota := CASE p_feature WHEN 'ask-tutor' THEN 30 WHEN 'answer-doubt' THEN 12 WHEN 'video-study' THEN 5 WHEN 'tts' THEN 50 WHEN 'push' THEN 60 END;
 IF quota IS NULL THEN RETURN false; END IF;
 IF r IN ('teacher','admin') THEN quota := quota*3; END IF;
 INSERT INTO public.ta_ai_usage AS q(actor,feature,day,count)
 VALUES(p_actor,p_feature,(clock_timestamp() AT TIME ZONE 'Asia/Kolkata')::date,1)
 ON CONFLICT (actor,feature,day) DO UPDATE SET count=q.count+1 WHERE q.count<quota
 RETURNING count INTO used;
 RETURN used IS NOT NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.ta_consume_ai_quota(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ta_consume_ai_quota(uuid,text) TO service_role;

COMMIT;
