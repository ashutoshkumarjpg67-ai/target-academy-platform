-- Target Academy application schema, catalog snapshot from 2026-12-13.

-- Fresh Supabase project only. No data, Auth users, bucket objects, secrets or settings.

-- Do not apply on top of the old schema or the live project.

BEGIN;

SET LOCAL search_path = public, pg_catalog;

CREATE TYPE public.user_role AS ENUM ('admin','teacher','student','parent');

CREATE TABLE "public"."academic_sessions" (
  "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "starts_on" date,
  "ends_on" date,
  "is_current" boolean DEFAULT false NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "name" text NOT NULL
);

CREATE TABLE "public"."announcements" (
  "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "author_id" uuid,
  "class_id" bigint,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "title" text NOT NULL,
  "body" text,
  "category" text DEFAULT 'सूचना'::text NOT NULL
);

CREATE TABLE "public"."assignments" (
  "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "teacher_id" uuid NOT NULL,
  "class_id" bigint NOT NULL,
  "subject_id" bigint,
  "chapter_id" bigint,
  "material_id" bigint,
  "due_at" timestamptz,
  "max_marks" numeric,
  "allow_resubmit" boolean DEFAULT false NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "instructions" text,
  "status" text DEFAULT 'published'::text NOT NULL,
  "title" text NOT NULL
);

CREATE TABLE "public"."attempt_responses" (
  "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "attempt_id" bigint NOT NULL,
  "question_id" bigint NOT NULL,
  "answer" jsonb,
  "marked_for_review" boolean DEFAULT false NOT NULL,
  "is_correct" boolean,
  "marks_awarded" numeric,
  "answered_at" timestamptz DEFAULT now() NOT NULL
);

CREATE TABLE "public"."attendance" (
  "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "student_id" uuid NOT NULL,
  "class_id" bigint NOT NULL,
  "on_date" date NOT NULL,
  "marked_by" uuid,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "status" text NOT NULL
);

CREATE TABLE "public"."audit_logs" (
  "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "actor_id" uuid,
  "meta" jsonb,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "action" text NOT NULL,
  "entity" text,
  "entity_id" text
);

CREATE TABLE "public"."batches" (
  "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "class_id" bigint NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "name" text NOT NULL
);

CREATE TABLE "public"."bookmarks" (
  "user_id" uuid NOT NULL,
  "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "item_id" bigint NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "item_type" text NOT NULL
);

CREATE TABLE "public"."chapters" (
  "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "subject_id" bigint NOT NULL,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "name" text NOT NULL,
  "name_hi" text
);

CREATE TABLE "public"."classes" (
  "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "name" text NOT NULL
);

CREATE TABLE "public"."content_progress" (
  "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "user_id" uuid NOT NULL,
  "item_id" bigint NOT NULL,
  "completed" boolean DEFAULT false NOT NULL,
  "last_opened_at" timestamptz DEFAULT now() NOT NULL,
  "item_type" text NOT NULL
);

CREATE TABLE "public"."doubts" (
  "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "student_id" uuid NOT NULL,
  "class_id" bigint,
  "subject_id" bigint,
  "chapter_id" bigint,
  "answered_by" uuid,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "answered_at" timestamptz,
  "ai_answered_at" timestamptz,
  "question_text" text NOT NULL,
  "image_path" text,
  "answer_text" text,
  "status" text DEFAULT 'open'::text NOT NULL,
  "ai_answer" text
);

CREATE TABLE "public"."enrollments" (
  "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "user_id" uuid NOT NULL,
  "class_id" bigint NOT NULL,
  "batch_id" bigint,
  "session_id" bigint,
  "created_at" timestamptz DEFAULT now() NOT NULL
);

CREATE TABLE "public"."fee_payments" (
  "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "fee_record_id" bigint NOT NULL,
  "student_id" uuid NOT NULL,
  "amount" numeric NOT NULL,
  "received_by" uuid,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "note" text
);

CREATE TABLE "public"."fee_plans" (
  "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "class_id" bigint NOT NULL,
  "amount" numeric NOT NULL,
  "fee_type" text NOT NULL
);

CREATE TABLE "public"."fee_records" (
  "deleted_at" timestamptz,
  "deleted_by" uuid,
  "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "student_id" uuid NOT NULL,
  "class_id" bigint,
  "amount" numeric NOT NULL,
  "paid_amount" numeric DEFAULT 0 NOT NULL,
  "due_date" date,
  "recorded_by" uuid,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  "fee_type" text NOT NULL,
  "period" text NOT NULL,
  "status" text DEFAULT 'unpaid'::text NOT NULL,
  "note" text,
  "delete_reason" text
);

CREATE TABLE "public"."guardian_links" (
  "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "guardian_id" uuid NOT NULL,
  "student_id" uuid NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL
);

CREATE TABLE "public"."holidays" (
  "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "on_date" date NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "title" text NOT NULL
);

CREATE TABLE "public"."live_classes" (
  "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "class_id" bigint NOT NULL,
  "starts_at" timestamptz NOT NULL,
  "created_by" uuid,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "title" text NOT NULL,
  "meet_link" text NOT NULL
);

CREATE TABLE "public"."materials" (
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "teacher_id" uuid NOT NULL,
  "class_id" bigint NOT NULL,
  "subject_id" bigint,
  "chapter_id" bigint,
  "topic_id" bigint,
  "is_downloadable" boolean DEFAULT true NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "file_path" text,
  "external_url" text,
  "difficulty" text DEFAULT 'medium'::text NOT NULL,
  "status" text DEFAULT 'draft'::text NOT NULL,
  "title" text NOT NULL,
  "description" text,
  "kind" text NOT NULL
);

CREATE TABLE "public"."notes" (
  "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "teacher_id" uuid NOT NULL,
  "class_id" bigint NOT NULL,
  "subject_id" bigint,
  "chapter_id" bigint,
  "topic_id" bigint,
  "is_downloadable" boolean DEFAULT true NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "updated_at" timestamptz DEFAULT now() NOT NULL,
  "title" text NOT NULL,
  "description" text,
  "body" text,
  "file_path" text,
  "tags" text[] DEFAULT '{}'::text[] NOT NULL,
  "status" text DEFAULT 'draft'::text NOT NULL
);

CREATE TABLE "public"."notifications" (
  "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "user_id" uuid NOT NULL,
  "is_read" boolean DEFAULT false NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "kind" text NOT NULL,
  "title" text NOT NULL,
  "body" text,
  "link" text
);

CREATE TABLE "public"."profiles" (
  "id" uuid NOT NULL,
  "role" public.user_role DEFAULT 'student'::user_role NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "dob" date,
  "admission_date" date DEFAULT CURRENT_DATE,
  "full_name" text NOT NULL,
  "phone" text,
  "father_name" text,
  "mother_name" text,
  "address" text,
  "photo_path" text,
  "roll_number" text,
  "session" text
);

CREATE TABLE "public"."push_config" (
  "key" text NOT NULL,
  "value" text NOT NULL
);

CREATE TABLE "public"."push_subscriptions" (
  "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "user_id" uuid NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "endpoint" text NOT NULL,
  "p256dh" text NOT NULL,
  "auth" text NOT NULL,
  "user_agent" text
);

CREATE TABLE "public"."questions" (
  "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "teacher_id" uuid NOT NULL,
  "class_id" bigint NOT NULL,
  "subject_id" bigint,
  "chapter_id" bigint,
  "topic_id" bigint,
  "options" jsonb,
  "correct_answer" jsonb,
  "marks" numeric DEFAULT 1 NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "qtype" text NOT NULL,
  "question_text" text NOT NULL,
  "image_path" text,
  "explanation" text,
  "difficulty" text DEFAULT 'medium'::text NOT NULL,
  "status" text DEFAULT 'published'::text NOT NULL
);

CREATE TABLE "public"."studio_generations" (
  "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "user_id" uuid NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "youtube_url" text NOT NULL,
  "video_title" text,
  "class_label" text,
  "subject" text,
  "chapter" text,
  "language_mode" text DEFAULT 'bilingual'::text NOT NULL,
  "difficulty" text DEFAULT 'mixed'::text NOT NULL
);

CREATE TABLE "public"."subjects" (
  "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "class_id" bigint NOT NULL,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "name" text NOT NULL,
  "name_hi" text
);

CREATE TABLE "public"."submissions" (
  "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "assignment_id" bigint NOT NULL,
  "student_id" uuid NOT NULL,
  "submitted_at" timestamptz DEFAULT now() NOT NULL,
  "marks" numeric,
  "body" text,
  "file_path" text,
  "feedback" text,
  "status" text DEFAULT 'submitted'::text NOT NULL
);

CREATE TABLE "public"."test_attempts" (
  "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "test_id" bigint NOT NULL,
  "student_id" uuid NOT NULL,
  "started_at" timestamptz DEFAULT now() NOT NULL,
  "submitted_at" timestamptz,
  "score" numeric,
  "max_score" numeric,
  "percent" numeric,
  "passed" boolean,
  "time_taken_seconds" integer,
  "status" text DEFAULT 'in_progress'::text NOT NULL
);

CREATE TABLE "public"."test_questions" (
  "test_id" bigint NOT NULL,
  "question_id" bigint NOT NULL,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "marks" numeric
);

CREATE TABLE "public"."tests" (
  "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "teacher_id" uuid NOT NULL,
  "class_id" bigint NOT NULL,
  "subject_id" bigint,
  "chapter_id" bigint,
  "duration_minutes" integer DEFAULT 30 NOT NULL,
  "total_marks" numeric DEFAULT 0 NOT NULL,
  "negative_marking" numeric DEFAULT 0 NOT NULL,
  "passing_percent" numeric DEFAULT 33 NOT NULL,
  "starts_at" timestamptz,
  "ends_at" timestamptz,
  "shuffle_questions" boolean DEFAULT false NOT NULL,
  "shuffle_options" boolean DEFAULT false NOT NULL,
  "max_attempts" integer DEFAULT 1 NOT NULL,
  "results_released" boolean DEFAULT false NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "instant_feedback" boolean DEFAULT false NOT NULL,
  "title" text NOT NULL,
  "instructions" text,
  "result_release" text DEFAULT 'immediate'::text NOT NULL,
  "status" text DEFAULT 'draft'::text NOT NULL
);

CREATE TABLE "public"."timetable_entries" (
  "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "class_id" bigint NOT NULL,
  "batch_id" bigint,
  "subject_id" bigint,
  "teacher_id" uuid,
  "weekday" integer NOT NULL,
  "starts_at" time NOT NULL,
  "ends_at" time NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL
);

CREATE TABLE "public"."topics" (
  "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "chapter_id" bigint NOT NULL,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "created_at" timestamptz DEFAULT now() NOT NULL,
  "name" text NOT NULL
);

ALTER TABLE "public"."academic_sessions" ADD CONSTRAINT "academic_sessions_pkey" PRIMARY KEY (id);

ALTER TABLE "public"."announcements" ADD CONSTRAINT "announcements_category_check" CHECK ((category = ANY (ARRAY['सूचना'::text, 'परीक्षा'::text, 'छुट्टी'::text, 'महत्वपूर्ण'::text])));

ALTER TABLE "public"."announcements" ADD CONSTRAINT "announcements_pkey" PRIMARY KEY (id);

ALTER TABLE "public"."assignments" ADD CONSTRAINT "assignments_pkey" PRIMARY KEY (id);

ALTER TABLE "public"."assignments" ADD CONSTRAINT "assignments_status_check" CHECK ((status = ANY (ARRAY['draft'::text, 'published'::text, 'archived'::text])));

ALTER TABLE "public"."attempt_responses" ADD CONSTRAINT "attempt_responses_attempt_id_question_id_key" UNIQUE (attempt_id, question_id);

ALTER TABLE "public"."attempt_responses" ADD CONSTRAINT "attempt_responses_pkey" PRIMARY KEY (id);

ALTER TABLE "public"."attendance" ADD CONSTRAINT "attendance_pkey" PRIMARY KEY (id);

ALTER TABLE "public"."attendance" ADD CONSTRAINT "attendance_status_check" CHECK ((status = ANY (ARRAY['present'::text, 'absent'::text, 'leave'::text])));

ALTER TABLE "public"."attendance" ADD CONSTRAINT "attendance_student_id_on_date_key" UNIQUE (student_id, on_date);

ALTER TABLE "public"."audit_logs" ADD CONSTRAINT "audit_logs_pkey" PRIMARY KEY (id);

ALTER TABLE "public"."batches" ADD CONSTRAINT "batches_pkey" PRIMARY KEY (id);

ALTER TABLE "public"."bookmarks" ADD CONSTRAINT "bookmarks_item_type_check" CHECK ((item_type = ANY (ARRAY['note'::text, 'material'::text])));

ALTER TABLE "public"."bookmarks" ADD CONSTRAINT "bookmarks_pkey" PRIMARY KEY (id);

ALTER TABLE "public"."bookmarks" ADD CONSTRAINT "bookmarks_user_id_item_type_item_id_key" UNIQUE (user_id, item_type, item_id);

ALTER TABLE "public"."chapters" ADD CONSTRAINT "chapters_pkey" PRIMARY KEY (id);

ALTER TABLE "public"."classes" ADD CONSTRAINT "classes_pkey" PRIMARY KEY (id);

ALTER TABLE "public"."content_progress" ADD CONSTRAINT "content_progress_item_type_check" CHECK ((item_type = ANY (ARRAY['note'::text, 'material'::text])));

ALTER TABLE "public"."content_progress" ADD CONSTRAINT "content_progress_pkey" PRIMARY KEY (id);

ALTER TABLE "public"."content_progress" ADD CONSTRAINT "content_progress_user_id_item_type_item_id_key" UNIQUE (user_id, item_type, item_id);

ALTER TABLE "public"."doubts" ADD CONSTRAINT "doubts_pkey" PRIMARY KEY (id);

ALTER TABLE "public"."doubts" ADD CONSTRAINT "doubts_status_check" CHECK ((status = ANY (ARRAY['open'::text, 'answered'::text, 'closed'::text])));

ALTER TABLE "public"."enrollments" ADD CONSTRAINT "enrollments_pkey" PRIMARY KEY (id);

ALTER TABLE "public"."enrollments" ADD CONSTRAINT "enrollments_user_id_class_id_key" UNIQUE (user_id, class_id);

ALTER TABLE "public"."fee_payments" ADD CONSTRAINT "fee_payments_amount_check" CHECK ((amount <> (0)::numeric));

ALTER TABLE "public"."fee_payments" ADD CONSTRAINT "fee_payments_pkey" PRIMARY KEY (id);

ALTER TABLE "public"."fee_plans" ADD CONSTRAINT "fee_plans_class_id_fee_type_key" UNIQUE (class_id, fee_type);

ALTER TABLE "public"."fee_plans" ADD CONSTRAINT "fee_plans_fee_type_check" CHECK ((fee_type = ANY (ARRAY['monthly'::text, 'yearly'::text])));

ALTER TABLE "public"."fee_plans" ADD CONSTRAINT "fee_plans_pkey" PRIMARY KEY (id);

ALTER TABLE "public"."fee_records" ADD CONSTRAINT "fee_records_fee_type_check" CHECK ((fee_type = ANY (ARRAY['monthly'::text, 'yearly'::text, 'admission'::text, 'exam'::text, 'other'::text])));

ALTER TABLE "public"."fee_records" ADD CONSTRAINT "fee_records_pkey" PRIMARY KEY (id);

ALTER TABLE "public"."fee_records" ADD CONSTRAINT "fee_records_status_check" CHECK ((status = ANY (ARRAY['unpaid'::text, 'partial'::text, 'paid'::text])));

ALTER TABLE "public"."fee_records" ADD CONSTRAINT "fee_records_student_id_fee_type_period_key" UNIQUE (student_id, fee_type, period);

ALTER TABLE "public"."guardian_links" ADD CONSTRAINT "guardian_links_guardian_id_student_id_key" UNIQUE (guardian_id, student_id);

ALTER TABLE "public"."guardian_links" ADD CONSTRAINT "guardian_links_pkey" PRIMARY KEY (id);

ALTER TABLE "public"."holidays" ADD CONSTRAINT "holidays_pkey" PRIMARY KEY (id);

ALTER TABLE "public"."live_classes" ADD CONSTRAINT "live_classes_pkey" PRIMARY KEY (id);

ALTER TABLE "public"."materials" ADD CONSTRAINT "materials_difficulty_check" CHECK ((difficulty = ANY (ARRAY['easy'::text, 'medium'::text, 'hard'::text])));

ALTER TABLE "public"."materials" ADD CONSTRAINT "materials_kind_check" CHECK ((kind = ANY (ARRAY['pdf'::text, 'worksheet'::text, 'practice'::text, 'summary'::text, 'revision'::text, 'question_bank'::text, 'sample_paper'::text, 'pyq'::text, 'image'::text, 'video_link'::text, 'doc'::text])));

ALTER TABLE "public"."materials" ADD CONSTRAINT "materials_pkey" PRIMARY KEY (id);

ALTER TABLE "public"."materials" ADD CONSTRAINT "materials_status_check" CHECK ((status = ANY (ARRAY['draft'::text, 'published'::text, 'archived'::text])));

ALTER TABLE "public"."notes" ADD CONSTRAINT "notes_pkey" PRIMARY KEY (id);

ALTER TABLE "public"."notes" ADD CONSTRAINT "notes_status_check" CHECK ((status = ANY (ARRAY['draft'::text, 'published'::text, 'archived'::text])));

ALTER TABLE "public"."notifications" ADD CONSTRAINT "notifications_pkey" PRIMARY KEY (id);

ALTER TABLE "public"."profiles" ADD CONSTRAINT "profiles_pkey" PRIMARY KEY (id);

ALTER TABLE "public"."push_config" ADD CONSTRAINT "push_config_pkey" PRIMARY KEY (key);

ALTER TABLE "public"."push_subscriptions" ADD CONSTRAINT "push_subscriptions_endpoint_key" UNIQUE (endpoint);

ALTER TABLE "public"."push_subscriptions" ADD CONSTRAINT "push_subscriptions_pkey" PRIMARY KEY (id);

ALTER TABLE "public"."questions" ADD CONSTRAINT "questions_difficulty_check" CHECK ((difficulty = ANY (ARRAY['easy'::text, 'medium'::text, 'hard'::text])));

ALTER TABLE "public"."questions" ADD CONSTRAINT "questions_pkey" PRIMARY KEY (id);

ALTER TABLE "public"."questions" ADD CONSTRAINT "questions_qtype_check" CHECK ((qtype = ANY (ARRAY['mcq_single'::text, 'mcq_multi'::text, 'true_false'::text, 'fill_blank'::text, 'short'::text, 'descriptive'::text])));

ALTER TABLE "public"."questions" ADD CONSTRAINT "questions_status_check" CHECK ((status = ANY (ARRAY['draft'::text, 'published'::text, 'archived'::text])));

ALTER TABLE "public"."studio_generations" ADD CONSTRAINT "studio_generations_difficulty_check" CHECK ((difficulty = ANY (ARRAY['easy'::text, 'medium'::text, 'hard'::text, 'mixed'::text])));

ALTER TABLE "public"."studio_generations" ADD CONSTRAINT "studio_generations_language_mode_check" CHECK ((language_mode = ANY (ARRAY['hindi'::text, 'english'::text, 'bilingual'::text])));

ALTER TABLE "public"."studio_generations" ADD CONSTRAINT "studio_generations_pkey" PRIMARY KEY (id);

ALTER TABLE "public"."subjects" ADD CONSTRAINT "subjects_pkey" PRIMARY KEY (id);

ALTER TABLE "public"."submissions" ADD CONSTRAINT "submissions_assignment_id_student_id_key" UNIQUE (assignment_id, student_id);

ALTER TABLE "public"."submissions" ADD CONSTRAINT "submissions_pkey" PRIMARY KEY (id);

ALTER TABLE "public"."submissions" ADD CONSTRAINT "submissions_status_check" CHECK ((status = ANY (ARRAY['submitted'::text, 'reviewed'::text, 'correction_requested'::text])));

ALTER TABLE "public"."test_attempts" ADD CONSTRAINT "test_attempts_pkey" PRIMARY KEY (id);

ALTER TABLE "public"."test_attempts" ADD CONSTRAINT "test_attempts_status_check" CHECK ((status = ANY (ARRAY['in_progress'::text, 'submitted'::text, 'auto_submitted'::text])));

ALTER TABLE "public"."test_attempts" ADD CONSTRAINT "test_attempts_test_id_student_id_started_at_key" UNIQUE (test_id, student_id, started_at);

ALTER TABLE "public"."test_questions" ADD CONSTRAINT "test_questions_pkey" PRIMARY KEY (test_id, question_id);

ALTER TABLE "public"."tests" ADD CONSTRAINT "tests_pkey" PRIMARY KEY (id);

ALTER TABLE "public"."tests" ADD CONSTRAINT "tests_result_release_check" CHECK ((result_release = ANY (ARRAY['immediate'::text, 'after_end'::text, 'manual'::text])));

ALTER TABLE "public"."tests" ADD CONSTRAINT "tests_status_check" CHECK ((status = ANY (ARRAY['draft'::text, 'published'::text, 'archived'::text])));

ALTER TABLE "public"."timetable_entries" ADD CONSTRAINT "timetable_entries_pkey" PRIMARY KEY (id);

ALTER TABLE "public"."timetable_entries" ADD CONSTRAINT "timetable_entries_weekday_check" CHECK (((weekday >= 0) AND (weekday <= 6)));

ALTER TABLE "public"."topics" ADD CONSTRAINT "topics_pkey" PRIMARY KEY (id);

ALTER TABLE "public"."announcements" ADD CONSTRAINT "announcements_author_id_fkey" FOREIGN KEY (author_id) REFERENCES profiles(id) ON DELETE SET NULL;

ALTER TABLE "public"."announcements" ADD CONSTRAINT "announcements_class_id_fkey" FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE;

ALTER TABLE "public"."assignments" ADD CONSTRAINT "assignments_chapter_id_fkey" FOREIGN KEY (chapter_id) REFERENCES chapters(id) ON DELETE SET NULL;

ALTER TABLE "public"."assignments" ADD CONSTRAINT "assignments_class_id_fkey" FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE;

ALTER TABLE "public"."assignments" ADD CONSTRAINT "assignments_material_id_fkey" FOREIGN KEY (material_id) REFERENCES materials(id) ON DELETE SET NULL;

ALTER TABLE "public"."assignments" ADD CONSTRAINT "assignments_subject_id_fkey" FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE SET NULL;

ALTER TABLE "public"."assignments" ADD CONSTRAINT "assignments_teacher_id_fkey" FOREIGN KEY (teacher_id) REFERENCES profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."attempt_responses" ADD CONSTRAINT "attempt_responses_attempt_id_fkey" FOREIGN KEY (attempt_id) REFERENCES test_attempts(id) ON DELETE CASCADE;

ALTER TABLE "public"."attempt_responses" ADD CONSTRAINT "attempt_responses_question_id_fkey" FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE;

ALTER TABLE "public"."attendance" ADD CONSTRAINT "attendance_class_id_fkey" FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE;

ALTER TABLE "public"."attendance" ADD CONSTRAINT "attendance_marked_by_fkey" FOREIGN KEY (marked_by) REFERENCES profiles(id) ON DELETE SET NULL;

ALTER TABLE "public"."attendance" ADD CONSTRAINT "attendance_student_id_fkey" FOREIGN KEY (student_id) REFERENCES profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."audit_logs" ADD CONSTRAINT "audit_logs_actor_id_fkey" FOREIGN KEY (actor_id) REFERENCES profiles(id) ON DELETE SET NULL;

ALTER TABLE "public"."batches" ADD CONSTRAINT "batches_class_id_fkey" FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE;

ALTER TABLE "public"."bookmarks" ADD CONSTRAINT "bookmarks_user_id_fkey" FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."chapters" ADD CONSTRAINT "chapters_subject_id_fkey" FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE;

ALTER TABLE "public"."content_progress" ADD CONSTRAINT "content_progress_user_id_fkey" FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."doubts" ADD CONSTRAINT "doubts_answered_by_fkey" FOREIGN KEY (answered_by) REFERENCES profiles(id) ON DELETE SET NULL;

ALTER TABLE "public"."doubts" ADD CONSTRAINT "doubts_chapter_id_fkey" FOREIGN KEY (chapter_id) REFERENCES chapters(id) ON DELETE SET NULL;

ALTER TABLE "public"."doubts" ADD CONSTRAINT "doubts_class_id_fkey" FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE SET NULL;

ALTER TABLE "public"."doubts" ADD CONSTRAINT "doubts_student_id_fkey" FOREIGN KEY (student_id) REFERENCES profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."doubts" ADD CONSTRAINT "doubts_subject_id_fkey" FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE SET NULL;

ALTER TABLE "public"."enrollments" ADD CONSTRAINT "enrollments_batch_id_fkey" FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE SET NULL;

ALTER TABLE "public"."enrollments" ADD CONSTRAINT "enrollments_class_id_fkey" FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE;

ALTER TABLE "public"."enrollments" ADD CONSTRAINT "enrollments_session_id_fkey" FOREIGN KEY (session_id) REFERENCES academic_sessions(id) ON DELETE SET NULL;

ALTER TABLE "public"."enrollments" ADD CONSTRAINT "enrollments_user_id_fkey" FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."fee_payments" ADD CONSTRAINT "fee_payments_fee_record_id_fkey" FOREIGN KEY (fee_record_id) REFERENCES fee_records(id) ON DELETE CASCADE;

ALTER TABLE "public"."fee_payments" ADD CONSTRAINT "fee_payments_received_by_fkey" FOREIGN KEY (received_by) REFERENCES profiles(id) ON DELETE SET NULL;

ALTER TABLE "public"."fee_payments" ADD CONSTRAINT "fee_payments_student_id_fkey" FOREIGN KEY (student_id) REFERENCES profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."fee_plans" ADD CONSTRAINT "fee_plans_class_id_fkey" FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE;

ALTER TABLE "public"."fee_records" ADD CONSTRAINT "fee_records_class_id_fkey" FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE SET NULL;

ALTER TABLE "public"."fee_records" ADD CONSTRAINT "fee_records_deleted_by_fkey" FOREIGN KEY (deleted_by) REFERENCES profiles(id) ON DELETE SET NULL;

ALTER TABLE "public"."fee_records" ADD CONSTRAINT "fee_records_recorded_by_fkey" FOREIGN KEY (recorded_by) REFERENCES profiles(id) ON DELETE SET NULL;

ALTER TABLE "public"."fee_records" ADD CONSTRAINT "fee_records_student_id_fkey" FOREIGN KEY (student_id) REFERENCES profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."guardian_links" ADD CONSTRAINT "guardian_links_guardian_id_fkey" FOREIGN KEY (guardian_id) REFERENCES profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."guardian_links" ADD CONSTRAINT "guardian_links_student_id_fkey" FOREIGN KEY (student_id) REFERENCES profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."live_classes" ADD CONSTRAINT "live_classes_class_id_fkey" FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE;

ALTER TABLE "public"."live_classes" ADD CONSTRAINT "live_classes_created_by_fkey" FOREIGN KEY (created_by) REFERENCES profiles(id) ON DELETE SET NULL;

ALTER TABLE "public"."materials" ADD CONSTRAINT "materials_chapter_id_fkey" FOREIGN KEY (chapter_id) REFERENCES chapters(id) ON DELETE SET NULL;

ALTER TABLE "public"."materials" ADD CONSTRAINT "materials_class_id_fkey" FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE;

ALTER TABLE "public"."materials" ADD CONSTRAINT "materials_subject_id_fkey" FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE SET NULL;

ALTER TABLE "public"."materials" ADD CONSTRAINT "materials_teacher_id_fkey" FOREIGN KEY (teacher_id) REFERENCES profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."materials" ADD CONSTRAINT "materials_topic_id_fkey" FOREIGN KEY (topic_id) REFERENCES topics(id) ON DELETE SET NULL;

ALTER TABLE "public"."notes" ADD CONSTRAINT "notes_chapter_id_fkey" FOREIGN KEY (chapter_id) REFERENCES chapters(id) ON DELETE SET NULL;

ALTER TABLE "public"."notes" ADD CONSTRAINT "notes_class_id_fkey" FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE;

ALTER TABLE "public"."notes" ADD CONSTRAINT "notes_subject_id_fkey" FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE SET NULL;

ALTER TABLE "public"."notes" ADD CONSTRAINT "notes_teacher_id_fkey" FOREIGN KEY (teacher_id) REFERENCES profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."notes" ADD CONSTRAINT "notes_topic_id_fkey" FOREIGN KEY (topic_id) REFERENCES topics(id) ON DELETE SET NULL;

ALTER TABLE "public"."notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."profiles" ADD CONSTRAINT "profiles_id_fkey" FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE "public"."push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_fkey" FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."questions" ADD CONSTRAINT "questions_chapter_id_fkey" FOREIGN KEY (chapter_id) REFERENCES chapters(id) ON DELETE SET NULL;

ALTER TABLE "public"."questions" ADD CONSTRAINT "questions_class_id_fkey" FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE;

ALTER TABLE "public"."questions" ADD CONSTRAINT "questions_subject_id_fkey" FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE SET NULL;

ALTER TABLE "public"."questions" ADD CONSTRAINT "questions_teacher_id_fkey" FOREIGN KEY (teacher_id) REFERENCES profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."questions" ADD CONSTRAINT "questions_topic_id_fkey" FOREIGN KEY (topic_id) REFERENCES topics(id) ON DELETE SET NULL;

ALTER TABLE "public"."studio_generations" ADD CONSTRAINT "studio_generations_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE "public"."subjects" ADD CONSTRAINT "subjects_class_id_fkey" FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE;

ALTER TABLE "public"."submissions" ADD CONSTRAINT "submissions_assignment_id_fkey" FOREIGN KEY (assignment_id) REFERENCES assignments(id) ON DELETE CASCADE;

ALTER TABLE "public"."submissions" ADD CONSTRAINT "submissions_student_id_fkey" FOREIGN KEY (student_id) REFERENCES profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."test_attempts" ADD CONSTRAINT "test_attempts_student_id_fkey" FOREIGN KEY (student_id) REFERENCES profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."test_attempts" ADD CONSTRAINT "test_attempts_test_id_fkey" FOREIGN KEY (test_id) REFERENCES tests(id) ON DELETE CASCADE;

ALTER TABLE "public"."test_questions" ADD CONSTRAINT "test_questions_question_id_fkey" FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE;

ALTER TABLE "public"."test_questions" ADD CONSTRAINT "test_questions_test_id_fkey" FOREIGN KEY (test_id) REFERENCES tests(id) ON DELETE CASCADE;

ALTER TABLE "public"."tests" ADD CONSTRAINT "tests_chapter_id_fkey" FOREIGN KEY (chapter_id) REFERENCES chapters(id) ON DELETE SET NULL;

ALTER TABLE "public"."tests" ADD CONSTRAINT "tests_class_id_fkey" FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE;

ALTER TABLE "public"."tests" ADD CONSTRAINT "tests_subject_id_fkey" FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE SET NULL;

ALTER TABLE "public"."tests" ADD CONSTRAINT "tests_teacher_id_fkey" FOREIGN KEY (teacher_id) REFERENCES profiles(id) ON DELETE CASCADE;

ALTER TABLE "public"."timetable_entries" ADD CONSTRAINT "timetable_entries_batch_id_fkey" FOREIGN KEY (batch_id) REFERENCES batches(id) ON DELETE CASCADE;

ALTER TABLE "public"."timetable_entries" ADD CONSTRAINT "timetable_entries_class_id_fkey" FOREIGN KEY (class_id) REFERENCES classes(id) ON DELETE CASCADE;

ALTER TABLE "public"."timetable_entries" ADD CONSTRAINT "timetable_entries_subject_id_fkey" FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE SET NULL;

ALTER TABLE "public"."timetable_entries" ADD CONSTRAINT "timetable_entries_teacher_id_fkey" FOREIGN KEY (teacher_id) REFERENCES profiles(id) ON DELETE SET NULL;

ALTER TABLE "public"."topics" ADD CONSTRAINT "topics_chapter_id_fkey" FOREIGN KEY (chapter_id) REFERENCES chapters(id) ON DELETE CASCADE;

CREATE INDEX idx_audit_logs_actor_id ON public.audit_logs USING btree (actor_id);

CREATE INDEX idx_doubts_answered_by ON public.doubts USING btree (answered_by);

CREATE INDEX idx_doubts_chapter_id ON public.doubts USING btree (chapter_id);

CREATE INDEX idx_doubts_class_id ON public.doubts USING btree (class_id);

CREATE INDEX idx_doubts_student_id ON public.doubts USING btree (student_id);

CREATE INDEX idx_doubts_subject_id ON public.doubts USING btree (subject_id);

CREATE INDEX idx_tests_chapter_id ON public.tests USING btree (chapter_id);

CREATE INDEX idx_tests_class_id ON public.tests USING btree (class_id);

CREATE INDEX idx_tests_subject_id ON public.tests USING btree (subject_id);

CREATE INDEX idx_tests_teacher_id ON public.tests USING btree (teacher_id);

CREATE INDEX idx_questions_bank ON public.questions USING btree (class_id, subject_id, chapter_id, status);

CREATE INDEX idx_questions_chapter_id ON public.questions USING btree (chapter_id);

CREATE INDEX idx_questions_subject_id ON public.questions USING btree (subject_id);

CREATE INDEX idx_questions_teacher_id ON public.questions USING btree (teacher_id);

CREATE INDEX idx_questions_topic_id ON public.questions USING btree (topic_id);

CREATE INDEX idx_test_questions_question_id ON public.test_questions USING btree (question_id);

CREATE INDEX idx_attempts_student ON public.test_attempts USING btree (student_id, test_id);

CREATE INDEX idx_assignments_chapter_id ON public.assignments USING btree (chapter_id);

CREATE INDEX idx_assignments_class_id ON public.assignments USING btree (class_id);

CREATE INDEX idx_assignments_material_id ON public.assignments USING btree (material_id);

CREATE INDEX idx_assignments_subject_id ON public.assignments USING btree (subject_id);

CREATE INDEX idx_assignments_teacher_id ON public.assignments USING btree (teacher_id);

CREATE INDEX idx_submissions_student_id ON public.submissions USING btree (student_id);

CREATE INDEX idx_attendance_student ON public.attendance USING btree (student_id, on_date);

CREATE INDEX idx_attendance_class_id ON public.attendance USING btree (class_id);

CREATE INDEX idx_attendance_marked_by ON public.attendance USING btree (marked_by);

CREATE INDEX idx_timetable_entries_batch_id ON public.timetable_entries USING btree (batch_id);

CREATE INDEX idx_timetable_entries_class_id ON public.timetable_entries USING btree (class_id);

CREATE INDEX idx_timetable_entries_subject_id ON public.timetable_entries USING btree (subject_id);

CREATE INDEX idx_timetable_entries_teacher_id ON public.timetable_entries USING btree (teacher_id);

CREATE INDEX idx_notifications_user ON public.notifications USING btree (user_id, is_read);

CREATE INDEX announcements_category_idx ON public.announcements USING btree (category);

CREATE INDEX idx_announcements_author_id ON public.announcements USING btree (author_id);

CREATE INDEX idx_announcements_class_id ON public.announcements USING btree (class_id);

CREATE INDEX idx_fee_student ON public.fee_records USING btree (student_id, status);

CREATE INDEX idx_fee_records_class_id ON public.fee_records USING btree (class_id);

CREATE INDEX idx_fee_records_deleted_by ON public.fee_records USING btree (deleted_by);

CREATE INDEX idx_fee_records_recorded_by ON public.fee_records USING btree (recorded_by);

CREATE INDEX idx_attempt_responses_question_id ON public.attempt_responses USING btree (question_id);

CREATE INDEX idx_live_classes_time ON public.live_classes USING btree (starts_at);

CREATE INDEX idx_live_classes_class_id ON public.live_classes USING btree (class_id);

CREATE INDEX idx_live_classes_created_by ON public.live_classes USING btree (created_by);

CREATE INDEX idx_push_subs_user ON public.push_subscriptions USING btree (user_id);

CREATE INDEX idx_studio_gen_user ON public.studio_generations USING btree (user_id, created_at DESC);

CREATE INDEX idx_fee_payments_fee_record_id ON public.fee_payments USING btree (fee_record_id);

CREATE INDEX idx_fee_payments_received_by ON public.fee_payments USING btree (received_by);

CREATE INDEX idx_fee_payments_student_id ON public.fee_payments USING btree (student_id);

CREATE INDEX idx_batches_class_id ON public.batches USING btree (class_id);

CREATE INDEX idx_subjects_class_id ON public.subjects USING btree (class_id);

CREATE INDEX idx_chapters_subject_id ON public.chapters USING btree (subject_id);

CREATE INDEX idx_topics_chapter_id ON public.topics USING btree (chapter_id);

CREATE INDEX idx_enrollments_batch_id ON public.enrollments USING btree (batch_id);

CREATE INDEX idx_enrollments_class_id ON public.enrollments USING btree (class_id);

CREATE INDEX idx_enrollments_session_id ON public.enrollments USING btree (session_id);

CREATE INDEX idx_guardian_links_student_id ON public.guardian_links USING btree (student_id);

CREATE INDEX idx_notes_class ON public.notes USING btree (class_id, status);

CREATE INDEX idx_notes_chapter_id ON public.notes USING btree (chapter_id);

CREATE INDEX idx_notes_subject_id ON public.notes USING btree (subject_id);

CREATE INDEX idx_notes_teacher_id ON public.notes USING btree (teacher_id);

CREATE INDEX idx_notes_topic_id ON public.notes USING btree (topic_id);

CREATE INDEX idx_materials_class ON public.materials USING btree (class_id, status);

CREATE INDEX idx_materials_chapter_id ON public.materials USING btree (chapter_id);

CREATE INDEX idx_materials_subject_id ON public.materials USING btree (subject_id);

CREATE INDEX idx_materials_teacher_id ON public.materials USING btree (teacher_id);

CREATE INDEX idx_materials_topic_id ON public.materials USING btree (topic_id);

CREATE OR REPLACE FUNCTION public.my_role()
 RETURNS user_role
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ select role from public.profiles where id = auth.uid() $function$;

REVOKE ALL PRIVILEGES ON FUNCTION "public".my_role() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION "public".my_role() TO "authenticated";

CREATE OR REPLACE FUNCTION public.is_staff()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ select coalesce(public.my_role() in ('admin','teacher'), false) $function$;

REVOKE ALL PRIVILEGES ON FUNCTION "public".is_staff() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION "public".is_staff() TO "authenticated";

CREATE OR REPLACE FUNCTION public.enrolled_in(p_class_id bigint)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ select exists (
                                                                                                  select 1 from public.enrollments e
                                                                                                    where e.user_id = auth.uid() and e.class_id = p_class_id
                                                                                                    ) or public.is_staff() $function$;

REVOKE ALL PRIVILEGES ON FUNCTION "public".enrolled_in(bigint) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION "public".enrolled_in(bigint) TO "authenticated";

CREATE OR REPLACE FUNCTION public.teacher_teaches_class(p_teacher uuid, p_class bigint)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from public.timetable_entries where teacher_id = p_teacher and class_id = p_class)
      or exists (select 1 from public.notes       where teacher_id = p_teacher and class_id = p_class)
      or exists (select 1 from public.materials   where teacher_id = p_teacher and class_id = p_class)
      or exists (select 1 from public.tests       where teacher_id = p_teacher and class_id = p_class)
      or exists (select 1 from public.assignments where teacher_id = p_teacher and class_id = p_class)
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION "public".teacher_teaches_class(uuid,bigint) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION "public".teacher_teaches_class(uuid,bigint) TO "authenticated";

CREATE OR REPLACE FUNCTION public.get_attempt_review(p_attempt_id bigint)
 RETURNS TABLE(question_id bigint, qtype text, question_text text, options jsonb, correct_answer jsonb, explanation text, my_answer jsonb, is_correct boolean, marks_awarded numeric, q_marks numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
      declare v_attempt public.test_attempts; v_test public.tests;
      begin
        select * into v_attempt from public.test_attempts where id = p_attempt_id;
          if v_attempt is null then raise exception 'attempt not found'; end if;
            if v_attempt.student_id <> auth.uid() and not public.is_staff() then
                raise exception 'not your attempt';
                  end if;
                    if v_attempt.status = 'in_progress' then raise exception 'test still running'; end if;
                      select * into v_test from public.tests where id = v_attempt.test_id;
                        if not public.is_staff() then
                            if v_test.result_release = 'manual' and not v_test.results_released then
                                  raise exception 'result not released yet';
                                      end if;
                                          if v_test.result_release = 'after_end' and v_test.ends_at is not null and now() < v_test.ends_at then
                                                raise exception 'result not released yet';
                                                    end if;
                                                      end if;
                                                        return query
                                                            select q.id, q.qtype, q.question_text, q.options, q.correct_answer, q.explanation,
                                                                       ar.answer, ar.is_correct, ar.marks_awarded, coalesce(tq.marks, q.marks)
                                                                           from public.test_questions tq
                                                                               join public.questions q on q.id = tq.question_id
                                                                                   left join public.attempt_responses ar
                                                                                         on ar.attempt_id = p_attempt_id and ar.question_id = q.id
                                                                                             where tq.test_id = v_attempt.test_id
                                                                                                 order by tq.sort_order;
                                                                                                 end;
                                                                                                 $function$;

REVOKE ALL PRIVILEGES ON FUNCTION "public".get_attempt_review(bigint) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION "public".get_attempt_review(bigint) TO "authenticated";

CREATE OR REPLACE FUNCTION public.get_leaderboard(p_class_id bigint DEFAULT NULL::bigint)
 RETURNS TABLE(student_id uuid, full_name text, tests_given integer, avg_pct numeric)
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    select a.student_id, p.full_name, count(*)::int as tests_given,
             round(avg(a.percent)) as avg_pct
               from public.test_attempts a
                 join public.tests t on t.id = a.test_id
                   join public.profiles p on p.id = a.student_id
                     where a.status = 'submitted'
                         and (p_class_id is null or t.class_id = p_class_id)
                           group by a.student_id, p.full_name
                             order by avg(a.percent) desc, count(*) desc
                               limit 50;
                               $function$;

REVOKE ALL PRIVILEGES ON FUNCTION "public".get_leaderboard(bigint) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION "public".get_leaderboard(bigint) TO "authenticated";

CREATE OR REPLACE FUNCTION public.get_pending_grading(p_status text DEFAULT 'pending'::text)
 RETURNS TABLE(attempt_id bigint, test_id bigint, test_title text, class_id bigint, student_id uuid, student_name text, question_id bigint, qtype text, question_text text, options jsonb, my_answer jsonb, q_marks numeric, marks_awarded numeric, is_correct boolean, submitted_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  return query
  select ta.id, t.id, t.title, t.class_id, ta.student_id, p.full_name,
         q.id, q.qtype, q.question_text, q.options, ar.answer,
         coalesce(tq.marks, q.marks), ar.marks_awarded, ar.is_correct, ta.submitted_at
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

REVOKE ALL PRIVILEGES ON FUNCTION "public".get_pending_grading(text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION "public".get_pending_grading(text) TO "authenticated";

CREATE OR REPLACE FUNCTION public.get_test_questions(p_test_id bigint)
 RETURNS TABLE(question_id bigint, qtype text, question_text text, image_path text, options jsonb, marks numeric, sort_order integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_test public.tests;
begin
select * into v_test from public.tests where id = p_test_id;
if v_test is null then raise exception 'test not found'; end if;
if not public.is_staff() then
if v_test.status <> 'published' then raise exception 'test not available'; end if;
if not public.enrolled_in(v_test.class_id) then raise exception 'not enrolled'; end if;
if v_test.starts_at is not null and now() < v_test.starts_at then raise exception 'test not started yet'; end if;
if v_test.ends_at is not null and now() > v_test.ends_at then raise exception 'test ended'; end if;
end if;
return query
select q.id, q.qtype, q.question_text, q.image_path, q.options,
coalesce(tq.marks, q.marks), tq.sort_order
from public.test_questions tq
join public.questions q on q.id = tq.question_id
where tq.test_id = p_test_id
order by case when v_test.shuffle_questions then random() else tq.sort_order end;
end;
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION "public".get_test_questions(bigint) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION "public".get_test_questions(bigint) TO "authenticated";

CREATE OR REPLACE FUNCTION public.grade_response(p_attempt_id bigint, p_question_id bigint, p_marks numeric)
 RETURNS TABLE(score numeric, max_score numeric, percent numeric, passed boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_attempt public.test_attempts;
  v_test public.tests;
  v_qmarks numeric;
  v_qtype text;
  v_score numeric;
  v_max numeric;
begin
  if not public.is_staff() then raise exception 'staff only'; end if;
  select * into v_attempt from public.test_attempts where id = p_attempt_id;
  if v_attempt is null then raise exception 'attempt not found'; end if;
  if v_attempt.status = 'in_progress' then raise exception 'test still running'; end if;
  select * into v_test from public.tests where id = v_attempt.test_id;
  if public.my_role() <> 'admin' and not public.teacher_teaches_class(auth.uid(), v_test.class_id) then
    raise exception 'not your class';
  end if;
  select coalesce(tq.marks, q.marks), q.qtype into v_qmarks, v_qtype
  from public.test_questions tq join public.questions q on q.id = tq.question_id
  where tq.test_id = v_attempt.test_id and tq.question_id = p_question_id;
  if v_qmarks is null then raise exception 'question not in test'; end if;
  if v_qtype not in ('mcq_multi', 'short', 'descriptive') then
    raise exception 'only manually-checked questions can be graded here';
  end if;
  if p_marks < 0 or p_marks > v_qmarks then raise exception 'marks out of range'; end if;
  if not exists (select 1 from public.attempt_responses where attempt_id = p_attempt_id and question_id = p_question_id and answer is not null) then
    raise exception 'no answer to grade';
  end if;
  update public.attempt_responses
  set is_correct = (p_marks >= v_qmarks), marks_awarded = p_marks
  where attempt_id = p_attempt_id and question_id = p_question_id;
  select coalesce(sum(ar.marks_awarded), 0) into v_score
  from public.attempt_responses ar where ar.attempt_id = p_attempt_id;
  select coalesce(sum(coalesce(tq.marks, q.marks)), 0) into v_max
  from public.test_questions tq join public.questions q on q.id = tq.question_id
  where tq.test_id = v_attempt.test_id;
  update public.test_attempts
  set score = greatest(v_score, 0),
      max_score = v_max,
      percent = case when v_max > 0 then round((greatest(v_score, 0) / v_max) * 100, 2) else 0 end,
      passed = case when v_max > 0 then (greatest(v_score, 0) / v_max) * 100 >= v_test.passing_percent else false end
  where id = p_attempt_id;
  return query select greatest(v_score, 0), v_max,
    case when v_max > 0 then round((greatest(v_score, 0) / v_max) * 100, 2) else 0 end,
    case when v_max > 0 then (greatest(v_score, 0) / v_max) * 100 >= v_test.passing_percent else false end;
end;
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION "public".grade_response(bigint,bigint,numeric) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION "public".grade_response(bigint,bigint,numeric) TO "authenticated";

CREATE OR REPLACE FUNCTION public.guard_fee_balance()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  -- A deleted record is frozen.
  if tg_op = 'UPDATE' and old.deleted_at is not null then
    raise exception 'fee record is deleted';
  end if;
  -- deleted_at may only move via the soft-delete RPC (flag-gated).
  if new.deleted_at is distinct from old.deleted_at
     and current_setting('tacc.fee_softdelete', true) is distinct from 'on' then
    raise exception 'use soft_delete_fee_record to delete a fee record';
  end if;
  if new.paid_amount < 0 or new.paid_amount > new.amount then
    raise exception 'paid amount out of range';
  end if;
  new.status := case
    when new.paid_amount >= new.amount then 'paid'
    when new.paid_amount > 0 then 'partial'
    else 'unpaid' end;
  return new;
end;
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION "public".guard_fee_balance() FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.guard_late_submit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_ends timestamptz;
begin
  if old.status = 'in_progress' and new.status = 'submitted' then
    select ends_at into v_ends from public.tests where id = new.test_id;
    if v_ends is not null and now() > v_ends + interval '5 minutes' then
      raise exception 'test ended';
    end if;
  end if;
  return new;
end;
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION "public".guard_late_submit() FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.guard_profile_role()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is null then
    return new;
  end if;
  if coalesce(public.my_role(), 'student') = 'admin' then
    return new;
  end if;
  -- Non-admin writers: role and is_active are immutable.
  if new.role is distinct from old.role then
    raise exception 'role can only be changed by admin';
  end if;
  if new.is_active is distinct from old.is_active then
    raise exception 'is_active can only be changed by admin';
  end if;
  -- Phase 4: roll_number and session are admin-only too.
  if new.roll_number is distinct from old.roll_number then
    raise exception 'roll_number can only be changed by admin';
  end if;
  if new.session is distinct from old.session then
    raise exception 'session can only be changed by admin';
  end if;
  -- Whitelist: only these columns may change on a self-update.
  if new.id is distinct from old.id then
    raise exception 'id cannot be changed';
  end if;
  if new.full_name is distinct from old.full_name then
    raise exception 'full_name cannot be changed by non-admin';
  end if;
  if new.father_name is distinct from old.father_name then
    raise exception 'father_name cannot be changed by non-admin';
  end if;
  if new.mother_name is distinct from old.mother_name then
    raise exception 'mother_name cannot be changed by non-admin';
  end if;
  if new.admission_date is distinct from old.admission_date then
    raise exception 'admission_date cannot be changed by non-admin';
  end if;
  if new.created_at is distinct from old.created_at then
    raise exception 'created_at cannot be changed';
  end if;
  -- Allowed for non-admins: photo_path, phone, dob, address.
  return new;
end;
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION "public".guard_profile_role() FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.guard_submission_grading()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  -- Service-role / definer internal writes bypass (auth.uid() null).
  if auth.uid() is null then
    return new;
  end if;
  if public.is_staff() then
    return new;
  end if;
  -- Non-staff writer (the owning student): grading fields are frozen.
  if tg_op = 'UPDATE' then
    new.marks := old.marks;
    new.feedback := old.feedback;
    new.status := 'submitted';
    new.student_id := old.student_id;
    new.assignment_id := old.assignment_id;
  else
    new.marks := null;
    new.feedback := null;
    new.status := 'submitted';
    new.student_id := auth.uid();
  end if;
  return new;
end;
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION "public".guard_submission_grading() FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     begin
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       insert into public.profiles (id, full_name, role)
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         values (new.id, coalesce(new.raw_user_meta_data->>'full_name', new.email), 'student')
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           on conflict (id) do nothing;
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             return new;
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             end;
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             $function$;

REVOKE ALL PRIVILEGES ON FUNCTION "public".handle_new_user() FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.record_payment(p_fee_record_id bigint, p_amount numeric, p_note text DEFAULT NULL::text)
 RETURNS fee_records
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_rec public.fee_records;
begin
  if not public.is_staff() then
    raise exception 'staff only';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'amount must be positive';
  end if;
  select * into v_rec from public.fee_records
    where id = p_fee_record_id and deleted_at is null
    for update;
  if not found then
    raise exception 'fee record not found';
  end if;
  if public.my_role() <> 'admin'
     and not public.teacher_teaches_class(auth.uid(), v_rec.class_id) then
    raise exception 'not your class';
  end if;
  if p_amount > v_rec.amount - v_rec.paid_amount then
    raise exception 'amount exceeds due';
  end if;
  perform set_config('tacc.fee_rpc', 'on', true);
  insert into public.fee_payments (fee_record_id, student_id, amount, received_by, note)
    values (v_rec.id, v_rec.student_id, p_amount, auth.uid(), p_note);
  update public.fee_records
    set paid_amount = v_rec.paid_amount + p_amount,
        updated_at = now()
    where id = v_rec.id
    returning * into v_rec;
  insert into public.audit_logs (actor_id, action, entity, entity_id, meta)
    values (auth.uid(), 'fee_payment_recorded', 'fee_records', v_rec.id::text,
            jsonb_build_object('amount', p_amount, 'student_id', v_rec.student_id,
                               'paid_amount', v_rec.paid_amount, 'note', p_note));
  return v_rec;
end;
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION "public".record_payment(bigint,numeric,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION "public".record_payment(bigint,numeric,text) TO "authenticated";

CREATE OR REPLACE FUNCTION public.reveal_answer(p_attempt_id bigint, p_question_id bigint)
 RETURNS TABLE(correct_answer jsonb, explanation text, is_correct boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_attempt public.test_attempts; v_q public.questions; v_ans jsonb;
begin
  select * into v_attempt from public.test_attempts where id = p_attempt_id;
  if v_attempt is null then raise exception 'attempt not found'; end if;
  if v_attempt.student_id <> auth.uid() and not public.is_staff() then
    raise exception 'not your attempt';
  end if;
  -- NEW (C2): a closed attempt reveals nothing.
  if v_attempt.status <> 'in_progress' then
    raise exception 'attempt closed';
  end if;
  -- NEW (C2): students may reveal only on Practice-Mode tests.
  if not public.is_staff() then
    if not exists (
      select 1 from public.tests t
      where t.id = v_attempt.test_id and t.instant_feedback
    ) then
      raise exception 'practice mode off';
    end if;
  end if;
  select answer into v_ans from public.attempt_responses
    where attempt_id = p_attempt_id and question_id = p_question_id;
  if v_ans is null then raise exception 'answer first'; end if;
  select * into v_q from public.questions where id = p_question_id;
  if v_q is null then raise exception 'question not found'; end if;
  return query select v_q.correct_answer, v_q.explanation,
    case
      when v_q.qtype in ('mcq_single','true_false')
        then (v_q.correct_answer ->> 0) = (v_ans ->> 0)
      else null
    end;
end;
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION "public".reveal_answer(bigint,bigint) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION "public".reveal_answer(bigint,bigint) TO "authenticated";

CREATE OR REPLACE FUNCTION public.soft_delete_fee_record(p_fee_record_id bigint, p_reason text)
 RETURNS fee_records
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_rec public.fee_records;
begin
  if public.my_role() <> 'admin' then
    raise exception 'admin only';
  end if;
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'reason required';
  end if;
  perform set_config('tacc.fee_softdelete', 'on', true);
  update public.fee_records
    set deleted_at = now(), delete_reason = p_reason, deleted_by = auth.uid()
    where id = p_fee_record_id and deleted_at is null
    returning * into v_rec;
  if not found then
    raise exception 'fee record not found or already deleted';
  end if;
  insert into public.audit_logs (actor_id, action, entity, entity_id, meta)
    values (auth.uid(), 'fee_record_soft_delete', 'fee_records', v_rec.id::text,
            jsonb_build_object('reason', p_reason, 'student_id', v_rec.student_id,
                               'amount', v_rec.amount, 'paid_amount', v_rec.paid_amount));
  return v_rec;
end;
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION "public".soft_delete_fee_record(bigint,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION "public".soft_delete_fee_record(bigint,text) TO "authenticated";

CREATE OR REPLACE FUNCTION public.submit_attempt(p_attempt_id bigint)
 RETURNS test_attempts
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
                                                                                                                                                                                                                                                                                                                                     declare
                                                                                                                                                                                                                                                                                                                                       v_attempt public.test_attempts;
                                                                                                                                                                                                                                                                                                                                         v_test public.tests;
                                                                                                                                                                                                                                                                                                                                           v_score numeric := 0;
                                                                                                                                                                                                                                                                                                                                             v_max numeric := 0;
                                                                                                                                                                                                                                                                                                                                               r record;
                                                                                                                                                                                                                                                                                                                                                 v_marks numeric;
                                                                                                                                                                                                                                                                                                                                                 begin
                                                                                                                                                                                                                                                                                                                                                   select * into v_attempt from public.test_attempts where id = p_attempt_id;
                                                                                                                                                                                                                                                                                                                                                     if v_attempt is null then raise exception 'attempt not found'; end if;
                                                                                                                                                                                                                                                                                                                                                       if v_attempt.student_id <> auth.uid() then raise exception 'not your attempt'; end if;
                                                                                                                                                                                                                                                                                                                                                         if v_attempt.status <> 'in_progress' then raise exception 'already submitted'; end if;

                                                                                                                                                                                                                                                                                                                                                           select * into v_test from public.tests where id = v_attempt.test_id;

                                                                                                                                                                                                                                                                                                                                                             for r in
                                                                                                                                                                                                                                                                                                                                                                 select q.id as qid, q.qtype, q.correct_answer,
                                                                                                                                                                                                                                                                                                                                                                            coalesce(tq.marks, q.marks) as qmarks,
                                                                                                                                                                                                                                                                                                                                                                                       ar.answer
                                                                                                                                                                                                                                                                                                                                                                                           from public.test_questions tq
                                                                                                                                                                                                                                                                                                                                                                                               join public.questions q on q.id = tq.question_id
                                                                                                                                                                                                                                                                                                                                                                                                   left join public.attempt_responses ar
                                                                                                                                                                                                                                                                                                                                                                                                         on ar.attempt_id = p_attempt_id and ar.question_id = q.id
                                                                                                                                                                                                                                                                                                                                                                                                             where tq.test_id = v_attempt.test_id
                                                                                                                                                                                                                                                                                                                                                                                                               loop
                                                                                                                                                                                                                                                                                                                                                                                                                   v_max := v_max + r.qmarks;
                                                                                                                                                                                                                                                                                                                                                                                                                       if r.answer is not null and r.qtype in ('mcq_single','true_false','fill_blank') then
                                                                                                                                                                                                                                                                                                                                                                                                                             if r.answer = r.correct_answer then
                                                                                                                                                                                                                                                                                                                                                                                                                                     update public.attempt_responses
                                                                                                                                                                                                                                                                                                                                                                                                                                               set is_correct = true, marks_awarded = r.qmarks
                                                                                                                                                                                                                                                                                                                                                                                                                                                         where attempt_id = p_attempt_id and question_id = r.qid;
                                                                                                                                                                                                                                                                                                                                                                                                                                                                 v_score := v_score + r.qmarks;
                                                                                                                                                                                                                                                                                                                                                                                                                                                                       else
                                                                                                                                                                                                                                                                                                                                                                                                                                                                               update public.attempt_responses
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         set is_correct = false, marks_awarded = -v_test.negative_marking
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   where attempt_id = p_attempt_id and question_id = r.qid;
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           v_score := v_score - v_test.negative_marking;
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 end if;
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     end if;
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         -- mcq_multi / short / descriptive: left for teacher evaluation in Phase 1.
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           end loop;

                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             update public.test_attempts
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 set status = 'submitted',
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         submitted_at = now(),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 score = greatest(v_score, 0),
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         max_score = v_max,
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 percent = case when v_max > 0 then round((greatest(v_score,0) / v_max) * 100, 2) else 0 end,
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         passed = case when v_max > 0 then (greatest(v_score,0) / v_max) * 100 >= v_test.passing_percent else false end,
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 time_taken_seconds = extract(epoch from (now() - v_attempt.started_at))::int
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     where id = p_attempt_id
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         returning * into v_attempt;
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           return v_attempt;
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           end;
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           $function$;

REVOKE ALL PRIVILEGES ON FUNCTION "public".submit_attempt(bigint) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION "public".submit_attempt(bigint) TO "authenticated";

CREATE OR REPLACE FUNCTION public.sync_fee_ledger()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_delta numeric;
begin
  -- RPC path already wrote its own ledger row: skip, no double count.
  if current_setting('tacc.fee_rpc', true) = 'on' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.paid_amount <> 0 then
      insert into public.fee_payments (fee_record_id, student_id, amount, received_by, note)
        values (new.id, new.student_id, new.paid_amount, auth.uid(), 'initial paid amount');
    end if;
    return new;
  end if;
  v_delta := new.paid_amount - old.paid_amount;
  if v_delta <> 0 then
    insert into public.fee_payments (fee_record_id, student_id, amount, received_by, note)
      values (new.id, new.student_id, v_delta, auth.uid(), 'app payment');
  end if;
  return new;
end;
$function$;

REVOKE ALL PRIVILEGES ON FUNCTION "public".sync_fee_ledger() FROM PUBLIC, anon, authenticated, service_role;

CREATE VIEW public.questions_student AS SELECT id,
    class_id,
    subject_id,
    chapter_id,
    topic_id,
    qtype,
    question_text,
    image_path,
    options,
    marks,
    difficulty
   FROM questions
  WHERE status = 'published'::text;

REVOKE ALL PRIVILEGES ON TABLE "public"."questions_student" FROM PUBLIC, anon, authenticated, service_role;
GRANT TRUNCATE ON TABLE "public"."questions_student" TO "anon";
GRANT REFERENCES ON TABLE "public"."questions_student" TO "anon";
GRANT TRIGGER ON TABLE "public"."questions_student" TO "anon";
GRANT MAINTAIN ON TABLE "public"."questions_student" TO "anon";
GRANT INSERT ON TABLE "public"."questions_student" TO "authenticated";
GRANT SELECT ON TABLE "public"."questions_student" TO "authenticated";
GRANT UPDATE ON TABLE "public"."questions_student" TO "authenticated";
GRANT DELETE ON TABLE "public"."questions_student" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."questions_student" TO "authenticated";
GRANT REFERENCES ON TABLE "public"."questions_student" TO "authenticated";
GRANT TRIGGER ON TABLE "public"."questions_student" TO "authenticated";
GRANT MAINTAIN ON TABLE "public"."questions_student" TO "authenticated";
GRANT INSERT ON TABLE "public"."questions_student" TO "service_role";
GRANT SELECT ON TABLE "public"."questions_student" TO "service_role";
GRANT UPDATE ON TABLE "public"."questions_student" TO "service_role";
GRANT DELETE ON TABLE "public"."questions_student" TO "service_role";
GRANT TRUNCATE ON TABLE "public"."questions_student" TO "service_role";
GRANT REFERENCES ON TABLE "public"."questions_student" TO "service_role";
GRANT TRIGGER ON TABLE "public"."questions_student" TO "service_role";
GRANT MAINTAIN ON TABLE "public"."questions_student" TO "service_role";

ALTER TABLE "public"."bookmarks" ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE "public"."bookmarks" FROM PUBLIC, anon, authenticated, service_role;
GRANT TRUNCATE ON TABLE "public"."bookmarks" TO "anon";
GRANT REFERENCES ON TABLE "public"."bookmarks" TO "anon";
GRANT TRIGGER ON TABLE "public"."bookmarks" TO "anon";
GRANT MAINTAIN ON TABLE "public"."bookmarks" TO "anon";
GRANT INSERT ON TABLE "public"."bookmarks" TO "authenticated";
GRANT SELECT ON TABLE "public"."bookmarks" TO "authenticated";
GRANT UPDATE ON TABLE "public"."bookmarks" TO "authenticated";
GRANT DELETE ON TABLE "public"."bookmarks" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."bookmarks" TO "authenticated";
GRANT REFERENCES ON TABLE "public"."bookmarks" TO "authenticated";
GRANT TRIGGER ON TABLE "public"."bookmarks" TO "authenticated";
GRANT MAINTAIN ON TABLE "public"."bookmarks" TO "authenticated";
GRANT INSERT ON TABLE "public"."bookmarks" TO "service_role";
GRANT SELECT ON TABLE "public"."bookmarks" TO "service_role";
GRANT UPDATE ON TABLE "public"."bookmarks" TO "service_role";
GRANT DELETE ON TABLE "public"."bookmarks" TO "service_role";
GRANT TRUNCATE ON TABLE "public"."bookmarks" TO "service_role";
GRANT REFERENCES ON TABLE "public"."bookmarks" TO "service_role";
GRANT TRIGGER ON TABLE "public"."bookmarks" TO "service_role";
GRANT MAINTAIN ON TABLE "public"."bookmarks" TO "service_role";

ALTER TABLE "public"."audit_logs" ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE "public"."audit_logs" FROM PUBLIC, anon, authenticated, service_role;
GRANT TRUNCATE ON TABLE "public"."audit_logs" TO "anon";
GRANT REFERENCES ON TABLE "public"."audit_logs" TO "anon";
GRANT TRIGGER ON TABLE "public"."audit_logs" TO "anon";
GRANT MAINTAIN ON TABLE "public"."audit_logs" TO "anon";
GRANT INSERT ON TABLE "public"."audit_logs" TO "authenticated";
GRANT SELECT ON TABLE "public"."audit_logs" TO "authenticated";
GRANT UPDATE ON TABLE "public"."audit_logs" TO "authenticated";
GRANT DELETE ON TABLE "public"."audit_logs" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."audit_logs" TO "authenticated";
GRANT REFERENCES ON TABLE "public"."audit_logs" TO "authenticated";
GRANT TRIGGER ON TABLE "public"."audit_logs" TO "authenticated";
GRANT MAINTAIN ON TABLE "public"."audit_logs" TO "authenticated";
GRANT INSERT ON TABLE "public"."audit_logs" TO "service_role";
GRANT SELECT ON TABLE "public"."audit_logs" TO "service_role";
GRANT UPDATE ON TABLE "public"."audit_logs" TO "service_role";
GRANT DELETE ON TABLE "public"."audit_logs" TO "service_role";
GRANT TRUNCATE ON TABLE "public"."audit_logs" TO "service_role";
GRANT REFERENCES ON TABLE "public"."audit_logs" TO "service_role";
GRANT TRIGGER ON TABLE "public"."audit_logs" TO "service_role";
GRANT MAINTAIN ON TABLE "public"."audit_logs" TO "service_role";

ALTER TABLE "public"."doubts" ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE "public"."doubts" FROM PUBLIC, anon, authenticated, service_role;
GRANT TRUNCATE ON TABLE "public"."doubts" TO "anon";
GRANT REFERENCES ON TABLE "public"."doubts" TO "anon";
GRANT TRIGGER ON TABLE "public"."doubts" TO "anon";
GRANT MAINTAIN ON TABLE "public"."doubts" TO "anon";
GRANT INSERT ON TABLE "public"."doubts" TO "authenticated";
GRANT SELECT ON TABLE "public"."doubts" TO "authenticated";
GRANT UPDATE ON TABLE "public"."doubts" TO "authenticated";
GRANT DELETE ON TABLE "public"."doubts" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."doubts" TO "authenticated";
GRANT REFERENCES ON TABLE "public"."doubts" TO "authenticated";
GRANT TRIGGER ON TABLE "public"."doubts" TO "authenticated";
GRANT MAINTAIN ON TABLE "public"."doubts" TO "authenticated";
GRANT INSERT ON TABLE "public"."doubts" TO "service_role";
GRANT SELECT ON TABLE "public"."doubts" TO "service_role";
GRANT UPDATE ON TABLE "public"."doubts" TO "service_role";
GRANT DELETE ON TABLE "public"."doubts" TO "service_role";
GRANT TRUNCATE ON TABLE "public"."doubts" TO "service_role";
GRANT REFERENCES ON TABLE "public"."doubts" TO "service_role";
GRANT TRIGGER ON TABLE "public"."doubts" TO "service_role";
GRANT MAINTAIN ON TABLE "public"."doubts" TO "service_role";

ALTER TABLE "public"."fee_plans" ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE "public"."fee_plans" FROM PUBLIC, anon, authenticated, service_role;
GRANT TRUNCATE ON TABLE "public"."fee_plans" TO "anon";
GRANT REFERENCES ON TABLE "public"."fee_plans" TO "anon";
GRANT TRIGGER ON TABLE "public"."fee_plans" TO "anon";
GRANT MAINTAIN ON TABLE "public"."fee_plans" TO "anon";
GRANT INSERT ON TABLE "public"."fee_plans" TO "authenticated";
GRANT SELECT ON TABLE "public"."fee_plans" TO "authenticated";
GRANT UPDATE ON TABLE "public"."fee_plans" TO "authenticated";
GRANT DELETE ON TABLE "public"."fee_plans" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."fee_plans" TO "authenticated";
GRANT REFERENCES ON TABLE "public"."fee_plans" TO "authenticated";
GRANT TRIGGER ON TABLE "public"."fee_plans" TO "authenticated";
GRANT MAINTAIN ON TABLE "public"."fee_plans" TO "authenticated";
GRANT INSERT ON TABLE "public"."fee_plans" TO "service_role";
GRANT SELECT ON TABLE "public"."fee_plans" TO "service_role";
GRANT UPDATE ON TABLE "public"."fee_plans" TO "service_role";
GRANT DELETE ON TABLE "public"."fee_plans" TO "service_role";
GRANT TRUNCATE ON TABLE "public"."fee_plans" TO "service_role";
GRANT REFERENCES ON TABLE "public"."fee_plans" TO "service_role";
GRANT TRIGGER ON TABLE "public"."fee_plans" TO "service_role";
GRANT MAINTAIN ON TABLE "public"."fee_plans" TO "service_role";

ALTER TABLE "public"."tests" ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE "public"."tests" FROM PUBLIC, anon, authenticated, service_role;
GRANT TRUNCATE ON TABLE "public"."tests" TO "anon";
GRANT REFERENCES ON TABLE "public"."tests" TO "anon";
GRANT TRIGGER ON TABLE "public"."tests" TO "anon";
GRANT MAINTAIN ON TABLE "public"."tests" TO "anon";
GRANT INSERT ON TABLE "public"."tests" TO "authenticated";
GRANT SELECT ON TABLE "public"."tests" TO "authenticated";
GRANT UPDATE ON TABLE "public"."tests" TO "authenticated";
GRANT DELETE ON TABLE "public"."tests" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."tests" TO "authenticated";
GRANT REFERENCES ON TABLE "public"."tests" TO "authenticated";
GRANT TRIGGER ON TABLE "public"."tests" TO "authenticated";
GRANT MAINTAIN ON TABLE "public"."tests" TO "authenticated";
GRANT INSERT ON TABLE "public"."tests" TO "service_role";
GRANT SELECT ON TABLE "public"."tests" TO "service_role";
GRANT UPDATE ON TABLE "public"."tests" TO "service_role";
GRANT DELETE ON TABLE "public"."tests" TO "service_role";
GRANT TRUNCATE ON TABLE "public"."tests" TO "service_role";
GRANT REFERENCES ON TABLE "public"."tests" TO "service_role";
GRANT TRIGGER ON TABLE "public"."tests" TO "service_role";
GRANT MAINTAIN ON TABLE "public"."tests" TO "service_role";

ALTER TABLE "public"."content_progress" ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE "public"."content_progress" FROM PUBLIC, anon, authenticated, service_role;
GRANT TRUNCATE ON TABLE "public"."content_progress" TO "anon";
GRANT REFERENCES ON TABLE "public"."content_progress" TO "anon";
GRANT TRIGGER ON TABLE "public"."content_progress" TO "anon";
GRANT MAINTAIN ON TABLE "public"."content_progress" TO "anon";
GRANT INSERT ON TABLE "public"."content_progress" TO "authenticated";
GRANT SELECT ON TABLE "public"."content_progress" TO "authenticated";
GRANT UPDATE ON TABLE "public"."content_progress" TO "authenticated";
GRANT DELETE ON TABLE "public"."content_progress" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."content_progress" TO "authenticated";
GRANT REFERENCES ON TABLE "public"."content_progress" TO "authenticated";
GRANT TRIGGER ON TABLE "public"."content_progress" TO "authenticated";
GRANT MAINTAIN ON TABLE "public"."content_progress" TO "authenticated";
GRANT INSERT ON TABLE "public"."content_progress" TO "service_role";
GRANT SELECT ON TABLE "public"."content_progress" TO "service_role";
GRANT UPDATE ON TABLE "public"."content_progress" TO "service_role";
GRANT DELETE ON TABLE "public"."content_progress" TO "service_role";
GRANT TRUNCATE ON TABLE "public"."content_progress" TO "service_role";
GRANT REFERENCES ON TABLE "public"."content_progress" TO "service_role";
GRANT TRIGGER ON TABLE "public"."content_progress" TO "service_role";
GRANT MAINTAIN ON TABLE "public"."content_progress" TO "service_role";

ALTER TABLE "public"."questions" ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE "public"."questions" FROM PUBLIC, anon, authenticated, service_role;
GRANT TRUNCATE ON TABLE "public"."questions" TO "anon";
GRANT REFERENCES ON TABLE "public"."questions" TO "anon";
GRANT TRIGGER ON TABLE "public"."questions" TO "anon";
GRANT MAINTAIN ON TABLE "public"."questions" TO "anon";
GRANT INSERT ON TABLE "public"."questions" TO "authenticated";
GRANT SELECT ON TABLE "public"."questions" TO "authenticated";
GRANT UPDATE ON TABLE "public"."questions" TO "authenticated";
GRANT DELETE ON TABLE "public"."questions" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."questions" TO "authenticated";
GRANT REFERENCES ON TABLE "public"."questions" TO "authenticated";
GRANT TRIGGER ON TABLE "public"."questions" TO "authenticated";
GRANT MAINTAIN ON TABLE "public"."questions" TO "authenticated";
GRANT INSERT ON TABLE "public"."questions" TO "service_role";
GRANT SELECT ON TABLE "public"."questions" TO "service_role";
GRANT UPDATE ON TABLE "public"."questions" TO "service_role";
GRANT DELETE ON TABLE "public"."questions" TO "service_role";
GRANT TRUNCATE ON TABLE "public"."questions" TO "service_role";
GRANT REFERENCES ON TABLE "public"."questions" TO "service_role";
GRANT TRIGGER ON TABLE "public"."questions" TO "service_role";
GRANT MAINTAIN ON TABLE "public"."questions" TO "service_role";

ALTER TABLE "public"."test_questions" ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE "public"."test_questions" FROM PUBLIC, anon, authenticated, service_role;
GRANT TRUNCATE ON TABLE "public"."test_questions" TO "anon";
GRANT REFERENCES ON TABLE "public"."test_questions" TO "anon";
GRANT TRIGGER ON TABLE "public"."test_questions" TO "anon";
GRANT MAINTAIN ON TABLE "public"."test_questions" TO "anon";
GRANT INSERT ON TABLE "public"."test_questions" TO "authenticated";
GRANT SELECT ON TABLE "public"."test_questions" TO "authenticated";
GRANT UPDATE ON TABLE "public"."test_questions" TO "authenticated";
GRANT DELETE ON TABLE "public"."test_questions" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."test_questions" TO "authenticated";
GRANT REFERENCES ON TABLE "public"."test_questions" TO "authenticated";
GRANT TRIGGER ON TABLE "public"."test_questions" TO "authenticated";
GRANT MAINTAIN ON TABLE "public"."test_questions" TO "authenticated";
GRANT INSERT ON TABLE "public"."test_questions" TO "service_role";
GRANT SELECT ON TABLE "public"."test_questions" TO "service_role";
GRANT UPDATE ON TABLE "public"."test_questions" TO "service_role";
GRANT DELETE ON TABLE "public"."test_questions" TO "service_role";
GRANT TRUNCATE ON TABLE "public"."test_questions" TO "service_role";
GRANT REFERENCES ON TABLE "public"."test_questions" TO "service_role";
GRANT TRIGGER ON TABLE "public"."test_questions" TO "service_role";
GRANT MAINTAIN ON TABLE "public"."test_questions" TO "service_role";

ALTER TABLE "public"."test_attempts" ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE "public"."test_attempts" FROM PUBLIC, anon, authenticated, service_role;
GRANT TRUNCATE ON TABLE "public"."test_attempts" TO "anon";
GRANT REFERENCES ON TABLE "public"."test_attempts" TO "anon";
GRANT TRIGGER ON TABLE "public"."test_attempts" TO "anon";
GRANT MAINTAIN ON TABLE "public"."test_attempts" TO "anon";
GRANT INSERT ON TABLE "public"."test_attempts" TO "authenticated";
GRANT SELECT ON TABLE "public"."test_attempts" TO "authenticated";
GRANT UPDATE ON TABLE "public"."test_attempts" TO "authenticated";
GRANT DELETE ON TABLE "public"."test_attempts" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."test_attempts" TO "authenticated";
GRANT REFERENCES ON TABLE "public"."test_attempts" TO "authenticated";
GRANT TRIGGER ON TABLE "public"."test_attempts" TO "authenticated";
GRANT MAINTAIN ON TABLE "public"."test_attempts" TO "authenticated";
GRANT INSERT ON TABLE "public"."test_attempts" TO "service_role";
GRANT SELECT ON TABLE "public"."test_attempts" TO "service_role";
GRANT UPDATE ON TABLE "public"."test_attempts" TO "service_role";
GRANT DELETE ON TABLE "public"."test_attempts" TO "service_role";
GRANT TRUNCATE ON TABLE "public"."test_attempts" TO "service_role";
GRANT REFERENCES ON TABLE "public"."test_attempts" TO "service_role";
GRANT TRIGGER ON TABLE "public"."test_attempts" TO "service_role";
GRANT MAINTAIN ON TABLE "public"."test_attempts" TO "service_role";

ALTER TABLE "public"."assignments" ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE "public"."assignments" FROM PUBLIC, anon, authenticated, service_role;
GRANT TRUNCATE ON TABLE "public"."assignments" TO "anon";
GRANT REFERENCES ON TABLE "public"."assignments" TO "anon";
GRANT TRIGGER ON TABLE "public"."assignments" TO "anon";
GRANT MAINTAIN ON TABLE "public"."assignments" TO "anon";
GRANT INSERT ON TABLE "public"."assignments" TO "authenticated";
GRANT SELECT ON TABLE "public"."assignments" TO "authenticated";
GRANT UPDATE ON TABLE "public"."assignments" TO "authenticated";
GRANT DELETE ON TABLE "public"."assignments" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."assignments" TO "authenticated";
GRANT REFERENCES ON TABLE "public"."assignments" TO "authenticated";
GRANT TRIGGER ON TABLE "public"."assignments" TO "authenticated";
GRANT MAINTAIN ON TABLE "public"."assignments" TO "authenticated";
GRANT INSERT ON TABLE "public"."assignments" TO "service_role";
GRANT SELECT ON TABLE "public"."assignments" TO "service_role";
GRANT UPDATE ON TABLE "public"."assignments" TO "service_role";
GRANT DELETE ON TABLE "public"."assignments" TO "service_role";
GRANT TRUNCATE ON TABLE "public"."assignments" TO "service_role";
GRANT REFERENCES ON TABLE "public"."assignments" TO "service_role";
GRANT TRIGGER ON TABLE "public"."assignments" TO "service_role";
GRANT MAINTAIN ON TABLE "public"."assignments" TO "service_role";

ALTER TABLE "public"."submissions" ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE "public"."submissions" FROM PUBLIC, anon, authenticated, service_role;
GRANT TRUNCATE ON TABLE "public"."submissions" TO "anon";
GRANT REFERENCES ON TABLE "public"."submissions" TO "anon";
GRANT TRIGGER ON TABLE "public"."submissions" TO "anon";
GRANT MAINTAIN ON TABLE "public"."submissions" TO "anon";
GRANT INSERT ON TABLE "public"."submissions" TO "authenticated";
GRANT SELECT ON TABLE "public"."submissions" TO "authenticated";
GRANT UPDATE ON TABLE "public"."submissions" TO "authenticated";
GRANT DELETE ON TABLE "public"."submissions" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."submissions" TO "authenticated";
GRANT REFERENCES ON TABLE "public"."submissions" TO "authenticated";
GRANT TRIGGER ON TABLE "public"."submissions" TO "authenticated";
GRANT MAINTAIN ON TABLE "public"."submissions" TO "authenticated";
GRANT INSERT ON TABLE "public"."submissions" TO "service_role";
GRANT SELECT ON TABLE "public"."submissions" TO "service_role";
GRANT UPDATE ON TABLE "public"."submissions" TO "service_role";
GRANT DELETE ON TABLE "public"."submissions" TO "service_role";
GRANT TRUNCATE ON TABLE "public"."submissions" TO "service_role";
GRANT REFERENCES ON TABLE "public"."submissions" TO "service_role";
GRANT TRIGGER ON TABLE "public"."submissions" TO "service_role";
GRANT MAINTAIN ON TABLE "public"."submissions" TO "service_role";

ALTER TABLE "public"."attendance" ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE "public"."attendance" FROM PUBLIC, anon, authenticated, service_role;
GRANT TRUNCATE ON TABLE "public"."attendance" TO "anon";
GRANT REFERENCES ON TABLE "public"."attendance" TO "anon";
GRANT TRIGGER ON TABLE "public"."attendance" TO "anon";
GRANT MAINTAIN ON TABLE "public"."attendance" TO "anon";
GRANT INSERT ON TABLE "public"."attendance" TO "authenticated";
GRANT SELECT ON TABLE "public"."attendance" TO "authenticated";
GRANT UPDATE ON TABLE "public"."attendance" TO "authenticated";
GRANT DELETE ON TABLE "public"."attendance" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."attendance" TO "authenticated";
GRANT REFERENCES ON TABLE "public"."attendance" TO "authenticated";
GRANT TRIGGER ON TABLE "public"."attendance" TO "authenticated";
GRANT MAINTAIN ON TABLE "public"."attendance" TO "authenticated";
GRANT INSERT ON TABLE "public"."attendance" TO "service_role";
GRANT SELECT ON TABLE "public"."attendance" TO "service_role";
GRANT UPDATE ON TABLE "public"."attendance" TO "service_role";
GRANT DELETE ON TABLE "public"."attendance" TO "service_role";
GRANT TRUNCATE ON TABLE "public"."attendance" TO "service_role";
GRANT REFERENCES ON TABLE "public"."attendance" TO "service_role";
GRANT TRIGGER ON TABLE "public"."attendance" TO "service_role";
GRANT MAINTAIN ON TABLE "public"."attendance" TO "service_role";

ALTER TABLE "public"."timetable_entries" ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE "public"."timetable_entries" FROM PUBLIC, anon, authenticated, service_role;
GRANT TRUNCATE ON TABLE "public"."timetable_entries" TO "anon";
GRANT REFERENCES ON TABLE "public"."timetable_entries" TO "anon";
GRANT TRIGGER ON TABLE "public"."timetable_entries" TO "anon";
GRANT MAINTAIN ON TABLE "public"."timetable_entries" TO "anon";
GRANT INSERT ON TABLE "public"."timetable_entries" TO "authenticated";
GRANT SELECT ON TABLE "public"."timetable_entries" TO "authenticated";
GRANT UPDATE ON TABLE "public"."timetable_entries" TO "authenticated";
GRANT DELETE ON TABLE "public"."timetable_entries" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."timetable_entries" TO "authenticated";
GRANT REFERENCES ON TABLE "public"."timetable_entries" TO "authenticated";
GRANT TRIGGER ON TABLE "public"."timetable_entries" TO "authenticated";
GRANT MAINTAIN ON TABLE "public"."timetable_entries" TO "authenticated";
GRANT INSERT ON TABLE "public"."timetable_entries" TO "service_role";
GRANT SELECT ON TABLE "public"."timetable_entries" TO "service_role";
GRANT UPDATE ON TABLE "public"."timetable_entries" TO "service_role";
GRANT DELETE ON TABLE "public"."timetable_entries" TO "service_role";
GRANT TRUNCATE ON TABLE "public"."timetable_entries" TO "service_role";
GRANT REFERENCES ON TABLE "public"."timetable_entries" TO "service_role";
GRANT TRIGGER ON TABLE "public"."timetable_entries" TO "service_role";
GRANT MAINTAIN ON TABLE "public"."timetable_entries" TO "service_role";

ALTER TABLE "public"."holidays" ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE "public"."holidays" FROM PUBLIC, anon, authenticated, service_role;
GRANT TRUNCATE ON TABLE "public"."holidays" TO "anon";
GRANT REFERENCES ON TABLE "public"."holidays" TO "anon";
GRANT TRIGGER ON TABLE "public"."holidays" TO "anon";
GRANT MAINTAIN ON TABLE "public"."holidays" TO "anon";
GRANT INSERT ON TABLE "public"."holidays" TO "authenticated";
GRANT SELECT ON TABLE "public"."holidays" TO "authenticated";
GRANT UPDATE ON TABLE "public"."holidays" TO "authenticated";
GRANT DELETE ON TABLE "public"."holidays" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."holidays" TO "authenticated";
GRANT REFERENCES ON TABLE "public"."holidays" TO "authenticated";
GRANT TRIGGER ON TABLE "public"."holidays" TO "authenticated";
GRANT MAINTAIN ON TABLE "public"."holidays" TO "authenticated";
GRANT INSERT ON TABLE "public"."holidays" TO "service_role";
GRANT SELECT ON TABLE "public"."holidays" TO "service_role";
GRANT UPDATE ON TABLE "public"."holidays" TO "service_role";
GRANT DELETE ON TABLE "public"."holidays" TO "service_role";
GRANT TRUNCATE ON TABLE "public"."holidays" TO "service_role";
GRANT REFERENCES ON TABLE "public"."holidays" TO "service_role";
GRANT TRIGGER ON TABLE "public"."holidays" TO "service_role";
GRANT MAINTAIN ON TABLE "public"."holidays" TO "service_role";

ALTER TABLE "public"."notifications" ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE "public"."notifications" FROM PUBLIC, anon, authenticated, service_role;
GRANT TRUNCATE ON TABLE "public"."notifications" TO "anon";
GRANT REFERENCES ON TABLE "public"."notifications" TO "anon";
GRANT TRIGGER ON TABLE "public"."notifications" TO "anon";
GRANT MAINTAIN ON TABLE "public"."notifications" TO "anon";
GRANT INSERT ON TABLE "public"."notifications" TO "authenticated";
GRANT SELECT ON TABLE "public"."notifications" TO "authenticated";
GRANT UPDATE ON TABLE "public"."notifications" TO "authenticated";
GRANT DELETE ON TABLE "public"."notifications" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."notifications" TO "authenticated";
GRANT REFERENCES ON TABLE "public"."notifications" TO "authenticated";
GRANT TRIGGER ON TABLE "public"."notifications" TO "authenticated";
GRANT MAINTAIN ON TABLE "public"."notifications" TO "authenticated";
GRANT INSERT ON TABLE "public"."notifications" TO "service_role";
GRANT SELECT ON TABLE "public"."notifications" TO "service_role";
GRANT UPDATE ON TABLE "public"."notifications" TO "service_role";
GRANT DELETE ON TABLE "public"."notifications" TO "service_role";
GRANT TRUNCATE ON TABLE "public"."notifications" TO "service_role";
GRANT REFERENCES ON TABLE "public"."notifications" TO "service_role";
GRANT TRIGGER ON TABLE "public"."notifications" TO "service_role";
GRANT MAINTAIN ON TABLE "public"."notifications" TO "service_role";

ALTER TABLE "public"."announcements" ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE "public"."announcements" FROM PUBLIC, anon, authenticated, service_role;
GRANT TRUNCATE ON TABLE "public"."announcements" TO "anon";
GRANT REFERENCES ON TABLE "public"."announcements" TO "anon";
GRANT TRIGGER ON TABLE "public"."announcements" TO "anon";
GRANT MAINTAIN ON TABLE "public"."announcements" TO "anon";
GRANT INSERT ON TABLE "public"."announcements" TO "authenticated";
GRANT SELECT ON TABLE "public"."announcements" TO "authenticated";
GRANT UPDATE ON TABLE "public"."announcements" TO "authenticated";
GRANT DELETE ON TABLE "public"."announcements" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."announcements" TO "authenticated";
GRANT REFERENCES ON TABLE "public"."announcements" TO "authenticated";
GRANT TRIGGER ON TABLE "public"."announcements" TO "authenticated";
GRANT MAINTAIN ON TABLE "public"."announcements" TO "authenticated";
GRANT INSERT ON TABLE "public"."announcements" TO "service_role";
GRANT SELECT ON TABLE "public"."announcements" TO "service_role";
GRANT UPDATE ON TABLE "public"."announcements" TO "service_role";
GRANT DELETE ON TABLE "public"."announcements" TO "service_role";
GRANT TRUNCATE ON TABLE "public"."announcements" TO "service_role";
GRANT REFERENCES ON TABLE "public"."announcements" TO "service_role";
GRANT TRIGGER ON TABLE "public"."announcements" TO "service_role";
GRANT MAINTAIN ON TABLE "public"."announcements" TO "service_role";

ALTER TABLE "public"."fee_records" ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE "public"."fee_records" FROM PUBLIC, anon, authenticated, service_role;
GRANT TRUNCATE ON TABLE "public"."fee_records" TO "anon";
GRANT REFERENCES ON TABLE "public"."fee_records" TO "anon";
GRANT TRIGGER ON TABLE "public"."fee_records" TO "anon";
GRANT MAINTAIN ON TABLE "public"."fee_records" TO "anon";
GRANT INSERT ON TABLE "public"."fee_records" TO "authenticated";
GRANT SELECT ON TABLE "public"."fee_records" TO "authenticated";
GRANT UPDATE ON TABLE "public"."fee_records" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."fee_records" TO "authenticated";
GRANT REFERENCES ON TABLE "public"."fee_records" TO "authenticated";
GRANT TRIGGER ON TABLE "public"."fee_records" TO "authenticated";
GRANT MAINTAIN ON TABLE "public"."fee_records" TO "authenticated";
GRANT INSERT ON TABLE "public"."fee_records" TO "service_role";
GRANT SELECT ON TABLE "public"."fee_records" TO "service_role";
GRANT UPDATE ON TABLE "public"."fee_records" TO "service_role";
GRANT DELETE ON TABLE "public"."fee_records" TO "service_role";
GRANT TRUNCATE ON TABLE "public"."fee_records" TO "service_role";
GRANT REFERENCES ON TABLE "public"."fee_records" TO "service_role";
GRANT TRIGGER ON TABLE "public"."fee_records" TO "service_role";
GRANT MAINTAIN ON TABLE "public"."fee_records" TO "service_role";

ALTER TABLE "public"."attempt_responses" ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE "public"."attempt_responses" FROM PUBLIC, anon, authenticated, service_role;
GRANT TRUNCATE ON TABLE "public"."attempt_responses" TO "anon";
GRANT REFERENCES ON TABLE "public"."attempt_responses" TO "anon";
GRANT TRIGGER ON TABLE "public"."attempt_responses" TO "anon";
GRANT MAINTAIN ON TABLE "public"."attempt_responses" TO "anon";
GRANT SELECT ON TABLE "public"."attempt_responses" TO "authenticated";
GRANT DELETE ON TABLE "public"."attempt_responses" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."attempt_responses" TO "authenticated";
GRANT REFERENCES ON TABLE "public"."attempt_responses" TO "authenticated";
GRANT TRIGGER ON TABLE "public"."attempt_responses" TO "authenticated";
GRANT MAINTAIN ON TABLE "public"."attempt_responses" TO "authenticated";
GRANT INSERT ON TABLE "public"."attempt_responses" TO "service_role";
GRANT SELECT ON TABLE "public"."attempt_responses" TO "service_role";
GRANT UPDATE ON TABLE "public"."attempt_responses" TO "service_role";
GRANT DELETE ON TABLE "public"."attempt_responses" TO "service_role";
GRANT TRUNCATE ON TABLE "public"."attempt_responses" TO "service_role";
GRANT REFERENCES ON TABLE "public"."attempt_responses" TO "service_role";
GRANT TRIGGER ON TABLE "public"."attempt_responses" TO "service_role";
GRANT MAINTAIN ON TABLE "public"."attempt_responses" TO "service_role";

ALTER TABLE "public"."live_classes" ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE "public"."live_classes" FROM PUBLIC, anon, authenticated, service_role;
GRANT TRUNCATE ON TABLE "public"."live_classes" TO "anon";
GRANT REFERENCES ON TABLE "public"."live_classes" TO "anon";
GRANT TRIGGER ON TABLE "public"."live_classes" TO "anon";
GRANT MAINTAIN ON TABLE "public"."live_classes" TO "anon";
GRANT INSERT ON TABLE "public"."live_classes" TO "authenticated";
GRANT SELECT ON TABLE "public"."live_classes" TO "authenticated";
GRANT UPDATE ON TABLE "public"."live_classes" TO "authenticated";
GRANT DELETE ON TABLE "public"."live_classes" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."live_classes" TO "authenticated";
GRANT REFERENCES ON TABLE "public"."live_classes" TO "authenticated";
GRANT TRIGGER ON TABLE "public"."live_classes" TO "authenticated";
GRANT MAINTAIN ON TABLE "public"."live_classes" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."live_classes" TO "service_role";
GRANT REFERENCES ON TABLE "public"."live_classes" TO "service_role";
GRANT TRIGGER ON TABLE "public"."live_classes" TO "service_role";
GRANT MAINTAIN ON TABLE "public"."live_classes" TO "service_role";

ALTER TABLE "public"."push_config" ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE "public"."push_config" FROM PUBLIC, anon, authenticated, service_role;
GRANT TRUNCATE ON TABLE "public"."push_config" TO "anon";
GRANT REFERENCES ON TABLE "public"."push_config" TO "anon";
GRANT TRIGGER ON TABLE "public"."push_config" TO "anon";
GRANT MAINTAIN ON TABLE "public"."push_config" TO "anon";
GRANT INSERT ON TABLE "public"."push_config" TO "authenticated";
GRANT SELECT ON TABLE "public"."push_config" TO "authenticated";
GRANT UPDATE ON TABLE "public"."push_config" TO "authenticated";
GRANT DELETE ON TABLE "public"."push_config" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."push_config" TO "authenticated";
GRANT REFERENCES ON TABLE "public"."push_config" TO "authenticated";
GRANT TRIGGER ON TABLE "public"."push_config" TO "authenticated";
GRANT MAINTAIN ON TABLE "public"."push_config" TO "authenticated";
GRANT INSERT ON TABLE "public"."push_config" TO "service_role";
GRANT SELECT ON TABLE "public"."push_config" TO "service_role";
GRANT UPDATE ON TABLE "public"."push_config" TO "service_role";
GRANT DELETE ON TABLE "public"."push_config" TO "service_role";
GRANT TRUNCATE ON TABLE "public"."push_config" TO "service_role";
GRANT REFERENCES ON TABLE "public"."push_config" TO "service_role";
GRANT TRIGGER ON TABLE "public"."push_config" TO "service_role";
GRANT MAINTAIN ON TABLE "public"."push_config" TO "service_role";

ALTER TABLE "public"."push_subscriptions" ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE "public"."push_subscriptions" FROM PUBLIC, anon, authenticated, service_role;
GRANT TRUNCATE ON TABLE "public"."push_subscriptions" TO "anon";
GRANT REFERENCES ON TABLE "public"."push_subscriptions" TO "anon";
GRANT TRIGGER ON TABLE "public"."push_subscriptions" TO "anon";
GRANT MAINTAIN ON TABLE "public"."push_subscriptions" TO "anon";
GRANT INSERT ON TABLE "public"."push_subscriptions" TO "authenticated";
GRANT SELECT ON TABLE "public"."push_subscriptions" TO "authenticated";
GRANT UPDATE ON TABLE "public"."push_subscriptions" TO "authenticated";
GRANT DELETE ON TABLE "public"."push_subscriptions" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."push_subscriptions" TO "authenticated";
GRANT REFERENCES ON TABLE "public"."push_subscriptions" TO "authenticated";
GRANT TRIGGER ON TABLE "public"."push_subscriptions" TO "authenticated";
GRANT MAINTAIN ON TABLE "public"."push_subscriptions" TO "authenticated";
GRANT INSERT ON TABLE "public"."push_subscriptions" TO "service_role";
GRANT SELECT ON TABLE "public"."push_subscriptions" TO "service_role";
GRANT UPDATE ON TABLE "public"."push_subscriptions" TO "service_role";
GRANT DELETE ON TABLE "public"."push_subscriptions" TO "service_role";
GRANT TRUNCATE ON TABLE "public"."push_subscriptions" TO "service_role";
GRANT REFERENCES ON TABLE "public"."push_subscriptions" TO "service_role";
GRANT TRIGGER ON TABLE "public"."push_subscriptions" TO "service_role";
GRANT MAINTAIN ON TABLE "public"."push_subscriptions" TO "service_role";

ALTER TABLE "public"."studio_generations" ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE "public"."studio_generations" FROM PUBLIC, anon, authenticated, service_role;
GRANT TRUNCATE ON TABLE "public"."studio_generations" TO "anon";
GRANT REFERENCES ON TABLE "public"."studio_generations" TO "anon";
GRANT TRIGGER ON TABLE "public"."studio_generations" TO "anon";
GRANT MAINTAIN ON TABLE "public"."studio_generations" TO "anon";
GRANT INSERT ON TABLE "public"."studio_generations" TO "authenticated";
GRANT SELECT ON TABLE "public"."studio_generations" TO "authenticated";
GRANT UPDATE ON TABLE "public"."studio_generations" TO "authenticated";
GRANT DELETE ON TABLE "public"."studio_generations" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."studio_generations" TO "authenticated";
GRANT REFERENCES ON TABLE "public"."studio_generations" TO "authenticated";
GRANT TRIGGER ON TABLE "public"."studio_generations" TO "authenticated";
GRANT MAINTAIN ON TABLE "public"."studio_generations" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."studio_generations" TO "service_role";
GRANT REFERENCES ON TABLE "public"."studio_generations" TO "service_role";
GRANT TRIGGER ON TABLE "public"."studio_generations" TO "service_role";
GRANT MAINTAIN ON TABLE "public"."studio_generations" TO "service_role";

ALTER TABLE "public"."fee_payments" ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE "public"."fee_payments" FROM PUBLIC, anon, authenticated, service_role;
GRANT TRUNCATE ON TABLE "public"."fee_payments" TO "anon";
GRANT REFERENCES ON TABLE "public"."fee_payments" TO "anon";
GRANT TRIGGER ON TABLE "public"."fee_payments" TO "anon";
GRANT MAINTAIN ON TABLE "public"."fee_payments" TO "anon";
GRANT SELECT ON TABLE "public"."fee_payments" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."fee_payments" TO "authenticated";
GRANT REFERENCES ON TABLE "public"."fee_payments" TO "authenticated";
GRANT TRIGGER ON TABLE "public"."fee_payments" TO "authenticated";
GRANT MAINTAIN ON TABLE "public"."fee_payments" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."fee_payments" TO "service_role";
GRANT REFERENCES ON TABLE "public"."fee_payments" TO "service_role";
GRANT TRIGGER ON TABLE "public"."fee_payments" TO "service_role";
GRANT MAINTAIN ON TABLE "public"."fee_payments" TO "service_role";

ALTER TABLE "public"."profiles" ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE "public"."profiles" FROM PUBLIC, anon, authenticated, service_role;
GRANT TRUNCATE ON TABLE "public"."profiles" TO "anon";
GRANT REFERENCES ON TABLE "public"."profiles" TO "anon";
GRANT TRIGGER ON TABLE "public"."profiles" TO "anon";
GRANT MAINTAIN ON TABLE "public"."profiles" TO "anon";
GRANT INSERT ON TABLE "public"."profiles" TO "authenticated";
GRANT SELECT ON TABLE "public"."profiles" TO "authenticated";
GRANT UPDATE ON TABLE "public"."profiles" TO "authenticated";
GRANT DELETE ON TABLE "public"."profiles" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."profiles" TO "authenticated";
GRANT REFERENCES ON TABLE "public"."profiles" TO "authenticated";
GRANT TRIGGER ON TABLE "public"."profiles" TO "authenticated";
GRANT MAINTAIN ON TABLE "public"."profiles" TO "authenticated";
GRANT INSERT ON TABLE "public"."profiles" TO "service_role";
GRANT SELECT ON TABLE "public"."profiles" TO "service_role";
GRANT UPDATE ON TABLE "public"."profiles" TO "service_role";
GRANT DELETE ON TABLE "public"."profiles" TO "service_role";
GRANT TRUNCATE ON TABLE "public"."profiles" TO "service_role";
GRANT REFERENCES ON TABLE "public"."profiles" TO "service_role";
GRANT TRIGGER ON TABLE "public"."profiles" TO "service_role";
GRANT MAINTAIN ON TABLE "public"."profiles" TO "service_role";

ALTER TABLE "public"."academic_sessions" ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE "public"."academic_sessions" FROM PUBLIC, anon, authenticated, service_role;
GRANT TRUNCATE ON TABLE "public"."academic_sessions" TO "anon";
GRANT REFERENCES ON TABLE "public"."academic_sessions" TO "anon";
GRANT TRIGGER ON TABLE "public"."academic_sessions" TO "anon";
GRANT MAINTAIN ON TABLE "public"."academic_sessions" TO "anon";
GRANT INSERT ON TABLE "public"."academic_sessions" TO "authenticated";
GRANT SELECT ON TABLE "public"."academic_sessions" TO "authenticated";
GRANT UPDATE ON TABLE "public"."academic_sessions" TO "authenticated";
GRANT DELETE ON TABLE "public"."academic_sessions" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."academic_sessions" TO "authenticated";
GRANT REFERENCES ON TABLE "public"."academic_sessions" TO "authenticated";
GRANT TRIGGER ON TABLE "public"."academic_sessions" TO "authenticated";
GRANT MAINTAIN ON TABLE "public"."academic_sessions" TO "authenticated";
GRANT INSERT ON TABLE "public"."academic_sessions" TO "service_role";
GRANT SELECT ON TABLE "public"."academic_sessions" TO "service_role";
GRANT UPDATE ON TABLE "public"."academic_sessions" TO "service_role";
GRANT DELETE ON TABLE "public"."academic_sessions" TO "service_role";
GRANT TRUNCATE ON TABLE "public"."academic_sessions" TO "service_role";
GRANT REFERENCES ON TABLE "public"."academic_sessions" TO "service_role";
GRANT TRIGGER ON TABLE "public"."academic_sessions" TO "service_role";
GRANT MAINTAIN ON TABLE "public"."academic_sessions" TO "service_role";

ALTER TABLE "public"."classes" ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE "public"."classes" FROM PUBLIC, anon, authenticated, service_role;
GRANT TRUNCATE ON TABLE "public"."classes" TO "anon";
GRANT REFERENCES ON TABLE "public"."classes" TO "anon";
GRANT TRIGGER ON TABLE "public"."classes" TO "anon";
GRANT MAINTAIN ON TABLE "public"."classes" TO "anon";
GRANT INSERT ON TABLE "public"."classes" TO "authenticated";
GRANT SELECT ON TABLE "public"."classes" TO "authenticated";
GRANT UPDATE ON TABLE "public"."classes" TO "authenticated";
GRANT DELETE ON TABLE "public"."classes" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."classes" TO "authenticated";
GRANT REFERENCES ON TABLE "public"."classes" TO "authenticated";
GRANT TRIGGER ON TABLE "public"."classes" TO "authenticated";
GRANT MAINTAIN ON TABLE "public"."classes" TO "authenticated";
GRANT INSERT ON TABLE "public"."classes" TO "service_role";
GRANT SELECT ON TABLE "public"."classes" TO "service_role";
GRANT UPDATE ON TABLE "public"."classes" TO "service_role";
GRANT DELETE ON TABLE "public"."classes" TO "service_role";
GRANT TRUNCATE ON TABLE "public"."classes" TO "service_role";
GRANT REFERENCES ON TABLE "public"."classes" TO "service_role";
GRANT TRIGGER ON TABLE "public"."classes" TO "service_role";
GRANT MAINTAIN ON TABLE "public"."classes" TO "service_role";

ALTER TABLE "public"."batches" ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE "public"."batches" FROM PUBLIC, anon, authenticated, service_role;
GRANT TRUNCATE ON TABLE "public"."batches" TO "anon";
GRANT REFERENCES ON TABLE "public"."batches" TO "anon";
GRANT TRIGGER ON TABLE "public"."batches" TO "anon";
GRANT MAINTAIN ON TABLE "public"."batches" TO "anon";
GRANT INSERT ON TABLE "public"."batches" TO "authenticated";
GRANT SELECT ON TABLE "public"."batches" TO "authenticated";
GRANT UPDATE ON TABLE "public"."batches" TO "authenticated";
GRANT DELETE ON TABLE "public"."batches" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."batches" TO "authenticated";
GRANT REFERENCES ON TABLE "public"."batches" TO "authenticated";
GRANT TRIGGER ON TABLE "public"."batches" TO "authenticated";
GRANT MAINTAIN ON TABLE "public"."batches" TO "authenticated";
GRANT INSERT ON TABLE "public"."batches" TO "service_role";
GRANT SELECT ON TABLE "public"."batches" TO "service_role";
GRANT UPDATE ON TABLE "public"."batches" TO "service_role";
GRANT DELETE ON TABLE "public"."batches" TO "service_role";
GRANT TRUNCATE ON TABLE "public"."batches" TO "service_role";
GRANT REFERENCES ON TABLE "public"."batches" TO "service_role";
GRANT TRIGGER ON TABLE "public"."batches" TO "service_role";
GRANT MAINTAIN ON TABLE "public"."batches" TO "service_role";

ALTER TABLE "public"."subjects" ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE "public"."subjects" FROM PUBLIC, anon, authenticated, service_role;
GRANT TRUNCATE ON TABLE "public"."subjects" TO "anon";
GRANT REFERENCES ON TABLE "public"."subjects" TO "anon";
GRANT TRIGGER ON TABLE "public"."subjects" TO "anon";
GRANT MAINTAIN ON TABLE "public"."subjects" TO "anon";
GRANT INSERT ON TABLE "public"."subjects" TO "authenticated";
GRANT SELECT ON TABLE "public"."subjects" TO "authenticated";
GRANT UPDATE ON TABLE "public"."subjects" TO "authenticated";
GRANT DELETE ON TABLE "public"."subjects" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."subjects" TO "authenticated";
GRANT REFERENCES ON TABLE "public"."subjects" TO "authenticated";
GRANT TRIGGER ON TABLE "public"."subjects" TO "authenticated";
GRANT MAINTAIN ON TABLE "public"."subjects" TO "authenticated";
GRANT INSERT ON TABLE "public"."subjects" TO "service_role";
GRANT SELECT ON TABLE "public"."subjects" TO "service_role";
GRANT UPDATE ON TABLE "public"."subjects" TO "service_role";
GRANT DELETE ON TABLE "public"."subjects" TO "service_role";
GRANT TRUNCATE ON TABLE "public"."subjects" TO "service_role";
GRANT REFERENCES ON TABLE "public"."subjects" TO "service_role";
GRANT TRIGGER ON TABLE "public"."subjects" TO "service_role";
GRANT MAINTAIN ON TABLE "public"."subjects" TO "service_role";

ALTER TABLE "public"."chapters" ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE "public"."chapters" FROM PUBLIC, anon, authenticated, service_role;
GRANT TRUNCATE ON TABLE "public"."chapters" TO "anon";
GRANT REFERENCES ON TABLE "public"."chapters" TO "anon";
GRANT TRIGGER ON TABLE "public"."chapters" TO "anon";
GRANT MAINTAIN ON TABLE "public"."chapters" TO "anon";
GRANT INSERT ON TABLE "public"."chapters" TO "authenticated";
GRANT SELECT ON TABLE "public"."chapters" TO "authenticated";
GRANT UPDATE ON TABLE "public"."chapters" TO "authenticated";
GRANT DELETE ON TABLE "public"."chapters" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."chapters" TO "authenticated";
GRANT REFERENCES ON TABLE "public"."chapters" TO "authenticated";
GRANT TRIGGER ON TABLE "public"."chapters" TO "authenticated";
GRANT MAINTAIN ON TABLE "public"."chapters" TO "authenticated";
GRANT INSERT ON TABLE "public"."chapters" TO "service_role";
GRANT SELECT ON TABLE "public"."chapters" TO "service_role";
GRANT UPDATE ON TABLE "public"."chapters" TO "service_role";
GRANT DELETE ON TABLE "public"."chapters" TO "service_role";
GRANT TRUNCATE ON TABLE "public"."chapters" TO "service_role";
GRANT REFERENCES ON TABLE "public"."chapters" TO "service_role";
GRANT TRIGGER ON TABLE "public"."chapters" TO "service_role";
GRANT MAINTAIN ON TABLE "public"."chapters" TO "service_role";

ALTER TABLE "public"."topics" ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE "public"."topics" FROM PUBLIC, anon, authenticated, service_role;
GRANT TRUNCATE ON TABLE "public"."topics" TO "anon";
GRANT REFERENCES ON TABLE "public"."topics" TO "anon";
GRANT TRIGGER ON TABLE "public"."topics" TO "anon";
GRANT MAINTAIN ON TABLE "public"."topics" TO "anon";
GRANT INSERT ON TABLE "public"."topics" TO "authenticated";
GRANT SELECT ON TABLE "public"."topics" TO "authenticated";
GRANT UPDATE ON TABLE "public"."topics" TO "authenticated";
GRANT DELETE ON TABLE "public"."topics" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."topics" TO "authenticated";
GRANT REFERENCES ON TABLE "public"."topics" TO "authenticated";
GRANT TRIGGER ON TABLE "public"."topics" TO "authenticated";
GRANT MAINTAIN ON TABLE "public"."topics" TO "authenticated";
GRANT INSERT ON TABLE "public"."topics" TO "service_role";
GRANT SELECT ON TABLE "public"."topics" TO "service_role";
GRANT UPDATE ON TABLE "public"."topics" TO "service_role";
GRANT DELETE ON TABLE "public"."topics" TO "service_role";
GRANT TRUNCATE ON TABLE "public"."topics" TO "service_role";
GRANT REFERENCES ON TABLE "public"."topics" TO "service_role";
GRANT TRIGGER ON TABLE "public"."topics" TO "service_role";
GRANT MAINTAIN ON TABLE "public"."topics" TO "service_role";

ALTER TABLE "public"."enrollments" ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE "public"."enrollments" FROM PUBLIC, anon, authenticated, service_role;
GRANT TRUNCATE ON TABLE "public"."enrollments" TO "anon";
GRANT REFERENCES ON TABLE "public"."enrollments" TO "anon";
GRANT TRIGGER ON TABLE "public"."enrollments" TO "anon";
GRANT MAINTAIN ON TABLE "public"."enrollments" TO "anon";
GRANT INSERT ON TABLE "public"."enrollments" TO "authenticated";
GRANT SELECT ON TABLE "public"."enrollments" TO "authenticated";
GRANT UPDATE ON TABLE "public"."enrollments" TO "authenticated";
GRANT DELETE ON TABLE "public"."enrollments" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."enrollments" TO "authenticated";
GRANT REFERENCES ON TABLE "public"."enrollments" TO "authenticated";
GRANT TRIGGER ON TABLE "public"."enrollments" TO "authenticated";
GRANT MAINTAIN ON TABLE "public"."enrollments" TO "authenticated";
GRANT INSERT ON TABLE "public"."enrollments" TO "service_role";
GRANT SELECT ON TABLE "public"."enrollments" TO "service_role";
GRANT UPDATE ON TABLE "public"."enrollments" TO "service_role";
GRANT DELETE ON TABLE "public"."enrollments" TO "service_role";
GRANT TRUNCATE ON TABLE "public"."enrollments" TO "service_role";
GRANT REFERENCES ON TABLE "public"."enrollments" TO "service_role";
GRANT TRIGGER ON TABLE "public"."enrollments" TO "service_role";
GRANT MAINTAIN ON TABLE "public"."enrollments" TO "service_role";

ALTER TABLE "public"."guardian_links" ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE "public"."guardian_links" FROM PUBLIC, anon, authenticated, service_role;
GRANT TRUNCATE ON TABLE "public"."guardian_links" TO "anon";
GRANT REFERENCES ON TABLE "public"."guardian_links" TO "anon";
GRANT TRIGGER ON TABLE "public"."guardian_links" TO "anon";
GRANT MAINTAIN ON TABLE "public"."guardian_links" TO "anon";
GRANT INSERT ON TABLE "public"."guardian_links" TO "authenticated";
GRANT SELECT ON TABLE "public"."guardian_links" TO "authenticated";
GRANT UPDATE ON TABLE "public"."guardian_links" TO "authenticated";
GRANT DELETE ON TABLE "public"."guardian_links" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."guardian_links" TO "authenticated";
GRANT REFERENCES ON TABLE "public"."guardian_links" TO "authenticated";
GRANT TRIGGER ON TABLE "public"."guardian_links" TO "authenticated";
GRANT MAINTAIN ON TABLE "public"."guardian_links" TO "authenticated";
GRANT INSERT ON TABLE "public"."guardian_links" TO "service_role";
GRANT SELECT ON TABLE "public"."guardian_links" TO "service_role";
GRANT UPDATE ON TABLE "public"."guardian_links" TO "service_role";
GRANT DELETE ON TABLE "public"."guardian_links" TO "service_role";
GRANT TRUNCATE ON TABLE "public"."guardian_links" TO "service_role";
GRANT REFERENCES ON TABLE "public"."guardian_links" TO "service_role";
GRANT TRIGGER ON TABLE "public"."guardian_links" TO "service_role";
GRANT MAINTAIN ON TABLE "public"."guardian_links" TO "service_role";

ALTER TABLE "public"."notes" ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE "public"."notes" FROM PUBLIC, anon, authenticated, service_role;
GRANT TRUNCATE ON TABLE "public"."notes" TO "anon";
GRANT REFERENCES ON TABLE "public"."notes" TO "anon";
GRANT TRIGGER ON TABLE "public"."notes" TO "anon";
GRANT MAINTAIN ON TABLE "public"."notes" TO "anon";
GRANT INSERT ON TABLE "public"."notes" TO "authenticated";
GRANT SELECT ON TABLE "public"."notes" TO "authenticated";
GRANT UPDATE ON TABLE "public"."notes" TO "authenticated";
GRANT DELETE ON TABLE "public"."notes" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."notes" TO "authenticated";
GRANT REFERENCES ON TABLE "public"."notes" TO "authenticated";
GRANT TRIGGER ON TABLE "public"."notes" TO "authenticated";
GRANT MAINTAIN ON TABLE "public"."notes" TO "authenticated";
GRANT INSERT ON TABLE "public"."notes" TO "service_role";
GRANT SELECT ON TABLE "public"."notes" TO "service_role";
GRANT UPDATE ON TABLE "public"."notes" TO "service_role";
GRANT DELETE ON TABLE "public"."notes" TO "service_role";
GRANT TRUNCATE ON TABLE "public"."notes" TO "service_role";
GRANT REFERENCES ON TABLE "public"."notes" TO "service_role";
GRANT TRIGGER ON TABLE "public"."notes" TO "service_role";
GRANT MAINTAIN ON TABLE "public"."notes" TO "service_role";

ALTER TABLE "public"."materials" ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE "public"."materials" FROM PUBLIC, anon, authenticated, service_role;
GRANT TRUNCATE ON TABLE "public"."materials" TO "anon";
GRANT REFERENCES ON TABLE "public"."materials" TO "anon";
GRANT TRIGGER ON TABLE "public"."materials" TO "anon";
GRANT MAINTAIN ON TABLE "public"."materials" TO "anon";
GRANT INSERT ON TABLE "public"."materials" TO "authenticated";
GRANT SELECT ON TABLE "public"."materials" TO "authenticated";
GRANT UPDATE ON TABLE "public"."materials" TO "authenticated";
GRANT DELETE ON TABLE "public"."materials" TO "authenticated";
GRANT TRUNCATE ON TABLE "public"."materials" TO "authenticated";
GRANT REFERENCES ON TABLE "public"."materials" TO "authenticated";
GRANT TRIGGER ON TABLE "public"."materials" TO "authenticated";
GRANT MAINTAIN ON TABLE "public"."materials" TO "authenticated";
GRANT INSERT ON TABLE "public"."materials" TO "service_role";
GRANT SELECT ON TABLE "public"."materials" TO "service_role";
GRANT UPDATE ON TABLE "public"."materials" TO "service_role";
GRANT DELETE ON TABLE "public"."materials" TO "service_role";
GRANT TRUNCATE ON TABLE "public"."materials" TO "service_role";
GRANT REFERENCES ON TABLE "public"."materials" TO "service_role";
GRANT TRIGGER ON TABLE "public"."materials" TO "service_role";
GRANT MAINTAIN ON TABLE "public"."materials" TO "service_role";

CREATE POLICY "profiles_admin_write" ON "public"."profiles" AS PERMISSIVE FOR UPDATE TO PUBLIC
 USING ((my_role() = 'admin'::user_role));

CREATE POLICY "academic_sessions_read" ON "public"."academic_sessions" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING ((auth.uid() IS NOT NULL));

CREATE POLICY "academic_sessions_staff_write" ON "public"."academic_sessions" AS PERMISSIVE FOR ALL TO PUBLIC
 USING (is_staff())
 WITH CHECK (is_staff());

CREATE POLICY "classes_staff_write" ON "public"."classes" AS PERMISSIVE FOR ALL TO PUBLIC
 USING (is_staff())
 WITH CHECK (is_staff());

CREATE POLICY "batches_read" ON "public"."batches" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING ((auth.uid() IS NOT NULL));

CREATE POLICY "batches_staff_write" ON "public"."batches" AS PERMISSIVE FOR ALL TO PUBLIC
 USING (is_staff())
 WITH CHECK (is_staff());

CREATE POLICY "subjects_staff_write" ON "public"."subjects" AS PERMISSIVE FOR ALL TO PUBLIC
 USING (is_staff())
 WITH CHECK (is_staff());

CREATE POLICY "chapters_staff_write" ON "public"."chapters" AS PERMISSIVE FOR ALL TO PUBLIC
 USING (is_staff())
 WITH CHECK (is_staff());

CREATE POLICY "topics_read" ON "public"."topics" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING ((auth.uid() IS NOT NULL));

CREATE POLICY "topics_staff_write" ON "public"."topics" AS PERMISSIVE FOR ALL TO PUBLIC
 USING (is_staff())
 WITH CHECK (is_staff());

CREATE POLICY "holidays_read" ON "public"."holidays" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING ((auth.uid() IS NOT NULL));

CREATE POLICY "holidays_staff_write" ON "public"."holidays" AS PERMISSIVE FOR ALL TO PUBLIC
 USING (is_staff())
 WITH CHECK (is_staff());

CREATE POLICY "timetable_entries_staff_write" ON "public"."timetable_entries" AS PERMISSIVE FOR ALL TO PUBLIC
 USING (is_staff())
 WITH CHECK (is_staff());

CREATE POLICY "profiles_own_read" ON "public"."profiles" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING ((id = auth.uid()));

CREATE POLICY "guardian_read" ON "public"."guardian_links" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING (((guardian_id = auth.uid()) OR (student_id = auth.uid()) OR is_staff()));

CREATE POLICY "guardian_staff_write" ON "public"."guardian_links" AS PERMISSIVE FOR ALL TO PUBLIC
 USING (is_staff())
 WITH CHECK (is_staff());

CREATE POLICY "notes_read" ON "public"."notes" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING ((is_staff() OR ((status = 'published'::text) AND enrolled_in(class_id))));

CREATE POLICY "notes_write" ON "public"."notes" AS PERMISSIVE FOR ALL TO PUBLIC
 USING (((teacher_id = auth.uid()) OR (my_role() = 'admin'::user_role)))
 WITH CHECK (((teacher_id = auth.uid()) OR (my_role() = 'admin'::user_role)));

CREATE POLICY "materials_read" ON "public"."materials" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING ((is_staff() OR ((status = 'published'::text) AND enrolled_in(class_id))));

CREATE POLICY "materials_write" ON "public"."materials" AS PERMISSIVE FOR ALL TO PUBLIC
 USING (((teacher_id = auth.uid()) OR (my_role() = 'admin'::user_role)))
 WITH CHECK (((teacher_id = auth.uid()) OR (my_role() = 'admin'::user_role)));

CREATE POLICY "bookmarks_own" ON "public"."bookmarks" AS PERMISSIVE FOR ALL TO PUBLIC
 USING ((user_id = auth.uid()))
 WITH CHECK ((user_id = auth.uid()));

CREATE POLICY "progress_own" ON "public"."content_progress" AS PERMISSIVE FOR ALL TO PUBLIC
 USING ((user_id = auth.uid()))
 WITH CHECK ((user_id = auth.uid()));

CREATE POLICY "questions_staff" ON "public"."questions" AS PERMISSIVE FOR ALL TO PUBLIC
 USING (is_staff())
 WITH CHECK (is_staff());

CREATE POLICY "tests_staff_write" ON "public"."tests" AS PERMISSIVE FOR ALL TO PUBLIC
 USING (((teacher_id = auth.uid()) OR (my_role() = 'admin'::user_role)))
 WITH CHECK (((teacher_id = auth.uid()) OR (my_role() = 'admin'::user_role)));

CREATE POLICY "tests_student_read" ON "public"."tests" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING ((is_staff() OR ((status = 'published'::text) AND enrolled_in(class_id))));

CREATE POLICY "test_questions_staff" ON "public"."test_questions" AS PERMISSIVE FOR ALL TO PUBLIC
 USING (is_staff())
 WITH CHECK (is_staff());

CREATE POLICY "responses_via_attempt" ON "public"."attempt_responses" AS PERMISSIVE FOR ALL TO PUBLIC
 USING ((EXISTS ( SELECT 1
   FROM test_attempts a
  WHERE ((a.id = attempt_responses.attempt_id) AND ((a.student_id = auth.uid()) OR is_staff())))))
 WITH CHECK ((EXISTS ( SELECT 1
   FROM test_attempts a
  WHERE ((a.id = attempt_responses.attempt_id) AND (a.student_id = auth.uid()) AND (a.status = 'in_progress'::text)))));

CREATE POLICY "assignments_read" ON "public"."assignments" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING ((is_staff() OR ((status = 'published'::text) AND enrolled_in(class_id))));

CREATE POLICY "assignments_write" ON "public"."assignments" AS PERMISSIVE FOR ALL TO PUBLIC
 USING (((teacher_id = auth.uid()) OR (my_role() = 'admin'::user_role)))
 WITH CHECK (((teacher_id = auth.uid()) OR (my_role() = 'admin'::user_role)));

CREATE POLICY "announcements_read" ON "public"."announcements" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING (((class_id IS NULL) OR enrolled_in(class_id) OR is_staff()));

CREATE POLICY "announcements_write" ON "public"."announcements" AS PERMISSIVE FOR ALL TO PUBLIC
 USING (is_staff())
 WITH CHECK (is_staff());

CREATE POLICY "notifications_own" ON "public"."notifications" AS PERMISSIVE FOR ALL TO PUBLIC
 USING ((user_id = auth.uid()))
 WITH CHECK ((user_id = auth.uid()));

CREATE POLICY "doubts_own" ON "public"."doubts" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING (((student_id = auth.uid()) OR is_staff()));

CREATE POLICY "doubts_insert" ON "public"."doubts" AS PERMISSIVE FOR INSERT TO PUBLIC
 WITH CHECK ((student_id = auth.uid()));

CREATE POLICY "doubts_staff_answer" ON "public"."doubts" AS PERMISSIVE FOR UPDATE TO PUBLIC
 USING ((is_staff() OR (student_id = auth.uid())));

CREATE POLICY "audit_admin_read" ON "public"."audit_logs" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING ((my_role() = 'admin'::user_role));

DROP POLICY IF EXISTS "staff upload files" ON "storage"."objects";

CREATE POLICY "staff upload files" ON "storage"."objects" AS PERMISSIVE FOR INSERT TO "authenticated"
 WITH CHECK (((bucket_id = ANY (ARRAY['materials'::text, 'notes-files'::text, 'images'::text])) AND is_staff()));

DROP POLICY IF EXISTS "staff update files" ON "storage"."objects";

CREATE POLICY "staff update files" ON "storage"."objects" AS PERMISSIVE FOR UPDATE TO "authenticated"
 USING (((bucket_id = ANY (ARRAY['materials'::text, 'notes-files'::text, 'images'::text])) AND is_staff()))
 WITH CHECK (((bucket_id = ANY (ARRAY['materials'::text, 'notes-files'::text, 'images'::text])) AND is_staff()));

DROP POLICY IF EXISTS "staff delete files" ON "storage"."objects";

CREATE POLICY "staff delete files" ON "storage"."objects" AS PERMISSIVE FOR DELETE TO "authenticated"
 USING (((bucket_id = ANY (ARRAY['materials'::text, 'notes-files'::text, 'images'::text])) AND is_staff()));

DROP POLICY IF EXISTS "read class files" ON "storage"."objects";

CREATE POLICY "read class files" ON "storage"."objects" AS PERMISSIVE FOR SELECT TO "authenticated"
 USING (((bucket_id = ANY (ARRAY['materials'::text, 'notes-files'::text])) AND (is_staff() OR enrolled_in(((storage.foldername(name))[1])::bigint))));

CREATE POLICY "profiles_self_update" ON "public"."profiles" AS PERMISSIVE FOR UPDATE TO PUBLIC
 USING ((id = auth.uid()))
 WITH CHECK ((id = auth.uid()));

CREATE POLICY "fee_records_own_read" ON "public"."fee_records" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING (((student_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM guardian_links g
  WHERE ((g.guardian_id = auth.uid()) AND (g.student_id = fee_records.student_id))))));

DROP POLICY IF EXISTS "avatar upload own" ON "storage"."objects";

CREATE POLICY "avatar upload own" ON "storage"."objects" AS PERMISSIVE FOR INSERT TO "authenticated"
 WITH CHECK (((bucket_id = 'avatars'::text) AND (((storage.foldername(name))[1] = (auth.uid())::text) OR is_staff())));

DROP POLICY IF EXISTS "avatar update own" ON "storage"."objects";

CREATE POLICY "avatar update own" ON "storage"."objects" AS PERMISSIVE FOR UPDATE TO "authenticated"
 USING (((bucket_id = 'avatars'::text) AND (((storage.foldername(name))[1] = (auth.uid())::text) OR is_staff())))
 WITH CHECK (((bucket_id = 'avatars'::text) AND (((storage.foldername(name))[1] = (auth.uid())::text) OR is_staff())));

DROP POLICY IF EXISTS "avatar read signed-in" ON "storage"."objects";

CREATE POLICY "avatar read signed-in" ON "storage"."objects" AS PERMISSIVE FOR SELECT TO "authenticated"
 USING ((bucket_id = 'avatars'::text));

CREATE POLICY "profiles_admin_delete" ON "public"."profiles" AS PERMISSIVE FOR DELETE TO PUBLIC
 USING ((my_role() = 'admin'::user_role));

CREATE POLICY "notifications_staff_insert" ON "public"."notifications" AS PERMISSIVE FOR INSERT TO PUBLIC
 WITH CHECK (is_staff());

CREATE POLICY "live_read" ON "public"."live_classes" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING ((is_staff() OR enrolled_in(class_id)));

CREATE POLICY "live_write" ON "public"."live_classes" AS PERMISSIVE FOR ALL TO PUBLIC
 USING (is_staff())
 WITH CHECK (is_staff());

CREATE POLICY "push_subs_own" ON "public"."push_subscriptions" AS PERMISSIVE FOR ALL TO PUBLIC
 USING ((user_id = auth.uid()))
 WITH CHECK ((user_id = auth.uid()));

CREATE POLICY "studio_gen_own" ON "public"."studio_generations" AS PERMISSIVE FOR ALL TO PUBLIC
 USING ((user_id = auth.uid()))
 WITH CHECK ((user_id = auth.uid()));

CREATE POLICY "classes_read" ON "public"."classes" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING ((is_staff() OR enrolled_in(id)));

CREATE POLICY "subjects_read" ON "public"."subjects" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING ((is_staff() OR enrolled_in(class_id)));

CREATE POLICY "submissions_student_update" ON "public"."submissions" AS PERMISSIVE FOR UPDATE TO PUBLIC
 USING ((student_id = auth.uid()))
 WITH CHECK ((student_id = auth.uid()));

CREATE POLICY "chapters_read" ON "public"."chapters" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING ((is_staff() OR (EXISTS ( SELECT 1
   FROM subjects s
  WHERE ((s.id = chapters.subject_id) AND enrolled_in(s.class_id))))));

CREATE POLICY "timetable_entries_read" ON "public"."timetable_entries" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING ((is_staff() OR (class_id IS NULL) OR enrolled_in(class_id)));

CREATE POLICY "attempts_own_insert" ON "public"."test_attempts" AS PERMISSIVE FOR INSERT TO PUBLIC
 WITH CHECK (((student_id = auth.uid()) AND (status = 'in_progress'::text) AND (submitted_at IS NULL) AND (score IS NULL) AND (max_score IS NULL) AND (percent IS NULL) AND (passed IS NULL) AND (time_taken_seconds IS NULL) AND (is_staff() OR (EXISTS ( SELECT 1
   FROM tests t
  WHERE ((t.id = test_attempts.test_id) AND (t.status = 'published'::text) AND enrolled_in(t.class_id)))))));

CREATE POLICY "fee_payments_own_read" ON "public"."fee_payments" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING (((student_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM guardian_links g
  WHERE ((g.guardian_id = auth.uid()) AND (g.student_id = fee_payments.student_id))))));

CREATE POLICY "submissions_student_select" ON "public"."submissions" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING ((student_id = auth.uid()));

CREATE POLICY "submissions_student_insert" ON "public"."submissions" AS PERMISSIVE FOR INSERT TO PUBLIC
 WITH CHECK ((student_id = auth.uid()));

CREATE POLICY "profiles_admin_read" ON "public"."profiles" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING ((my_role() = 'admin'::user_role));

CREATE POLICY "profiles_teacher_read" ON "public"."profiles" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING ((EXISTS ( SELECT 1
   FROM enrollments e
  WHERE ((e.user_id = profiles.id) AND teacher_teaches_class(auth.uid(), e.class_id)))));

CREATE POLICY "fee_records_admin_select" ON "public"."fee_records" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING ((my_role() = 'admin'::user_role));

CREATE POLICY "fee_records_admin_insert" ON "public"."fee_records" AS PERMISSIVE FOR INSERT TO PUBLIC
 WITH CHECK ((my_role() = 'admin'::user_role));

CREATE POLICY "fee_records_admin_update" ON "public"."fee_records" AS PERMISSIVE FOR UPDATE TO PUBLIC
 USING ((my_role() = 'admin'::user_role))
 WITH CHECK ((my_role() = 'admin'::user_role));

CREATE POLICY "fee_records_teacher_select" ON "public"."fee_records" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING (teacher_teaches_class(auth.uid(), class_id));

CREATE POLICY "fee_records_teacher_insert" ON "public"."fee_records" AS PERMISSIVE FOR INSERT TO PUBLIC
 WITH CHECK (teacher_teaches_class(auth.uid(), class_id));

CREATE POLICY "fee_records_teacher_update" ON "public"."fee_records" AS PERMISSIVE FOR UPDATE TO PUBLIC
 USING (teacher_teaches_class(auth.uid(), class_id))
 WITH CHECK (teacher_teaches_class(auth.uid(), class_id));

CREATE POLICY "fee_plans_admin_all" ON "public"."fee_plans" AS PERMISSIVE FOR ALL TO PUBLIC
 USING ((my_role() = 'admin'::user_role))
 WITH CHECK ((my_role() = 'admin'::user_role));

CREATE POLICY "fee_plans_teacher_select" ON "public"."fee_plans" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING (teacher_teaches_class(auth.uid(), class_id));

CREATE POLICY "fee_plans_teacher_insert" ON "public"."fee_plans" AS PERMISSIVE FOR INSERT TO PUBLIC
 WITH CHECK (teacher_teaches_class(auth.uid(), class_id));

CREATE POLICY "fee_plans_teacher_update" ON "public"."fee_plans" AS PERMISSIVE FOR UPDATE TO PUBLIC
 USING (teacher_teaches_class(auth.uid(), class_id))
 WITH CHECK (teacher_teaches_class(auth.uid(), class_id));

CREATE POLICY "attendance_own_read" ON "public"."attendance" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING (((student_id = auth.uid()) OR (EXISTS ( SELECT 1
   FROM guardian_links g
  WHERE ((g.guardian_id = auth.uid()) AND (g.student_id = attendance.student_id))))));

CREATE POLICY "attendance_admin_read" ON "public"."attendance" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING ((my_role() = 'admin'::user_role));

CREATE POLICY "attendance_teacher_read" ON "public"."attendance" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING (teacher_teaches_class(auth.uid(), class_id));

CREATE POLICY "attendance_admin_write" ON "public"."attendance" AS PERMISSIVE FOR ALL TO PUBLIC
 USING ((my_role() = 'admin'::user_role))
 WITH CHECK ((my_role() = 'admin'::user_role));

CREATE POLICY "attendance_teacher_write" ON "public"."attendance" AS PERMISSIVE FOR ALL TO PUBLIC
 USING (teacher_teaches_class(auth.uid(), class_id))
 WITH CHECK (teacher_teaches_class(auth.uid(), class_id));

CREATE POLICY "enroll_own_read" ON "public"."enrollments" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING ((user_id = auth.uid()));

CREATE POLICY "enroll_admin_read" ON "public"."enrollments" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING ((my_role() = 'admin'::user_role));

CREATE POLICY "enroll_teacher_read" ON "public"."enrollments" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING (teacher_teaches_class(auth.uid(), class_id));

CREATE POLICY "enroll_admin_write" ON "public"."enrollments" AS PERMISSIVE FOR ALL TO PUBLIC
 USING ((my_role() = 'admin'::user_role))
 WITH CHECK ((my_role() = 'admin'::user_role));

CREATE POLICY "enroll_teacher_write" ON "public"."enrollments" AS PERMISSIVE FOR ALL TO PUBLIC
 USING (teacher_teaches_class(auth.uid(), class_id))
 WITH CHECK (teacher_teaches_class(auth.uid(), class_id));

CREATE POLICY "attempts_student_read" ON "public"."test_attempts" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING ((student_id = auth.uid()));

CREATE POLICY "attempts_admin_read" ON "public"."test_attempts" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING ((my_role() = 'admin'::user_role));

CREATE POLICY "attempts_teacher_read" ON "public"."test_attempts" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING ((EXISTS ( SELECT 1
   FROM tests t
  WHERE ((t.id = test_attempts.test_id) AND teacher_teaches_class(auth.uid(), t.class_id)))));

CREATE POLICY "submissions_admin_all" ON "public"."submissions" AS PERMISSIVE FOR ALL TO PUBLIC
 USING ((my_role() = 'admin'::user_role))
 WITH CHECK ((my_role() = 'admin'::user_role));

CREATE POLICY "submissions_teacher_select" ON "public"."submissions" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING ((EXISTS ( SELECT 1
   FROM assignments a
  WHERE ((a.id = submissions.assignment_id) AND ((a.teacher_id = auth.uid()) OR teacher_teaches_class(auth.uid(), a.class_id))))));

CREATE POLICY "submissions_teacher_update" ON "public"."submissions" AS PERMISSIVE FOR UPDATE TO PUBLIC
 USING ((EXISTS ( SELECT 1
   FROM assignments a
  WHERE ((a.id = submissions.assignment_id) AND ((a.teacher_id = auth.uid()) OR teacher_teaches_class(auth.uid(), a.class_id))))))
 WITH CHECK ((EXISTS ( SELECT 1
   FROM assignments a
  WHERE ((a.id = submissions.assignment_id) AND ((a.teacher_id = auth.uid()) OR teacher_teaches_class(auth.uid(), a.class_id))))));

DROP POLICY IF EXISTS "submissions insert own" ON "storage"."objects";

CREATE POLICY "submissions insert own" ON "storage"."objects" AS PERMISSIVE FOR INSERT TO "authenticated"
 WITH CHECK (((bucket_id = 'submissions'::text) AND (((storage.foldername(name))[1] = (auth.uid())::text) OR is_staff())));

DROP POLICY IF EXISTS "submissions update own" ON "storage"."objects";

CREATE POLICY "submissions update own" ON "storage"."objects" AS PERMISSIVE FOR UPDATE TO "authenticated"
 USING (((bucket_id = 'submissions'::text) AND (((storage.foldername(name))[1] = (auth.uid())::text) OR is_staff())))
 WITH CHECK (((bucket_id = 'submissions'::text) AND (((storage.foldername(name))[1] = (auth.uid())::text) OR is_staff())));

DROP POLICY IF EXISTS "submissions read own or staff" ON "storage"."objects";

CREATE POLICY "submissions read own or staff" ON "storage"."objects" AS PERMISSIVE FOR SELECT TO "authenticated"
 USING (((bucket_id = 'submissions'::text) AND (((storage.foldername(name))[1] = (auth.uid())::text) OR is_staff())));

CREATE POLICY "fee_payments_admin_read" ON "public"."fee_payments" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING ((my_role() = 'admin'::user_role));

CREATE POLICY "fee_payments_teacher_read" ON "public"."fee_payments" AS PERMISSIVE FOR SELECT TO PUBLIC
 USING ((EXISTS ( SELECT 1
   FROM fee_records fr
  WHERE ((fr.id = fee_payments.fee_record_id) AND teacher_teaches_class(auth.uid(), fr.class_id)))));

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;

CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION handle_new_user();

DROP TRIGGER IF EXISTS trg_guard_role ON "public"."profiles";

CREATE TRIGGER trg_guard_role BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION guard_profile_role();

DROP TRIGGER IF EXISTS trg_guard_fee_balance ON "public"."fee_records";

CREATE TRIGGER trg_guard_fee_balance BEFORE INSERT OR UPDATE ON public.fee_records FOR EACH ROW EXECUTE FUNCTION guard_fee_balance();

DROP TRIGGER IF EXISTS trg_sync_fee_ledger ON "public"."fee_records";

CREATE TRIGGER trg_sync_fee_ledger AFTER INSERT OR UPDATE ON public.fee_records FOR EACH ROW EXECUTE FUNCTION sync_fee_ledger();

DROP TRIGGER IF EXISTS trg_guard_submission_grading ON "public"."submissions";

CREATE TRIGGER trg_guard_submission_grading BEFORE INSERT OR UPDATE ON public.submissions FOR EACH ROW EXECUTE FUNCTION guard_submission_grading();

DROP TRIGGER IF EXISTS trg_guard_late_submit ON "public"."test_attempts";

CREATE TRIGGER trg_guard_late_submit BEFORE UPDATE ON public.test_attempts FOR EACH ROW EXECUTE FUNCTION guard_late_submit();

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;

GRANT INSERT (attempt_id,question_id,answer,marked_for_review,answered_at), UPDATE (attempt_id,question_id,answer,marked_for_review,answered_at) ON public.attempt_responses TO authenticated;

COMMIT;
