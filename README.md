# ISL Vocalizer

Real-time Indian Sign Language (ISL) gesture translation interface with synchronized word-by-word visual text and browser speech synthesis, built by **Team Sign Language to Vocalizer (HITAM)**.

## Features

- **Automatic Word-by-Word Display**: Sequentially displays identified sign words inside the **Signs Identified** card with a 2.0-second interval between words.
- **Voice Synthesis**: Uses the Web Speech API (`window.speechSynthesis`) to vocalize each word as it appears (including letter-by-letter spelling for `HITAM`), with automatic English voice selection and graceful fallback if autoplay audio is blocked by the browser.
- **Responsive Accessible UI**: Dark glassmorphic design with Tailwind CSS, ARIA live announcements, and `prefers-reduced-motion` support.

## Project Structure

```text
.
├── index.html          # Main application entry point
├── isl_vocalizer.html  # Mirror entry point for direct opening
├── styles.css          # Custom animations and card styling
├── app.js              # Word-by-word timing and speech synthesis logic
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

Then open [http://localhost:8080](http://localhost:8080) in your browser.

## Deployment

### GitHub

```bash
git init
git add .
git commit -m "Initial commit: ISL Vocalizer website"
git branch -M main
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
