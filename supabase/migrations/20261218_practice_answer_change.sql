-- Phase 1 (18 Dec 2026): practice mode me jawab badalne ki flexibility.
-- v86 trigger feedback reveal ke baad answer lock kar deta tha
-- ('Answer is locked after feedback'). Student flexibility ke liye lock
-- hataya gaya hai; baaki saare guard (deadline window, attempt ownership,
-- question-in-test) waise ke waise hain. Exam mode par koi asar nahi —
-- wahan reveal_answer chalta hi nahi.
-- NOTE: ye migration live DB par abhi apply NAHI hui hai. Apply hone tak
-- frontend jawab badal kar feedback turant update karta hai, lekin server
-- par purana jawab hi score hoga.
CREATE OR REPLACE FUNCTION public.ta_guard_response() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF current_user NOT IN ('authenticated','anon') THEN RETURN NEW; END IF;
  PERFORM public.ta_require_answer_window(NEW.attempt_id,NEW.question_id);
  IF TG_OP='UPDATE' THEN
    IF (NEW.attempt_id,NEW.question_id) IS DISTINCT FROM (OLD.attempt_id,OLD.question_id) THEN RAISE EXCEPTION 'Cannot move an answer'; END IF;
    -- v87: practice answer change allowed (lock removed).
  END IF;
  NEW.answered_at := clock_timestamp();
  RETURN NEW;
END;
$$;
