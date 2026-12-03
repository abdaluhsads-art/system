# System workspace smoke test

Run a static server from the repo root (e.g. `python -m http.server 8847`) and run
`python tests/smoke_ui.py` with Python Playwright and Chromium installed.
Optional environment variables: `SYSTEM_UI_URL` and `CHROMIUM_PATH`.

The test intercepts all Supabase requests; no user data is read or written. It exercises
the authentication error state, the 320px/390px/1440px layouts, Arabic/digit search,
stock transfer, a debt payment, the WhatsApp link, stable input while editing, invoice
save payloads, and report/chart loading. It does not verify a physical mobile keyboard
or a production account write.

The hosted gateway can add `data-login-only` to the root HTML element to preserve its
existing login-only access model; self-hosted copies retain their existing signup UI.
