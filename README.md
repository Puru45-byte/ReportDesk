# ReportDesk

A website where students build a formatted college project report in six steps and download it as Word or PDF.

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and fill in your values:
   - `DATABASE_URL` — PostgreSQL connection string (URL-encode special characters like `@` as `%40` in passwords)
   - `SESSION_SECRET` — random secret string (at least 16 characters, e.g. `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)
   - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` — Google OAuth 2.0 Web Client credentials (redirect URI: `http://localhost:3000/api/auth/google/callback`)
   - `PORT` — server port (default `3000`)

## Database migration

Create the `users` and `sessions` tables (no sample data):

```bash
npm run migrate
```

## Run it

- Production start:
  ```bash
  npm start
  ```
- Development (auto-restart on server changes):
  ```bash
  npm run dev
  ```

Open **http://localhost:3000** in your browser.

## Auth & account endpoints

- `POST /api/auth/register` — create account with `name`, `phone` (10-digit Indian mobile), `email`, `password`
- `POST /api/auth/login` — log in with `email`, `password`
- `POST /api/auth/logout` — destroy current session
- `GET /api/auth/me` — returns `{ id, name, email, phone, avatar_url, needs_phone, has_password, google_linked }` or `401`
- `GET /api/auth/google` and `GET /api/auth/google/callback` — Google OAuth 2.0 (Authorization Code + state + PKCE)
- `POST /api/auth/phone` — save required Indian mobile number after Google sign-up
- `PATCH /api/account` — update authenticated user's `name` and `phone`
- `POST /api/account/password` — change password (and sign out other sessions) for password accounts
- `POST /api/account/logout-others` — sign out all other active sessions for the current user
## Payments & pricing (Razorpay)

- **Pricing config:** Edit integer paise values per report length slab in `server/config/pricing.js` (e.g., `9900` for ₹99). Setting a slab to `null` disables checkout for that length.
- **Test mode:** Put your Razorpay test credentials (`RAZORPAY_KEY_ID=rzp_test_...`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`) in `.env`. On startup the server logs `Razorpay mode: TEST` or `LIVE` without printing keys.
- **Verify flow vs. Webhooks locally:**
  - The browser checkout → `POST /api/payments/verify` flow works directly on `http://localhost:3000` with no tunnel.
  - Razorpay webhooks (`POST /api/payments/webhook`) require a public HTTPS URL. To test live webhooks locally, expose port `3000` with a tunnel (e.g., `ngrok http 3000` or Cloudflare Tunnel) and set the Razorpay Dashboard webhook URL to `https://<your-tunnel-host>/api/payments/webhook`.
  - **Webhook events to subscribe in Razorpay Dashboard:** `payment.captured`, `order.paid`, `payment.failed`, `refund.processed`.

## Reports & payments endpoints

- `GET /api/pricing` — public slab pricing and currency
- `POST /api/reports`, `GET /api/reports`, `GET /api/reports/:id`, `PUT /api/reports/:id`, `DELETE /api/reports/:id`, `POST /api/reports/:id/duplicate`
- `PUT /api/reports/:id/images/:key`, `GET /api/reports/:id/images/:key`, `DELETE /api/reports/:id/images/:key`
- `POST /api/payments/order`, `POST /api/payments/verify`, `POST /api/payments/webhook`, `GET /api/orders`

## Folder

- `index.html`, `login.html`, `register.html` : landing/wizard and auth pages
- `reports.html`, `orders.html`, `account.html` : account area pages (My reports, Transactions, Account)
- `forgot-password.html`, `terms.html`, `privacy.html`, `help.html` : themed placeholder pages
- `css/` : `fonts.css`, `style.css`, `nav.css`, `auth.css`, `dashboard.css`, `pay.css`
- `js/` : `app.js` (wizard, pagination, Word/PDF export), `nav.js` (shared header + avatar menu), `auth.js`, `dashboard.js`, `pay.js` (autosave + Razorpay payment gate)
- `server/` : Express server, DB pool, `config/pricing.js`, migrations (`001_auth.sql`, `002_reports_payments.sql`), routes & middleware
- `vendor/` : JSZip, jsPDF, html2canvas
- `fonts/` : Manrope and Instrument Serif

## Testing

1. Run `npm run migrate` and verify `users` and `sessions` exist with 0 rows.
2. Start the server with `npm start` and open `http://localhost:3000/register.html`.
3. Test invalid phone, weak password, and duplicate email inline/server errors, then register with valid details to land in `index.html#create`.
4. Refresh the page and confirm the header still shows your first name and `Log out`.
5. Log out, test wrong password vs. valid login on `http://localhost:3000/login.html`.
6. Once Google OAuth keys are set in `.env`, test "Continue with Google" for a new user (prompts for mobile number) and an existing password user (links Google and clears `password_hash`).
7. Verify the wizard (`index.html#create`) still generates a report and downloads both Word (`.docx`) and PDF.

## Notes

- Report content in the wizard is still in-memory only (refreshing clears the report draft).
- Backend currently covers authentication only (reports, orders, and payments will follow next).
