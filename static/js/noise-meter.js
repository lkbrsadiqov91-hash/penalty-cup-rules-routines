window.initNoiseMeter = function ({ onThresholdPersist }) {
  const micBtn = document.getElementById("noiseMicBtn");
  const statusPill = document.getElementById("noiseStatusPill");
  const meterFill = document.getElementById("noiseMeterFill");
  const thresholdMarker = document.getElementById("noiseThresholdMarker");
  const readoutEl = document.getElementById("noiseReadout");
  const thresholdRange = document.getElementById("noiseThresholdRange");
  const thresholdNumber = document.getElementById("noiseThresholdNumber");
  const simSlider = document.getElementById("noiseSimSlider");
  const alertModal = document.getElementById("noiseAlertModal");
  const alertTitle = document.getElementById("noiseAlertTitle");
  const alertSub = document.getElementById("noiseAlertSub");
  const dismissBtn = document.getElementById("noiseDismissBtn");

  let threshold = 65;
  let currentLevel = 0;
  let micActive = false;
  let stream = null;
  let audioCtx = null;
  let analyser = null;
  let rafId = null;
  let smoothed = 0;
  let alertDismissedUntil = 0;
  let holdUntil = 0;
  let holdTimer = null;
  let lastWhistleAt = 0;

  function refreshAlertTexts() {
    alertTitle.textContent = window.t("noiseAlertTitle");
    alertSub.textContent = window.t("noiseAlertSub", { threshold });
  }

  function updateThresholdUI(val) {
    const parsed = Number(val);
    threshold = Number.isFinite(parsed) ? Math.max(0, Math.min(100, Math.round(parsed))) : 65;
    thresholdRange.value = threshold;
    thresholdNumber.value = threshold;
    thresholdMarker.style.left = `${threshold}%`;
    const teacherThresh = document.getElementById("teacherThresholdInput");
    if (teacherThresh) teacherThresh.value = threshold;
    refreshAlertTexts();
    evaluateAlert();
  }

  async function saveThreshold(val) {
    updateThresholdUI(val);
    if (typeof onThresholdPersist === "function") {
      await onThresholdPersist(threshold);
    }
  }

  function evaluateAlert() {
    const now = Date.now();
    if (currentLevel > threshold) {
      // Anti-flicker hold (~2.5s) while noise spikes above threshold
      holdUntil = now + 2500;
      if (now > alertDismissedUntil) {
        if (alertModal.classList.contains("hidden") && now - lastWhistleAt > 2500) {
          window.soundFX.playWhistleAlert();
          lastWhistleAt = now;
        }
        refreshAlertTexts();
        alertModal.classList.remove("hidden");
      }
      if (!holdTimer) {
        holdTimer = setTimeout(() => {
          holdTimer = null;
          evaluateAlert();
        }, 2550);
      }
    } else if (now >= holdUntil) {
      // Automatically dismiss once noise drops below threshold after hold
      alertModal.classList.add("hidden");
    } else if (!holdTimer) {
      holdTimer = setTimeout(() => {
        holdTimer = null;
        evaluateAlert();
      }, Math.max(50, holdUntil - now + 20));
    }
  }

  function renderLevel(pct) {
    currentLevel = Math.max(0, Math.min(100, Math.round(pct)));
    meterFill.style.width = `${currentLevel}%`;
    readoutEl.textContent = `${currentLevel}%`;
    if (currentLevel > threshold) {
      readoutEl.style.color = "#fca5a5";
    } else if (currentLevel > threshold * 0.8) {
      readoutEl.style.color = "#fde047";
    } else {
      readoutEl.style.color = "#86efac";
    }
    evaluateAlert();
  }

  function stopMic() {
    micActive = false;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = null;
    if (stream) {
      stream.getTracks().forEach((tr) => tr.stop());
      stream = null;
    }
    if (audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
    }
    analyser = null;
    micBtn.textContent = `🎙️ ${window.t("noiseStartMic")}`;
    statusPill.textContent = window.t("noiseIdle");
    statusPill.className = "noise-status-pill";
    renderLevel(Number(simSlider.value) || 0);
  }

  async function startMic() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      statusPill.textContent = window.t("noiseUnsupported");
      statusPill.className = "noise-status-pill blocked";
      return;
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: true },
      });
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AudioCtx();
      const source = audioCtx.createMediaStreamSource(stream);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);

      micActive = true;
      micBtn.textContent = `⏹️ ${window.t("noiseStopMic")}`;
      statusPill.textContent = window.t("noiseListening");
      statusPill.className = "noise-status-pill listening";

      const dataArray = new Uint8Array(analyser.fftSize);
      const tick = () => {
        if (!micActive || !analyser) return;
        analyser.getByteTimeDomainData(dataArray);
        let sumSq = 0;
        for (let i = 0; i < dataArray.length; i++) {
          const norm = (dataArray[i] - 128) / 128;
          sumSq += norm * norm;
        }
        const rms = Math.sqrt(sumSq / dataArray.length);
        const rawPct = Math.min(100, rms * 240);
        smoothed = smoothed * 0.72 + rawPct * 0.28;
        const simFloor = Number(simSlider.value) || 0;
        renderLevel(Math.max(smoothed, simFloor));
        rafId = requestAnimationFrame(tick);
      };
      tick();
    } catch (_err) {
      micActive = false;
      statusPill.textContent = window.t("noiseBlocked");
      statusPill.className = "noise-status-pill blocked";
      micBtn.textContent = `🎙️ ${window.t("noiseStartMic")}`;
    }
  }

  micBtn.addEventListener("click", () => {
    if (micActive) stopMic();
    else startMic();
  });

  thresholdRange.addEventListener("input", (e) => updateThresholdUI(e.target.value));
  thresholdRange.addEventListener("change", (e) => saveThreshold(e.target.value));
  thresholdNumber.addEventListener("change", (e) => saveThreshold(e.target.value));

  simSlider.addEventListener("input", (e) => {
    renderLevel(Number(e.target.value) || 0);
  });

  dismissBtn.addEventListener("click", () => {
    alertDismissedUntil = Date.now() + 4000;
    holdUntil = 0;
    alertModal.classList.add("hidden");
  });

  return {
    setThresholdFromServer(val) {
      updateThresholdUI(val);
    },
    saveThreshold,
    refreshLabels() {
      micBtn.textContent = micActive
        ? `⏹️ ${window.t("noiseStopMic")}`
        : `🎙️ ${window.t("noiseStartMic")}`;
      if (micActive) {
        statusPill.textContent = window.t("noiseListening");
      } else if (!statusPill.classList.contains("blocked")) {
        statusPill.textContent = window.t("noiseIdle");
      }
      refreshAlertTexts();
    },
  };
};
