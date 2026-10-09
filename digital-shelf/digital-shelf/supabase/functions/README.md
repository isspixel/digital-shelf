# supabase/functions

This project does not need Supabase Edge Functions. All server-side logic is SQL in
`supabase/migrations/` (SECURITY DEFINER functions with role checks), which runs on the free tier
without a separate deployment. This directory is intentionally empty.
