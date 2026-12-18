-- v93 speed: bulk practice reveal + missing indexes.
-- Parent applies this to production; app works without it too
-- (client falls back to sequential reveal_answer).

-- 1) Practice resume: saare answered sawalon ki explanation EK call me.
--    Guards reveal_answer jaise hi hain (answer window, own attempt,
--    practice-only, answered rows only).
CREATE OR REPLACE FUNCTION public.reveal_answers_bulk(p_attempt_id bigint, p_question_ids bigint[])
RETURNS TABLE (question_id bigint, correct_answer jsonb, explanation text, is_correct boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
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
        WHERE lower(btrim(k.val)) = lower(btrim(CASE WHEN jsonb_typeof(u.ans) = 'array' THEN u.ans ->> 0 ELSE u.ans #>> '{}' END)))
      ELSE NULL
    END
  FROM upd u
  JOIN public.questions q ON q.id = u.qid;
END;
$$;
REVOKE ALL ON FUNCTION public.reveal_answers_bulk(bigint, bigint[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reveal_answers_bulk(bigint, bigint[]) TO authenticated;

-- 2) Missing indexes for the app's hot filters/orders.
--    (Baseline already covers most FK columns; these are the gaps.)
CREATE INDEX IF NOT EXISTS idx_attempts_test_status ON public.test_attempts (test_id, status);
CREATE INDEX IF NOT EXISTS idx_attempts_student_submitted ON public.test_attempts (student_id, submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_questions_created ON public.questions (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_questions_class_created ON public.questions (class_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tests_status_class ON public.tests (status, class_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON public.notifications (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_attendance_class_date_slot ON public.attendance (class_id, on_date, session_slot);
CREATE INDEX IF NOT EXISTS idx_announcements_created ON public.announcements (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_doubts_status_created ON public.doubts (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_profiles_role_created ON public.profiles (role, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_live_classes_class_starts ON public.live_classes (class_id, starts_at);
CREATE INDEX IF NOT EXISTS idx_fee_records_period ON public.fee_records (period) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_notes_class_created ON public.notes (class_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_materials_class_created ON public.materials (class_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_assignments_class_created ON public.assignments (class_id, created_at DESC);
