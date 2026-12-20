-- Grading queue must show the model answer + explanation to the teacher.
-- Previously get_pending_grading returned neither, so staff graded blind.
drop function if exists public.get_pending_grading(text);

create function public.get_pending_grading(p_status text default 'pending')
returns table(attempt_id bigint, test_id bigint, test_title text, class_id bigint,
              student_id uuid, student_name text, question_id bigint, qtype text,
              question_text text, options jsonb, my_answer jsonb, q_marks numeric,
              marks_awarded numeric, is_correct boolean, submitted_at timestamptz,
              model_answer jsonb, explanation text)
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  return query
  select ta.id, t.id, t.title, t.class_id, ta.student_id, p.full_name,
         q.id, q.qtype, q.question_text, q.options, ar.answer,
         coalesce(tq.marks, q.marks), ar.marks_awarded, ar.is_correct, ta.submitted_at,
         q.correct_answer, q.explanation
  from public.attempt_responses ar
  join public.test_attempts ta on ta.id = ar.attempt_id
  join public.tests t on t.id = ta.test_id
  join public.test_questions tq on tq.test_id = ta.test_id and tq.question_id = ar.question_id
  join public.questions q on q.id = ar.question_id
  left join public.profiles p on p.id = ta.student_id
  where ta.status <> 'in_progress'
    and q.qtype in ('mcq_multi', 'short', 'descriptive')
    and ar.answer is not null
    and btrim(ar.answer::text) not in ('null', '""', '[]')
    and case when p_status = 'graded' then ar.is_correct is not null else ar.is_correct is null end
    and (public.my_role() = 'admin' or public.teacher_teaches_class(auth.uid(), t.class_id))
  order by ta.submitted_at desc, tq.sort_order;
end;
$function$;

grant execute on function public.get_pending_grading(text) to authenticated;

select pg_get_function_result(oid) as result
from pg_proc where pronamespace='public'::regnamespace and proname='get_pending_grading';
