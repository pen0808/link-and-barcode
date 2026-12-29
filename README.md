# pencoder

A Next.js URL shortener and dynamic QR-code platform. Built with Next.js App Router, TypeScript, Tailwind CSS, Prisma and SQLite/PostgreSQL.

## Features
- Create short URLs with generated or custom codes (any link: web URLs, bare domains, and app/deep links like `wa.me/...` or `whatsapp://send?...`)
- Dynamic redirects with click recording
- **QR code generator that works independently** (any text/URL, no short link required)
- Download QR codes as PNG or SVG
- Customize QR foreground/background colours
- **Multi-format barcode generator** (`/barcode`, 100% client-side via JsBarcode): CODE128/128A/128B/128C, EAN-13, EAN-8, UPC-A, UPC-E, CODE39, ITF, ITF-14, MSI/MSI10/MSI11/MSI1010/MSI1110, Pharmacode and Codabar
- Format-specific validation, automatically explained check digits, live preview, styling controls, and high-resolution PNG / scalable SVG downloads
- Edit destinations, pause/activate, expire and delete links
- Search links and view click counts
- Basic seven-day click chart
- Works on **Vercel** (full app) and **GitHub Pages** (QR generator; link shortening connects to your Vercel backend)

## How hosting works

| Feature | Vercel (server) | GitHub Pages (static) |
|---|---|---|
| QR code generator (any text/URL) | ✅ | ✅ (runs in the browser) |
| Barcode generator (18 linear formats) | ✅ | ✅ (runs in the browser) |
| Shorten links / redirects / analytics | ✅ | ✅ *when connected to a Vercel backend* |

- **GitHub Pages** can only host static files, so it cannot run the link-shortening API or database by itself. The QR generator is fully client-side and works there.
- **Vercel** runs the full app (API + database + redirects).
- To make link shortening work *from* the GitHub Pages site too, deploy the same repo to Vercel and point the Pages build at it (see below).

## Deploy to Vercel (full app, recommended)

1. Push this repo to GitHub and import it in [Vercel](https://vercel.com/new).
2. Set environment variables in Vercel:
   - `DATABASE_URL` — a hosted database connection string (SQLite files do **not** persist on Vercel). This project uses PostgreSQL (`prisma/schema.prisma`), so use Vercel Postgres, Neon, Supabase, etc.
   - `NEXT_PUBLIC_APP_URL` — your Vercel URL, e.g. `https://your-app.vercel.app` (no trailing slash)
   - `ADMIN_PASSWORD` — strong administrator password to unlock the private analytics dashboard at `/admin/analytics`
   - `ADMIN_USERNAME` *(optional)* — require an admin username in addition to `ADMIN_PASSWORD`
   - `ADMIN_SESSION_SECRET` *(optional)* — random secret for signing admin session cookies (`pencoder_admin`)
3. Build command: `npm run build` (npm `postinstall` runs `prisma generate`).
4. Create the tables in the production database once using the **same** `DATABASE_URL` as Vercel (e.g. `vercel env pull .env.production` first):
   ```bash
   npx prisma db push
   ```
   The API returns a specific error message (`DATABASE_URL` missing, database unreachable, auth failed, or tables missing) if this setup is incomplete.
5. Leave `NEXT_PUBLIC_API_BASE_URL` **unset** on Vercel — server deployments call their own same-origin `/api/*` routes. That variable is only for the GitHub Pages static build.

## Deploy to GitHub Pages (QR generator + optional link backend)

This repo includes a GitHub Actions workflow (`.github/workflows/deploy-pages.yml`) that builds a static export and deploys it to GitHub Pages.

1. In your GitHub repo go to **Settings → Pages → Build and deployment → Source** and select **GitHub Actions**.
2. Push to `main` (or run the workflow manually). The site will be published at:
   - project site: `https://<user>.github.io/<repo>/`
   - (it will NOT be at `https://<user>.github.io/` unless this is your `<user>.github.io` repo)
3. **To enable link shortening on the GitHub Pages site**, deploy the full app to Vercel first, then add these repo variables in **Settings → Secrets and variables → Actions → Variables**:
   - `NEXT_PUBLIC_API_BASE_URL` = `https://your-app.vercel.app` (your Vercel deployment)
   - `NEXT_PUBLIC_APP_URL` = `https://your-app.vercel.app`
   Re-run the Pages workflow after setting them. The QR generator works either way.

## Local development

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and set `DATABASE_URL`.
3. Set `NEXT_PUBLIC_APP_URL` to your public app origin. Locally use `http://localhost:3000`.
4. Create database tables and generate Prisma Client:
   ```bash
   npx prisma db push
   npx prisma generate
   ```
5. Start:
   ```bash
   npm run dev
   ```

Open http://localhost:3000.

## API
- `GET /api/links` — list recent links and click totals
- `POST /api/links` — create a link; JSON: `{ "url": "https://example.com", "title": "Campaign", "customCode": "summer", "expiresAt": "" }`
- `PATCH /api/links/:id` — update `{ "url": "...", "title": "...", "isActive": true, "expiresAt": "" }`
- `DELETE /api/links/:id` — delete a link and its click history
- `GET /api/links/:id/qr?format=png|svg&fg=%23111111&bg=%23ffffff` — download QR for a saved link
- `GET /api/qr?text=...&format=png|svg&fg=...&bg=...` — generate a QR for any text/URL (standalone)
- `GET /api/analytics` — aggregate click totals and recent daily counts
- `GET /:code` — record a click and redirect

## Notes
- The QR generator and link shortener work independently.
- Before accepting public users, add authentication, rate limiting, abuse protection, and proper migrations.
