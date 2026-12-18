-- Fix 18 Dec 2026 (v88, test-flow scan H1): the mid-retake peek block in
-- get_attempt_review never expired for unlimited tests, so weeks-old
-- half-finished attempts (48 in_progress, 19 over a month old) kept
-- blocking correct/wrong + explanation review for 17 submitted results
-- and also blocked retakes. The peek block now applies only while the
-- retake is fresh (started within 24 hours). Manual / after_end release
-- rules are unchanged. The app also gains a "Submit Saved Answers"
-- button so a stuck attempt can always be finalized by the student.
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
    -- No peeking at a previous review while a retake of the same test runs.
    if v_test.instant_feedback IS NOT TRUE AND
      EXISTS (SELECT 1 FROM public.test_attempts active WHERE active.test_id=v_test.id AND active.student_id=auth.uid() AND active.id <> v_attempt.id AND active.status='in_progress' AND active.started_at > now() - interval '24 hours' AND coalesce(public.ta_attempt_deadline(active.started_at,v_test.duration_minutes,v_test.ends_at),'infinity') > now())
    THEN raise exception 'result not released yet'; END IF;
    -- Non-immediate release: hold review while the test window is open or
    -- attempts remain. Immediate-release practice tests skip this block.
    if v_test.instant_feedback IS NOT TRUE
      AND coalesce(v_test.result_release,'immediate') <> 'immediate'
      AND ((v_test.ends_at IS NOT NULL AND now() < v_test.ends_at) OR (v_test.ends_at IS NULL AND (v_test.max_attempts <= 0 OR (SELECT count(*) FROM public.test_attempts used WHERE used.test_id=v_test.id AND used.student_id=auth.uid()) < v_test.max_attempts)))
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
