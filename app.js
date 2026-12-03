/* ==========================================================================
   ISL Vocalizer — Dual-Screen Controller & Display Engine
   Sync: BroadcastChannel API + localStorage storage event fallback
   Speech: Web Speech API (window.speechSynthesis) with 2000ms inter-word gap
   ========================================================================== */
(function () {
  const TARGET_SENTENCE =
    "Hi, We are team Sign Language to Vocalizer from HITAM";
  const WORDS = TARGET_SENTENCE.trim().split(/\s+/);
  const LETTER_BY_LETTER_WORDS = new Set(["HITAM"]);
  const GAP_DURATION_MS = 2000;

  const CHANNEL_NAME = "isl-vocalizer-sync";
  const STORAGE_MSG_KEY = "isl-vocalizer-sync-msg";
  const STORAGE_STATE_KEY = "isl-vocalizer-last-state";

  // DOM References — Mode Switcher & Views
  const modeSwitcherNav = document.getElementById("modeSwitcherNav");
  const displayView = document.getElementById("displayView");
  const controllerView = document.getElementById("controllerView");
  const switchDisplayBtn = document.getElementById("switchDisplayBtn");
  const switchControllerBtn = document.getElementById("switchControllerBtn");

  // DOM References — Display Screen
  const mainCardWrapper = document.getElementById("mainCardWrapper");
  const wordContainer = document.getElementById("wordContainer");
  const enableAudioBtn = document.getElementById("enableAudioBtn");
  const enableAudioText = document.getElementById("enableAudioText");

  // DOM References — Controller Screen
  const ctrlStartBtn = document.getElementById("ctrlStartBtn");
  const ctrlStopBtn = document.getElementById("ctrlStopBtn");
  const ctrlStatusDot = document.getElementById("ctrlStatusDot");
  const ctrlStatusText = document.getElementById("ctrlStatusText");
  const ctrlWordProgress = document.getElementById("ctrlWordProgress");
  const ctrlCurrentWord = document.getElementById("ctrlCurrentWord");

  // App State
  let currentMode = getModeFromUrl();
  let currentIndex = 0;
  let isPlaying = false;
  let runToken = 0;
  let gapTimeoutId = null;
  let preferredVoice = null;
  let audioUnlocked = false;
  const seenMessageIds = new Set();

  // BroadcastChannel setup (with graceful fallback when unavailable)
  const channel =
    "BroadcastChannel" in window ? new BroadcastChannel(CHANNEL_NAME) : null;

  /**
   * Read ?mode=display or ?mode=controller from URL (defaults to display).
   */
  function getModeFromUrl() {
    const params = new URLSearchParams(window.location.search);
    return params.get("mode") === "controller" ? "controller" : "display";
  }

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
   * Broadcast a message to other tabs/windows via BroadcastChannel + localStorage.
   */
  function sendSyncMessage(type, payload = {}) {
    const msg = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      type,
      payload,
      timestamp: Date.now(),
    };

    if (channel) {
      try {
        channel.postMessage(msg);
      } catch (err) {
        console.warn("BroadcastChannel postMessage failed:", err);
      }
    }

    try {
      localStorage.setItem(STORAGE_MSG_KEY, JSON.stringify(msg));
    } catch (err) {
      console.warn("localStorage sync write failed:", err);
    }
  }

  /**
   * Save latest display state so newly opened controllers can read it immediately.
   */
  function persistDisplayState(state) {
    try {
      localStorage.setItem(STORAGE_STATE_KEY, JSON.stringify(state));
    } catch (_) {
      // Ignore storage quota/privacy mode errors
    }
  }

  /**
   * Publish display status to any connected Controller screens.
   */
  function publishDisplayState(status, word, index) {
    const state = {
      status,
      word,
      index,
      total: WORDS.length,
    };
    persistDisplayState(state);
    sendSyncMessage("STATE_UPDATE", state);
  }

  /**
   * Switch between Display (?mode=display) and Controller (?mode=controller).
   */
  function applyMode(mode, updateUrl = false) {
    currentMode = mode === "controller" ? "controller" : "display";

    if (updateUrl) {
      const url = new URL(window.location.href);
      url.searchParams.set("mode", currentMode);
      window.history.pushState({ mode: currentMode }, "", url.toString());
    }

    const isDisplay = currentMode === "display";

    if (modeSwitcherNav) {
      modeSwitcherNav.classList.toggle("hidden", isDisplay);
    }
    displayView.classList.toggle("hidden", !isDisplay);
    displayView.classList.toggle("flex", isDisplay);
    controllerView.classList.toggle("hidden", isDisplay);

    // Update mode-switcher pill styling & aria-current
    const activeClasses =
      "bg-gradient-to-r from-sky-500 to-indigo-500 text-white shadow-sm";
    const inactiveClasses = "text-slate-400 hover:text-slate-200";

    switchDisplayBtn.className = `px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all duration-200 ${
      isDisplay ? activeClasses : inactiveClasses
    }`;
    switchControllerBtn.className = `px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all duration-200 ${
      !isDisplay ? activeClasses : inactiveClasses
    }`;

    if (isDisplay) {
      switchDisplayBtn.setAttribute("aria-current", "page");
      switchControllerBtn.removeAttribute("aria-current");
      document.title = "ISL Vocalizer | Display";
    } else {
      switchControllerBtn.setAttribute("aria-current", "page");
      switchDisplayBtn.removeAttribute("aria-current");
      document.title = "ISL Vocalizer | Controller";

      // Stop any running local display playback if user switched tabs in-place
      stopDisplayPlayback(false);
      restoreControllerStateFromStorage();
      sendSyncMessage("REQUEST_STATE");
    }
  }

  /**
   * Clear active inter-word timers.
   */
  function clearTimers() {
    if (gapTimeoutId) {
      clearTimeout(gapTimeoutId);
      gapTimeoutId = null;
    }
  }

  /**
   * Unlock browser audio on Display screen via a one-click primer utterance.
   */
  function unlockAudio() {
    if (!("speechSynthesis" in window)) {
      enableAudioText.textContent = "Speech Unsupported";
      return;
    }

    try {
      const primer = new SpeechSynthesisUtterance("");
      primer.volume = 0;
      window.speechSynthesis.speak(primer);
      audioUnlocked = true;
      enableAudioBtn.classList.add("audio-ready");
      enableAudioText.textContent = "Audio Enabled";
    } catch (err) {
      console.warn("Audio unlock failed:", err);
    }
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
   * Start word-by-word display and speech sequence on the Display screen.
   */
  function startDisplayPlayback() {
    stopDisplayPlayback(false);

    runToken += 1;
    const activeRun = runToken;
    currentIndex = 0;
    isPlaying = true;

    wordContainer.innerHTML = "";
    wordContainer.classList.remove("hidden");
    wordContainer.classList.add("flex");

    processNextWord(activeRun);
  }

  /**
   * Immediately cancel speech, clear timers, and reset Display box to blank.
   */
  function stopDisplayPlayback(broadcast = true) {
    runToken += 1;
    isPlaying = false;
    currentIndex = 0;
    clearTimers();

    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }

    mainCardWrapper.classList.remove("speaking-active");
    wordContainer.innerHTML = "";
    wordContainer.classList.add("hidden");
    wordContainer.classList.remove("flex");

    if (broadcast) {
      publishDisplayState("idle", "", 0);
    }
  }

  /**
   * Render the next word and read it aloud via Web Speech API.
   */
  function processNextWord(activeRun) {
    if (!isPlaying || activeRun !== runToken) return;

    if (currentIndex >= WORDS.length) {
      isPlaying = false;
      mainCardWrapper.classList.remove("speaking-active");

      const allTokens = wordContainer.querySelectorAll(".word-token");
      allTokens.forEach((el) => {
        el.classList.remove("active-word");
        el.classList.add("spoken-word");
      });

      publishDisplayState("completed", "", WORDS.length);
      return;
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
    publishDisplayState("speaking", wordText, wordNumber);

    speakWord(wordText, activeRun, () => {
      if (!isPlaying || activeRun !== runToken) return;

      currentIndex += 1;

      if (currentIndex < WORDS.length) {
        mainCardWrapper.classList.remove("speaking-active");
        publishDisplayState("waiting", wordText, wordNumber);

        gapTimeoutId = setTimeout(() => {
          processNextWord(activeRun);
        }, GAP_DURATION_MS);
      } else {
        processNextWord(activeRun);
      }
    });
  }

  /**
   * Speak a single word (or spell letter by letter for HITAM).
   */
  function speakWord(word, activeRun, onComplete) {
    mainCardWrapper.classList.add("speaking-active");

    const cleanWord = word.replace(/[,.;!?]/g, "");
    const spellLetters = LETTER_BY_LETTER_WORDS.has(cleanWord.toUpperCase());

    if (!("speechSynthesis" in window)) {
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
        if (activeRun === runToken) {
          onComplete();
        }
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
              if (!audioUnlocked) {
                enableAudioText.textContent = "Click to Enable Audio";
              }
              window.speechSynthesis.cancel();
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
        if (event.error === "not-allowed" && !audioUnlocked) {
          enableAudioText.textContent = "Click to Enable Audio";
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
   * Update Controller dashboard UI based on Display state.
   */
  function updateControllerUI(state) {
    if (!state) return;
    const { status, word, index, total } = state;

    ctrlWordProgress.textContent = `${index ?? 0} / ${total ?? WORDS.length} words`;

    if (status === "speaking") {
      ctrlStatusDot.className = "w-2.5 h-2.5 rounded-full bg-sky-400 animate-ping";
      ctrlStatusText.textContent = "Speaking on Display...";
      ctrlCurrentWord.textContent = word || "—";
    } else if (status === "waiting") {
      ctrlStatusDot.className = "w-2.5 h-2.5 rounded-full bg-indigo-400";
      ctrlStatusText.textContent = "2.0s Interval Gap...";
      ctrlCurrentWord.textContent = word || "—";
    } else if (status === "completed") {
      ctrlStatusDot.className = "w-2.5 h-2.5 rounded-full bg-emerald-400";
      ctrlStatusText.textContent = "Vocalization Complete";
      ctrlCurrentWord.textContent = "Done";
    } else {
      ctrlStatusDot.className = "w-2.5 h-2.5 rounded-full bg-slate-500";
      ctrlStatusText.textContent = "Display Idle (Blank)";
      ctrlCurrentWord.textContent = "—";
    }
  }

  /**
   * Restore last known Display state into Controller when opening Controller view.
   */
  function restoreControllerStateFromStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_STATE_KEY);
      if (raw) {
        updateControllerUI(JSON.parse(raw));
      }
    } catch (_) {
      // Ignore storage errors
    }
  }

  /**
   * Handle incoming sync messages (deduplicated across BroadcastChannel & storage).
   */
  function handleIncomingSyncMessage(msg) {
    if (!msg || !msg.id || seenMessageIds.has(msg.id)) return;
    seenMessageIds.add(msg.id);
    if (seenMessageIds.size > 100) {
      const oldest = seenMessageIds.values().next().value;
      seenMessageIds.delete(oldest);
    }

    if (msg.type === "CMD_START" && currentMode === "display") {
      startDisplayPlayback();
    } else if (msg.type === "CMD_STOP" && currentMode === "display") {
      stopDisplayPlayback(true);
    } else if (msg.type === "REQUEST_STATE" && currentMode === "display") {
      const status = isPlaying
        ? mainCardWrapper.classList.contains("speaking-active")
          ? "speaking"
          : "waiting"
        : wordContainer.children.length > 0
          ? "completed"
          : "idle";
      const currentWordText =
        status === "speaking"
          ? WORDS[Math.min(currentIndex, WORDS.length - 1)]
          : status === "waiting"
            ? WORDS[Math.max(0, currentIndex - 1)]
            : "";
      const displayCount =
        status === "completed"
          ? WORDS.length
          : status === "idle"
            ? 0
            : status === "waiting"
              ? currentIndex
              : currentIndex + 1;
      publishDisplayState(status, currentWordText, displayCount);
    } else if (msg.type === "STATE_UPDATE" && currentMode === "controller") {
      updateControllerUI(msg.payload);
    }
  }

  // Listen to BroadcastChannel
  if (channel) {
    channel.onmessage = (event) => {
      handleIncomingSyncMessage(event.data);
    };
  }

  // Listen to localStorage fallback events (fires across other tabs/windows)
  window.addEventListener("storage", (event) => {
    if (event.key !== STORAGE_MSG_KEY || !event.newValue) return;
    try {
      handleIncomingSyncMessage(JSON.parse(event.newValue));
    } catch (_) {
      // Ignore malformed storage data
    }
  });

  // Display Event Listeners
  enableAudioBtn.addEventListener("click", unlockAudio);

  // Controller Event Listeners
  ctrlStartBtn.addEventListener("click", () => {
    ctrlStatusDot.className = "w-2.5 h-2.5 rounded-full bg-sky-400 animate-ping";
    ctrlStatusText.textContent = "Sent START to Display...";
    sendSyncMessage("CMD_START");
  });

  ctrlStopBtn.addEventListener("click", () => {
    sendSyncMessage("CMD_STOP");
    updateControllerUI({ status: "idle", word: "", index: 0, total: WORDS.length });
  });

  // Corner Mode Switcher Listeners
  switchDisplayBtn.addEventListener("click", (e) => {
    e.preventDefault();
    applyMode("display", true);
  });

  switchControllerBtn.addEventListener("click", (e) => {
    e.preventDefault();
    applyMode("controller", true);
  });

  window.addEventListener("popstate", () => {
    applyMode(getModeFromUrl(), false);
  });

  // Initialize on page load
  applyMode(currentMode, false);
  if (currentMode === "display") {
    publishDisplayState("idle", "", 0);
  }
})();
