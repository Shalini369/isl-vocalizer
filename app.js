/* ==========================================================================
   ISL Vocalizer — Word-by-Word Display & Web Speech API Synthesis Engine
   ========================================================================== */
(function () {
  const TARGET_SENTENCE =
    "Hi, We are team Sign Language to Vocalizer from HITAM";
  const WORDS = TARGET_SENTENCE.trim().split(/\s+/);
  const LETTER_BY_LETTER_WORDS = new Set(["HITAM"]);
  const GAP_DURATION_MS = 2000;

  // DOM References
  const mainCardWrapper = document.getElementById("mainCardWrapper");
  const placeholderHint = document.getElementById("placeholderHint");
  const wordContainer = document.getElementById("wordContainer");
  const browserNotice = document.getElementById("browserNotice");

  // Playback State
  let currentIndex = 0;
  let isPlaying = false;
  let gapTimeoutId = null;
  let preferredVoice = null;
  let audioBlocked = false;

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
   * Create a configured SpeechSynthesisUtterance instance.
   */
  function createUtterance(text, rate) {
    const utterance = new SpeechSynthesisUtterance(text);
    if (preferredVoice) {
      utterance.voice = preferredVoice;
    }
    utterance.rate = rate;
    utterance.pitch = 1.0;
    utterance.volume = 1.0;
    return utterance;
  }

  /**
   * Render the next word on screen and read it aloud via Web Speech API.
   */
  function processNextWord() {
    if (!isPlaying) return;

    if (currentIndex >= WORDS.length) {
      isPlaying = false;
      mainCardWrapper.classList.remove("speaking-active");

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

    speakWord(wordText, () => {
      if (!isPlaying) return;

      currentIndex++;

      if (currentIndex < WORDS.length) {
        mainCardWrapper.classList.remove("speaking-active");

        gapTimeoutId = setTimeout(() => {
          processNextWord();
        }, GAP_DURATION_MS);
      } else {
        processNextWord();
      }
    });
  }

  /**
   * Speak a single word (or spell out letter by letter for configured acronyms).
   */
  function speakWord(word, onComplete) {
    mainCardWrapper.classList.add("speaking-active");

    const cleanWord = word.replace(/[,.;!?]/g, "");
    const spellLetters = LETTER_BY_LETTER_WORDS.has(cleanWord.toUpperCase());

    if (!("speechSynthesis" in window) || audioBlocked) {
      setTimeout(onComplete, spellLetters ? 1600 : 450);
      return;
    }

    try {
      window.speechSynthesis.cancel();

      let hasCompleted = false;
      const finishUtterance = () => {
        if (hasCompleted) return;
        hasCompleted = true;
        clearTimeout(safetyTimer);
        onComplete();
      };

      const safetyTimer = setTimeout(
        finishUtterance,
        spellLetters ? cleanWord.length * 1400 : 2500
      );

      if (spellLetters) {
        const letters = cleanWord.split("");
        letters.forEach((letter, idx) => {
          const utterance = createUtterance(letter, 0.88);
          utterance.onerror = (event) => {
            if (event.error === "not-allowed") {
              audioBlocked = true;
              browserNotice.classList.remove("hidden");
              enableAudioOnInteraction();
              finishUtterance();
            } else if (idx === letters.length - 1) {
              finishUtterance();
            }
          };
          if (idx === letters.length - 1) {
            utterance.onend = finishUtterance;
          }
          window.speechSynthesis.speak(utterance);
        });
        return;
      }

      const utterance = createUtterance(cleanWord, 0.95);
      utterance.onend = finishUtterance;
      utterance.onerror = (event) => {
        if (event.error === "not-allowed") {
          audioBlocked = true;
          browserNotice.classList.remove("hidden");
          enableAudioOnInteraction();
        }
        finishUtterance();
      };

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

    processNextWord();
  }

  window.addEventListener("load", () => {
    setTimeout(() => {
      resetAndStart();
    }, 600);
  });
})();
