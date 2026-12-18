# Class Quest: Rules & Routines Arena (Grade 5 PWA)

A complete, gender-neutral, responsive, installable **Progressive Web App (PWA)** for a **5th-grade educational classroom game** focused strictly on **A2-level Classroom Rules and Classroom Routines** (*Establishing Rules and Routines* — not an English grammar course).

## Key Features
- **Gender-Neutral Classroom Arena:** Illustrated classroom smartboard & shelf backdrop with inclusive mascots (**Nova & Atlas**), 5 clickable Focus Crystals (*Kindness, Listening, Prepared, Respect, Teamwork*), **+1 Star/Point** celebration bursts, **Shield Block** animations on incorrect answers, goal streak badges (`🔥 2x`), and Web Audio sound effects with mute/unmute toggle.
- **24 Built-In A2 Questions ("Establishing Rules & Routines" — EN / AZ / TR):**
  - **5 Core Classroom Rules** (*Treat others with kindness*, *Listen when another person is speaking*, *Come to class prepared*, *Take care of classroom materials*, *Use respectful language*), Core Values (*Be kind, Be safe, Do your best*), and why rules matter.
  - **Entering the Classroom (5-Step Sequence):** Enter calmly → Put bag away → Take out materials → Sit down → Start the Do Now on the board.
  - **Daily Routines & Transitions:** Homework in the **blue tray**, raising the **help card** quietly, leaving-the-classroom routine, **"One person speaks at a time"** during group work, quiet **walking routine**, and **"Rule or Routine?"** checks.
  - Supports **Typed / Fill-in-the-blank** (forgiving normalization: case-insensitive, trailing periods & punctuation stripped, extra spaces collapsed, multiple variants), **Multiple Choice**, and **True / False**.
- **Full 3-Language Switcher (`EN` / `AZ` / `TR`):** Immediately translates all menus, buttons, logins, dashboards, rankings, timers, noise alerts, questions, options, accepted answers, and post-round feedback.
- **Role-Based Teacher & Student Accounts:** Teachers register/log in to create/manage Student Accounts (name, username, PIN/password with 1-click copy), view daily mission history and Annual Rankings, and add/edit/delete EN/AZ/TR questions.
- **2-Player Classroom Duel, Daily Home Mission & Annual Ranking:** 5-round head-to-head duel, 1 daily mission per calendar date per student at home, cumulative Annual Ranking leaderboard, and Featured Ranking Showcase round.
- **Live Computer Microphone Noise Meter:** Real-time Web Audio `0%–100%` monitor (`echoCancellation: false, noiseSuppression: false, autoGainControl: false` with fallback, `AudioContext.resume()`, `requestAnimationFrame`, mic selector, Start/Stop Mic) with adjustable threshold (default **65%**), showing localized alerts (`"Zəhmət olmasa sakitliyə riayət edək"` in AZ, `"Please keep quiet in the classroom"` in EN, `"Lütfen sessizliğe uyalım"` in TR).
- **Installable PWA (Android, iPhone & Desktop):** Includes [`manifest.json`](static/manifest.json) (`display: "standalone"`, `192x192`, `512x512`, `maskable` icon), [`sw.js`](static/sw.js), [`offline.html`](static/offline.html), cached offline Classroom Duel question pack, an **Install App** button (`beforeinstallprompt`), and a visual **iPhone/iPad Safari "Share → Add to Home Screen"** guide.

## Quick Start (Local)

```bash
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8010
```

Open `http://localhost:8010` in your browser.

## Cross-Network Deployment Over HTTPS (Works Everywhere + Mobile PWA Install)

To use **Class Quest** from different internet networks/ISPs with synchronized multi-device data and full Android/iPhone PWA installation (which requires HTTPS):

### 1. Shared Cloud Database (Supabase PostgreSQL)
1. Create a free project at [Supabase](https://supabase.com).
2. Open **SQL Editor** and execute [`supabase_schema.sql`](supabase_schema.sql).
3. Copy your **Project URL** (`SUPABASE_URL`) and **Service Role Key** (`SUPABASE_SERVICE_ROLE_KEY`) from **Project Settings → API**.

### 2. HTTPS Web Hosting (Render / Railway / Fly.io)
1. Push this repository to GitHub (`.env` and local `data/` are excluded via `.gitignore`; use [`.env.example`](.env.example) as your reference).
2. On [Render](https://render.com), connect this repository using [`render.yaml`](render.yaml) (or create a Web Service with `pip install -r requirements.txt` and `uvicorn app.main:app --host 0.0.0.0 --port $PORT`).
3. Set these **Environment Variables** on your host:
   - `SUPABASE_URL=https://your-project.supabase.co`
   - `SUPABASE_SERVICE_ROLE_KEY=your-service-role-key`
   - `APP_TIMEZONE=Asia/Baku`
4. Open your live `https://...` URL on any phone or computer!
   - **Android / Desktop Chrome / Edge:** Click **📲 Install App** in the header (or browser **Install app**).
   - **iPhone / iPad Safari:** Tap **📲 Install App** for the visual guide, then tap **Share (↑) → Add to Home Screen**.

## Running Tests

```bash
python tests/test_app.py -v
```
