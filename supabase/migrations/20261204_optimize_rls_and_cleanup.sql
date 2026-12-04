DROP POLICY IF EXISTS "academic_sessions_read" ON public."academic_sessions";
CREATE POLICY "academic_sessions_read" ON public."academic_sessions" AS PERMISSIVE FOR SELECT TO public
  USING (((select auth.uid()) IS NOT NULL));

DROP POLICY IF EXISTS "assignments_write" ON public."assignments";
CREATE POLICY "assignments_write" ON public."assignments" AS PERMISSIVE FOR ALL TO public
  USING (((teacher_id = (select auth.uid())) OR (my_role() = 'admin'::user_role)))
  WITH CHECK (((teacher_id = (select auth.uid())) OR (my_role() = 'admin'::user_role)));

DROP POLICY IF EXISTS "responses_via_attempt" ON public."attempt_responses";
CREATE POLICY "responses_via_attempt" ON public."attempt_responses" AS PERMISSIVE FOR ALL TO public
  USING ((EXISTS ( SELECT 1
   FROM test_attempts a
  WHERE ((a.id = attempt_responses.attempt_id) AND ((a.student_id = (select auth.uid())) OR is_staff())))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM test_attempts a
  WHERE ((a.id = attempt_responses.attempt_id) AND (a.student_id = (select auth.uid())) AND (a.status = 'in_progress'::text)))));

DROP POLICY IF EXISTS "attendance_own_read" ON public."attendance";
CREATE POLICY "attendance_own_read" ON public."attendance" AS PERMISSIVE FOR SELECT TO public
  USING (((student_id = (select auth.uid())) OR (EXISTS ( SELECT 1
   FROM guardian_links g
  WHERE ((g.guardian_id = (select auth.uid())) AND (g.student_id = attendance.student_id))))));

DROP POLICY IF EXISTS "attendance_teacher_read" ON public."attendance";
CREATE POLICY "attendance_teacher_read" ON public."attendance" AS PERMISSIVE FOR SELECT TO public
  USING (teacher_teaches_class((select auth.uid()), class_id));

DROP POLICY IF EXISTS "attendance_teacher_write" ON public."attendance";
CREATE POLICY "attendance_teacher_write" ON public."attendance" AS PERMISSIVE FOR ALL TO public
  USING (teacher_teaches_class((select auth.uid()), class_id))
  WITH CHECK (teacher_teaches_class((select auth.uid()), class_id));

DROP POLICY IF EXISTS "batches_read" ON public."batches";
CREATE POLICY "batches_read" ON public."batches" AS PERMISSIVE FOR SELECT TO public
  USING (((select auth.uid()) IS NOT NULL));

DROP POLICY IF EXISTS "bookmarks_own" ON public."bookmarks";
CREATE POLICY "bookmarks_own" ON public."bookmarks" AS PERMISSIVE FOR ALL TO public
  USING ((user_id = (select auth.uid())))
  WITH CHECK ((user_id = (select auth.uid())));

DROP POLICY IF EXISTS "progress_own" ON public."content_progress";
CREATE POLICY "progress_own" ON public."content_progress" AS PERMISSIVE FOR ALL TO public
  USING ((user_id = (select auth.uid())))
  WITH CHECK ((user_id = (select auth.uid())));

DROP POLICY IF EXISTS "doubts_insert" ON public."doubts";
CREATE POLICY "doubts_insert" ON public."doubts" AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((student_id = (select auth.uid())));

DROP POLICY IF EXISTS "doubts_own" ON public."doubts";
CREATE POLICY "doubts_own" ON public."doubts" AS PERMISSIVE FOR SELECT TO public
  USING (((student_id = (select auth.uid())) OR is_staff()));

DROP POLICY IF EXISTS "doubts_staff_answer" ON public."doubts";
CREATE POLICY "doubts_staff_answer" ON public."doubts" AS PERMISSIVE FOR UPDATE TO public
  USING ((is_staff() OR (student_id = (select auth.uid()))));

DROP POLICY IF EXISTS "enroll_own_read" ON public."enrollments";
CREATE POLICY "enroll_own_read" ON public."enrollments" AS PERMISSIVE FOR SELECT TO public
  USING ((user_id = (select auth.uid())));

DROP POLICY IF EXISTS "enroll_teacher_read" ON public."enrollments";
CREATE POLICY "enroll_teacher_read" ON public."enrollments" AS PERMISSIVE FOR SELECT TO public
  USING (teacher_teaches_class((select auth.uid()), class_id));

DROP POLICY IF EXISTS "enroll_teacher_write" ON public."enrollments";
CREATE POLICY "enroll_teacher_write" ON public."enrollments" AS PERMISSIVE FOR ALL TO public
  USING (teacher_teaches_class((select auth.uid()), class_id))
  WITH CHECK (teacher_teaches_class((select auth.uid()), class_id));

DROP POLICY IF EXISTS "fee_payments_own_read" ON public."fee_payments";
CREATE POLICY "fee_payments_own_read" ON public."fee_payments" AS PERMISSIVE FOR SELECT TO public
  USING (((student_id = (select auth.uid())) OR (EXISTS ( SELECT 1
   FROM guardian_links g
  WHERE ((g.guardian_id = (select auth.uid())) AND (g.student_id = fee_payments.student_id))))));

DROP POLICY IF EXISTS "fee_payments_teacher_read" ON public."fee_payments";
CREATE POLICY "fee_payments_teacher_read" ON public."fee_payments" AS PERMISSIVE FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM fee_records fr
  WHERE ((fr.id = fee_payments.fee_record_id) AND teacher_teaches_class((select auth.uid()), fr.class_id)))));

DROP POLICY IF EXISTS "fee_plans_teacher_insert" ON public."fee_plans";
CREATE POLICY "fee_plans_teacher_insert" ON public."fee_plans" AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (teacher_teaches_class((select auth.uid()), class_id));

DROP POLICY IF EXISTS "fee_plans_teacher_select" ON public."fee_plans";
CREATE POLICY "fee_plans_teacher_select" ON public."fee_plans" AS PERMISSIVE FOR SELECT TO public
  USING (teacher_teaches_class((select auth.uid()), class_id));

DROP POLICY IF EXISTS "fee_plans_teacher_update" ON public."fee_plans";
CREATE POLICY "fee_plans_teacher_update" ON public."fee_plans" AS PERMISSIVE FOR UPDATE TO public
  USING (teacher_teaches_class((select auth.uid()), class_id))
  WITH CHECK (teacher_teaches_class((select auth.uid()), class_id));

DROP POLICY IF EXISTS "fee_records_own_read" ON public."fee_records";
CREATE POLICY "fee_records_own_read" ON public."fee_records" AS PERMISSIVE FOR SELECT TO public
  USING (((student_id = (select auth.uid())) OR (EXISTS ( SELECT 1
   FROM guardian_links g
  WHERE ((g.guardian_id = (select auth.uid())) AND (g.student_id = fee_records.student_id))))));

DROP POLICY IF EXISTS "fee_records_teacher_insert" ON public."fee_records";
CREATE POLICY "fee_records_teacher_insert" ON public."fee_records" AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (teacher_teaches_class((select auth.uid()), class_id));

DROP POLICY IF EXISTS "fee_records_teacher_select" ON public."fee_records";
CREATE POLICY "fee_records_teacher_select" ON public."fee_records" AS PERMISSIVE FOR SELECT TO public
  USING (teacher_teaches_class((select auth.uid()), class_id));

DROP POLICY IF EXISTS "fee_records_teacher_update" ON public."fee_records";
CREATE POLICY "fee_records_teacher_update" ON public."fee_records" AS PERMISSIVE FOR UPDATE TO public
  USING (teacher_teaches_class((select auth.uid()), class_id))
  WITH CHECK (teacher_teaches_class((select auth.uid()), class_id));

DROP POLICY IF EXISTS "guardian_read" ON public."guardian_links";
CREATE POLICY "guardian_read" ON public."guardian_links" AS PERMISSIVE FOR SELECT TO public
  USING (((guardian_id = (select auth.uid())) OR (student_id = (select auth.uid())) OR is_staff()));

DROP POLICY IF EXISTS "holidays_read" ON public."holidays";
CREATE POLICY "holidays_read" ON public."holidays" AS PERMISSIVE FOR SELECT TO public
  USING (((select auth.uid()) IS NOT NULL));

DROP POLICY IF EXISTS "materials_write" ON public."materials";
CREATE POLICY "materials_write" ON public."materials" AS PERMISSIVE FOR ALL TO public
  USING (((teacher_id = (select auth.uid())) OR (my_role() = 'admin'::user_role)))
  WITH CHECK (((teacher_id = (select auth.uid())) OR (my_role() = 'admin'::user_role)));

DROP POLICY IF EXISTS "notes_write" ON public."notes";
CREATE POLICY "notes_write" ON public."notes" AS PERMISSIVE FOR ALL TO public
  USING (((teacher_id = (select auth.uid())) OR (my_role() = 'admin'::user_role)))
  WITH CHECK (((teacher_id = (select auth.uid())) OR (my_role() = 'admin'::user_role)));

DROP POLICY IF EXISTS "notifications_own" ON public."notifications";
CREATE POLICY "notifications_own" ON public."notifications" AS PERMISSIVE FOR ALL TO public
  USING ((user_id = (select auth.uid())))
  WITH CHECK ((user_id = (select auth.uid())));

DROP POLICY IF EXISTS "profiles_own_read" ON public."profiles";
CREATE POLICY "profiles_own_read" ON public."profiles" AS PERMISSIVE FOR SELECT TO public
  USING ((id = (select auth.uid())));

DROP POLICY IF EXISTS "profiles_self_update" ON public."profiles";
CREATE POLICY "profiles_self_update" ON public."profiles" AS PERMISSIVE FOR UPDATE TO public
  USING ((id = (select auth.uid())))
  WITH CHECK ((id = (select auth.uid())));

DROP POLICY IF EXISTS "profiles_teacher_read" ON public."profiles";
CREATE POLICY "profiles_teacher_read" ON public."profiles" AS PERMISSIVE FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM enrollments e
  WHERE ((e.user_id = profiles.id) AND teacher_teaches_class((select auth.uid()), e.class_id)))));

DROP POLICY IF EXISTS "push_subs_own" ON public."push_subscriptions";
CREATE POLICY "push_subs_own" ON public."push_subscriptions" AS PERMISSIVE FOR ALL TO public
  USING ((user_id = (select auth.uid())))
  WITH CHECK ((user_id = (select auth.uid())));

DROP POLICY IF EXISTS "studio_gen_own" ON public."studio_generations";
CREATE POLICY "studio_gen_own" ON public."studio_generations" AS PERMISSIVE FOR ALL TO public
  USING ((user_id = (select auth.uid())))
  WITH CHECK ((user_id = (select auth.uid())));

DROP POLICY IF EXISTS "submissions_student_insert" ON public."submissions";
CREATE POLICY "submissions_student_insert" ON public."submissions" AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((student_id = (select auth.uid())));

DROP POLICY IF EXISTS "submissions_student_select" ON public."submissions";
CREATE POLICY "submissions_student_select" ON public."submissions" AS PERMISSIVE FOR SELECT TO public
  USING ((student_id = (select auth.uid())));

DROP POLICY IF EXISTS "submissions_student_update" ON public."submissions";
CREATE POLICY "submissions_student_update" ON public."submissions" AS PERMISSIVE FOR UPDATE TO public
  USING ((student_id = (select auth.uid())))
  WITH CHECK ((student_id = (select auth.uid())));

DROP POLICY IF EXISTS "submissions_teacher_select" ON public."submissions";
CREATE POLICY "submissions_teacher_select" ON public."submissions" AS PERMISSIVE FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM assignments a
  WHERE ((a.id = submissions.assignment_id) AND ((a.teacher_id = (select auth.uid())) OR teacher_teaches_class((select auth.uid()), a.class_id))))));

DROP POLICY IF EXISTS "submissions_teacher_update" ON public."submissions";
CREATE POLICY "submissions_teacher_update" ON public."submissions" AS PERMISSIVE FOR UPDATE TO public
  USING ((EXISTS ( SELECT 1
   FROM assignments a
  WHERE ((a.id = submissions.assignment_id) AND ((a.teacher_id = (select auth.uid())) OR teacher_teaches_class((select auth.uid()), a.class_id))))))
  WITH CHECK ((EXISTS ( SELECT 1
   FROM assignments a
  WHERE ((a.id = submissions.assignment_id) AND ((a.teacher_id = (select auth.uid())) OR teacher_teaches_class((select auth.uid()), a.class_id))))));

DROP POLICY IF EXISTS "attempts_own_insert" ON public."test_attempts";
CREATE POLICY "attempts_own_insert" ON public."test_attempts" AS PERMISSIVE FOR INSERT TO public
  WITH CHECK (((student_id = (select auth.uid())) AND (status = 'in_progress'::text) AND (submitted_at IS NULL) AND (score IS NULL) AND (max_score IS NULL) AND (percent IS NULL) AND (passed IS NULL) AND (time_taken_seconds IS NULL) AND (is_staff() OR (EXISTS ( SELECT 1
   FROM tests t
  WHERE ((t.id = test_attempts.test_id) AND (t.status = 'published'::text) AND enrolled_in(t.class_id)))))));

DROP POLICY IF EXISTS "attempts_student_read" ON public."test_attempts";
CREATE POLICY "attempts_student_read" ON public."test_attempts" AS PERMISSIVE FOR SELECT TO public
  USING ((student_id = (select auth.uid())));

DROP POLICY IF EXISTS "attempts_teacher_read" ON public."test_attempts";
CREATE POLICY "attempts_teacher_read" ON public."test_attempts" AS PERMISSIVE FOR SELECT TO public
  USING ((EXISTS ( SELECT 1
   FROM tests t
  WHERE ((t.id = test_attempts.test_id) AND teacher_teaches_class((select auth.uid()), t.class_id)))));

DROP POLICY IF EXISTS "tests_staff_write" ON public."tests";
CREATE POLICY "tests_staff_write" ON public."tests" AS PERMISSIVE FOR ALL TO public
  USING (((teacher_id = (select auth.uid())) OR (my_role() = 'admin'::user_role)))
  WITH CHECK (((teacher_id = (select auth.uid())) OR (my_role() = 'admin'::user_role)));

DROP POLICY IF EXISTS "topics_read" ON public."topics";
CREATE POLICY "topics_read" ON public."topics" AS PERMISSIVE FOR SELECT TO public
  USING (((select auth.uid()) IS NOT NULL));

-- Clean up empty abandoned in_progress test attempts (>24h old, 0 answers)
DELETE FROM public.test_attempts a
WHERE a.status = 'in_progress'
  AND a.started_at < now() - interval '24 hours'
  AND NOT EXISTS (SELECT 1 FROM public.attempt_responses r WHERE r.attempt_id = a.id);
