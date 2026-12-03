/* ==========================================================================
   ISL Vocalizer — Local WebSocket Dual-Screen Controller & Display Engine
   ========================================================================== */
(function () {
  const PRE_START_DELAY_MS = 5000;

  // Exact sequence, phrase grouping, and inter-item gap timings
  const SEQUENCE = [
    { display: "Hi,", speak: "Hi", gapAfterMs: 2000, kind: "word" },
    { display: "We are team", speak: "We are team", gapAfterMs: 2000, kind: "phrase" },
    { display: "Sign", speak: "Sign", gapAfterMs: 2000, kind: "word" },
    { display: "Language", speak: "Language", gapAfterMs: 2000, kind: "word" },
    { display: "to", speak: "to", gapAfterMs: 2000, kind: "word" },
    { display: "Vocalizer", speak: "Vocalizer", gapAfterMs: 2000, kind: "word" },
    { display: "from", speak: "from", gapAfterMs: 2000, kind: "word" },
    { display: "H", speak: "H", gapAfterMs: 1000, kind: "letter" },
    { display: "I", speak: "I", gapAfterMs: 1000, kind: "letter" },
    { display: "T", speak: "T", gapAfterMs: 1000, kind: "letter" },
    { display: "A", speak: "A", gapAfterMs: 1000, kind: "letter" },
    { display: "M", speak: "M", gapAfterMs: 0, kind: "letter" },
  ];

  const CHANNEL_NAME = "isl-vocalizer-sync";
  const STORAGE_MSG_KEY = "isl-vocalizer-sync-msg";
  const DEFAULT_WS_PORT = 8080;

  // DOM References — Navigation & Views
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
  const displayWsDot = document.getElementById("displayWsDot");
  const displayWsText = document.getElementById("displayWsText");
  const toggleQrBtn = document.getElementById("toggleQrBtn");
  const qrPanel = document.getElementById("qrPanel");
  const qrSvgContainer = document.getElementById("qrSvgContainer");
  const qrUrlText = document.getElementById("qrUrlText");
  const qrWsText = document.getElementById("qrWsText");

  // DOM References — Controller Screen
  const ctrlStartBtn = document.getElementById("ctrlStartBtn");
  const ctrlStopBtn = document.getElementById("ctrlStopBtn");
  const ctrlWsDot = document.getElementById("ctrlWsDot");
  const ctrlWsText = document.getElementById("ctrlWsText");
  const ctrlStatusDot = document.getElementById("ctrlStatusDot");
  const ctrlStatusText = document.getElementById("ctrlStatusText");
  const ctrlClientsBadge = document.getElementById("ctrlClientsBadge");
  const ctrlCurrentWord = document.getElementById("ctrlCurrentWord");
  const ctrlWsUrlLabel = document.getElementById("ctrlWsUrlLabel");
  const ctrlStepProgress = document.getElementById("ctrlStepProgress");

  // Runtime State
  let currentMode = getModeFromUrl();
  let runToken = 0;
  let isPlaying = false;
  let preStartTimeoutId = null;
  let preStartIntervalId = null;
  let gapTimeoutId = null;
  let safetyTimeoutId = null;
  let activeUtterance = null;
  let preferredVoice = null;
  let audioUnlocked = false;

  // WebSocket State
  let ws = null;
  let wsPort = DEFAULT_WS_PORT;
  let activeWsUrl = buildWsUrl(DEFAULT_WS_PORT);
  let lanWsUrl = "";
  let reconnectDelayMs = 1000;
  let reconnectTimerId = null;
  let pingIntervalId = null;

  // Same-browser fallback (useful when opened statically without a local WS server)
  const channel =
    "BroadcastChannel" in window ? new BroadcastChannel(CHANNEL_NAME) : null;
  const seenFallbackIds = new Set();

  /**
   * Read ?mode=display or ?mode=controller from URL (defaults to display).
   */
  function getModeFromUrl() {
    const params = new URLSearchParams(window.location.search);
    return params.get("mode") === "controller" ? "controller" : "display";
  }

  /**
   * Construct ws:// or wss:// URL matching the host the page was loaded from.
   */
  function buildWsUrl(port) {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const host = window.location.hostname || "localhost";
    return `${protocol}//${host}:${port}`;
  }

  /**
   * Fetch LAN IPv4 info & QR code SVG from the Express server when running locally.
   */
  async function loadNetworkInfo() {
    try {
      const res = await fetch("/api/network-info", { cache: "no-store" });
      if (!res.ok) return;
      const info = await res.json();

      if (info.wsPort) {
        wsPort = info.wsPort;
      }
      if (info.wsUrl) {
        lanWsUrl = info.wsUrl;
      }

      updateConnectionBadges(
        ws && ws.readyState === WebSocket.OPEN ? "connected" : "connecting"
      );

      if (info.controllerQrSvg && qrSvgContainer) {
        qrSvgContainer.innerHTML = info.controllerQrSvg;
        qrUrlText.textContent = info.controllerUrl || "";
        qrWsText.textContent = `WebSocket: ${info.wsUrl || activeWsUrl}`;
        toggleQrBtn.classList.remove("hidden");
      }
    } catch {
      // Running as static site (e.g., Vercel) without /api/network-info
    }
  }

  /**
   * Load the clearest English voice available in the browser.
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
   * Update WebSocket connection status badges on both Display and Controller.
   */
  function updateConnectionBadges(state) {
    const shownUrl =
      window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
        ? lanWsUrl || activeWsUrl
        : activeWsUrl;

    ctrlWsUrlLabel.textContent = shownUrl;

    if (state === "connected") {
      displayWsDot.className = "w-2 h-2 rounded-full bg-emerald-400";
      displayWsText.textContent = `WS Connected (${shownUrl})`;
      ctrlWsDot.className = "w-2 h-2 rounded-full bg-emerald-400";
      ctrlWsText.textContent = "Connected";
    } else if (state === "reconnecting") {
      displayWsDot.className = "w-2 h-2 rounded-full bg-rose-400 animate-ping";
      displayWsText.textContent = "Reconnecting WS...";
      ctrlWsDot.className = "w-2 h-2 rounded-full bg-rose-400 animate-ping";
      ctrlWsText.textContent = "Reconnecting...";
    } else {
      displayWsDot.className = "w-2 h-2 rounded-full bg-amber-400";
      displayWsText.textContent = `Connecting (${shownUrl})...`;
      ctrlWsDot.className = "w-2 h-2 rounded-full bg-amber-400";
      ctrlWsText.textContent = "Connecting...";
    }
  }

  /**
   * Connect to the local WebSocket server with automatic reconnection.
   */
  function connectWebSocket() {
    if (reconnectTimerId) {
      clearTimeout(reconnectTimerId);
      reconnectTimerId = null;
    }

    activeWsUrl = buildWsUrl(wsPort);
    updateConnectionBadges("connecting");

    try {
      ws = new WebSocket(activeWsUrl);
    } catch {
      scheduleReconnect();
      return;
    }

    ws.onopen = () => {
      reconnectDelayMs = 1000;
      updateConnectionBadges("connected");
      sendWsMessage({ type: "REGISTER", role: currentMode });

      if (pingIntervalId) clearInterval(pingIntervalId);
      pingIntervalId = setInterval(() => {
        sendWsMessage({ type: "PING" });
      }, 20000);
    };

    ws.onmessage = (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }
      handleServerMessage(msg);
    };

    ws.onerror = () => {
      // onclose will trigger automatic reconnection
    };

    ws.onclose = () => {
      if (pingIntervalId) {
        clearInterval(pingIntervalId);
        pingIntervalId = null;
      }
      updateConnectionBadges("reconnecting");
      scheduleReconnect();
    };
  }

  function scheduleReconnect() {
    if (reconnectTimerId) return;
    reconnectTimerId = setTimeout(() => {
      reconnectTimerId = null;
      reconnectDelayMs = Math.min(reconnectDelayMs * 1.5, 5000);
      connectWebSocket();
    }, reconnectDelayMs);
  }

  function sendWsMessage(data) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(data));
      return true;
    }
    return false;
  }

  /**
   * Send fallback sync message over BroadcastChannel + localStorage.
   */
  function sendFallbackSync(type, payload = {}) {
    const msg = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      type,
      payload,
    };
    if (channel) {
      try {
        channel.postMessage(msg);
      } catch {
        // ignore
      }
    }
    try {
      localStorage.setItem(STORAGE_MSG_KEY, JSON.stringify(msg));
    } catch {
      // ignore
    }
  }

  function handleFallbackMessage(msg) {
    if (!msg || !msg.id || seenFallbackIds.has(msg.id)) return;
    seenFallbackIds.add(msg.id);
    if (seenFallbackIds.size > 100) {
      const oldest = seenFallbackIds.values().next().value;
      seenFallbackIds.delete(oldest);
    }

    if (msg.type === "START" && currentMode === "display") {
      startDisplaySequence();
    } else if (msg.type === "STOP" && currentMode === "display") {
      stopDisplaySequence(true);
    } else if (msg.type === "STATUS" && currentMode === "controller") {
      updateControllerStatusUI(msg.payload);
    }
  }

  /**
   * Handle messages received from the WebSocket server.
   */
  function handleServerMessage(msg) {
    if (!msg || typeof msg.type !== "string") return;

    if (msg.type === "WELCOME") {
      if (msg.clients) {
        ctrlClientsBadge.textContent = `Displays: ${msg.clients.displays ?? 0}`;
      }
      if (currentMode === "controller" && msg.state) {
        updateControllerStatusUI(msg.state);
      }
    } else if (msg.type === "CLIENTS") {
      ctrlClientsBadge.textContent = `Displays: ${msg.displays ?? 0}`;
    } else if (msg.type === "START" && currentMode === "display") {
      startDisplaySequence();
    } else if (msg.type === "STOP" && currentMode === "display") {
      stopDisplaySequence(true);
    } else if (msg.type === "STATUS" && currentMode === "controller") {
      updateControllerStatusUI(msg);
    }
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
      stopDisplaySequence(false);
    }

    sendWsMessage({ type: "REGISTER", role: currentMode });
  }

  /**
   * Clear all active Display timers.
   */
  function clearAllTimers() {
    if (preStartTimeoutId) {
      clearTimeout(preStartTimeoutId);
      preStartTimeoutId = null;
    }
    if (preStartIntervalId) {
      clearInterval(preStartIntervalId);
      preStartIntervalId = null;
    }
    if (gapTimeoutId) {
      clearTimeout(gapTimeoutId);
      gapTimeoutId = null;
    }
    if (safetyTimeoutId) {
      clearTimeout(safetyTimeoutId);
      safetyTimeoutId = null;
    }
  }

  /**
   * Publish Display status to server (and local fallback).
   */
  function publishStatus(status, label, currentItem, index) {
    const payload = {
      type: "STATUS",
      status,
      label,
      currentItem,
      index,
      total: SEQUENCE.length,
    };
    sendWsMessage(payload);
    sendFallbackSync("STATUS", payload);
  }

  /**
   * Unlock browser speech synthesis on the Display device.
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
   * Begin the 5-second pre-start delay (box remains blank), then play sequence.
   */
  function startDisplaySequence() {
    stopDisplaySequence(false);

    runToken += 1;
    const activeRun = runToken;
    isPlaying = true;

    // Keep Display box completely blank during 5000ms pre-start delay
    let remainingSec = Math.ceil(PRE_START_DELAY_MS / 1000);
    publishStatus("prestart", `Waiting ${remainingSec}s...`, "Pre-start delay", 0);

    preStartIntervalId = setInterval(() => {
      if (!isPlaying || activeRun !== runToken) return;
      remainingSec -= 1;
      if (remainingSec > 0) {
        publishStatus("prestart", `Waiting ${remainingSec}s...`, "Pre-start delay", 0);
      }
    }, 1000);

    preStartTimeoutId = setTimeout(() => {
      clearInterval(preStartIntervalId);
      preStartIntervalId = null;
      preStartTimeoutId = null;

      if (!isPlaying || activeRun !== runToken) return;

      wordContainer.innerHTML = "";
      wordContainer.classList.remove("hidden");
      wordContainer.classList.add("flex");

      playStep(0, activeRun);
    }, PRE_START_DELAY_MS);
  }

  /**
   * Immediately cancel speech, clear all timers, and reset Display box to blank.
   */
  function stopDisplaySequence(broadcast = true) {
    runToken += 1;
    isPlaying = false;
    clearAllTimers();
    activeUtterance = null;

    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }

    mainCardWrapper.classList.remove("speaking-active");
    wordContainer.innerHTML = "";
    wordContainer.classList.add("hidden");
    wordContainer.classList.remove("flex");

    if (broadcast) {
      publishStatus("idle", "Display Idle (Blank)", "—", 0);
    }
  }

  /**
   * Display item, speak via Web Speech API, wait for utterance.onend, then wait gap.
   */
  function playStep(index, activeRun) {
    if (!isPlaying || activeRun !== runToken) return;

    if (index >= SEQUENCE.length) {
      isPlaying = false;
      mainCardWrapper.classList.remove("speaking-active");

      const allTokens = wordContainer.querySelectorAll(".word-token");
      allTokens.forEach((el) => {
        el.classList.remove("active-word");
        el.classList.add("spoken-word");
      });

      publishStatus("completed", "Sequence Complete", "Done", SEQUENCE.length);
      return;
    }

    const item = SEQUENCE[index];

    const previousActive = wordContainer.querySelector(".active-word");
    if (previousActive) {
      previousActive.classList.remove("active-word");
      previousActive.classList.add("spoken-word");
    }

    const tokenEl = document.createElement("span");
    tokenEl.textContent = item.display;
    tokenEl.className =
      "word-token active-word px-3.5 py-1.5 rounded-xl border border-transparent";
    wordContainer.appendChild(tokenEl);

    const stepLabel =
      item.kind === "letter"
        ? `Spelling: ${item.display}`
        : `Speaking: ${item.display}`;

    publishStatus("speaking", stepLabel, item.display, index + 1);

    speakItem(item, activeRun, () => {
      if (!isPlaying || activeRun !== runToken) return;

      mainCardWrapper.classList.remove("speaking-active");

      if (item.gapAfterMs > 0) {
        const gapSec = (item.gapAfterMs / 1000).toFixed(0);
        publishStatus(
          "waiting",
          `Pause ${gapSec}s after "${item.display}"`,
          item.display,
          index + 1
        );

        gapTimeoutId = setTimeout(() => {
          gapTimeoutId = null;
          playStep(index + 1, activeRun);
        }, item.gapAfterMs);
      } else {
        playStep(index + 1, activeRun);
      }
    });
  }

  /**
   * Speak a word, phrase, or single letter and invoke onEnd only after utterance.onend.
   */
  function speakItem(item, activeRun, onEnd) {
    mainCardWrapper.classList.add("speaking-active");

    if (!("speechSynthesis" in window)) {
      safetyTimeoutId = setTimeout(() => {
        safetyTimeoutId = null;
        if (activeRun === runToken) onEnd();
      }, 600);
      return;
    }

    try {
      const utterance = new SpeechSynthesisUtterance(item.speak);
      activeUtterance = utterance;

      if (preferredVoice) {
        utterance.voice = preferredVoice;
      }
      utterance.rate = item.kind === "letter" ? 0.9 : 0.95;
      utterance.pitch = 1.0;
      utterance.volume = 1.0;

      let completed = false;
      const finish = () => {
        if (completed) return;
        completed = true;
        activeUtterance = null;
        if (safetyTimeoutId) {
          clearTimeout(safetyTimeoutId);
          safetyTimeoutId = null;
        }
        if (activeRun === runToken) {
          onEnd();
        }
      };

      utterance.onend = finish;
      utterance.onerror = (event) => {
        if (event.error === "not-allowed" && !audioUnlocked) {
          enableAudioText.textContent = "Tap to Enable Audio";
        }
        finish();
      };

      const maxDurationMs = item.kind === "phrase" ? 6000 : 3500;
      safetyTimeoutId = setTimeout(finish, maxDurationMs);

      window.speechSynthesis.speak(utterance);
    } catch (err) {
      console.error("Speech synthesis error:", err);
      safetyTimeoutId = setTimeout(() => {
        safetyTimeoutId = null;
        if (activeRun === runToken) onEnd();
      }, 600);
    }
  }

  /**
   * Update Controller screen live status UI.
   */
  function updateControllerStatusUI(state) {
    if (!state) return;
    const { status, label, currentItem, index, total } = state;

    ctrlStepProgress.textContent = `${index ?? 0} / ${total ?? SEQUENCE.length}`;
    ctrlCurrentWord.textContent = currentItem || "—";
    ctrlStatusText.textContent = label || "Display Idle (Blank)";

    if (status === "prestart") {
      ctrlStatusDot.className = "w-2.5 h-2.5 rounded-full bg-amber-400 animate-ping";
    } else if (status === "speaking") {
      ctrlStatusDot.className = "w-2.5 h-2.5 rounded-full bg-sky-400 animate-ping";
    } else if (status === "waiting") {
      ctrlStatusDot.className = "w-2.5 h-2.5 rounded-full bg-indigo-400";
    } else if (status === "completed") {
      ctrlStatusDot.className = "w-2.5 h-2.5 rounded-full bg-emerald-400";
    } else {
      ctrlStatusDot.className = "w-2.5 h-2.5 rounded-full bg-slate-500";
    }
  }

  // Fallback listeners (cross-tab without WS)
  if (channel) {
    channel.onmessage = (event) => handleFallbackMessage(event.data);
  }
  window.addEventListener("storage", (event) => {
    if (event.key !== STORAGE_MSG_KEY || !event.newValue) return;
    try {
      handleFallbackMessage(JSON.parse(event.newValue));
    } catch {
      // ignore
    }
  });

  // Display Event Listeners
  enableAudioBtn.addEventListener("click", unlockAudio);
  toggleQrBtn.addEventListener("click", () => {
    qrPanel.classList.toggle("hidden");
  });

  // Controller Event Listeners
  ctrlStartBtn.addEventListener("click", () => {
    const sentViaWs = sendWsMessage({ type: "START" });
    sendFallbackSync("START");
    updateControllerStatusUI({
      status: "prestart",
      label: sentViaWs ? "Sent START (Waiting 5s...)" : "Waiting 5s...",
      currentItem: "Pre-start delay",
      index: 0,
      total: SEQUENCE.length,
    });
  });

  ctrlStopBtn.addEventListener("click", () => {
    sendWsMessage({ type: "STOP" });
    sendFallbackSync("STOP");
    updateControllerStatusUI({
      status: "idle",
      label: "Display Idle (Blank)",
      currentItem: "—",
      index: 0,
      total: SEQUENCE.length,
    });
  });

  // Mode Switcher Listeners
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

  // Initialize
  applyMode(currentMode, false);
  loadNetworkInfo();
  connectWebSocket();
})();
