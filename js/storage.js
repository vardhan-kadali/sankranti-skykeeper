/* ==========================================================================
   Sankranti Skykeeper — Safe LocalStorage Wrapper
   Works gracefully even if storage is disabled or blocked (e.g. private mode).
   ========================================================================== */
(function (root) {
  'use strict';

  const Sky = (root.Skykeeper = root.Skykeeper || {});

  const KEYS = {
    highScore: 'sankranti_skykeeper_highscore_v1',
    muted: 'sankranti_skykeeper_muted_v1',
    kite: 'sankranti_skykeeper_kite_v1',
    settings: 'sankranti_skykeeper_settings_v1',
    audio: 'sankranti_skykeeper_audio_v1',
    tutorialDone: 'sankranti_skykeeper_tutorial_v1',
    timeTrialBest: 'sankranti_skykeeper_timetrial_best_v1',
    introSeen: 'sankranti_skykeeper_intro_seen_v1',
    workshopCoins: 'sankranti_skykeeper_workshop_coins_v1',
    unlockedKites: 'sankranti_skykeeper_unlocked_kites_v1',
    dailyChallenges: 'sankranti_skykeeper_daily_challenges_v1',
    survivalBestTime: 'sankranti_skykeeper_survival_best_time_v1',
    survivalBestScore: 'sankranti_skykeeper_survival_best_score_v1',
    championship: 'sankranti_skykeeper_championship_v1'
  };

  function makeTournamentId() {
    return `champ_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function medalRank(id) {
    return id === 'gold' ? 3 : id === 'silver' ? 2 : id === 'bronze' ? 1 : 0;
  }

  function buildFreshChampionship(keep) {
    const prev = keep && typeof keep === 'object' ? keep : {};
    const earned = prev.medalsEarned && typeof prev.medalsEarned === 'object' ? prev.medalsEarned : {};
    const bestMedal = ['bronze', 'silver', 'gold'].includes(prev.bestMedal) ? prev.bestMedal : 'none';
    return {
      tournamentId: makeTournamentId(),
      results: {},
      nextRoundIdx: 0,
      totalScore: 0,
      medal: 'none',
      bonusClaimed: false,
      bonusAwarded: 0,
      claimedTournamentIds: Array.isArray(prev.claimedTournamentIds) ? prev.claimedTournamentIds.slice(-30) : [],
      rewardedRunIds: Array.isArray(prev.rewardedRunIds) ? prev.rewardedRunIds.slice(-80) : [],
      bestScore: typeof prev.bestScore === 'number' && Number.isFinite(prev.bestScore) && prev.bestScore >= 0
        ? Math.min(1000, Math.floor(prev.bestScore))
        : 0,
      bestMedal,
      medalsEarned: {
        bronze: earned.bronze === true || medalRank(bestMedal) >= 1,
        silver: earned.silver === true || medalRank(bestMedal) >= 2,
        gold: earned.gold === true || medalRank(bestMedal) >= 3
      }
    };
  }

  function sanitizeChampionship(parsed) {
    if (!parsed || typeof parsed !== 'object') return buildFreshChampionship(null);
    const rounds = Sky.CHAMPIONSHIP_ROUNDS || [];
    const results = {};
    const srcRes = parsed.results && typeof parsed.results === 'object' ? parsed.results : {};
    let total = 0;
    let nextIdx = 0;
    for (let i = 0; i < rounds.length; i++) {
      const def = rounds[i];
      const r = srcRes[def.id];
      if (!r || typeof r !== 'object' || r.abandoned === true) break;
      const clean = {
        roundId: def.id,
        runId: typeof r.runId === 'string' ? r.runId.trim() : '',
        score: Math.max(0, Math.floor(Number(r.score) || 0)),
        tokens: Math.max(0, Math.floor(Number(r.tokens) || 0)),
        maxCombo: Math.max(1, Math.min(5, Math.floor(Number(r.maxCombo) || 1))),
        duration: Math.max(0, Math.round((Number(r.duration) || 0) * 10) / 10),
        livesRemaining: Math.max(0, Math.min(4, Math.floor(Number(r.livesRemaining) || 0))),
        completedTarget: r.completedTarget === true,
        abandoned: false,
        maxPoints: def.weight
      };
      clean.champPoints = Sky.scoreChampionshipRound
        ? Sky.scoreChampionshipRound(def.id, clean)
        : Math.max(0, Math.min(def.weight, Math.floor(Number(r.champPoints) || 0)));
      results[def.id] = clean;
      total += clean.champPoints;
      nextIdx = i + 1;
    }

    const claimedIds = [];
    if (Array.isArray(parsed.claimedTournamentIds)) {
      const seen = new Set();
      for (const id of parsed.claimedTournamentIds) {
        if (typeof id === 'string' && id.trim() && !seen.has(id.trim())) seen.add(id.trim());
      }
      claimedIds.push(...Array.from(seen).slice(-30));
    }
    const rewardedRuns = [];
    if (Array.isArray(parsed.rewardedRunIds)) {
      const seenR = new Set();
      for (const id of parsed.rewardedRunIds) {
        if (typeof id === 'string' && id.trim() && !seenR.has(id.trim())) seenR.add(id.trim());
      }
      rewardedRuns.push(...Array.from(seenR).slice(-80));
    }

    const earnedSrc = parsed.medalsEarned && typeof parsed.medalsEarned === 'object' ? parsed.medalsEarned : {};
    const bestMedal = ['bronze', 'silver', 'gold'].includes(parsed.bestMedal) ? parsed.bestMedal : 'none';
    const allDone = rounds.length > 0 && nextIdx >= rounds.length;
    const tourId = typeof parsed.tournamentId === 'string' && parsed.tournamentId.trim()
      ? parsed.tournamentId.trim()
      : makeTournamentId();
    const medalObj = allDone && Sky.getChampionshipMedal ? Sky.getChampionshipMedal(total) : null;
    const bonusClaimed = Boolean(allDone && (parsed.bonusClaimed === true || claimedIds.includes(tourId)));
    return {
      tournamentId: tourId,
      results,
      nextRoundIdx: nextIdx,
      totalScore: Math.min(1000, total),
      medal: medalObj ? medalObj.id : 'none',
      bonusClaimed,
      bonusAwarded: bonusClaimed && medalObj ? medalObj.reward : 0,
      claimedTournamentIds: claimedIds,
      rewardedRunIds: rewardedRuns,
      bestScore: typeof parsed.bestScore === 'number' && Number.isFinite(parsed.bestScore) && parsed.bestScore >= 0
        ? Math.min(1000, Math.floor(parsed.bestScore))
        : 0,
      bestMedal,
      medalsEarned: {
        bronze: earnedSrc.bronze === true || medalRank(bestMedal) >= 1,
        silver: earnedSrc.silver === true || medalRank(bestMedal) >= 2,
        gold: earnedSrc.gold === true || medalRank(bestMedal) >= 3
      }
    };
  }

  function getLocalDateKey(dateObj) {
    const d = dateObj instanceof Date && !Number.isNaN(dateObj.getTime()) ? dateObj : new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function resolveDateKey(dateKey) {
    if (typeof dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateKey.trim())) {
      return dateKey.trim();
    }
    return getLocalDateKey();
  }

  function buildFreshDailyState(dateKey) {
    const defs = Sky.DAILY_CHALLENGES || [];
    const challenges = {};
    for (const def of defs) {
      challenges[def.id] = {
        id: def.id,
        progress: 0,
        completed: false,
        rewarded: false
      };
    }
    return {
      date: dateKey,
      challenges,
      completedRunIds: [],
      earnedCoins: 0
    };
  }

  function sanitizeDailyState(parsed, dateKey) {
    const fresh = buildFreshDailyState(dateKey);
    if (!parsed || typeof parsed !== 'object' || parsed.date !== dateKey) {
      return fresh;
    }
    const defs = Sky.DAILY_CHALLENGES || [];
    const srcMap = parsed.challenges && typeof parsed.challenges === 'object' ? parsed.challenges : {};
    let earned = 0;
    for (const def of defs) {
      const entry = srcMap[def.id];
      if (!entry || typeof entry !== 'object') continue;
      const rawProg = entry.progress;
      const cleanProg = (typeof rawProg === 'number' && Number.isFinite(rawProg) && rawProg >= 0)
        ? Math.min(def.target, Math.floor(rawProg))
        : 0;
      const rewarded = entry.rewarded === true;
      const completed = Boolean(rewarded || cleanProg >= def.target || entry.completed === true);
      fresh.challenges[def.id] = {
        id: def.id,
        progress: completed ? def.target : cleanProg,
        completed,
        rewarded
      };
      if (rewarded) {
        earned += Math.max(0, Math.floor(Number(def.reward) || 0));
      }
    }
    if (Array.isArray(parsed.completedRunIds)) {
      const seen = new Set();
      for (const id of parsed.completedRunIds) {
        if (typeof id === 'string' && id.trim() && !seen.has(id.trim())) {
          seen.add(id.trim());
        }
      }
      fresh.completedRunIds = Array.from(seen).slice(-50);
    }
    fresh.earnedCoins = earned;
    return fresh;
  }

  Sky.getLocalDateKey = getLocalDateKey;

  const DEFAULT_AUDIO = {
    musicEnabled: true,
    sfxEnabled: true,
    musicVolume: 0.55,
    sfxVolume: 0.78
  };

  const DEFAULT_SETTINGS = {
    highContrastString: false,
    touchMode: 'auto', // 'auto' | 'on' | 'off'
    reducedEffects: false
  };

  function safeGet(key) {
    try {
      return root.localStorage ? root.localStorage.getItem(key) : null;
    } catch (_) {
      return null;
    }
  }

  function safeSet(key, value) {
    try {
      if (root.localStorage) {
        root.localStorage.setItem(key, String(value));
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  Sky.Storage = {
    getHighScore() {
      const raw = safeGet(KEYS.highScore);
      const num = raw ? parseInt(raw, 10) : 0;
      return Number.isFinite(num) && num >= 0 ? num : 0;
    },

    setHighScore(score) {
      const clean = Math.max(0, Math.floor(Number(score) || 0));
      return safeSet(KEYS.highScore, clean);
    },

    resetHighScore() {
      return safeSet(KEYS.highScore, 0);
    },

    getTimeTrialBest() {
      const raw = safeGet(KEYS.timeTrialBest);
      if (!raw || !/^\d+$/.test(raw.trim())) return 0;
      const num = parseInt(raw.trim(), 10);
      return Number.isFinite(num) && num >= 0 ? num : 0;
    },

    setTimeTrialBest(score) {
      const clean = Math.max(0, Math.floor(Number(score) || 0));
      return safeSet(KEYS.timeTrialBest, clean);
    },

    getSurvivalBestTime() {
      const raw = safeGet(KEYS.survivalBestTime);
      if (!raw || !/^\d+(\.\d+)?$/.test(raw.trim())) return 0;
      const num = parseFloat(raw.trim());
      return Number.isFinite(num) && num >= 0 ? Math.round(num * 10) / 10 : 0;
    },

    setSurvivalBestTime(seconds) {
      const val = Number(seconds);
      const clean = Number.isFinite(val) && val > 0 ? Math.round(val * 10) / 10 : 0;
      return safeSet(KEYS.survivalBestTime, clean);
    },

    getSurvivalBestScore() {
      const raw = safeGet(KEYS.survivalBestScore);
      if (!raw || !/^\d+$/.test(raw.trim())) return 0;
      const num = parseInt(raw.trim(), 10);
      return Number.isFinite(num) && num >= 0 ? num : 0;
    },

    setSurvivalBestScore(score) {
      const clean = Math.max(0, Math.floor(Number(score) || 0));
      return safeSet(KEYS.survivalBestScore, clean);
    },

    isMuted() {
      return safeGet(KEYS.muted) === '1';
    },

    setMuted(muted) {
      return safeSet(KEYS.muted, muted ? '1' : '0');
    },

    getSelectedKite() {
      const raw = safeGet(KEYS.kite);
      return raw && Sky.KITE_LIVERIES && Sky.KITE_LIVERIES[raw] ? raw : 'surya';
    },

    setSelectedKite(id) {
      if (Sky.KITE_LIVERIES && Sky.KITE_LIVERIES[id]) {
        return safeSet(KEYS.kite, id);
      }
      return false;
    },

    getSettings() {
      const raw = safeGet(KEYS.settings);
      if (!raw) return Object.assign({}, DEFAULT_SETTINGS);
      try {
        const parsed = JSON.parse(raw);
        return {
          highContrastString: Boolean(parsed && parsed.highContrastString),
          touchMode: parsed && ['auto', 'on', 'off'].includes(parsed.touchMode) ? parsed.touchMode : 'auto',
          reducedEffects: Boolean(parsed && parsed.reducedEffects)
        };
      } catch (_) {
        return Object.assign({}, DEFAULT_SETTINGS);
      }
    },

    setSettings(settings) {
      const clean = {
        highContrastString: Boolean(settings && settings.highContrastString),
        touchMode: settings && ['auto', 'on', 'off'].includes(settings.touchMode) ? settings.touchMode : 'auto',
        reducedEffects: Boolean(settings && settings.reducedEffects)
      };
      return safeSet(KEYS.settings, JSON.stringify(clean));
    },

    getAudioPrefs() {
      const raw = safeGet(KEYS.audio);
      const legacyMuted = safeGet(KEYS.muted) === '1';
      if (!raw) {
        return {
          musicEnabled: !legacyMuted,
          sfxEnabled: !legacyMuted,
          musicVolume: DEFAULT_AUDIO.musicVolume,
          sfxVolume: DEFAULT_AUDIO.sfxVolume
        };
      }
      try {
        const p = JSON.parse(raw);
        const clampVol = (v, fallback) => {
          const n = Number(v);
          return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fallback;
        };
        return {
          musicEnabled: p && typeof p.musicEnabled === 'boolean' ? p.musicEnabled : true,
          sfxEnabled: p && typeof p.sfxEnabled === 'boolean' ? p.sfxEnabled : true,
          musicVolume: clampVol(p && p.musicVolume, DEFAULT_AUDIO.musicVolume),
          sfxVolume: clampVol(p && p.sfxVolume, DEFAULT_AUDIO.sfxVolume)
        };
      } catch (_) {
        return Object.assign({}, DEFAULT_AUDIO);
      }
    },

    setAudioPrefs(prefs) {
      const clampVol = (v, fallback) => {
        const n = Number(v);
        return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fallback;
      };
      const clean = {
        musicEnabled: prefs && typeof prefs.musicEnabled === 'boolean' ? prefs.musicEnabled : true,
        sfxEnabled: prefs && typeof prefs.sfxEnabled === 'boolean' ? prefs.sfxEnabled : true,
        musicVolume: clampVol(prefs && prefs.musicVolume, DEFAULT_AUDIO.musicVolume),
        sfxVolume: clampVol(prefs && prefs.sfxVolume, DEFAULT_AUDIO.sfxVolume)
      };
      return safeSet(KEYS.audio, JSON.stringify(clean));
    },

    isTutorialDone() {
      return safeGet(KEYS.tutorialDone) === '1';
    },

    setTutorialDone(done) {
      return safeSet(KEYS.tutorialDone, done ? '1' : '0');
    },

    isIntroSeen() {
      return safeGet(KEYS.introSeen) === '1';
    },

    setIntroSeen(seen) {
      return safeSet(KEYS.introSeen, seen ? '1' : '0');
    },

    getWorkshopCoins() {
      const raw = safeGet(KEYS.workshopCoins);
      if (!raw || !/^\d+$/.test(raw.trim())) return 0;
      const num = parseInt(raw.trim(), 10);
      return Number.isFinite(num) && num >= 0 ? num : 0;
    },

    addWorkshopCoins(delta) {
      const gain = Math.floor(Number(delta) || 0);
      const current = this.getWorkshopCoins();
      if (gain <= 0) return current;
      const next = Math.max(0, current + gain);
      safeSet(KEYS.workshopCoins, next);
      return next;
    },

    getUnlockedKites() {
      const base = new Set(['surya']);
      // Preserve legacy selected starter livery if player picked mayur/gulal before Workshop V1
      const savedKite = safeGet(KEYS.kite);
      if (savedKite === 'mayur' || savedKite === 'gulal') {
        base.add(savedKite);
      }
      const raw = safeGet(KEYS.unlockedKites);
      if (raw) {
        try {
          const arr = JSON.parse(raw);
          if (Array.isArray(arr)) {
            for (const id of arr) {
              if (typeof id === 'string' && Sky.KITE_LIVERIES && Sky.KITE_LIVERIES[id]) {
                base.add(id);
              }
            }
          }
        } catch (_) {
          // Corrupt storage safely falls back to defaults.
        }
      }
      return Array.from(base);
    },

    isKiteUnlocked(id) {
      return this.getUnlockedKites().includes(id);
    },

    unlockKiteWithCoins(id) {
      const def = Sky.KITE_LIVERIES && Sky.KITE_LIVERIES[id];
      const unlocked = this.getUnlockedKites();
      const coins = this.getWorkshopCoins();
      if (!def) {
        return { ok: false, reason: 'invalid_kite', coins, unlocked };
      }
      if (unlocked.includes(id)) {
        return { ok: false, reason: 'already_unlocked', coins, unlocked };
      }
      const price = Math.max(0, Math.floor(Number(def.price) || 0));
      if (coins < price) {
        return { ok: false, reason: 'insufficient_coins', coins, unlocked };
      }
      const newCoins = Math.max(0, coins - price);
      const nextUnlocked = unlocked.concat([id]);
      safeSet(KEYS.workshopCoins, newCoins);
      safeSet(KEYS.unlockedKites, JSON.stringify(nextUnlocked));
      return { ok: true, coins: newCoins, unlocked: nextUnlocked, price };
    },

    getLocalDateKey(dateObj) {
      return getLocalDateKey(dateObj);
    },

    getDailyChallenges(dateKey) {
      const key = resolveDateKey(dateKey);
      const raw = safeGet(KEYS.dailyChallenges);
      if (!raw) return buildFreshDailyState(key);
      try {
        return sanitizeDailyState(JSON.parse(raw), key);
      } catch (_) {
        return buildFreshDailyState(key);
      }
    },

    recordDailyChallengeRun(runResult, dateKey) {
      const key = resolveDateKey(dateKey);
      const state = this.getDailyChallenges(key);
      const currentCoins = this.getWorkshopCoins();
      if (
        !runResult ||
        typeof runResult !== 'object' ||
        runResult.completed !== true ||
        runResult.isRace === true ||
        typeof runResult.runId !== 'string' ||
        !runResult.runId.trim()
      ) {
        return { state, newlyCompleted: [], coinsAwarded: 0, coins: currentCoins, ignored: true };
      }

      const runId = runResult.runId.trim();
      if (state.completedRunIds.includes(runId)) {
        return { state, newlyCompleted: [], coinsAwarded: 0, coins: currentCoins, duplicate: true };
      }

      const isTimeTrial = runResult.mode === 'time_trial';
      const tokens = Math.max(0, Math.floor(Number(runResult.tokensCollected) || 0));
      const score = Math.max(0, Math.floor(Number(runResult.score) || 0));
      const defs = Sky.DAILY_CHALLENGES || [];
      const newlyCompleted = [];
      let coinsAwarded = 0;

      for (const def of defs) {
        const entry = state.challenges[def.id] || {
          id: def.id,
          progress: 0,
          completed: false,
          rewarded: false
        };
        if (def.id === 'kite_collector') {
          entry.progress = Math.max(entry.progress, Math.min(def.target, tokens));
        } else if (def.id === 'time_trial_ace' && isTimeTrial) {
          entry.progress = Math.max(entry.progress, Math.min(def.target, score));
        } else if (def.id === 'festival_flyer') {
          entry.progress = Math.min(def.target, entry.progress + 1);
        }
        if (entry.progress >= def.target) {
          entry.completed = true;
          entry.progress = def.target;
          if (!entry.rewarded) {
            entry.rewarded = true;
            const gain = Math.max(0, Math.floor(Number(def.reward) || 0));
            coinsAwarded += gain;
            newlyCompleted.push(def);
          }
        }
        state.challenges[def.id] = entry;
      }

      state.completedRunIds = state.completedRunIds.concat([runId]).slice(-50);
      state.earnedCoins = defs.reduce(
        (sum, d) => sum + (state.challenges[d.id] && state.challenges[d.id].rewarded ? Math.max(0, Math.floor(Number(d.reward) || 0)) : 0),
        0
      );

      // Persist rewarded flags BEFORE crediting coins so a reload can never pay twice.
      const saved = safeSet(KEYS.dailyChallenges, JSON.stringify(state));
      const nextCoins = (coinsAwarded > 0 && saved) ? this.addWorkshopCoins(coinsAwarded) : currentCoins;
      return { state, newlyCompleted, coinsAwarded: saved ? coinsAwarded : 0, coins: nextCoins, saved };
    },

    getChampionship() {
      const raw = safeGet(KEYS.championship);
      if (!raw) return buildFreshChampionship(null);
      try {
        return sanitizeChampionship(JSON.parse(raw));
      } catch (_) {
        return buildFreshChampionship(null);
      }
    },

    startNewChampionship() {
      const prev = this.getChampionship();
      const fresh = buildFreshChampionship(prev);
      safeSet(KEYS.championship, JSON.stringify(fresh));
      return fresh;
    },

    recordChampionshipRound(roundId, rawStats) {
      const rounds = Sky.CHAMPIONSHIP_ROUNDS || [];
      const state = this.getChampionship();
      const idx = rounds.findIndex((r) => r.id === roundId);
      const currentCoins = this.getWorkshopCoins();
      if (idx < 0 || idx !== state.nextRoundIdx || state.results[roundId]) {
        return { state, roundResult: null, tokenCoins: 0, medalBonus: 0, isNewBest: false, coins: currentCoins, ignored: true };
      }
      const s = rawStats || {};
      const runId = typeof s.runId === 'string' && s.runId.trim() ? s.runId.trim() : `${state.tournamentId}_${roundId}`;
      if (state.rewardedRunIds.includes(runId)) {
        return { state, roundResult: state.results[roundId] || null, tokenCoins: 0, medalBonus: 0, isNewBest: false, coins: currentCoins, duplicate: true };
      }

      const def = rounds[idx];
      const roundResult = {
        roundId: def.id,
        runId,
        score: Math.max(0, Math.floor(Number(s.score) || 0)),
        tokens: Math.max(0, Math.floor(Number(s.tokens) || 0)),
        maxCombo: Math.max(1, Math.min(5, Math.floor(Number(s.maxCombo) || 1))),
        duration: Math.max(0, Math.round((Number(s.duration) || 0) * 10) / 10),
        livesRemaining: Math.max(0, Math.min(4, Math.floor(Number(s.livesRemaining) || 0))),
        completedTarget: s.completedTarget === true,
        abandoned: false,
        maxPoints: def.weight,
        champPoints: Sky.scoreChampionshipRound ? Sky.scoreChampionshipRound(def.id, s) : 0
      };
      state.results[def.id] = roundResult;
      state.nextRoundIdx = idx + 1;
      state.totalScore = rounds.reduce((sum, r) => sum + (state.results[r.id] ? state.results[r.id].champPoints : 0), 0);
      state.rewardedRunIds = state.rewardedRunIds.concat([runId]).slice(-80);

      let tokenCoins = roundResult.tokens;
      let medalBonus = 0;
      let isNewBest = false;
      if (state.nextRoundIdx >= rounds.length && Sky.getChampionshipMedal) {
        const medal = Sky.getChampionshipMedal(state.totalScore);
        state.medal = medal.id;
        if (state.totalScore > state.bestScore) {
          state.bestScore = state.totalScore;
          isNewBest = true;
        }
        if (medalRank(medal.id) > medalRank(state.bestMedal)) {
          state.bestMedal = medal.id;
        }
        state.medalsEarned[medal.id] = true;
        if (!state.bonusClaimed && !state.claimedTournamentIds.includes(state.tournamentId)) {
          state.bonusClaimed = true;
          state.bonusAwarded = medal.reward;
          state.claimedTournamentIds = state.claimedTournamentIds.concat([state.tournamentId]).slice(-30);
          medalBonus = medal.reward;
        }
      }

      // Persist tournament completion & bonusClaimed BEFORE crediting Workshop Coins.
      const saved = safeSet(KEYS.championship, JSON.stringify(state));
      const gain = saved ? (tokenCoins + medalBonus) : 0;
      const nextCoins = gain > 0 ? this.addWorkshopCoins(gain) : currentCoins;
      return { state, roundResult, tokenCoins: saved ? tokenCoins : 0, medalBonus: saved ? medalBonus : 0, isNewBest, coins: nextCoins, saved };
    }
  };
})(window);
