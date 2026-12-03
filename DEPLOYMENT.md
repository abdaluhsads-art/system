# Production: System

`index.html` is the workspace, not the public gateway. Do not deploy it alone as a static Worker to the `system` production service: that replaces the welcome page and breaks the 15-minute demo routes.

Release the workspace inside the existing gateway Worker. Preserve `/` (welcome), `/login` and `/app` (real workspace), and `/demo`, `/demo/app`, `/demo/session`, `/demo/expired`, `/demo/exit` (isolated demo). Preserve the demo gateway secret binding by inheritance; never copy its value into source. The hosted workspace uses login-only mode, and the demo uses its own adapter instead of the production Supabase client.

Before promoting a version and after promotion, check the welcome page, login, opening a 15-minute demo session, saving and reloading an invoice inside the demo, and ending that session. Never use a real customer's data for release tests.

## Cloudflare build guard

Both GitHub build triggers for this Worker (main and non-production branches) run `npx wrangler deploy --dry-run`. Pushes validate the build only and do not publish it. The old non-production trigger pushed the standalone HTML to the live Worker, removing its route handlers. Keep the dry-run guard until CI can build the full gateway bundle and verify the routes and inherited demo binding before release. Promote only the validated full Worker version from Cloudflare.
