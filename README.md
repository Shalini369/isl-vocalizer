# ISL Vocalizer

Dual-screen Indian Sign Language (ISL) gesture translation interface with synchronized word-by-word visual text and browser speech synthesis, built by **Team Sign Language to Vocalizer (HITAM)**.

## Dual-Screen Mode

Open the app in two browser windows/tabs on the same device:

1. **Display Screen (`?mode=display`, default)**: Shows the **Signs Identified** glassmorphic display box (completely blank until started). Includes a one-click **Enable Audio** button for browser autoplay policies and speaks each word via `window.speechSynthesis` (reading `HITAM` letter by letter) with a strict 2.0-second gap between words.
2. **Controller Screen (`?mode=controller`)**: Remote-control dashboard with tactile 3D **START** and **STOP** buttons plus a live status indicator showing the active word playing on the Display screen.
3. **Real-Time Sync**: Uses the browser `BroadcastChannel` API with a `localStorage` `storage` event fallback for zero-backend synchronization across windows.

## Project Structure

```text
.
├── index.html          # Dual-screen application entry point
├── isl_vocalizer.html  # Mirror entry point
├── styles.css          # Dark glassmorphic styles & 3D neon buttons
├── app.js              # Dual-screen sync, timing & Web Speech API engine
├── 404.html            # Custom 404 fallback page
├── favicon.svg         # Site icon
├── site.webmanifest    # Web app manifest
├── robots.txt          # Search engine crawler policy
├── vercel.json         # Vercel static hosting configuration
├── .gitignore          # Git ignore rules
└── README.md           # Project documentation
```

## Run Locally

Serve the directory with any static HTTP server:

```bash
python -m http.server 8080
```

- Display: [http://localhost:8080/?mode=display](http://localhost:8080/?mode=display)
- Controller: [http://localhost:8080/?mode=controller](http://localhost:8080/?mode=controller)

## Deployment

### GitHub

```bash
git remote add origin https://github.com/<your-username>/<your-repo>.git
git push -u origin main
```

### Vercel

Deploy using the Vercel CLI or by importing the GitHub repository in the Vercel Dashboard:

```bash
npx vercel --prod
```

---

Team **Sign Language to Vocalizer** &bull; Hyderabad Institute of Technology and Management (HITAM)
