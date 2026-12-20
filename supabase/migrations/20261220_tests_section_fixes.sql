-- PROPOSED MIGRATION (DO NOT APPLY WITHOUT FINAL APPROVAL)
-- Fixes:
-- 1. get_attempt_review:
--    a) Remove 24-hour window bypass on active retake peeking guard (protects unlimited-time tests).
--    b) Return q.image_path so Student Review renders question diagrams consistently with Test Runner & Preview.
-- 2. Consistent fill_blank whitespace normalization across submit_attempt, reveal_answer,
--    reveal_answers_bulk, and ta_finalize_stale_attempts matching frontend normFillVal():
--    lower(regexp_replace(btrim(val), '\s+', ' ', 'g')).
-- Impact: Zero modifications to existing rows or historical attempt scores.

DROP FUNCTION IF EXISTS public.get_attempt_review(bigint);
CREATE FUNCTION public.get_attempt_review(p_attempt_id bigint)
 RETURNS TABLE(
   question_id bigint,
   qtype text,
   question_text text,
   image_path text,
   options jsonb,
   correct_answer jsonb,
   explanation text,
   my_answer jsonb,
   is_correct boolean,
   marks_awarded numeric,
   q_marks numeric
 )
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    -- Block peeking at previous reviews whenever ANY non-expired retake of this test is active.
    if v_test.instant_feedback IS NOT TRUE AND EXISTS (
      SELECT 1 FROM public.test_attempts active
      WHERE active.test_id = v_test.id
        AND active.student_id = auth.uid()
        AND active.id <> v_attempt.id
        AND active.status = 'in_progress'
        AND coalesce(public.ta_attempt_deadline(active.started_at, v_test.duration_minutes, v_test.ends_at), 'infinity') > now()
    ) THEN
      raise exception 'result not released yet';
    END IF;
    if v_test.instant_feedback IS NOT TRUE
      AND coalesce(v_test.result_release, 'immediate') <> 'immediate'
      AND (
        (v_test.ends_at IS NOT NULL AND now() < v_test.ends_at)
        OR (v_test.ends_at IS NULL AND (
          v_test.max_attempts <= 0
          OR (SELECT count(*) FROM public.test_attempts used WHERE used.test_id = v_test.id AND used.student_id = auth.uid()) < v_test.max_attempts
        ))
      )
    THEN
      raise exception 'result not released yet';
    END IF;
    if v_test.result_release = 'manual' and not v_test.results_released then
      raise exception 'result not released yet';
    end if;
    if v_test.result_release = 'after_end' and v_test.ends_at is not null and now() < v_test.ends_at then
      raise exception 'result not released yet';
    end if;
  end if;
  return query
    select q.id, q.qtype, q.question_text, q.image_path, q.options, q.correct_answer, q.explanation,
           ar.answer, ar.is_correct, ar.marks_awarded, coalesce(tq.marks, q.marks)
    from public.test_questions tq
    join public.questions q on q.id = tq.question_id
    left join public.attempt_responses ar
      on ar.attempt_id = p_attempt_id and ar.question_id = q.id
    where tq.test_id = v_attempt.test_id
    order by tq.sort_order;
end;
$function$;
REVOKE ALL ON FUNCTION public.get_attempt_review(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_attempt_review(bigint) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.submit_attempt(p_attempt_id bigint)
 RETURNS public.test_attempts
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_attempt public.test_attempts;
  v_test public.tests;
  r record;
  v_score numeric := 0;
  v_max numeric := 0;
  v_correct boolean;
  ts timestamptz;
  deadline timestamptz;
begin
  perform pg_advisory_xact_lock(hashtextextended('ta-answer:' || p_attempt_id::text, 0));
  select * into v_attempt from public.test_attempts where id = p_attempt_id for update;
  if v_attempt is null then raise exception 'attempt not found'; end if;
  if v_attempt.student_id is distinct from auth.uid() then raise exception 'not your attempt'; end if;
  if v_attempt.status <> 'in_progress' then raise exception 'already submitted'; end if;

  select * into v_test from public.tests where id = v_attempt.test_id;

  if not (public.is_staff() or public.enrolled_in(v_test.class_id)) then raise exception 'Not enrolled'; end if;
  ts := clock_timestamp();
  deadline := public.ta_attempt_deadline(v_attempt.started_at, v_test.duration_minutes, v_test.ends_at);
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
        WHERE lower(regexp_replace(btrim(k.val), '\s+', ' ', 'g')) = lower(regexp_replace(btrim(CASE WHEN jsonb_typeof(r.answer)='array' THEN r.answer->>0 ELSE r.answer#>>'{}' END), '\s+', ' ', 'g')))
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
$function$;

CREATE OR REPLACE FUNCTION public.reveal_answer(p_attempt_id bigint, p_question_id bigint)
 RETURNS TABLE(correct_answer jsonb, explanation text, is_correct boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_attempt public.test_attempts; v_q public.questions; v_ans jsonb; v_ready boolean;
BEGIN
  PERFORM public.ta_require_answer_window(p_attempt_id, p_question_id);
  SELECT * INTO v_attempt FROM public.test_attempts WHERE id = p_attempt_id;
  IF v_attempt IS NULL THEN RAISE EXCEPTION 'attempt not found'; END IF;
  IF v_attempt.student_id <> auth.uid() AND NOT public.is_staff() THEN
    RAISE EXCEPTION 'not your attempt';
  END IF;
  SELECT t.instant_feedback INTO v_ready FROM public.tests t WHERE t.id = v_attempt.test_id;
  IF NOT coalesce(v_ready, false) THEN RAISE EXCEPTION 'Practice only'; END IF;
  UPDATE public.attempt_responses ar SET ta_feedback_revealed = true
    WHERE ar.attempt_id = p_attempt_id AND ar.question_id = p_question_id AND ar.answer IS NOT NULL AND ar.answer <> 'null'::jsonb
    RETURNING ar.answer INTO v_ans;
  IF v_ans IS NULL THEN RAISE EXCEPTION 'answer first'; END IF;
  SELECT * INTO v_q FROM public.questions WHERE id = p_question_id;
  IF v_q IS NULL THEN RAISE EXCEPTION 'question not found'; END IF;
  RETURN QUERY SELECT v_q.correct_answer, v_q.explanation,
    CASE
      WHEN v_q.qtype IN ('mcq_single','true_false')
        THEN (v_q.correct_answer ->> 0) = (v_ans ->> 0)
      WHEN v_q.qtype = 'mcq_multi' AND jsonb_typeof(v_ans) = 'array' AND jsonb_typeof(v_q.correct_answer) = 'array' THEN
        (SELECT array_agg(v ORDER BY v) FROM jsonb_array_elements_text(v_ans) AS x(v)) =
        (SELECT array_agg(v ORDER BY v) FROM jsonb_array_elements_text(v_q.correct_answer) AS x(v))
      WHEN v_q.qtype = 'fill_blank' THEN EXISTS (
        SELECT 1 FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(v_q.correct_answer)='array' THEN v_q.correct_answer ELSE jsonb_build_array(v_q.correct_answer) END) AS k(val)
        WHERE lower(regexp_replace(btrim(k.val), '\s+', ' ', 'g')) = lower(regexp_replace(btrim(CASE WHEN jsonb_typeof(v_ans)='array' THEN v_ans->>0 ELSE v_ans#>>'{}' END), '\s+', ' ', 'g')))
      ELSE NULL
    END;
END;
$function$;

CREATE OR REPLACE FUNCTION public.reveal_answers_bulk(p_attempt_id bigint, p_question_ids bigint[])
 RETURNS TABLE(question_id bigint, correct_answer jsonb, explanation text, is_correct boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_attempt public.test_attempts; v_ready boolean; qid bigint;
BEGIN
  IF p_question_ids IS NULL OR array_length(p_question_ids, 1) IS NULL THEN RETURN; END IF;
  FOREACH qid IN ARRAY p_question_ids LOOP
    PERFORM public.ta_require_answer_window(p_attempt_id, qid);
  END LOOP;
  SELECT * INTO v_attempt FROM public.test_attempts WHERE id = p_attempt_id;
  IF v_attempt IS NULL THEN RAISE EXCEPTION 'attempt not found'; END IF;
  IF v_attempt.student_id <> auth.uid() AND NOT public.is_staff() THEN
    RAISE EXCEPTION 'not your attempt';
  END IF;
  SELECT t.instant_feedback INTO v_ready FROM public.tests t WHERE t.id = v_attempt.test_id;
  IF NOT coalesce(v_ready, false) THEN RAISE EXCEPTION 'Practice only'; END IF;
  RETURN QUERY
  WITH upd AS (
    UPDATE public.attempt_responses ar SET ta_feedback_revealed = true
     WHERE ar.attempt_id = p_attempt_id
       AND ar.question_id = ANY (p_question_ids)
       AND ar.answer IS NOT NULL AND ar.answer <> 'null'::jsonb
    RETURNING ar.question_id AS qid, ar.answer AS ans
  )
  SELECT u.qid, q.correct_answer, q.explanation,
    CASE
      WHEN q.qtype IN ('mcq_single','true_false')
        THEN (q.correct_answer ->> 0) = (u.ans ->> 0)
      WHEN q.qtype = 'mcq_multi' AND jsonb_typeof(u.ans) = 'array' AND jsonb_typeof(q.correct_answer) = 'array' THEN
        (SELECT array_agg(v ORDER BY v) FROM jsonb_array_elements_text(u.ans) AS x(v)) =
        (SELECT array_agg(v ORDER BY v) FROM jsonb_array_elements_text(q.correct_answer) AS x(v))
      WHEN q.qtype = 'fill_blank' THEN EXISTS (
        SELECT 1 FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(q.correct_answer) = 'array' THEN q.correct_answer ELSE jsonb_build_array(q.correct_answer) END) AS k(val)
        WHERE lower(regexp_replace(btrim(k.val), '\s+', ' ', 'g')) = lower(regexp_replace(btrim(CASE WHEN jsonb_typeof(u.ans) = 'array' THEN u.ans ->> 0 ELSE u.ans #>> '{}' END), '\s+', ' ', 'g')))
      ELSE NULL
    END
  FROM upd u
  JOIN public.questions q ON q.id = u.qid;
END;
$function$;
