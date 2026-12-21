-- v117 (21 Dec 2026): timer sirf active samay gine.
-- App submit par p_active_seconds bhejta hai (Save & Exit ke baad ka
-- ruka samay shamil nahi). Purane app version bina param ke call karte
-- hain -- DEFAULT NULL par purana hisaab (now - started_at) hi lagta hai.
-- Active samay kul elapsed se zyada kabhi record nahi hoga (least cap).
DROP FUNCTION IF EXISTS public.submit_attempt(bigint);
CREATE OR REPLACE FUNCTION public.submit_attempt(p_attempt_id bigint, p_active_seconds integer DEFAULT NULL)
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
        time_taken_seconds = case when p_active_seconds is not null and p_active_seconds >= 0 then least(p_active_seconds, greatest(0, extract(epoch from (least(ts,deadline) - v_attempt.started_at)))::int) else greatest(0, extract(epoch from (least(ts,deadline) - v_attempt.started_at)))::int end
    where id = p_attempt_id
    returning * into v_attempt;
  return v_attempt;
end;
$function$;

REVOKE ALL ON FUNCTION public.submit_attempt(bigint, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_attempt(bigint, integer) TO authenticated;
