window.initNoiseMeter = function ({ onThresholdPersist }) {
  const micBtn = document.getElementById("noiseMicBtn");
  const deviceSelect = document.getElementById("noiseDeviceSelect");
  const statusPill = document.getElementById("noiseStatusPill");
  const meterFill = document.getElementById("noiseMeterFill");
  const thresholdMarker = document.getElementById("noiseThresholdMarker");
  const readoutEl = document.getElementById("noiseReadout");
  const rawRmsEl = document.getElementById("noiseRawRms");
  const thresholdRange = document.getElementById("noiseThresholdRange");
  const thresholdNumber = document.getElementById("noiseThresholdNumber");
  const simSlider = document.getElementById("noiseSimSlider");
  const alertModal = document.getElementById("noiseAlertModal");
  const alertTitle = document.getElementById("noiseAlertTitle");
  const alertSub = document.getElementById("noiseAlertSub");
  const dismissBtn = document.getElementById("noiseDismissBtn");

  let threshold = 65;
  let currentLevel = 0;
  let currentRms = 0;
  let micActive = false;
  let micStatusKey = "noiseIdle";
  let micStatusClass = "noise-status-pill";
  let selectedDeviceId = "";
  let stream = null;
  let audioCtx = null;
  let sourceNode = null;
  let analyser = null;
  let rafId = null;
  let smoothed = 0;
  let silentSince = 0;
  let alertDismissedUntil = 0;
  let holdUntil = 0;
  let holdTimer = null;
  let lastWhistleAt = 0;

  function setStatus(key, cls = "noise-status-pill") {
    micStatusKey = key;
    micStatusClass = cls;
    statusPill.textContent = window.t(key);
    statusPill.className = cls;
  }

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
      alertModal.classList.add("hidden");
    } else if (!holdTimer) {
      holdTimer = setTimeout(() => {
        holdTimer = null;
        evaluateAlert();
      }, Math.max(50, holdUntil - now + 20));
    }
  }

  function renderLevel(pct, rmsVal = 0) {
    currentLevel = Math.max(0, Math.min(100, Math.round(pct)));
    currentRms = rmsVal;
    meterFill.style.width = `${currentLevel}%`;
    readoutEl.textContent = `${currentLevel}%`;
    rawRmsEl.textContent = `RMS ${currentRms.toFixed(3)}`;

    if (currentLevel > threshold) {
      readoutEl.style.color = "#fca5a5";
    } else if (currentLevel > threshold * 0.8) {
      readoutEl.style.color = "#fde047";
    } else {
      readoutEl.style.color = "#86efac";
    }
    evaluateAlert();
  }

  function mapRmsToPercent(rms) {
    if (rms < 0.002) return 0;
    // Maps normal speech (~0.02-0.08 RMS -> ~26%-57%) and loud speech/shouting (~0.11-0.25+ -> ~68%-100%)
    return Math.min(100, Math.pow(rms / 0.22, 0.56) * 100);
  }

  async function refreshAudioDevices() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const inputs = devices.filter((d) => d.kind === "audioinput");
      if (inputs.length > 1) {
        const prev = selectedDeviceId || deviceSelect.value;
        deviceSelect.innerHTML = "";
        inputs.forEach((dev, idx) => {
          const opt = document.createElement("option");
          opt.value = dev.deviceId;
          opt.textContent = dev.label || `${window.t("noiseDefaultMic")} #${idx + 1}`;
          deviceSelect.appendChild(opt);
        });
        if (prev && inputs.some((d) => d.deviceId === prev)) {
          deviceSelect.value = prev;
        }
        deviceSelect.classList.remove("hidden");
      } else {
        deviceSelect.classList.add("hidden");
      }
    } catch (_err) {
      deviceSelect.classList.add("hidden");
    }
  }

  function stopMic() {
    micActive = false;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = null;
    if (sourceNode) {
      try { sourceNode.disconnect(); } catch (_e) {}
      sourceNode = null;
    }
    if (stream) {
      stream.getTracks().forEach((tr) => tr.stop());
      stream = null;
    }
    if (audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
    }
    analyser = null;
    smoothed = 0;
    silentSince = 0;
    micBtn.textContent = `🎙️ ${window.t("noiseStartMic")}`;
    setStatus("noiseIdle", "noise-status-pill");
    renderLevel(Number(simSlider.value) || 0, 0);
  }

  async function requestMicStream(deviceId) {
    const rawConstraints = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    };
    if (deviceId) rawConstraints.deviceId = { exact: deviceId };

    try {
      return await navigator.mediaDevices.getUserMedia({ audio: rawConstraints });
    } catch (err) {
      if (err && (err.name === "NotAllowedError" || err.name === "PermissionDeniedError")) {
        throw err;
      }
      // Clean fallback if raw constraints aren't supported on this device/browser
      const fallbackAudio = deviceId ? { deviceId: { exact: deviceId } } : true;
      return await navigator.mediaDevices.getUserMedia({ audio: fallbackAudio });
    }
  }

  async function startMic() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setStatus("noiseUnsupported", "noise-status-pill blocked");
      return;
    }

    stopMic();
    try {
      stream = await requestMicStream(selectedDeviceId);
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AudioCtx();
      if (audioCtx.state === "suspended") {
        await audioCtx.resume();
      } else {
        await audioCtx.resume().catch(() => {});
      }

      sourceNode = audioCtx.createMediaStreamSource(stream);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.25;
      sourceNode.connect(analyser);

      // Update device picker labels once permission is granted
      const trackSettings = stream.getAudioTracks()[0]?.getSettings?.();
      if (trackSettings && trackSettings.deviceId) {
        selectedDeviceId = trackSettings.deviceId;
      }
      await refreshAudioDevices();

      micActive = true;
      silentSince = 0;
      micBtn.textContent = `⏹️ ${window.t("noiseStopMic")}`;
      setStatus("noiseListening", "noise-status-pill listening");

      const useFloat = typeof analyser.getFloatTimeDomainData === "function";
      const floatData = useFloat ? new Float32Array(analyser.fftSize) : null;
      const byteData = useFloat ? null : new Uint8Array(analyser.fftSize);

      const tick = () => {
        if (!micActive || !analyser) return;

        if (audioCtx && audioCtx.state === "suspended") {
          audioCtx.resume().catch(() => {});
        }

        let sumSq = 0;
        if (useFloat) {
          analyser.getFloatTimeDomainData(floatData);
          for (let i = 0; i < floatData.length; i++) {
            const s = floatData[i];
            sumSq += s * s;
          }
          var rms = Math.sqrt(sumSq / floatData.length);
        } else {
          analyser.getByteTimeDomainData(byteData);
          for (let i = 0; i < byteData.length; i++) {
            const norm = (byteData[i] - 128) / 128;
            sumSq += norm * norm;
          }
          var rms = Math.sqrt(sumSq / byteData.length);
        }

        // Detect flat-zero muted stream vs active audio
        const now = Date.now();
        if (rms < 0.0001) {
          if (!silentSince) silentSince = now;
          if (now - silentSince > 2500 && micStatusKey !== "noiseSilent") {
            setStatus("noiseSilent", "noise-status-pill blocked");
          }
        } else {
          silentSince = 0;
          if (micStatusKey !== "noiseListening") {
            setStatus("noiseListening", "noise-status-pill listening");
          }
        }

        const targetPct = mapRmsToPercent(rms);
        // Fast attack so sudden shouts trigger immediately, smooth decay
        smoothed =
          targetPct > smoothed
            ? smoothed * 0.4 + targetPct * 0.6
            : smoothed * 0.78 + targetPct * 0.22;

        const simFloor = Number(simSlider.value) || 0;
        renderLevel(Math.max(smoothed, simFloor), rms);
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    } catch (err) {
      micActive = false;
      micBtn.textContent = `🎙️ ${window.t("noiseStartMic")}`;
      if (err && (err.name === "NotAllowedError" || err.name === "PermissionDeniedError")) {
        setStatus("noiseBlocked", "noise-status-pill blocked");
      } else {
        setStatus("noiseError", "noise-status-pill blocked");
      }
    }
  }

  micBtn.addEventListener("click", () => {
    if (micActive) stopMic();
    else startMic();
  });

  deviceSelect.addEventListener("change", () => {
    selectedDeviceId = deviceSelect.value;
    if (micActive) startMic();
  });

  if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
    navigator.mediaDevices.addEventListener("devicechange", refreshAudioDevices);
  }
  refreshAudioDevices();

  thresholdRange.addEventListener("input", (e) => updateThresholdUI(e.target.value));
  thresholdRange.addEventListener("change", (e) => saveThreshold(e.target.value));
  thresholdNumber.addEventListener("change", (e) => saveThreshold(e.target.value));

  simSlider.addEventListener("input", (e) => {
    renderLevel(Number(e.target.value) || 0, currentRms);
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
      setStatus(micStatusKey, micStatusClass);
      refreshAlertTexts();
    },
  };
};
