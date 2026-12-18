-- v90 MEDIUM fixes (18 Dec 2026). Idempotent; parent applies to production.
-- App v90 works before this migration too (fallbacks), but M2/M3/M8/M15/M16/M17
-- DB halves take effect only after it is applied.
BEGIN;

-- M15: DB shuffle flag must match real behaviour. The app always shuffled,
-- so existing tests are marked shuffle=true; teachers can now turn it off
-- per test from the Tests list. New tests default to shuffle on.
UPDATE public.tests SET shuffle_questions = true
 WHERE shuffle_questions IS DISTINCT FROM true AND status <> 'archived';
ALTER TABLE public.tests ALTER COLUMN shuffle_questions SET DEFAULT true;
-- M6: immediate-release tests are already released; clear the latent trap.
UPDATE public.tests SET results_released = true
 WHERE result_release = 'immediate' AND results_released IS DISTINCT FROM true;

-- M15: question order from DB is always sort_order; the app does the seeded
-- per-attempt shuffle, so resume order can no longer change mid-attempt.
CREATE OR REPLACE FUNCTION public.get_test_questions_v2(p_test_id bigint)
RETURNS TABLE (
  question_id bigint, qtype text, question_text text, image_path text,
  options jsonb, marks numeric, sort_order int, ta_match_layout boolean
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_test public.tests; ts timestamptz := statement_timestamp();
BEGIN
  SELECT * INTO v_test FROM public.tests WHERE id = p_test_id;
  IF v_test IS NULL THEN RAISE EXCEPTION 'test not found'; END IF;
  IF NOT public.is_staff() THEN
    IF v_test.status <> 'published' THEN RAISE EXCEPTION 'test not available'; END IF;
    IF NOT public.enrolled_in(v_test.class_id) THEN RAISE EXCEPTION 'not enrolled'; END IF;
    IF v_test.starts_at > ts OR v_test.ends_at <= ts OR NOT EXISTS (
      SELECT 1 FROM public.test_attempts a WHERE a.test_id = v_test.id AND a.student_id = auth.uid()
      AND a.status = 'in_progress' AND coalesce(public.ta_attempt_deadline(a.started_at,v_test.duration_minutes,v_test.ends_at), 'infinity') > ts
    ) THEN RAISE EXCEPTION 'No open attempt'; END IF;
  END IF;
  RETURN QUERY
    SELECT q.id, q.qtype, q.question_text, q.image_path, q.options,
           coalesce(tq.marks, q.marks), tq.sort_order, q.ta_match_layout
    FROM public.test_questions tq
    JOIN public.questions q ON q.id = tq.question_id
    WHERE tq.test_id = p_test_id
    ORDER BY tq.sort_order;
END;
$$;
REVOKE ALL ON FUNCTION public.get_test_questions_v2(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_test_questions_v2(bigint) TO authenticated;

-- M3: practice reveal scores mcq_multi (exact set) and fill_blank
-- (normalized) exactly like submit_attempt; written answers stay null.
CREATE OR REPLACE FUNCTION public.reveal_answer(p_attempt_id bigint, p_question_id bigint)
RETURNS TABLE (correct_answer jsonb, explanation text, is_correct boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE v_attempt public.test_attempts; v_q public.questions; v_ans jsonb; v_ready boolean;
BEGIN
  PERFORM public.ta_require_answer_window(p_attempt_id,p_question_id);
  SELECT * INTO v_attempt FROM public.test_attempts WHERE id = p_attempt_id;
  IF v_attempt IS NULL THEN RAISE EXCEPTION 'attempt not found'; END IF;
  IF v_attempt.student_id <> auth.uid() AND NOT public.is_staff() THEN
    RAISE EXCEPTION 'not your attempt';
  END IF;
  SELECT t.instant_feedback INTO v_ready FROM public.tests t WHERE t.id=v_attempt.test_id;
  IF NOT coalesce(v_ready,false) THEN RAISE EXCEPTION 'Practice only'; END IF;
  UPDATE public.attempt_responses ar SET ta_feedback_revealed=true
    WHERE ar.attempt_id=p_attempt_id AND ar.question_id=p_question_id AND ar.answer IS NOT NULL AND ar.answer <> 'null'::jsonb
    RETURNING ar.answer INTO v_ans;
  IF v_ans IS NULL THEN RAISE EXCEPTION 'answer first'; END IF;
  SELECT * INTO v_q FROM public.questions WHERE id = p_question_id;
  IF v_q IS NULL THEN RAISE EXCEPTION 'question not found'; END IF;
  RETURN QUERY SELECT v_q.correct_answer, v_q.explanation,
    CASE
      WHEN v_q.qtype IN ('mcq_single','true_false')
        THEN (v_q.correct_answer ->> 0) = (v_ans ->> 0)
      WHEN v_q.qtype = 'mcq_multi' AND jsonb_typeof(v_ans)='array' AND jsonb_typeof(v_q.correct_answer)='array' THEN
        (SELECT array_agg(v ORDER BY v) FROM jsonb_array_elements_text(v_ans) AS x(v)) =
        (SELECT array_agg(v ORDER BY v) FROM jsonb_array_elements_text(v_q.correct_answer) AS x(v))
      WHEN v_q.qtype = 'fill_blank' THEN EXISTS (
        SELECT 1 FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(v_q.correct_answer)='array' THEN v_q.correct_answer ELSE jsonb_build_array(v_q.correct_answer) END) AS k(val)
        WHERE lower(btrim(k.val)) = lower(btrim(CASE WHEN jsonb_typeof(v_ans)='array' THEN v_ans->>0 ELSE v_ans#>>'{}' END)))
      ELSE NULL
    END;
END;
$$;
REVOKE ALL ON FUNCTION public.reveal_answer(bigint,bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reveal_answer(bigint,bigint) TO authenticated;

-- M18: one old mcq_multi response (attempt 165, question 988) was never
-- scored. It was wrong (["B"] vs ["A"]), so score does not change; this
-- only closes the forever-pending state. Guarded to that exact row.
UPDATE public.attempt_responses ar
   SET is_correct = false, marks_awarded = -coalesce(t.negative_marking, 0)
  FROM public.test_attempts a
  JOIN public.tests t ON t.id = a.test_id
 WHERE ar.attempt_id = 165 AND ar.question_id = 988 AND a.id = ar.attempt_id
   AND ar.is_correct IS NULL AND ar.marks_awarded IS NULL;

-- M2: homework resubmit honours allow_resubmit / correction_requested,
-- empty submissions are rejected, draft/archived assignments take no work.
DROP POLICY IF EXISTS submissions_student_insert ON public.submissions;
CREATE POLICY submissions_student_insert ON public.submissions FOR INSERT TO authenticated
WITH CHECK (student_id = (SELECT auth.uid()) AND marks IS NULL AND feedback IS NULL AND status = 'submitted'
  AND (nullif(btrim(coalesce(body,'')),'') IS NOT NULL OR file_path IS NOT NULL)
  AND EXISTS (SELECT 1 FROM public.assignments a WHERE a.id = assignment_id
              AND a.status = 'published' AND public.enrolled_in(a.class_id)));

CREATE OR REPLACE FUNCTION public.ta_guard_homework() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_allow boolean;
BEGIN
  IF auth.uid() IS NULL OR public.is_staff() THEN RETURN NEW; END IF;
  SELECT a.allow_resubmit INTO v_allow FROM public.assignments a WHERE a.id = OLD.assignment_id;
  IF (NEW.id,NEW.student_id,NEW.assignment_id,NEW.marks,NEW.feedback) IS DISTINCT FROM
     (OLD.id,OLD.student_id,OLD.assignment_id,OLD.marks,OLD.feedback)
     OR NEW.status <> 'submitted'
     OR NOT (OLD.status = 'correction_requested' OR coalesce(v_allow,false))
     OR (nullif(btrim(coalesce(NEW.body,'')),'') IS NULL AND NEW.file_path IS NULL) THEN
    RAISE EXCEPTION 'Resubmit is not allowed for this homework';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS ta_guard_homework ON public.submissions;
CREATE TRIGGER ta_guard_homework BEFORE UPDATE ON public.submissions
  FOR EACH ROW EXECUTE FUNCTION public.ta_guard_homework();

-- M8: filtered fee count for correct pagination.
CREATE OR REPLACE FUNCTION public.ta_fee_filtered_count(p_class bigint, p_status text, p_search text)
RETURNS bigint LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
 SELECT count(*) FROM public.fee_records f
 LEFT JOIN public.profiles sp ON sp.id = f.student_id
 LEFT JOIN public.classes c ON c.id = f.class_id
 WHERE public.is_staff() AND f.deleted_at IS NULL
   AND (p_class IS NULL OR f.class_id = p_class)
   AND (p_status = 'all' OR f.status = CASE WHEN p_status = 'pending' THEN 'unpaid' ELSE p_status END)
   AND strpos(lower(concat_ws(' ', sp.full_name, f.period, f.fee_type, c.name)), lower(coalesce(p_search,''))) > 0;
$$;
REVOKE ALL ON FUNCTION public.ta_fee_filtered_count(bigint,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ta_fee_filtered_count(bigint,text,text) TO authenticated;

-- M16: leaderboard = best attempt per test, distinct tests, active
-- students only, published tests in non-archived classes, and unreleased
-- manual/after-end results stay out for students.
CREATE OR REPLACE FUNCTION public.get_leaderboard(p_class_id bigint DEFAULT NULL)
RETURNS TABLE(student_id uuid, full_name text, tests_given int, avg_pct numeric)
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  WITH best AS (
    SELECT DISTINCT ON (a.student_id, a.test_id)
           a.student_id, a.test_id, a.percent, t.class_id
    FROM public.test_attempts a
    JOIN public.tests t ON t.id = a.test_id
    JOIN public.classes c ON c.id = t.class_id AND c.archived_at IS NULL
    WHERE a.status IN ('submitted','auto_submitted') AND a.percent IS NOT NULL
      AND t.status = 'published'
      AND (public.is_staff() OR (public.enrolled_in(t.class_id)
           AND (t.result_release = 'immediate' OR t.results_released
                OR (t.result_release = 'after_end' AND t.ends_at IS NOT NULL AND t.ends_at <= now()))))
      AND (p_class_id IS NULL OR t.class_id = p_class_id)
    ORDER BY a.student_id, a.test_id, a.percent DESC, a.submitted_at DESC
  )
  SELECT b.student_id, p.full_name, count(*)::int, round(avg(b.percent))
  FROM best b
  JOIN public.profiles p ON p.id = b.student_id
  WHERE auth.uid() IS NOT NULL AND p.role = 'student' AND p.is_active IS DISTINCT FROM false
  GROUP BY b.student_id, p.full_name
  ORDER BY avg(b.percent) DESC, count(*) DESC
  LIMIT 50;
$$;
REVOKE ALL ON FUNCTION public.get_leaderboard(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_leaderboard(bigint) TO authenticated;

-- M17: old duplicate functions. Verified 18 Dec 2026: app.js/js/index/sw
-- contain no call to get_test_questions( or record_payment( — only
-- get_test_questions_v2 and ta_record_fee_payment are used.
REVOKE ALL ON FUNCTION public.get_test_questions(bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_payment(bigint, numeric, text) FROM PUBLIC, anon, authenticated;

-- M9/M2: future-row guards (NOT VALID keeps historical rows untouched).
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.questions'::regclass AND conname='ta_question_marks_positive') THEN
    ALTER TABLE public.questions ADD CONSTRAINT ta_question_marks_positive CHECK (marks > 0) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.questions'::regclass AND conname='ta_question_explanation') THEN
    ALTER TABLE public.questions ADD CONSTRAINT ta_question_explanation
      CHECK (qtype NOT IN ('mcq_single','mcq_multi','true_false','fill_blank')
             OR nullif(btrim(coalesce(explanation,'')),'') IS NOT NULL) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.assignments'::regclass AND conname='ta_assignment_max_marks') THEN
    ALTER TABLE public.assignments ADD CONSTRAINT ta_assignment_max_marks
      CHECK (max_marks IS NULL OR max_marks > 0) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.submissions'::regclass AND conname='ta_submission_marks_nonneg') THEN
    ALTER TABLE public.submissions ADD CONSTRAINT ta_submission_marks_nonneg
      CHECK (marks IS NULL OR marks >= 0) NOT VALID;
  END IF;
END $$;

COMMIT;
