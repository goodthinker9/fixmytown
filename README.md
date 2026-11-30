# FixMyTown

A civic issue reporting platform where residents report broken water points, power outages, potholes and garbage buildup with a photo and a map pin, and admins track every issue through to resolution.

[![Live demo](https://img.shields.io/badge/Live%20demo-fixmytown--sigma.vercel.app-0f766e?style=for-the-badge)](https://fixmytown-sigma.vercel.app)

![Node.js](https://img.shields.io/badge/Node.js-18+-339933?logo=node.js&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Supabase-4169E1?logo=postgresql&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Database%20%26%20Storage-3FCF8E?logo=supabase&logoColor=white)
![Vercel](https://img.shields.io/badge/Deployed%20on-Vercel-000000?logo=vercel&logoColor=white)
![Render](https://img.shields.io/badge/API%20on-Render-46E3B7?logo=render&logoColor=white)

![CI](https://github.com/goodthinker9/fixmytown/actions/workflows/ci.yml/badge.svg)

**Live demo:** https://fixmytown-sigma.vercel.app
**API:** https://fixmytown-1.onrender.com

> The API runs on Render's free tier, which sleeps when idle. The first request after a quiet period can take about 30 seconds to wake up.

## Screenshots

| Home | Map |
| --- | --- |
| ![FixMyTown home page with search and live statistics](docs/screenshots/home.png) | ![Map view showing reported issues as pins](docs/screenshots/map.png) |

| Report an issue | Report detail |
| --- | --- |
| ![Multi-step report wizard with photo upload](docs/screenshots/new-report.png) | ![Report detail page with photo, status history and upvotes](docs/screenshots/report-detail.png) |

![Resident dashboard with stats, status filters and the user's own reports](docs/screenshots/dashboard.png)

![FixMyTown on a mobile screen](docs/screenshots/mobile.png)

## The problem

In many towns there is no single place to report local infrastructure problems. A broken water point is mentioned to a neighbour, a pothole is phoned into an office that never logs it, and the information is scattered across calls, WhatsApp groups and paper notes. Residents cannot see whether anyone else has reported the same issue, and they have no way to find out if it is being fixed. Administrators, in turn, have no overview: they cannot see which categories generate the most complaints, how long repairs actually take, or which parts of town are consistently neglected. The result is duplicated effort, lost reports and a quiet loss of trust between residents and the town administration.

## The solution

FixMyTown turns that informal process into a shared, public record. A resident submits a problem in under a minute: a photo, a short description and a map pin, with an address search and browser geolocation to place the pin accurately. Reports appear immediately on a public map and list that anyone can filter by category, status or distance from their location, and neighbours can upvote the issues they also care about so the most widespread problems stand out. Every report keeps a status timeline, so residents can follow an issue from "reported" through "in progress" to "resolved". Administrators get a review queue, one-click status updates with an optional note, and a dashboard with counts, charts and an AI-generated weekly summary they can paste into a briefing.

## Features

### For residents

- **Report in three steps** — category, location, then photo and description, with client-side validation at each step.
- **A photo is required** — the API rejects a report without an image (`422`), so every issue on the map has visual evidence.
- **Precise location** — tap the map, search an address through OpenStreetMap Nominatim, or use browser geolocation.
- **Duplicate detection** — before saving, the API looks for a similar open report within 200 m, and the user is offered the existing report instead of creating a second one.
- **Upvotes** — a toggle, one per user per report, so popular issues can be sorted to the top.
- **Status timeline** — every transition is kept with the note and who made it.
- **Personal dashboard** — a "My reports" view with counts and a status filter, scoped on the server by the logged-in user.
- **Public map and list** — filters by category and status, title search, sorting by newest, most upvoted or distance, and proximity search with a radius.

### For administrators

- **Review queue** — a paginated list of all reports with the reporter's name, plus an unreviewed count for badge-style notifications.
- **Status updates with notes** — an `in_progress` or `resolved` transition writes to the status history in the same transaction; a no-op transition is rejected with `409`.
- **Statistics and charts** — totals by category and status, an eight-week trend, and the average hours to resolution.
- **Weekly AI summary** — a plain-language briefing generated from those statistics on demand.
- **Moderation** — admins can delete any report, and the image is removed from storage with it.

### Platform

- **JWT authentication** — bcrypt-hashed passwords, signed tokens, and `GET /api/auth/me` for session restore.
- **Roles** — `resident` and `admin`, enforced by middleware on every admin route.
- **Rate limiting** — a global ceiling plus tighter limits on auth, AI and report creation.
- **Image processing** — uploads are decoded, re-oriented, stripped of metadata and converted to WebP before they reach storage.

## How the AI helps

All three AI features have a deterministic fallback, so the app behaves the same whether or not the API key works. Every result also says which method produced it, so the UI can label it.

| Feature | With Claude | Without Claude (rule-based) |
| --- | --- | --- |
| Classification and priority at submit time | Claude reads the title and description and returns a category and a priority (`low`, `medium` or `high`). | Keyword rules score the five categories (a title hit counts double); urgent wording makes the report `high`, minor wording makes it `low`, otherwise `medium`. |
| Duplicate detection within 200 m | Claude compares the new report with nearby open reports of the same category and names the matching one. | Word overlap (Jaccard similarity): a title overlap of 0.5, or a title-and-description overlap of 0.4, counts as a duplicate. |
| Admin weekly summary | Claude turns the aggregate statistics into a plain-language briefing. | A three-to-four sentence template is filled in from the same statistics: totals, resolution rate, busiest category, most recent week and average resolution time. |

The method is part of the response: `ai_applied.source` is `ai` or `rules`, the duplicate check reports `ai` or `text`, and the weekly summary returns its own `source`. The client labels the result accordingly ("AI review" versus "Smart review (rule-based)", and "AI-written" versus "Auto-generated (rule-based)"). **The live demo may run in rule-based mode** — the API key is optional and the deployment may not have credit, but nothing in the app stops working. Priority is shown as a badge on report cards, the report page and the admin table, and admins can sort the list by "Most urgent".

## AI features

Claude is used for three narrow jobs, all in `server/src/utils/aiHelpers.js`. It never writes to the database, and it never has the final say on a report.

1. **Classification and priority.** When a report is created, the title and description are sent to Claude, which returns a category (`water`, `electricity`, `roads`, `garbage`, `safety`, `other`) and a priority (`low`, `medium`, `high`). The category is only used when the resident chose `other`; the priority is always stored in `reports.priority`.
2. **Duplicate detection.** Nearby open reports of the same category (within 200 m, from the last 30 days) are passed as candidates, and Claude decides whether the new report describes the same physical problem rather than merely the same category. A confirmed match produces a `409` with the existing report, and the client offers to upvote it or to submit anyway with `force=true`.
3. **Weekly summary.** The admin endpoint sends aggregate statistics — totals, category and status breakdown, the eight-week trend and average resolution time — and asks for three or four short paragraphs of plain prose for a briefing email.

**Graceful degradation.** `ANTHROPIC_API_KEY` is optional in the environment schema, and `getClient()` returns `null` when it is missing or still a placeholder. Classification then uses the keyword rules, duplicate detection compares word overlap, and the summary endpoint fills the template from the same statistics — all three report the method they used (`source`), so the client can label the result. Every call also has a 10-second `AbortSignal` timeout and is wrapped in `try/catch`, so an outage, a bad key or a malformed response is logged and never blocks a report from being saved. The fallback paths are covered by tests.

## Architecture

```mermaid
flowchart LR
  U["Browser<br/>React + Vite<br/>(Vercel)"] -->|"HTTPS · JSON + multipart"| API["Express API<br/>(Render)"]
  API -->|"SQL"| DB[("PostgreSQL<br/>(Supabase)")]
  API -->|"upload / delete images"| S[("Supabase Storage<br/>report-images")]
  API -->|"classify, duplicate check,<br/>weekly summary"| AI["Claude API"]
```

The client is a single-page app with no server of its own. The API holds every secret, including the database URL and the Supabase service role key, so the browser only ever talks to `/api/*` on the Express server.

## Tech stack

| Layer | Technology | Why |
| --- | --- | --- |
| Frontend | React 18 + Vite | Fast dev server and a small production bundle; the app is mostly interactive lists and forms. |
| Routing | React Router 6 | Nested route guards for authenticated and admin-only pages. |
| Maps | Leaflet + react-leaflet | OpenStreetMap tiles with no API key or billing, and marker clustering is unnecessary at this scale. |
| Charts | Recharts | Small, declarative charts that fit the admin dashboard. |
| Geocoding | OpenStreetMap Nominatim | Free address search, called directly from the browser with a debounced, rate-limit-respecting hook. |
| Backend | Node.js 18 + Express 4 | Plain HTTP and middleware, easy to read and deploy anywhere. |
| Database | PostgreSQL on Supabase | Relational data with foreign keys, enums and transactions; Supabase provides a managed instance. |
| Storage | Supabase Storage | Public image URLs next to a database that already lives in the same project. |
| AI | Anthropic Claude (`claude-3-haiku` by default) | Cheap, fast structured output for classification and short prose summaries. |
| Auth | JWT + bcrypt | Stateless sessions that suit a decoupled SPA and API. |
| Validation | Zod | One schema per route, checked before any controller code runs. |
| Images | sharp + multer | In-memory uploads, EXIF stripping and WebP conversion without touching disk. |
| Security | helmet, cors, express-rate-limit | Sensible defaults with an explicit CORS allowlist. |
| Tests | Jest + Supertest | HTTP-level tests against the real Express app. |

## Key technical decisions

- **Transactions around multi-step writes.** Creating a report inserts the row and its first `status_history` entry in one transaction; a status update locks the row with `SELECT … FOR UPDATE` before writing, so two admins cannot produce contradictory history; upvote toggling locks the report row so `upvote_count` cannot drift under concurrent clicks. The composite primary key on `upvotes` is the hard backstop against double voting.
- **A bounding box in SQL, then haversine in JavaScript.** Duplicate detection narrows candidates with a cheap `BETWEEN` filter on latitude and longitude, together with the category, status and 30-day filters, and then confirms the distance precisely with haversine, keeping only matches inside the radius. Bounds are computed in JavaScript because passing them as typed parameters avoids PostgreSQL's "operator is not unique" error on arithmetic over untyped placeholders.
- **Images are normalised before storage.** `sharp` decodes the upload, applies the EXIF orientation, strips all metadata (including GPS coordinates, a real privacy risk for photos taken at home), caps the longest side at 1600 px without upscaling, and converts to WebP at quality 80. Uploads are held in memory with a 5 MB limit and a JPEG/PNG/WebP filter.
- **Layered rate limits.** A global 300 requests per 15 minutes per IP, 20 auth attempts per 15 minutes, 10 reports per hour per user, and 10 AI requests per 10 minutes. The limits are separated because the cost and abuse profile of each route group is different.
- **An explicit CORS allowlist.** `CORS_ORIGIN` is a comma-separated list, and any other origin gets a JSON `403` from the central error handler rather than a plain-text CORS failure. Requests without an origin (curl, server-to-server) are allowed.
- **Validation at the boundary.** Every route declares a Zod schema for its body, query or params, and a shared middleware returns `422` with per-field messages. A separate sanitiser trims user-supplied strings, so controllers can trust their input.
- **Parameterised SQL only.** Filters are built as arrays of placeholders, search terms are escaped for `ILIKE` wildcards, and paging is done with `limit`/`offset` plus a count query — no user value is ever concatenated into SQL.

## API overview

All endpoints are under `/api`. "Auth" means a valid `Authorization: Bearer <token>` header is required; "Admin" means the token's user must also have the `admin` role.

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/health` | — | Health check with uptime and environment. |
| `GET` | `/api/stats` | — | Public totals used by the home page statistics strip. |
| `POST` | `/api/auth/register` | — | Create a resident account, returns a user and a token. |
| `POST` | `/api/auth/login` | — | Exchange email and password for a token. |
| `GET` | `/api/auth/me` | User | Return the current user from the token. |
| `GET` | `/api/reports` | — | Paginated reports; filters for category, status, title search and `user_id`, sorting (`newest`, `top`, `distance`), and proximity search via `lat`, `lng`, `radius_km`. |
| `GET` | `/api/reports/:id` | — | One report with reporter name and full status history. |
| `POST` | `/api/reports` | User | Create a report as `multipart/form-data` with a required `image` field; runs AI classification and duplicate detection. |
| `POST` | `/api/reports/:id/upvote` | User | Toggle the current user's upvote and return the new count. |
| `DELETE` | `/api/reports/:id` | User | Delete a report (owner or admin) and its stored image. |
| `PATCH` | `/api/admin/reports/:id/status` | Admin | Change status, optionally with a note; writes status history. |
| `GET` | `/api/admin/reports` | Admin | Paginated review queue of all reports with reporter names. |
| `GET` | `/api/admin/reports/unreviewed-count` | Admin | Count of reports still in the `reported` status. |
| `GET` | `/api/admin/stats` | Admin | Totals by category and status, eight-week trend, average resolution time. |
| `GET` | `/api/admin/weekly-summary` | Admin | Claude-written weekly briefing from those statistics. |

## Run it locally

**Prerequisites:** Node.js 22 or newer, npm, a Supabase project (free tier is enough), and optionally an Anthropic API key for the AI features.

1. **Clone and install**

   ```bash
   git clone https://github.com/goodthinker9/fixmytown.git
   cd fixmytown
   cd server && npm install
   cd ../client && npm install
   ```

2. **Configure the server**

   ```bash
   cd server
   cp .env.example .env
   ```

   Fill in `DATABASE_URL` (Supabase → Project Settings → Database → Connection string → URI), `JWT_SECRET` (any long random string), `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (Project Settings → API). The service role key is server-side only — never expose it to the client. `ANTHROPIC_API_KEY` is optional.

3. **Create the database**

   Open `server/db/schema.sql`, paste the whole file into the Supabase SQL Editor and run it. It creates the enums, tables, indexes and trigger, and seeds a few sample users and reports. Run it once on a fresh project; running it twice fails because the objects already exist.

4. **Create the storage bucket**

   In Supabase → Storage, create a bucket named `report-images` and mark it **public**. The server uploads WebP files into it and stores the public URL on each report.

5. **Configure the client**

   ```bash
   cd client
   cp .env.example .env
   ```

   Keep `VITE_API_URL=http://localhost:4000` for local development.

6. **Start both apps**

   ```bash
   # terminal 1
   cd server && npm run dev

   # terminal 2
   cd client && npm run dev
   ```

   The API listens on `http://localhost:4000` and the app on `http://localhost:5173`.

7. **Make yourself an admin**

   Register a normal account through the UI first, then open `server/db/scripts/promote-admin.sql`, replace the example email with yours and run it in the Supabase SQL Editor. Log out and back in so the new role is picked up, and the admin dashboard becomes available at `/admin`. To revoke the role later, run the commented-out `resident` update at the bottom of the same file.

## Environment variables

### Server (`server/.env`)

| Variable | Required | Description |
| --- | --- | --- |
| `NODE_ENV` | No | `development`, `test` or `production`. Defaults to `development`. |
| `PORT` | No | API port. Defaults to `4000`. |
| `DATABASE_URL` | Yes | PostgreSQL connection string from Supabase. |
| `JWT_SECRET` | Yes | Token signing secret, at least 16 characters. |
| `CORS_ORIGIN` | No | Allowed frontend origin(s), comma-separated. Defaults to `http://localhost:5173`. |
| `SUPABASE_URL` | Yes | Project URL, used for Storage. |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Service role key for Storage uploads. Server-side only. |
| `ANTHROPIC_API_KEY` | No | Claude API key. Without it, AI features degrade gracefully. |
| `AI_MODEL` | No | Model name. Defaults to `claude-3-haiku-20240307`. |

### Client (`client/.env`)

| Variable | Required | Description |
| --- | --- | --- |
| `VITE_API_URL` | Yes | Base URL of the API, without a trailing slash. |

Only variables prefixed with `VITE_` are exposed to the browser, so no secret belongs in the client environment.

## Testing

```bash
cd server
npm test
```

The suite has **62 tests** across four files (`src/tests/auth.test.js`, `src/tests/reports.test.js`, `src/tests/aiRules.test.js` and `src/tests/admin.test.js`), run with Jest and Supertest against the real Express app. Tests execute against a live PostgreSQL database (your `DATABASE_URL`), which is deliberate: it proves the SQL and constraints actually work rather than testing against a mock. Every run creates users prefixed with `jest_test_` and cleans them up in `afterAll`. Supabase Storage is mocked, so no images are uploaded during tests.

What is covered:

- Auth: registration, duplicate email, password and email validation, login success and failure, protected routes, tampered tokens.
- Reports: pagination and filters, category and sort validation, `ILIKE` wildcard escaping, required image, invalid file type, creation with status history, deletion rules (owner vs. other user), upvote toggling, and proximity search including `distance_km` and radius validation.
- AI fallbacks: `textSimilarity`, keyword classification (including the manhole-near-a-school and faded-sign cases), the summary template, and an admin weekly summary served in rule-based mode.
- Resilience: a report is still created when the AI key is missing or invalid, and `POST`/`DELETE` reject tokens whose user no longer exists while reads stay stateless.

## Deployment

**API on Render.** Create a Web Service with the repository root, set the root directory to `server`, the build command to `npm install` and the start command to `npm start`. Add every server environment variable from the table above, set `NODE_ENV=production`, and point `CORS_ORIGIN` at your deployed frontend origin. Render sets `PORT` itself, and `trust proxy` is enabled in `app.js` so rate limiting sees real client IPs behind the proxy. The free plan sleeps after inactivity, which is why the first request can take around 30 seconds.

**Client on Vercel.** Import the repository, set the root directory to `client`, use the default Vite build (`npm run build`) with output in `dist`, and add `VITE_API_URL` pointing at the Render URL. `client/vercel.json` rewrites every path to `/index.html` so client-side routes such as `/reports/:id` survive a refresh.

**CORS matters.** The deployed origin must appear in `CORS_ORIGIN` exactly, scheme and host included, with no trailing slash. `CORS_ORIGIN` accepts a comma-separated list, so preview and production URLs can coexist.

## Roadmap

- **Notifications** — email or in-app updates when a report you follow changes status.
- **Stronger "My reports"** — edit and withdraw a report, and richer filtering on the personal dashboard.
- **Swahili language support** — the app serves a bilingual audience; the copy should be extractable and translatable.
- **Continuous integration** — run lint, the client build and the test suite on every pull request, against an ephemeral Postgres database instead of a shared one.
- **Low-bandwidth mode** — lighter map tiles and queued offline submissions, since mobile data is not always reliable.

## Author

**Built by Kalid**

- GitHub: [goodthinker9](https://github.com/goodthinker9)
- LinkedIn: [kalidmohammeddev](https://www.linkedin.com/in/kalidmohammeddev)

## License

Released under the MIT License. See [LICENSE](LICENSE) for details.
