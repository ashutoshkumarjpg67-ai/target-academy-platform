-- Target Academy — security/engine fixes (21 Dec 2026, user order: sab theek karo)
-- Source: full-scan-21dec/REPORT.md + security-engine.md
-- Project ref: atdynurhryjqawvqhvan
-- Idempotent: dobara chalane par bhi safe hai.
--
-- Maujooda haal jo pehle note kiya gaya (badlav se pehle, 21 Dec 2026):
--   * attempt_responses par ek hi trigger: ta_guard_response
--     BEFORE INSERT OR UPDATE -> public.ta_guard_response()
--     (current_user authenticated/anon na ho to turant RETURN NEW, isliye
--      SECURITY DEFINER submit_attempt/grade_response/ta_finalize_stale_attempts
--      owner=postgres hone se is guard se bahar rehte hain.)
--   * attempt_responses policies (sab authenticated):
--     ta_active_account (restrictive, ALL), ta_responses_read (SELECT apna/staff),
--     ta_responses_insert / ta_responses_update (sirf apna in_progress attempt).
--     DELETE policy nahi hai.
--   * test_attempts triggers: ta_guard_attempt_start BEFORE INSERT,
--     ta_stale_cleanup_on_attempt_start AFTER INSERT, trg_guard_late_submit BEFORE UPDATE.
--   * Buckets: avatars/materials/notes-files/submissions private, images PUBLIC,
--     kisi par file_size_limit/allowed_mime_types nahi. Objects sirf avatars me
--     15 (sab image/jpeg, sabse bada 317144 bytes); baaki buckets khaali.
--     questions.image_path wale questions: 0.
--   * anon + authenticated ko 33 public tables par TRUNCATE/TRIGGER/REFERENCES
--     (+ relacl me MAINTAIN bhi) grant tha.

begin;

-- =====================================================================
-- 1. Student subjective/objective nakli marks band
--    Non-staff (student/guardian) ke INSERT/UPDATE par is_correct aur
--    marks_awarded hamesha NULL rahenge. In_progress attempt par koi
--    legit marks hote hi nahi: objective marks submit_attempt likhta hai,
--    subjective marks grade_response (staff, submit ke baad) likhta hai —
--    dono SECURITY DEFINER (owner postgres) hain, isliye upar wala
--    current_user wala early-return unhe chhoota hi nahi.
--    Practice lock (ta_feedback_revealed + instant_feedback objective lock)
--    bilkul waisa hi rakha hai jaisa pehle tha.
-- =====================================================================
create or replace function public.ta_guard_response()
returns trigger
language plpgsql
set search_path to ''
as $function$
DECLARE
  v_instant boolean;
  v_qtype text;
BEGIN
  IF current_user NOT IN ('authenticated', 'anon') THEN RETURN NEW; END IF;
  PERFORM private.ta_require_answer_window(NEW.attempt_id, NEW.question_id);
  -- Marks sirf staff/server deta hai. Student apne response me nakli
  -- is_correct/marks_awarded bhar kar review/pending-grading screen par
  -- nakli marks nahi dikha sakta; submit par objective marks waise bhi
  -- dobara gine jaate hain aur subjective teacher hi grade karta hai.
  IF NOT COALESCE((SELECT private.is_staff()), false) THEN
    NEW.is_correct := NULL;
    NEW.marks_awarded := NULL;
  END IF;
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
      -- questions par student ki RLS hai, isliye seedha JOIN khaali aata tha
      -- aur ye lock kabhi lagta hi nahi tha; helper SECURITY DEFINER hai.
      SELECT instant_feedback, qtype INTO v_instant, v_qtype
        FROM private.ta_response_lock_info(NEW.attempt_id, NEW.question_id);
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
$function$;

-- Pehle se pade in_progress marks saaf karo (21 Dec ko 3 rows thi, teeno
-- objective, koi subjective nahi). In_progress par legit marks hote nahi;
-- submit/stale-finalize par objective marks dobara gin kar likhe jayenge,
-- isliye kisi ka score nahi ghatega.
update public.attempt_responses ar
set is_correct = null, marks_awarded = null
from public.test_attempts a
where a.id = ar.attempt_id
  and a.status = 'in_progress'
  and (ar.is_correct is not null or ar.marks_awarded is not null);

-- 1b. Practice lock ki instant_feedback wali shakha asal me mari hui thi:
--     ta_guard_response SECURITY INVOKER hai aur uska
--     test_attempts JOIN tests JOIN questions wala SELECT student ke liye
--     questions ki RLS (sirf staff) se khaali aa jaata tha, isliye
--     v_instant/v_qtype NULL reh jaate the aur lock lagta hi nahi tha
--     (rollback test me saboot mila; ta_feedback_revealed wali shakha
--     pehle se kaam kar rahi thi). Lock info ab ek chhote SECURITY DEFINER
--     private helper se aati hai — sirf apne attempt (ya staff) ke liye,
--     sirf instant_feedback + qtype, koi jawab/explanation nahi.
create or replace function private.ta_response_lock_info(p_attempt_id bigint, p_question_id bigint)
returns table(instant_feedback boolean, qtype text)
language sql
stable
security definer
set search_path to ''
as $$
  select t.instant_feedback, q.qtype
  from public.test_attempts a
  join public.tests t on t.id = a.test_id
  join public.questions q on q.id = p_question_id
  where a.id = p_attempt_id
    and (a.student_id = auth.uid() or private.is_staff())
$$;
revoke all on function private.ta_response_lock_info(bigint, bigint) from public, anon;
grant execute on function private.ta_response_lock_info(bigint, bigint) to authenticated;

-- =====================================================================
-- 2. Stale attempt safai ka kram theek
--    Pehle cleanup AFTER INSERT tha aur parallel-guard BEFORE INSERT —
--    apna 30+ din purana in_progress attempt naye attempt ko rok deta tha
--    aur cleanup chalta hi nahi tha. Ab guard ke andar, parallel/max-attempts
--    check se PEHLE ta_finalize_stale_attempts() chalta hai (wahi purana
--    scoring niyam: jawab wala auto_submitted, khaali wala delete).
--    Cleanup fail ho jaye to bhi naya attempt usi wajah se nahi rukega
--    (exception swallow, purana vyavhaar); parallel check phir bhi lagega.
--    AFTER INSERT wala purana cleanup trigger safety-net ke roop me rakha hai.
-- =====================================================================
create or replace function public.ta_guard_attempt_start()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
DECLARE t public.tests; n int; ts timestamptz;
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;
  IF NEW.student_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Not your attempt'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.test_id::text || ':' || NEW.student_id::text, 0));
  SELECT * INTO STRICT t FROM public.tests WHERE id = NEW.test_id;
  ts := clock_timestamp();
  IF t.status <> 'published' OR NOT (public.is_staff() OR public.enrolled_in(t.class_id))
     OR t.starts_at > ts OR t.ends_at <= ts
     OR EXISTS (SELECT 1 FROM public.classes c WHERE c.id=t.class_id AND c.archived_at IS NOT NULL) THEN RAISE EXCEPTION 'Test is not open'; END IF;
  -- 30+ din purana in_progress attempt pehle finalize karo, taaki wahi
  -- purana attempt neeche wale parallel check me naye attempt ko na roke
  -- aur khaali purana attempt max_attempts ki jagah bhi na ghare.
  BEGIN
    PERFORM public.ta_finalize_stale_attempts();
  EXCEPTION WHEN OTHERS THEN
    -- Cleanup kabhi student ka test start na roke.
    NULL;
  END;
  SELECT count(*) INTO n FROM public.test_attempts a WHERE a.test_id=t.id AND a.student_id=NEW.student_id;
  IF t.max_attempts > 0 AND n >= t.max_attempts THEN RAISE EXCEPTION 'No attempts remaining'; END IF;
  IF EXISTS (SELECT 1 FROM public.test_attempts a WHERE a.test_id=t.id AND a.student_id=NEW.student_id AND a.status='in_progress') THEN
    RAISE EXCEPTION 'Resume or submit the existing attempt';
  END IF;
  NEW.started_at := ts;
  RETURN NEW;
END;
$function$;

-- =====================================================================
-- 4. Storage buckets — size/mime limit
--    images bucket PUBLIC hi rakha hai, private NAHI kiya: app ka
--    admin-changeable coaching logo isi bucket se public URL
--    (/storage/v1/object/public/images/branding/logo.png, js/branding.js)
--    se padha jaata hai, login screen par bhi, aur storage.objects par
--    images ke liye SELECT policy hai hi nahi — private karte hi logo
--    feature toot jayega (bundled icon par fallback ho jayega).
--    Bucket abhi khaali hai aur upload sirf staff kar sakta hai
--    (staff upload/update/delete files policies), isliye public hone ka
--    risk sirf logo tak seemit hai. Is bucket me sensitive image kabhi
--    mat daalna.
--    Mime limit sirf wahan lagaya jahan app sirf photo bhejta hai
--    (avatars/images, browser me compress hokar jpeg banti hai).
--    materials/notes-files (staff ke PDF/doc/image) aur submissions
--    (student ka homework — photo/PDF/doc kuch bhi) par mime khula rakha
--    hai taaki koi legit file type reject na ho; sirf size limit hai.
-- =====================================================================
update storage.buckets
set file_size_limit = 5242880,  -- 5 MB
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif']
where id = 'avatars';

update storage.buckets
set file_size_limit = 5242880,  -- 5 MB (logo; svg logo bhi chal sake isliye svg shamil)
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif', 'image/svg+xml']
where id = 'images';

update storage.buckets set file_size_limit = 52428800 where id = 'materials';    -- 50 MB
update storage.buckets set file_size_limit = 52428800 where id = 'notes-files';  -- 50 MB
update storage.buckets set file_size_limit = 26214400 where id = 'submissions';  -- 25 MB

-- =====================================================================
-- 5. Bache hue grants revoke
--    TRUNCATE/TRIGGER/REFERENCES (+ MAINTAIN) anon/authenticated ko
--    app me kabhi chahiye hi nahi (REST se ye chal bhi nahi sakte).
--    SELECT/INSERT/UPDATE/DELETE bilkul nahi chhooe — sab RLS ke peeche
--    pehle jaise hi hain.
-- =====================================================================
revoke truncate, trigger, references, maintain on all tables in schema public from anon, authenticated;

-- Aage postgres dwara bane naye tables par ye grants dobara na aayein.
-- (supabase_admin ke default privileges badalne ki permission postgres ko
--  nahi hai — 42501 — isliye dashboard se bane table par ye phir aa sakte
--  hain; tab upar wala revoke dobara chalana hoga.)
alter default privileges for role postgres in schema public
  revoke truncate, trigger, references, maintain on tables from anon, authenticated;

commit;
