# Penalty Cup: Classroom Rules & Routines (Grade 5 PWA)

A complete, responsive, installable **Progressive Web App (PWA)** for a **5th-grade educational football penalty shootout game** focused strictly on **A2-level Classroom Rules and Classroom Routines** (*Establishing Rules and Routines* — not an English grammar course).

## Key Features
- **24 Built-In A2 Questions ("Establishing Rules & Routines" — EN / AZ / TR):**
  - **5 Core Classroom Rules** (*Treat others with kindness*, *Listen when another person is speaking*, *Come to class prepared*, *Take care of classroom materials*, *Use respectful language*), Core Values (*Be kind, Be safe, Do your best*), and why rules matter (safety, predictable expectations, protecting learning time).
  - **Entering the Classroom (5-Step Sequence):** Enter calmly → Put bag away → Take out materials → Sit down → Start the Do Now on the board.
  - **Daily Routines & Scenarios:** Homework in the **blue tray**, raising the **help card** quietly, leaving-the-classroom routine, **"One person speaks at a time"** during group work, quiet **walking routine**, and **"Rule or Routine?"** classification questions.
  - Supports **Typed / Fill-in-the-blank** (forgiving normalization: case-insensitive, punctuation-stripped, extra-space trimmed, multiple variants), **Multiple Choice**, and **True / False**.
- **Full 3-Language Switcher (`EN` / `AZ` / `TR`):** Immediately translates all menus, buttons, logins, dashboards, rankings, timers, noise alerts, questions, options, accepted answers, and post-shot feedback.
- **Role-Based Teacher & Student Accounts:** Teacher sign-up/login to create/manage Student Accounts (name, username, PIN/password with 1-click copy), view daily shot history and Annual Rankings, and manage multilingual questions.
- **Interactive Stadium Pitch & Animations:** 5 clickable target aiming zones inside the goal, curved Bezier ball trajectory, animated goalkeeper dives/saves, net ripple, celebration confetti particles, goal streak badges, and Web Audio sound effects with mute toggle.
- **2-Player Classroom Duel, Daily Home Shot & Annual Ranking:** 5-shot head-to-head duel mode, 1 daily shot per calendar date per student at home, cumulative Annual Ranking leaderboard, and featured Ranking Penalty Showcase.
- **Live Computer Microphone Noise Meter:** Real-time Web Audio `0%–100%` monitor with teacher-adjustable threshold (default **65%**), anti-flicker hold (~2.5s), and automatic dismissal when noise drops below threshold (`"Zəhmət olmasa sakitliyə riayət edək"` / `"Please keep quiet in the classroom"` / `"Lütfen sessizliğe uyalım"`).
- **Installable PWA:** Includes [`manifest.json`](static/manifest.json), custom app icons, service worker [`sw.js`](static/sw.js), and an in-app **Install App** button for mobile and desktop devices.

## Quick Start (Local / Classroom Wi-Fi)

```bash
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8010
```

Open `http://localhost:8010` (or `http://<LAN_IP>:8010` from student phones/laptops on the same Wi-Fi).

## Installing as an App (PWA)
1. Open the hosted app URL in Chrome, Edge, or Safari.
2. Click the **📲 Install App** button in the top header (or use your browser's **Install app** / **Add to Home Screen** menu option).

## Production Cloud Deployment (Supabase + Render / Railway / Fly.io)
1. Create a project at [Supabase](https://supabase.com) and run [`supabase_schema.sql`](supabase_schema.sql) in the SQL Editor.
2. Configure environment variables (see [`.env.example`](.env.example)):
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `APP_TIMEZONE=Asia/Baku`
3. Start command:
   ```bash
   uvicorn app.main:app --host 0.0.0.0 --port $PORT
   ```

## Running Tests

```bash
python tests/test_app.py -v
```
