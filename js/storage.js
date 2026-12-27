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
    unlockedKites: 'sankranti_skykeeper_unlocked_kites_v1'
  };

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
    }
  };
})(window);
