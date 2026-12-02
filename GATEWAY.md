# Product gateway

The first product is الديون والمخزون. Replace the fields in `worker/product.mjs` and the product assets to reuse the RTL gateway component. The component accepts the name, logo, headline lines, blurb, price, accent, hero asset, and both routes. Set the demo route and data adapter for each product.

Run `node build.mjs` before starting or deploying Wrangler. The build derives the real login and demo views from the same inventory app source. The demo build loads its own data adapter, suppresses external customer actions and production connectivity, and is served only after the Worker checks the demo session. Keep `run_worker_first` enabled.

The Worker needs `SUPABASE_URL`, `SUPABASE_PUBLIC_KEY` (the project's existing public anon key), and a 64-character random lowercase hex secret named `SYSTEM_DEMO_GATEWAY_KEY`. Store only its SHA-256 hex digest in the migration's `system_demo.gateway_credential` table. Verify real login and demo expiry. In Supabase Auth, disable **Allow new users to sign up** and verify `disable_signup` in `/auth/v1/settings` before rolling out the gateway. All demo data lives in the private Supabase schema. A Supabase Cron job deletes expired rows every five minutes. Production Auth and RLS are separate from the demo adapter.
