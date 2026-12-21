-- 21 Dec 2026 (v121): mcq_multi Practice lock ka DB hissa.
--
-- Pehle ta_guard_response Practice (instant_feedback) me pehle save hue
-- objective jawab ka koi bhi badlav rokta tha — mcq_multi me iska matlab
-- tha pehla option chunte hi selection band, dusra option jud hi nahi
-- sakta tha. Frontend ab multi-select ko Check Answer dabane par hi
-- save+reveal karta hai.
--
-- Badlav sirf itna: mcq_multi ka jawab feedback reveal (Check Answer)
-- se PEHLE badla ja sakta hai (Save & Exit / sync se partial selection
-- save ho jaye tab bhi). Reveal ke baad wala lock (ta_feedback_revealed)
-- sab qtype par pehle jaisa sakht hai. mcq_single / true_false /
-- fill_blank ka pehla-jawab lock bilkul nahi badla. Exam mode par koi
-- asar nahi.
--
-- NOTE: ye file repo record hai; live DB par apply karna alag kadam hai
-- (bank me abhi mcq_multi 0 hai, isliye apply se pehle koi asar nahi).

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
      -- v121: mcq_multi yahan nahi hai — Check Answer (reveal) se pehle
      -- selection badalna allowed hai; reveal ke baad upar wala lock hai.
      IF COALESCE(v_instant, false)
         AND v_qtype IN ('mcq_single', 'true_false', 'fill_blank')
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
