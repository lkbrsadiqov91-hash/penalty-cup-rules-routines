(function () {
  window.APP_LANG = localStorage.getItem("penalty_ui_lang") || "en";

  const state = {
    activeView: "daily",
    authToken: localStorage.getItem("penalty_auth_token") || "",
    role: null, // 'teacher' | 'student' | null
    teacher: null,
    teacherTab: "students",
    leaderboard: [],
    teacherStudents: [],
    teacherQuestions: [],
    daily: {
      student: null,
      available: false,
      todayShot: null,
      history: [],
      litZones: [],
      secondsUntilUnlock: 0,
      nextUnlockIso: "",
      currentQuestion: null,
      lastResult: null,
      pitch: null,
      countdownTimer: null,
    },
    duel: {
      p1Name: "",
      p2Name: "",
      p1Shots: [],
      p2Shots: [],
      p1LitZones: [],
      p2LitZones: [],
      isFinished: false,
      turnIndex: 0,
      usedQuestionIds: [],
      currentQuestion: null,
      lastResult: null,
      pitch: null,
      format: "all",
    },
    showcase: {
      student: null,
      currentQuestion: null,
      lastResult: null,
      pitch: null,
    },
    activeQuestionControllers: {}, // key -> { refreshLanguage }
  };

  // --- API Helper ---
  async function api(path, options = {}) {
    const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
    if (state.authToken) {
      headers["Authorization"] = `Bearer ${state.authToken}`;
    }
    const res = await fetch(path, { ...options, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.detail || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  // --- Dynamic Full-App Translation ---
  function applyTranslations() {
    document.documentElement.lang = window.APP_LANG;
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      el.textContent = window.t(el.getAttribute("data-i18n"));
    });

    // Placeholders
    document.getElementById("studentUserInput").placeholder = window.t("studentUserPlaceholder");
    document.getElementById("studentPassInput").placeholder = window.t("studentPassPlaceholder");
    document.getElementById("duelP1Custom").placeholder = window.t("customNamePlaceholder");
    document.getElementById("duelP2Custom").placeholder = window.t("customNamePlaceholder");
    document.getElementById("tLoginUser").placeholder = window.t("teacherUserPlaceholder");
    document.getElementById("tLoginPass").placeholder = window.t("teacherPassPlaceholder");
    document.getElementById("tRegUser").placeholder = window.t("teacherUserPlaceholder");
    document.getElementById("tRegName").placeholder = window.t("teacherNamePlaceholder");
    document.getElementById("tRegPass").placeholder = window.t("teacherPassPlaceholder");
    document.getElementById("singleStudentName").placeholder = window.t("singleNamePlaceholder");
    document.getElementById("singleStudentUsername").placeholder = window.t("customUserPlaceholder");
    document.getElementById("singleStudentPin").placeholder = window.t("customPinPlaceholder");
    document.getElementById("bulkStudentNames").placeholder = window.t("bulkNamesPlaceholder");
    document.getElementById("qFilterSearch").placeholder = window.t("searchQuestionsPlaceholder");

    document.querySelectorAll(".lang-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.lang === window.APP_LANG);
    });

    const soundBtn = document.getElementById("soundToggleBtn");
    soundBtn.innerHTML = window.soundFX.muted
      ? `🔇 <span>${window.t("soundOff")}</span>`
      : `🔊 <span>${window.t("soundOn")}</span>`;

    if (window.noiseController) window.noiseController.refreshLabels();

    // Refresh any active pitches & question cards in place
    if (state.daily.pitch) state.daily.pitch.refreshLanguage();
    if (state.duel.pitch) state.duel.pitch.refreshLanguage();
    if (state.showcase.pitch) state.showcase.pitch.refreshLanguage();
    Object.values(state.activeQuestionControllers).forEach((ctrl) => {
      if (ctrl && typeof ctrl.refreshLanguage === "function") ctrl.refreshLanguage();
    });

    renderDailyView();
    renderDuelDynamicLabels();
    renderRankingView();
    if (state.role === "teacher") {
      renderTeacherStudents();
      renderTeacherQuestions();
    }
  }

  document.querySelectorAll(".lang-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      window.APP_LANG = btn.dataset.lang;
      localStorage.setItem("penalty_ui_lang", window.APP_LANG);
      applyTranslations();
    });
  });

  document.getElementById("soundToggleBtn").addEventListener("click", () => {
    window.soundFX.muted = !window.soundFX.muted;
    applyTranslations();
  });

  // --- Navigation ---
  function switchView(view) {
    state.activeView = view;
    document.querySelectorAll(".nav-tab").forEach((t) => {
      t.classList.toggle("active", t.dataset.view === view);
    });
    document.querySelectorAll(".view-section").forEach((sec) => {
      sec.classList.toggle("hidden", sec.id !== `view-${view}`);
    });
    if (view === "ranking") loadLeaderboard();
    if (view === "duel") loadLeaderboard().then(populateDuelSelects);
    if (view === "teacher" && state.role === "teacher") {
      loadTeacherStudents();
      loadTeacherQuestions();
    }
  }

  document.querySelectorAll(".nav-tab").forEach((tab) => {
    tab.addEventListener("click", () => switchView(tab.dataset.view));
  });

  // --- Multilingual Question Card Controller (Re-renders cleanly on language switch!) ---
  function mountQuestionCard(slotKey, containerEl, question, onSubmitAnswer) {
    const letters = ["A", "B", "C", "D"];
    let locked = false;
    let selectedIdx = null;
    let typedVal = "";
    let resultData = null;

    function draw() {
      const topic = window.pickI18n(question.topic_i18n, "Rules & Routines");
      const prompt = window.pickI18n(question.prompt_i18n, "");
      const opts = window.pickI18n(question.options_i18n, []);

      let html = `
        <div class="stack">
          <div class="row-wrap space-between">
            <span class="badge badge-blue">${escapeHtml(topic)}</span>
            <span class="badge badge-gold">${formatLabel(question.format)}</span>
          </div>
          <div class="question-prompt">${escapeHtml(prompt)}</div>
      `;

      if (question.format === "mcq") {
        html += `<div class="options-grid">`;
        opts.forEach((opt, i) => {
          let cls = "option-btn";
          if (selectedIdx === i) cls += " selected";
          if (resultData) {
            const expected = window.pickI18n(resultData.expected_answer_i18n, "");
            if (opt === expected) cls += " correct";
            else if (selectedIdx === i && !resultData.is_correct) cls += " wrong";
          }
          html += `
            <button class="${cls}" data-idx="${i}" data-value="${escapeAttr(opt)}" type="button" ${locked ? "disabled" : ""}>
              <span class="option-letter">${letters[i] || i + 1}</span>
              <span>${escapeHtml(opt)}</span>
            </button>`;
        });
        html += `</div>`;
      } else if (question.format === "tf") {
        const tfVals = ["True", "False"];
        const tfLabels = [window.t("trueLbl"), window.t("falseLbl")];
        html += `<div class="options-grid two-col">`;
        tfVals.forEach((val, i) => {
          let cls = "option-btn";
          if (selectedIdx === i) cls += " selected";
          if (resultData) {
            const expected = window.pickI18n(resultData.expected_answer_i18n, "");
            if (val === expected) cls += " correct";
            else if (selectedIdx === i && !resultData.is_correct) cls += " wrong";
          }
          html += `
            <button class="${cls}" data-idx="${i}" data-value="${val}" type="button" ${locked ? "disabled" : ""}>
              <span class="option-letter">${i === 0 ? "✓" : "✕"}</span>
              <span>${escapeHtml(tfLabels[i])}</span>
            </button>`;
        });
        html += `</div>`;
      } else {
        html += `
          <form class="typed-answer-form stack">
            <input class="input typed-answer-input" type="text" autocomplete="off"
              value="${escapeAttr(typedVal)}"
              placeholder="${escapeAttr(window.t("typeAnswerPlaceholder"))}"
              ${locked ? "disabled" : ""} required />
            <button class="btn btn-primary" type="submit" ${locked ? "disabled" : ""}>🌟 ${window.t("shootBtn")}</button>
          </form>`;
      }

      if (resultData) {
        const expected = window.pickI18n(resultData.expected_answer_i18n, "");
        const explain = window.pickI18n(resultData.explanation_i18n, "");
        html += `
          <div class="feedback-box ${resultData.is_correct ? "goal" : "save"}">
            <div style="font-weight:800;margin-bottom:4px;">
              ${resultData.is_correct ? `⭐ ${window.t("starHeadline")}` : `🛡️ ${window.t("shieldHeadline")}`}
            </div>
            ${!resultData.is_correct ? `<div><strong>${window.t("expectedAnswerLbl")}</strong> ${escapeHtml(expected)}</div>` : ""}
            ${explain ? `<div style="margin-top:4px;color:var(--text-muted);"><strong>${window.t("explanationLbl")}</strong> ${escapeHtml(explain)}</div>` : ""}
          </div>`;
      }

      html += `</div>`;
      containerEl.innerHTML = html;

      containerEl.querySelectorAll(".option-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          if (locked) return;
          selectedIdx = Number(btn.dataset.idx);
          submitAnswer(btn.dataset.value);
        });
      });

      const typedForm = containerEl.querySelector(".typed-answer-form");
      if (typedForm && !locked) {
        const inp = typedForm.querySelector(".typed-answer-input");
        inp.addEventListener("input", () => {
          typedVal = inp.value;
        });
        setTimeout(() => inp.focus(), 30);
        typedForm.addEventListener("submit", (e) => {
          e.preventDefault();
          if (locked) return;
          typedVal = inp.value.trim();
          submitAnswer(typedVal);
        });
      }
    }

    async function submitAnswer(val) {
      locked = true;
      draw();
      const res = await onSubmitAnswer(val);
      if (res) {
        resultData = res;
        draw();
      } else {
        locked = false;
        draw();
      }
    }

    state.activeQuestionControllers[slotKey] = { refreshLanguage: draw };
    draw();
  }

  function formatLabel(fmt) {
    if (fmt === "typed") return window.t("fmtTyped");
    if (fmt === "mcq") return window.t("fmtMcq");
    if (fmt === "tf") return window.t("fmtTf");
    return fmt;
  }

  // --- STUDENT LOGIN & DAILY HOME SHOT ---
  document.getElementById("studentLoginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = document.getElementById("studentLoginError");
    errEl.classList.add("hidden");
    const username = document.getElementById("studentUserInput").value.trim();
    const password = document.getElementById("studentPassInput").value.trim();
    try {
      const data = await api("/api/auth/student/login", {
        method: "POST",
        body: JSON.stringify({ username, password }),
      });
      state.authToken = data.token;
      state.role = "student";
      localStorage.setItem("penalty_auth_token", data.token);
      applyStudentData(data);
      updateTeacherAuthUI();
      try {
      const pack = await api("/api/questions/offline-pack");
      cachedOfflineQuestions = pack.questions || [];
    } catch (_err) {}

    await loadLeaderboard();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove("hidden");
    }
  });

  document.getElementById("studentLogoutBtn").addEventListener("click", async () => {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    state.authToken = "";
    state.role = null;
    state.daily.student = null;
    localStorage.removeItem("penalty_auth_token");
    if (state.daily.countdownTimer) clearInterval(state.daily.countdownTimer);
    renderDailyView();
  });

  function applyStudentData(data) {
    state.daily.student = data.student;
    state.daily.available = data.daily_available;
    state.daily.todayShot = data.today_shot || null;
    state.daily.history = data.history || [];
    state.daily.litZones = data.lit_zones || [];
    state.daily.secondsUntilUnlock = data.seconds_until_unlock || 0;
    state.daily.nextUnlockIso = data.next_unlock_iso || "";
    renderDailyView();
    startDailyCountdown();
  }

  function startDailyCountdown() {
    if (state.daily.countdownTimer) clearInterval(state.daily.countdownTimer);
    const tick = () => {
      const cdEl = document.getElementById("dailyCountdown");
      if (!cdEl) return;
      const secs = Math.max(0, state.daily.secondsUntilUnlock);
      const h = String(Math.floor(secs / 3600)).padStart(2, "0");
      const m = String(Math.floor((secs % 3600) / 60)).padStart(2, "0");
      const s = String(secs % 60).padStart(2, "0");
      cdEl.textContent = `${h}:${m}:${s}`;
      if (state.daily.secondsUntilUnlock > 0) state.daily.secondsUntilUnlock -= 1;
    };
    tick();
    state.daily.countdownTimer = setInterval(tick, 1000);
  }

  function renderDailyView() {
    const loginCard = document.getElementById("dailyLoginCard");
    const arena = document.getElementById("dailyStudentArena");
    const s = state.daily.student;
    if (!s || state.role !== "student") {
      loginCard.classList.remove("hidden");
      arena.classList.add("hidden");
      return;
    }
    loginCard.classList.add("hidden");
    arena.classList.remove("hidden");

    document.getElementById("dailyStudentName").textContent = s.name;
    document.getElementById("dailyStudentUsername").textContent = `@${s.username}`;
    document.getElementById("dailyStatGoals").textContent = s.season_goals;
    document.getElementById("dailyStatAcc").textContent = `${s.accuracy}%`;
    document.getElementById("dailyStatRank").textContent = s.rank ? `#${s.rank}/${s.total_players}` : "-";

    const badge = document.getElementById("dailyStatusBadge");
    const usedPanel = document.getElementById("dailyUsedPanel");
    const playGrid = document.getElementById("dailyPlayGrid");

    if (state.daily.available) {
      badge.className = "badge badge-green";
      badge.textContent = window.t("dailyAvailable");
      usedPanel.classList.add("hidden");
      playGrid.classList.remove("hidden");
      if (!state.daily.pitch) {
        state.daily.pitch = window.createArenaStage(
          document.getElementById("dailyPitchContainer"),
          s.name
        );
      } else {
        state.daily.pitch.setBadge(s.name);
      }
      state.daily.pitch.setLitZones(state.daily.litZones);
      state.daily.pitch.setStreak(computeStreak(state.daily.history.map((h) => h.scored_goal)));
    } else {
      badge.className = "badge badge-red";
      badge.textContent = window.t("dailyUsed");
      usedPanel.classList.remove("hidden");
      if (!state.daily.currentQuestion) {
        playGrid.classList.add("hidden");
      }
      const scored = state.daily.todayShot && state.daily.todayShot.scored_goal;
      document.getElementById("dailyUsedMessage").textContent = scored
        ? `🌟 ${window.t("dailyUsedGoal")}`
        : `🛡️ ${window.t("dailyUsedMiss")}`;
      if (state.daily.nextUnlockIso) {
        const dt = new Date(state.daily.nextUnlockIso);
        document.getElementById("dailyUnlockTimeText").textContent = `${window.t("unlocksAt")} (${dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })})`;
      }
    }

    // Render Student Daily Shot History
    const histEl = document.getElementById("studentHistoryList");
    if (!state.daily.history.length) {
      histEl.innerHTML = `<span style="color:var(--text-muted);font-size:0.9rem;">${window.t("noHistoryYet")}</span>`;
    } else {
      histEl.innerHTML = state.daily.history
        .map(
          (h) => `
          <span class="badge ${h.scored_goal ? "badge-green" : "badge-red"}">
            ${escapeHtml(h.shot_date)} • ${h.scored_goal ? `⭐ ${window.t("historyGoal")}` : `🛡️ ${window.t("historySaved")}`}
          </span>`
        )
        .join("");
    }
  }

  document.getElementById("dailyStartShotBtn").addEventListener("click", async () => {
    const fmt = document.getElementById("dailyFormatFilter").value;
    const preStart = document.getElementById("dailyPreStart");
    const qBox = document.getElementById("dailyQuestionContainer");
    preStart.classList.add("hidden");
    qBox.classList.remove("hidden");
    qBox.innerHTML = `<p style="color:var(--text-muted);">${window.t("loadingQuestion")}</p>`;
    state.daily.pitch.reset();

    const { question } = await api(`/api/questions/random?format=${encodeURIComponent(fmt)}`);
    state.daily.currentQuestion = question;

    mountQuestionCard("daily", qBox, question, async (submittedAnswer) => {
      try {
        const targetZone = state.daily.pitch.getNextAwardZone();
        const res = await api("/api/daily-shot/attempt", {
          method: "POST",
          body: JSON.stringify({
            question_id: question.id,
            submitted_answer: submittedAnswer,
            lang: window.getLang(),
            focus_zone: targetZone,
          }),
        });
        state.daily.pitch.animateRound(res.is_correct, targetZone);
        state.daily.student = res.student;
        state.daily.available = false;
        state.daily.todayShot = { scored_goal: res.scored_goal };
        state.daily.history = res.history || state.daily.history;
        state.daily.litZones = res.lit_zones || state.daily.litZones;
        state.daily.pitch.setStreak(computeStreak(state.daily.history.map((h) => h.scored_goal)));
        state.daily.secondsUntilUnlock = res.seconds_until_unlock;
        state.daily.nextUnlockIso = res.next_unlock_iso;
        setTimeout(() => {
          renderDailyView();
          startDailyCountdown();
          loadLeaderboard();
        }, 1200);
        return res;
      } catch (err) {
        alert(err.message);
        return null;
      }
    });
  });

  // --- CLASSROOM DUEL MODE ---
  function populateDuelSelects() {
    const s1 = document.getElementById("duelP1Select");
    const s2 = document.getElementById("duelP2Select");
    const names = state.leaderboard.map((r) => r.name);
    const makeOpts = (selectedIdx) => {
      let html = `<option value="">${escapeHtml(window.t("selectStudentOpt"))}</option>`;
      names.forEach((n, idx) => {
        html += `<option value="${escapeAttr(n)}" ${idx === selectedIdx ? "selected" : ""}>${escapeHtml(n)}</option>`;
      });
      return html;
    };
    s1.innerHTML = makeOpts(0);
    s2.innerHTML = makeOpts(names.length > 1 ? 1 : 0);
  }

  document.getElementById("startDuelBtn").addEventListener("click", () => {
    state.duel.p1Name =
      document.getElementById("duelP1Custom").value.trim() ||
      document.getElementById("duelP1Select").value ||
      "Player 1";
    state.duel.p2Name =
      document.getElementById("duelP2Custom").value.trim() ||
      document.getElementById("duelP2Select").value ||
      "Player 2";
    state.duel.format = document.getElementById("duelFormatFilter").value;
    startDuelMatch();
  });

  const CRYSTAL_SLOTS = [
    { key: "kindness", icon: "💛", labelKey: "zoneKindness" },
    { key: "listening", icon: "👂", labelKey: "zoneListening" },
    { key: "prepared", icon: "🎒", labelKey: "zonePrepared" },
    { key: "respect", icon: "🤝", labelKey: "zoneRespect" },
    { key: "teamwork", icon: "🌟", labelKey: "zoneTeamwork" },
  ];

  function startDuelMatch() {
    state.duel.p1Shots = [];
    state.duel.p2Shots = [];
    state.duel.p1LitZones = [];
    state.duel.p2LitZones = [];
    state.duel.isFinished = false;
    state.duel.turnIndex = 0;
    state.duel.usedQuestionIds = [];
    document.getElementById("duelSetupCard").classList.add("hidden");
    document.getElementById("duelSummaryCard").classList.add("hidden");
    document.getElementById("duelArena").classList.remove("hidden");
    state.duel.pitch = window.createArenaStage(
      document.getElementById("duelPitchContainer"),
      "DUEL"
    );
    loadNextDuelTurn();
  }

  function renderDuelDynamicLabels() {
    if (document.getElementById("duelArena").classList.contains("hidden")) {
      if (!document.getElementById("duelSummaryCard").classList.contains("hidden")) {
        showDuelSummary();
      }
      return;
    }
    renderDuelScoreboard(false);
    const nextBtn = document.getElementById("duelNextBtn");
    if (nextBtn) {
      nextBtn.textContent =
        state.duel.isFinished ? window.t("finishDuelBtn") : window.t("nextTurnBtn");
    }
  }

  function renderDuelScoreboard(syncArenaBoard = true) {
    const p1Goals = state.duel.p1LitZones.length;
    const p2Goals = state.duel.p2LitZones.length;
    const isP1Turn = state.duel.turnIndex % 2 === 0;
    const shotNum = Math.floor(state.duel.turnIndex / 2) + 1;

    document.getElementById("duelP1Name").textContent = `${state.duel.p1Name} (${p1Goals}/5 ⭐)`;
    document.getElementById("duelP2Name").textContent = `${state.duel.p2Name} (${p2Goals}/5 ⭐)`;
    document.getElementById("duelScoreCenter").textContent = `${p1Goals} : ${p2Goals}`;
    document.getElementById("duelP1Card").classList.toggle("active-turn", isP1Turn && !state.duel.isFinished);
    document.getElementById("duelP2Card").classList.toggle("active-turn", !isP1Turn && !state.duel.isFinished);

    const renderCrystalDots = (litArr) =>
      CRYSTAL_SLOTS.map((c) => {
        const isLit = litArr.includes(c.key);
        return `<span class="shot-dot ${isLit ? "goal" : ""}" title="${escapeAttr(window.t(c.labelKey))}">${isLit ? "⭐" : c.icon}</span>`;
      }).join("");
    document.getElementById("duelP1Dots").innerHTML = renderCrystalDots(state.duel.p1LitZones);
    document.getElementById("duelP2Dots").innerHTML = renderCrystalDots(state.duel.p2LitZones);

    const activeName = isP1Turn ? state.duel.p1Name : state.duel.p2Name;
    const activeArr = isP1Turn ? state.duel.p1Shots : state.duel.p2Shots;
    const activeLit = isP1Turn ? state.duel.p1LitZones : state.duel.p2LitZones;

    if (state.duel.isFinished) {
      const winnerName = p1Goals >= 5 ? state.duel.p1Name : state.duel.p2Name;
      document.getElementById("duelTurnBanner").textContent = `🏆 ${window.t("winnerBanner", { name: winnerName })}`;
    } else {
      document.getElementById("duelTurnBanner").textContent = window.t("duelTurnBanner", {
        name: activeName,
        shot: shotNum,
        stars: activeLit.length,
      });
    }

    if (state.duel.pitch && syncArenaBoard) {
      state.duel.pitch.setBadge(`${activeName} • #${shotNum}`);
      state.duel.pitch.setLitZones(activeLit);
      state.duel.pitch.setStreak(computeStreak([...activeArr].reverse()));
    }
  }

  async function loadNextDuelTurn() {
    if (state.duel.isFinished) {
      showDuelSummary();
      return;
    }
    renderDuelScoreboard(true);
    state.duel.pitch.reset();
    document.getElementById("duelNextWrap").classList.add("hidden");
    const qBox = document.getElementById("duelQuestionContainer");
    qBox.innerHTML = `<p style="color:var(--text-muted);">${window.t("loadingQuestion")}</p>`;

    const exclude = state.duel.usedQuestionIds.join(",");
    let question = null;
    try {
      const data = await api(
        `/api/questions/random?format=${encodeURIComponent(state.duel.format)}&exclude=${encodeURIComponent(exclude)}`
      );
      question = data.question;
    } catch (_err) {
      question = pickOfflineQuestion(state.duel.format, state.duel.usedQuestionIds);
    }
    if (!question) {
      qBox.innerHTML = `<p style="color:var(--text-muted);">${window.t("offlineBanner")}</p>`;
      return;
    }
    state.duel.usedQuestionIds.push(question.id);
    if (state.duel.usedQuestionIds.length > 20) state.duel.usedQuestionIds.shift();

    mountQuestionCard("duel", qBox, question, async (submittedAnswer) => {
      let res = null;
      try {
        res = await api("/api/shot/check", {
          method: "POST",
          body: JSON.stringify({
            question_id: question.id,
            submitted_answer: submittedAnswer,
            lang: window.getLang(),
          }),
        });
      } catch (_err) {
        res = evaluateOfflineQuestion(question, submittedAnswer, window.getLang());
      }
      if (!res) {
        alert(window.t("offlineBanner"));
        return null;
      }

      const isP1 = state.duel.turnIndex % 2 === 0;
      const litList = isP1 ? state.duel.p1LitZones : state.duel.p2LitZones;
      const shotList = isP1 ? state.duel.p1Shots : state.duel.p2Shots;
      const awardZone = state.duel.pitch.getNextAwardZone();

      if (res.is_correct && !litList.includes(awardZone)) {
        litList.push(awardZone);
      }
      shotList.push(res.is_correct);

      state.duel.pitch.animateRound(res.is_correct, awardZone);
      state.duel.pitch.setStreak(computeStreak([...shotList].reverse()));

      if (litList.length >= 5) {
        state.duel.isFinished = true;
      } else {
        state.duel.turnIndex += 1;
      }

      renderDuelDynamicLabels();
      document.getElementById("duelNextWrap").classList.remove("hidden");
      return res;
    });
  }

  document.getElementById("duelNextBtn").addEventListener("click", loadNextDuelTurn);

  function showDuelSummary() {
    document.getElementById("duelArena").classList.add("hidden");
    document.getElementById("duelSummaryCard").classList.remove("hidden");
    const p1Goals = state.duel.p1LitZones.length;
    const p2Goals = state.duel.p2LitZones.length;
    const winnerEl = document.getElementById("duelWinnerHeadline");
    if (p1Goals > p2Goals) {
      winnerEl.textContent = `🏆 ${window.t("winnerBanner", { name: state.duel.p1Name })}`;
    } else if (p2Goals > p1Goals) {
      winnerEl.textContent = `🏆 ${window.t("winnerBanner", { name: state.duel.p2Name })}`;
    } else {
      winnerEl.textContent = `🤝 ${window.t("drawBanner")}`;
    }
    document.getElementById("duelFinalScore").textContent = `${state.duel.p1Name} ${p1Goals} ⭐ — ⭐ ${p2Goals} ${state.duel.p2Name}`;
  }

  document.getElementById("duelRematchBtn").addEventListener("click", startDuelMatch);
  document.getElementById("duelNewPlayersBtn").addEventListener("click", () => {
    document.getElementById("duelSummaryCard").classList.add("hidden");
    document.getElementById("duelSetupCard").classList.remove("hidden");
    populateDuelSelects();
  });

  // --- ANNUAL RANKING & SHOWCASE PENALTY ---
  async function loadLeaderboard() {
    try {
      const data = await api("/api/leaderboard");
      state.leaderboard = data.students || [];
      renderRankingView();
    } catch (_err) {}
  }

  document.getElementById("refreshRankingBtn").addEventListener("click", loadLeaderboard);

  function renderRankingView() {
    const podium = document.getElementById("rankingPodium");
    const tbody = document.getElementById("rankingTableBody");
    const emptyEl = document.getElementById("rankingEmpty");
    const rows = state.leaderboard;

    if (!rows.length) {
      podium.innerHTML = "";
      tbody.innerHTML = "";
      emptyEl.classList.remove("hidden");
      return;
    }
    emptyEl.classList.add("hidden");

    const medals = ["🥇", "🥈", "🥉"];
    podium.innerHTML = rows
      .slice(0, 3)
      .map(
        (r, i) => `
        <div class="podium-card ${i === 0 ? "rank-1" : ""}">
          <div style="font-size:1.7rem;">${medals[i]}</div>
          <div style="font-weight:800;font-size:1.05rem;margin:4px 0;">${escapeHtml(r.name)}</div>
          <div class="stat-val" style="font-size:1.4rem;">⭐ ${r.season_goals}</div>
          <div style="font-size:0.8rem;color:var(--text-muted);">${r.accuracy}% (${r.season_attempts})</div>
        </div>`
      )
      .join("");

    tbody.innerHTML = rows
      .map((r) => {
        let statusBadge = `<span class="badge badge-blue">${window.t("statusAvailable")}</span>`;
        if (r.daily_status === "scored") {
          statusBadge = `<span class="badge badge-green">⭐ ${window.t("statusScored")}</span>`;
        } else if (r.daily_status === "missed") {
          statusBadge = `<span class="badge badge-red">${window.t("statusMissed")}</span>`;
        }
        return `
          <tr>
            <td><strong>#${r.rank}</strong></td>
            <td><strong>${escapeHtml(r.name)}</strong></td>
            <td><strong style="color:var(--accent-gold);">⭐ ${r.season_goals}</strong></td>
            <td>${r.season_attempts} (${r.accuracy}%)</td>
            <td>${statusBadge}</td>
            <td>
              <button class="btn btn-gold btn-sm showcase-trigger-btn" data-student-id="${escapeAttr(r.id)}" type="button">
                🎯 ${window.t("showcaseBtn")}
              </button>
            </td>
          </tr>`;
      })
      .join("");

    tbody.querySelectorAll(".showcase-trigger-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const student = rows.find((x) => x.id === btn.dataset.studentId);
        if (student) openShowcaseModal(student);
      });
    });
  }

  async function openShowcaseModal(student) {
    state.showcase.student = student;
    const modal = document.getElementById("showcaseModal");
    modal.classList.remove("hidden");
    document.getElementById("showcaseDoneWrap").classList.add("hidden");
    document.getElementById("showcaseTitle").textContent = `${window.t("showcaseModalTitle")}: ${student.name}`;
    const isTeacherOwner = state.role === "teacher" && state.teacher && state.teacher.id === student.teacher_id;
    document.getElementById("showcaseModeNote").textContent = isTeacherOwner
      ? window.t("showcaseCountSeason")
      : window.t("showcasePracticeOnly");

    state.showcase.pitch = window.createArenaStage(
      document.getElementById("showcasePitchContainer"),
      `#${student.rank} ${student.name}`
    );
    const qBox = document.getElementById("showcaseQuestionContainer");
    qBox.innerHTML = `<p style="color:var(--text-muted);">${window.t("loadingQuestion")}</p>`;

    const { question } = await api("/api/questions/random?format=all");
    mountQuestionCard("showcase", qBox, question, async (submittedAnswer) => {
      const res = await api("/api/showcase-shot", {
        method: "POST",
        body: JSON.stringify({
          student_id: student.id,
          question_id: question.id,
          submitted_answer: submittedAnswer,
          lang: window.getLang(),
          count_towards_season: isTeacherOwner,
        }),
      });
      state.showcase.pitch.animateRound(res.is_correct);
      document.getElementById("showcaseDoneWrap").classList.remove("hidden");
      try {
      const pack = await api("/api/questions/offline-pack");
      cachedOfflineQuestions = pack.questions || [];
    } catch (_err) {}

    await loadLeaderboard();
      return res;
    });
  }

  function closeShowcaseModal() {
    document.getElementById("showcaseModal").classList.add("hidden");
    delete state.activeQuestionControllers.showcase;
  }
  document.getElementById("showcaseCloseBtn").addEventListener("click", closeShowcaseModal);
  document.getElementById("showcaseDoneBtn").addEventListener("click", closeShowcaseModal);

  // --- TEACHER ACCOUNT AUTH & DASHBOARD ---
  function updateTeacherAuthUI() {
    const authCard = document.getElementById("teacherAuthCard");
    const ws = document.getElementById("teacherWorkspace");
    if (state.role === "teacher" && state.teacher) {
      authCard.classList.add("hidden");
      ws.classList.remove("hidden");
      document.getElementById("teacherProfileLabel").textContent = `${state.teacher.display_name} (@${state.teacher.username})`;
    } else {
      authCard.classList.remove("hidden");
      ws.classList.add("hidden");
    }
  }

  document.getElementById("teacherAuthTabLogin").addEventListener("click", () => {
    document.getElementById("teacherAuthTabLogin").classList.add("active");
    document.getElementById("teacherAuthTabRegister").classList.remove("active");
    document.getElementById("teacherLoginForm").classList.remove("hidden");
    document.getElementById("teacherRegisterForm").classList.add("hidden");
  });

  document.getElementById("teacherAuthTabRegister").addEventListener("click", () => {
    document.getElementById("teacherAuthTabRegister").classList.add("active");
    document.getElementById("teacherAuthTabLogin").classList.remove("active");
    document.getElementById("teacherRegisterForm").classList.remove("hidden");
    document.getElementById("teacherLoginForm").classList.add("hidden");
  });

  document.getElementById("teacherLoginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = document.getElementById("tLoginError");
    errEl.classList.add("hidden");
    try {
      const data = await api("/api/auth/teacher/login", {
        method: "POST",
        body: JSON.stringify({
          username: document.getElementById("tLoginUser").value.trim(),
          password: document.getElementById("tLoginPass").value,
        }),
      });
      state.authToken = data.token;
      state.role = "teacher";
      state.teacher = data.teacher;
      state.daily.student = null;
      localStorage.setItem("penalty_auth_token", data.token);
      updateTeacherAuthUI();
      renderDailyView();
      await Promise.all([loadTeacherStudents(), loadTeacherQuestions(), loadLeaderboard()]);
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove("hidden");
    }
  });

  document.getElementById("teacherRegisterForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = document.getElementById("tRegError");
    errEl.classList.add("hidden");
    try {
      const data = await api("/api/auth/teacher/register", {
        method: "POST",
        body: JSON.stringify({
          username: document.getElementById("tRegUser").value.trim(),
          display_name: document.getElementById("tRegName").value.trim(),
          password: document.getElementById("tRegPass").value,
        }),
      });
      state.authToken = data.token;
      state.role = "teacher";
      state.teacher = data.teacher;
      state.daily.student = null;
      localStorage.setItem("penalty_auth_token", data.token);
      updateTeacherAuthUI();
      renderDailyView();
      await Promise.all([loadTeacherStudents(), loadTeacherQuestions(), loadLeaderboard()]);
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove("hidden");
    }
  });

  document.getElementById("teacherLogoutBtn").addEventListener("click", async () => {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    state.authToken = "";
    state.role = null;
    state.teacher = null;
    localStorage.removeItem("penalty_auth_token");
    updateTeacherAuthUI();
  });

  document.querySelectorAll("[data-ttab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.teacherTab = btn.dataset.ttab;
      document.querySelectorAll("[data-ttab]").forEach((b) => b.classList.toggle("active", b === btn));
      document.querySelectorAll(".teacher-tab").forEach((p) => {
        p.classList.toggle("hidden", p.id !== `ttab-${btn.dataset.ttab}`);
      });
    });
  });

  // --- Teacher Students Management ---
  async function loadTeacherStudents() {
    const data = await api("/api/teacher/students");
    state.teacherStudents = data.students || [];
    renderTeacherStudents();
  }

  function renderTeacherStudents() {
    const tbody = document.getElementById("teacherStudentsBody");
    if (!tbody) return;
    tbody.innerHTML = state.teacherStudents
      .map((s) => {
        const badge =
          s.daily_status === "scored"
            ? `<span class="badge badge-green">⭐ ${window.t("statusScored")}</span>`
            : s.daily_status === "missed"
            ? `<span class="badge badge-red">${window.t("statusMissed")}</span>`
            : `<span class="badge badge-blue">${window.t("statusAvailable")}</span>`;

        const histDots = (s.recent_history || [])
          .slice(0, 5)
          .map((h) => `<span title="${escapeAttr(h.shot_date)}">${h.scored_goal ? "⭐" : "🛡️"}</span>`)
          .join(" ") || "—";

        const credsText = `${s.username} / ${s.pin_code}`;
        return `
          <tr>
            <td>#${s.rank}</td>
            <td><strong>${escapeHtml(s.name)}</strong></td>
            <td>
              <span class="code-chip">${escapeHtml(s.username)}</span>
              <span class="code-chip" style="color:var(--accent-blue);">${escapeHtml(s.pin_code)}</span>
              <button class="btn btn-secondary btn-sm copy-creds-btn" data-creds="${escapeAttr(credsText)}" type="button">${window.t("copyCreds")}</button>
            </td>
            <td>${s.season_goals}</td>
            <td>${s.season_attempts} (${s.accuracy}%)</td>
            <td>${badge}</td>
            <td>${histDots}</td>
            <td>
              <div class="row-wrap">
                <button class="btn btn-secondary btn-sm edit-stu-btn" data-id="${escapeAttr(s.id)}" data-name="${escapeAttr(s.name)}" type="button">${window.t("editBtn")}</button>
                <button class="btn btn-secondary btn-sm reset-pin-btn" data-id="${escapeAttr(s.id)}" type="button">${window.t("resetPin")}</button>
                <button class="btn btn-danger btn-sm del-stu-btn" data-id="${escapeAttr(s.id)}" type="button">${window.t("deleteBtn")}</button>
              </div>
            </td>
          </tr>`;
      })
      .join("");

    tbody.querySelectorAll(".copy-creds-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await navigator.clipboard.writeText(btn.dataset.creds).catch(() => {});
        btn.textContent = window.t("copied");
        setTimeout(() => (btn.textContent = window.t("copyCreds")), 1400);
      });
    });

    tbody.querySelectorAll(".edit-stu-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const nextName = prompt(window.t("promptEditName"), btn.dataset.name);
        if (!nextName || !nextName.trim()) return;
        const nextPin = prompt(window.t("promptEditPin"), "");
        const payload = { name: nextName.trim() };
        if (nextPin && nextPin.trim()) payload.pin_code = nextPin.trim();
        await api(`/api/teacher/students/${btn.dataset.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        await Promise.all([loadTeacherStudents(), loadLeaderboard()]);
      });
    });

    tbody.querySelectorAll(".reset-pin-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await api(`/api/teacher/students/${btn.dataset.id}`, {
          method: "PATCH",
          body: JSON.stringify({ reset_pin: true }),
        });
        await loadTeacherStudents();
      });
    });

    tbody.querySelectorAll(".del-stu-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!confirm(window.t("confirmDeleteStudent"))) return;
        await api(`/api/teacher/students/${btn.dataset.id}`, { method: "DELETE" });
        await Promise.all([loadTeacherStudents(), loadLeaderboard()]);
      });
    });
  }

  document.getElementById("addSingleStudentForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = document.getElementById("singleStudentName").value.trim();
    const username = document.getElementById("singleStudentUsername").value.trim() || null;
    const pin_code = document.getElementById("singleStudentPin").value.trim() || null;
    if (!name) return;
    try {
      await api("/api/teacher/students", {
        method: "POST",
        body: JSON.stringify({ name, username, pin_code }),
      });
      e.target.reset();
      await Promise.all([loadTeacherStudents(), loadLeaderboard()]);
    } catch (err) {
      alert(err.message);
    }
  });

  document.getElementById("addBulkStudentsForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const ta = document.getElementById("bulkStudentNames");
    const names = ta.value.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);
    if (!names.length) return;
    await api("/api/teacher/students/bulk", {
      method: "POST",
      body: JSON.stringify({ names }),
    });
    ta.value = "";
    await Promise.all([loadTeacherStudents(), loadLeaderboard()]);
  });

  document.getElementById("loadDemoClassBtn").addEventListener("click", async () => {
    await api("/api/teacher/students/demo", { method: "POST" });
    await Promise.all([loadTeacherStudents(), loadLeaderboard()]);
  });

  // --- Teacher Multilingual Question Bank ---
  const qFormatInput = document.getElementById("qFormatInput");

  function syncQuestionFormFields() {
    const fmt = qFormatInput.value;
    ["en", "az", "tr"].forEach((code) => {
      document.querySelector(`.mcq-box-${code}`).classList.toggle("hidden", fmt !== "mcq");
    });
    document.querySelectorAll(".q-correct-text").forEach((el) => {
      el.classList.toggle("hidden", fmt === "tf");
    });
    document.getElementById("qTfCorrectWrap").classList.toggle("hidden", fmt !== "tf");
  }
  qFormatInput.addEventListener("change", syncQuestionFormFields);

  async function loadTeacherQuestions() {
    const fmt = document.getElementById("qFilterFormat").value;
    const search = document.getElementById("qFilterSearch").value.trim();
    const data = await api(
      `/api/teacher/questions?format=${encodeURIComponent(fmt)}&search=${encodeURIComponent(search)}`
    );
    state.teacherQuestions = data.questions || [];
    renderTeacherQuestions();
  }

  function renderTeacherQuestions() {
    const listEl = document.getElementById("teacherQuestionsList");
    if (!listEl) return;
    listEl.innerHTML = state.teacherQuestions
      .map((q) => {
        const topic = window.pickI18n(q.topic_i18n, "Rules & Routines");
        const prompt = window.pickI18n(q.prompt_i18n, "");
        const correct = window.pickI18n(q.correct_answer_i18n, "");
        const explain = window.pickI18n(q.explanation_i18n, "");
        return `
          <div class="card-soft space-between">
            <div style="flex:1;min-width:240px;">
              <div class="row-wrap" style="margin-bottom:6px;">
                <span class="badge badge-gold">${formatLabel(q.format)}</span>
                <span class="badge badge-blue">${escapeHtml(topic)}</span>
              </div>
              <div style="font-weight:700;">${escapeHtml(prompt)}</div>
              <div style="font-size:0.85rem;color:#86efac;margin-top:4px;">✓ ${escapeHtml(correct)}</div>
              ${explain ? `<div style="font-size:0.82rem;color:var(--text-muted);margin-top:2px;">${escapeHtml(explain)}</div>` : ""}
            </div>
            <div class="row-wrap">
              <button class="btn btn-secondary btn-sm edit-q-btn" data-id="${escapeAttr(q.id)}" type="button">${window.t("editBtn")}</button>
              <button class="btn btn-danger btn-sm del-q-btn" data-id="${escapeAttr(q.id)}" type="button">${window.t("deleteBtn")}</button>
            </div>
          </div>`;
      })
      .join("");

    listEl.querySelectorAll(".edit-q-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const q = state.teacherQuestions.find((x) => x.id === btn.dataset.id);
        if (!q) return;
        document.getElementById("editQuestionId").value = q.id;
        qFormatInput.value = q.format;
        syncQuestionFormFields();

        document.getElementById("qTopicEn").value = q.topic_i18n?.en || "";
        document.getElementById("qTopicAz").value = q.topic_i18n?.az || "";
        document.getElementById("qTopicTr").value = q.topic_i18n?.tr || "";

        document.getElementById("qPromptEn").value = q.prompt_i18n?.en || "";
        document.getElementById("qPromptAz").value = q.prompt_i18n?.az || "";
        document.getElementById("qPromptTr").value = q.prompt_i18n?.tr || "";

        document.getElementById("qExplainEn").value = q.explanation_i18n?.en || "";
        document.getElementById("qExplainAz").value = q.explanation_i18n?.az || "";
        document.getElementById("qExplainTr").value = q.explanation_i18n?.tr || "";

        if (q.format === "tf") {
          document.getElementById("qTfCorrectSelect").value = q.correct_answer_i18n?.en || "True";
        } else {
          document.getElementById("qCorrectEn").value = q.correct_answer_i18n?.en || "";
          document.getElementById("qCorrectAz").value = q.correct_answer_i18n?.az || "";
          document.getElementById("qCorrectTr").value = q.correct_answer_i18n?.tr || "";
        }

        ["en", "az", "tr"].forEach((code) => {
          const opts = q.options_i18n?.[code] || [];
          document.querySelectorAll(`.mcq-opt-${code}`).forEach((inp, idx) => {
            inp.value = opts[idx] || "";
          });
        });

        document.getElementById("cancelQuestionEditBtn").classList.remove("hidden");
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });

    listEl.querySelectorAll(".del-q-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!confirm(window.t("confirmDeleteQuestion"))) return;
        await api(`/api/teacher/questions/${btn.dataset.id}`, { method: "DELETE" });
        await loadTeacherQuestions();
      });
    });
  }

  document.getElementById("qFilterFormat").addEventListener("change", loadTeacherQuestions);
  document.getElementById("qFilterSearch").addEventListener("input", loadTeacherQuestions);

  function resetQuestionForm() {
    document.getElementById("editQuestionId").value = "";
    document.getElementById("questionForm").reset();
    qFormatInput.value = "typed";
    document.getElementById("qTopicEn").value = "Classroom Rules";
    document.getElementById("qTopicAz").value = "Sinif Qaydaları";
    document.getElementById("qTopicTr").value = "Sınıf Kuralları";
    syncQuestionFormFields();
    document.getElementById("cancelQuestionEditBtn").classList.add("hidden");
  }
  document.getElementById("cancelQuestionEditBtn").addEventListener("click", resetQuestionForm);

  document.getElementById("questionForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const editId = document.getElementById("editQuestionId").value;
    const fmt = qFormatInput.value;

    const getMcqOpts = (code) =>
      Array.from(document.querySelectorAll(`.mcq-opt-${code}`))
        .map((i) => i.value.trim())
        .filter(Boolean);

    const tfVal = document.getElementById("qTfCorrectSelect").value;
    const payload = {
      format: fmt,
      topic_i18n: {
        en: document.getElementById("qTopicEn").value.trim(),
        az: document.getElementById("qTopicAz").value.trim(),
        tr: document.getElementById("qTopicTr").value.trim(),
      },
      prompt_i18n: {
        en: document.getElementById("qPromptEn").value.trim(),
        az: document.getElementById("qPromptAz").value.trim(),
        tr: document.getElementById("qPromptTr").value.trim(),
      },
      options_i18n:
        fmt === "mcq"
          ? { en: getMcqOpts("en"), az: getMcqOpts("az"), tr: getMcqOpts("tr") }
          : fmt === "tf"
          ? { en: ["True", "False"], az: ["Doğru", "Yanlış"], tr: ["Doğru", "Yanlış"] }
          : { en: [], az: [], tr: [] },
      correct_answer_i18n:
        fmt === "tf"
          ? { en: tfVal, az: tfVal, tr: tfVal }
          : {
              en: document.getElementById("qCorrectEn").value.trim(),
              az: document.getElementById("qCorrectAz").value.trim(),
              tr: document.getElementById("qCorrectTr").value.trim(),
            },
      explanation_i18n: {
        en: document.getElementById("qExplainEn").value.trim(),
        az: document.getElementById("qExplainAz").value.trim(),
        tr: document.getElementById("qExplainTr").value.trim(),
      },
    };

    try {
      if (editId) {
        await api(`/api/teacher/questions/${editId}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
      } else {
        await api("/api/teacher/questions", {
          method: "POST",
          body: JSON.stringify(payload),
        });
      }
      resetQuestionForm();
      await loadTeacherQuestions();
    } catch (err) {
      alert(err.message);
    }
  });

  document.getElementById("saveTeacherThresholdBtn").addEventListener("click", async () => {
    const raw = Number(document.getElementById("teacherThresholdInput").value);
    const val = Number.isFinite(raw) ? raw : 65;
    await window.noiseController.saveThreshold(val);
    const savedBadge = document.getElementById("teacherThresholdSaved");
    savedBadge.classList.remove("hidden");
    setTimeout(() => savedBadge.classList.add("hidden"), 2500);
  });

  // --- PWA Install, iOS Safari Guide & Offline Pack ---
  let deferredInstallPrompt = null;
  let cachedOfflineQuestions = [];
  const installBtn = document.getElementById("installAppBtn");
  const installModal = document.getElementById("installModal");
  const offlineBanner = document.getElementById("offlineBanner");

  function isIosDevice() {
    return /iphone|ipad|ipod/i.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }

  function normalizeOfflineText(raw) {
    return String(raw ?? "")
      .replace(/İ/g, "i")
      .replace(/\u0307/g, "")
      .replace(/[’‘`]/g, "'")
      .trim()
      .toLowerCase()
      .replace(/[.,!?;:"'()\[\]{}\-_/\\]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function evaluateOfflineQuestion(q, submittedAnswer, lang) {
    if (!q || !q.correct_answer_i18n) return null;
    const expRaw = String(window.pickI18n(q.correct_answer_i18n, ""));
    let isCorrect = false;
    if (q.format === "tf" || q.format === "mcq") {
      isCorrect = normalizeOfflineText(submittedAnswer) === normalizeOfflineText(expRaw);
    } else {
      const sub = normalizeOfflineText(submittedAnswer);
      const variants = expRaw.split("|").map((v) => normalizeOfflineText(v)).filter(Boolean);
      isCorrect = Boolean(sub) && variants.includes(sub);
    }
    const expected_answer_i18n = {};
    ["en", "az", "tr"].forEach((code) => {
      const raw = String(q.correct_answer_i18n?.[code] || expRaw);
      expected_answer_i18n[code] = q.format === "typed" ? raw.split("|")[0].trim() : raw;
    });
    return {
      is_correct: isCorrect,
      scored_goal: isCorrect,
      expected_answer_i18n,
      explanation_i18n: q.explanation_i18n || {},
    };
  }

  function pickOfflineQuestion(fmt, excludeIds = []) {
    if (!cachedOfflineQuestions.length) return null;
    let pool = cachedOfflineQuestions;
    if (fmt && fmt !== "all") {
      const byFmt = pool.filter((q) => q.format === fmt);
      if (byFmt.length) pool = byFmt;
    }
    const filtered = pool.filter((q) => !excludeIds.includes(q.id));
    const finalPool = filtered.length ? filtered : pool;
    return finalPool[Math.floor(Math.random() * finalPool.length)] || null;
  }

  function syncOnlineStatus() {
    if (offlineBanner) {
      offlineBanner.classList.toggle("hidden", navigator.onLine);
    }
  }
  window.addEventListener("online", syncOnlineStatus);
  window.addEventListener("offline", syncOnlineStatus);
  syncOnlineStatus();

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
  });

  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
  });

  installBtn.addEventListener("click", async () => {
    if (deferredInstallPrompt && !isIosDevice()) {
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice.catch(() => {});
      deferredInstallPrompt = null;
    } else {
      const iosBox = document.getElementById("iosInstallGuide");
      const deskHint = document.getElementById("desktopInstallHint");
      if (iosBox && deskHint) {
        iosBox.classList.toggle("hidden", !isIosDevice());
        deskHint.classList.toggle("hidden", isIosDevice());
      }
      installModal.classList.remove("hidden");
    }
  });

  document.getElementById("installModalCloseBtn").addEventListener("click", () => {
    installModal.classList.add("hidden");
  });

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }

  // --- Utilities ---
  function computeStreak(mostRecentFirstBooleans) {
    let streak = 0;
    for (const ok of mostRecentFirstBooleans) {
      if (ok) streak += 1;
      else break;
    }
    return streak;
  }
  function escapeHtml(str) {
    return String(str ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }
  function escapeAttr(str) {
    return escapeHtml(str).replaceAll("'", "&#39;");
  }

  // --- Bootstrap ---
  async function init() {
    window.noiseController = window.initNoiseMeter({
      onThresholdPersist: async (val) => {
        try {
          await api("/api/settings/noise-threshold", {
            method: "PATCH",
            body: JSON.stringify({ noise_threshold: val }),
          });
        } catch (_err) {}
      },
    });

    try {
      const s = await api("/api/settings");
      window.noiseController.setThresholdFromServer(s.noise_threshold);
      document.getElementById("settingsBackendBadge").textContent =
        s.backend === "supabase" ? "Supabase Cloud PostgreSQL" : "Shared Server SQLite DB";
      document.getElementById("settingsTimezoneText").textContent = `${s.timezone} (${s.today_date})`;
    } catch (_err) {}

    if (state.authToken) {
      try {
        const me = await api("/api/auth/me");
        if (me.authenticated && me.role === "teacher") {
          state.role = "teacher";
          state.teacher = me.teacher;
          updateTeacherAuthUI();
          await Promise.all([loadTeacherStudents(), loadTeacherQuestions()]);
        } else if (me.authenticated && me.role === "student") {
          state.role = "student";
          applyStudentData(me);
        } else {
          state.authToken = "";
          localStorage.removeItem("penalty_auth_token");
        }
      } catch (_err) {
        state.authToken = "";
        localStorage.removeItem("penalty_auth_token");
      }
    }

    try {
      const pack = await api("/api/questions/offline-pack");
      cachedOfflineQuestions = pack.questions || [];
    } catch (_err) {}

    await loadLeaderboard();
    syncQuestionFormFields();
    applyTranslations();
  }

  init();
})();
