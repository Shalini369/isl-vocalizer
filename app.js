/* ==========================================================================
   ISL Vocalizer — Word-by-Word Display & Web Speech API Synthesis Engine
   ========================================================================== */
(function () {
  const TARGET_SENTENCE =
    "Hi, We are team Sign Language to Vocalizer from HITAM";
  const WORDS = TARGET_SENTENCE.trim().split(/\s+/);
  const GAP_DURATION_MS = 2000;

  // DOM References
  const mainCardWrapper = document.getElementById("mainCardWrapper");
  const placeholderHint = document.getElementById("placeholderHint");
  const wordContainer = document.getElementById("wordContainer");
  const progressLabel = document.getElementById("progressLabel");
  const statusLabel = document.getElementById("statusLabel");
  const progressBar = document.getElementById("progressBar");
  const browserNotice = document.getElementById("browserNotice");

  // Playback State
  let currentIndex = 0;
  let isPlaying = false;
  let gapTimeoutId = null;
  let countdownIntervalId = null;
  let preferredVoice = null;
  let audioBlocked = false;

  progressLabel.textContent = `Word 0 of ${WORDS.length}`;

  /**
   * Select the clearest English voice available in the browser.
   */
  function loadVoices() {
    if (!("speechSynthesis" in window)) return;
    const voices = window.speechSynthesis.getVoices();
    if (voices.length > 0) {
      preferredVoice =
        voices.find((v) => v.lang.includes("en-IN")) ||
        voices.find((v) => v.lang.includes("en-US") && v.name.includes("Google")) ||
        voices.find((v) => v.lang.startsWith("en")) ||
        voices[0];
    }
  }

  if ("speechSynthesis" in window) {
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
  }

  /**
   * Clear any active timers.
   */
  function clearTimers() {
    if (gapTimeoutId) {
      clearTimeout(gapTimeoutId);
      gapTimeoutId = null;
    }
    if (countdownIntervalId) {
      clearInterval(countdownIntervalId);
      countdownIntervalId = null;
    }
  }

  /**
   * Visual countdown during the 2-second gap between words.
   */
  function startGapCountdown(durationMs) {
    const startTime = Date.now();
    statusLabel.textContent = "Next word in 2.0s";

    countdownIntervalId = setInterval(() => {
      if (!isPlaying) return;
      const elapsed = Date.now() - startTime;
      const remaining = Math.max(0, (durationMs - elapsed) / 1000);
      statusLabel.textContent = `Next word in ${remaining.toFixed(1)}s`;
      if (remaining <= 0) {
        clearInterval(countdownIntervalId);
        countdownIntervalId = null;
      }
    }, 100);
  }

  /**
   * Unlock browser audio on first user interaction if autoplay was blocked.
   */
  function enableAudioOnInteraction() {
    const unlock = () => {
      audioBlocked = false;
      browserNotice.classList.add("hidden");

      if (currentIndex >= WORDS.length) {
        resetAndStart();
      } else if ("speechSynthesis" in window) {
        // Speak an empty utterance to unlock the browser audio queue
        const primer = new SpeechSynthesisUtterance("");
        primer.volume = 0;
        window.speechSynthesis.speak(primer);
      }

      document.removeEventListener("pointerdown", unlock);
      document.removeEventListener("keydown", unlock);
    };

    document.addEventListener("pointerdown", unlock, { once: true });
    document.addEventListener("keydown", unlock, { once: true });
  }

  /**
   * Render the next word on screen and read it aloud via Web Speech API.
   */
  function processNextWord() {
    if (!isPlaying) return;

    if (currentIndex >= WORDS.length) {
      isPlaying = false;
      mainCardWrapper.classList.remove("speaking-active");
      statusLabel.textContent = "Done";

      const allTokens = wordContainer.querySelectorAll(".word-token");
      allTokens.forEach((el) => {
        el.classList.remove("active-word");
        el.classList.add("spoken-word");
      });
      return;
    }

    if (currentIndex === 0) {
      placeholderHint.classList.add("hidden");
      wordContainer.classList.remove("hidden");
      wordContainer.classList.add("flex");
    }

    const previousActive = wordContainer.querySelector(".active-word");
    if (previousActive) {
      previousActive.classList.remove("active-word");
      previousActive.classList.add("spoken-word");
    }

    const wordText = WORDS[currentIndex];
    const wordSpan = document.createElement("span");
    wordSpan.textContent = wordText;
    wordSpan.className =
      "word-token active-word px-3.5 py-1.5 rounded-xl border border-transparent";
    wordContainer.appendChild(wordSpan);

    const wordNumber = currentIndex + 1;
    progressLabel.textContent = `Word ${wordNumber} of ${WORDS.length}`;
    progressBar.style.width = `${(wordNumber / WORDS.length) * 100}%`;

    speakWord(wordText, () => {
      if (!isPlaying) return;

      currentIndex++;

      if (currentIndex < WORDS.length) {
        mainCardWrapper.classList.remove("speaking-active");
        startGapCountdown(GAP_DURATION_MS);

        gapTimeoutId = setTimeout(() => {
          processNextWord();
        }, GAP_DURATION_MS);
      } else {
        processNextWord();
      }
    });
  }

  /**
   * Speak a single word using window.speechSynthesis with fallback timing.
   */
  function speakWord(word, onComplete) {
    mainCardWrapper.classList.add("speaking-active");
    statusLabel.textContent = audioBlocked ? "Visual Mode" : "Audio Active";

    if (!("speechSynthesis" in window) || audioBlocked) {
      setTimeout(onComplete, 450);
      return;
    }

    try {
      window.speechSynthesis.cancel();
      const cleanWord = word.replace(/[,.;!?]/g, "");
      const utterance = new SpeechSynthesisUtterance(cleanWord);

      if (preferredVoice) {
        utterance.voice = preferredVoice;
      }
      utterance.rate = 0.95;
      utterance.pitch = 1.0;
      utterance.volume = 1.0;

      let hasCompleted = false;
      const finishUtterance = () => {
        if (hasCompleted) return;
        hasCompleted = true;
        clearTimeout(safetyTimer);
        onComplete();
      };

      utterance.onend = finishUtterance;
      utterance.onerror = (event) => {
        if (event.error === "not-allowed") {
          audioBlocked = true;
          browserNotice.classList.remove("hidden");
          enableAudioOnInteraction();
        }
        finishUtterance();
      };

      const safetyTimer = setTimeout(finishUtterance, 2500);
      window.speechSynthesis.speak(utterance);
    } catch (err) {
      console.error("Speech synthesis error:", err);
      setTimeout(onComplete, 500);
    }
  }

  /**
   * Reset state and start vocalizing from the beginning.
   */
  function resetAndStart() {
    clearTimers();
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }

    currentIndex = 0;
    isPlaying = true;

    wordContainer.innerHTML = "";
    wordContainer.classList.add("hidden");
    wordContainer.classList.remove("flex");
    placeholderHint.classList.remove("hidden");

    progressBar.style.width = "0%";
    progressLabel.textContent = `Word 0 of ${WORDS.length}`;
    statusLabel.textContent = "Starting...";

    processNextWord();
  }

  window.addEventListener("load", () => {
    setTimeout(() => {
      resetAndStart();
    }, 600);
  });
})();
