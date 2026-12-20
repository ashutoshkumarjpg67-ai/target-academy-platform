-- Optimize all public RLS policies:
-- 1. Scope every policy explicitly TO authenticated
-- 2. Wrap auth.uid() and private.* helpers in (SELECT ...) for initPlan caching
-- 3. Consolidate permissive policies to at most one per (table, role, action)

-- academic_sessions
DROP POLICY IF EXISTS ta_active_account ON public.academic_sessions;
DROP POLICY IF EXISTS academic_sessions_read ON public.academic_sessions;
DROP POLICY IF EXISTS academic_sessions_staff_write ON public.academic_sessions;
CREATE POLICY ta_active_account ON public.academic_sessions AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT private.ta_account_active())) WITH CHECK ((SELECT private.ta_account_active()));
CREATE POLICY academic_sessions_read ON public.academic_sessions FOR SELECT TO authenticated USING ((SELECT auth.uid()) IS NOT NULL);
CREATE POLICY academic_sessions_staff_insert ON public.academic_sessions FOR INSERT TO authenticated WITH CHECK ((SELECT private.is_staff()));
CREATE POLICY academic_sessions_staff_update ON public.academic_sessions FOR UPDATE TO authenticated USING ((SELECT private.is_staff())) WITH CHECK ((SELECT private.is_staff()));
CREATE POLICY academic_sessions_staff_delete ON public.academic_sessions FOR DELETE TO authenticated USING ((SELECT private.is_staff()));

-- announcements
DROP POLICY IF EXISTS ta_active_account ON public.announcements;
DROP POLICY IF EXISTS announcements_read ON public.announcements;
DROP POLICY IF EXISTS announcements_write ON public.announcements;
CREATE POLICY ta_active_account ON public.announcements AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT private.ta_account_active())) WITH CHECK ((SELECT private.ta_account_active()));
CREATE POLICY announcements_read ON public.announcements FOR SELECT TO authenticated USING ((class_id IS NULL) OR private.enrolled_in(class_id) OR (SELECT private.is_staff()));
CREATE POLICY announcements_insert ON public.announcements FOR INSERT TO authenticated WITH CHECK ((SELECT private.is_staff()));
CREATE POLICY announcements_update ON public.announcements FOR UPDATE TO authenticated USING ((SELECT private.is_staff())) WITH CHECK ((SELECT private.is_staff()));
CREATE POLICY announcements_delete ON public.announcements FOR DELETE TO authenticated USING ((SELECT private.is_staff()));

-- assignments
DROP POLICY IF EXISTS ta_active_account ON public.assignments;
DROP POLICY IF EXISTS assignments_read ON public.assignments;
DROP POLICY IF EXISTS assignments_write ON public.assignments;
CREATE POLICY ta_active_account ON public.assignments AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT private.ta_account_active())) WITH CHECK ((SELECT private.ta_account_active()));
CREATE POLICY assignments_read ON public.assignments FOR SELECT TO authenticated USING ((SELECT private.is_staff()) OR ((status = 'published'::text) AND private.enrolled_in(class_id)));
CREATE POLICY assignments_insert ON public.assignments FOR INSERT TO authenticated WITH CHECK ((teacher_id = (SELECT auth.uid())) OR ((SELECT private.my_role()) = 'admin'::public.user_role));
CREATE POLICY assignments_update ON public.assignments FOR UPDATE TO authenticated USING ((teacher_id = (SELECT auth.uid())) OR ((SELECT private.my_role()) = 'admin'::public.user_role)) WITH CHECK ((teacher_id = (SELECT auth.uid())) OR ((SELECT private.my_role()) = 'admin'::public.user_role));
CREATE POLICY assignments_delete ON public.assignments FOR DELETE TO authenticated USING ((teacher_id = (SELECT auth.uid())) OR ((SELECT private.my_role()) = 'admin'::public.user_role));

-- attempt_responses
DROP POLICY IF EXISTS ta_active_account ON public.attempt_responses;
DROP POLICY IF EXISTS ta_responses_read ON public.attempt_responses;
DROP POLICY IF EXISTS ta_responses_insert ON public.attempt_responses;
DROP POLICY IF EXISTS ta_responses_update ON public.attempt_responses;
CREATE POLICY ta_active_account ON public.attempt_responses AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT private.ta_account_active())) WITH CHECK ((SELECT private.ta_account_active()));
CREATE POLICY ta_responses_read ON public.attempt_responses FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.test_attempts a WHERE a.id = attempt_responses.attempt_id AND (a.student_id = (SELECT auth.uid()) OR (SELECT private.is_staff()))));
CREATE POLICY ta_responses_insert ON public.attempt_responses FOR INSERT TO authenticated WITH CHECK (EXISTS (SELECT 1 FROM public.test_attempts a WHERE a.id = attempt_responses.attempt_id AND a.student_id = (SELECT auth.uid()) AND a.status = 'in_progress'::text));
CREATE POLICY ta_responses_update ON public.attempt_responses FOR UPDATE TO authenticated USING (EXISTS (SELECT 1 FROM public.test_attempts a WHERE a.id = attempt_responses.attempt_id AND a.student_id = (SELECT auth.uid()) AND a.status = 'in_progress'::text)) WITH CHECK (EXISTS (SELECT 1 FROM public.test_attempts a WHERE a.id = attempt_responses.attempt_id AND a.student_id = (SELECT auth.uid()) AND a.status = 'in_progress'::text));

-- attendance
DROP POLICY IF EXISTS ta_active_account ON public.attendance;
DROP POLICY IF EXISTS attendance_admin_read ON public.attendance;
DROP POLICY IF EXISTS attendance_own_read ON public.attendance;
DROP POLICY IF EXISTS attendance_teacher_read ON public.attendance;
DROP POLICY IF EXISTS attendance_admin_write ON public.attendance;
DROP POLICY IF EXISTS attendance_teacher_write ON public.attendance;
CREATE POLICY ta_active_account ON public.attendance AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT private.ta_account_active())) WITH CHECK ((SELECT private.ta_account_active()));
CREATE POLICY attendance_read ON public.attendance FOR SELECT TO authenticated USING (((SELECT private.my_role()) = 'admin'::public.user_role) OR private.teacher_teaches_class((SELECT auth.uid()), class_id) OR (student_id = (SELECT auth.uid())) OR EXISTS (SELECT 1 FROM public.guardian_links g WHERE g.guardian_id = (SELECT auth.uid()) AND g.student_id = attendance.student_id));
CREATE POLICY attendance_insert ON public.attendance FOR INSERT TO authenticated WITH CHECK (((SELECT private.my_role()) = 'admin'::public.user_role) OR private.teacher_teaches_class((SELECT auth.uid()), class_id));
CREATE POLICY attendance_update ON public.attendance FOR UPDATE TO authenticated USING (((SELECT private.my_role()) = 'admin'::public.user_role) OR private.teacher_teaches_class((SELECT auth.uid()), class_id)) WITH CHECK (((SELECT private.my_role()) = 'admin'::public.user_role) OR private.teacher_teaches_class((SELECT auth.uid()), class_id));
CREATE POLICY attendance_delete ON public.attendance FOR DELETE TO authenticated USING (((SELECT private.my_role()) = 'admin'::public.user_role) OR private.teacher_teaches_class((SELECT auth.uid()), class_id));

-- audit_logs
DROP POLICY IF EXISTS ta_active_account ON public.audit_logs;
DROP POLICY IF EXISTS audit_admin_read ON public.audit_logs;
CREATE POLICY ta_active_account ON public.audit_logs AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT private.ta_account_active())) WITH CHECK ((SELECT private.ta_account_active()));
CREATE POLICY audit_admin_read ON public.audit_logs FOR SELECT TO authenticated USING ((SELECT private.my_role()) = 'admin'::public.user_role);

-- batches
DROP POLICY IF EXISTS ta_active_account ON public.batches;
DROP POLICY IF EXISTS batches_read ON public.batches;
DROP POLICY IF EXISTS batches_staff_write ON public.batches;
CREATE POLICY ta_active_account ON public.batches AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT private.ta_account_active())) WITH CHECK ((SELECT private.ta_account_active()));
CREATE POLICY batches_read ON public.batches FOR SELECT TO authenticated USING ((SELECT auth.uid()) IS NOT NULL);
CREATE POLICY batches_staff_insert ON public.batches FOR INSERT TO authenticated WITH CHECK ((SELECT private.is_staff()));
CREATE POLICY batches_staff_update ON public.batches FOR UPDATE TO authenticated USING ((SELECT private.is_staff())) WITH CHECK ((SELECT private.is_staff()));
CREATE POLICY batches_staff_delete ON public.batches FOR DELETE TO authenticated USING ((SELECT private.is_staff()));

-- bookmarks
DROP POLICY IF EXISTS ta_active_account ON public.bookmarks;
DROP POLICY IF EXISTS bookmarks_own ON public.bookmarks;
CREATE POLICY ta_active_account ON public.bookmarks AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT private.ta_account_active())) WITH CHECK ((SELECT private.ta_account_active()));
CREATE POLICY bookmarks_own ON public.bookmarks FOR ALL TO authenticated USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));

-- chapters
DROP POLICY IF EXISTS ta_active_account ON public.chapters;
DROP POLICY IF EXISTS chapters_read ON public.chapters;
DROP POLICY IF EXISTS chapters_staff_write ON public.chapters;
CREATE POLICY ta_active_account ON public.chapters AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT private.ta_account_active())) WITH CHECK ((SELECT private.ta_account_active()));
CREATE POLICY chapters_read ON public.chapters FOR SELECT TO authenticated USING ((SELECT private.is_staff()) OR EXISTS (SELECT 1 FROM public.subjects s WHERE s.id = chapters.subject_id AND private.enrolled_in(s.class_id)));
CREATE POLICY chapters_staff_insert ON public.chapters FOR INSERT TO authenticated WITH CHECK ((SELECT private.is_staff()));
CREATE POLICY chapters_staff_update ON public.chapters FOR UPDATE TO authenticated USING ((SELECT private.is_staff())) WITH CHECK ((SELECT private.is_staff()));
CREATE POLICY chapters_staff_delete ON public.chapters FOR DELETE TO authenticated USING ((SELECT private.is_staff()));

-- classes
DROP POLICY IF EXISTS ta_active_account ON public.classes;
DROP POLICY IF EXISTS classes_read ON public.classes;
DROP POLICY IF EXISTS classes_staff_write ON public.classes;
CREATE POLICY ta_active_account ON public.classes AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT private.ta_account_active())) WITH CHECK ((SELECT private.ta_account_active()));
CREATE POLICY classes_read ON public.classes FOR SELECT TO authenticated USING ((SELECT private.is_staff()) OR private.enrolled_in(id));
CREATE POLICY classes_staff_insert ON public.classes FOR INSERT TO authenticated WITH CHECK ((SELECT private.is_staff()));
CREATE POLICY classes_staff_update ON public.classes FOR UPDATE TO authenticated USING ((SELECT private.is_staff())) WITH CHECK ((SELECT private.is_staff()));
CREATE POLICY classes_staff_delete ON public.classes FOR DELETE TO authenticated USING ((SELECT private.is_staff()));

-- content_progress
DROP POLICY IF EXISTS ta_active_account ON public.content_progress;
DROP POLICY IF EXISTS progress_own ON public.content_progress;
CREATE POLICY ta_active_account ON public.content_progress AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT private.ta_account_active())) WITH CHECK ((SELECT private.ta_account_active()));
CREATE POLICY progress_own ON public.content_progress FOR ALL TO authenticated USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));

-- doubts
DROP POLICY IF EXISTS ta_active_account ON public.doubts;
DROP POLICY IF EXISTS doubts_own ON public.doubts;
DROP POLICY IF EXISTS doubts_insert ON public.doubts;
DROP POLICY IF EXISTS doubts_staff_answer ON public.doubts;
CREATE POLICY ta_active_account ON public.doubts AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT private.ta_account_active())) WITH CHECK ((SELECT private.ta_account_active()));
CREATE POLICY doubts_own ON public.doubts FOR SELECT TO authenticated USING ((student_id = (SELECT auth.uid())) OR (SELECT private.is_staff()));
CREATE POLICY doubts_insert ON public.doubts FOR INSERT TO authenticated WITH CHECK ((student_id = (SELECT auth.uid())) AND (status = 'open'::text) AND (answer_text IS NULL) AND (answered_by IS NULL) AND (answered_at IS NULL) AND (ai_answer IS NULL) AND (ai_answered_at IS NULL));
CREATE POLICY doubts_staff_answer ON public.doubts FOR UPDATE TO authenticated USING ((SELECT private.is_staff()) OR (student_id = (SELECT auth.uid()))) WITH CHECK ((SELECT private.is_staff()) OR (student_id = (SELECT auth.uid())));

-- enrollments
DROP POLICY IF EXISTS ta_active_account ON public.enrollments;
DROP POLICY IF EXISTS enroll_admin_read ON public.enrollments;
DROP POLICY IF EXISTS enroll_own_read ON public.enrollments;
DROP POLICY IF EXISTS enroll_teacher_read ON public.enrollments;
DROP POLICY IF EXISTS enroll_admin_write ON public.enrollments;
DROP POLICY IF EXISTS enroll_teacher_write ON public.enrollments;
CREATE POLICY ta_active_account ON public.enrollments AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT private.ta_account_active())) WITH CHECK ((SELECT private.ta_account_active()));
CREATE POLICY enroll_read ON public.enrollments FOR SELECT TO authenticated USING (((SELECT private.my_role()) = 'admin'::public.user_role) OR private.teacher_teaches_class((SELECT auth.uid()), class_id) OR (user_id = (SELECT auth.uid())));
CREATE POLICY enroll_insert ON public.enrollments FOR INSERT TO authenticated WITH CHECK (((SELECT private.my_role()) = 'admin'::public.user_role) OR private.teacher_teaches_class((SELECT auth.uid()), class_id));
CREATE POLICY enroll_update ON public.enrollments FOR UPDATE TO authenticated USING (((SELECT private.my_role()) = 'admin'::public.user_role) OR private.teacher_teaches_class((SELECT auth.uid()), class_id)) WITH CHECK (((SELECT private.my_role()) = 'admin'::public.user_role) OR private.teacher_teaches_class((SELECT auth.uid()), class_id));
CREATE POLICY enroll_delete ON public.enrollments FOR DELETE TO authenticated USING (((SELECT private.my_role()) = 'admin'::public.user_role) OR private.teacher_teaches_class((SELECT auth.uid()), class_id));

-- fee_payments
DROP POLICY IF EXISTS ta_active_account ON public.fee_payments;
DROP POLICY IF EXISTS fee_payments_admin_read ON public.fee_payments;
DROP POLICY IF EXISTS fee_payments_own_read ON public.fee_payments;
DROP POLICY IF EXISTS fee_payments_teacher_read ON public.fee_payments;
CREATE POLICY ta_active_account ON public.fee_payments AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT private.ta_account_active())) WITH CHECK ((SELECT private.ta_account_active()));
CREATE POLICY fee_payments_read ON public.fee_payments FOR SELECT TO authenticated USING (((SELECT private.my_role()) = 'admin'::public.user_role) OR (student_id = (SELECT auth.uid())) OR EXISTS (SELECT 1 FROM public.guardian_links g WHERE g.guardian_id = (SELECT auth.uid()) AND g.student_id = fee_payments.student_id) OR EXISTS (SELECT 1 FROM public.fee_records fr WHERE fr.id = fee_payments.fee_record_id AND private.teacher_teaches_class((SELECT auth.uid()), fr.class_id)));

-- fee_plans
DROP POLICY IF EXISTS ta_active_account ON public.fee_plans;
DROP POLICY IF EXISTS fee_plans_admin_all ON public.fee_plans;
DROP POLICY IF EXISTS fee_plans_teacher_insert ON public.fee_plans;
DROP POLICY IF EXISTS fee_plans_teacher_select ON public.fee_plans;
DROP POLICY IF EXISTS fee_plans_teacher_update ON public.fee_plans;
CREATE POLICY ta_active_account ON public.fee_plans AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT private.ta_account_active())) WITH CHECK ((SELECT private.ta_account_active()));
CREATE POLICY fee_plans_read ON public.fee_plans FOR SELECT TO authenticated USING (((SELECT private.my_role()) = 'admin'::public.user_role) OR private.teacher_teaches_class((SELECT auth.uid()), class_id));
CREATE POLICY fee_plans_insert ON public.fee_plans FOR INSERT TO authenticated WITH CHECK (((SELECT private.my_role()) = 'admin'::public.user_role) OR private.teacher_teaches_class((SELECT auth.uid()), class_id));
CREATE POLICY fee_plans_update ON public.fee_plans FOR UPDATE TO authenticated USING (((SELECT private.my_role()) = 'admin'::public.user_role) OR private.teacher_teaches_class((SELECT auth.uid()), class_id)) WITH CHECK (((SELECT private.my_role()) = 'admin'::public.user_role) OR private.teacher_teaches_class((SELECT auth.uid()), class_id));
CREATE POLICY fee_plans_delete ON public.fee_plans FOR DELETE TO authenticated USING ((SELECT private.my_role()) = 'admin'::public.user_role);

-- fee_records
DROP POLICY IF EXISTS ta_active_account ON public.fee_records;
DROP POLICY IF EXISTS fee_records_admin_insert ON public.fee_records;
DROP POLICY IF EXISTS fee_records_teacher_insert ON public.fee_records;
DROP POLICY IF EXISTS fee_records_admin_select ON public.fee_records;
DROP POLICY IF EXISTS fee_records_own_read ON public.fee_records;
DROP POLICY IF EXISTS fee_records_teacher_select ON public.fee_records;
DROP POLICY IF EXISTS fee_records_admin_update ON public.fee_records;
DROP POLICY IF EXISTS fee_records_teacher_update ON public.fee_records;
CREATE POLICY ta_active_account ON public.fee_records AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT private.ta_account_active())) WITH CHECK ((SELECT private.ta_account_active()));
CREATE POLICY fee_records_read ON public.fee_records FOR SELECT TO authenticated USING (((SELECT private.my_role()) = 'admin'::public.user_role) OR private.teacher_teaches_class((SELECT auth.uid()), class_id) OR (student_id = (SELECT auth.uid())) OR EXISTS (SELECT 1 FROM public.guardian_links g WHERE g.guardian_id = (SELECT auth.uid()) AND g.student_id = fee_records.student_id));
CREATE POLICY fee_records_insert ON public.fee_records FOR INSERT TO authenticated WITH CHECK (((SELECT private.my_role()) = 'admin'::public.user_role) OR private.teacher_teaches_class((SELECT auth.uid()), class_id));
CREATE POLICY fee_records_update ON public.fee_records FOR UPDATE TO authenticated USING (((SELECT private.my_role()) = 'admin'::public.user_role) OR private.teacher_teaches_class((SELECT auth.uid()), class_id)) WITH CHECK (((SELECT private.my_role()) = 'admin'::public.user_role) OR private.teacher_teaches_class((SELECT auth.uid()), class_id));

-- guardian_links
DROP POLICY IF EXISTS ta_active_account ON public.guardian_links;
DROP POLICY IF EXISTS guardian_read ON public.guardian_links;
DROP POLICY IF EXISTS guardian_staff_write ON public.guardian_links;
CREATE POLICY ta_active_account ON public.guardian_links AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT private.ta_account_active())) WITH CHECK ((SELECT private.ta_account_active()));
CREATE POLICY guardian_read ON public.guardian_links FOR SELECT TO authenticated USING ((guardian_id = (SELECT auth.uid())) OR (student_id = (SELECT auth.uid())) OR (SELECT private.is_staff()));
CREATE POLICY guardian_staff_insert ON public.guardian_links FOR INSERT TO authenticated WITH CHECK ((SELECT private.is_staff()));
CREATE POLICY guardian_staff_update ON public.guardian_links FOR UPDATE TO authenticated USING ((SELECT private.is_staff())) WITH CHECK ((SELECT private.is_staff()));
CREATE POLICY guardian_staff_delete ON public.guardian_links FOR DELETE TO authenticated USING ((SELECT private.is_staff()));

-- holidays
DROP POLICY IF EXISTS ta_active_account ON public.holidays;
DROP POLICY IF EXISTS holidays_read ON public.holidays;
DROP POLICY IF EXISTS holidays_staff_write ON public.holidays;
CREATE POLICY ta_active_account ON public.holidays AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT private.ta_account_active())) WITH CHECK ((SELECT private.ta_account_active()));
CREATE POLICY holidays_read ON public.holidays FOR SELECT TO authenticated USING ((SELECT auth.uid()) IS NOT NULL);
CREATE POLICY holidays_staff_insert ON public.holidays FOR INSERT TO authenticated WITH CHECK ((SELECT private.is_staff()));
CREATE POLICY holidays_staff_update ON public.holidays FOR UPDATE TO authenticated USING ((SELECT private.is_staff())) WITH CHECK ((SELECT private.is_staff()));
CREATE POLICY holidays_staff_delete ON public.holidays FOR DELETE TO authenticated USING ((SELECT private.is_staff()));

-- live_classes
DROP POLICY IF EXISTS ta_active_account ON public.live_classes;
DROP POLICY IF EXISTS live_read ON public.live_classes;
DROP POLICY IF EXISTS live_write ON public.live_classes;
CREATE POLICY ta_active_account ON public.live_classes AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT private.ta_account_active())) WITH CHECK ((SELECT private.ta_account_active()));
CREATE POLICY live_read ON public.live_classes FOR SELECT TO authenticated USING ((SELECT private.is_staff()) OR private.enrolled_in(class_id));
CREATE POLICY live_insert ON public.live_classes FOR INSERT TO authenticated WITH CHECK ((SELECT private.is_staff()));
CREATE POLICY live_update ON public.live_classes FOR UPDATE TO authenticated USING ((SELECT private.is_staff())) WITH CHECK ((SELECT private.is_staff()));
CREATE POLICY live_delete ON public.live_classes FOR DELETE TO authenticated USING ((SELECT private.is_staff()));

-- materials
DROP POLICY IF EXISTS ta_active_account ON public.materials;
DROP POLICY IF EXISTS materials_read ON public.materials;
DROP POLICY IF EXISTS materials_write ON public.materials;
CREATE POLICY ta_active_account ON public.materials AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT private.ta_account_active())) WITH CHECK ((SELECT private.ta_account_active()));
CREATE POLICY materials_read ON public.materials FOR SELECT TO authenticated USING ((SELECT private.is_staff()) OR ((status = 'published'::text) AND private.enrolled_in(class_id)));
CREATE POLICY materials_insert ON public.materials FOR INSERT TO authenticated WITH CHECK ((teacher_id = (SELECT auth.uid())) OR ((SELECT private.my_role()) = 'admin'::public.user_role));
CREATE POLICY materials_update ON public.materials FOR UPDATE TO authenticated USING ((teacher_id = (SELECT auth.uid())) OR ((SELECT private.my_role()) = 'admin'::public.user_role)) WITH CHECK ((teacher_id = (SELECT auth.uid())) OR ((SELECT private.my_role()) = 'admin'::public.user_role));
CREATE POLICY materials_delete ON public.materials FOR DELETE TO authenticated USING ((teacher_id = (SELECT auth.uid())) OR ((SELECT private.my_role()) = 'admin'::public.user_role));

-- notes
DROP POLICY IF EXISTS ta_active_account ON public.notes;
DROP POLICY IF EXISTS notes_read ON public.notes;
DROP POLICY IF EXISTS notes_write ON public.notes;
CREATE POLICY ta_active_account ON public.notes AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT private.ta_account_active())) WITH CHECK ((SELECT private.ta_account_active()));
CREATE POLICY notes_read ON public.notes FOR SELECT TO authenticated USING ((SELECT private.is_staff()) OR ((status = 'published'::text) AND private.enrolled_in(class_id)));
CREATE POLICY notes_insert ON public.notes FOR INSERT TO authenticated WITH CHECK ((teacher_id = (SELECT auth.uid())) OR ((SELECT private.my_role()) = 'admin'::public.user_role));
CREATE POLICY notes_update ON public.notes FOR UPDATE TO authenticated USING ((teacher_id = (SELECT auth.uid())) OR ((SELECT private.my_role()) = 'admin'::public.user_role)) WITH CHECK ((teacher_id = (SELECT auth.uid())) OR ((SELECT private.my_role()) = 'admin'::public.user_role));
CREATE POLICY notes_delete ON public.notes FOR DELETE TO authenticated USING ((teacher_id = (SELECT auth.uid())) OR ((SELECT private.my_role()) = 'admin'::public.user_role));

-- notifications
DROP POLICY IF EXISTS ta_active_account ON public.notifications;
DROP POLICY IF EXISTS notifications_own ON public.notifications;
DROP POLICY IF EXISTS notifications_staff_insert ON public.notifications;
CREATE POLICY ta_active_account ON public.notifications AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT private.ta_account_active())) WITH CHECK ((SELECT private.ta_account_active()));
CREATE POLICY notifications_read ON public.notifications FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY notifications_insert ON public.notifications FOR INSERT TO authenticated WITH CHECK ((user_id = (SELECT auth.uid())) OR (SELECT private.is_staff()));
CREATE POLICY notifications_update ON public.notifications FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY notifications_delete ON public.notifications FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

-- profiles
DROP POLICY IF EXISTS ta_active_account ON public.profiles;
DROP POLICY IF EXISTS profiles_admin_read ON public.profiles;
DROP POLICY IF EXISTS profiles_own_read ON public.profiles;
DROP POLICY IF EXISTS profiles_teacher_read ON public.profiles;
DROP POLICY IF EXISTS profiles_admin_write ON public.profiles;
DROP POLICY IF EXISTS profiles_self_update ON public.profiles;
CREATE POLICY ta_active_account ON public.profiles AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT private.ta_account_active())) WITH CHECK ((SELECT private.ta_account_active()));
CREATE POLICY profiles_read ON public.profiles FOR SELECT TO authenticated USING (((SELECT private.my_role()) = 'admin'::public.user_role) OR (id = (SELECT auth.uid())) OR EXISTS (SELECT 1 FROM public.enrollments e WHERE e.user_id = profiles.id AND private.teacher_teaches_class((SELECT auth.uid()), e.class_id)));
CREATE POLICY profiles_update ON public.profiles FOR UPDATE TO authenticated USING (((SELECT private.my_role()) = 'admin'::public.user_role) OR (id = (SELECT auth.uid()))) WITH CHECK (((SELECT private.my_role()) = 'admin'::public.user_role) OR (id = (SELECT auth.uid())));

-- push_subscriptions
DROP POLICY IF EXISTS ta_active_account ON public.push_subscriptions;
DROP POLICY IF EXISTS push_subs_own ON public.push_subscriptions;
CREATE POLICY ta_active_account ON public.push_subscriptions AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT private.ta_account_active())) WITH CHECK ((SELECT private.ta_account_active()));
CREATE POLICY push_subs_own ON public.push_subscriptions FOR ALL TO authenticated USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));

-- questions
DROP POLICY IF EXISTS ta_active_account ON public.questions;
DROP POLICY IF EXISTS questions_staff ON public.questions;
CREATE POLICY ta_active_account ON public.questions AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT private.ta_account_active())) WITH CHECK ((SELECT private.ta_account_active()));
CREATE POLICY questions_staff ON public.questions FOR ALL TO authenticated USING ((SELECT private.is_staff())) WITH CHECK ((SELECT private.is_staff()));

-- studio_generations
DROP POLICY IF EXISTS ta_active_account ON public.studio_generations;
DROP POLICY IF EXISTS studio_gen_own ON public.studio_generations;
CREATE POLICY ta_active_account ON public.studio_generations AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT private.ta_account_active())) WITH CHECK ((SELECT private.ta_account_active()));
CREATE POLICY studio_gen_own ON public.studio_generations FOR ALL TO authenticated USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));

-- subjects
DROP POLICY IF EXISTS ta_active_account ON public.subjects;
DROP POLICY IF EXISTS subjects_read ON public.subjects;
DROP POLICY IF EXISTS subjects_staff_write ON public.subjects;
CREATE POLICY ta_active_account ON public.subjects AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT private.ta_account_active())) WITH CHECK ((SELECT private.ta_account_active()));
CREATE POLICY subjects_read ON public.subjects FOR SELECT TO authenticated USING ((SELECT private.is_staff()) OR private.enrolled_in(class_id));
CREATE POLICY subjects_staff_insert ON public.subjects FOR INSERT TO authenticated WITH CHECK ((SELECT private.is_staff()));
CREATE POLICY subjects_staff_update ON public.subjects FOR UPDATE TO authenticated USING ((SELECT private.is_staff())) WITH CHECK ((SELECT private.is_staff()));
CREATE POLICY subjects_staff_delete ON public.subjects FOR DELETE TO authenticated USING ((SELECT private.is_staff()));

-- submissions
DROP POLICY IF EXISTS ta_active_account ON public.submissions;
DROP POLICY IF EXISTS submissions_admin_all ON public.submissions;
DROP POLICY IF EXISTS submissions_student_insert ON public.submissions;
DROP POLICY IF EXISTS submissions_student_select ON public.submissions;
DROP POLICY IF EXISTS submissions_teacher_select ON public.submissions;
DROP POLICY IF EXISTS submissions_student_update ON public.submissions;
DROP POLICY IF EXISTS submissions_teacher_update ON public.submissions;
CREATE POLICY ta_active_account ON public.submissions AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT private.ta_account_active())) WITH CHECK ((SELECT private.ta_account_active()));
CREATE POLICY submissions_read ON public.submissions FOR SELECT TO authenticated USING (((SELECT private.my_role()) = 'admin'::public.user_role) OR (student_id = (SELECT auth.uid())) OR EXISTS (SELECT 1 FROM public.assignments a WHERE a.id = submissions.assignment_id AND (a.teacher_id = (SELECT auth.uid()) OR private.teacher_teaches_class((SELECT auth.uid()), a.class_id))));
CREATE POLICY submissions_insert ON public.submissions FOR INSERT TO authenticated WITH CHECK (((SELECT private.my_role()) = 'admin'::public.user_role) OR ((student_id = (SELECT auth.uid())) AND (marks IS NULL) AND (feedback IS NULL) AND (status = 'submitted'::text) AND ((NULLIF(btrim(COALESCE(body, ''::text)), ''::text) IS NOT NULL) OR (file_path IS NOT NULL)) AND EXISTS (SELECT 1 FROM public.assignments a WHERE a.id = submissions.assignment_id AND a.status = 'published'::text AND private.enrolled_in(a.class_id))));
CREATE POLICY submissions_update ON public.submissions FOR UPDATE TO authenticated USING (((SELECT private.my_role()) = 'admin'::public.user_role) OR EXISTS (SELECT 1 FROM public.assignments a WHERE a.id = submissions.assignment_id AND (a.teacher_id = (SELECT auth.uid()) OR private.teacher_teaches_class((SELECT auth.uid()), a.class_id))) OR ((student_id = (SELECT auth.uid())) AND (status = ANY (ARRAY['submitted'::text, 'correction_requested'::text])))) WITH CHECK (((SELECT private.my_role()) = 'admin'::public.user_role) OR EXISTS (SELECT 1 FROM public.assignments a WHERE a.id = submissions.assignment_id AND (a.teacher_id = (SELECT auth.uid()) OR private.teacher_teaches_class((SELECT auth.uid()), a.class_id))) OR ((student_id = (SELECT auth.uid())) AND (status = ANY (ARRAY['submitted'::text, 'correction_requested'::text]))));
CREATE POLICY submissions_delete ON public.submissions FOR DELETE TO authenticated USING ((SELECT private.my_role()) = 'admin'::public.user_role);

-- test_attempts
DROP POLICY IF EXISTS ta_active_account ON public.test_attempts;
DROP POLICY IF EXISTS attempts_own_insert ON public.test_attempts;
DROP POLICY IF EXISTS attempts_admin_read ON public.test_attempts;
DROP POLICY IF EXISTS attempts_student_read ON public.test_attempts;
DROP POLICY IF EXISTS attempts_teacher_read ON public.test_attempts;
CREATE POLICY ta_active_account ON public.test_attempts AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT private.ta_account_active())) WITH CHECK ((SELECT private.ta_account_active()));
CREATE POLICY attempts_read ON public.test_attempts FOR SELECT TO authenticated USING (((SELECT private.my_role()) = 'admin'::public.user_role) OR (student_id = (SELECT auth.uid())) OR EXISTS (SELECT 1 FROM public.tests t WHERE t.id = test_attempts.test_id AND private.teacher_teaches_class((SELECT auth.uid()), t.class_id)));
CREATE POLICY attempts_own_insert ON public.test_attempts FOR INSERT TO authenticated WITH CHECK ((student_id = (SELECT auth.uid())) AND (status = 'in_progress'::text) AND (submitted_at IS NULL) AND (score IS NULL) AND (max_score IS NULL) AND (percent IS NULL) AND (passed IS NULL) AND (time_taken_seconds IS NULL));

-- test_questions
DROP POLICY IF EXISTS ta_active_account ON public.test_questions;
DROP POLICY IF EXISTS test_questions_staff ON public.test_questions;
CREATE POLICY ta_active_account ON public.test_questions AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT private.ta_account_active())) WITH CHECK ((SELECT private.ta_account_active()));
CREATE POLICY test_questions_staff ON public.test_questions FOR ALL TO authenticated USING ((SELECT private.is_staff())) WITH CHECK ((SELECT private.is_staff()));

-- tests
DROP POLICY IF EXISTS ta_active_account ON public.tests;
DROP POLICY IF EXISTS tests_student_read ON public.tests;
DROP POLICY IF EXISTS tests_staff_write ON public.tests;
CREATE POLICY ta_active_account ON public.tests AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT private.ta_account_active())) WITH CHECK ((SELECT private.ta_account_active()));
CREATE POLICY tests_student_read ON public.tests FOR SELECT TO authenticated USING ((SELECT private.is_staff()) OR ((status = 'published'::text) AND private.enrolled_in(class_id)));
CREATE POLICY tests_staff_insert ON public.tests FOR INSERT TO authenticated WITH CHECK ((teacher_id = (SELECT auth.uid())) OR ((SELECT private.my_role()) = 'admin'::public.user_role));
CREATE POLICY tests_staff_update ON public.tests FOR UPDATE TO authenticated USING ((teacher_id = (SELECT auth.uid())) OR ((SELECT private.my_role()) = 'admin'::public.user_role)) WITH CHECK ((teacher_id = (SELECT auth.uid())) OR ((SELECT private.my_role()) = 'admin'::public.user_role));
CREATE POLICY tests_staff_delete ON public.tests FOR DELETE TO authenticated USING ((teacher_id = (SELECT auth.uid())) OR ((SELECT private.my_role()) = 'admin'::public.user_role));

-- timetable_entries
DROP POLICY IF EXISTS ta_active_account ON public.timetable_entries;
DROP POLICY IF EXISTS timetable_entries_read ON public.timetable_entries;
DROP POLICY IF EXISTS timetable_entries_staff_write ON public.timetable_entries;
CREATE POLICY ta_active_account ON public.timetable_entries AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT private.ta_account_active())) WITH CHECK ((SELECT private.ta_account_active()));
CREATE POLICY timetable_entries_read ON public.timetable_entries FOR SELECT TO authenticated USING ((SELECT private.is_staff()) OR (class_id IS NULL) OR private.enrolled_in(class_id));
CREATE POLICY timetable_entries_staff_insert ON public.timetable_entries FOR INSERT TO authenticated WITH CHECK ((SELECT private.is_staff()));
CREATE POLICY timetable_entries_staff_update ON public.timetable_entries FOR UPDATE TO authenticated USING ((SELECT private.is_staff())) WITH CHECK ((SELECT private.is_staff()));
CREATE POLICY timetable_entries_staff_delete ON public.timetable_entries FOR DELETE TO authenticated USING ((SELECT private.is_staff()));

-- topics
DROP POLICY IF EXISTS ta_active_account ON public.topics;
DROP POLICY IF EXISTS topics_read ON public.topics;
DROP POLICY IF EXISTS topics_staff_write ON public.topics;
CREATE POLICY ta_active_account ON public.topics AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT private.ta_account_active())) WITH CHECK ((SELECT private.ta_account_active()));
CREATE POLICY topics_read ON public.topics FOR SELECT TO authenticated USING ((SELECT auth.uid()) IS NOT NULL);
CREATE POLICY topics_staff_insert ON public.topics FOR INSERT TO authenticated WITH CHECK ((SELECT private.is_staff()));
CREATE POLICY topics_staff_update ON public.topics FOR UPDATE TO authenticated USING ((SELECT private.is_staff())) WITH CHECK ((SELECT private.is_staff()));
CREATE POLICY topics_staff_delete ON public.topics FOR DELETE TO authenticated USING ((SELECT private.is_staff()));
