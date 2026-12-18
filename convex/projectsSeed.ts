// The first project pages. Run:  npx convex run projectsSeed:run
// Matches projects by name (aliases included, see helpers.projectKey), creates the missing
// ones and fills pages that are still empty. Pass {"overwrite": true} to replace existing
// pages with this text (loses edits made in the app). Names and colours of existing
// projects are kept.
import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import { ProjectPageFields, normalizeProjectPage } from "./projects";
import { projectKey } from "./helpers";

const PAGES: (ProjectPageFields & { color: string })[] = [
  {
    name: "Good Weird",
    kind: "Studio",
    status: "active",
    color: "#5c6ce0",
    tagline:
      "We build tasteful websites and apps, with distinct, beautiful design, in a world of AI slop.",
    summary:
      "**goodweird** (always lowercase; domain goodnweird.com, folders still say \"envo studios\") is our design and build studio. We make websites people *experience* instead of scroll, and iOS/Android apps, for D2C and food & beverage brands, B2B/SaaS products and founders' personal brands. The site's own line: \"Websites that you experience, not scroll.\" No AI slop.",
    links: [
      { label: "Website", url: "https://www.goodnweird.com" },
      { label: "Our work", url: "https://www.goodnweird.com/work" },
      { label: "Start a project (contact)", url: "https://www.goodnweird.com/contact" },
      { label: "Studio site repo (Envo-Entity/envo-labs)", url: "https://github.com/Envo-Entity/envo-labs" },
      { label: "Blog: how to avoid AI slop", url: "https://www.goodnweird.com/blog/how-to-avoid-ai-slop" },
    ],
    facts: [
      { label: "Founder", value: "Saransh Hasija" },
      { label: "What we sell", value: "Websites, apps (iOS + Android), or both" },
      { label: "Who for", value: "D2C / food & beverage brands, B2B & SaaS products, founders" },
      { label: "How clients reach us", value: "20-min cal.com call, WhatsApp, or the brief form (saved to Supabase `studio_briefs`)" },
      { label: "Contact", value: "info@envo.club" },
      { label: "Code on this Mac", value: "`~/Code/envo studios/site` (studio site), plus one folder per client project" },
    ],
    stack: [
      "Vite",
      "GSAP (ScrollTrigger, Draggable, Inertia)",
      "Lenis",
      "three.js",
      "matter-js",
      "Expo / React Native",
      "Supabase",
      "Vercel",
      "Netlify (previews)",
    ],
    services: [
      { name: "Vercel", use: "Hosts goodnweird.com, plus Vercel Analytics" },
      { name: "Netlify", use: "Client preview sites (nostos, arts bubbles)" },
      { name: "Supabase", use: "Stores contact-form briefs; backend for app work (give give)" },
      { name: "cal.com", use: "Booking intro calls" },
      { name: "Microsoft Clarity + Meta pixel", use: "Site analytics and ads tracking" },
      { name: "Seedance / Seedream", use: "AI video and images for site scenes (e.g. the filmed-hand phone loop)" },
      { name: "RevenueCat", use: "Subscriptions in our apps (good take, give give)" },
    ],
    work: [
      {
        name: "nostos",
        status: "Preview",
        url: "https://incomparable-marigold-a74543.netlify.app/",
        what: "Site for nostos (gonostos.com), a food & drink launch studio for first-time founders. Runs \"from a recipe card to a stranger's fridge\" in 8 scroll scenes. Vite + GSAP + Lenis. All scenes built; on a Netlify preview, not yet on gonostos.com.",
      },
      {
        name: "SARAN.sh",
        status: "Live",
        url: "https://saransh.art/",
        what: "Saransh's founder portfolio that runs like a script: an old CRT types `./saransh.sh` and his story plays as you scroll. Vite + GSAP + Lenis. Repo Envo-Entity/saransh-portfolio.",
      },
      {
        name: "give give",
        status: "Building",
        url: "https://www.goodnweird.com/work/givegive",
        what: "Toy-swap app for kids (iOS + Android): scan a box of toys and AI names every one; parents approve every swap. Expo + Supabase + Gemini + Mapbox + RevenueCat. Repo We-are-gg/givegive-app.",
      },
      {
        name: "arts bubbles",
        status: "Preview",
        url: "https://playful-mochi-d07833.netlify.app/",
        what: "Site for Dublin's secret monthly arts night: music, poetry and magic in a circle on a rug, shoes off at the door.",
      },
      {
        name: "good take (our own app)",
        status: "Store prep",
        url: "https://www.goodnweird.com/good-take",
        what: "Teleprompter for selfie videos: the script sits under the front camera and scrolls by following your voice. No accounts, speech recognised on-device. Free + Pro $2.99/mo via RevenueCat. Expo + Skia. Repo Envo-Entity/good-take.",
      },
    ],
    sections: [
      {
        title: "How we work",
        body: "- **Taste over templates.** Every site is a small interactive film: scroll scenes built with GSAP + Lenis, often with three.js or physics (matter-js).\n- The studio's rulebook is `HUMAN.md` in the studio site folder: \"Better specifically wrong than vaguely correct\", \"Seek delight, not delivery\", \"Make 50, throw away 47\".\n- The home page tells the story: a fake AI-slop page crumples into a ball, then \"We don't make that.\" → \"We make *this.*\" → \"websites. & apps. with *taste.*\"\n- Voice: casual, lowercase, playful and blunt.",
      },
      {
        title: "Studio site",
        body: "- Repo `Envo-Entity/envo-labs`. `main` holds v1 (rejected); **v2 is being built on `v2-modern`**.\n- Pages: `/`, `/work`, `/work/<slug>`, `/contact`, `/blog`, `/good-take`.\n- Project list lives in `site/src/data/projects.js`; SEO copy in `site/src/data/seo.js`.",
      },
      {
        title: "Rules",
        body: "- The studio is \"goodweird\" everywhere in copy; the domain is goodnweird.com.",
      },
    ],
  },
  {
    name: "No Stress Agents",
    kind: "Product",
    status: "active",
    color: "#e5484d",
    tagline: "Outreach automation for B2B: lead generation and prospecting, done for you.",
    summary:
      "An AI outbound prospecting and cold-email service. It finds the right decision-maker, researches a timely reason to reach out, verifies their contact details and drafts a personal email in the customer's voice. The email goes out from the customer's own mailbox, approved one by one or sent automatically.\n\n\"Prospecting sucks. Good thing you don't have to do it.\"",
    links: [
      { label: "Website & app", url: "https://nostressagents.com" },
      { label: "Pricing", url: "https://nostressagents.com/pricing" },
      { label: "GitHub: Envo-Entity/leadgen", url: "https://github.com/Envo-Entity/leadgen" },
      { label: "MCP connector (Claude, ChatGPT, Gemini)", url: "https://nostressagents.com/api/mcp" },
    ],
    facts: [
      { label: "Owner & operator", value: "Saransh" },
      { label: "Who it's for", value: "Founders, sales leaders and lean outbound teams at B2B companies of 0–60 people (SaaS, HR-tech, recruitment, professional services, coaches)" },
      { label: "Markets", value: "UK, Ireland, Germany, Netherlands, US. GDPR / PECR compliant by design" },
      { label: "Pricing", value: "5-day trial (card, up to 25 leads), then Pro $299/mo + VAT for up to 50 researched leads a week. More: book a call" },
      { label: "Company", value: "Envo Climate Technologies Ltd, Dublin · info@envo.club" },
      { label: "Positioning", value: "Between $3–5k/mo self-serve AI SDR tools and $10k+/mo agencies" },
      { label: "Code on this Mac", value: "`~/Code/Envo/leadgen` (dashboard, marketing site, `agent/`, `supabase/`)" },
    ],
    stack: [
      "Next.js 16",
      "React 19",
      "Tailwind 4",
      "TanStack Query",
      "Supabase (Postgres, Edge Functions, pg_cron)",
      "Bun",
      "Vercel AI SDK",
      "Gemini",
    ],
    services: [
      { name: "Supabase", use: "Single source of truth: database, auth, ~35 Edge Functions (the only write path), pg_cron, Vault, storage" },
      { name: "Google Gemini (AI Studio / Vertex)", use: "Discovery, research and drafting, with grounded Google search" },
      { name: "Apollo", use: "People search, email finding, phone reveal (one key per client)" },
      { name: "Hunter", use: "Fallback email finder" },
      { name: "Airscale", use: "LinkedIn post / reaction lead sources + email reveal (built, piloting)" },
      { name: "Gmail API", use: "Sending + reply/bounce sync for Envo's own mailboxes" },
      { name: "Unipile", use: "Customers' own mailboxes over IMAP or Google OAuth" },
      { name: "Stripe", use: "Billing (still in the test sandbox)" },
      { name: "Vercel", use: "Hosts the site and app" },
      { name: "Google Cloud", use: "The `outreach-leadgen` worker VM" },
      { name: "Telegram", use: "Bot commands" },
      { name: "Calendly", use: "\"Book a call\" link" },
    ],
    work: [
      {
        name: "Customers on the platform",
        status: "Live",
        what: "workenvo, nostressagents (itself), thehrcompany, connexa, marsci, nirajkapur, remotestar.",
      },
      {
        name: "Promo films",
        what: "No-Stress-Agents-Film v1–v4, in `~/Code/No Stress Agents video/`.",
      },
    ],
    sections: [
      {
        title: "How it works",
        body: "Each run (in `agent/src/run.ts`) goes:\n\n1. **Discovery**: Gemini with grounded search, optionally signal-first (hiring, launches, funding).\n2. Headcount filter and a discovery self-check.\n3. Dedup, then an **ICP-fit gate**.\n4. **Email verification**: Apollo first, Hunter as fallback (Airscale is a newer LinkedIn path).\n5. **Per-prospect research** with sources, plus a fact-check that re-opens every cited page.\n6. Drop stale hooks.\n7. **Draft**, guardrails with an automatic repair pass, then save to Supabase.\n\nIt loops (up to 8 discovery rounds) until the run reaches its quota, and records the cost of every phase and draft.",
      },
      {
        title: "What customers get",
        body: "- Command Center dashboard, Outreach Feed and a six-stage Kanban funnel.\n- Prospect pages with a research dossier, notes, phone reveal, LinkedIn URL and a drafted LinkedIn message.\n- A five-step follow-up ladder, editable in the UI.\n- Automatic sending inside a send window, with pacing and per-mailbox caps.\n- Reply and bounce detection, Telegram commands, and an MCP connector for AI assistants.\n- Self-serve onboarding: sign up → structured brief → a fast first lead.",
      },
      {
        title: "Architecture",
        body: "- **Frontend**: Next.js on Vercel. Reads Supabase directly; access is enforced by row-level security.\n- **Backend**: one Supabase project (never two). Edge Functions `wk-*` are the only write path; `pg_cron` decides when things run.\n- **Worker**: GCP VM `outreach-leadgen` (London, e2-small) runs the `outreach-worker` systemd unit (Bun + Vercel AI SDK). No inbound ports: it only talks to Supabase, using tables as queues.\n- **Clients' \"brain\"** (ICP, voice, product) lives in the database for self-serve clients, or as Markdown under `clients/<slug>/` for older ones.",
      },
      {
        title: "Deploying",
        body: "- Frontend: push → Vercel.\n- Worker: SSH to the VM, `git pull`, restart `outreach-worker` (see `docs/runbooks/deploy.md`). Deliberately manual.\n- Edge Functions and SQL: Supabase CLI; migrations in `ops/sql/`.",
      },
      {
        title: "Status (Dec 2026)",
        body: "- **Live**: discovery, research, drafting, Gmail sending, auto-send, follow-ups, reply/bounce detection, self-serve signup, signals, MCP connector.\n- NSA prospects for itself: live since 2026-08-05, from saransh@envo.club, 5 leads a day, 09:00–15:00 Dublin on weekdays.\n- **Built, not in use yet**: Airscale (piloting), Stripe (test sandbox).\n- **Not deployed**: Outlook via Composio. **Not built**: alerts when a scheduler dies.\n- Plans in `docs/plans/`: fast first lead, skippable onboarding, forgot password, a $150 Starter tier.",
      },
      {
        title: "Read first",
        body: "All in `~/Code/Envo/leadgen/`:\n\n- `CLAUDE.md`: index of the docs and rules for keeping them.\n- `docs/architecture.md`: the system as it is, with a capability-status table.\n- `docs/decisions.md`: why things are the way they are.\n- `NSA-under-the-hood.md`: the long explainer.\n- `PRODUCT.md`: positioning and brand voice (calm, direct, practical, lightly irreverent; no \"10x your pipeline\").",
      },
    ],
  },
  {
    name: "Hermes",
    kind: "Internal agent",
    status: "paused",
    color: "#c8760a",
    tagline:
      "Our always-on AI coworker with its own cloud computer. Give it tasks in Slack; it runs on our Claude Team plan.",
    summary:
      "Hermes runs Nous Research's open-source **Hermes Agent** on a Google Cloud VM, with Claude (Sonnet by default) as its brain through the official `claude` CLI, so it uses our existing Claude subscription instead of paid API usage. It has a real desktop with a logged-in Chrome, a terminal and files: it browses, writes and runs code, makes PDFs and Office files, runs scheduled jobs, remembers things between sessions and can save reusable skills. It may be renamed **Boop** later (yellow & black).\n\n> **Probably down since 2026-12-03**: its Claude login expired (\"OAuth session expired\"). Fix below under *When it breaks*.",
    links: [
      { label: "Hermes Agent (Nous Research)", url: "https://hermes-agent.nousresearch.com" },
      { label: "Subscription plugin (hermes-official-plugins)", url: "https://github.com/NousResearch/hermes-official-plugins" },
    ],
    facts: [
      { label: "Talk to it", value: "Slack: private channel **#agent** in the Envo workspace. No @mention needed" },
      { label: "Who has access", value: "Shivansh and Saransh (membership of #agent is the access control)" },
      { label: "Brain", value: "Claude Sonnet by default (`/model opus` for hard tasks), via Claude Code on the Claude **Team** plan" },
      { label: "Where it runs", value: "A Google Cloud VM in London (2 vCPU, 8 GB, Ubuntu 24.04)" },
      { label: "Cost", value: "About $55/month for the VM, plus Claude Team plan usage" },
      { label: "Dashboard", value: "Web dashboard with one shared login; ask Shivansh for the address and password" },
      { label: "Setup docs", value: "`~/Code/agent/SETUP.md` on Shivansh's Mac (source of truth; update on every change)" },
    ],
    stack: [
      "Hermes Agent v0.22.6",
      "Claude Code CLI",
      "Google Chrome (CDP)",
      "Xvfb + Fluxbox + tint2",
      "x11vnc + noVNC",
      "Caddy",
      "systemd",
      "Ubuntu 24.04",
    ],
    services: [
      { name: "Google Cloud (Compute Engine)", use: "The VM, its static IP and firewall" },
      { name: "Anthropic Claude Team plan", use: "The model; usage counts against the plan's limits" },
      { name: "Nous Research Hermes Agent", use: "The agent framework, plus the experimental `claude-subscription-directsdk-experimental` plugin" },
      { name: "Slack", use: "The \"Hermes\" app (bot @hermes) in Socket Mode; posts in #agent" },
      { name: "Caddy + Let's Encrypt", use: "HTTPS for the dashboard" },
      { name: "sslip.io", use: "Free DNS name for the VM's IP (a future agent.envo.club is an option)" },
      { name: "Websites via Chrome", use: "LinkedIn and the agent's Gmail, logged in in its Chrome profile" },
    ],
    work: [],
    sections: [
      {
        title: "How to use it",
        body: "- **Slack #agent**: each new top-level message is a new task with fresh context. Hermes answers in a thread; anyone replying in that thread joins the same conversation.\n- It reacts 👀 when it starts, shows a live progress card, posts the result and marks your message ✅. When it needs an OTP, an approval or a choice, it asks in the thread.\n- Thread commands: `!stop`, `!approve`, `!deny`, `!usage`.\n- DMs, other channels and other bots are ignored. Scheduled-job results post to #agent.\n- **Dashboard**: Chat, Sessions, Status, Logs, and our own **Screen** tab, a live view of its desktop with *Take control*.\n- **Terminal**: SSH to the VM and run `hermes`.",
      },
      {
        title: "Good uses",
        body: "- B2B research: \"find 10 companies like X, find the right person on LinkedIn, put them in a sheet, draft messages for approval\".\n- Morning summaries (LinkedIn, inbox), grant applications (PDFs, forms, Word files), general errands.\n- It tries search and the terminal first (fast) and opens Chrome only when a site needs a real browser.\n\n> Have it **draft first and send only after approval** for any email, DM, post or payment. Keep approvals on; never use `--yolo`.",
      },
      {
        title: "What runs on the VM",
        body: "All systemd services, running as user `info`:\n\n| Service | What it does |\n|---|---|\n| `agent-xvfb` | Virtual screen :99 (1920×1080) |\n| `agent-wm` / `agent-dock` | Fluxbox desktop (yellow) + tint2 dock |\n| `agent-vnc` / `agent-novnc` | Live screen for the dashboard's Screen tab |\n| `agent-chrome` | Chrome with a persistent logged-in profile, DevTools on localhost:9222 |\n| `caddy` | HTTPS; `/screen/*` only after a dashboard login check |\n| `hermes-dashboard` | The web dashboard |\n| `hermes-gateway` | Slack connection + cron scheduler |\n\nOnly HTTPS (Caddy) and SSH are reachable from the internet. Also installed: LibreOffice (headless), poppler/qpdf/pypdf, tesseract OCR, pandoc, ImageMagick, pandas/openpyxl/python-docx/reportlab, and its own toolkit in `~/.hermes/tools/` (Python, Node, uv, ffmpeg, ripgrep, Chromium).",
      },
      {
        title: "Getting in (engineers)",
        body: "Ask Shivansh for access to the Google Cloud project. The SSH command, the screen tunnel and the health check are in `~/Code/agent/SETUP.md` on his Mac.\n\nKey files on the VM, in `~/.hermes/`: `config.yaml` (model, browser, dashboard, Slack), `SOUL.md` (its standing instructions), `state.db` (full message log), `logs/gateway.log`, `plugins/`. Secrets live in `.env` (never copy them anywhere).",
      },
      {
        title: "When it breaks",
        body: "- **It stops answering / \"OAuth session expired\"**: the plugin never refreshes the Claude login (known bug). SSH in, run `claude auth login`, then `sudo systemctl restart hermes-gateway hermes-dashboard`. Longer-lasting: put a `CLAUDE_CODE_OAUTH_TOKEN` from `claude setup-token` in `.env`.\n- **Never put `ANTHROPIC_API_KEY` in `~/.hermes/.env`**: every turn fails if it's there.\n- Restart with `sudo systemctl restart hermes-gateway`, not `hermes gateway restart`. A restart kills tasks in progress.\n- Don't run `hermes update` without a disk snapshot first; it can break the experimental plugin.\n- A bot check / CAPTCHA needs a human: open the Screen tab, *Take control*, solve it.",
      },
      {
        title: "Good to know",
        body: "- The VM clock is **UTC**: \"9am\" there is 2:30pm IST.\n- Headless use drains the Claude plan's 5-hour window faster; check with `!usage`.\n- LinkedIn automation can get the account flagged (datacenter IP). Keep volume low; a human should send.\n- OTPs posted in #agent are visible to everyone in it.\n- Everyone with access has full control, including a sudo shell. Don't keep anything private on it.\n- Terminal work doesn't show on the Screen tab; check Sessions and Logs.",
      },
      {
        title: "Status & to-do",
        body: "- **2026-11-02**: built and live (VM, Chrome, dashboard, Screen tab, Slack #agent).\n- **2026-11-03**: SETUP.md written; everyday document and data tools installed.\n- **2026-12-03**: Claude login expired; Hermes stopped answering. Not fixed yet.\n\nOpen: fix the login and add an alert for it · disk snapshots / backups · write its identity and ask-first rules into SOUL.md · test scheduled jobs end to end · decide on the Boop rename · custom domain.",
      },
    ],
  },  {
    name: "Dyuknow",
    kind: "Client product",
    status: "active",
    color: "#0891b2",
    tagline:
      "Invite-only booking for London fine dining: venues book vetted chefs, bar and floor talent for single services, weekends or residencies.",
    summary:
      "A **two-sided marketplace** between premium London hospitality venues and verified talent (head chefs, sommeliers, pastry chefs, bartenders, maîtres d'). \"Resy, but for the people instead of the tables\": curated, membership by referral, never a job board. The member app **went live on 12 Nov 2026** at dyuknow.com (Next.js + Supabase); a native Expo app runs on the same backend.",
    links: [
      { label: "Live site", url: "https://www.dyuknow.com" },
      { label: "Sign in", url: "https://www.dyuknow.com/login" },
      { label: "GitHub (web + mobile)", url: "https://github.com/Envo-Entity/dyuknow" },
      { label: "GitHub (old static landing)", url: "https://github.com/Envo-Entity/dyuknow-landing" },
    ],
    facts: [
      { label: "Client", value: "Dyuknow (founder James Sharp)" },
      { label: "Who it's for", value: "London fine-dining and luxury venues, and the chefs, bar and floor talent they book" },
      { label: "Code", value: "`~/Code/Envo/dyuknow` (web, with the current mobile app in `mobile/`). `~/Code/Envo/dyuknow-mobile` is an older standalone copy" },
      { label: "Bundle id", value: "`com.dyuknow.app` (iOS + Android) · EAS project `@envo-entity/dyuknow`" },
      { label: "Hosting", value: "Web on Vercel; backend on Supabase; email from hi@dyuknow.com via Resend" },
    ],
    stack: [
      "Next.js 16",
      "React 19",
      "Tailwind CSS 4",
      "TypeScript",
      "Supabase (Postgres, Auth, Storage, Edge Functions, pg_cron)",
      "Expo SDK 58",
      "React Native",
      "EAS Build",
    ],
    services: [
      { name: "Supabase", use: "Database, email-code auth, document / photo storage, edge functions, pg_cron jobs" },
      { name: "Resend", use: "Transactional email and Supabase Auth SMTP" },
      { name: "Vercel", use: "Hosts the website" },
      { name: "Expo EAS", use: "iOS / Android builds and TestFlight" },
    ],
    work: [],
    sections: [
      {
        title: "How it works",
        body: "- **Venues** post shifts or send **booking requests** to specific talent; talent say \"I can do this\", then the venue books.\n- **Talent** keep a profile, availability and optional documents (right to work etc.); venues only see each document as Verified / Added / Not added.\n- Messages, in-app notifications and emails cover every step (requests, booked, cancellations, reminders, unfilled shifts).\n- **Language rule:** say book, talent, cover, booking, residency. Never hire, worker, gig, listing or apply.",
      },
      {
        title: "Architecture",
        body: "- Routes: `/` landing · `/login` · `/join/talent`, `/join/venue` · `/app` member app · `/admin` approvals and document checks.\n- Migrations in `supabase/migrations/`, applied in order to the live project; DB tests in `supabase/tests/`.\n- Members never write tables directly: every change is a `SECURITY DEFINER` RPC that finds the caller via `auth.uid()`.\n- Email: `private.notify()` queues a row in `email_outbox`; pg_cron calls the `send-emails` edge function every minute.\n- `/admin/onboarding` writes to the archive tables `talent_profiles` / `venue_profiles`: never touch them.",
      },
      {
        title: "Status",
        body: "- **Live since 12 Nov 2026.** Members are auto-approved on onboarding; documents are optional.\n- Mobile app is wired to EAS with TestFlight settings.\n- Open: configure Supabase Auth email (Resend SMTP + templates), see `docs/emails-and-launch.md`.",
      },
      {
        title: "Read first",
        body: "- `README.md`, then `docs/backend/00-build-brief.md` (hard rules)\n- `docs/emails-and-launch.md`, `docs/mvp-user-flow.md`\n- Mobile: `mobile/docs/AGENT-BRIEF.md`, `FEATURES.md`, `DESIGN.md`\n- Fake data: `npm run seed` / `npm run wipe` (only `@example.com` accounts)",
      },
    ],
  },
  {
    name: "Gudforus",
    kind: "Product",
    status: "active",
    color: "#c8760a",
    tagline:
      "Scan a food, skincare, makeup or supplement product and see in seconds what's really in it, and whether it suits you.",
    summary:
      "Gud For Us (\"Good For Us\") is an **AI product scanner**: photograph the packaging or scan a barcode and get an **Ingredient Health Score (0–100)**, ingredients sorted Good / Okay / Bad, how it fits your health profile, lab-tested data where available and better swaps. **Live on the App Store and Google Play** with 10 free scans and a subscription. gudforus.com is the marketing and SEO site and runs the email campaigns.",
    links: [
      { label: "Website", url: "https://gudforus.com" },
      { label: "App Store", url: "https://apps.apple.com/app/id6755870992" },
      { label: "Google Play", url: "https://play.google.com/store/apps/details?id=com.app.gudforus" },
      { label: "GitHub (app)", url: "https://github.com/Envo-Entity/gudforus-app" },
      { label: "GitHub (web)", url: "https://github.com/Envo-Entity/gudforus-web" },
    ],
    facts: [
      { label: "Who it's for", value: "Health-conscious shoppers and households, scanning mid-aisle or at home" },
      { label: "App code", value: "`~/Code/Envo/gud-for-us-app` (working branch `Blueberry-redesign`; `main` = releases)" },
      { label: "Web code", value: "`~/Code/Envo/gud-for-us-app-web` (main branch is `production`)" },
      { label: "Bundle id", value: "`com.app.gudforus` (iOS + Android) · EAS owner envo-entity" },
      { label: "Hosting", value: "Web on AWS Amplify; backend on Supabase" },
      { label: "Languages", value: "en, de, es, fr, sk" },
      { label: "Brand", value: "Green #4A6C48 + white, light mode only; blueberry mascot" },
    ],
    stack: [
      "Expo SDK 54",
      "React Native",
      "expo-router",
      "TanStack Query",
      "Zustand",
      "NativeWind",
      "i18next",
      "Next.js 16",
      "Tailwind CSS 4",
      "Supabase (Postgres, Auth, Storage, Edge Functions, pg_cron)",
    ],
    services: [
      { name: "Supabase", use: "Database, auth, storage, edge functions (analyze-scan, notifications, emails)" },
      { name: "Google Gemini", use: "Scan analysis, with Google Search grounding for lab-tested data" },
      { name: "Open Food Facts", use: "Barcode product data" },
      { name: "RevenueCat", use: "Subscriptions and paywall" },
      { name: "Mixpanel", use: "Product analytics" },
      { name: "Sentry", use: "Crash and error reporting" },
      { name: "Expo Push + EAS Update", use: "Push notifications and over-the-air updates" },
      { name: "Resend", use: "Email campaigns" },
      { name: "AWS Amplify", use: "Hosts gudforus.com" },
    ],
    work: [],
    sections: [
      {
        title: "How it works",
        body: "- Tabs: **Home** (dashboard, score, trends), **Scan** (camera / barcode), **Profile**.\n- A scan goes to the `analyze-scan` edge function, which calls Gemini, scores the product and personalises it against the user's health profile.\n- Free tier: **10 lifetime scans**, then the RevenueCat paywall.",
      },
      {
        title: "Architecture",
        body: "- App is **feature-first**: `features/<name>/{api,hooks,screens}`; import only from feature barrels.\n- Server state lives in React Query.\n- AI provider abstraction in `supabase/functions/shared/` (decision record `docs/LLM_DECISION.md`).\n- Web: landing, `/ishealthy` food score pages, blog, and the email edge functions (source of truth for those).",
      },
      {
        title: "Rules",
        body: "- Paywall screens and the dashboard mural (`BrandStatement.tsx`) are **final**: don't change them.\n- Voice: an honest, playful friend; never alarmist. Never invent stats, testimonials or user counts.\n- Web: branch from and merge into `production`; read `emails/SOP.md` before any email campaign.\n- JS-only changes ship over the air with EAS Update.",
      },
      {
        title: "Marketing",
        body: "- Instagram carousels are made with the **gud. carousel** Claude skill (`~/Code/Envo/gud-carousel-skill`).\n- Email campaigns live in `emails/` (web repo).",
      },
      {
        title: "Read first",
        body: "- App: `PRODUCT.md`, `CLAUDE.md`, `docs/LLM_DECISION.md`, `docs/NOTIFICATIONS.md`, `docs/EAS_BUILD.md`\n- Web: `README.md`, `PRODUCT.md`, `emails/SOP.md`",
      },
    ],
  },
  {
    name: "Give Give",
    kind: "Client app",
    status: "building",
    color: "#5c6ce0",
    tagline: "Toy swapping for families: scan your kids' toys, then swap them in person at local meet-ups.",
    summary:
      "Parents **scan toys** (one photo is split on-device into individual toys, then named by Gemini), mark them keep / swap / donate, and join **local meet-ups** on a map. At a meet-up kids pick toys they like, families get **matched**, kids and parents approve the trade, and ownership moves in the app. **The app never ships toys; it tracks who owns them.** Client work, built in the client's own GitHub and Expo accounts; about 92% done.",
    links: [
      { label: "GitHub", url: "https://github.com/We-are-gg/givegive-app" },
      { label: "Expo project", url: "https://expo.dev/accounts/give-give/projects/givegive" },
      { label: "Case study", url: "https://www.goodnweird.com/work/givegive" },
    ],
    facts: [
      { label: "Owner", value: "Client (GitHub org We-are-gg, Expo account give-give); built by us under Good Weird" },
      { label: "Who it's for", value: "Parents and kids who want to swap or donate toys locally" },
      { label: "Code", value: "`~/Code/Envo/give-give`" },
      { label: "Bundle id", value: "`com.app.givegive` (+ .dev, .preview)" },
      { label: "Backend", value: "One Supabase project for dev and prod" },
    ],
    stack: [
      "Expo SDK 55",
      "React Native",
      "TypeScript",
      "expo-router",
      "React Query",
      "Skia",
      "Reanimated",
      "Mapbox",
      "Apple VisionKit",
      "Supabase (Postgres, Auth, Storage, Edge Functions, pg_cron)",
    ],
    services: [
      { name: "Supabase", use: "Auth, Postgres (RLS on every table), toy-images storage, edge functions, cron" },
      { name: "Google Gemini", use: "`identify-toys`: names and describes scanned toys" },
      { name: "Mapbox", use: "The meet-up map" },
      { name: "RevenueCat", use: "Subscriptions (paywall currently off)" },
      { name: "Expo Push / APNs", use: "Event reminders, join alerts, onboarding nudges" },
      { name: "Apple / Google sign-in", use: "Auth alongside email" },
    ],
    work: [],
    sections: [
      {
        title: "How it works",
        body: "- **Scan**: photo → VisionKit cutouts → upload → `identify-toys` → `toys` rows.\n- **Meet up** (`src/app/meet-up/`): passcode gate → where → when → what → toys → publish.\n- **Swap** (`src/app/swap-it/`): picks → match (never the same family) → confirm meet → kids approve → parents approve with the **4-digit family passcode** → ownership transfers.",
      },
      {
        title: "Architecture",
        body: "- `src/app/` routes stay thin; logic lives in `src/features/<name>/`.\n- Supabase calls only in `features/*/api`; server data only in React Query.\n- Cross-family access only through `SECURITY DEFINER` RPCs; never loosen RLS.\n- `ios/` and `android/` are generated; native changes go in `plugins/`.",
      },
      {
        title: "Status",
        body: "- About **92% done** (`docs/completion-audit.md`): the hard engineering is in, the rest is last-mile wiring.\n- Paywall is **off** (`PREMIUM_GATING_ENABLED = false`); turn it on at launch.\n- Open product questions: `docs/open-questions.md`.\n- The Gemini key is on the previous developer's billing; replace it in Supabase secrets.",
      },
      {
        title: "Read first",
        body: "- `docs/HANDOFF.md` (accounts, env vars, Supabase, builds, costs)\n- `docs/swap.md`, `docs/meetup.md`, `CODEX_GUIDE.md`, `docs/qa-checklist.md`",
      },
    ],
  },
];

export const run = internalMutation({
  args: { overwrite: v.optional(v.boolean()) },
  returns: v.object({ added: v.number(), filled: v.number(), skipped: v.number() }),
  handler: async (ctx, args) => {
    const existing = await ctx.db.query("projects").take(500);
    let added = 0;
    let filled = 0;
    let skipped = 0;
    for (const [i, raw] of PAGES.entries()) {
      const page = normalizeProjectPage(raw);
      const found = existing.find((p) => projectKey(p.name) === projectKey(page.name));
      const fields = { ...page, color: found?.color ?? raw.color, updatedAt: Date.now() };
      if (!found) {
        await ctx.db.insert("projects", { ...fields, order: i });
        added++;
      } else if (args.overwrite || !found.summary) {
        await ctx.db.patch("projects", found._id, {
          ...fields,
          name: found.name,
          order: found.order ?? i,
        });
        filled++;
      } else {
        skipped++;
      }
    }
    return { added, filled, skipped };
  },
});
