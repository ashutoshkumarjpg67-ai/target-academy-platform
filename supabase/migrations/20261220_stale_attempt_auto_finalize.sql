-- Auto-finalize attempts left in_progress for over 30 days.
-- Attempts with saved answers are scored exactly as submit_attempt scores
-- objective questions and marked auto_submitted; empty attempts are removed.
-- Runs opportunistically whenever a new attempt starts (no pg_cron needed).

create or replace function public.ta_finalize_stale_attempts()
returns table(finalized int, removed_empty int)
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_finalized int := 0;
  v_removed int := 0;
begin
  update public.attempt_responses ar
  set is_correct = scored.v_correct,
      marks_awarded = case when scored.v_correct then scored.qmarks else -scored.negative_marking end
  from (
    select ar2.id as response_id,
           coalesce(tq.marks, q.marks) as qmarks,
           t.negative_marking,
           CASE
             WHEN q.qtype = 'fill_blank' THEN EXISTS (
               SELECT 1 FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(q.correct_answer)='array' THEN q.correct_answer ELSE jsonb_build_array(q.correct_answer) END) AS k(val)
               WHERE lower(btrim(k.val)) = lower(btrim(CASE WHEN jsonb_typeof(ar2.answer)='array' THEN ar2.answer->>0 ELSE ar2.answer#>>'{}' END)))
             WHEN q.qtype = 'mcq_multi' AND jsonb_typeof(ar2.answer)='array' AND jsonb_typeof(q.correct_answer)='array' THEN
               (SELECT array_agg(v ORDER BY v) FROM jsonb_array_elements_text(ar2.answer) AS x(v)) =
               (SELECT array_agg(v ORDER BY v) FROM jsonb_array_elements_text(q.correct_answer) AS x(v))
             ELSE ar2.answer = q.correct_answer END as v_correct
    from public.attempt_responses ar2
    join public.test_attempts ta on ta.id=ar2.attempt_id
    join public.tests t on t.id=ta.test_id
    join public.test_questions tq on tq.test_id=ta.test_id and tq.question_id=ar2.question_id
    join public.questions q on q.id=ar2.question_id
    where ta.status='in_progress'
      and ta.started_at < now() - interval '30 days'
      and ar2.answer is not null and ar2.answer <> 'null'::jsonb
      and q.qtype in ('mcq_single','true_false','fill_blank','mcq_multi')
  ) scored
  where ar.id = scored.response_id;

  update public.test_attempts ta
  set status='auto_submitted',
      submitted_at=now(),
      score=agg.score,
      max_score=agg.max_score,
      percent=case when agg.max_score>0 then round((agg.score/agg.max_score)*100,2) else 0 end,
      passed=case when agg.max_score>0 then (agg.score/agg.max_score)*100 >= agg.passing_percent else false end,
      time_taken_seconds=greatest(0, extract(epoch from (agg.last_answered - ta.started_at)))::int
  from (
    select ta2.id,
           greatest(coalesce(sum(ar.marks_awarded),0),0) as score,
           (select coalesce(sum(coalesce(tq.marks,q.marks)),0)
              from public.test_questions tq join public.questions q on q.id=tq.question_id
             where tq.test_id=ta2.test_id) as max_score,
           t.passing_percent,
           max(ar.answered_at) as last_answered
    from public.test_attempts ta2
    join public.tests t on t.id=ta2.test_id
    join public.attempt_responses ar on ar.attempt_id=ta2.id
    where ta2.status='in_progress' and ta2.started_at < now() - interval '30 days'
    group by ta2.id, ta2.test_id, t.passing_percent
  ) agg
  where ta.id=agg.id and ta.status='in_progress';
  get diagnostics v_finalized = row_count;

  delete from public.test_attempts ta
  where ta.status='in_progress'
    and ta.started_at < now() - interval '30 days'
    and not exists (select 1 from public.attempt_responses ar where ar.attempt_id=ta.id);
  get diagnostics v_removed = row_count;

  return query select v_finalized, v_removed;
end;
$function$;

revoke all on function public.ta_finalize_stale_attempts() from public, anon, authenticated;

create or replace function public.ta_stale_cleanup_trigger()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  begin
    perform public.ta_finalize_stale_attempts();
  exception when others then
    -- Cleanup must never block a student starting a test.
    null;
  end;
  return new;
end;
$function$;

revoke all on function public.ta_stale_cleanup_trigger() from public, anon, authenticated;

drop trigger if exists ta_stale_cleanup_on_attempt_start on public.test_attempts;
create trigger ta_stale_cleanup_on_attempt_start
after insert on public.test_attempts
for each row execute function public.ta_stale_cleanup_trigger();

select * from public.ta_finalize_stale_attempts();
