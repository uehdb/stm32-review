# Cloud progress

- GitHub Pages serves the static quiz and reference notes; Supabase stores each signed-in user's progress and the most recent 50 submissions per module.
- Sign-in uses a username (3–32 ASCII letters, digits, `_` or `-`) and password (minimum 8 characters in the UI). The client maps the username to a synthetic email at a reserved example.com subdomain for Supabase Auth. Email confirmation is disabled by design, and users cannot recover passwords by email. This model does not verify real-world identities.
- Only the project's publishable key is included in the browser code. Never put secret keys or database passwords here.
- The schema in `supabase-schema.sql` is already applied to the current project. It enables RLS and restricts authenticated access to records with the user's own Auth ID; the public role cannot read or modify progress. The RPC uses an expected revision, so stale snapshots cannot silently overwrite a more recent revision.
- Guests can keep working locally. Existing guest data is not uploaded unless the user chooses to import it. Import skips modules with existing account progress.
- Cross-device synchronization is available after login. Verify the sync status before changing devices. If two devices edit the same module without syncing, choose a version; a backup is retained locally before resolving a conflict. Scores are self-assessment results, not independently proctored or official grades.
- Auth confirmation and signups are configured in the Supabase dashboard. Keep rate limits in place. The application uses the official Supabase JS library via the CDN; if the service cannot load, users can still use guest mode.
