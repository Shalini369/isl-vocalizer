# ISL Vocalizer

Dual-screen Indian Sign Language (ISL) gesture translation web application with a dark glassmorphic UI, local WebSocket synchronization across devices on the same Wi-Fi/hotspot, and Web Speech API vocalization, built by **Team Sign Language to Vocalizer (HITAM)**.

## Features

- **Local WebSocket + HTTP Server (`server.js`)**: Express serves the frontend on port `3000` and `ws` runs the WebSocket server on port `8080`, bound to `0.0.0.0`. Startup prints all LAN IPv4 URLs and a scannable terminal QR code for your phone.
- **Display Screen (`?mode=display`)**:
  - Remains completely blank until a `START` command arrives over WebSocket.
  - Prominent **Enable Audio** button to unlock browser speech synthesis (`window.speechSynthesis`).
  - Waits **5 seconds (`5000ms`)** before displaying and speaking:
    - `"Hi,"` → 2s gap
    - `"We are team"` (combined phrase) → 2s gap
    - `"Sign"` → 2s gap
    - `"Language"` → 2s gap
    - `"to"` → 2s gap
    - `"Vocalizer"` → 2s gap
    - `"from"` → 2s gap
    - `"H"`, `"I"`, `"T"`, `"A"`, `"M"` (spelled letter-by-letter with a 1s gap between letters)
- **Controller Screen (`?mode=controller`)**:
  - Mobile-friendly tactile 3D neon **START** and **STOP** buttons.
  - Real-time WebSocket status badge (`ws://<LAN-IP>:8080`) and live step indicator (`Waiting 5s...`, `Speaking: We are team`, `Spelling: T`, etc.).
  - **STOP** immediately cancels `window.speechSynthesis`, clears all timers, and resets the Display box to blank.

## Run Locally (Two Devices on Same Wi-Fi / Hotspot)

1. Install dependencies:
   ```bash
   npm install
   ```
2. Start the server:
   ```bash
   npm start
   ```
3. On your **laptop**, open the printed Display URL (`http://<LAN-IP>:3000/?mode=display`) and click **Enable Audio**.
4. On your **phone** (on the same Wi-Fi/hotspot), scan the terminal QR code or open `http://<LAN-IP>:3000/?mode=controller`.

---

Team **Sign Language to Vocalizer** &bull; Hyderabad Institute of Technology and Management (HITAM)
