# Production: System

`index.html` is the workspace, not the public gateway. Do not deploy it alone as a static Worker to the `system` production service: that replaces the welcome page and breaks the 15-minute demo routes.

Release the workspace inside the existing gateway Worker. Preserve `/` (welcome), `/login` and `/app` (real workspace), and `/demo`, `/demo/app`, `/demo/session`, `/demo/expired`, `/demo/exit` (isolated demo). Preserve the demo gateway secret binding by inheritance; never copy its value into source. The hosted workspace uses login-only mode, and the demo uses its own adapter instead of the production Supabase client.

Before promoting a version and after promotion, check the welcome page, login, opening a 15-minute demo session, saving and reloading an invoice inside the demo, and ending that session. Never use a real customer's data for release tests.

## Cloudflare build guard

Both GitHub builds for the System Worker (main and non-production branches) only check that the workspace source exists. Neither calls Wrangler or publishes to production. Keep automatic publishing off until CI builds the complete gateway with the inherited demo binding and verifies its routes. Promote only the tested, complete Worker from Cloudflare.
