-- 21 Dec 2026: do loophole band (user order: "dono loophole theek karo").
--
-- Fix 1: tests table ki insert/update/delete policies sirf
-- teacher_id = auth.uid() check karti thi, role check nahi tha — student
-- API se apne naam par test bana/badla/mita sakta tha. Ab staff check
-- (private.is_staff() = admin ya teacher) bhi zaroori hai.
-- Purani policy (backup note):
--   tests_staff_insert/update/delete:
--   ((teacher_id = (SELECT auth.uid())) OR ((SELECT private.my_role()) = 'admin'))
--
-- Fix 2: Practice Mode answer lock. Pehla jawab final — feedback reveal
-- hone ke baad (ta_feedback_revealed) ya Practice test me pehle save hue
-- objective jawab ke baad answer badalna DB level par roka gaya hai,
-- taaki API se bhi cheating na ho. Exam mode (instant_feedback = false)
-- me submit se pehle jawab badalna pehle jaisa chalta rahega.
-- Short/descriptive jawab lock nahi hote (unka feedback teacher deta hai).

-- Fix 1 -----------------------------------------------------------------
DROP POLICY IF EXISTS tests_staff_insert ON public.tests;
CREATE POLICY tests_staff_insert ON public.tests
  FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT private.is_staff())
    AND ((teacher_id = (SELECT auth.uid()))
         OR ((SELECT private.my_role()) = 'admin'::public.user_role))
  );

DROP POLICY IF EXISTS tests_staff_update ON public.tests;
CREATE POLICY tests_staff_update ON public.tests
  FOR UPDATE TO authenticated
  USING (
    (SELECT private.is_staff())
    AND ((teacher_id = (SELECT auth.uid()))
         OR ((SELECT private.my_role()) = 'admin'::public.user_role))
  )
  WITH CHECK (
    (SELECT private.is_staff())
    AND ((teacher_id = (SELECT auth.uid()))
         OR ((SELECT private.my_role()) = 'admin'::public.user_role))
  );

DROP POLICY IF EXISTS tests_staff_delete ON public.tests;
CREATE POLICY tests_staff_delete ON public.tests
  FOR DELETE TO authenticated
  USING (
    (SELECT private.is_staff())
    AND ((teacher_id = (SELECT auth.uid()))
         OR ((SELECT private.my_role()) = 'admin'::public.user_role))
  );

-- Fix 2 -----------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.ta_guard_response() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_instant boolean;
  v_qtype text;
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;
  PERFORM private.ta_require_answer_window(NEW.attempt_id, NEW.question_id);
  IF TG_OP = 'UPDATE' THEN
    IF (NEW.attempt_id, NEW.question_id) IS DISTINCT FROM (OLD.attempt_id, OLD.question_id) THEN
      RAISE EXCEPTION 'Cannot move an answer';
    END IF;
    -- Feedback reveal ho chuka hai to lock flag kabhi peeche nahi jayega.
    IF OLD.ta_feedback_revealed THEN
      NEW.ta_feedback_revealed := true;
    END IF;
    IF NEW.answer IS DISTINCT FROM OLD.answer
       AND NOT COALESCE((SELECT private.is_staff()), false) THEN
      IF OLD.ta_feedback_revealed THEN
        RAISE EXCEPTION 'Answer is locked after feedback';
      END IF;
      SELECT t.instant_feedback, q.qtype INTO v_instant, v_qtype
        FROM public.test_attempts a
        JOIN public.tests t ON t.id = a.test_id
        JOIN public.questions q ON q.id = NEW.question_id
       WHERE a.id = NEW.attempt_id;
      IF COALESCE(v_instant, false)
         AND v_qtype IN ('mcq_single', 'mcq_multi', 'true_false', 'fill_blank')
         AND OLD.answer IS NOT NULL
         AND OLD.answer <> 'null'::jsonb
         AND OLD.answer <> '[]'::jsonb
         AND COALESCE(btrim(OLD.answer ->> 0), '') <> '' THEN
        RAISE EXCEPTION 'Answer is locked after feedback';
      END IF;
    END IF;
  END IF;
  NEW.answered_at := clock_timestamp();
  RETURN NEW;
END;
$$;
