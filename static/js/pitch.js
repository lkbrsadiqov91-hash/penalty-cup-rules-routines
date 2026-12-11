window.createPitchStage = function (containerEl, badgeText = "") {
  const ZONES = {
    "top-left": { tx: 196, ty: 64, cx: 226, cy: 126, gkGoal: "translate(86px, -4px) rotate(26deg)", gkSave: "translate(-88px, -18px) rotate(-28deg)" },
    "bottom-left": { tx: 204, ty: 112, cx: 232, cy: 170, gkGoal: "translate(82px, 4px) rotate(22deg)", gkSave: "translate(-82px, -2px) rotate(-22deg)" },
    "center": { tx: 300, ty: 60, cx: 300, cy: 125, gkGoal: "translate(78px, 6px) rotate(20deg)", gkSave: "translate(0px, -22px) rotate(0deg)" },
    "top-right": { tx: 404, ty: 64, cx: 374, cy: 126, gkGoal: "translate(-86px, -4px) rotate(-26deg)", gkSave: "translate(88px, -18px) rotate(28deg)" },
    "bottom-right": { tx: 396, ty: 112, cx: 368, cy: 170, gkGoal: "translate(-82px, 4px) rotate(-22deg)", gkSave: "translate(82px, -2px) rotate(22deg)" },
  };

  let selectedZone = "top-right";

  containerEl.innerHTML = `
    <div class="pitch-stage">
      <div class="pitch-banner">
        <div class="row-wrap" style="gap:6px;">
          <span class="badge badge-gold pitch-badge">${badgeText}</span>
          <span class="badge badge-streak hidden pitch-streak">🔥 2x</span>
        </div>
        <span class="badge badge-blue pitch-status">${window.t("readyPitch")}</span>
      </div>

      <svg class="pitch-svg" viewBox="0 0 600 295" preserveAspectRatio="xMidYMid meet" aria-label="Animated stadium penalty pitch">
        <defs>
          <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#071324"/>
            <stop offset="100%" stop-color="#133154"/>
          </linearGradient>
          <pattern id="netPattern" width="11" height="11" patternUnits="userSpaceOnUse">
            <path d="M 11 0 L 0 0 0 11" fill="none" stroke="rgba(255,255,255,0.24)" stroke-width="1"/>
          </pattern>
        </defs>

        <!-- Stadium Night Sky & Crowd -->
        <rect x="0" y="0" width="600" height="132" fill="url(#skyGrad)"/>
        <path d="M0 132 L0 94 Q150 78 300 84 Q450 78 600 94 L600 132 Z" fill="#0d2038"/>
        <g opacity="0.65">
          <circle cx="45" cy="108" r="4" fill="#fbbf24"/><circle cx="64" cy="112" r="4" fill="#38bdf8"/>
          <circle cx="85" cy="105" r="4" fill="#22c55e"/><circle cx="110" cy="110" r="4" fill="#f472b6"/>
          <circle cx="135" cy="104" r="4" fill="#fde047"/><circle cx="465" cy="106" r="4" fill="#38bdf8"/>
          <circle cx="490" cy="111" r="4" fill="#fbbf24"/><circle cx="515" cy="104" r="4" fill="#22c55e"/>
          <circle cx="540" cy="110" r="4" fill="#f87171"/><circle cx="562" cy="107" r="4" fill="#fde047"/>
        </g>

        <!-- Floodlights -->
        <circle cx="82" cy="24" r="22" fill="rgba(254,240,138,0.18)"/>
        <circle cx="82" cy="24" r="8" fill="#fef08a"/>
        <circle cx="518" cy="24" r="22" fill="rgba(254,240,138,0.18)"/>
        <circle cx="518" cy="24" r="8" fill="#fef08a"/>

        <!-- Mowed Turf Stripes -->
        <rect x="0" y="132" width="600" height="163" fill="#0c5934"/>
        <polygon points="0,168 600,168 600,204 0,204" fill="#127042" opacity="0.8"/>
        <polygon points="0,236 600,236 600,274 0,274" fill="#127042" opacity="0.8"/>

        <!-- Penalty Box Chalk Lines -->
        <polygon points="100,132 500,132 565,274 35,274" fill="none" stroke="rgba(255,255,255,0.6)" stroke-width="2.5"/>
        <path d="M 238 274 Q 300 244 362 274" fill="none" stroke="rgba(255,255,255,0.55)" stroke-width="2.5"/>
        <circle cx="300" cy="246" r="4.5" fill="#ffffff"/>

        <!-- Goal Frame & Net -->
        <g class="net-group">
          <polygon points="172,134 185,46 415,46 428,134" fill="url(#netPattern)" stroke="rgba(255,255,255,0.28)" stroke-width="1"/>
          <path d="M170 135 L170 42 L430 42 L430 135" fill="none" stroke="#f8fafc" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/>
        </g>

        <!-- Clickable Interactive Aim Zones inside Goal -->
        <g class="aim-zones-group">
          <circle class="aim-zone-dot" data-zone="top-left" cx="196" cy="64" r="13"/>
          <circle class="aim-zone-dot" data-zone="bottom-left" cx="204" cy="112" r="13"/>
          <circle class="aim-zone-dot" data-zone="center" cx="300" cy="60" r="13"/>
          <circle class="aim-zone-dot active" data-zone="top-right" cx="404" cy="64" r="13"/>
          <circle class="aim-zone-dot" data-zone="bottom-right" cx="396" cy="112" r="13"/>
        </g>

        <!-- Aim Target Reticle -->
        <g class="aim-reticle" opacity="0.9">
          <circle cx="404" cy="64" r="15" fill="none" stroke="#fde047" stroke-width="2.5" stroke-dasharray="5 3"/>
          <circle cx="404" cy="64" r="3.5" fill="#fde047"/>
        </g>

        <!-- Goalkeeper -->
        <g class="gk-group">
          <ellipse cx="300" cy="142" rx="22" ry="5" fill="rgba(0,0,0,0.38)"/>
          <rect x="289" y="114" width="8" height="24" rx="3" fill="#0f172a"/>
          <rect x="303" y="114" width="8" height="24" rx="3" fill="#0f172a"/>
          <rect x="283" y="84" width="34" height="32" rx="7" fill="#f97316"/>
          <line x1="283" y1="92" x2="262" y2="100" stroke="#f97316" stroke-width="7.5" stroke-linecap="round"/>
          <line x1="317" y1="92" x2="338" y2="100" stroke="#f97316" stroke-width="7.5" stroke-linecap="round"/>
          <circle cx="260" cy="101" r="6.5" fill="#fde047"/>
          <circle cx="340" cy="101" r="6.5" fill="#fde047"/>
          <circle cx="300" cy="71" r="12" fill="#fed7aa"/>
          <path d="M289 68 Q300 57 311 68" fill="#1e293b"/>
        </g>

        <!-- Ball Shadow & Football -->
        <ellipse class="ball-shadow" cx="300" cy="257" rx="14" ry="4.5" fill="rgba(0,0,0,0.42)"/>
        <g class="ball-group">
          <circle cx="0" cy="0" r="15" fill="#ffffff" stroke="#0f172a" stroke-width="2"/>
          <polygon points="0,-8 7,-3 4,5 -4,5 -7,-3" fill="#0f172a"/>
          <line x1="0" y1="-8" x2="0" y2="-15" stroke="#0f172a" stroke-width="1.5"/>
          <line x1="7" y1="-3" x2="14" y2="-5" stroke="#0f172a" stroke-width="1.5"/>
          <line x1="-7" y1="-3" x2="-14" y2="-5" stroke="#0f172a" stroke-width="1.5"/>
        </g>
      </svg>

      <canvas class="pitch-fx-canvas" width="600" height="295"></canvas>

      <div class="pitch-outcome-overlay">
        <h3 class="outcome-title"></h3>
        <div class="outcome-sub"></div>
      </div>
    </div>

    <div class="aim-bar">
      <span class="aim-bar-label">${window.t("aimPrompt")}</span>
      <div class="aim-pills">
        <button type="button" class="aim-pill" data-zone="top-left">${window.t("aimTopLeft")}</button>
        <button type="button" class="aim-pill" data-zone="bottom-left">${window.t("aimBottomLeft")}</button>
        <button type="button" class="aim-pill" data-zone="center">${window.t("aimCenter")}</button>
        <button type="button" class="aim-pill active" data-zone="top-right">${window.t("aimTopRight")}</button>
        <button type="button" class="aim-pill" data-zone="bottom-right">${window.t("aimBottomRight")}</button>
      </div>
    </div>
  `;

  const gk = containerEl.querySelector(".gk-group");
  const ball = containerEl.querySelector(".ball-group");
  const ballShadow = containerEl.querySelector(".ball-shadow");
  const net = containerEl.querySelector(".net-group");
  const reticle = containerEl.querySelector(".aim-reticle");
  const overlay = containerEl.querySelector(".pitch-outcome-overlay");
  const outTitle = containerEl.querySelector(".outcome-title");
  const outSub = containerEl.querySelector(".outcome-sub");
  const statusEl = containerEl.querySelector(".pitch-status");
  const badgeEl = containerEl.querySelector(".pitch-badge");
  const streakEl = containerEl.querySelector(".pitch-streak");
  const aimBarLabel = containerEl.querySelector(".aim-bar-label");
  const canvas = containerEl.querySelector(".pitch-fx-canvas");
  const ctx = canvas.getContext("2d");

  let animFrameId = null;
  let lastOutcome = null;
  let currentStreak = 0;
  let particles = [];

  function selectZone(zoneKey) {
    if (!ZONES[zoneKey]) return;
    selectedZone = zoneKey;
    const z = ZONES[zoneKey];
    reticle.innerHTML = `<circle cx="${z.tx}" cy="${z.ty}" r="15" fill="none" stroke="#fde047" stroke-width="2.5" stroke-dasharray="5 3"/><circle cx="${z.tx}" cy="${z.ty}" r="3.5" fill="#fde047"/>`;
    reticle.setAttribute("opacity", "0.95");
    containerEl.querySelectorAll(".aim-zone-dot").forEach((d) => {
      d.classList.toggle("active", d.dataset.zone === zoneKey);
    });
    containerEl.querySelectorAll(".aim-pill").forEach((p) => {
      p.classList.toggle("active", p.dataset.zone === zoneKey);
    });
  }

  containerEl.querySelectorAll(".aim-zone-dot, .aim-pill").forEach((el) => {
    el.addEventListener("click", () => selectZone(el.dataset.zone));
  });

  function setBallTransform(x, y, scale, rotDeg) {
    ball.setAttribute("transform", `translate(${x.toFixed(1)}, ${y.toFixed(1)}) scale(${scale.toFixed(2)}) rotate(${rotDeg.toFixed(1)})`);
    ballShadow.setAttribute("cx", x.toFixed(1));
    ballShadow.setAttribute("cy", Math.min(265, y + 12 * scale).toFixed(1));
    ballShadow.setAttribute("rx", (14 * scale).toFixed(1));
  }

  function clearFx() {
    if (animFrameId) cancelAnimationFrame(animFrameId);
    animFrameId = null;
    particles = [];
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  function spawnParticles(originX, originY, isGoal) {
    const colors = isGoal
      ? ["#4ade80", "#fbbf24", "#38bdf8", "#f472b6", "#ffffff"]
      : ["#fb923c", "#fde047", "#ffffff"];
    const count = isGoal ? 68 : 22;
    particles = Array.from({ length: count }, () => {
      const angle = Math.random() * Math.PI * 2;
      const speed = (isGoal ? 2.5 : 1.5) + Math.random() * (isGoal ? 5.0 : 2.5);
      return {
        x: originX,
        y: originY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (isGoal ? 2.2 : 0.8),
        size: isGoal ? 3.5 + Math.random() * 4.5 : 2.5 + Math.random() * 2.5,
        color: colors[Math.floor(Math.random() * colors.length)],
        life: 1,
      };
    });
  }

  function renderStreakBadge() {
    if (currentStreak >= 2) {
      streakEl.textContent = window.t("streakBadge", { n: currentStreak });
      streakEl.classList.remove("hidden");
    } else {
      streakEl.classList.add("hidden");
    }
  }

  setBallTransform(300, 246, 1, 0);
  selectZone(selectedZone);

  return {
    setBadge(text) {
      badgeEl.textContent = text;
    },
    setStreak(n) {
      currentStreak = Number(n) || 0;
      renderStreakBadge();
    },
    setStatus(text) {
      statusEl.textContent = text;
    },
    refreshLanguage() {
      aimBarLabel.textContent = window.t("aimPrompt");
      const map = {
        "top-left": "aimTopLeft",
        "bottom-left": "aimBottomLeft",
        "center": "aimCenter",
        "top-right": "aimTopRight",
        "bottom-right": "aimBottomRight",
      };
      containerEl.querySelectorAll(".aim-pill").forEach((p) => {
        p.textContent = window.t(map[p.dataset.zone]);
      });
      renderStreakBadge();
      if (!lastOutcome) {
        statusEl.textContent = window.t("readyPitch");
      } else {
        outTitle.textContent = lastOutcome.isGoal ? window.t("goalHeadline") : window.t("saveHeadline");
        outSub.textContent = lastOutcome.isGoal ? window.t("goalSub") : window.t("saveSub");
        statusEl.textContent = lastOutcome.isGoal ? window.t("goalHeadline") : window.t("saveHeadline");
      }
    },
    reset() {
      clearFx();
      lastOutcome = null;
      gk.style.transform = "translate(0px, 0px) rotate(0deg)";
      net.classList.remove("ripple");
      overlay.classList.remove("visible");
      setBallTransform(300, 246, 1, 0);
      selectZone(selectedZone);
      statusEl.textContent = window.t("readyPitch");
    },
    animateShot(isGoal) {
      clearFx();
      lastOutcome = { isGoal };
      statusEl.textContent = window.t("aimingPitch");

      const pick = ZONES[selectedZone] || ZONES["top-right"];
      const endX = isGoal ? pick.tx : (300 + (pick.tx - 300) * 0.8);
      const endY = isGoal ? pick.ty : (126 + (pick.ty - 126) * 0.78);

      const startTime = performance.now();
      const windupMs = 170;
      const flightMs = 480;
      let kicked = false;
      let resolved = false;
      const trail = [];

      const step = (now) => {
        const elapsed = now - startTime;
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        if (elapsed < windupMs) {
          const p = elapsed / windupMs;
          setBallTransform(300, 246 + Math.sin(p * Math.PI) * 5, 1 + p * 0.05, 0);
        } else if (elapsed < windupMs + flightMs) {
          if (!kicked) {
            kicked = true;
            window.soundFX.playKick();
            reticle.setAttribute("opacity", "0");
            gk.style.transform = isGoal ? pick.gkGoal : pick.gkSave;
          }
          const t = Math.min(1, (elapsed - windupMs) / flightMs);
          const ease = 1 - Math.pow(1 - t, 2.2);
          const x = (1 - ease) * (1 - ease) * 300 + 2 * (1 - ease) * ease * pick.cx + ease * ease * endX;
          const y = (1 - ease) * (1 - ease) * 246 + 2 * (1 - ease) * ease * pick.cy + ease * ease * endY;
          const scale = 1 - ease * 0.36;
          setBallTransform(x, y, scale, ease * 520);

          trail.push({ x, y });
          if (trail.length > 12) trail.shift();
          for (let i = 0; i < trail.length; i++) {
            const alpha = (i + 1) / trail.length;
            ctx.beginPath();
            ctx.arc(trail[i].x, trail[i].y, 6 * alpha, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(255, 255, 255, ${alpha * 0.38})`;
            ctx.fill();
          }
        } else {
          if (!resolved) {
            resolved = true;
            spawnParticles(endX, endY, isGoal);
            if (isGoal) {
              net.classList.add("ripple");
              window.soundFX.playGoal();
            } else {
              setBallTransform(endX + (endX < 300 ? -24 : 24), endY + 34, 0.78, 120);
              window.soundFX.playSave();
            }
            outTitle.textContent = isGoal ? window.t("goalHeadline") : window.t("saveHeadline");
            outTitle.className = `outcome-title ${isGoal ? "goal" : "save"}`;
            outSub.textContent = isGoal ? window.t("goalSub") : window.t("saveSub");
            statusEl.textContent = isGoal ? window.t("goalHeadline") : window.t("saveHeadline");
            overlay.classList.add("visible");
          }

          let alive = false;
          for (const pt of particles) {
            if (pt.life <= 0) continue;
            alive = true;
            pt.x += pt.vx;
            pt.y += pt.vy;
            pt.vy += 0.14;
            pt.life -= 0.022;
            ctx.globalAlpha = Math.max(0, pt.life);
            ctx.fillStyle = pt.color;
            ctx.fillRect(pt.x, pt.y, pt.size, pt.size);
          }
          ctx.globalAlpha = 1;
          if (!alive) {
            animFrameId = null;
            return;
          }
        }

        animFrameId = requestAnimationFrame(step);
      };

      animFrameId = requestAnimationFrame(step);
    },
  };
};
