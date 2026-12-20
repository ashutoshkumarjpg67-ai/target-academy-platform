-- Update storage.objects policies to use private.* helpers and (SELECT auth.uid())
DROP POLICY IF EXISTS "ta_active_account" ON storage.objects;
DROP POLICY IF EXISTS "avatar update own" ON storage.objects;
DROP POLICY IF EXISTS "avatar upload own" ON storage.objects;
DROP POLICY IF EXISTS "read class files" ON storage.objects;
DROP POLICY IF EXISTS "staff delete files" ON storage.objects;
DROP POLICY IF EXISTS "staff update files" ON storage.objects;
DROP POLICY IF EXISTS "staff upload files" ON storage.objects;
DROP POLICY IF EXISTS "submissions insert own" ON storage.objects;
DROP POLICY IF EXISTS "submissions read own or staff" ON storage.objects;
DROP POLICY IF EXISTS "submissions update own" ON storage.objects;

CREATE POLICY "ta_active_account" ON storage.objects AS RESTRICTIVE FOR ALL TO authenticated
  USING ((SELECT private.ta_account_active()))
  WITH CHECK ((SELECT private.ta_account_active()));

CREATE POLICY "avatar update own" ON storage.objects FOR UPDATE TO authenticated
  USING ((bucket_id = 'avatars'::text) AND (((storage.foldername(name))[1] = ((SELECT auth.uid()))::text) OR (SELECT private.is_staff())))
  WITH CHECK ((bucket_id = 'avatars'::text) AND (((storage.foldername(name))[1] = ((SELECT auth.uid()))::text) OR (SELECT private.is_staff())));

CREATE POLICY "avatar upload own" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK ((bucket_id = 'avatars'::text) AND (((storage.foldername(name))[1] = ((SELECT auth.uid()))::text) OR (SELECT private.is_staff())));

CREATE POLICY "read class files" ON storage.objects FOR SELECT TO authenticated
  USING ((bucket_id = ANY (ARRAY['materials'::text, 'notes-files'::text])) AND ((SELECT private.is_staff()) OR private.enrolled_in(((storage.foldername(name))[1])::bigint)));

CREATE POLICY "staff delete files" ON storage.objects FOR DELETE TO authenticated
  USING ((bucket_id = ANY (ARRAY['materials'::text, 'notes-files'::text, 'images'::text])) AND (SELECT private.is_staff()));

CREATE POLICY "staff update files" ON storage.objects FOR UPDATE TO authenticated
  USING ((bucket_id = ANY (ARRAY['materials'::text, 'notes-files'::text, 'images'::text])) AND (SELECT private.is_staff()))
  WITH CHECK ((bucket_id = ANY (ARRAY['materials'::text, 'notes-files'::text, 'images'::text])) AND (SELECT private.is_staff()));

CREATE POLICY "staff upload files" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK ((bucket_id = ANY (ARRAY['materials'::text, 'notes-files'::text, 'images'::text])) AND (SELECT private.is_staff()));

CREATE POLICY "submissions insert own" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK ((bucket_id = 'submissions'::text) AND (((storage.foldername(name))[1] = ((SELECT auth.uid()))::text) OR (SELECT private.is_staff())));

CREATE POLICY "submissions read own or staff" ON storage.objects FOR SELECT TO authenticated
  USING ((bucket_id = 'submissions'::text) AND (((storage.foldername(name))[1] = ((SELECT auth.uid()))::text) OR (SELECT private.is_staff())));

CREATE POLICY "submissions update own" ON storage.objects FOR UPDATE TO authenticated
  USING ((bucket_id = 'submissions'::text) AND (((storage.foldername(name))[1] = ((SELECT auth.uid()))::text) OR (SELECT private.is_staff())))
  WITH CHECK ((bucket_id = 'submissions'::text) AND (((storage.foldername(name))[1] = ((SELECT auth.uid()))::text) OR (SELECT private.is_staff())));

-- Revoke direct execution on public internal helper functions
REVOKE EXECUTE ON FUNCTION public.ta_account_active() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.my_role() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.is_staff() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.enrolled_in(bigint) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.teacher_teaches_class(uuid, bigint) FROM PUBLIC, anon, authenticated;
