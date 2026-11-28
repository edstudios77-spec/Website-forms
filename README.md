# Prospecting HQ

A business discovery and client prospecting platform for **Baiden Creatives**. Prospecting HQ helps you find Ghanaian businesses that may need a website, organise them in one CRM, and contact them on WhatsApp.

- **Frontend:** HTML5, CSS3 and vanilla JavaScript (ES modules, no framework)
- **Backend:** Node.js and Express
- **Database:** PostgreSQL
- **Integrations:**
  - Google Places API (New)
  - Gemini API
  - Jiji Ghana, through imports you supply

## Pages

| Page | What it does |
| --- | --- |
| Overview | Key numbers, quick search, recently added leads, follow-ups due |
| Google Maps Discovery | Search by category, name, keywords, neighbourhood and city. Filter results, open them in Google Maps, and add or save them individually or in bulk |
| Jiji Discovery | Import a listing from its URL, pasted listing text (AI or pattern extraction), or a CSV. The original link is kept on every lead |
| All Business Leads | Search and filter by source, status, website status, category and city. Bulk actions and CSV export |
| Saved Leads | Your shortlist |
| Website Checker | Checks whether listed websites load, with a status, confidence level and your manual verification |
| AI Lead Intelligence | Opportunity Finder, lead scoring and summaries, duplicate detection and merging |
| WhatsApp Outreach | Templates, AI-personalised messages, copy, open WhatsApp click-to-chat, log as sent, follow-ups |
| CRM Pipeline | Drag-and-drop board across the nine lead statuses |
| Analytics & Reports | Conversion rate, funnel, sources, website status, top categories and cities, CSV reports |
| Settings & API | Integration status and tests, usage caps, data retention, account |

## Setup

```bash
npm install
```

```bash
cp .env.example .env
```

Fill in `.env`, then create a password hash and put it in `APP_PASSWORD_HASH`:

```bash
npm run hash-password -- "your password"
```

```bash
npm run dev
```

Open http://localhost:3000. The tables are created automatically the first time the app connects. `npm run db:migrate` does the same thing by hand.

### Environment variables

| Variable | Required | Notes |
| --- | --- | --- |
| `DATABASE_URL` | yes | PostgreSQL connection string |
| `APP_USERNAME`, `APP_PASSWORD_HASH` | first run | Creates the first user when none exists. Change it later under Settings → Your account, or with `npm run user:create -- <user> "<password>"` |
| `GOOGLE_MAPS_API_KEY` | no | Enable **Places API (New)** in Google Cloud and restrict the key to it. Without a key, Google discovery runs in **demo mode** on clearly labelled sample data |
| `GEMINI_API_KEY` | no | From Google AI Studio. Without it, AI features use a transparent rules-based engine |
| `GEMINI_MODEL` | no | Default `gemini-2.5-flash` |
| `GOOGLE_DAILY_SEARCH_LIMIT`, `GEMINI_DAILY_REQUEST_LIMIT` | no | Daily caps that protect your bill (defaults 300 and 500) |
| `DATABASE_SSL` | no | `disable` or `no-verify` for unusual SSL setups |
| `PORT` | no | Default 3000 |

### Deploy on Vercel

`api/index.js` exposes the Express app as a serverless function, and `public/` is served as static files (see `vercel.json`). Add the environment variables in **Project → Settings → Environment Variables**, then redeploy.

The app also runs on any Node host: `npm start`.

## How the important rules are enforced

- **No secrets in the browser.** API keys are read only in `server/config.js`. The Settings page shows connection status, never values.
- **Security.** Every API route except sign-in needs a session:
  - passwords are hashed with scrypt
  - session cookies are HttpOnly, SameSite=Lax and stored hashed
  - every write also needs a CSRF header
  - requests are rate-limited, and every input is validated
  - all SQL is parameterised
- **Google Maps Platform terms.**
  - Results are shown with Google attribution.
  - Businesses are stored only when you add or save them.
  - Each Google record has a `google_fetched_at` timestamp, and content older than 30 days can be refreshed or cleared from Settings. Place IDs are kept.
  - Only the field mask needed is requested.
- **Jiji.**
  - The app never fetches or scrapes jiji.com.gh.
  - Listings come from links and details you provide, text you paste, or authorised CSV exports.
  - Gemini is never presented as having access to Jiji.
- **No invented data.**
  - Gemini is instructed to use only the supplied facts.
  - Its output is checked afterwards: extracted phone numbers, emails and locations must appear in the source text, and rankings can only point to results that really exist.
- **Websites.** A missing website field is recorded as *No website found* with **low confidence**, never as verified. Only your confirmation marks a status as verified. The checker refuses private and internal addresses.
- **WhatsApp.**
  - Ghana numbers are converted to `233…` format, and landlines are flagged.
  - Messages open in WhatsApp through `wa.me` click-to-chat and are only logged when you click **Mark as sent**.
  - Nothing is sent automatically.
- **Sample data.** Demo results are fictional, labelled "(Sample)", stored with `is_sample = true`, excluded from analytics by default, and never get WhatsApp links. Settings can delete them all.
- **Duplicates.** New leads are matched by Google place ID, Jiji URL, phone number, then name and city, and merged instead of duplicated. The duplicate scanner finds remaining similar pairs, and Gemini can double-check them.

## Project structure

```
api/index.js            Vercel entry (exports the Express app)
server/
  app.js                Express app, security headers, rate limits, routes
  index.js              Local server entry
  config.js             Environment configuration
  db.js / schema.js     PostgreSQL pool, auto-migration, schema
  auth.js               Passwords, sessions, auth middleware
  routes/               auth, discovery, jiji, leads, website, ai, outreach, analytics, settings
  services/             places, gemini, intelligence, website, leads, phone, csv, sample
public/
  index.html            App shell
  css/app.css           Design system
  js/app.js             Router, layout, sign-in
  js/api.js, ui.js      API client and UI helpers
  js/lead.js            Lead detail drawer
  js/views/*.js         One module per page
scripts/                migrate, create-user, hash-password
test/api.test.js        Unit and API integration tests
```

## Tests

```bash
TEST_DATABASE_URL=postgres://user:pass@localhost:5432/prospecting_test npm test
```

The API tests empty the tables in the test database, so use a separate one.
