# ISL Vocalizer

Dual-screen Indian Sign Language (ISL) gesture translation web application with a dark glassmorphic UI, **Supabase Realtime** synchronization (works across devices on Vercel or anywhere online), **local WebSocket + Express server** support for offline LAN/hotspot use, and Web Speech API vocalization, built by **Team Sign Language to Vocalizer (HITAM)**.

## Features

- **Supabase Realtime Sync ([utils/supabase/client.js](utils/supabase/client.js))**: Uses Supabase Realtime Broadcast & Presence so Display and Controller devices sync across any network (including when deployed to Vercel).
- **Local WebSocket + HTTP Server ([server.js](server.js))**: Express serves the frontend on port `3000` and `ws` runs the WebSocket server on port `8080`, bound to `0.0.0.0`, printing LAN IPv4 URLs and a terminal QR code.
- **Display Screen (`?mode=display`)**:
  - Remains completely blank until a `START` command arrives and the **5-second (`5000ms`)** pre-start delay completes.
  - Prominent **Enable Audio** button to unlock `window.speechSynthesis`.
  - Speaks and displays:
    - `"Hi,"` → 2s gap
    - `"We are team"` (combined phrase) → 2s gap
    - `"Sign"` → 2s gap → `"Language"` → 2s gap → `"to"` → 2s gap → `"Vocalizer"` → 2s gap → `"from"` → 2s gap
    - `"H"`, `"I"`, `"T"`, `"A"`, `"M"` (spelled letter-by-letter with a 1s gap between letters)
- **Controller Screen (`?mode=controller`)**:
  - Mobile-friendly tactile 3D neon **START** and **STOP** buttons, live connection indicator, connected display count, and live step status (`Waiting 5s...`, `Speaking: We are team`, `Spelling: T`, etc.).
  - **STOP** immediately cancels `window.speechSynthesis`, clears all timers, and resets the Display box to blank.

## Run Locally

1. Install dependencies:
   ```bash
   npm install
   ```
2. Ensure `.env.local` contains your Supabase project URL and publishable key:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://pqapaodqsuufixozngkl.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_2L2jp5S0HuhP4BFRyC4XzA_McTtS4cN
   ```
3. Start the server:
   ```bash
   npm start
   ```

---

Team **Sign Language to Vocalizer** &bull; Hyderabad Institute of Technology and Management (HITAM)
