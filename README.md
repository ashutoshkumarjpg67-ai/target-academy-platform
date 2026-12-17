# Target Academy Learning Platform

Target Academy Coaching Centre, Manikpur, Gopalganj, Bihar. The app runs on GitHub Pages, with Supabase for Auth, PostgreSQL, Storage and Edge Functions.

## Run and build

- To preview locally, serve the repo with `python3 -m http.server 8000` and open `http://localhost:8000`.
- Run `npm run build` after changing `app.js`, and commit both `app.js` and generated `app.min.js`. `npm run test:syntax` checks the release code. The minifier is pinned and used only at build time, not in the browser.
- The browser SDK is pinned to `@supabase/supabase-js` 2.89.0 under `vendor/`, with its license. Do not put service credentials in `config.js`.

## Rebuild a fresh database

1. On a **new** Supabase project, run `supabase/baseline-20261213.sql`, then the later files introduced after that baseline, starting with `supabase/migrations/20261213_target_academy_safety.sql`. **Do not rerun the old `20261204` migration on a fresh project built from this baseline**; its live changes are already represented there. Verify your current schema before either step.
2. Set up the app's Storage buckets and restore objects from your separate backup. The SQL baseline is schema only: it does not contain Auth users, student data, storage objects, Edge secrets or Auth settings. It is a recovery starting point, not a replacement for a managed Supabase backup.
3. Set the target URL and public client key in `config.js`. Keep the service-role key and Gemini key only in the Supabase Edge environment. Use an approved optional `YOUTUBE_TRANSCRIPT_PLAYER_KEY` only if your project uses that transcript path; without it the function tries its remaining fallback paths.
4. Deploy the five files under `supabase/functions/` to their matching Supabase Edge Functions, with the same verification configuration the project uses. Keep push encryption secrets and any existing runtime settings in Supabase, not Git.
5. After the frontend with the password reset form is live, use the app's real production URL as the Supabase Site URL and add it to the Redirect URLs list. Open a password reset link from a test address to verify the page and sign-in.

## Existing production rollout

1. Keep a private database backup and exact rollback before changing production. Use the new safety migration only, not the baseline. Run the migration as one transaction during a quiet window. It does not change signup or email-confirmation settings.
2. Verify with test accounts: enrolled material access, homework upload and teacher grading, normal exam answers and practice feedback, fee totals and one ledger entry per payment, and attendance by session. Check the score release and test deadline behavior with real browser timing. Older sites/cached clients can use the original test-question RPC but must reload to use the new attendance key.
3. Deploy the updated Edge Functions after the quota RPC is live. Verify one small call per function, including student and staff access. Merge the review branch after database checks pass, not before. If the app has been deployed and needs to be rolled back, restore the old frontend as well as the DB objects; do not try a schema rollback after collecting separate attendance slots without preserving those records.

## Security notes

- A live exam saves responses only during the server-defined time window. A later submit can finalize already saved responses, but cannot add or change them. Students can clear an answer before the cutoff.
- Fee totals and payment writes are database-side. Positive receipt entries are atomic and deduplicated by request ID. Old ledger entries and fees remain in place.
- Public signup is intentionally unchanged. Edge quota enforcement depends on deploying the updated Edge code, not just applying SQL.
