window.createArenaStage = function (containerEl, badgeText = "") {
  const ZONE_ORDER = ["kindness", "listening", "prepared", "respect", "teamwork"];
  const ZONES = {
    "kindness":  { tx: 152, ty: 84, cx: 215, cy: 138, icon: "💛" },
    "listening": { tx: 226, ty: 84, cx: 256, cy: 126, icon: "👂" },
    "prepared":  { tx: 300, ty: 84, cx: 300, cy: 120, icon: "🎒" },
    "respect":   { tx: 374, ty: 84, cx: 344, cy: 126, icon: "🤝" },
    "teamwork":  { tx: 448, ty: 84, cx: 385, cy: 138, icon: "🌟" },
  };

  let selectedZone = "kindness";
  let litZones = [];

  containerEl.innerHTML = `
    <div class="arena-stage">
      <div class="arena-banner">
        <div class="row-wrap" style="gap:6px;">
          <span class="badge badge-gold arena-badge">${badgeText}</span>
          <span class="badge badge-stars arena-stars-count">⭐ 0 / 5</span>
          <span class="badge badge-streak hidden arena-streak">🔥 2x</span>
        </div>
        <span class="badge badge-blue arena-status">${window.t("readyArena")}</span>
      </div>

      <svg class="arena-svg" viewBox="0 0 600 300" preserveAspectRatio="xMidYMid meet" aria-label="Class Quest Rules and Routines Arena">
        <defs>
          <linearGradient id="wallGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#0d233a"/>
            <stop offset="100%" stop-color="#143a59"/>
          </linearGradient>
          <linearGradient id="floorGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#0f4c4c"/>
            <stop offset="100%" stop-color="#0b363a"/>
          </linearGradient>
          <linearGradient id="shieldGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#38bdf8"/>
            <stop offset="100%" stop-color="#0284c7"/>
          </linearGradient>
        </defs>

        <!-- Classroom Wall & Floor -->
        <rect x="0" y="0" width="600" height="175" fill="url(#wallGrad)"/>
        <rect x="0" y="175" width="600" height="125" fill="url(#floorGrad)"/>
        <line x1="0" y1="175" x2="600" y2="175" stroke="rgba(255,255,255,0.22)" stroke-width="2"/>

        <!-- Classroom Bunting Flags -->
        <path d="M 20 12 Q 300 34 580 12" fill="none" stroke="rgba(255,255,255,0.25)" stroke-width="1.5"/>
        <polygon points="70,17 86,19 78,34" fill="#fbbf24" opacity="0.85"/>
        <polygon points="145,22 161,23 153,38" fill="#22c55e" opacity="0.85"/>
        <polygon points="220,25 236,26 228,41" fill="#38bdf8" opacity="0.85"/>
        <polygon points="364,26 380,25 372,41" fill="#f472b6" opacity="0.85"/>
        <polygon points="439,23 455,22 447,38" fill="#fbbf24" opacity="0.85"/>
        <polygon points="514,19 530,17 522,34" fill="#22c55e" opacity="0.85"/>

        <!-- Left Bookshelf & Blue Homework Tray -->
        <rect x="18" y="82" width="64" height="93" rx="6" fill="#1e3a5f" stroke="rgba(255,255,255,0.16)"/>
        <line x1="22" y1="114" x2="78" y2="114" stroke="#64748b" stroke-width="3"/>
        <line x1="22" y1="145" x2="78" y2="145" stroke="#64748b" stroke-width="3"/>
        <rect x="25" y="92" width="10" height="20" rx="2" fill="#38bdf8"/>
        <rect x="37" y="94" width="9" height="18" rx="2" fill="#fbbf24"/>
        <rect x="48" y="90" width="11" height="22" rx="2" fill="#22c55e"/>
        <rect x="28" y="129" width="44" height="14" rx="4" fill="#0284c7" stroke="#7dd3fc" stroke-width="1.5"/>
        <rect x="34" y="124" width="32" height="6" rx="1" fill="#f8fafc"/>

        <!-- Right Sunlit Classroom Window -->
        <rect x="518" y="76" width="64" height="76" rx="8" fill="#1e3a5f" stroke="rgba(255,255,255,0.22)" stroke-width="2"/>
        <rect x="524" y="82" width="24" height="30" rx="3" fill="#38bdf8" opacity="0.35"/>
        <rect x="552" y="82" width="24" height="30" rx="3" fill="#38bdf8" opacity="0.35"/>
        <rect x="524" y="116" width="24" height="30" rx="3" fill="#fbbf24" opacity="0.28"/>
        <rect x="552" y="116" width="24" height="30" rx="3" fill="#fbbf24" opacity="0.28"/>

        <!-- Center Classroom Smartboard / Arena Board -->
        <rect x="110" y="34" width="380" height="130" rx="14" fill="#0c2d2e" stroke="#fbbf24" stroke-width="3.5"/>
        <rect x="118" y="42" width="364" height="114" rx="10" fill="#103b39" stroke="rgba(255,255,255,0.14)"/>
        <text x="300" y="144" text-anchor="middle" fill="rgba(255,255,255,0.52)" font-size="10.5" font-weight="700" font-family="Plus Jakarta Sans, sans-serif">
          BE KIND  •  BE SAFE  •  DO YOUR BEST
        </text>

        <!-- Arena Floor Ring -->
        <ellipse cx="300" cy="242" rx="158" ry="34" fill="rgba(34, 197, 94, 0.14)" stroke="rgba(251, 191, 36, 0.45)" stroke-width="2" stroke-dasharray="8 5"/>

        <!-- Inclusive Gender-Neutral Mascots (Nova & Atlas) -->
        <g class="mascot-left">
          <ellipse cx="86" cy="246" rx="26" ry="7" fill="rgba(0,0,0,0.32)"/>
          <rect x="66" y="196" width="40" height="44" rx="16" fill="#0ea5e9" stroke="#e0f2fe" stroke-width="2"/>
          <circle cx="86" cy="184" r="18" fill="#fde68a" stroke="#f59e0b" stroke-width="2"/>
          <circle cx="80" cy="182" r="2.6" fill="#0f172a"/>
          <circle cx="92" cy="182" r="2.6" fill="#0f172a"/>
          <path d="M 80 189 Q 86 194 92 189" fill="none" stroke="#0f172a" stroke-width="2" stroke-linecap="round"/>
          <circle cx="86" cy="216" r="7" fill="#fbbf24"/>
        </g>

        <g class="mascot-right">
          <ellipse cx="514" cy="246" rx="26" ry="7" fill="rgba(0,0,0,0.32)"/>
          <rect x="494" y="196" width="40" height="44" rx="16" fill="#10b981" stroke="#d1fae5" stroke-width="2"/>
          <circle cx="514" cy="184" r="18" fill="#fed7aa" stroke="#ea580c" stroke-width="2"/>
          <circle cx="508" cy="182" r="4" fill="none" stroke="#0f172a" stroke-width="1.8"/>
          <circle cx="520" cy="182" r="4" fill="none" stroke="#0f172a" stroke-width="1.8"/>
          <line x1="512" y1="182" x2="516" y2="182" stroke="#0f172a" stroke-width="1.8"/>
          <path d="M 508 190 Q 514 195 520 190" fill="none" stroke="#0f172a" stroke-width="2" stroke-linecap="round"/>
          <rect x="507" y="210" width="14" height="12" rx="2" fill="#fde047"/>
        </g>

        <!-- 5 Interactive Quest Focus Crystal Slots -->
        <g class="quest-nodes-group">
          ${ZONE_ORDER.map((zk) => {
            const z = ZONES[zk];
            return `
              <g class="crystal-node" data-zone="${zk}">
                <circle class="crystal-halo" cx="${z.tx}" cy="${z.ty}" r="24" fill="rgba(251,191,36,0.22)" opacity="0"/>
                <circle class="aim-zone-dot" data-zone="${zk}" cx="${z.tx}" cy="${z.ty}" r="19"/>
                <text class="crystal-icon" x="${z.tx}" y="${z.ty + 6}" text-anchor="middle" font-size="16" pointer-events="none">${z.icon}</text>
                <text class="crystal-star" x="${z.tx}" y="${z.ty + 7}" text-anchor="middle" font-size="22" opacity="0" pointer-events="none">⭐</text>
              </g>
            `;
          }).join("")}
        </g>

        <!-- Target Reticle -->
        <g class="aim-reticle" opacity="0.95">
          <circle cx="152" cy="84" r="24" fill="none" stroke="#fde047" stroke-width="2.5" stroke-dasharray="5 3"/>
        </g>

        <!-- Protective Shield Block (animates on incorrect answer) -->
        <g class="shield-group">
          <path d="M 300 66 L 332 78 L 328 112 Q 324 132 300 142 Q 276 132 272 112 L 268 78 Z"
                fill="url(#shieldGrad)" stroke="#e0f2fe" stroke-width="3" opacity="0.94"/>
          <text x="300" y="109" text-anchor="middle" fill="#ffffff" font-size="22" font-weight="800">🛡️</text>
        </g>

        <!-- Quest Star Orb -->
        <ellipse class="orb-shadow" cx="300" cy="258" rx="15" ry="5" fill="rgba(0,0,0,0.4)"/>
        <g class="orb-group">
          <circle cx="0" cy="0" r="16" fill="#fbbf24" stroke="#ffffff" stroke-width="2.5"/>
          <polygon points="0,-10 3,-3 10,-3 4,2 6,9 0,5 -6,9 -4,2 -10,-3 -3,-3" fill="#0f172a"/>
        </g>
      </svg>

      <canvas class="arena-fx-canvas" width="600" height="300"></canvas>

      <div class="arena-outcome-overlay">
        <h3 class="outcome-title"></h3>
        <div class="outcome-sub"></div>
      </div>
    </div>

    <div class="aim-bar">
      <span class="aim-bar-label">${window.t("aimPrompt")}</span>
      <div class="aim-pills">
        <button type="button" class="aim-pill active" data-zone="kindness">${window.t("zoneKindness")}</button>
        <button type="button" class="aim-pill" data-zone="listening">${window.t("zoneListening")}</button>
        <button type="button" class="aim-pill" data-zone="prepared">${window.t("zonePrepared")}</button>
        <button type="button" class="aim-pill" data-zone="respect">${window.t("zoneRespect")}</button>
        <button type="button" class="aim-pill" data-zone="teamwork">${window.t("zoneTeamwork")}</button>
      </div>
    </div>
  `;

  const mascotLeft = containerEl.querySelector(".mascot-left");
  const mascotRight = containerEl.querySelector(".mascot-right");
  const shield = containerEl.querySelector(".shield-group");
  const orb = containerEl.querySelector(".orb-group");
  const orbShadow = containerEl.querySelector(".orb-shadow");
  const reticle = containerEl.querySelector(".aim-reticle");
  const overlay = containerEl.querySelector(".arena-outcome-overlay");
  const outTitle = containerEl.querySelector(".outcome-title");
  const outSub = containerEl.querySelector(".outcome-sub");
  const statusEl = containerEl.querySelector(".arena-status");
  const badgeEl = containerEl.querySelector(".arena-badge");
  const starsCountEl = containerEl.querySelector(".arena-stars-count");
  const streakEl = containerEl.querySelector(".arena-streak");
  const aimBarLabel = containerEl.querySelector(".aim-bar-label");
  const canvas = containerEl.querySelector(".arena-fx-canvas");
  const ctx = canvas.getContext("2d");

  let animFrameId = null;
  let lastOutcome = null;
  let currentStreak = 0;
  let particles = [];

  const labelKeyMap = {
    "kindness": "zoneKindness",
    "listening": "zoneListening",
    "prepared": "zonePrepared",
    "respect": "zoneRespect",
    "teamwork": "zoneTeamwork",
  };

  function renderCrystalStates() {
    starsCountEl.textContent = `⭐ ${litZones.length} / 5`;

    containerEl.querySelectorAll(".crystal-node").forEach((node) => {
      const zk = node.dataset.zone;
      const isLit = litZones.includes(zk);
      node.classList.toggle("lit", isLit);
      const halo = node.querySelector(".crystal-halo");
      const star = node.querySelector(".crystal-star");
      const icon = node.querySelector(".crystal-icon");
      const dot = node.querySelector(".aim-zone-dot");
      if (halo) halo.setAttribute("opacity", isLit ? "1" : "0");
      if (star) star.setAttribute("opacity", isLit ? "1" : "0");
      if (icon) icon.setAttribute("opacity", isLit ? "0.18" : "1");
      if (dot) {
        dot.classList.toggle("lit", isLit);
        if (isLit) dot.classList.remove("active");
      }
    });

    containerEl.querySelectorAll(".aim-pill").forEach((pill) => {
      const zk = pill.dataset.zone;
      const isLit = litZones.includes(zk);
      pill.classList.toggle("lit", isLit);
      pill.disabled = isLit && litZones.length < 5;
      if (isLit) {
        pill.classList.remove("active");
        pill.title = window.t("crystalAlreadyLit");
      } else {
        pill.title = "";
      }
      const baseText = window.t(labelKeyMap[zk]);
      pill.textContent = isLit ? `⭐ ${baseText}` : baseText;
    });
  }

  function selectZone(zoneKey) {
    if (!ZONES[zoneKey]) return;
    if (litZones.includes(zoneKey) && litZones.length < 5) {
      return;
    }
    selectedZone = zoneKey;
    const z = ZONES[zoneKey];
    reticle.innerHTML = `<circle cx="${z.tx}" cy="${z.ty}" r="24" fill="none" stroke="#fde047" stroke-width="2.5" stroke-dasharray="5 3"/>`;
    reticle.setAttribute("opacity", litZones.length >= 5 ? "0" : "0.95");
    containerEl.querySelectorAll(".aim-zone-dot").forEach((d) => {
      d.classList.toggle("active", d.dataset.zone === zoneKey && !litZones.includes(zoneKey));
    });
    containerEl.querySelectorAll(".aim-pill").forEach((p) => {
      p.classList.toggle("active", p.dataset.zone === zoneKey && !litZones.includes(zoneKey));
    });
  }

  function autoPickNextUnlit() {
    if (litZones.includes(selectedZone)) {
      const nextUnlit = ZONE_ORDER.find((z) => !litZones.includes(z));
      if (nextUnlit) {
        selectZone(nextUnlit);
      } else {
        reticle.setAttribute("opacity", "0");
      }
    }
  }

  containerEl.querySelectorAll(".aim-zone-dot, .aim-pill").forEach((el) => {
    el.addEventListener("click", () => {
      const zk = el.dataset.zone;
      if (litZones.includes(zk)) {
        // Already earned a star on this crystal — must choose another unlit crystal
        return;
      }
      selectZone(zk);
    });
  });

  function setOrbTransform(x, y, scale, rotDeg) {
    orb.setAttribute("transform", `translate(${x.toFixed(1)}, ${y.toFixed(1)}) scale(${scale.toFixed(2)}) rotate(${rotDeg.toFixed(1)})`);
    orbShadow.setAttribute("cx", x.toFixed(1));
    orbShadow.setAttribute("cy", Math.min(266, y + 14 * scale).toFixed(1));
    orbShadow.setAttribute("rx", (15 * scale).toFixed(1));
  }

  function clearFx() {
    if (animFrameId) cancelAnimationFrame(animFrameId);
    animFrameId = null;
    particles = [];
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  function spawnParticles(originX, originY, isSuccess) {
    const colors = isSuccess
      ? ["#fbbf24", "#4ade80", "#38bdf8", "#f472b6", "#ffffff"]
      : ["#38bdf8", "#93c5fd", "#ffffff"];
    const count = isSuccess ? 72 : 24;
    particles = Array.from({ length: count }, () => {
      const angle = Math.random() * Math.PI * 2;
      const speed = (isSuccess ? 2.6 : 1.5) + Math.random() * (isSuccess ? 5.2 : 2.6);
      return {
        x: originX,
        y: originY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (isSuccess ? 2.4 : 0.8),
        size: isSuccess ? 4 + Math.random() * 5 : 3 + Math.random() * 3,
        color: colors[Math.floor(Math.random() * colors.length)],
        life: 1,
        isStar: isSuccess && Math.random() > 0.55,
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

  setOrbTransform(300, 246, 1, 0);
  shield.style.opacity = "0";
  renderCrystalStates();
  selectZone(selectedZone);

  return {
    getSelectedZone() {
      // If selected crystal is already lit and unlit ones exist, resolve target to selected (or caller can inspect)
      return selectedZone;
    },
    getNextAwardZone() {
      if (!litZones.includes(selectedZone)) return selectedZone;
      return ZONE_ORDER.find((z) => !litZones.includes(z)) || selectedZone;
    },
    setLitZones(zones) {
      litZones = Array.isArray(zones)
        ? ZONE_ORDER.filter((z) => zones.includes(z))
        : [];
      renderCrystalStates();
      autoPickNextUnlit();
    },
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
      renderCrystalStates();
      renderStreakBadge();
      if (!lastOutcome) {
        statusEl.textContent = window.t("readyArena");
      } else {
        outTitle.textContent = lastOutcome.isSuccess ? window.t("starHeadline") : window.t("shieldHeadline");
        outSub.textContent = lastOutcome.isSuccess ? window.t("starSub") : window.t("shieldSub");
        statusEl.textContent = lastOutcome.isSuccess ? window.t("starHeadline") : window.t("shieldHeadline");
      }
    },
    reset() {
      clearFx();
      lastOutcome = null;
      shield.style.opacity = "0";
      shield.style.transform = "scale(0.7)";
      mascotLeft.style.transform = "translateY(0)";
      mascotRight.style.transform = "translateY(0)";
      overlay.classList.remove("visible");
      setOrbTransform(300, 246, 1, 0);
      renderCrystalStates();
      autoPickNextUnlit();
      selectZone(selectedZone);
      statusEl.textContent = window.t("readyArena");
    },
    animateRound(isSuccess, targetZoneOverride = null) {
      clearFx();
      lastOutcome = { isSuccess };
      statusEl.textContent = window.t("launchingQuest");

      const targetKey = targetZoneOverride || (isSuccess && litZones.includes(selectedZone)
        ? (ZONE_ORDER.find((z) => !litZones.includes(z)) || selectedZone)
        : selectedZone);
      selectZone(targetKey);

      const pick = ZONES[targetKey] || ZONES.kindness;
      const endX = pick.tx;
      const endY = isSuccess ? pick.ty : Math.min(126, pick.ty + 30);

      const startTime = performance.now();
      const windupMs = 150;
      const flightMs = 460;
      let launched = false;
      let resolved = false;
      const trail = [];

      const step = (now) => {
        const elapsed = now - startTime;
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        if (elapsed < windupMs) {
          const p = elapsed / windupMs;
          setOrbTransform(300, 246 + Math.sin(p * Math.PI) * 5, 1 + p * 0.08, 0);
        } else if (elapsed < windupMs + flightMs) {
          if (!launched) {
            launched = true;
            window.soundFX.playLaunch();
            reticle.setAttribute("opacity", "0");
            if (!isSuccess) {
              shield.style.opacity = "1";
              shield.style.transform = `translate(${endX - 300}px, ${endY - 98}px) scale(1.04)`;
            }
          }
          const t = Math.min(1, (elapsed - windupMs) / flightMs);
          const ease = 1 - Math.pow(1 - t, 2.2);
          const x = (1 - ease) * (1 - ease) * 300 + 2 * (1 - ease) * ease * pick.cx + ease * ease * endX;
          const y = (1 - ease) * (1 - ease) * 246 + 2 * (1 - ease) * ease * pick.cy + ease * ease * endY;
          const scale = 1 - ease * 0.28;
          setOrbTransform(x, y, scale, ease * 360);

          trail.push({ x, y });
          if (trail.length > 12) trail.shift();
          for (let i = 0; i < trail.length; i++) {
            const alpha = (i + 1) / trail.length;
            ctx.beginPath();
            ctx.arc(trail[i].x, trail[i].y, 6 * alpha, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(251, 191, 36, ${alpha * 0.45})`;
            ctx.fill();
          }
        } else {
          if (!resolved) {
            resolved = true;
            spawnParticles(endX, endY, isSuccess);
            if (isSuccess) {
              if (!litZones.includes(targetKey)) {
                litZones = ZONE_ORDER.filter((z) => z === targetKey || litZones.includes(z));
              }
              renderCrystalStates();
              mascotLeft.style.transform = "translateY(-10px)";
              mascotRight.style.transform = "translateY(-10px)";
              window.soundFX.playStarBurst();
            } else {
              setOrbTransform(endX + (endX < 300 ? -24 : 24), endY + 42, 0.75, 90);
              window.soundFX.playShieldBlock();
            }
            outTitle.textContent = isSuccess ? window.t("starHeadline") : window.t("shieldHeadline");
            outTitle.className = `outcome-title ${isSuccess ? "goal" : "save"}`;
            outSub.textContent = isSuccess ? window.t("starSub") : window.t("shieldSub");
            statusEl.textContent = isSuccess ? window.t("starHeadline") : window.t("shieldHeadline");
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
            if (pt.isStar) {
              ctx.beginPath();
              ctx.arc(pt.x, pt.y, pt.size * 0.75, 0, Math.PI * 2);
              ctx.fill();
            } else {
              ctx.fillRect(pt.x, pt.y, pt.size, pt.size);
            }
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
