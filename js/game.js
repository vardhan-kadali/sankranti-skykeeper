/* ==========================================================================
   Sankranti Skykeeper — Core Game Controller & Loop
   ========================================================================== */
(function (root) {
  'use strict';

  const Sky = (root.Skykeeper = root.Skykeeper || {});
  const P = Sky.PHYSICS;
  const { clamp, lerp, rand } = Sky.math;

  function formatTime(sec) {
    const clean = Math.max(0, Math.ceil(sec));
    const m = Math.floor(clean / 60);
    const s = clean % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  }

  class SankrantiGame {
    constructor() {
      this.canvas = document.getElementById('game-canvas');
      if (!this.canvas || !this.canvas.getContext) {
        throw new Error('HTML5 Canvas 2D is not supported in this browser.');
      }

      this.renderer = new Sky.GameRenderer(this.canvas);
      this.wind = new Sky.entities.WindSystem();
      this.kite = new Sky.entities.PlayerKite();
      this.missions = new Sky.entities.MissionManager();

      // Viewport & world geometry
      this.viewW = window.innerWidth;
      this.viewH = window.innerHeight;
      this.scale = 1;
      this.worldW = 1280;
      this.worldH = 720;
      this.groundY = 598;
      this.anchor = { x: 640, y: 564 };
      this.bounds = { left: 90, right: 1190, top: 96, bottom: 510 };
      this.isTouch = false;
      this.isPhoneViewport = false;
      this.isPhoneLandscape = false;
      this._pausedByOrientation = false;
      this._orientationGateActive = false;

      // Persistent preferences & settings
      this.highScore = Sky.Storage.getHighScore();
      this.timeTrialBest = Sky.Storage.getTimeTrialBest ? Sky.Storage.getTimeTrialBest() : 0;
      this.survivalBestTime = Sky.Storage.getSurvivalBestTime ? Sky.Storage.getSurvivalBestTime() : 0;
      this.survivalBestScore = Sky.Storage.getSurvivalBestScore ? Sky.Storage.getSurvivalBestScore() : 0;
      this.championship = Sky.Storage.getChampionship ? Sky.Storage.getChampionship() : null;
      this.leaderboard = Sky.LeaderboardManager ? new Sky.LeaderboardManager() : null;
      this.lbMode = 'time_trial';
      this.lbPeriod = 'weekly';
      this.lbOffset = 0;
      this.lbSelectedAvatar = 'surya_kite';
      this.lbLoadedRows = [];
      this.friends = Sky.FriendsManager ? new Sky.FriendsManager() : null;
      this.frTab = 'friends';
      this.frMode = 'time_trial';
      this.frPeriod = 'weekly';
      this.frPendingBlock = null;
      this.frBlockedOpen = false;
      this.frIncomingCount = 0;
      this.workshopCoins = Sky.Storage.getWorkshopCoins ? Sky.Storage.getWorkshopCoins() : 0;
      this.unlockedKites = Sky.Storage.getUnlockedKites ? Sky.Storage.getUnlockedKites() : ['surya'];
      this.runStartBest = this.highScore;
      this.beatBestThisRun = false;
      this._runCoinsAwarded = false;
      this._runCoinsEarned = 0;
      this._runSeq = 0;
      this._runId = '';
      this._runChallengesRecorded = false;
      this._runDailyCoins = 0;
      this.dailyChallenges = Sky.Storage.getDailyChallenges ? Sky.Storage.getDailyChallenges() : null;
      this.wsPreviewId = 'surya';
      this._wsRafId = 0;
      this._wsTime = 0;
      this._wsLastTs = 0;
      this.liveryId = Sky.Storage.getSelectedKite();
      if (!this.unlockedKites.includes(this.liveryId)) {
        this.liveryId = 'surya';
      }
      this.settings = Sky.Storage.getSettings();

      // Game state
      this.mode = 'start'; // start | playing | paused | celebration | gameover
      this.timeTrialMode = false;
      this.survivalMode = false;
      this.survivalTime = 0;
      this.survivalLevel = 1;
      this.survivalPeakLevel = 1;
      this._survivalFinished = false;
      this.championshipMode = false;
      this.champRoundDef = null;
      this._champRoundFinished = false;
      this._champLastNewBest = false;
      this.lastSoloMode = 'normal';
      this.intro = null;
      this.time = 0;
      this.lastFrameTs = 0;
      this.rafId = 0;
      this.hitstop = 0;
      this.shakeMag = 0;

      // Run metrics
      this.score = 0;
      this.stageScore = 0;
      this.stageIdx = 0;
      this.endless = false;
      this.endlessMilestoneNext = 350;
      this.lives = P.START_LIVES;
      this.timer = 50;
      this.timeFlown = 0;
      this.tokensCollected = 0;
      this.combo = 0;
      this.comboTimer = 0;
      this.maxCombo = 1;
      this.stageClearPause = 0;

      // Visual sky interpolation
      this.stageFrom = Sky.STAGES[0];
      this.stageTo = Sky.STAGES[0];
      this.stageBlend = 1;

      // World objects
      this.clouds = [];
      this.ambientKites = [];
      this.petals = [];
      this.mugguRings = [];
      this.tokens = [];
      this.rivals = [];
      this.birds = [];
      this.squalls = [];
      this.lanterns = [];
      this.buntings = [];
      this.particles = [];
      this.popups = [];
      this.fireworks = [];
      this.kiteTrail = [];
      this.snapFlash = 0;

      // Celebration & first-flight guide tracking
      this.lastStageBonus = 0;
      this.tutorialDone = Sky.Storage.isTutorialDone ? Sky.Storage.isTutorialDone() : false;
      this.tutorialStep = 0; // 0=steer, 1=slack, 2=collect
      this.tutorialProgress = 0;
      this.tutorialActive = false;
      this._lastScoreShown = 0;
      // Gameplay-first notification state: one compact HUD notice, never a stack.
      this._noticeTimeout = 0;
      this._noticeLastText = '';
      this._noticeLastAt = 0;
      this._noticePriority = 0;

      // Optional Online Kite Race V1 state (false in solo mode)
      this.raceMode = false;
      this.raceMgr = null;
      this.raceRng = null;
      this.raceStartAtMs = 0;
      this.raceEndAtMs = 0;
      this.raceStunTimer = 0;
      this.raceRoundActive = 0;
      this.raceLastCountShown = '';
      this.raceSubmitted = false;
      this.raceSeed = 0;
      this.raceLastSlot = -1;

      // Spawn timers
      this.tokenSpawn = 0.8;
      this.rivalSpawn = 2.6;
      this.birdSpawn = 5.0;
      this.squallSpawn = 7.0;
      this.lanternSpawn = 3.0;
      this.fireworkSpawn = 1.6;

      // Inputs
      this.keys = Object.create(null);
      this.joyInput = { x: 0, y: 0, active: false, pointerId: null, originX: 0, originY: 0 };
      this.touchSlack = false;
      this.howtoReturnMode = null;
      this.resetArmed = false;
      this.resetTimer = 0;

      // UI cache
      this._ui = {};
      this._cacheUI();
      this._detectTouch();
      this._bindEvents();
      this._resize();

      this.clouds = Sky.entities.createClouds(this.worldW, this.worldH);
      this.ambientKites = Sky.entities.createAmbientKites(this.worldW, this.groundY);
      this.petals = Sky.entities.createPetals(this.worldW, this.worldH);
      this.wind.reset(Sky.STAGES[0]);
      this.kite.reset(this.anchor.x, this.bounds.top + (this.bounds.bottom - this.bounds.top) * 0.42);
      this._syncStartUI();
      this._syncMuteIcon();
      this._syncSettingsUI();
      this._renderLives();

      if (Sky.StoryIntro && this._ui['intro-overlay']) {
        this.intro = new Sky.StoryIntro({
          overlay: this._ui['intro-overlay'],
          canvas: this._ui['intro-canvas'],
          skipBtn: this._ui['btn-intro-skip'],
          captionEl: this._ui['intro-caption'],
          onFinish: () => {
            if (Sky.Storage && Sky.Storage.setIntroSeen) {
              Sky.Storage.setIntroSeen(true);
            }
            this.mode = 'start';
            this._ui['screen-start'].classList.remove('hidden');
            this._syncStartUI();
            this._syncOrientationState();
            Sky.audio.playMusic('menu');
          }
        });
        if (!Sky.Storage.isIntroSeen || !Sky.Storage.isIntroSeen()) {
          this.playStoryIntro();
        }
      }

      this.lastFrameTs = performance.now();
      this.rafId = requestAnimationFrame((ts) => this._loop(ts));
    }

    _cacheUI() {
      const ids = [
        'hud', 'hud-score', 'hud-best', 'hud-tt-tokens', 'hud-tt-tokens-val', 'hud-combo', 'hud-lives',
        'hud-goal-label', 'hud-goal-text', 'hud-goal-fill',
        'hud-stage-num', 'hud-stage-name', 'hud-timer', 'hud-timer-pill',
        'hud-mission', 'hud-mission-icon', 'hud-mission-title', 'hud-mission-desc', 'hud-mission-meta', 'hud-mission-fill',
        'wind-arrow', 'hud-wind-dir', 'hud-wind-label', 'hud-wind-fill',
        'hud-tension-state', 'hud-tension-pct', 'hud-tension-fill', 'hud-tension-needle',
        'hud-shield-pill', 'tension-vignette',
        'btn-mute', 'icon-sound-on', 'icon-sound-off', 'btn-pause',
        'btn-start-mute', 'start-sound-on', 'start-sound-off',
        'screen-start', 'start-best', 'btn-play', 'btn-time-trial', 'btn-survival', 'btn-championship', 'start-champ-badge', 'btn-leaderboard', 'btn-friends', 'start-friends-badge', 'btn-workshop', 'btn-challenges', 'start-challenges-badge', 'btn-replay-story', 'btn-howto', 'btn-settings',
        'screen-friends', 'btn-fr-refresh', 'btn-fr-back', 'fr-req-badge', 'fr-msg', 'fr-disabled-note',
        'fr-block-confirm', 'fr-block-confirm-text', 'btn-fr-block-yes', 'btn-fr-block-no',
        'fr-panel-friends', 'fr-invites-section', 'fr-invites-list', 'fr-count-tag', 'fr-friends-list',
        'btn-fr-blocked-toggle', 'fr-blocked-list',
        'fr-panel-find', 'fr-search-input', 'btn-fr-search', 'fr-search-result',
        'fr-panel-requests', 'fr-req-incoming', 'fr-req-outgoing',
        'fr-panel-rank', 'fr-rivalry-card', 'fr-rivalry-text', 'fr-rivalry-modes', 'fr-lb-meta', 'fr-lb-rows',
        'screen-leaderboard', 'btn-lb-profile-toggle', 'btn-lb-refresh', 'lb-profile-panel', 'lb-name-input',
        'btn-lb-save-profile', 'lb-avatar-grid', 'lb-profile-msg', 'lb-body', 'lb-state', 'lb-rows',
        'btn-lb-more', 'lb-me-avatar', 'lb-me-name', 'lb-me-sub', 'lb-week-tag', 'btn-lb-back',
        'screen-championship', 'champ-kicker', 'champ-coins', 'champ-hub-view', 'champ-final-view',
        'champ-best-score', 'trophy-bronze', 'trophy-silver', 'trophy-gold', 'champ-rounds-list',
        'champ-progress-line', 'btn-champ-play', 'btn-champ-reset', 'btn-champ-back',
        'champ-medal-badge', 'champ-final-ribbon', 'champ-final-medal-title', 'champ-final-score-line',
        'champ-best-round', 'champ-bonus-coins', 'champ-token-coins', 'champ-final-best',
        'champ-final-rounds', 'btn-champ-replay', 'btn-champ-final-menu',
        'screen-workshop', 'ws-coins', 'ws-preview-canvas', 'ws-kite-name', 'ws-kite-desc', 'ws-kite-status',
        'btn-ws-action', 'ws-feedback', 'ws-collection', 'btn-workshop-back',
        'screen-challenges', 'dc-date', 'dc-coins', 'dc-remaining', 'dc-earned', 'dc-list', 'btn-challenges-back',
        'intro-overlay', 'intro-canvas', 'btn-intro-skip', 'intro-caption',
        'rotate-screen', 'btn-rotate-menu',
        'hud-notice', 'hud-notice-kicker', 'hud-notice-text',
        'screen-pause', 'pause-stage', 'pause-score', 'pause-tension',
        'btn-resume', 'btn-pause-howto', 'btn-pause-settings', 'btn-pause-restart', 'btn-pause-menu',
        'screen-celebration', 'celeb-score', 'celeb-best', 'celeb-bonus', 'celeb-rank', 'celeb-mission-count', 'celeb-missions-list',
        'btn-continue-endless', 'btn-celeb-menu',
        'screen-gameover', 'gameover-badge', 'gameover-kicker', 'gameover-title', 'gameover-reason',
        'go-score', 'go-score-label', 'go-best', 'go-best-label', 'go-bonus', 'go-bonus-label', 'go-rank', 'go-stage', 'go-stage-label', 'go-tokens', 'go-combo', 'go-time', 'go-time-label',
        'go-mission-count', 'go-missions-list',
        'btn-restart', 'btn-menu',
        'screen-howto', 'btn-howto-close', 'btn-reset-best',
        'screen-settings', 'btn-settings-close', 'btn-settings-reset',
        'set-music-btn', 'set-music-vol', 'set-music-vol-val',
        'set-sfx-btn', 'set-sfx-vol', 'set-sfx-vol-val',
        'set-contrast-btn', 'set-effects-btn', 'set-touch-btn',
        'joystick-zone', 'joystick-knob', 'slack-btn',
        'btn-race-open', 'hud-race-strip', 'race-conn-dot', 'race-opp-name', 'race-opp-score', 'race-opp-bar', 'race-opp-status',
        'race-countdown', 'race-countdown-text',
        'screen-race-menu', 'race-name-input', 'btn-race-create', 'race-code-input', 'btn-race-join', 'race-menu-msg', 'btn-race-menu-back',
        'screen-race-lobby', 'race-lobby-code', 'btn-race-copy',
        'race-seat-1', 'race-seat-1-name', 'race-seat-1-livery', 'race-seat-1-status',
        'race-seat-2', 'race-seat-2-name', 'race-seat-2-livery', 'race-seat-2-status',
        'race-lobby-msg', 'btn-race-ready', 'btn-race-start', 'btn-race-leave',
        'screen-race-pause', 'btn-race-resume', 'btn-race-settings', 'btn-race-forfeit',
        'screen-race-result', 'race-result-kicker', 'race-result-title', 'race-result-sub',
        'race-res-me-label', 'race-res-me-score', 'race-res-outcome', 'race-res-opp-label', 'race-res-opp-score',
        'race-res-meta', 'race-result-note', 'btn-race-rematch', 'btn-race-exit'
      ];
      for (const id of ids) {
        this._ui[id] = document.getElementById(id);
      }
      this._tensionDock = document.querySelector('.tension-dock');
      this._liveryBtns = Array.from(document.querySelectorAll('.livery-btn'));
    }

    _detectTouch() {
      if (this.settings.touchMode === 'on') {
        this._enableTouchUI();
        return;
      }
      if (this.settings.touchMode === 'off') {
        this.isTouch = false;
      this.isPhoneViewport = false;
      this.isPhoneLandscape = false;
      this._pausedByOrientation = false;
      this._orientationGateActive = false;
        document.body.classList.remove('is-touch');
        return;
      }
      const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
      if (coarse) {
        this._enableTouchUI();
      }
    }

    _enableTouchUI() {
      if (this.settings && this.settings.touchMode === 'off') return;
      if (this.isTouch) return;
      this.isTouch = true;
      document.body.classList.add('is-touch');
      this._resize();
    }

    _isPhoneDevice() {
      const coarse = Boolean(
        (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
        (window.matchMedia && window.matchMedia('(hover: none)').matches && (navigator.maxTouchPoints || 0) > 0)
      );
      if (!coarse) return false;
      const shortSide = Math.min(this.viewW, this.viewH);
      const longSide = Math.max(this.viewW, this.viewH);
      return shortSide <= 540 && longSide <= 1050;
    }

    _isPortrait() {
      return this.viewH > this.viewW;
    }

    async _requestLandscapeFullscreen() {
      if (!this._isPhoneDevice()) return false;
      try {
        const rootEl = document.documentElement;
        if (rootEl && rootEl.requestFullscreen && !document.fullscreenElement) {
          await rootEl.requestFullscreen({ navigationUI: 'hide' }).catch(() => rootEl.requestFullscreen());
        } else if (rootEl && rootEl.webkitRequestFullscreen && !document.webkitFullscreenElement) {
          rootEl.webkitRequestFullscreen();
        }
      } catch (_) {
        // Fullscreen unsupported or declined — safe to continue.
      }
      try {
        const scr = typeof screen !== 'undefined' ? screen : window.screen;
        if (scr && scr.orientation && typeof scr.orientation.lock === 'function') {
          await scr.orientation.lock('landscape');
          this._resize();
          return !this._isPortrait();
        }
      } catch (_) {
        // Orientation lock unsupported or rejected (e.g., iOS Safari) — fallback handles it.
      }
      return !this._isPortrait();
    }

    _syncOrientationState() {
      const phone = this._isPhoneDevice();
      const portrait = this._isPortrait();
      this.isPhoneViewport = phone;
      this.isPhoneLandscape = phone && !portrait;

      document.body.classList.toggle('is-phone-portrait', phone && portrait);
      document.body.classList.toggle('is-phone-landscape', phone && !portrait);

      const activeGameplay = this.mode === 'playing' || this.mode === 'race_countdown' || this._pausedByOrientation;
      const shouldGate = phone && portrait && activeGameplay && this.mode !== 'intro';
      this._orientationGateActive = shouldGate;

      if (this._ui && this._ui['rotate-screen']) {
        this._ui['rotate-screen'].classList.toggle('hidden', !shouldGate);
      }
      document.body.classList.toggle('needs-landscape', shouldGate);

      if (shouldGate) {
        this._resetJoystick();
        this.touchSlack = false;
        this.keys = Object.create(null);
        if (!this.raceMode && this.mode === 'playing') {
          this.mode = 'paused';
          this._pausedByOrientation = true;
          Sky.audio.setPaused(true);
          Sky.audio.updateAmbience(false, 0, 0);
        }
      } else if (this._pausedByOrientation && !portrait) {
        this._pausedByOrientation = false;
        if (this.mode === 'paused') {
          this.mode = 'playing';
          if (this._ui['screen-pause']) this._ui['screen-pause'].classList.add('hidden');
          this._syncTutorialUI();
          Sky.audio.setPaused(false);
          this.lastFrameTs = performance.now();
        }
      }
    }

    _resize() {
      const vp = window.visualViewport;
      const rect = this.canvas.parentElement
        ? this.canvas.parentElement.getBoundingClientRect()
        : { width: window.innerWidth, height: window.innerHeight };
      this.viewW = Math.max(320, Math.round(rect.width || (vp && vp.width) || window.innerWidth));
      this.viewH = Math.max(300, Math.round(rect.height || (vp && vp.height) || window.innerHeight));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      this.isPhoneViewport = this._isPhoneDevice();
      this.isPhoneLandscape = this.isPhoneViewport && !this._isPortrait();

      this.canvas.width = Math.round(this.viewW * dpr);
      this.canvas.height = Math.round(this.viewH * dpr);
      this.canvas.style.width = `${this.viewW}px`;
      this.canvas.style.height = `${this.viewH}px`;
      this.renderer.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Adaptive scale preserving comfortable sky & play corridor across desktop & mobile
      this.scale = Math.min(this.viewW / P.MIN_WORLD_W, this.viewH / P.MIN_WORLD_H);
      this.worldW = this.viewW / this.scale;
      this.worldH = this.viewH / this.scale;

      const touchTall = this.isTouch && this.worldH > 840;
      const groundMargin = this.isPhoneLandscape ? 168 : (touchTall ? P.TOUCH_GROUND_MARGIN : (this.isTouch ? 196 : P.GROUND_MARGIN));
      this.groundY = this.worldH - groundMargin;
      this.anchor = { x: this.worldW * 0.5, y: this.groundY - 34 };

      const halfW = Math.min(this.worldW * 0.5 - 38, P.MAX_PLAY_HALF_W);
      this.bounds = {
        left: this.worldW * 0.5 - halfW,
        right: this.worldW * 0.5 + halfW,
        top: this.worldW < 700 ? 168 : P.TOP_SAFE_Y,
        bottom: this.groundY - P.KITE_BOTTOM_CLEARANCE
      };

      // Clamp active kite inside new bounds safely
      this.kite.x = clamp(this.kite.x, this.bounds.left, this.bounds.right);
      this.kite.y = clamp(this.kite.y, this.bounds.top, this.bounds.bottom);
      if (this.buntings.length > 0) {
        this.buntings = Sky.entities.createBuntings(this.bounds, this.buntings.length);
      }
      for (const ring of this.mugguRings) {
        ring.x = clamp(ring.x, this.bounds.left + 48, this.bounds.right - 48);
        ring.y = clamp(ring.y, this.bounds.top + 44, this.bounds.bottom - 44);
      }
      if (this.ambientKites.length > 0) {
        for (const k of this.ambientKites) {
          k.y = clamp(k.y, 55, Math.max(120, this.groundY - 140));
        }
      }
      if (this._ui && this._ui['flight-hint']) {
        this._syncTutorialUI();
      }
      this._syncOrientationState();
    }

    _bindEvents() {
      const handleViewportChange = () => this._resize();
      window.addEventListener('resize', handleViewportChange);
      window.addEventListener('orientationchange', () => {
        setTimeout(handleViewportChange, 80);
        setTimeout(handleViewportChange, 260);
      });
      if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', handleViewportChange);
      }
      const scr = typeof screen !== 'undefined' ? screen : window.screen;
      if (scr && scr.orientation && typeof scr.orientation.addEventListener === 'function') {
        scr.orientation.addEventListener('change', handleViewportChange);
      }
      window.addEventListener('pointerdown', (e) => {
        Sky.audio.unlock();
        if (e.pointerType === 'touch') {
          this._enableTouchUI();
        }
      }, { passive: true });

      document.addEventListener('visibilitychange', () => {
        if (this.raceMode && this.raceMgr) {
          this.raceMgr.setAway(document.hidden);
          return;
        }
        if (document.hidden && this.mode === 'playing') {
          this.pauseGame();
        }
      });

      window.addEventListener('beforeunload', () => {
        if (this.raceMode && this.raceMgr) {
          this.raceMgr.leaveRoom().catch(() => {});
        }
      });

      // Keyboard controls
      window.addEventListener('keydown', (e) => {
        Sky.audio.unlock();
        const k = e.code;
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(k)) {
          e.preventDefault();
        }
        this.keys[k] = true;

        if (e.repeat) return;

        if (k === 'KeyM') {
          this.toggleMute();
          return;
        }

        if (k === 'Escape') {
          if (this._ui['screen-friends'] && !this._ui['screen-friends'].classList.contains('hidden')) {
            this.closeFriends();
          } else if (this._ui['screen-leaderboard'] && !this._ui['screen-leaderboard'].classList.contains('hidden')) {
            this.closeLeaderboard();
          } else if (this._ui['screen-championship'] && !this._ui['screen-championship'].classList.contains('hidden')) {
            this.closeChampionship();
          } else if (this._ui['screen-challenges'] && !this._ui['screen-challenges'].classList.contains('hidden')) {
            this.closeChallenges();
          } else if (this._ui['screen-workshop'] && !this._ui['screen-workshop'].classList.contains('hidden')) {
            this.closeWorkshop();
          } else if (!this._ui['screen-settings'].classList.contains('hidden')) {
            this.closeSettings();
          } else if (!this._ui['screen-howto'].classList.contains('hidden')) {
            this.closeHowTo();
          } else if (this.raceMode && this.mode === 'playing' && this._ui['screen-race-pause']) {
            this._ui['screen-race-pause'].classList.toggle('hidden');
          } else if (this.mode === 'playing' && !this.raceMode) {
            this.pauseGame();
          } else if (this.mode === 'paused') {
            this.resumeGame();
          }
          return;
        }

        if (k === 'KeyP' && (this.mode === 'playing' || this.mode === 'paused')) {
          if (!this._ui['screen-howto'].classList.contains('hidden') || !this._ui['screen-settings'].classList.contains('hidden')) return;
          if (this.raceMode) {
            if (this._ui['screen-race-pause']) this._ui['screen-race-pause'].classList.toggle('hidden');
            return;
          }
          if (this.mode === 'playing') this.pauseGame();
          else this.resumeGame();
          return;
        }

        if (k === 'Enter' && this.mode !== 'intro' && this._ui['screen-howto'].classList.contains('hidden') && this._ui['screen-settings'].classList.contains('hidden')
            && (!this._ui['screen-workshop'] || this._ui['screen-workshop'].classList.contains('hidden'))
            && (!this._ui['screen-challenges'] || this._ui['screen-challenges'].classList.contains('hidden'))
            && (!this._ui['screen-championship'] || this._ui['screen-championship'].classList.contains('hidden'))
            && (!this._ui['screen-leaderboard'] || this._ui['screen-leaderboard'].classList.contains('hidden'))
            && (!this._ui['screen-friends'] || this._ui['screen-friends'].classList.contains('hidden'))
            && (!this._ui['screen-race-menu'] || this._ui['screen-race-menu'].classList.contains('hidden'))
            && (!this._ui['screen-race-lobby'] || this._ui['screen-race-lobby'].classList.contains('hidden'))
            && (!this._ui['screen-race-result'] || this._ui['screen-race-result'].classList.contains('hidden'))) {
          if (this.mode === 'start') {
            this._requestLandscapeFullscreen();
            this.startGame();
          } else if (this.mode === 'gameover') {
            this._requestLandscapeFullscreen();
            if (this.lastSoloMode === 'time_trial') this.startTimeTrial();
            else if (this.lastSoloMode === 'survival') this.startSurvival();
            else this.startGame();
          } else if (this.mode === 'celebration') {
            this.continueEndless();
          }
        }
      });

      window.addEventListener('keyup', (e) => {
        this.keys[e.code] = false;
      });

      window.addEventListener('blur', () => {
        this.keys = Object.create(null);
        this.touchSlack = false;
        this._resetJoystick();
      });

      // Buttons
      this._ui['btn-play'].addEventListener('click', () => {
        Sky.audio.playClick();
        this._requestLandscapeFullscreen();
        this.startGame();
      });
      if (this._ui['btn-time-trial']) {
        this._ui['btn-time-trial'].addEventListener('click', () => {
          Sky.audio.playClick();
          this._requestLandscapeFullscreen();
          this.startTimeTrial();
        });
      }
      if (this._ui['btn-survival']) {
        this._ui['btn-survival'].addEventListener('click', () => {
          Sky.audio.playClick();
          this._requestLandscapeFullscreen();
          this.startSurvival();
        });
      }
      if (this._ui['btn-championship']) {
        this._ui['btn-championship'].addEventListener('click', () => {
          Sky.audio.playClick();
          this.openChampionship();
        });
        this._ui['btn-champ-back'].addEventListener('click', () => {
          Sky.audio.playClick();
          this.closeChampionship();
        });
        this._ui['btn-champ-final-menu'].addEventListener('click', () => {
          Sky.audio.playClick();
          this.closeChampionship();
        });
        this._ui['btn-champ-play'].addEventListener('click', () => {
          Sky.audio.playClick();
          this._requestLandscapeFullscreen();
          this.startNextChampionshipRound();
        });
        this._ui['btn-champ-reset'].addEventListener('click', () => {
          Sky.audio.playClick();
          this.restartChampionship();
        });
        this._ui['btn-champ-replay'].addEventListener('click', () => {
          Sky.audio.playClick();
          this.restartChampionship();
        });
      }
      if (this._ui['btn-leaderboard']) {
        this._ui['btn-leaderboard'].addEventListener('click', () => {
          Sky.audio.playClick();
          this.openLeaderboard();
        });
        this._ui['btn-lb-back'].addEventListener('click', () => {
          Sky.audio.playClick();
          this.closeLeaderboard();
        });
        this._ui['btn-lb-refresh'].addEventListener('click', () => {
          Sky.audio.playClick();
          this._loadLeaderboard(true);
        });
        this._ui['btn-lb-profile-toggle'].addEventListener('click', () => {
          Sky.audio.playClick();
          this._ui['lb-profile-panel'].classList.toggle('hidden');
        });
        this._ui['btn-lb-save-profile'].addEventListener('click', () => this._saveLeaderboardProfile());
        this._ui['btn-lb-more'].addEventListener('click', () => this._loadMoreLeaderboard());
        for (const tab of document.querySelectorAll('.lb-tab')) {
          tab.addEventListener('click', () => {
            Sky.audio.playClick();
            this.lbMode = tab.dataset.lbMode || 'time_trial';
            this._syncLbTabs();
            this._loadLeaderboard(false);
          });
        }
        for (const per of document.querySelectorAll('.lb-period')) {
          per.addEventListener('click', () => {
            Sky.audio.playClick();
            this.lbPeriod = per.dataset.lbPeriod || 'weekly';
            this._syncLbTabs();
            this._loadLeaderboard(false);
          });
        }
      }
      if (this._ui['btn-friends']) {
        this._ui['btn-friends'].addEventListener('click', () => {
          Sky.audio.playClick();
          this.openFriends();
        });
        this._ui['btn-fr-back'].addEventListener('click', () => {
          Sky.audio.playClick();
          this.closeFriends();
        });
        this._ui['btn-fr-refresh'].addEventListener('click', () => {
          Sky.audio.playClick();
          this._loadFriendsView();
        });
        this._ui['btn-fr-search'].addEventListener('click', () => this._searchFriend());
        this._ui['fr-search-input'].addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter') { ev.preventDefault(); this._searchFriend(); }
        });
        this._ui['btn-fr-blocked-toggle'].addEventListener('click', () => {
          Sky.audio.playClick();
          this.frBlockedOpen = !this.frBlockedOpen;
          this._ui['fr-blocked-list'].classList.toggle('hidden', !this.frBlockedOpen);
        });
        this._ui['btn-fr-block-yes'].addEventListener('click', () => this._confirmBlockPlayer());
        this._ui['btn-fr-block-no'].addEventListener('click', () => {
          Sky.audio.playClick();
          this.frPendingBlock = null;
          this._ui['fr-block-confirm'].classList.add('hidden');
        });
        for (const tab of document.querySelectorAll('.fr-tab')) {
          tab.addEventListener('click', () => {
            Sky.audio.playClick();
            this.frTab = tab.dataset.frTab || 'friends';
            this._setFrMsg('');
            this._syncFrTabs();
            this._loadFriendsView();
          });
        }
        for (const tab of document.querySelectorAll('.fr-lb-tab')) {
          tab.addEventListener('click', () => {
            Sky.audio.playClick();
            this.frMode = tab.dataset.frMode || 'time_trial';
            this._syncFrTabs();
            this._loadFriendsRank();
          });
        }
        for (const per of document.querySelectorAll('.fr-lb-period')) {
          per.addEventListener('click', () => {
            Sky.audio.playClick();
            this.frPeriod = per.dataset.frPeriod || 'weekly';
            this._syncFrTabs();
            this._loadFriendsRank();
          });
        }
      }
      if (this._ui['btn-workshop']) {
        this._ui['btn-workshop'].addEventListener('click', () => {
          Sky.audio.playClick();
          this.openWorkshop();
        });
        this._ui['btn-workshop-back'].addEventListener('click', () => {
          Sky.audio.playClick();
          this.closeWorkshop();
        });
        this._ui['btn-ws-action'].addEventListener('click', () => this._handleWorkshopAction());
      }
      if (this._ui['btn-challenges']) {
        this._ui['btn-challenges'].addEventListener('click', () => {
          Sky.audio.playClick();
          this.openChallenges();
        });
        this._ui['btn-challenges-back'].addEventListener('click', () => {
          Sky.audio.playClick();
          this.closeChallenges();
        });
      }
      if (this._ui['btn-replay-story']) {
        this._ui['btn-replay-story'].addEventListener('click', () => {
          Sky.audio.unlock();
          Sky.audio.playClick();
          this.playStoryIntro();
        });
      }
      if (this._ui['btn-rotate-menu']) {
        this._ui['btn-rotate-menu'].addEventListener('click', () => {
          Sky.audio.playClick();
          this.goToMenu();
        });
      }
      if (this._ui['btn-race-open']) {
        this._ui['btn-race-open'].addEventListener('click', () => {
          Sky.audio.playClick();
          this.openRaceMenu();
        });
        this._ui['btn-race-menu-back'].addEventListener('click', () => {
          Sky.audio.playClick();
          this.goToMenu();
        });
        this._ui['btn-race-create'].addEventListener('click', () => this._raceCreate());
        this._ui['btn-race-join'].addEventListener('click', () => this._raceJoin());
        this._ui['btn-race-copy'].addEventListener('click', () => this._raceCopyCode());
        this._ui['btn-race-ready'].addEventListener('click', () => this._raceToggleReady());
        this._ui['btn-race-start'].addEventListener('click', () => this._raceHostStart());
        this._ui['btn-race-leave'].addEventListener('click', () => this._raceLeaveToMenu());
        this._ui['btn-race-resume'].addEventListener('click', () => {
          Sky.audio.playClick();
          this._ui['screen-race-pause'].classList.add('hidden');
        });
        this._ui['btn-race-settings'].addEventListener('click', () => {
          Sky.audio.playClick();
          this.openSettings();
        });
        this._ui['btn-race-forfeit'].addEventListener('click', () => this._raceLeaveToMenu());
        this._ui['btn-race-rematch'].addEventListener('click', () => this._raceRematch());
        this._ui['btn-race-exit'].addEventListener('click', () => this._raceLeaveToMenu());
      }
      this._ui['btn-howto'].addEventListener('click', () => {
        Sky.audio.playClick();
        this.openHowTo('start');
      });
      this._ui['btn-pause-howto'].addEventListener('click', () => {
        Sky.audio.playClick();
        this.openHowTo('paused');
      });
      this._ui['btn-howto-close'].addEventListener('click', () => {
        Sky.audio.playClick();
        this.closeHowTo();
      });
      this._ui['btn-settings'].addEventListener('click', () => {
        Sky.audio.playClick();
        this.openSettings();
      });
      this._ui['btn-pause-settings'].addEventListener('click', () => {
        Sky.audio.playClick();
        this.openSettings();
      });
      this._ui['btn-settings-close'].addEventListener('click', () => {
        Sky.audio.playClick();
        this.closeSettings();
      });
      this._ui['set-music-btn'].addEventListener('click', () => {
        Sky.audio.unlock();
        Sky.audio.setMusicEnabled(!Sky.audio.musicEnabled);
        Sky.audio.playClick();
        this._syncMuteIcon();
        this._syncSettingsUI();
      });
      this._ui['set-music-vol'].addEventListener('input', (e) => {
        Sky.audio.unlock();
        const pct = clamp(parseInt(e.target.value, 10) || 0, 0, 100);
        Sky.audio.setMusicVolume(pct / 100);
        this._ui['set-music-vol-val'].textContent = `${pct}%`;
      });
      this._ui['set-sfx-btn'].addEventListener('click', () => {
        Sky.audio.unlock();
        Sky.audio.setSfxEnabled(!Sky.audio.sfxEnabled);
        if (Sky.audio.sfxEnabled) Sky.audio.playClick();
        this._syncMuteIcon();
        this._syncSettingsUI();
      });
      this._ui['set-sfx-vol'].addEventListener('input', (e) => {
        Sky.audio.unlock();
        const pct = clamp(parseInt(e.target.value, 10) || 0, 0, 100);
        Sky.audio.setSfxVolume(pct / 100);
        this._ui['set-sfx-vol-val'].textContent = `${pct}%`;
      });
      this._ui['set-contrast-btn'].addEventListener('click', () => {
        Sky.audio.playClick();
        this.settings.highContrastString = !this.settings.highContrastString;
        Sky.Storage.setSettings(this.settings);
        this._syncSettingsUI();
      });
      this._ui['set-effects-btn'].addEventListener('click', () => {
        Sky.audio.playClick();
        this.settings.reducedEffects = !this.settings.reducedEffects;
        Sky.Storage.setSettings(this.settings);
        this._syncSettingsUI();
      });
      this._ui['set-touch-btn'].addEventListener('click', () => {
        Sky.audio.playClick();
        const order = ['auto', 'on', 'off'];
        const next = order[(order.indexOf(this.settings.touchMode) + 1) % order.length];
        this.settings.touchMode = next;
        Sky.Storage.setSettings(this.settings);
        if (next === 'on') {
          this.isTouch = true;
          document.body.classList.add('is-touch');
        } else if (next === 'off') {
          this.isTouch = false;
      this.isPhoneViewport = false;
      this.isPhoneLandscape = false;
      this._pausedByOrientation = false;
      this._orientationGateActive = false;
          document.body.classList.remove('is-touch');
        } else {
          this.isTouch = false;
      this.isPhoneViewport = false;
      this.isPhoneLandscape = false;
      this._pausedByOrientation = false;
      this._orientationGateActive = false;
          document.body.classList.remove('is-touch');
          this._detectTouch();
        }
        this._resize();
        this._syncSettingsUI();
      });
      this._ui['btn-continue-endless'].addEventListener('click', () => {
        Sky.audio.playClick();
        this._requestLandscapeFullscreen();
        this.continueEndless();
      });
      this._ui['btn-celeb-menu'].addEventListener('click', () => {
        Sky.audio.playClick();
        this.goToMenu();
      });
      this._ui['btn-mute'].addEventListener('click', () => this.toggleMute());
      if (this._ui['btn-start-mute']) {
        this._ui['btn-start-mute'].addEventListener('click', () => this.toggleMute());
      }
      if (this._ui['btn-skip-hint']) {
        this._ui['btn-skip-hint'].addEventListener('click', () => {
          Sky.audio.playClick();
          this._finishTutorial();
        });
      }
      this._ui['btn-pause'].addEventListener('click', () => {
        Sky.audio.playClick();
        if (this.raceMode && this.mode === 'playing' && this._ui['screen-race-pause']) {
          this._ui['screen-race-pause'].classList.toggle('hidden');
          return;
        }
        if (this.mode === 'playing') this.pauseGame();
        else if (this.mode === 'paused') this.resumeGame();
      });
      this._ui['btn-resume'].addEventListener('click', () => {
        Sky.audio.playClick();
        this.resumeGame();
      });
      this._ui['btn-pause-restart'].addEventListener('click', () => {
        Sky.audio.playClick();
        this._requestLandscapeFullscreen();
        if (this.championshipMode) this.startNextChampionshipRound();
        else if (this.timeTrialMode) this.startTimeTrial();
        else if (this.survivalMode) this.startSurvival();
        else this.startGame();
      });
      this._ui['btn-pause-menu'].addEventListener('click', () => {
        Sky.audio.playClick();
        this.goToMenu();
      });
      this._ui['btn-restart'].addEventListener('click', () => {
        Sky.audio.playClick();
        this._requestLandscapeFullscreen();
        if (this.lastSoloMode === 'time_trial') this.startTimeTrial();
        else if (this.lastSoloMode === 'survival') this.startSurvival();
        else this.startGame();
      });
      this._ui['btn-menu'].addEventListener('click', () => {
        Sky.audio.playClick();
        this.goToMenu();
      });

      // Inline two-step Reset Best Score confirmation (in both How To Play & Settings)
      const handleResetBest = (btn) => {
        Sky.audio.playClick();
        if (!this.resetArmed) {
          this.resetArmed = true;
          this.resetTimer = 3.2;
          btn.textContent = 'Click again to confirm reset';
        } else {
          this.resetArmed = false;
          Sky.Storage.resetHighScore();
          this.highScore = 0;
          this.runStartBest = 0;
          this.beatBestThisRun = false;
          this._syncStartUI();
          this._ui['hud-best'].textContent = '0';
          this._ui['btn-reset-best'].textContent = 'Best Score Cleared';
          this._ui['btn-settings-reset'].textContent = 'Best Score Cleared';
        }
      };
      this._ui['btn-reset-best'].addEventListener('click', () => handleResetBest(this._ui['btn-reset-best']));
      this._ui['btn-settings-reset'].addEventListener('click', () => handleResetBest(this._ui['btn-settings-reset']));

      // Kite livery selection
      for (const btn of this._liveryBtns) {
        btn.addEventListener('click', () => {
          const id = btn.dataset.kite;
          if (!Sky.KITE_LIVERIES[id]) return;
          Sky.audio.playClick();
          this.liveryId = id;
          Sky.Storage.setSelectedKite(id);
          this._syncLiveryButtons();
        });
      }

      // Touch Joystick (Pointer Events for clean multi-touch)
      const zone = this._ui['joystick-zone'];
      zone.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this._enableTouchUI();
        zone.setPointerCapture(e.pointerId);
        const r = zone.getBoundingClientRect();
        this.joyInput.active = true;
        this.joyInput.pointerId = e.pointerId;
        this.joyInput.originX = r.left + r.width * 0.5;
        this.joyInput.originY = r.top + r.height * 0.5;
        this._updateJoystick(e.clientX, e.clientY);
      });
      zone.addEventListener('pointermove', (e) => {
        if (!this.joyInput.active || e.pointerId !== this.joyInput.pointerId) return;
        e.preventDefault();
        this._updateJoystick(e.clientX, e.clientY);
      });
      const endJoy = (e) => {
        if (this.joyInput.pointerId === e.pointerId) {
          this._resetJoystick();
        }
      };
      zone.addEventListener('pointerup', endJoy);
      zone.addEventListener('pointercancel', endJoy);

      // Touch Slack button
      const slackBtn = this._ui['slack-btn'];
      slackBtn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this._enableTouchUI();
        slackBtn.setPointerCapture(e.pointerId);
        this.touchSlack = true;
        slackBtn.classList.add('active');
      });
      const endSlack = (e) => {
        e.preventDefault();
        this.touchSlack = false;
        slackBtn.classList.remove('active');
      };
      slackBtn.addEventListener('pointerup', endSlack);
      slackBtn.addEventListener('pointercancel', endSlack);
      slackBtn.addEventListener('pointerleave', () => {
        this.touchSlack = false;
        slackBtn.classList.remove('active');
      });
    }

    _updateJoystick(clientX, clientY) {
      const zoneW = (this._ui['joystick-zone'] && this._ui['joystick-zone'].clientWidth) || 100;
      const maxR = clamp(Math.round(zoneW * 0.34), 24, 38);
      const dx = clientX - this.joyInput.originX;
      const dy = clientY - this.joyInput.originY;
      const dist = Math.hypot(dx, dy);
      const clampedDist = Math.min(dist, maxR);
      const angle = Math.atan2(dy, dx);
      const nx = dist > 4 ? (Math.cos(angle) * clampedDist) / maxR : 0;
      const ny = dist > 4 ? (Math.sin(angle) * clampedDist) / maxR : 0;
      this.joyInput.x = nx;
      this.joyInput.y = ny;
      this._ui['joystick-knob'].style.transform = `translate(${nx * maxR}px, ${ny * maxR}px)`;
    }

    _resetJoystick() {
      this.joyInput.active = false;
      this.joyInput.pointerId = null;
      this.joyInput.x = 0;
      this.joyInput.y = 0;
      if (this._ui['joystick-knob']) {
        this._ui['joystick-knob'].style.transform = 'translate(0px, 0px)';
      }
    }

    _syncLiveryButtons() {
      for (const btn of this._liveryBtns) {
        const active = btn.dataset.kite === this.liveryId;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-checked', active ? 'true' : 'false');
      }
    }

    _syncStartUI() {
      this._ui['start-best'].textContent = this.highScore.toLocaleString();
      this._syncLiveryButtons();
      if (this._ui['start-challenges-badge'] && Sky.Storage.getDailyChallenges) {
        this.dailyChallenges = Sky.Storage.getDailyChallenges();
        const defs = Sky.DAILY_CHALLENGES || [];
        const doneCount = defs.filter((d) => this.dailyChallenges.challenges[d.id] && this.dailyChallenges.challenges[d.id].completed).length;
        const total = defs.length || 3;
        this._ui['start-challenges-badge'].textContent = doneCount >= total ? `${total}/${total} ✓` : `${doneCount}/${total}`;
        this._ui['start-challenges-badge'].classList.toggle('done', doneCount >= total);
      }
      if (this._ui['start-champ-badge'] && Sky.Storage.getChampionship) {
        this.championship = Sky.Storage.getChampionship();
        const c = this.championship;
        const totalR = (Sky.CHAMPIONSHIP_ROUNDS || []).length || 4;
        if (c.nextRoundIdx > 0 && c.nextRoundIdx < totalR) {
          this._ui['start-champ-badge'].textContent = `${c.nextRoundIdx}/${totalR}`;
          this._ui['start-champ-badge'].classList.remove('done');
        } else if (c.bestMedal && c.bestMedal !== 'none') {
          this._ui['start-champ-badge'].textContent = c.bestMedal.toUpperCase();
          this._ui['start-champ-badge'].classList.add('done');
        } else {
          this._ui['start-champ-badge'].textContent = `0/${totalR}`;
          this._ui['start-champ-badge'].classList.remove('done');
        }
      }
    }

    _syncMuteIcon() {
      const muted = Sky.audio.muted;
      this._ui['icon-sound-on'].classList.toggle('hidden', muted);
      this._ui['icon-sound-off'].classList.toggle('hidden', !muted);
      if (this._ui['start-sound-on']) {
        this._ui['start-sound-on'].classList.toggle('hidden', muted);
      }
      if (this._ui['start-sound-off']) {
        this._ui['start-sound-off'].classList.toggle('hidden', !muted);
      }
    }

    _computeRank() {
      const done = this.missions.completedIds.size;
      if (this.endless && this.score >= 2200) return 'AAKASH UTSAV LEGEND';
      if (this.endless || done >= 5) return 'PEDDA PANDUGA CHAMPION';
      if (this.stageIdx >= 3 || done >= 3 || this.score >= 900) return 'MUGGU SKYMASTER';
      if (this.stageIdx >= 1 || done >= 1 || this.score >= 250) return 'VILLAGE WIND RIDER';
      return 'DAWN KITE APPRENTICE';
    }

    _totalMissionBonus() {
      return this.missions.completedList.reduce((acc, m) => acc + (Number(m.rewardPoints) || 0), 0);
    }

    _syncTutorialUI() {
      const el = this._ui['flight-hint'];
      if (!el) return;
      if (!this.tutorialActive || this.mode !== 'playing') {
        el.classList.add('hidden');
        return;
      }
      el.classList.remove('hidden');
      const labels = this.isTouch
        ? [
          '1/3 · Drag left stick to steer',
          '2/3 · Hold SLACK button briefly',
          '3/3 · Collect 1 glowing token!'
        ]
        : [
          '1/3 · Steer with WASD / Arrows',
          '2/3 · Hold SPACE / SHIFT for Slack',
          '3/3 · Collect 1 glowing token!'
        ];
      this._ui['flight-hint-step'].textContent = labels[this.tutorialStep] || labels[0];
      for (let i = 0; i < 3; i++) {
        const d = this._ui[`fh-dot-${i}`];
        if (!d) continue;
        d.className = 'fh-dot' + (i < this.tutorialStep ? ' done' : i === this.tutorialStep ? ' active' : '');
      }
    }

    _finishTutorial() {
      this.tutorialActive = false;
      this.tutorialDone = true;
      if (Sky.Storage.setTutorialDone) Sky.Storage.setTutorialDone(true);
      this._syncTutorialUI();
    }

    toggleMute() {
      Sky.audio.unlock();
      Sky.audio.toggleMute();
      this._syncMuteIcon();
      this._syncSettingsUI();
    }

    _syncSettingsUI() {
      if (!this._ui['set-music-btn']) return;
      const musicOn = Boolean(Sky.audio.musicEnabled && !Sky.audio.globalMuted);
      this._ui['set-music-btn'].textContent = musicOn ? 'ON' : 'OFF';
      this._ui['set-music-btn'].classList.toggle('on', musicOn);
      this._ui['set-music-btn'].setAttribute('aria-pressed', musicOn ? 'true' : 'false');

      const mPct = Math.round(Sky.audio.musicVolume * 100);
      this._ui['set-music-vol'].value = String(mPct);
      this._ui['set-music-vol-val'].textContent = `${mPct}%`;

      const sfxOn = Boolean(Sky.audio.sfxEnabled && !Sky.audio.globalMuted);
      this._ui['set-sfx-btn'].textContent = sfxOn ? 'ON' : 'OFF';
      this._ui['set-sfx-btn'].classList.toggle('on', sfxOn);
      this._ui['set-sfx-btn'].setAttribute('aria-pressed', sfxOn ? 'true' : 'false');

      const sPct = Math.round(Sky.audio.sfxVolume * 100);
      this._ui['set-sfx-vol'].value = String(sPct);
      this._ui['set-sfx-vol-val'].textContent = `${sPct}%`;

      const hc = this.settings.highContrastString;
      this._ui['set-contrast-btn'].textContent = hc ? 'ON' : 'OFF';
      this._ui['set-contrast-btn'].classList.toggle('on', hc);
      this._ui['set-contrast-btn'].setAttribute('aria-pressed', hc ? 'true' : 'false');

      const re = this.settings.reducedEffects;
      this._ui['set-effects-btn'].textContent = re ? 'ON' : 'OFF';
      this._ui['set-effects-btn'].classList.toggle('on', re);
      this._ui['set-effects-btn'].setAttribute('aria-pressed', re ? 'true' : 'false');

      const tm = this.settings.touchMode;
      this._ui['set-touch-btn'].textContent = tm.toUpperCase();
      this._ui['set-touch-btn'].classList.toggle('on', tm === 'on');
    }

    openSettings() {
      this.resetArmed = false;
      this._ui['btn-settings-reset'].textContent = 'Reset Best Score';
      this._syncSettingsUI();
      this._ui['screen-settings'].classList.remove('hidden');
    }

    closeSettings() {
      this._ui['screen-settings'].classList.add('hidden');
      this.resetArmed = false;
    }

    openHowTo(fromMode) {
      this.howtoReturnMode = fromMode;
      this.resetArmed = false;
      this._ui['btn-reset-best'].textContent = 'Reset Best Score';
      this._ui['screen-howto'].classList.remove('hidden');
    }

    closeHowTo() {
      this._ui['screen-howto'].classList.add('hidden');
      this.resetArmed = false;
    }

    getCurrentStage() {
      if (this.survivalMode && Sky.getSurvivalStage) return Sky.getSurvivalStage(this.survivalLevel);
      if (this.endless) return Sky.ENDLESS_STAGE;
      return Sky.STAGES[Math.min(this.stageIdx, Sky.STAGES.length - 1)];
    }

    playStoryIntro() {
      if (!this.intro) return;
      this.mode = 'intro';
      this._hideOverlays();
      this._ui['hud'].classList.add('hidden');
      this._syncOrientationState();
      this.intro.play();
    }

    startTimeTrial() {
      this._startSoloSession('time_trial');
    }

    startSurvival() {
      this._startSoloSession('survival');
    }

    startGame() {
      this._startSoloSession('normal');
    }

    _startSoloSession(modeArg) {
      const modeName = modeArg === true || modeArg === 'time_trial'
        ? 'time_trial'
        : modeArg === 'survival' ? 'survival' : 'normal';
      Sky.audio.unlock();
      if (this.raceMode && this.raceMgr) {
        this.raceMgr.leaveRoom().catch(() => {});
      }
      this.raceMode = false;
      this.raceRng = null;
      this.raceStunTimer = 0;
      this.championshipMode = false;
      this.champRoundDef = null;
      this._champRoundFinished = false;
      this.timeTrialMode = modeName === 'time_trial';
      this.survivalMode = modeName === 'survival';
      this.survivalTime = 0;
      this.survivalLevel = 1;
      this.survivalPeakLevel = 1;
      this._survivalFinished = false;
      this._runCoinsAwarded = false;
      this._runCoinsEarned = 0;
      this._runSeq += 1;
      this._runId = `${Date.now()}_${this._runSeq}_${Math.random().toString(36).slice(2, 8)}`;
      this._runChallengesRecorded = false;
      this._runDailyCoins = 0;
      this.lastSoloMode = modeName;
      document.body.classList.toggle('is-championship', false);
      document.body.classList.toggle('is-time-trial', this.timeTrialMode);
      document.body.classList.toggle('is-survival', this.survivalMode);
      if (this._ui['screen-gameover']) {
        this._ui['screen-gameover'].classList.remove('is-time-trial-result');
        this._ui['screen-gameover'].classList.remove('is-survival-result');
      }
      if (this._ui['hud-race-strip']) this._ui['hud-race-strip'].classList.add('hidden');
      if (this._ui['race-countdown']) this._ui['race-countdown'].classList.add('hidden');
      if (this._ui['hud-lives']) this._ui['hud-lives'].classList.toggle('hidden', this.timeTrialMode);
      const spw = document.getElementById('stage-progress-wrap');
      if (spw) spw.classList.toggle('hidden', this.timeTrialMode || this.survivalMode);
      if (this._ui['hud-tt-tokens']) this._ui['hud-tt-tokens'].classList.toggle('hidden', !(this.timeTrialMode || this.survivalMode));
      if (this._ui['btn-menu']) this._ui['btn-menu'].textContent = 'MAIN MENU';
      Sky.audio.playMusic('gameplay', true);
      this.mode = 'playing';
      this.score = 0;
      this.stageScore = 0;
      this.stageIdx = this.timeTrialMode ? 1 : 0;
      this.endless = false;
      this.endlessMilestoneNext = Sky.ENDLESS_STAGE.milestone;
      this.runStartBest = this.timeTrialMode ? this.timeTrialBest : (this.survivalMode ? this.survivalBestScore : this.highScore);
      this.beatBestThisRun = false;
      this.lives = P.START_LIVES;
      this.timeFlown = 0;
      this.tokensCollected = 0;
      this.combo = 0;
      this.comboTimer = 0;
      this.maxCombo = 1;
      this.stageClearPause = 0;
      this.hitstop = 0;
      this.shakeMag = 0;

      const st = this.survivalMode && Sky.getSurvivalStage ? Sky.getSurvivalStage(1) : Sky.STAGES[this.stageIdx];
      this.timer = this.timeTrialMode ? 60 : (this.survivalMode ? 0 : st.duration);
      this.stageFrom = st;
      this.stageTo = st;
      this.stageBlend = 1;
      this.lastStageBonus = 0;
      this._lastScoreShown = 0;
      // Controls are available from Help; do not interrupt a first flight with a guide card.
      this.tutorialActive = false;
      this.tutorialStep = 0;
      this.tutorialProgress = 0;

      this._clearNotice();

      this.missions.reset();
      if (!this.timeTrialMode && !this.survivalMode) {
        this.missions.ensureActive(1);
      }

      this.tokens = [];
      this.mugguRings = [];
      this.rivals = [];
      this.birds = [];
      this.squalls = [];
      this.lanterns = [];
      this.buntings = (this.timeTrialMode || this.survivalMode) ? [] : Sky.entities.createBuntings(this.bounds, st.buntingCount);
      this.particles = [];
      this.popups = [];
      this.fireworks = [];
      this.kiteTrail = [];
      this.snapFlash = 0;

      this.tokenSpawn = 0.5;
      this.rivalSpawn = 2.6;
      this.birdSpawn = 4.8;
      this.squallSpawn = 7.5;
      this.lanternSpawn = 2.6;
      this.fireworkSpawn = 1.6;

      this.wind.reset(st);
      this.kite.reset(this.anchor.x, this.bounds.top + (this.bounds.bottom - this.bounds.top) * 0.45);
      this._resetJoystick();
      this.touchSlack = false;

      // Seed two welcoming festival tokens immediately so player has an instant objective
      this._spawnToken('laddu', this.anchor.x - Math.min(130, (this.bounds.right - this.bounds.left) * 0.25), this.bounds.top + 115);
      this._spawnToken('marigold', this.anchor.x + Math.min(145, (this.bounds.right - this.bounds.left) * 0.26), this.bounds.top + 150);

      this._hideOverlays();
      this._ui['hud'].classList.remove('hidden');
      this._pausedByOrientation = false;
      this._renderLives();
      this._syncTutorialUI();
      if (!this.timeTrialMode && !this.survivalMode) {
        this._showStageBanner(`STAGE ${st.num} · ${st.code}`, st.title, st.tip, st.challenge, 2.9);
      }
      if (this.leaderboard && this.leaderboard.isEnabled()) {
        if (this.timeTrialMode) this.leaderboard.registerRun('time_trial');
        else if (this.survivalMode) this.leaderboard.registerRun('survival');
      }
      this._updateHUD();
      this._syncOrientationState();
    }

    pauseGame() {
      if (this.mode !== 'playing') return;
      this.mode = 'paused';
      if (this._ui['flight-hint']) this._ui['flight-hint'].classList.add('hidden');
      this._ui['pause-stage'].textContent = this.championshipMode && this.champRoundDef
        ? `R${this.champRoundDef.num}/4`
        : this.timeTrialMode
          ? '60s'
          : this.survivalMode ? `LV ${this.survivalLevel}` : (this.endless ? '∞' : String(this.stageIdx + 1));
      this._ui['pause-score'].textContent = this.score.toLocaleString();
      this._ui['pause-tension'].textContent = `${Math.round(this.kite.tension)}%`;
      this._ui['screen-pause'].classList.remove('hidden');
      Sky.audio.setPaused(true);
      Sky.audio.updateAmbience(false, 0, 0);
    }

    resumeGame() {
      if (this.mode !== 'paused') return;
      this.mode = 'playing';
      this._ui['screen-pause'].classList.add('hidden');
      this._syncTutorialUI();
      Sky.audio.setPaused(false);
      this.lastFrameTs = performance.now();
    }

    goToMenu() {
      if (this.raceMode && this.raceMgr) {
        this.raceMgr.leaveRoom().catch(() => {});
      }
      this.raceMode = false;
      this.raceRng = null;
      this.raceStunTimer = 0;
      this.raceSubmitted = false;
      this.championshipMode = false;
      this.champRoundDef = null;
      this._champRoundFinished = false;
      this.timeTrialMode = false;
      this.survivalMode = false;
      this.survivalTime = 0;
      this.survivalLevel = 1;
      this.survivalPeakLevel = 1;
      this._survivalFinished = false;
      document.body.classList.remove('is-championship');
      document.body.classList.remove('is-time-trial');
      document.body.classList.remove('is-survival');
      if (this._ui['screen-gameover']) {
        this._ui['screen-gameover'].classList.remove('is-time-trial-result');
        this._ui['screen-gameover'].classList.remove('is-survival-result');
      }
      if (this._ui['hud-tt-tokens']) this._ui['hud-tt-tokens'].classList.add('hidden');
      if (this._ui['btn-menu']) this._ui['btn-menu'].textContent = 'MAIN MENU';
      this._pausedByOrientation = false;
      this.mode = 'start';
      this._clearNotice();
      this._hideOverlays();
      this._ui['hud'].classList.add('hidden');
      if (this._ui['hud-race-strip']) this._ui['hud-race-strip'].classList.add('hidden');
      if (this._ui['race-countdown']) this._ui['race-countdown'].classList.add('hidden');
      if (this._ui['hud-lives']) this._ui['hud-lives'].classList.remove('hidden');
      const spw = document.getElementById('stage-progress-wrap');
      if (spw) spw.classList.remove('hidden');
      this._ui['tension-vignette'].style.opacity = '0';
      this._ui['screen-start'].classList.remove('hidden');
      this._resetJoystick();
      this.touchSlack = false;
      this.keys = Object.create(null);
      this._syncStartUI();
      this.stageFrom = Sky.STAGES[0];
      this.stageTo = Sky.STAGES[0];
      this.stageBlend = 1;
      this.missions.reset();
      this.tokens = [];
      this.mugguRings = [];
      this.rivals = [];
      this.birds = [];
      this.squalls = [];
      this.lanterns = [];
      this.buntings = [];
      this.particles = [];
      this.popups = [];
      this.fireworks = [];
      this.kiteTrail = [];
      this.snapFlash = 0;
      Sky.audio.updateAmbience(false, 0, 0);
      Sky.audio.playMusic('menu');
      this._syncOrientationState();
    }

    _hideOverlays() {
      this._ui['screen-start'].classList.add('hidden');
      this._ui['screen-pause'].classList.add('hidden');
      this._ui['screen-celebration'].classList.add('hidden');
      this._ui['screen-gameover'].classList.add('hidden');
      this._ui['screen-howto'].classList.add('hidden');
      this._ui['screen-settings'].classList.add('hidden');
      if (this._ui['screen-workshop']) this._ui['screen-workshop'].classList.add('hidden');
      this._stopWorkshopPreview();
      if (this._ui['screen-challenges']) this._ui['screen-challenges'].classList.add('hidden');
      if (this._ui['screen-championship']) this._ui['screen-championship'].classList.add('hidden');
      if (this._ui['screen-leaderboard']) this._ui['screen-leaderboard'].classList.add('hidden');
      if (this._ui['screen-friends']) this._ui['screen-friends'].classList.add('hidden');
      if (this._ui['screen-race-menu']) this._ui['screen-race-menu'].classList.add('hidden');
      if (this._ui['screen-race-lobby']) this._ui['screen-race-lobby'].classList.add('hidden');
      if (this._ui['screen-race-pause']) this._ui['screen-race-pause'].classList.add('hidden');
      if (this._ui['screen-race-result']) this._ui['screen-race-result'].classList.add('hidden');
    }

    /* ----- Optional Online Kite Race V1 Controller Methods ----- */
    _ensureRaceMgr() {
      if (this.raceMgr || !Sky.RaceManager) return this.raceMgr;
      this.raceMgr = new Sky.RaceManager({
        onRoomState: (state) => this._handleRaceRoomState(state),
        onPresence: (connected, away) => this._syncRacePresence(connected, away),
        onConnection: (conn) => this._syncRaceConnection(conn),
        onDisconnectTick: (sec) => {
          if (this.raceMode && this.mode === 'playing') {
            if (sec > 0) this._showToast(`Opponent reconnecting... (${sec}s)`, 'toast-wind', 1.2);
          }
        }
      });
      return this.raceMgr;
    }

    _setRaceMsg(id, msg) {
      const el = this._ui[id];
      if (!el) return;
      if (!msg) { el.classList.add('hidden'); el.textContent = ''; return; }
      el.textContent = msg;
      el.classList.remove('hidden');
    }

    openRaceMenu() {
      Sky.audio.unlock();
      this._hideOverlays();
      this._setRaceMsg('race-menu-msg', '');
      const mgr = this._ensureRaceMgr();
      if (!mgr || !mgr.isConfigured()) {
        this._setRaceMsg('race-menu-msg', 'Online Kite Race is not configured yet on this build. Solo mode stays 100% playable offline!');
      }
      this._ui['screen-race-menu'].classList.remove('hidden');
    }

    _raceLiveryId() {
      return ['surya', 'mayur', 'gulal'].includes(this.liveryId) ? this.liveryId : 'surya';
    }

    _awardWorkshopCoinsForRun() {
      if (this.raceMode) return 0;
      if (this._runCoinsAwarded) return this._runCoinsEarned;
      this._runCoinsAwarded = true;
      const earned = Math.max(0, Math.floor(Number(this.tokensCollected) || 0));
      this._runCoinsEarned = earned;
      if (earned > 0 && Sky.Storage && Sky.Storage.addWorkshopCoins) {
        this.workshopCoins = Sky.Storage.addWorkshopCoins(earned);
      } else if (Sky.Storage && Sky.Storage.getWorkshopCoins) {
        this.workshopCoins = Sky.Storage.getWorkshopCoins();
      }
      return earned;
    }

    _recordDailyChallengesForRun() {
      if (this.raceMode || !this._runId) {
        return { newlyCompleted: [], coinsAwarded: 0 };
      }
      if (this._runChallengesRecorded) {
        return { newlyCompleted: [], coinsAwarded: this._runDailyCoins };
      }
      if (!Sky.Storage || !Sky.Storage.recordDailyChallengeRun) {
        return { newlyCompleted: [], coinsAwarded: 0 };
      }
      this._runChallengesRecorded = true;
      const res = Sky.Storage.recordDailyChallengeRun({
        runId: this._runId,
        mode: this.timeTrialMode ? 'time_trial' : (this.survivalMode ? 'survival' : 'normal'),
        completed: true,
        isRace: false,
        tokensCollected: this.tokensCollected,
        score: this.score
      });
      this.dailyChallenges = res.state;
      this.workshopCoins = res.coins;
      this._runDailyCoins = res.coinsAwarded || 0;
      if (res.newlyCompleted && res.newlyCompleted.length > 0 && res.coinsAwarded > 0) {
        const msg = res.newlyCompleted.length === 1
          ? `${res.newlyCompleted[0].title} · +${res.coinsAwarded} coins`
          : `${res.newlyCompleted.length} completed · +${res.coinsAwarded} coins`;
        this._showNotice(msg, 'notice-reward', 3.2, 4, 'DAILY REWARD');
      }
      return res;
    }

    /* ----- Festival Championship V1 (4-Round Tournament) ----- */
    openChampionship(preferFinal) {
      if (!this._ui['screen-championship']) return;
      this.workshopCoins = Sky.Storage.getWorkshopCoins ? Sky.Storage.getWorkshopCoins() : this.workshopCoins;
      this.championship = Sky.Storage.getChampionship ? Sky.Storage.getChampionship() : this.championship;
      const rounds = Sky.CHAMPIONSHIP_ROUNDS || [];
      const allDone = this.championship && this.championship.nextRoundIdx >= rounds.length;
      this._hideOverlays();
      this._renderChampionshipUI(Boolean(preferFinal && allDone));
      this._ui['screen-championship'].classList.remove('hidden');
    }

    closeChampionship() {
      if (this._ui['screen-championship']) this._ui['screen-championship'].classList.add('hidden');
      if (this.mode === 'start') {
        this._ui['screen-start'].classList.remove('hidden');
        this._syncStartUI();
      } else {
        this.goToMenu();
      }
    }

    restartChampionship() {
      if (Sky.Storage.startNewChampionship) {
        this.championship = Sky.Storage.startNewChampionship();
      }
      this._champLastNewBest = false;
      this._renderChampionshipUI(false);
    }

    startNextChampionshipRound() {
      const rounds = Sky.CHAMPIONSHIP_ROUNDS || [];
      this.championship = Sky.Storage.getChampionship ? Sky.Storage.getChampionship() : this.championship;
      if (!this.championship || this.championship.nextRoundIdx >= rounds.length) {
        this._renderChampionshipUI(true);
        return;
      }
      const roundDef = rounds[this.championship.nextRoundIdx];
      Sky.audio.unlock();
      if (this.raceMode && this.raceMgr) {
        this.raceMgr.leaveRoom().catch(() => {});
      }
      this.raceMode = false;
      this.raceRng = null;
      this.raceStunTimer = 0;
      this.championshipMode = true;
      this.champRoundDef = roundDef;
      this._champRoundFinished = false;
      this.timeTrialMode = roundDef.kind === 'time_trial';
      this.survivalMode = roundDef.kind === 'survival';
      this.survivalTime = 0;
      this.survivalLevel = 1;
      this.survivalPeakLevel = 1;
      this._survivalFinished = false;
      this._runCoinsAwarded = false;
      this._runCoinsEarned = 0;
      this._runSeq += 1;
      this._runId = `${this.championship.tournamentId}_${roundDef.id}_${this._runSeq}`;
      this._runChallengesRecorded = false;
      this._runDailyCoins = 0;

      document.body.classList.add('is-championship');
      document.body.classList.toggle('is-time-trial', this.timeTrialMode);
      document.body.classList.toggle('is-survival', this.survivalMode);
      if (this._ui['hud-race-strip']) this._ui['hud-race-strip'].classList.add('hidden');
      if (this._ui['race-countdown']) this._ui['race-countdown'].classList.add('hidden');
      if (this._ui['hud-lives']) this._ui['hud-lives'].classList.toggle('hidden', !this.survivalMode);
      const spw = document.getElementById('stage-progress-wrap');
      if (spw) spw.classList.add('hidden');
      if (this._ui['hud-tt-tokens']) this._ui['hud-tt-tokens'].classList.remove('hidden');

      this.mode = 'playing';
      this.score = 0;
      this.stageScore = 0;
      this.stageIdx = roundDef.stageIdx || 0;
      this.endless = false;
      this.lives = P.START_LIVES;
      this.timeFlown = 0;
      this.tokensCollected = 0;
      this.combo = 0;
      this.comboTimer = 0;
      this.maxCombo = 1;
      this.stageClearPause = 0;
      this.hitstop = 0;
      this.shakeMag = 0;

      const st = this.survivalMode && Sky.getSurvivalStage ? Sky.getSurvivalStage(1) : Sky.STAGES[this.stageIdx];
      this.timer = this.survivalMode ? 0 : roundDef.duration;
      this.stageFrom = st;
      this.stageTo = st;
      this.stageBlend = 1;
      this.lastStageBonus = 0;
      this._lastScoreShown = 0;
      this.tutorialActive = false;
      this._clearNotice();
      this.missions.reset();

      this.tokens = [];
      this.mugguRings = [];
      this.rivals = [];
      this.birds = [];
      this.squalls = [];
      this.lanterns = [];
      this.buntings = [];
      this.particles = [];
      this.popups = [];
      this.fireworks = [];
      this.kiteTrail = [];
      this.snapFlash = 0;
      this.tokenSpawn = 0.5;
      this.rivalSpawn = 2.6;
      this.birdSpawn = 4.8;
      this.squallSpawn = 7.5;
      this.lanternSpawn = 2.6;

      this.wind.reset(st);
      this.kite.reset(this.anchor.x, this.bounds.top + (this.bounds.bottom - this.bounds.top) * 0.45);
      this._resetJoystick();
      this.touchSlack = false;
      this._spawnToken('laddu', this.anchor.x - Math.min(130, (this.bounds.right - this.bounds.left) * 0.25), this.bounds.top + 115);
      this._spawnToken('marigold', this.anchor.x + Math.min(145, (this.bounds.right - this.bounds.left) * 0.26), this.bounds.top + 150);

      if (this.championship && this.championship.nextRoundIdx === 0 && this.leaderboard && this.leaderboard.isEnabled()) {
        this.leaderboard.registerRun('championship');
      }
      this._hideOverlays();
      this._ui['hud'].classList.remove('hidden');
      this._pausedByOrientation = false;
      this._renderLives();
      Sky.audio.playMusic('gameplay', true);
      this._updateHUD();
      this._syncOrientationState();
    }

    _finishChampionshipRound(completedTarget) {
      if (this._champRoundFinished || !this.championshipMode || !this.champRoundDef) return;
      this._champRoundFinished = true;
      this._runCoinsAwarded = true;
      this._runChallengesRecorded = true;
      const roundDef = this.champRoundDef;
      const stats = {
        runId: this._runId,
        score: this.score,
        tokens: this.tokensCollected,
        maxCombo: this.maxCombo,
        duration: this.survivalMode ? Math.min(roundDef.duration, this.survivalTime) : this.timeFlown,
        livesRemaining: this.survivalMode ? Math.max(0, this.lives) : 0,
        completedTarget: Boolean(completedTarget)
      };
      const res = Sky.Storage.recordChampionshipRound(roundDef.id, stats);
      this.championship = res.state;
      this.workshopCoins = res.coins;
      this._champLastNewBest = Boolean(res.isNewBest);

      const rounds = Sky.CHAMPIONSHIP_ROUNDS || [];
      const allDone = this.championship.nextRoundIdx >= rounds.length;

      this._pausedByOrientation = false;
      this.championshipMode = false;
      this.champRoundDef = null;
      this.timeTrialMode = false;
      this.survivalMode = false;
      this.mode = 'start';
      document.body.classList.remove('is-championship', 'is-time-trial', 'is-survival');
      this._syncOrientationState();
      this._clearNotice();
      Sky.audio.updateAmbience(false, 0, 0);
      this._ui['hud'].classList.add('hidden');
      this._ui['tension-vignette'].style.opacity = '0';

      if (allDone) {
        Sky.audio.playGrandCelebration();
        Sky.audio.playMusic('celebration', true);
        if (this.leaderboard && this.leaderboard.isEnabled()) {
          const roundScores = {};
          let bestRound = null;
          let bestRatio = -1;
          let totalTok = 0;
          let totalDur = 0;
          for (const def of rounds) {
            const rr = this.championship.results[def.id];
            if (!rr) continue;
            roundScores[def.id] = rr.champPoints;
            totalTok += rr.tokens;
            totalDur += rr.duration;
            const ratio = rr.champPoints / def.weight;
            if (ratio > bestRatio) {
              bestRatio = ratio;
              bestRound = def.id;
            }
          }
          this.leaderboard.submitScore('championship', {
            score: this.championship.totalScore,
            tokens: totalTok,
            durationMs: Math.round(totalDur * 1000),
            roundScores,
            bestRound
          });
        }
      } else {
        Sky.audio.playStageClear();
        Sky.audio.playMusic('menu');
      }

      this._hideOverlays();
      this._renderChampionshipUI(allDone);
      this._ui['screen-championship'].classList.remove('hidden');
    }

    _renderChampionshipUI(showFinal) {
      const state = this.championship || (Sky.Storage.getChampionship ? Sky.Storage.getChampionship() : { results: {}, nextRoundIdx: 0, totalScore: 0, bestScore: 0, medalsEarned: {}, bestMedal: 'none' });
      const rounds = Sky.CHAMPIONSHIP_ROUNDS || [];
      const allDone = state.nextRoundIdx >= rounds.length;
      const finalMode = Boolean(showFinal && allDone);

      if (this._ui['champ-coins']) this._ui['champ-coins'].textContent = this.workshopCoins.toLocaleString();
      if (this._ui['champ-hub-view']) this._ui['champ-hub-view'].classList.toggle('hidden', finalMode);
      if (this._ui['champ-final-view']) this._ui['champ-final-view'].classList.toggle('hidden', !finalMode);
      if (this._ui['champ-kicker']) {
        this._ui['champ-kicker'].textContent = finalMode ? 'TOURNAMENT COMPLETE' : 'TOURNAMENT · 4 ROUNDS';
      }

      if (this._ui['champ-best-score']) this._ui['champ-best-score'].textContent = `${state.bestScore || 0} / 1000`;
      const earned = state.medalsEarned || {};
      for (const id of ['bronze', 'silver', 'gold']) {
        const el = this._ui[`trophy-${id}`];
        if (el) el.className = `trophy-chip${earned[id] ? ` earned ${id}` : ''}`;
      }

      if (!finalMode) {
        const listEl = this._ui['champ-rounds-list'];
        if (listEl) {
          listEl.innerHTML = '';
          rounds.forEach((def, i) => {
            const done = state.results[def.id];
            const isCurrent = !allDone && i === state.nextRoundIdx;
            const card = document.createElement('div');
            card.className = `champ-round-card${done ? ' done' : isCurrent ? ' current' : ''}`;
            card.dataset.roundId = def.id;

            const head = document.createElement('div');
            head.className = 'champ-round-head';
            const t = document.createElement('span');
            t.className = 'champ-round-title';
            t.textContent = `${def.num}. ${def.title}`;
            const meta = document.createElement('span');
            meta.className = 'champ-round-meta';
            meta.textContent = done ? `${done.champPoints}/${def.weight}` : isCurrent ? `NEXT · ${def.weightPct}%` : `${def.weightPct}%`;
            head.appendChild(t);
            head.appendChild(meta);

            const desc = document.createElement('p');
            desc.className = 'champ-round-desc';
            desc.textContent = def.desc;

            const stat = document.createElement('div');
            stat.className = 'champ-round-stat';
            if (done) {
              if (def.id === 'survival_trial') {
                stat.textContent = `${done.completedTarget ? 'Cleared' : 'Ended'} ${formatTime(done.duration)} · ${done.livesRemaining}♥ · ${done.score} pts`;
              } else if (def.id === 'combo_master') {
                stat.textContent = `Max x${done.maxCombo} · ${done.score} pts · ${done.tokens} tok`;
              } else {
                stat.textContent = `${done.tokens} tokens · ${done.score} pts · x${done.maxCombo}`;
              }
            } else {
              stat.textContent = isCurrent ? 'Ready to fly' : 'Locked until previous round completes';
            }

            card.appendChild(head);
            card.appendChild(desc);
            card.appendChild(stat);
            listEl.appendChild(card);
          });
        }

        const progEl = this._ui['champ-progress-line'];
        if (progEl) {
          if (allDone) {
            progEl.textContent = `All 4 rounds complete · Total ${state.totalScore} / 1000`;
          } else {
            const cur = rounds[state.nextRoundIdx];
            progEl.textContent = `Round ${cur.num} of 4 · Current Total: ${state.totalScore} pts · Bronze 0+ · Silver 550+ · Gold 800+`;
          }
        }
        const playBtn = this._ui['btn-champ-play'];
        if (playBtn) {
          playBtn.textContent = allDone
            ? 'VIEW FINAL RESULTS'
            : state.nextRoundIdx === 0
              ? 'START ROUND 1'
              : `PLAY ROUND ${state.nextRoundIdx + 1}: ${rounds[state.nextRoundIdx].title.toUpperCase()}`;
        }
        if (this._ui['btn-champ-reset']) {
          this._ui['btn-champ-reset'].classList.toggle('hidden', state.nextRoundIdx === 0);
        }
        return;
      }

      const medalObj = Sky.getChampionshipMedal ? Sky.getChampionshipMedal(state.totalScore) : { id: 'bronze', label: 'Bronze Medal', reward: 20 };
      const badgeEl = this._ui['champ-medal-badge'];
      if (badgeEl) badgeEl.className = `champ-medal-emblem medal-${medalObj.id}`;
      if (this._ui['champ-final-ribbon']) {
        this._ui['champ-final-ribbon'].classList.toggle('hidden', !this._champLastNewBest);
      }
      if (this._ui['champ-final-medal-title']) this._ui['champ-final-medal-title'].textContent = medalObj.label;
      if (this._ui['champ-final-score-line']) this._ui['champ-final-score-line'].textContent = `${state.totalScore} / 1000 Championship Points`;

      let bestRound = null;
      let totalRoundTokens = 0;
      const finalList = this._ui['champ-final-rounds'];
      if (finalList) finalList.innerHTML = '';
      for (const def of rounds) {
        const r = state.results[def.id];
        if (!r) continue;
        totalRoundTokens += r.tokens;
        if (!bestRound || r.champPoints / def.weight > bestRound.ratio) {
          bestRound = { title: def.title, ratio: r.champPoints / def.weight, pts: r.champPoints };
        }
        if (finalList) {
          const box = document.createElement('div');
          box.className = 'champ-mini-round';
          const st = document.createElement('strong');
          st.textContent = `${def.num}. ${def.title}`;
          const sp = document.createElement('span');
          sp.textContent = `${r.champPoints}/${def.weight} pts`;
          box.appendChild(st);
          box.appendChild(sp);
          finalList.appendChild(box);
        }
      }
      if (this._ui['champ-best-round']) this._ui['champ-best-round'].textContent = bestRound ? bestRound.title : '—';
      if (this._ui['champ-bonus-coins']) this._ui['champ-bonus-coins'].textContent = `+${state.bonusAwarded || medalObj.reward}`;
      if (this._ui['champ-token-coins']) this._ui['champ-token-coins'].textContent = `+${totalRoundTokens}`;
      if (this._ui['champ-final-best']) this._ui['champ-final-best'].textContent = `${state.bestScore || state.totalScore}`;
    }

    /* ----- Global Festival Leaderboard V1 (Beta) ----- */
    _renderAvatarSvg(avatarId) {
      const map = Sky.leaderboardUtils && Sky.leaderboardUtils.AVATAR_MAP;
      const av = (map && map.get(avatarId)) || (Sky.LEADERBOARD_AVATARS && Sky.LEADERBOARD_AVATARS[0]);
      if (!av) return '';
      return `<svg viewBox="0 0 32 32" aria-hidden="true">${av.svg}</svg>`;
    }

    _syncLbTabs() {
      for (const tab of document.querySelectorAll('.lb-tab')) {
        const active = tab.dataset.lbMode === this.lbMode;
        tab.classList.toggle('active', active);
        tab.setAttribute('aria-selected', active ? 'true' : 'false');
      }
      for (const per of document.querySelectorAll('.lb-period')) {
        const active = per.dataset.lbPeriod === this.lbPeriod;
        per.classList.toggle('active', active);
        per.setAttribute('aria-selected', active ? 'true' : 'false');
      }
    }

    _renderLbAvatarGrid() {
      const grid = this._ui['lb-avatar-grid'];
      if (!grid || !Sky.LEADERBOARD_AVATARS) return;
      grid.innerHTML = '';
      for (const av of Sky.LEADERBOARD_AVATARS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `lb-avatar-opt${av.id === this.lbSelectedAvatar ? ' selected' : ''}`;
        btn.setAttribute('role', 'radio');
        btn.setAttribute('aria-checked', av.id === this.lbSelectedAvatar ? 'true' : 'false');
        const badge = document.createElement('span');
        badge.className = 'lb-avatar-badge';
        badge.style.background = av.bg;
        badge.innerHTML = this._renderAvatarSvg(av.id);
        const lbl = document.createElement('span');
        lbl.textContent = av.label;
        btn.appendChild(badge);
        btn.appendChild(lbl);
        btn.addEventListener('click', () => {
          this.lbSelectedAvatar = av.id;
          this._renderLbAvatarGrid();
        });
        grid.appendChild(btn);
      }
    }

    _formatLbMetric(mode, r) {
      if (mode === 'survival') {
        return { main: formatTime((r.duration_ms || 0) / 1000), sub: `${Number(r.score || 0).toLocaleString()} pts · LV ${r.peak_level || 1}` };
      }
      if (mode === 'championship') {
        const m = r.medal ? r.medal.toUpperCase() : 'MEDAL';
        return { main: `${Number(r.score || 0)} / 1000`, sub: m };
      }
      return { main: Number(r.score || 0).toLocaleString(), sub: `${r.tokens || 0} tokens` };
    }

    openLeaderboard() {
      if (!this._ui['screen-leaderboard']) return;
      this._hideOverlays();
      this._syncLbTabs();
      this._renderLbAvatarGrid();
      this._ui['lb-profile-panel'].classList.add('hidden');
      this._ui['lb-profile-msg'].classList.add('hidden');
      this._ui['screen-leaderboard'].classList.remove('hidden');
      this._loadLeaderboard(false);
    }

    closeLeaderboard() {
      if (this._ui['screen-leaderboard']) this._ui['screen-leaderboard'].classList.add('hidden');
      if (this._ui['screen-friends']) this._ui['screen-friends'].classList.add('hidden');
      if (this.mode === 'start') {
        this._ui['screen-start'].classList.remove('hidden');
        this._syncStartUI();
      }
    }

    async _loadLeaderboard(force) {
      const stateEl = this._ui['lb-state'];
      const rowsEl = this._ui['lb-rows'];
      const moreBtn = this._ui['btn-lb-more'];
      if (!this.leaderboard || !this.leaderboard.isEnabled()) {
        rowsEl.classList.add('hidden');
        moreBtn.classList.add('hidden');
        stateEl.classList.remove('hidden');
        stateEl.textContent = 'Global Festival Leaderboard (Beta) is ready in code, waiting for the Supabase database migration to be applied and enabled. All solo modes & Kite Race work normally!';
        this._ui['btn-lb-profile-toggle'].disabled = true;
        this._ui['btn-lb-refresh'].disabled = true;
        this._ui['lb-me-name'].textContent = 'Setup pending';
        this._ui['lb-me-sub'].textContent = 'Apply SQL migration & enable leaderboardEnabled: true';
        this._ui['lb-me-avatar'].innerHTML = this._renderAvatarSvg('surya_kite');
        return;
      }
      this._ui['btn-lb-profile-toggle'].disabled = false;
      this._ui['btn-lb-refresh'].disabled = false;
      this.lbOffset = 0;
      this.lbLoadedRows = [];
      this.friends = Sky.FriendsManager ? new Sky.FriendsManager() : null;
      this.frTab = 'friends';
      this.frMode = 'time_trial';
      this.frPeriod = 'weekly';
      this.frPendingBlock = null;
      this.frBlockedOpen = false;
      this.frIncomingCount = 0;
      stateEl.classList.remove('hidden');
      stateEl.textContent = 'Loading rankings...';
      rowsEl.classList.add('hidden');
      moreBtn.classList.add('hidden');
      try {
        const [pageRes, meRes] = await Promise.all([
          this.leaderboard.fetchPage(this.lbMode, this.lbPeriod, 0, 25, force),
          this.leaderboard.fetchMyEntry(this.lbMode, this.lbPeriod).catch(() => null)
        ]);
        if (this._ui['lb-week-tag']) {
          this._ui['lb-week-tag'].textContent = this.lbPeriod === 'weekly' && pageRes.week_start
            ? `Week ${pageRes.week_start} UTC`
            : 'All-Time';
        }
        this.lbLoadedRows = Array.isArray(pageRes.rows) ? pageRes.rows : [];
        this.lbOffset = this.lbLoadedRows.length;
        this._renderLbRows(pageRes.total_players || 0);
        this._renderLbMe(meRes);
      } catch (err) {
        rowsEl.classList.add('hidden');
        moreBtn.classList.add('hidden');
        stateEl.classList.remove('hidden');
        stateEl.textContent = (Sky.leaderboardUtils && Sky.leaderboardUtils.friendlyLbError(err)) || 'Could not load rankings right now.';
      }
    }

    async _loadMoreLeaderboard() {
      if (!this.leaderboard || !this.leaderboard.isEnabled()) return;
      try {
        const res = await this.leaderboard.fetchPage(this.lbMode, this.lbPeriod, this.lbOffset, 25, false);
        const extra = Array.isArray(res.rows) ? res.rows : [];
        const seen = new Set(this.lbLoadedRows.map((r) => r.rank));
        for (const r of extra) {
          if (!seen.has(r.rank)) this.lbLoadedRows.push(r);
        }
        this.lbOffset += extra.length;
        this._renderLbRows(res.total_players || 0);
      } catch (_) {}
    }

    _renderLbRows(totalPlayers) {
      const stateEl = this._ui['lb-state'];
      const rowsEl = this._ui['lb-rows'];
      const moreBtn = this._ui['btn-lb-more'];
      rowsEl.innerHTML = '';
      if (!this.lbLoadedRows.length) {
        rowsEl.classList.add('hidden');
        moreBtn.classList.add('hidden');
        stateEl.classList.remove('hidden');
        stateEl.textContent = this.lbPeriod === 'weekly'
          ? 'No rankings yet this UTC week. Complete a run to claim #1!'
          : 'No rankings submitted yet. Be the first Skykeeper!';
        return;
      }
      stateEl.classList.add('hidden');
      rowsEl.classList.remove('hidden');
      for (const r of this.lbLoadedRows) {
        const row = document.createElement('div');
        row.className = `lb-row${r.is_me ? ' me' : ''}`;
        const rk = document.createElement('span');
        rk.className = 'lb-rank';
        rk.textContent = `#${r.rank}`;
        const av = document.createElement('span');
        av.className = 'lb-avatar-badge';
        const avDef = Sky.leaderboardUtils && Sky.leaderboardUtils.AVATAR_MAP.get(r.avatar_id);
        if (avDef) av.style.background = avDef.bg;
        av.innerHTML = this._renderAvatarSvg(r.avatar_id);
        const nm = document.createElement('span');
        nm.className = 'lb-name';
        nm.textContent = r.display_name;
        const mt = this._formatLbMetric(this.lbMode, r);
        const mc = document.createElement('span');
        mc.className = 'lb-metric';
        mc.innerHTML = `${mt.main}<small>${mt.sub}</small>`;
        row.appendChild(rk);
        row.appendChild(av);
        row.appendChild(nm);
        row.appendChild(mc);
        rowsEl.appendChild(row);
      }
      const capTotal = Math.min(100, Number(totalPlayers) || 0);
      moreBtn.classList.toggle('hidden', this.lbLoadedRows.length >= capTotal);
    }

    _renderLbMe(me) {
      if (!me || !me.has_profile) {
        this._ui['lb-me-name'].textContent = 'Create profile to submit';
        this._ui['lb-me-sub'].textContent = 'My Rank: — · Tap PROFILE above';
        this._ui['lb-me-avatar'].innerHTML = this._renderAvatarSvg(this.lbSelectedAvatar);
        return;
      }
      this.lbSelectedAvatar = me.avatar_id || this.lbSelectedAvatar;
      this._ui['lb-name-input'].value = me.display_name;
      this._ui['lb-me-name'].textContent = me.display_name;
      const avDef = Sky.leaderboardUtils && Sky.leaderboardUtils.AVATAR_MAP.get(me.avatar_id);
      if (avDef) this._ui['lb-me-avatar'].style.background = avDef.bg;
      this._ui['lb-me-avatar'].innerHTML = this._renderAvatarSvg(me.avatar_id);
      if (!me.has_entry) {
        this._ui['lb-me-sub'].textContent = 'My Rank: Unranked · Complete a run!';
      } else {
        const mt = this._formatLbMetric(this.lbMode, me);
        this._ui['lb-me-sub'].textContent = `My Rank: #${me.rank} of ${me.total_players} · Best: ${mt.main}`;
      }
    }

    async _saveLeaderboardProfile() {
      const msgEl = this._ui['lb-profile-msg'];
      if (!this.leaderboard || !this.leaderboard.isEnabled()) return;
      msgEl.classList.add('hidden');
      try {
        await this.leaderboard.saveProfile(this._ui['lb-name-input'].value, this.lbSelectedAvatar);
        Sky.audio.playMissionComplete();
        this._ui['lb-profile-panel'].classList.add('hidden');
        this._loadLeaderboard(true);
      } catch (err) {
        msgEl.textContent = (Sky.leaderboardUtils && Sky.leaderboardUtils.friendlyLbError(err)) || err.message;
        msgEl.classList.remove('hidden');
      }
    }

    /* ----- Friends & Rivalry System V1 (Beta) ----- */
    _setFrMsg(msg, isOk) {
      const el = this._ui['fr-msg'];
      if (!el) return;
      if (!msg) { el.classList.add('hidden'); el.classList.remove('ok'); el.textContent = ''; return; }
      el.textContent = msg;
      el.classList.toggle('ok', Boolean(isOk));
      el.classList.remove('hidden');
    }

    _syncFrBadges(reqCount, inviteCount) {
      const rc = Math.max(0, Number(reqCount) || 0);
      const ic = Math.max(0, Number(inviteCount) || 0);
      this.frIncomingCount = rc + ic;
      if (this._ui['fr-req-badge']) {
        this._ui['fr-req-badge'].textContent = String(rc);
        this._ui['fr-req-badge'].classList.toggle('hidden', rc <= 0);
      }
      if (this._ui['start-friends-badge']) {
        this._ui['start-friends-badge'].textContent = String(this.frIncomingCount);
        this._ui['start-friends-badge'].classList.toggle('hidden', this.frIncomingCount <= 0);
      }
    }

    _syncFrTabs() {
      for (const tab of document.querySelectorAll('.fr-tab')) {
        const active = tab.dataset.frTab === this.frTab;
        tab.classList.toggle('active', active);
        tab.setAttribute('aria-selected', active ? 'true' : 'false');
      }
      for (const p of ['friends', 'find', 'requests', 'rank']) {
        if (this._ui[`fr-panel-${p}`]) this._ui[`fr-panel-${p}`].classList.toggle('hidden', this.frTab !== p);
      }
      for (const t of document.querySelectorAll('.fr-lb-tab')) {
        const active = t.dataset.frMode === this.frMode;
        t.classList.toggle('active', active);
        t.setAttribute('aria-selected', active ? 'true' : 'false');
      }
      for (const per of document.querySelectorAll('.fr-lb-period')) {
        const active = per.dataset.frPeriod === this.frPeriod;
        per.classList.toggle('active', active);
        per.setAttribute('aria-selected', active ? 'true' : 'false');
      }
    }

    _makeFrAvatar(avatarId) {
      const av = document.createElement('span');
      av.className = 'lb-avatar-badge';
      const avDef = Sky.leaderboardUtils && Sky.leaderboardUtils.AVATAR_MAP.get(avatarId);
      if (avDef) av.style.background = avDef.bg;
      av.innerHTML = this._renderAvatarSvg(avatarId);
      return av;
    }

    openFriends(initialTab) {
      if (!this._ui['screen-friends']) return;
      this._hideOverlays();
      if (initialTab) this.frTab = initialTab;
      this.frPendingBlock = null;
      this._ui['fr-block-confirm'].classList.add('hidden');
      this._setFrMsg('');
      this._syncFrTabs();
      this._ui['screen-friends'].classList.remove('hidden');
      this._loadFriendsView();
    }

    closeFriends() {
      if (this._ui['screen-friends']) this._ui['screen-friends'].classList.add('hidden');
      this.frPendingBlock = null;
      if (this.mode === 'race_lobby' && this._ui['screen-race-lobby']) {
        this._ui['screen-race-lobby'].classList.remove('hidden');
      } else if (this.mode === 'start') {
        this._ui['screen-start'].classList.remove('hidden');
        this._syncStartUI();
      }
    }

    _frFriendlyMode(mode) {
      if (mode === 'survival') return 'Survival';
      if (mode === 'championship') return 'Championship';
      return 'Time Trial';
    }

    _frFormatDelta(mode, delta) {
      if (mode === 'survival') return formatTime((Number(delta) || 0) / 1000);
      return `${Number(delta || 0).toLocaleString()} pts`;
    }

    async _loadFriendsView() {
      const disabledNote = this._ui['fr-disabled-note'];
      const enabled = Boolean(this.friends && this.friends.isEnabled());
      disabledNote.classList.toggle('hidden', enabled);
      this._ui['btn-fr-refresh'].disabled = !enabled;
      if (!enabled) {
        for (const p of ['friends', 'find', 'requests', 'rank']) {
          this._ui[`fr-panel-${p}`].classList.add('hidden');
        }
        this._syncFrBadges(0, 0);
        return;
      }
      this._syncFrTabs();
      try {
        if (this.frTab === 'friends') {
          const [frRes, reqRes, invRes] = await Promise.all([
            this.friends.fetchFriends(),
            this.friends.fetchRequests().catch(() => null),
            this.friends.fetchRaceInvites().catch(() => null)
          ]);
          this._renderFriendsTab(frRes, invRes);
          if (reqRes) this._syncFrBadges(reqRes.incoming_count || 0, (invRes && invRes.incoming_count) || 0);
        } else if (this.frTab === 'requests') {
          const [reqRes, invRes] = await Promise.all([
            this.friends.fetchRequests(),
            this.friends.fetchRaceInvites().catch(() => null)
          ]);
          this._renderFriendRequests(reqRes);
          this._syncFrBadges(reqRes.incoming_count || 0, (invRes && invRes.incoming_count) || 0);
        } else if (this.frTab === 'rank') {
          await this._loadFriendsRank();
        }
      } catch (err) {
        this._setFrMsg((Sky.friendsUtils && Sky.friendsUtils.friendlyFriendsError(err)) || err.message);
      }
    }

    _renderFriendsTab(frRes, invRes) {
      const friends = (frRes && Array.isArray(frRes.friends)) ? frRes.friends : [];
      const blocked = (frRes && Array.isArray(frRes.blocked)) ? frRes.blocked : [];
      const invIn = (invRes && Array.isArray(invRes.incoming)) ? invRes.incoming : [];
      const invOut = (invRes && Array.isArray(invRes.outgoing)) ? invRes.outgoing : [];

      this._ui['fr-count-tag'].textContent = String(friends.length);
      this._ui['btn-fr-blocked-toggle'].textContent = `Blocked players (${blocked.length})`;

      const invSec = this._ui['fr-invites-section'];
      const invList = this._ui['fr-invites-list'];
      invList.innerHTML = '';
      const hasInv = invIn.length > 0 || invOut.length > 0;
      invSec.classList.toggle('hidden', !hasInv);
      for (const inv of invIn) {
        const row = document.createElement('div');
        row.className = 'fr-item fr-item-invite';
        row.appendChild(this._makeFrAvatar(inv.avatar_id));
        const info = document.createElement('div');
        info.className = 'fr-item-info';
        const nm = document.createElement('strong');
        nm.textContent = inv.display_name;
        const sub = document.createElement('span');
        sub.textContent = `Kite Race invite · Room ${inv.room_code}`;
        info.appendChild(nm); info.appendChild(sub);
        row.appendChild(info);
        const acts = document.createElement('div');
        acts.className = 'fr-row-actions';
        const acc = document.createElement('button');
        acc.type = 'button'; acc.className = 'btn btn-primary btn-xs'; acc.textContent = 'JOIN RACE';
        acc.addEventListener('click', () => this._acceptRaceInvite(inv.invite_id));
        const dec = document.createElement('button');
        dec.type = 'button'; dec.className = 'btn btn-secondary btn-xs'; dec.textContent = 'DECLINE';
        dec.addEventListener('click', () => this._declineOrCancelInvite(inv.invite_id, 'decline'));
        acts.appendChild(acc); acts.appendChild(dec);
        row.appendChild(acts);
        invList.appendChild(row);
      }
      for (const inv of invOut) {
        const row = document.createElement('div');
        row.className = 'fr-item';
        row.appendChild(this._makeFrAvatar(inv.avatar_id));
        const info = document.createElement('div');
        info.className = 'fr-item-info';
        const nm = document.createElement('strong');
        nm.textContent = inv.display_name;
        const sub = document.createElement('span');
        sub.textContent = inv.status === 'expired' ? `Expired invite · ${inv.room_code}` : `Invite sent · Room ${inv.room_code}`;
        info.appendChild(nm); info.appendChild(sub);
        row.appendChild(info);
        if (inv.status === 'pending') {
          const can = document.createElement('button');
          can.type = 'button'; can.className = 'btn btn-secondary btn-xs'; can.textContent = 'CANCEL';
          can.addEventListener('click', () => this._declineOrCancelInvite(inv.invite_id, 'cancel'));
          row.appendChild(can);
        }
        invList.appendChild(row);
      }

      const listEl = this._ui['fr-friends-list'];
      listEl.innerHTML = '';
      if (!friends.length) {
        const empty = document.createElement('div');
        empty.className = 'lb-state';
        empty.textContent = 'No friends yet. Use FIND to add someone by exact nickname!';
        listEl.appendChild(empty);
      } else {
        for (const f of friends) {
          const row = document.createElement('div');
          row.className = 'fr-item';
          row.appendChild(this._makeFrAvatar(f.avatar_id));
          const info = document.createElement('div');
          info.className = 'fr-item-info';
          const nm = document.createElement('strong');
          nm.textContent = f.display_name;
          const sub = document.createElement('span');
          sub.textContent = 'Mutual Friend';
          info.appendChild(nm); info.appendChild(sub);
          row.appendChild(info);

          const acts = document.createElement('div');
          acts.className = 'fr-row-actions';
          const ch = document.createElement('button');
          ch.type = 'button'; ch.className = 'btn btn-accent btn-xs'; ch.textContent = 'CHALLENGE';
          ch.addEventListener('click', () => this._challengeFriend(f.display_name));
          const rk = document.createElement('button');
          rk.type = 'button'; rk.className = 'btn btn-secondary btn-xs'; rk.textContent = 'RANKS';
          rk.addEventListener('click', () => {
            Sky.audio.playClick();
            this.frTab = 'rank';
            this._syncFrTabs();
            this._loadFriendsRank();
          });
          const rm = document.createElement('button');
          rm.type = 'button'; rm.className = 'btn btn-secondary btn-xs'; rm.textContent = 'REMOVE';
          rm.addEventListener('click', () => this._removeFriend(f.display_name));
          const bl = document.createElement('button');
          bl.type = 'button'; bl.className = 'btn btn-secondary btn-xs'; bl.textContent = 'BLOCK';
          bl.addEventListener('click', () => {
            this.frPendingBlock = f.display_name;
            this._ui['fr-block-confirm-text'].textContent = `Block ${f.display_name}? This removes them and prevents future requests/invites.`;
            this._ui['fr-block-confirm'].classList.remove('hidden');
          });
          acts.appendChild(ch); acts.appendChild(rk); acts.appendChild(rm); acts.appendChild(bl);
          row.appendChild(acts);
          listEl.appendChild(row);
        }
      }

      const blEl = this._ui['fr-blocked-list'];
      blEl.innerHTML = '';
      blEl.classList.toggle('hidden', !this.frBlockedOpen);
      if (!blocked.length) {
        const emptyB = document.createElement('div');
        emptyB.className = 'fr-hint';
        emptyB.textContent = 'No blocked players.';
        blEl.appendChild(emptyB);
      } else {
        for (const b of blocked) {
          const row = document.createElement('div');
          row.className = 'fr-item';
          row.appendChild(this._makeFrAvatar(b.avatar_id));
          const info = document.createElement('div');
          info.className = 'fr-item-info';
          const nm = document.createElement('strong');
          nm.textContent = b.display_name;
          const sub = document.createElement('span');
          sub.textContent = 'Blocked';
          info.appendChild(nm); info.appendChild(sub);
          row.appendChild(info);
          const un = document.createElement('button');
          un.type = 'button'; un.className = 'btn btn-secondary btn-xs'; un.textContent = 'UNBLOCK';
          un.addEventListener('click', () => this._unblockPlayer(b.display_name));
          row.appendChild(un);
          blEl.appendChild(row);
        }
      }
    }

    async _searchFriend() {
      if (!this.friends || !this.friends.isEnabled()) return;
      Sky.audio.playClick();
      this._setFrMsg('');
      const resEl = this._ui['fr-search-result'];
      resEl.innerHTML = '';
      const q = this._ui['fr-search-input'].value.trim();
      try {
        const res = await this.friends.searchCandidate(q);
        if (!res || !res.found) {
          const empty = document.createElement('div');
          empty.className = 'lb-state';
          empty.textContent = res && res.invalid
            ? 'Enter 3–16 letters, numbers, or underscores.'
            : 'No available player matched that exact nickname.';
          resEl.appendChild(empty);
          return;
        }
        const row = document.createElement('div');
        row.className = 'fr-item';
        row.appendChild(this._makeFrAvatar(res.avatar_id));
        const info = document.createElement('div');
        info.className = 'fr-item-info';
        const nm = document.createElement('strong');
        nm.textContent = res.display_name;
        const sub = document.createElement('span');
        sub.textContent = 'Leaderboard Player';
        info.appendChild(nm); info.appendChild(sub);
        row.appendChild(info);

        const acts = document.createElement('div');
        acts.className = 'fr-row-actions';
        if (res.relation === 'friends') {
          const p = document.createElement('span'); p.className = 'fr-pill ok'; p.textContent = 'ALREADY FRIENDS';
          acts.appendChild(p);
        } else if (res.relation === 'pending_sent') {
          const p = document.createElement('span'); p.className = 'fr-pill'; p.textContent = 'PENDING';
          acts.appendChild(p);
        } else if (res.relation === 'pending_received') {
          const p = document.createElement('span'); p.className = 'fr-pill'; p.textContent = 'REQUEST RECEIVED';
          acts.appendChild(p);
        } else {
          const btn = document.createElement('button');
          btn.type = 'button'; btn.className = 'btn btn-primary btn-xs'; btn.textContent = 'SEND REQUEST';
          btn.addEventListener('click', async () => {
            btn.disabled = true;
            try {
              await this.friends.sendRequest(res.display_name);
              Sky.audio.playMissionComplete();
              this._setFrMsg(`Friend request sent to ${res.display_name}!`, true);
              this._searchFriend();
            } catch (e) {
              this._setFrMsg((Sky.friendsUtils && Sky.friendsUtils.friendlyFriendsError(e)) || e.message);
              btn.disabled = false;
            }
          });
          acts.appendChild(btn);
        }
        row.appendChild(acts);
        resEl.appendChild(row);
      } catch (err) {
        this._setFrMsg((Sky.friendsUtils && Sky.friendsUtils.friendlyFriendsError(err)) || err.message);
      }
    }

    _renderFriendRequests(reqRes) {
      const inc = (reqRes && Array.isArray(reqRes.incoming)) ? reqRes.incoming : [];
      const out = (reqRes && Array.isArray(reqRes.outgoing)) ? reqRes.outgoing : [];
      const inEl = this._ui['fr-req-incoming'];
      const outEl = this._ui['fr-req-outgoing'];
      inEl.innerHTML = '';
      outEl.innerHTML = '';

      if (!inc.length) {
        const e = document.createElement('div'); e.className = 'lb-state'; e.textContent = 'No incoming requests.';
        inEl.appendChild(e);
      } else {
        for (const r of inc) {
          const row = document.createElement('div');
          row.className = 'fr-item';
          row.appendChild(this._makeFrAvatar(r.avatar_id));
          const info = document.createElement('div'); info.className = 'fr-item-info';
          const nm = document.createElement('strong'); nm.textContent = r.display_name;
          const sub = document.createElement('span'); sub.textContent = 'Wants to be friends';
          info.appendChild(nm); info.appendChild(sub); row.appendChild(info);
          const acts = document.createElement('div'); acts.className = 'fr-row-actions';
          const acc = document.createElement('button'); acc.type = 'button'; acc.className = 'btn btn-primary btn-xs'; acc.textContent = 'ACCEPT';
          acc.addEventListener('click', () => this._respondFriendReq(r.request_id, 'accept', r.display_name));
          const dec = document.createElement('button'); dec.type = 'button'; dec.className = 'btn btn-secondary btn-xs'; dec.textContent = 'DECLINE';
          dec.addEventListener('click', () => this._respondFriendReq(r.request_id, 'decline', r.display_name));
          acts.appendChild(acc); acts.appendChild(dec); row.appendChild(acts);
          inEl.appendChild(row);
        }
      }

      if (!out.length) {
        const e = document.createElement('div'); e.className = 'lb-state'; e.textContent = 'No pending sent requests.';
        outEl.appendChild(e);
      } else {
        for (const r of out) {
          const row = document.createElement('div');
          row.className = 'fr-item';
          row.appendChild(this._makeFrAvatar(r.avatar_id));
          const info = document.createElement('div'); info.className = 'fr-item-info';
          const nm = document.createElement('strong'); nm.textContent = r.display_name;
          const sub = document.createElement('span'); sub.textContent = 'Pending response';
          info.appendChild(nm); info.appendChild(sub); row.appendChild(info);
          const can = document.createElement('button'); can.type = 'button'; can.className = 'btn btn-secondary btn-xs'; can.textContent = 'CANCEL';
          can.addEventListener('click', () => this._respondFriendReq(r.request_id, 'cancel', r.display_name));
          row.appendChild(can);
          outEl.appendChild(row);
        }
      }
    }

    async _respondFriendReq(requestId, action, name) {
      if (!this.friends) return;
      Sky.audio.playClick();
      this._setFrMsg('');
      try {
        await this.friends.respondRequest(requestId, action);
        if (action === 'accept') {
          Sky.audio.playMissionComplete();
          this._setFrMsg(`You and ${name} are now friends!`, true);
        } else if (action === 'decline') {
          this._setFrMsg(`Declined request from ${name}.`, true);
        } else {
          this._setFrMsg(`Cancelled request to ${name}.`, true);
        }
        await this._loadFriendsView();
      } catch (err) {
        this._setFrMsg((Sky.friendsUtils && Sky.friendsUtils.friendlyFriendsError(err)) || err.message);
        this._loadFriendsView();
      }
    }

    async _removeFriend(name) {
      if (!this.friends) return;
      Sky.audio.playClick();
      this._setFrMsg('');
      try {
        await this.friends.removeFriend(name);
        this._setFrMsg(`Removed ${name} from your friends list.`, true);
        await this._loadFriendsView();
      } catch (err) {
        this._setFrMsg((Sky.friendsUtils && Sky.friendsUtils.friendlyFriendsError(err)) || err.message);
      }
    }

    async _confirmBlockPlayer() {
      const target = this.frPendingBlock;
      this.frPendingBlock = null;
      this._ui['fr-block-confirm'].classList.add('hidden');
      if (!target || !this.friends) return;
      Sky.audio.playClick();
      this._setFrMsg('');
      try {
        await this.friends.blockPlayer(target);
        this._setFrMsg(`Blocked ${target}. They can no longer send requests or invites.`, true);
        await this._loadFriendsView();
      } catch (err) {
        this._setFrMsg((Sky.friendsUtils && Sky.friendsUtils.friendlyFriendsError(err)) || err.message);
      }
    }

    async _unblockPlayer(name) {
      if (!this.friends) return;
      Sky.audio.playClick();
      this._setFrMsg('');
      try {
        await this.friends.unblockPlayer(name);
        this._setFrMsg(`Unblocked ${name}.`, true);
        await this._loadFriendsView();
      } catch (err) {
        this._setFrMsg((Sky.friendsUtils && Sky.friendsUtils.friendlyFriendsError(err)) || err.message);
      }
    }

    async _loadFriendsRank() {
      if (!this.friends || !this.friends.isEnabled()) return;
      const metaEl = this._ui['fr-lb-meta'];
      const rowsEl = this._ui['fr-lb-rows'];
      metaEl.textContent = 'Loading friends rankings...';
      try {
        const [lbRes, rvRes] = await Promise.all([
          this.friends.fetchFriendsLeaderboard(this.frMode, this.frPeriod),
          this.friends.fetchRivalrySummary(this.frPeriod)
        ]);
        const myRankStr = lbRes.my_rank ? `#${lbRes.my_rank} of ${lbRes.total_ranked}` : 'Unranked';
        metaEl.textContent = `My Rank: ${myRankStr} · Friends: ${lbRes.total_friends || 0}`;
        rowsEl.innerHTML = '';
        const rows = Array.isArray(lbRes.rows) ? lbRes.rows : [];
        if (!rows.length) {
          const empty = document.createElement('div');
          empty.className = 'lb-state';
          empty.textContent = 'No qualifying scores in your friends circle yet.';
          rowsEl.appendChild(empty);
        } else {
          for (const r of rows) {
            const row = document.createElement('div');
            row.className = `lb-row${r.is_me ? ' me' : ''}`;
            const rk = document.createElement('span'); rk.className = 'lb-rank'; rk.textContent = `#${r.rank}`;
            const av = this._makeFrAvatar(r.avatar_id);
            const nm = document.createElement('span'); nm.className = 'lb-name'; nm.textContent = r.display_name;
            const mt = this._formatLbMetric(this.frMode, r);
            const mc = document.createElement('span'); mc.className = 'lb-metric'; mc.innerHTML = `${mt.main}<small>${mt.sub}</small>`;
            row.appendChild(rk); row.appendChild(av); row.appendChild(nm); row.appendChild(mc);
            rowsEl.appendChild(row);
          }
        }
        this._renderRivalrySummary(rvRes);
      } catch (err) {
        metaEl.textContent = 'Could not load rankings.';
        this._setFrMsg((Sky.friendsUtils && Sky.friendsUtils.friendlyFriendsError(err)) || err.message);
      }
    }

    _renderRivalrySummary(rv) {
      const textEl = this._ui['fr-rivalry-text'];
      const modesEl = this._ui['fr-rivalry-modes'];
      modesEl.innerHTML = '';
      if (!rv || !rv.closest_rival) {
        textEl.textContent = 'Play a ranked run and add friends to unlock rivalry comparisons!';
      } else {
        const c = rv.closest_rival;
        const mLabel = this._frFriendlyMode(c.mode);
        const gap = this._frFormatDelta(c.mode, c.delta);
        if (c.status === 'behind') {
          textEl.textContent = `You are ${gap} behind ${c.rival_name} in ${mLabel}.`;
        } else if (c.status === 'ahead') {
          textEl.textContent = `You are ${gap} ahead of ${c.rival_name} in ${mLabel}.`;
        } else {
          textEl.textContent = `You are tied with ${c.rival_name} in ${mLabel}!`;
        }
      }
      const cats = (rv && Array.isArray(rv.categories)) ? rv.categories : [];
      for (const c of cats) {
        const chip = document.createElement('div');
        chip.className = 'fr-rival-chip';
        const title = document.createElement('span');
        title.textContent = this._frFriendlyMode(c.mode);
        const sub = document.createElement('small');
        const gap = this._frFormatDelta(c.mode, c.delta);
        if (c.status === 'unranked') sub.textContent = `Leader: ${c.rival_name}`;
        else if (c.status === 'tied') sub.textContent = `Tied · ${c.rival_name}`;
        else sub.textContent = `${c.status === 'ahead' ? '+' : '-'}${gap} vs ${c.rival_name}`;
        chip.appendChild(title); chip.appendChild(sub);
        modesEl.appendChild(chip);
      }
    }

    async _challengeFriend(friendName) {
      if (!this.friends || !this.friends.isEnabled()) return;
      Sky.audio.playClick();
      this._setFrMsg(`Creating race invitation for ${friendName}...`);
      try {
        const mgr = this._ensureRaceMgr();
        if (!mgr || !mgr.isConfigured()) {
          throw new Error('Online Kite Race is not available on this build.');
        }
        const myName = (this.leaderboard && this.leaderboard.profile && this.leaderboard.profile.display_name)
          || (this._ui['race-name-input'] && this._ui['race-name-input'].value)
          || 'Skykeeper';
        if (!mgr.room || mgr.room.status !== 'waiting' || !mgr.roomCode) {
          await mgr.createRoom(myName, this._raceLiveryId());
        }
        await this.friends.createRaceInvite(friendName, mgr.roomCode);
        this._hideOverlays();
        this._ui['screen-race-lobby'].classList.remove('hidden');
        this.mode = 'race_lobby';
        this._setRaceMsg('race-lobby-msg', `Invited ${friendName} to room ${mgr.roomCode}!`);
      } catch (err) {
        this._setFrMsg((Sky.friendsUtils && Sky.friendsUtils.friendlyFriendsError(err)) || err.message);
      }
    }

    async _acceptRaceInvite(inviteId) {
      if (!this.friends || !this.friends.isEnabled()) return;
      Sky.audio.playClick();
      this._setFrMsg('Joining friend race room...');
      try {
        const res = await this.friends.respondRaceInvite(inviteId, 'accept');
        if (!res || !res.room_code) throw new Error('Invitation room unavailable.');
        const mgr = this._ensureRaceMgr();
        const myName = (this.leaderboard && this.leaderboard.profile && this.leaderboard.profile.display_name)
          || (this._ui['race-name-input'] && this._ui['race-name-input'].value)
          || 'Skykeeper';
        await mgr.joinRoom(res.room_code, myName, this._raceLiveryId());
        this._hideOverlays();
        this._ui['screen-race-lobby'].classList.remove('hidden');
        this.mode = 'race_lobby';
      } catch (err) {
        this._setFrMsg((Sky.friendsUtils && Sky.friendsUtils.friendlyFriendsError(err)) || err.message);
        this._loadFriendsView();
      }
    }

    async _declineOrCancelInvite(inviteId, action) {
      if (!this.friends) return;
      Sky.audio.playClick();
      this._setFrMsg('');
      try {
        await this.friends.respondRaceInvite(inviteId, action);
        this._setFrMsg(action === 'decline' ? 'Race invitation declined.' : 'Race invitation cancelled.', true);
        await this._loadFriendsView();
      } catch (err) {
        this._setFrMsg((Sky.friendsUtils && Sky.friendsUtils.friendlyFriendsError(err)) || err.message);
        this._loadFriendsView();
      }
    }

    /* ----- Daily Sankranti Challenges Screen ----- */
    openChallenges() {
      if (!this._ui['screen-challenges']) return;
      this.workshopCoins = Sky.Storage.getWorkshopCoins ? Sky.Storage.getWorkshopCoins() : this.workshopCoins;
      this.dailyChallenges = Sky.Storage.getDailyChallenges ? Sky.Storage.getDailyChallenges() : this.dailyChallenges;
      this._hideOverlays();
      this._renderChallengesUI();
      this._ui['screen-challenges'].classList.remove('hidden');
    }

    closeChallenges() {
      if (this._ui['screen-challenges']) this._ui['screen-challenges'].classList.add('hidden');
      if (this.mode === 'start') {
        this._ui['screen-start'].classList.remove('hidden');
        this._syncStartUI();
      }
    }

    _renderChallengesUI() {
      const state = this.dailyChallenges || (Sky.Storage.getDailyChallenges ? Sky.Storage.getDailyChallenges() : { date: '', challenges: {}, earnedCoins: 0 });
      const defs = Sky.DAILY_CHALLENGES || [];
      const totalReward = defs.reduce((s, d) => s + (Number(d.reward) || 0), 0);
      const doneCount = defs.filter((d) => state.challenges[d.id] && state.challenges[d.id].completed).length;
      const remaining = Math.max(0, defs.length - doneCount);

      if (this._ui['dc-date']) this._ui['dc-date'].textContent = state.date || '';
      if (this._ui['dc-coins']) this._ui['dc-coins'].textContent = this.workshopCoins.toLocaleString();
      if (this._ui['dc-remaining']) {
        this._ui['dc-remaining'].textContent = remaining === 0 ? 'All done!' : `${remaining} left`;
      }
      if (this._ui['dc-earned']) {
        this._ui['dc-earned'].textContent = `${state.earnedCoins || 0} / ${totalReward} coins`;
      }

      const listEl = this._ui['dc-list'];
      if (!listEl) return;
      listEl.innerHTML = '';
      for (const def of defs) {
        const entry = state.challenges[def.id] || { progress: 0, completed: false, rewarded: false };
        const pct = clamp((entry.progress / def.target) * 100, 0, 100);
        const card = document.createElement('div');
        card.className = `dc-item${entry.completed ? ' done' : ''}`;
        card.dataset.challengeId = def.id;

        const head = document.createElement('div');
        head.className = 'dc-item-head';
        const title = document.createElement('strong');
        title.className = 'dc-item-title';
        title.textContent = def.title;
        const reward = document.createElement('span');
        reward.className = 'dc-reward-pill';
        reward.textContent = entry.rewarded ? `✓ +${def.reward}` : `+${def.reward} COINS`;
        head.appendChild(title);
        head.appendChild(reward);

        const desc = document.createElement('p');
        desc.className = 'dc-item-desc';
        desc.textContent = def.desc;

        const progRow = document.createElement('div');
        progRow.className = 'dc-progress-row';
        const progText = document.createElement('span');
        progText.textContent = `${Math.min(def.target, entry.progress)} / ${def.target}`;
        const status = document.createElement('span');
        status.className = 'dc-status';
        status.textContent = entry.completed ? 'COMPLETED' : 'IN PROGRESS';
        progRow.appendChild(progText);
        progRow.appendChild(status);

        const track = document.createElement('div');
        track.className = 'dc-track';
        const fill = document.createElement('div');
        fill.className = 'dc-fill';
        fill.style.width = `${pct}%`;
        track.appendChild(fill);

        card.appendChild(head);
        card.appendChild(desc);
        card.appendChild(progRow);
        card.appendChild(track);
        listEl.appendChild(card);
      }
    }

    /* ----- Cosmetic-Only Kite Workshop Controller ----- */
    openWorkshop() {
      if (!this._ui['screen-workshop']) return;
      this.workshopCoins = Sky.Storage.getWorkshopCoins ? Sky.Storage.getWorkshopCoins() : this.workshopCoins;
      this.unlockedKites = Sky.Storage.getUnlockedKites ? Sky.Storage.getUnlockedKites() : this.unlockedKites;
      const showcase = Sky.WORKSHOP_KITES || ['surya'];
      this.wsPreviewId = showcase.includes(this.liveryId) ? this.liveryId : 'surya';
      this._setWorkshopFeedback('', false);
      this._hideOverlays();
      this._renderWorkshopUI();
      this._ui['screen-workshop'].classList.remove('hidden');
      this._startWorkshopPreview();
    }

    closeWorkshop() {
      this._stopWorkshopPreview();
      if (this._ui['screen-workshop']) this._ui['screen-workshop'].classList.add('hidden');
      if (this.mode === 'start') {
        this._ui['screen-start'].classList.remove('hidden');
        this._syncStartUI();
      }
    }

    _setWorkshopFeedback(msg, isWarn) {
      const el = this._ui['ws-feedback'];
      if (!el) return;
      if (!msg) {
        el.textContent = '';
        el.classList.add('hidden');
        return;
      }
      el.textContent = msg;
      el.classList.toggle('warn', Boolean(isWarn));
      el.classList.remove('hidden');
    }

    _renderWorkshopUI() {
      const showcase = Sky.WORKSHOP_KITES || ['surya'];
      if (this._ui['ws-coins']) this._ui['ws-coins'].textContent = this.workshopCoins.toLocaleString();
      const def = Sky.KITE_LIVERIES[this.wsPreviewId] || Sky.KITE_LIVERIES.surya;
      const unlocked = this.unlockedKites.includes(def.id);
      const equipped = this.liveryId === def.id;
      const price = Math.max(0, Math.floor(Number(def.price) || 0));

      this._ui['ws-kite-name'].textContent = def.name;
      this._ui['ws-kite-desc'].textContent = def.subtitle || 'Cosmetic kite design';
      const statusEl = this._ui['ws-kite-status'];
      statusEl.classList.toggle('locked', !unlocked);
      statusEl.textContent = equipped ? 'EQUIPPED' : unlocked ? (price === 0 ? 'FREE STARTER' : 'UNLOCKED') : `${price} COINS`;

      const actionBtn = this._ui['btn-ws-action'];
      if (equipped) {
        actionBtn.textContent = 'EQUIPPED';
        actionBtn.disabled = true;
      } else if (unlocked) {
        actionBtn.textContent = 'SELECT KITE';
        actionBtn.disabled = false;
      } else {
        actionBtn.textContent = `UNLOCK · ${price} COINS`;
        actionBtn.disabled = this.workshopCoins < price;
      }

      const listEl = this._ui['ws-collection'];
      if (!listEl) return;
      listEl.innerHTML = '';
      for (const id of showcase) {
        const k = Sky.KITE_LIVERIES[id];
        if (!k) continue;
        const kUnlocked = this.unlockedKites.includes(id);
        const kEquipped = this.liveryId === id;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `ws-item${id === this.wsPreviewId ? ' previewing' : ''}${kEquipped ? ' equipped' : ''}`;
        btn.dataset.kiteId = id;
        btn.setAttribute('role', 'option');
        btn.setAttribute('aria-selected', id === this.wsPreviewId ? 'true' : 'false');

        const cv = document.createElement('canvas');
        cv.className = 'ws-thumb';
        cv.width = 58;
        cv.height = 58;
        btn.appendChild(cv);

        const nm = document.createElement('span');
        nm.className = 'ws-item-name';
        nm.textContent = k.name;
        btn.appendChild(nm);

        const bd = document.createElement('span');
        bd.className = `ws-item-badge${kUnlocked ? '' : ' locked'}`;
        bd.textContent = kEquipped ? 'EQUIPPED' : kUnlocked ? 'OWNED' : `${k.price} COINS`;
        btn.appendChild(bd);

        btn.addEventListener('click', () => {
          Sky.audio.playClick();
          this.wsPreviewId = id;
          this._setWorkshopFeedback('', false);
          this._renderWorkshopUI();
        });
        listEl.appendChild(btn);
        if (Sky.drawKitePreview) Sky.drawKitePreview(cv, id, 0.3);
      }
      if (Sky.drawKitePreview && this._ui['ws-preview-canvas']) {
        Sky.drawKitePreview(this._ui['ws-preview-canvas'], this.wsPreviewId, this._wsTime);
      }
    }

    _handleWorkshopAction() {
      const id = this.wsPreviewId;
      const def = Sky.KITE_LIVERIES[id];
      if (!def) return;
      if (this.unlockedKites.includes(id)) {
        Sky.audio.playClick();
        this.liveryId = id;
        Sky.Storage.setSelectedKite(id);
        this._setWorkshopFeedback(`Equipped ${def.name}!`, false);
        this._renderWorkshopUI();
        return;
      }
      const res = Sky.Storage.unlockKiteWithCoins(id);
      if (!res.ok) {
        this._setWorkshopFeedback(
          res.reason === 'insufficient_coins'
            ? `Need ${Math.max(0, (def.price || 0) - res.coins)} more coins.`
            : 'Already unlocked.',
          true
        );
        return;
      }
      Sky.audio.playMissionComplete();
      this.workshopCoins = res.coins;
      this.unlockedKites = res.unlocked;
      this.liveryId = id;
      Sky.Storage.setSelectedKite(id);
      this._setWorkshopFeedback(`Unlocked & equipped ${def.name}!`, false);
      this._renderWorkshopUI();
    }

    _startWorkshopPreview() {
      this._stopWorkshopPreview();
      this._wsLastTs = performance.now();
      const tick = (ts) => {
        if (!this._ui['screen-workshop'] || this._ui['screen-workshop'].classList.contains('hidden')) {
          this._wsRafId = 0;
          return;
        }
        const dt = clamp((ts - this._wsLastTs) / 1000, 0.001, 0.05);
        this._wsLastTs = ts;
        this._wsTime += dt;
        if (Sky.drawKitePreview && this._ui['ws-preview-canvas']) {
          Sky.drawKitePreview(this._ui['ws-preview-canvas'], this.wsPreviewId, this._wsTime);
        }
        this._wsRafId = requestAnimationFrame(tick);
      };
      this._wsRafId = requestAnimationFrame(tick);
    }

    _stopWorkshopPreview() {
      if (this._wsRafId) {
        cancelAnimationFrame(this._wsRafId);
        this._wsRafId = 0;
      }
    }

    async _raceCreate() {
      Sky.audio.playClick();
      const mgr = this._ensureRaceMgr();
      if (!mgr || !mgr.isConfigured()) {
        this._setRaceMsg('race-menu-msg', 'Online Kite Race is not configured yet on this build. Solo mode works offline.');
        return;
      }
      this._setRaceMsg('race-menu-msg', 'Creating private room...');
      try {
        await mgr.createRoom(this._ui['race-name-input'].value, this._raceLiveryId());
        this._setRaceMsg('race-menu-msg', '');
        this._hideOverlays();
        this._ui['screen-race-lobby'].classList.remove('hidden');
        this.mode = 'race_lobby';
      } catch (err) {
        this._setRaceMsg('race-menu-msg', err.message || 'Could not create room.');
      }
    }

    async _raceJoin() {
      Sky.audio.playClick();
      const mgr = this._ensureRaceMgr();
      if (!mgr || !mgr.isConfigured()) {
        this._setRaceMsg('race-menu-msg', 'Online Kite Race is not configured yet on this build. Solo mode works offline.');
        return;
      }
      this._setRaceMsg('race-menu-msg', 'Joining room...');
      try {
        await mgr.joinRoom(this._ui['race-code-input'].value, this._ui['race-name-input'].value, this._raceLiveryId());
        this._setRaceMsg('race-menu-msg', '');
        this._hideOverlays();
        this._ui['screen-race-lobby'].classList.remove('hidden');
        this.mode = 'race_lobby';
      } catch (err) {
        this._setRaceMsg('race-menu-msg', err.message || 'Could not join room.');
      }
    }

    _raceCopyCode() {
      Sky.audio.playClick();
      const code = this.raceMgr && this.raceMgr.roomCode;
      if (!code) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(code).then(() => {
          this._setRaceMsg('race-lobby-msg', `Copied ${code} — share it with your friend!`);
        }).catch(() => this._setRaceMsg('race-lobby-msg', `Room code: ${code}`));
      } else {
        this._setRaceMsg('race-lobby-msg', `Room code: ${code}`);
      }
    }

    async _raceToggleReady() {
      if (!this.raceMgr || !this.raceMgr.room) return;
      Sky.audio.playClick();
      const me = (this.raceMgr.room.members || []).find((m) => m.is_me);
      try {
        await this.raceMgr.setReady(!(me && me.is_ready), this._raceLiveryId());
      } catch (err) {
        this._setRaceMsg('race-lobby-msg', err.message || 'Could not update ready state.');
      }
    }

    async _raceHostStart() {
      if (!this.raceMgr) return;
      Sky.audio.playClick();
      this._requestLandscapeFullscreen();
      try {
        await this.raceMgr.startMatch();
      } catch (err) {
        this._setRaceMsg('race-lobby-msg', err.message || 'Cannot start race yet.');
      }
    }

    async _raceRematch() {
      if (!this.raceMgr) return;
      Sky.audio.playClick();
      this._requestLandscapeFullscreen();
      try {
        await this.raceMgr.requestRematch();
      } catch (err) {
        this._setRaceMsg('race-result-note', err.message || 'Only the host can start a rematch.');
      }
    }

    async _raceLeaveToMenu() {
      Sky.audio.playClick();
      if (this.raceMgr) {
        await this.raceMgr.leaveRoom().catch(() => {});
      }
      this.goToMenu();
    }

    _syncRacePresence(connected, away) {
      if (!this._ui['race-conn-dot']) return;
      this._ui['race-conn-dot'].className = 'race-dot' + (!connected ? ' off' : away ? ' away' : '');
      if (this._ui['race-opp-status']) {
        this._ui['race-opp-status'].classList.toggle('hidden', connected && !away);
        this._ui['race-opp-status'].textContent = !connected ? 'Offline' : 'Away';
      }
    }

    _syncRaceConnection(conn) {
      if (this.mode === 'race_lobby' && conn === 'reconnecting') {
        this._setRaceMsg('race-lobby-msg', 'Connection hiccup — reconnecting...');
      }
    }

    _handleRaceRoomState(state) {
      if (!state) return;
      this.raceMode = true;
      const members = Array.isArray(state.members) ? state.members : [];
      const s1 = members.find((m) => m.seat === 1);
      const s2 = members.find((m) => m.seat === 2);
      const me = members.find((m) => m.is_me);

      if (this._ui['race-lobby-code']) {
        this._ui['race-lobby-code'].textContent = state.room_code;
      }
      const paintSeat = (idx, m) => {
        const box = this._ui[`race-seat-${idx}`];
        const nm = this._ui[`race-seat-${idx}-name`];
        const lv = this._ui[`race-seat-${idx}-livery`];
        const st = this._ui[`race-seat-${idx}-status`];
        if (!box) return;
        nm.textContent = m ? m.display_name : 'Waiting...';
        if (lv) {
          const livDef = m && Sky.KITE_LIVERIES && Sky.KITE_LIVERIES[m.livery_id];
          lv.textContent = livDef ? livDef.name : '—';
        }
        st.textContent = !m ? 'Open' : m.is_ready ? 'Ready!' : 'Joined';
        box.classList.toggle('ready', Boolean(m && m.is_ready));
      };
      paintSeat(1, s1);
      paintSeat(2, s2);

      if (this._ui['btn-race-ready'] && me) {
        this._ui['btn-race-ready'].textContent = me.is_ready ? 'UNREADY' : 'MARK READY';
      }
      const canStart = Boolean(state.is_host && s1 && s2 && s1.is_ready && s2.is_ready && state.status === 'waiting');
      if (this._ui['btn-race-start']) {
        this._ui['btn-race-start'].disabled = !canStart;
        this._ui['btn-race-start'].classList.toggle('hidden', !state.is_host);
      }

      if (state.status === 'cancelled') {
        this._raceLeaveToMenu();
        return;
      }
      if (state.status === 'waiting' && this.mode === 'race_result') {
        this._hideOverlays();
        this._ui['screen-race-lobby'].classList.remove('hidden');
        this.mode = 'race_lobby';
        this._setRaceMsg('race-lobby-msg', `Rematch Round ${state.match_round} — mark Ready!`);
        return;
      }
      if ((state.status === 'countdown' || state.status === 'active') &&
          (this.mode === 'race_lobby' || this.mode === 'race_result' || this.raceRoundActive !== state.match_round)) {
        this._prepareRaceMatch(state);
      }
      if (state.status === 'finished' && (this.mode === 'playing' || this.mode === 'race_result')) {
        this._showRaceResults(state);
      }
    }

    _prepareRaceMatch(state) {
      this.championshipMode = false;
      this.champRoundDef = null;
      this._champRoundFinished = false;
      this.timeTrialMode = false;
      this.survivalMode = false;
      this.survivalTime = 0;
      this.survivalLevel = 1;
      this.survivalPeakLevel = 1;
      this._survivalFinished = false;
      document.body.classList.remove('is-championship');
      document.body.classList.remove('is-time-trial');
      document.body.classList.remove('is-survival');
      if (this._ui['screen-gameover']) {
        this._ui['screen-gameover'].classList.remove('is-time-trial-result');
        this._ui['screen-gameover'].classList.remove('is-survival-result');
      }
      if (this._ui['hud-tt-tokens']) this._ui['hud-tt-tokens'].classList.add('hidden');
      this.raceMode = true;
      this.raceRoundActive = state.match_round;
      this.raceSubmitted = false;
      this.raceStartAtMs = Date.parse(state.start_at || 0);
      this.raceEndAtMs = Date.parse(state.end_at || 0);
      this.raceSeed = Number(state.race_seed) || 1;
      this.raceLastSlot = -1;
      this.raceRng = Sky.RaceManager && Sky.raceUtils ? Sky.raceUtils.createRng(state.race_seed) : null;
      this.raceStunTimer = 0;
      this.raceLastCountShown = '';

      this.score = 0;
      this.stageScore = 0;
      this.stageIdx = 1; // Bright fair Village Courtyard palette for balanced 90s race
      this.endless = false;
      this.lives = P.START_LIVES;
      this.combo = 0;
      this.comboTimer = 0;
      this.maxCombo = 1;
      this.tokensCollected = 0;
      this.timeFlown = 0;
      this.timer = Math.max(0, (this.raceEndAtMs - this.raceMgr.estimatedServerNow()) / 1000);
      const st = Sky.STAGES[1];
      this.stageFrom = st;
      this.stageTo = st;
      this.stageBlend = 1;

      this.tokens = [];
      this.mugguRings = [];
      this.rivals = [];
      this.birds = [];
      this.squalls = [];
      this.lanterns = [];
      this.buntings = [];
      this.particles = [];
      this.popups = [];
      this.kiteTrail = [];
      this.snapFlash = 0;
      this.tokenSpawn = 0.7;
      this.rivalSpawn = 3.2;
      this.birdSpawn = 5.5;
      this.wind.reset(st);
      this.kite.reset(this.anchor.x, this.bounds.top + (this.bounds.bottom - this.bounds.top) * 0.45);
      this.tutorialActive = false;

      this._hideOverlays();
      this._ui['hud'].classList.remove('hidden');
      if (this._ui['hud-lives']) this._ui['hud-lives'].classList.add('hidden');
      const spw = document.getElementById('stage-progress-wrap');
      if (spw) spw.classList.add('hidden');
      if (this._ui['hud-mission']) this._ui['hud-mission'].classList.add('hidden');
      if (this._ui['flight-hint']) this._ui['flight-hint'].classList.add('hidden');
      if (this._ui['hud-race-strip']) this._ui['hud-race-strip'].classList.remove('hidden');

      const opp = (state.members || []).find((m) => !m.is_me);
      if (this._ui['race-opp-name']) this._ui['race-opp-name'].textContent = opp ? opp.display_name : 'Opponent';
      if (this._ui['race-opp-score']) this._ui['race-opp-score'].textContent = '0';

      if (this.raceMgr.estimatedServerNow() < this.raceStartAtMs) {
        this.mode = 'race_countdown';
        this._ui['race-countdown'].classList.remove('hidden');
      } else {
        this.mode = 'playing';
        this._ui['race-countdown'].classList.add('hidden');
      }
      Sky.audio.playMusic('gameplay', true);
      this._updateHUD();
      this._syncOrientationState();
    }

    _finishRaceMatch() {
      if (this.raceSubmitted) return;
      this.raceSubmitted = true;
      this.kite.invuln = 2;
      Sky.audio.playStageClear();
      this.raceMgr.submitResult(this.score).then((state) => {
        if (state) this._showRaceResults(state);
      }).catch(() => {
        if (this.raceMgr && this.raceMgr.room) this._showRaceResults(this.raceMgr.room);
      });
    }

    _showRaceResults(state) {
      this._pausedByOrientation = false;
      this.mode = 'race_result';
      this._hideOverlays();
      this._ui['hud'].classList.add('hidden');
      this._syncOrientationState();
      if (this._ui['race-countdown']) this._ui['race-countdown'].classList.add('hidden');
      const members = Array.isArray(state.members) ? state.members : [];
      const me = members.find((m) => m.is_me);
      const opp = members.find((m) => !m.is_me);
      const myScore = me && me.final_score !== null ? me.final_score : this.score;
      const oppScore = opp && opp.final_score !== null ? opp.final_score : (this.raceMgr && this.raceMgr.opponent ? this.raceMgr.opponent.score : 0);

      let title = 'Tie Match!';
      let outcome = 'TIE';
      let note = '';
      if (opp && opp.forfeited) {
        title = 'Opponent Left — You Win!';
        outcome = 'FORFEIT';
      } else if (me && me.forfeited) {
        title = 'Match Forfeited';
        outcome = 'LEFT';
      } else if (opp && opp.final_score === null) {
        title = 'Waiting for Opponent...';
        outcome = 'PENDING';
        note = 'Waiting briefly for your opponent\'s final score sync.';
      } else if (myScore > oppScore) {
        title = 'You Won the Race!';
        outcome = 'WIN';
      } else if (myScore < oppScore) {
        title = 'Good Flight — You Lost';
        outcome = 'LOSS';
      }

      this._ui['race-result-title'].textContent = title;
      this._ui['race-result-sub'].textContent = `Round ${state.match_round} · ${state.duration_s}s Kite Race`;
      this._ui['race-res-me-label'].textContent = me ? me.display_name : 'YOU';
      this._ui['race-res-me-score'].textContent = myScore.toLocaleString();
      this._ui['race-res-outcome'].textContent = outcome;
      this._ui['race-res-opp-label'].textContent = opp ? opp.display_name : 'OPPONENT';
      this._ui['race-res-opp-score'].textContent = oppScore.toLocaleString();
      if (this._ui['race-res-meta']) {
        this._ui['race-res-meta'].textContent = `Max combo: x${this.maxCombo} · Duration: ${state.duration_s}s`;
      }
      this._setRaceMsg('race-result-note', note || (!state.is_host ? 'Host can start a Rematch.' : ''));
      this._ui['btn-race-rematch'].classList.toggle('hidden', !state.is_host);
      this._ui['screen-race-result'].classList.remove('hidden');
    }

    _renderMissionsList(containerEl, countEl) {
      const total = (Sky.MISSIONS || []).length;
      const done = this.missions.completedList;
      const bonusSum = done.reduce((acc, m) => acc + (Number(m.rewardPoints) || 0), 0);
      if (countEl) {
        countEl.textContent = done.length ? `${done.length} / ${total} · +${bonusSum} pts` : `0 / ${total}`;
      }
      if (!containerEl) return;
      containerEl.innerHTML = '';
      if (!done.length) {
        const empty = document.createElement('span');
        empty.className = 'mission-empty';
        empty.textContent = 'No bonus missions completed yet — try again next flight!';
        containerEl.appendChild(empty);
        return;
      }
      for (const m of done) {
        const chip = document.createElement('span');
        chip.className = 'mission-chip';
        chip.textContent = `✓ ${m.title} (+${m.rewardPoints})`;
        containerEl.appendChild(chip);
      }
    }

    continueEndless() {
      if (this.mode !== 'celebration') return;
      this._ui['screen-celebration'].classList.add('hidden');
      this._ui['hud'].classList.remove('hidden');
      this.mode = 'playing';
      this._pausedByOrientation = false;
      this.lastFrameTs = performance.now();
      this._showStageBanner(
        'ENDLESS CELEBRATION',
        Sky.ENDLESS_STAGE.title,
        Sky.ENDLESS_STAGE.tip,
        'Score, lives & missions carry forward!',
        3.0
      );
      this._updateHUD();
      this._syncOrientationState();
    }

    _resetGameOverLabels() {
      if (this._ui['go-score-label']) this._ui['go-score-label'].textContent = 'FINAL SCORE';
      if (this._ui['go-best-label']) this._ui['go-best-label'].textContent = 'BEST SCORE';
      if (this._ui['go-bonus-label']) this._ui['go-bonus-label'].textContent = 'BONUS EARNED';
      if (this._ui['go-stage-label']) this._ui['go-stage-label'].textContent = 'STAGE';
      if (this._ui['go-time-label']) this._ui['go-time-label'].textContent = 'Time flown:';
    }

    _finishSurvival() {
      this._pausedByOrientation = false;
      this.mode = 'gameover';
      this.lastSoloMode = 'survival';
      this._syncOrientationState();
      this._clearNotice();
      Sky.audio.updateAmbience(false, 0, 0);
      Sky.audio.playGameOver();

      const survivedClean = Math.max(0, Math.round(this.survivalTime * 10) / 10);
      let isNewTime = false;
      let isNewScore = false;
      if (!this._survivalFinished) {
        this._survivalFinished = true;
        if (survivedClean > 0 && survivedClean > this.survivalBestTime) {
          this.survivalBestTime = survivedClean;
          isNewTime = true;
          if (Sky.Storage.setSurvivalBestTime) Sky.Storage.setSurvivalBestTime(this.survivalBestTime);
        }
        if (this.score > 0 && this.score > this.survivalBestScore) {
          this.survivalBestScore = this.score;
          isNewScore = true;
          if (Sky.Storage.setSurvivalBestScore) Sky.Storage.setSurvivalBestScore(this.survivalBestScore);
        }
        this._survivalLastNewTime = isNewTime;
        this._survivalLastNewScore = isNewScore;
      } else {
        isNewTime = Boolean(this._survivalLastNewTime);
        isNewScore = Boolean(this._survivalLastNewScore);
      }

      const earnedCoins = this._awardWorkshopCoinsForRun();
      const dailyRes = this._recordDailyChallengesForRun();
      const dailyCoins = dailyRes && dailyRes.coinsAwarded ? dailyRes.coinsAwarded : 0;

      this._ui['hud'].classList.add('hidden');
      this._ui['tension-vignette'].style.opacity = '0';
      this._ui['screen-gameover'].classList.remove('is-time-trial-result');
      this._ui['screen-gameover'].classList.add('is-survival-result');
      if (this._ui['go-score-label']) this._ui['go-score-label'].textContent = 'FINAL SCORE';
      if (this._ui['go-best-label']) this._ui['go-best-label'].textContent = 'BEST SCORE';
      if (this._ui['go-bonus-label']) this._ui['go-bonus-label'].textContent = 'SURVIVED';
      if (this._ui['go-stage-label']) this._ui['go-stage-label'].textContent = 'PEAK LEVEL';
      if (this._ui['go-time-label']) this._ui['go-time-label'].textContent = 'Best time:';

      const newAny = isNewTime || isNewScore;
      this._ui['gameover-kicker'].textContent = 'SURVIVAL RUN COMPLETE';
      this._ui['gameover-badge'].textContent = isNewTime && isNewScore
        ? 'NEW SURVIVAL RECORDS!'
        : isNewTime ? 'NEW BEST TIME!' : 'NEW BEST SCORE!';
      this._ui['gameover-badge'].classList.toggle('hidden', !newAny);
      this._ui['gameover-title'].textContent = 'SURVIVAL OVER';
      this._ui['gameover-reason'].textContent = newAny
        ? `You survived ${formatTime(this.survivalTime)} and set a new personal record!`
        : `You kept flying for ${formatTime(this.survivalTime)}. Beat your best!`;
      this._ui['go-score'].textContent = this.score.toLocaleString();
      this._ui['go-best'].textContent = this.survivalBestScore.toLocaleString();
      if (this._ui['go-bonus']) this._ui['go-bonus'].textContent = formatTime(this.survivalTime);
      const maxLv = Sky.SURVIVAL_CONFIG ? Sky.SURVIVAL_CONFIG.MAX_LEVEL : 8;
      this._ui['go-stage'].textContent = this.survivalPeakLevel >= maxLv ? `LV ${this.survivalPeakLevel} MAX` : `LV ${this.survivalPeakLevel}`;
      this._ui['go-tokens'].textContent = String(this.tokensCollected);
      this._ui['go-combo'].textContent = `x${this.maxCombo}`;
      const coinParts = [];
      if (earnedCoins > 0) coinParts.push(`+${earnedCoins} coins`);
      if (dailyCoins > 0) coinParts.push(`+${dailyCoins} daily`);
      this._ui['go-time'].textContent = coinParts.length
        ? `${formatTime(this.survivalBestTime)} · ${coinParts.join(' · ')}`
        : formatTime(this.survivalBestTime);
      this._ui['btn-restart'].textContent = 'PLAY AGAIN';
      if (this._ui['btn-menu']) this._ui['btn-menu'].textContent = 'BACK TO MENU';
      this._ui['screen-gameover'].classList.remove('hidden');
      if (this.leaderboard && this.leaderboard.isEnabled()) {
        this.leaderboard.submitScore('survival', {
          score: this.score,
          tokens: this.tokensCollected,
          durationMs: Math.round(survivedClean * 1000),
          peakLevel: this.survivalPeakLevel
        });
      }
    }

    _finishTimeTrial() {
      this._pausedByOrientation = false;
      this.mode = 'gameover';
      this.lastSoloMode = 'time_trial';
      this._syncOrientationState();
      this._clearNotice();
      Sky.audio.updateAmbience(false, 0, 0);
      Sky.audio.playStageClear();

      const prevBest = this.timeTrialBest;
      const isNewRecord = this.score > 0 && this.score > prevBest;
      if (isNewRecord) {
        this.timeTrialBest = this.score;
        if (Sky.Storage.setTimeTrialBest) {
          Sky.Storage.setTimeTrialBest(this.timeTrialBest);
        }
      }

      this._resetGameOverLabels();
      this._ui['hud'].classList.add('hidden');
      this._ui['tension-vignette'].style.opacity = '0';
      this._ui['screen-gameover'].classList.remove('is-survival-result');
      this._ui['screen-gameover'].classList.add('is-time-trial-result');
      this._ui['gameover-kicker'].textContent = 'TIME TRIAL COMPLETE';
      this._ui['gameover-badge'].textContent = 'NEW RECORD!';
      this._ui['gameover-badge'].classList.toggle('hidden', !isNewRecord);
      this._ui['gameover-title'].textContent = "60s Time's Up!";
      this._ui['gameover-reason'].textContent = isNewRecord
        ? 'You set a new Time Trial personal best!'
        : 'Push your combo higher and beat your record.';
      this._ui['go-score'].textContent = this.score.toLocaleString();
      this._ui['go-best'].textContent = this.timeTrialBest.toLocaleString();
      this._ui['go-tokens'].textContent = String(this.tokensCollected);
      this._ui['go-combo'].textContent = `x${this.maxCombo}`;
      const earnedCoins = this._awardWorkshopCoinsForRun();
      const dailyRes = this._recordDailyChallengesForRun();
      const dailyCoins = dailyRes && dailyRes.coinsAwarded ? dailyRes.coinsAwarded : 0;
      const coinParts = [];
      if (earnedCoins > 0) coinParts.push(`+${earnedCoins} coins`);
      if (dailyCoins > 0) coinParts.push(`+${dailyCoins} daily`);
      this._ui['go-time'].textContent = coinParts.length
        ? `${formatTime(this.timeFlown)} · ${coinParts.join(' · ')}`
        : formatTime(this.timeFlown);
      this._ui['btn-restart'].textContent = 'PLAY AGAIN';
      if (this._ui['btn-menu']) this._ui['btn-menu'].textContent = 'BACK TO MENU';
      this._ui['screen-gameover'].classList.remove('hidden');
      if (this.leaderboard && this.leaderboard.isEnabled()) {
        this.leaderboard.submitScore('time_trial', {
          score: this.score,
          tokens: this.tokensCollected,
          durationMs: 60000
        });
      }
    }

    _triggerGameOver(title, reason) {
      this._pausedByOrientation = false;
      this.mode = 'gameover';
      this._syncOrientationState();
      this._clearNotice();
      Sky.audio.updateAmbience(false, 0, 0);
      Sky.audio.playGameOver();

      this._resetGameOverLabels();
      const earnedCoins = this._awardWorkshopCoinsForRun();
      const dailyRes = this._recordDailyChallengesForRun();
      const dailyCoins = dailyRes && dailyRes.coinsAwarded ? dailyRes.coinsAwarded : 0;
      if (this._ui['screen-gameover']) {
        this._ui['screen-gameover'].classList.remove('is-time-trial-result');
        this._ui['screen-gameover'].classList.remove('is-survival-result');
      }
      this._ui['gameover-badge'].textContent = 'NEW HIGH SCORE!';
      this._ui['btn-restart'].textContent = 'PLAY AGAIN';
      if (this._ui['btn-menu']) this._ui['btn-menu'].textContent = 'MAIN MENU';

      const isNewBest = this.score > 0 && (this.beatBestThisRun || this.score > this.runStartBest);
      if (this.score > this.highScore) {
        this.highScore = this.score;
        Sky.Storage.setHighScore(this.highScore);
      }

      this._ui['hud'].classList.add('hidden');
      if (this._ui['flight-hint']) this._ui['flight-hint'].classList.add('hidden');
      this._ui['tension-vignette'].style.opacity = '0';
      this._ui['gameover-kicker'].textContent = this.endless ? 'AAKASH UTSAV COMPLETE' : 'FESTIVAL ENDED';
      this._ui['gameover-badge'].classList.toggle('hidden', !isNewBest);
      this._ui['gameover-title'].textContent = title;
      this._ui['gameover-reason'].textContent = reason;
      this._ui['go-score'].textContent = this.score.toLocaleString();
      this._ui['go-best'].textContent = this.highScore.toLocaleString();
      if (this._ui['go-bonus']) this._ui['go-bonus'].textContent = `+${this._totalMissionBonus()}`;
      if (this._ui['go-rank']) this._ui['go-rank'].textContent = this._computeRank();
      this._ui['go-stage'].textContent = this.endless ? 'ENDLESS' : `${this.stageIdx + 1} / 5`;
      this._ui['go-tokens'].textContent = String(this.tokensCollected);
      this._ui['go-combo'].textContent = `x${this.maxCombo}`;
      const goCoinParts = [];
      if (earnedCoins > 0) goCoinParts.push(`+${earnedCoins} coins`);
      if (dailyCoins > 0) goCoinParts.push(`+${dailyCoins} daily`);
      this._ui['go-time'].textContent = goCoinParts.length
        ? `${formatTime(this.timeFlown)} · ${goCoinParts.join(' · ')}`
        : formatTime(this.timeFlown);
      this._renderMissionsList(this._ui['go-missions-list'], this._ui['go-mission-count']);
      this._ui['screen-gameover'].classList.remove('hidden');
    }

    _clearNotice() {
      clearTimeout(this._noticeTimeout);
      const el = this._ui['hud-notice'];
      if (el) el.classList.add('hidden');
      this._noticePriority = 0;
    }

    _showNotice(text, styleClass, duration, priority, kicker) {
      const el = this._ui['hud-notice'];
      if (!el || !text) return;

      const now = performance.now();
      if (text === this._noticeLastText && now - this._noticeLastAt < 2600) return;
      if (!el.classList.contains('hidden') && (priority || 1) < this._noticePriority) return;

      const kind = styleClass === 'toast-good' ? 'notice-good'
        : styleClass === 'toast-wind' ? 'notice-wind'
          : styleClass === 'notice-stage' ? 'notice-stage'
            : styleClass === 'notice-reward' ? 'notice-reward' : '';
      el.className = `hud-notice${kind ? ` ${kind}` : ''}`;
      this._ui['hud-notice-kicker'].textContent = kicker || (kind === 'notice-wind' ? 'WIND' : kind === 'notice-stage' ? 'STAGE' : 'FLIGHT UPDATE');
      this._ui['hud-notice-text'].textContent = text;
      this._noticeLastText = text;
      this._noticeLastAt = now;
      this._noticePriority = priority || 1;

      clearTimeout(this._noticeTimeout);
      this._noticeTimeout = setTimeout(() => {
        el.classList.add('hidden');
        this._noticePriority = 0;
      }, (duration || 1.7) * 1000);
    }

    _showStageBanner(kicker, title, sub, challenge, duration) {
      // The persistent stage HUD already handles the initial stage; only announce changes.
      if (this.mode === 'playing' && this.timeFlown <= 0) return;
      this._showNotice(`${kicker} · ${title}`, 'notice-stage', duration || 2.2, 2, 'STAGE UPDATE');
    }

    _showMissionToast(mission) {
      if (!mission) return;
      this._showNotice(`${mission.title} · ${mission.rewardLabel}`, 'toast-good', 2.2, 3, 'MISSION COMPLETE');
    }

    _showToast(text, styleClass, duration) {
      const priority = styleClass === 'toast-wind' ? 2 : 1;
      this._showNotice(text, styleClass, duration, priority);
    }

    _renderLives() {
      const tray = this._ui['hud-lives'];
      tray.innerHTML = '';
      const total = Math.max(P.START_LIVES, this.lives);
      for (let i = 0; i < total; i++) {
        const lost = i >= this.lives;
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 24 26');
        svg.setAttribute('class', `life-kite${lost ? ' lost' : ''}`);
        svg.setAttribute('aria-hidden', 'true');
        svg.innerHTML =
          '<polygon points="12,18 8,24 12,22 16,24" fill="#e03e52"/>' +
          '<polygon points="12,2 21,11 12,20 3,11" fill="#e03e52" stroke="#1a2142" stroke-width="1.6"/>' +
          '<polygon points="12,2 21,11 12,11" fill="#ffb703"/>';
        tray.appendChild(svg);
      }
    }

    _readInput() {
      let x = 0;
      let y = 0;
      if (this.keys.ArrowLeft || this.keys.KeyA) x -= 1;
      if (this.keys.ArrowRight || this.keys.KeyD) x += 1;
      if (this.keys.ArrowUp || this.keys.KeyW) y -= 1;
      if (this.keys.ArrowDown || this.keys.KeyS) y += 1;

      if (this.joyInput.active) {
        x += this.joyInput.x;
        y += this.joyInput.y;
      }
      const mag = Math.hypot(x, y);
      if (mag > 1) {
        x /= mag;
        y /= mag;
      }
      const slack = Boolean(this.keys.Space || this.keys.ShiftLeft || this.keys.ShiftRight || this.touchSlack);
      return { x, y, slack };
    }

    _addParticles(x, y, count, colors, shape, speed) {
      for (let i = 0; i < count; i++) {
        const ang = rand(0, Math.PI * 2);
        const spd = rand(speed * 0.35, speed);
        const maxLife = rand(0.38, 0.85);
        this.particles.push({
          x, y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - rand(10, 40),
          size: rand(3.5, 6.5),
          color: colors[i % colors.length],
          shape: shape || 'square',
          rot: rand(0, Math.PI * 2),
          rotSpeed: rand(-8, 8),
          life: maxLife,
          maxLife
        });
      }
    }

    _spawnToken(forceType, fx, fy) {
      const st = this.getCurrentStage();
      const rng = this.raceMode && this.raceRng ? this.raceRng : Math.random;
      let type = forceType;
      if (!type) {
        // Gentle Laddu bias (~45.6% total vs 32% baseline) only while Sweet Collector is active (solo only)
        const sweetActive = !this.raceMode && Boolean(this.missions.active && this.missions.active.id === 'sweet_collector');
        if (sweetActive && rng() < 0.2) {
          type = 'laddu';
        } else {
          const r = rng();
          const highTierAllowed = this.survivalMode ? this.survivalLevel >= 2 : (this.stageIdx >= 1 || this.endless);
          if (!this.raceMode && this.lives < P.MAX_LIVES && r < 0.065 && highTierAllowed) {
            type = 'firki';
          } else if (r < 0.16 && highTierAllowed) {
            type = 'diya';
          } else if (r < 0.36) {
            type = 'sugarcane';
          } else if (r < 0.68) {
            type = 'marigold';
          } else {
            type = 'laddu';
          }
        }
      }

      const pad = 42;
      const rxRange = (lo, hi) => lo + rng() * (hi - lo);
      let tx = fx != null ? fx : rxRange(this.bounds.left + pad, this.bounds.right - pad);
      let ty = fy != null ? fy : rxRange(this.bounds.top + 30, this.bounds.bottom - 38);

      // Avoid spawning right on top of the player kite or inside buntings
      if (fx == null) {
        for (let attempt = 0; attempt < 6; attempt++) {
          const nearPlayer = Math.hypot(tx - this.kite.x, ty - this.kite.y) < 100;
          if (!nearPlayer) break;
          tx = rxRange(this.bounds.left + pad, this.bounds.right - pad);
          ty = rxRange(this.bounds.top + 30, this.bounds.bottom - 38);
        }
      }

      const maxLife = type === 'diya' || type === 'firki' ? 8.5 : 10.5;
      this.tokens.push({
        type,
        x: clamp(tx, this.bounds.left + 26, this.bounds.right - 26),
        y: clamp(ty, this.bounds.top + 26, this.bounds.bottom - 32),
        phase: rng() * Math.PI * 2,
        life: maxLife,
        maxLife
      });

      // Keep sky uncluttered
      if (this.tokens.length > (st.num >= 4 ? 7 : 6)) {
        this.tokens.shift();
      }
    }

    _spawnRival() {
      const fromLeft = Math.random() < 0.5;
      const st = this.getCurrentStage();
      const extraSpd = this.survivalMode
        ? (st.rivalSpeedBonus || 0)
        : Math.min(85, this.stageIdx * 16 + (this.endless ? 18 : 0));
      const speed = rand(115, 165) + extraSpd;
      const palette = Sky.RIVAL_PALETTES[Math.floor(Math.random() * Sky.RIVAL_PALETTES.length)];
      const y = rand(this.bounds.top + 28, this.bounds.bottom - 36);
      this.rivals.push({
        x: fromLeft ? -58 : this.worldW + 58,
        y,
        baseY: y,
        vx: fromLeft ? speed : -speed,
        amp: st.num >= 3 ? rand(26, 62) : rand(8, 22),
        freq: rand(1.6, 2.8),
        size: rand(21, 26),
        radius: 17,
        phase: rand(0, Math.PI * 2),
        palette
      });
    }

    _spawnBirdFlock() {
      const fromLeft = Math.random() < 0.5;
      const tier = this.survivalMode ? Math.max(0, this.survivalLevel - 1) : this.stageIdx;
      const speed = rand(150, 215) + Math.min(85, tier * 14);
      const count = tier >= 2 || this.endless ? (Math.random() < 0.5 ? 2 : 3) : (Math.random() < 0.4 ? 2 : 1);
      const baseY = rand(this.bounds.top + 26, this.bounds.bottom - 70);
      for (let i = 0; i < count; i++) {
        this.birds.push({
          x: fromLeft ? -45 - i * 44 : this.worldW + 45 + i * 44,
          y: clamp(baseY + (i % 2 === 0 ? -1 : 1) * i * 24, this.bounds.top + 22, this.bounds.bottom - 40),
          vx: fromLeft ? speed : -speed,
          phase: rand(0, Math.PI * 2),
          radius: 13
        });
      }
    }

    _spawnSquall() {
      if (this.squalls.length >= 1) return;
      const bandH = Math.min(110, (this.bounds.bottom - this.bounds.top) * 0.28);
      const y = rand(this.bounds.top + 12, this.bounds.bottom - bandH - 12);
      const dir = this.wind.vx >= 0 ? 1 : -1;
      this.squalls.push({
        x: this.bounds.left - 18,
        y,
        w: this.bounds.right - this.bounds.left + 36,
        h: bandH,
        dir,
        state: 'telegraph',
        timer: 1.55
      });
      Sky.audio.playGustAlert();
      if (!this.survivalMode) {
        this._showToast('WIND SQUALL INCOMING!', 'toast-wind', 1.6);
      }
    }

    _spawnLantern() {
      const colors = ['#e03e52', '#ff7b00', '#ffb703', '#c83e87'];
      const tier = this.survivalMode ? Math.max(0, this.survivalLevel - 1) : this.stageIdx;
      this.lanterns.push({
        x: rand(this.bounds.left + 40, this.bounds.right - 40),
        y: this.groundY + 28,
        vy: -rand(52, 82) - Math.min(28, tier * 4),
        phase: rand(0, Math.PI * 2),
        color: colors[Math.floor(Math.random() * colors.length)],
        radius: 16
      });
    }

    _spawnFirework() {
      const colors = ['#ffd166', '#ff5e78', '#5ce1ee', '#a8e063', '#ff9914'];
      const fx = rand(this.worldW * 0.14, this.worldW * 0.86);
      const fy = rand(70, this.groundY * 0.48);
      const sparks = [];
      for (let i = 0; i < 18; i++) {
        const ang = (i / 18) * Math.PI * 2;
        const spd = rand(45, 95);
        sparks.push({
          x: fx, y: fy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          life: rand(0.9, 1.4),
          maxLife: 1.4
        });
      }
      this.fireworks.push({ color: colors[Math.floor(Math.random() * colors.length)], sparks });
    }

    _applyMissionReward(mission) {
      if (!mission) return;
      this.score += mission.rewardPoints;
      if (!this.endless) {
        this.stageScore += mission.rewardPoints;
      }
      this._recordHighScore(false);

      if (mission.tensionDelta) {
        this.kite.tension = clamp(this.kite.tension + mission.tensionDelta, 0, P.TENSION_SNAP);
      }
      if (mission.timeBonus && !this.endless) {
        this.timer += mission.timeBonus;
      }
      if (mission.shieldSeconds) {
        this.kite.shieldTimer = Math.max(this.kite.shieldTimer, mission.shieldSeconds);
      }
      if (mission.extraLife) {
        if (this.lives < P.MAX_LIVES) {
          this.lives += 1;
          this._renderLives();
        } else {
          this.score += 100;
          this._recordHighScore(false);
        }
      }

      this.mugguRings = [];
      Sky.audio.playMissionComplete();
      this._addParticles(this.kite.x, this.kite.y, 22, ['#ffd166', '#26a66b', '#5ce1ee', '#ff9914'], 'petal', 210);
      this._showMissionToast(mission);
      this.missions.ensureActive(this.getCurrentStage().num);
    }

    _handleHazardHit(reasonText) {
      if (this.kite.invuln > 0 || this.kite.snapped) return;

      if (this.kite.shieldTimer > 0) {
        this.kite.shieldTimer = 0;
        this.kite.invuln = 0.85;
        this.kite.tension = Math.max(12, this.kite.tension - 20);
        Sky.audio.playShieldBreak();
        this._addParticles(this.kite.x, this.kite.y, 16, ['#0fa3b1', '#fff3b0', '#5ce1ee'], 'ring', 160);
        this._showToast('CALM SHIELD ABSORBED HIT', 'toast-good', 1.4);
        return;
      }

      if (this.raceMode) {
        // Race Mode: unlimited respawns with 1.0s stun, combo reset & tension reset (no life loss!)
        this.raceStunTimer = 1.0;
        this.combo = 0;
        this.comboTimer = 0;
        this.shakeMag = 9;
        this.kite.invuln = 1.25;
        this.kite.tension = P.TENSION_START;
        Sky.audio.playHit();
        this._addParticles(this.kite.x, this.kite.y, 14, ['#fffaf0', '#ff5e78', '#ffd166'], 'petal', 165);
        if (this.raceMgr) this.raceMgr.sendKiteTick(this.kite, this.bounds, this.score, this.combo, true);
        return;
      }

      if (this.timeTrialMode) {
        // Time Trial: full 60s score-attack; reset combo & ease tension without ending early
        this.combo = 0;
        this.comboTimer = 0;
        this.hitstop = 0.05;
        this.shakeMag = 8;
        this.kite.invuln = 1.35;
        this.kite.tension = Math.max(18, Math.min(34, this.kite.tension * 0.45));
        Sky.audio.playHit();
        this._addParticles(this.kite.x, this.kite.y, 14, ['#fffaf0', '#ff5e78', '#ffd166'], 'petal', 165);
        return;
      }

      this.lives -= 1;
      const missionNote = this.missions.onLifeLost('hazard');
      this.combo = 0;
      this.comboTimer = 0;
      this.hitstop = 0.085;
      this.shakeMag = 11;
      this.kite.invuln = P.INVULN_DURATION;
      this.kite.tension = Math.max(18, Math.min(34, this.kite.tension * 0.45));
      Sky.audio.playHit();
      this._addParticles(this.kite.x, this.kite.y, 18, ['#fffaf0', '#ff5e78', '#ffd166'], 'petal', 190);
      this._showToast(missionNote || reasonText || 'OUCH! KEEP STEADY!', '', 1.6);
      this._renderLives();

      if (this.lives <= 0) {
        if (this.championshipMode && this.survivalMode) {
          this._finishChampionshipRound(false);
        } else if (this.survivalMode) {
          this._finishSurvival();
        } else {
          this._triggerGameOver('Out of Lives', 'The festival sky got fierce—try reading the wind and dodging early!');
        }
      }
    }

    _advanceStage() {
      const prev = this.getCurrentStage();
      const championDone = this.missions.onStageCleared(this.lives, this.kite.tension);
      if (championDone) {
        this._applyMissionReward(championDone);
      }

      const timeBonus = Math.round(Math.max(0, this.timer) * 5);
      const calmBonus = this.kite.tension < 55 ? 50 : 20;
      this.lastStageBonus = timeBonus + calmBonus;
      this.score += this.lastStageBonus;

      this._recordHighScore(false);

      this._addParticles(this.kite.x, this.kite.y, 26, ['#ffd166', '#ff9914', '#ff5e78', '#5ce1ee'], 'petal', 240);

      if (this.stageIdx + 1 < Sky.STAGES.length) {
        Sky.audio.playStageClear();
        this.stageIdx += 1;
        const next = Sky.STAGES[this.stageIdx];
        this.stageFrom = prev;
        this.stageTo = next;
        this.stageBlend = 0;
        this.stageScore = 0;
        this.timer = next.duration;
        this.buntings = Sky.entities.createBuntings(this.bounds, next.buntingCount);
        this.squalls = [];
        this.kite.tension = Math.min(this.kite.tension, 30);
        this.kite.invuln = Math.max(this.kite.invuln, 1.4);
        // Stage transitions update the HUD in place; flying continues without an informational pause.
        this.stageClearPause = 0;
        this.missions.ensureActive(next.num);
        if (next.num >= 3 && this.missions.active && this.missions.active.id === 'wind_survivor') {
          this.squallSpawn = Math.min(this.squallSpawn, 2.5);
        }
        this._showStageBanner(
          `STAGE ${prev.num} CLEAR · +${this.lastStageBonus} BONUS`,
          `Stage ${next.num}: ${next.title}`,
          next.tip,
          next.challenge,
          3.2
        );
      } else {
        // Memorable Final Festival Celebration -> leads directly into Aakash Utsav!
        this.endless = true;
        this.stageFrom = prev;
        this.stageTo = Sky.ENDLESS_STAGE;
        this.stageBlend = 0;
        this.stageScore = 0;
        this.timer = 0;
        this.endlessMilestoneNext = Sky.ENDLESS_STAGE.milestone;
        this.buntings = Sky.entities.createBuntings(this.bounds, Sky.ENDLESS_STAGE.buntingCount);
        this.squalls = [];
        this.kite.tension = Math.min(this.kite.tension, 28);
        this.kite.invuln = Math.max(this.kite.invuln, 2.0);
        this._pausedByOrientation = false;
        this.mode = 'celebration';
        this._clearNotice();
        this._awardWorkshopCoinsForRun();
        this._recordDailyChallengesForRun();
        this._syncOrientationState();
        this._ui['hud'].classList.add('hidden');
        this._ui['tension-vignette'].style.opacity = '0';

        // Launch celebratory burst of dusk fireworks right away!
        for (let i = 0; i < 4; i++) this._spawnFirework();
        Sky.audio.updateAmbience(false, 0, 0);
        Sky.audio.playGrandCelebration();
        Sky.audio.playMusic('celebration', true);

        this._ui['celeb-score'].textContent = this.score.toLocaleString();
        this._ui['celeb-best'].textContent = this.highScore.toLocaleString();
        this._ui['celeb-bonus'].textContent = `+${this._totalMissionBonus()}`;
        if (this._ui['celeb-rank']) this._ui['celeb-rank'].textContent = this._computeRank();
        if (this._ui['flight-hint']) this._ui['flight-hint'].classList.add('hidden');
        this._renderMissionsList(this._ui['celeb-missions-list'], this._ui['celeb-mission-count']);
        this._ui['screen-celebration'].classList.remove('hidden');
      }
    }

    _loop(ts) {
      const rawDt = (ts - this.lastFrameTs) / 1000;
      this.lastFrameTs = ts;
      const dt = clamp(Number.isFinite(rawDt) ? rawDt : 0.016, 0.001, P.FIXED_MAX_DT);

      this._update(dt);
      this._render();

      this.rafId = requestAnimationFrame((nextTs) => this._loop(nextTs));
    }

    _update(dt) {
      this.time += dt;

      if (this.resetArmed) {
        this.resetTimer -= dt;
        if (this.resetTimer <= 0) {
          this.resetArmed = false;
          this._ui['btn-reset-best'].textContent = 'Reset Best Score';
          this._ui['btn-settings-reset'].textContent = 'Reset Best Score';
        }
      }

      if (this.mode === 'paused' || this.mode === 'intro') return;

      // Ambient clouds, distant kites & petals always animate smoothly
      this._updateAmbient(dt);

      if (this.mode === 'start' || this.mode === 'race_lobby' || this.mode === 'race_result') {
        this.wind.update(dt, Sky.STAGES[this.raceMode ? 1 : 0], this.time);
        this.kite.updateDemo(dt, this.bounds, this.wind, this.time);
        Sky.audio.updateAmbience(false, 0, 0);
        return;
      }

      if (this.mode === 'race_countdown' && this.raceMode && this.raceMgr) {
        const leftMs = this.raceStartAtMs - this.raceMgr.estimatedServerNow();
        const label = leftMs > 2000 ? '3' : leftMs > 1000 ? '2' : leftMs > 0 ? '1' : 'FLY!';
        if (label !== this.raceLastCountShown) {
          this.raceLastCountShown = label;
          this._ui['race-countdown-text'].textContent = label;
          Sky.audio.playClick();
        }
        if (leftMs <= 0) {
          this.mode = 'playing';
          this._ui['race-countdown'].classList.add('hidden');
          this._spawnToken('laddu', this.anchor.x - 100, this.bounds.top + 120);
          this._spawnToken('marigold', this.anchor.x + 100, this.bounds.top + 145);
        }
        return;
      }

      if (this.mode === 'celebration') {
        // Twilight sky fades in with lively fireworks & gentle celebration kite glide behind overlay!
        if (this.stageBlend < 1) {
          this.stageBlend = Math.min(1, this.stageBlend + dt * 0.55);
        }
        this.wind.update(dt, Sky.ENDLESS_STAGE, this.time);
        this.kite.updateDemo(dt, this.bounds, this.wind, this.time);
        this.fireworkSpawn -= dt;
        if (this.fireworkSpawn <= 0) {
          this._spawnFirework();
          this.fireworkSpawn = rand(0.65, 1.35);
        }
        this._updateParticlesAndPopups(dt);
        return;
      }

      if (this.mode === 'gameover') {
        this._updateParticlesAndPopups(dt);
        return;
      }

      // Smooth sky cross-fade between stages
      if (this.stageBlend < 1) {
        this.stageBlend = Math.min(1, this.stageBlend + dt * 0.45);
      }

      // Shake & snap flash decay
      this.shakeMag = Math.max(0, this.shakeMag - dt * 28);
      this.snapFlash = Math.max(0, this.snapFlash - dt * 2.8);

      // Brief impact hitstop freeze
      if (this.hitstop > 0) {
        this.hitstop -= dt;
        this._updateParticlesAndPopups(dt * 0.45);
        return;
      }

      const stage = this.getCurrentStage();
      this.timeFlown += dt;

      // Timer update (authoritative server clock in Race Mode!)
      if (this.raceMode && this.raceMgr) {
        this.timer = Math.max(0, (this.raceEndAtMs - this.raceMgr.estimatedServerNow()) / 1000);
        this.raceMgr.stepInterpolation(dt);
        if (this.timer <= 0) {
          this._finishRaceMatch();
          return;
        }
      } else if (this.timeTrialMode) {
        this.timer = Math.max(0, this.timer - dt);
        if (this.timer <= 0) {
          this.timer = 0;
          if (this.championshipMode) this._finishChampionshipRound(true);
          else this._finishTimeTrial();
          return;
        }
      } else if (this.survivalMode) {
        this.survivalTime += dt;
        this.timer = this.survivalTime;
        if (this.championshipMode && this.champRoundDef && this.survivalTime >= this.champRoundDef.duration) {
          this.survivalTime = this.champRoundDef.duration;
          this._finishChampionshipRound(true);
          return;
        }
        if (Sky.getSurvivalLevel && Sky.getSurvivalStage) {
          const nextLv = Sky.getSurvivalLevel(this.survivalTime);
          if (nextLv > this.survivalLevel) {
            this.stageFrom = Sky.getSurvivalStage(this.survivalLevel);
            this.survivalLevel = nextLv;
            this.survivalPeakLevel = Math.max(this.survivalPeakLevel, nextLv);
            this.stageTo = Sky.getSurvivalStage(nextLv);
            this.stageBlend = 0;
          }
        }
      } else if (this.endless) {
        this.timer += dt;
      } else if (this.stageClearPause <= 0 && !this.kite.snapped) {
        this.timer -= dt;
        if (this.timer <= 0) {
          this.timer = 0;
          this._triggerGameOver("Time's Up!", `You reached Stage ${stage.num} with ${this.stageScore} / ${stage.target} pts.`);
          return;
        }
      }

      if (this.stageClearPause > 0) {
        this.stageClearPause -= dt;
      }

      // Combo decay
      if (this.combo > 0) {
        this.comboTimer -= dt;
        if (this.comboTimer <= 0) {
          this.combo = 0;
        }
      }

      // Wind update (time-indexed deterministic wind during Race Mode!)
      let gustWarning = false;
      if (this.raceMode && this.raceMgr && Sky.raceUtils && Sky.raceUtils.getDeterministicWind) {
        const elapsed = Math.max(0, (this.raceMgr.estimatedServerNow() - this.raceStartAtMs) / 1000);
        const w = Sky.raceUtils.getDeterministicWind(this.raceSeed, elapsed);
        this.wind.angle = w.angle;
        this.wind.targetAngle = w.angle;
        this.wind.power = w.power;
        this.wind.targetPower = w.power;
        this.wind.vx = w.vx;
        this.wind.vy = w.vy;
      } else {
        gustWarning = this.wind.update(dt, stage, this.time);
      }
      if (gustWarning) {
        Sky.audio.playGustAlert();
        if (!this.survivalMode) {
          this._showToast(`STRONG ${this.wind.getCardinal()} GUST!`, 'toast-wind', 1.4);
        }
      }

      // Check if player kite is inside active wind squall
      let inSquall = false;
      for (const sq of this.squalls) {
        if (sq.state === 'active') {
          if (
            this.kite.x > sq.x && this.kite.x < sq.x + sq.w &&
            this.kite.y > sq.y && this.kite.y < sq.y + sq.h
          ) {
            inSquall = true;
            this.kite.vx += sq.dir * 320 * dt;
          }
        }
      }

      // Player kite physics & string tension (1.0s stun in Race Mode freezes steering cleanly)
      const rawInput = this._readInput();
      let input = rawInput;
      if (this.raceMode && this.raceStunTimer > 0) {
        this.raceStunTimer = Math.max(0, this.raceStunTimer - dt);
        input = { x: 0, y: 0, slack: false };
      }
      if (this.tutorialActive) {
        if (this.tutorialStep === 0 && Math.hypot(input.x, input.y) > 0.25) {
          this.tutorialProgress += dt;
          if (this.tutorialProgress >= 0.25) {
            this.tutorialStep = 1;
            this.tutorialProgress = 0;
            this._syncTutorialUI();
          }
        } else if (this.tutorialStep === 1 && input.slack) {
          this.tutorialProgress += dt;
          if (this.tutorialProgress >= 0.22) {
            this.tutorialStep = 2;
            this.tutorialProgress = 0;
            this._syncTutorialUI();
          }
        }
      }
      const kiteRes = this.kite.update(
        dt, input, this.wind, this.bounds, this.anchor, inSquall,
        (intensity) => Sky.audio.playStringTwang(intensity)
      );

      if (kiteRes.snappedNow) {
        if (this.raceMode) {
          // Race Mode: unlimited respawns with 1.0s stun, combo reset & tension reset!
          this.raceStunTimer = 1.0;
          this.combo = 0;
          this.comboTimer = 0;
          this.shakeMag = 12;
          this.snapFlash = 0.8;
          this.kiteTrail = [];
          Sky.audio.playSnap();
          this._addParticles(this.kite.x, this.kite.y, 18, ['#fff3cf', '#ff5e78', '#ffd166'], 'square', 200);
          this.kite.respawn(this.anchor.x, this.bounds.top + (this.bounds.bottom - this.bounds.top) * 0.48);
          this.kite.tension = P.TENSION_START;
          if (this.raceMgr) this.raceMgr.sendKiteTick(this.kite, this.bounds, this.score, this.combo, true);
        } else if (this.timeTrialMode) {
          // Time Trial: quick respawn, combo & tension reset so the full 60s stays playable
          this.combo = 0;
          this.comboTimer = 0;
          this.shakeMag = 11;
          this.snapFlash = 0.8;
          this.kiteTrail = [];
          Sky.audio.playSnap();
          this._addParticles(this.kite.x, this.kite.y, 16, ['#fff3cf', '#ff5e78', '#ffd166'], 'square', 190);
          this.kite.respawn(this.anchor.x, this.bounds.top + (this.bounds.bottom - this.bounds.top) * 0.48);
          this.kite.tension = P.TENSION_START;
        } else {
          this.lives -= 1;
          this.missions.onLifeLost('snap');
          this.combo = 0;
          this.comboTimer = 0;
          this.shakeMag = 14;
          this.snapFlash = 1.0;
          this.kiteTrail = [];
          Sky.audio.playSnap();
          this._addParticles(this.kite.x, this.kite.y, 20, ['#fff3cf', '#ff5e78', '#ffd166'], 'square', 220);
          this._showToast('STRING SNAPPED! HOLD SPACE FOR SLACK', '', 2.1);
          this._renderLives();
          if (this.lives <= 0) {
            if (this.championshipMode && this.survivalMode) {
              this._finishChampionshipRound(false);
            } else if (this.survivalMode) {
              this._finishSurvival();
            } else {
              this._triggerGameOver('String Snapped!', 'All lives spent. Ease steering or hold Space / Slack in strong winds!');
            }
            return;
          }
        }
      } else if (kiteRes.finishedSnap) {
        this.kite.respawn(this.anchor.x, this.bounds.top + (this.bounds.bottom - this.bounds.top) * 0.48);
        this.kiteTrail = [];
        this._addParticles(this.kite.x, this.kite.y, 14, ['#fff7e6', '#ffd166'], 'ring', 130);
      }

      // Smooth motion trail when flying briskly
      if (!this.kite.snapped && Math.hypot(this.kite.vx, this.kite.vy) > 120) {
        this.kiteTrail.push({ x: this.kite.x, y: this.kite.y });
        if (this.kiteTrail.length > 10) this.kiteTrail.shift();
      } else if (this.kiteTrail.length > 0) {
        this.kiteTrail.shift();
      }

      // High-tension sparks right along the taut kite string
      if (!this.kite.snapped && this.kite.tension > 74 && Math.random() < dt * 16) {
        const ratio = rand(0.25, 0.85);
        this.particles.push({
          x: lerp(this.anchor.x, this.kite.x, ratio),
          y: lerp(this.anchor.y, this.kite.y, ratio),
          vx: rand(-55, 55),
          vy: rand(-55, 25),
          size: rand(2.5, 4.5),
          color: this.kite.tension > 88 ? '#ff2a4b' : '#ffb703',
          shape: 'square',
          rot: 0,
          rotSpeed: 6,
          life: 0.25,
          maxLife: 0.25
        });
      }

      // Ambient sound engine update
      Sky.audio.updateAmbience(true, this.wind.power, this.kite.tension);

      // Spawners (time-indexed deterministic token slots during Race Mode!)
      if (this.raceMode && this.raceMgr && Sky.raceUtils && Sky.raceUtils.getDeterministicToken) {
        const elapsed = Math.max(0, (this.raceMgr.estimatedServerNow() - this.raceStartAtMs) / 1000);
        const slot = Math.floor(elapsed / 1.35);
        if (slot > this.raceLastSlot) {
          this.raceLastSlot = slot;
          const tk = Sky.raceUtils.getDeterministicToken(this.raceSeed, slot);
          const tx = this.bounds.left + tk.nx * (this.bounds.right - this.bounds.left);
          const ty = this.bounds.top + tk.ny * (this.bounds.bottom - this.bounds.top);
          this._spawnToken(tk.type, tx, ty);
        }
      } else {
        this.tokenSpawn -= dt;
        if (this.tokenSpawn <= 0) {
          this._spawnToken();
          this.tokenSpawn = stage.tokenInterval * rand(0.85, 1.15);
        }
      }

      if (this.stageClearPause <= 0) {
        const maxRivals = this.survivalMode ? (stage.maxRivals || 4) : 4;
        const maxBirds = this.survivalMode ? (stage.maxBirds || 6) : 6;
        this.rivalSpawn -= dt;
        if (this.rivalSpawn <= 0 && this.rivals.length < maxRivals) {
          this._spawnRival();
          this.rivalSpawn = stage.rivalInterval * rand(0.82, 1.18);
        }

        this.birdSpawn -= dt;
        if (this.birdSpawn <= 0 && this.birds.length < maxBirds) {
          this._spawnBirdFlock();
          this.birdSpawn = stage.birdInterval * rand(0.85, 1.2);
        }

        if (stage.squallInterval > 0) {
          this.squallSpawn -= dt;
          if (this.squallSpawn <= 0) {
            this._spawnSquall();
            this.squallSpawn = stage.squallInterval * rand(0.85, 1.2);
          }
        }

        if (stage.lanternInterval > 0) {
          this.lanternSpawn -= dt;
          if (this.lanternSpawn <= 0 && this.lanterns.length < 5) {
            this._spawnLantern();
            this.lanternSpawn = stage.lanternInterval * rand(0.82, 1.18);
          }
        }
      }

      // Celebratory twilight fireworks
      if (stage.nightAmount >= 0.6) {
        this.fireworkSpawn -= dt;
        if (this.fireworkSpawn <= 0) {
          this._spawnFirework();
          this.fireworkSpawn = rand(1.8, 3.8);
        }
      }

      // Update tokens & pickup collision
      for (let i = this.tokens.length - 1; i >= 0; i--) {
        const tok = this.tokens[i];
        tok.life -= dt;
        const dx = this.kite.x - tok.x;
        const dy = this.kite.y - tok.y;
        const dist = Math.hypot(dx, dy);

        // Gentle magnetic pull when kite gets close
        if (!this.kite.snapped && dist < P.MAGNET_RADIUS && dist > 1) {
          tok.x += (dx / dist) * 210 * dt;
          tok.y += (dy / dist) * 210 * dt;
        }

        const def = Sky.TOKENS[tok.type];
        if (!this.kite.snapped && dist < def.radius + P.KITE_RADIUS + P.TOKEN_PICK_BONUS) {
          this._collectToken(tok, def);
          this.tokens.splice(i, 1);
          continue;
        }
        if (tok.life <= 0) {
          this.tokens.splice(i, 1);
        }
      }

      // Update wind squalls & Wind Survivor mission state (no mission updates in Time Trial)
      let anySquallActive = false;
      for (let i = this.squalls.length - 1; i >= 0; i--) {
        const sq = this.squalls[i];
        sq.timer -= dt;
        if (sq.state === 'telegraph' && sq.timer <= 0) {
          sq.state = 'active';
          sq.timer = 3.2;
        } else if (sq.state === 'active' && sq.timer <= 0) {
          this.squalls.splice(i, 1);
          continue;
        }
        if (sq.state === 'active') anySquallActive = true;
      }
      if (!this.timeTrialMode && !this.survivalMode && !this.raceMode) {
        const squallDone = this.missions.onSquallState(anySquallActive);
        if (squallDone) {
          this._applyMissionReward(squallDone);
        }

        // Bonus mission timer / continuous tension check & Muggu Ring spawning
        const missionTick = this.missions.update(dt, stage.num, this.kite.tension, this.kite.snapped);
        if (missionTick) {
          if (missionTick.resetNotice) {
            this._showToast(missionTick.resetNotice, '', 2.0);
          } else if (missionTick.rewardPoints) {
            this._applyMissionReward(missionTick);
          }
        }
        if (stage.num >= 3 && this.missions.active && this.missions.active.id === 'wind_survivor' && !this.squalls.length) {
          this.squallSpawn = Math.min(this.squallSpawn, 2.8);
        }
        if (this.missions.active && this.missions.active.id === 'muggu_master') {
          if (this.mugguRings.length < 1) {
            this.mugguRings.push(Sky.entities.createMugguRing(this.bounds, this.mugguRings));
          }
          for (let i = this.mugguRings.length - 1; i >= 0; i--) {
            const ring = this.mugguRings[i];
            if (!this.kite.snapped && Math.hypot(this.kite.x - ring.x, this.kite.y - ring.y) < ring.radius + 14) {
              this.mugguRings.splice(i, 1);
              this._addParticles(ring.x, ring.y, 14, ['#ffd166', '#ff9914', '#e03e52'], 'ring', 140);
              const ringDone = this.missions.onRingPassed();
              Sky.audio.playRingPass(this.missions.progress || 4);
              if (ringDone) {
                this._applyMissionReward(ringDone);
              } else {
                this.mugguRings.push(Sky.entities.createMugguRing(this.bounds, this.mugguRings));
              }
            }
          }
        } else if (this.mugguRings.length > 0) {
          this.mugguRings = [];
        }
      }

      // Update rival kites & collisions
      for (let i = this.rivals.length - 1; i >= 0; i--) {
        const rk = this.rivals[i];
        rk.x += rk.vx * dt;
        rk.y = clamp(rk.baseY + Math.sin(this.time * rk.freq + rk.phase) * rk.amp, this.bounds.top + 18, this.bounds.bottom - 18);
        if (!this.kite.snapped && Math.hypot(this.kite.x - rk.x, this.kite.y - rk.y) < rk.radius + P.KITE_RADIUS - 4) {
          this._handleHazardHit('TANGLED WITH RIVAL KITE!');
        }
        if (rk.x < -120 || rk.x > this.worldW + 120) {
          this.rivals.splice(i, 1);
        }
      }

      // Update bird flocks & collisions
      for (let i = this.birds.length - 1; i >= 0; i--) {
        const b = this.birds[i];
        b.x += b.vx * dt;
        b.y += Math.sin(this.time * 6 + b.phase) * 26 * dt;
        if (!this.kite.snapped && Math.hypot(this.kite.x - b.x, this.kite.y - b.y) < b.radius + P.KITE_RADIUS - 5) {
          this._handleHazardHit('WATCH OUT FOR DOVES!');
        }
        if (b.x < -120 || b.x > this.worldW + 120) {
          this.birds.splice(i, 1);
        }
      }

      // Update sky lanterns & collisions
      for (let i = this.lanterns.length - 1; i >= 0; i--) {
        const l = this.lanterns[i];
        l.y += l.vy * dt;
        l.x += this.wind.vx * 42 * dt;
        if (!this.kite.snapped && Math.hypot(this.kite.x - l.x, this.kite.y - l.y) < l.radius + P.KITE_RADIUS - 4) {
          this._handleHazardHit('BURNED BY SKY LANTERN!');
        }
        if (l.y < -60) {
          this.lanterns.splice(i, 1);
        }
      }

      // Update bunting obstacle collisions (along arc sample points)
      if (!this.kite.snapped && this.buntings.length > 0) {
        for (const b of this.buntings) {
          for (let s = 1; s <= 7; s++) {
            const pt = Sky.entities.getBuntingPoint(b, s / 8, this.time);
            if (Math.hypot(this.kite.x - pt.x, this.kite.y - pt.y) < b.radius + P.KITE_RADIUS - 6) {
              this._handleHazardHit('CAUGHT IN BUNTING GARLAND!');
              break;
            }
          }
        }
      }

      this._updateParticlesAndPopups(dt);

      // Check stage completion / endless milestone (skipped during 90s Kite Race & 60s Time Trial!)
      if (this.raceMode) {
        if (this.raceMgr) {
          this.raceMgr.sendKiteTick(this.kite, this.bounds, this.score, this.combo, false);
        }
      } else if (!this.timeTrialMode && !this.survivalMode && !this.endless && this.stageScore >= stage.target && this.stageClearPause <= 0) {
        this._advanceStage();
      } else if (!this.timeTrialMode && !this.survivalMode && this.endless && this.stageScore >= this.endlessMilestoneNext) {
        const champDone = this.missions.onStageCleared(this.lives, this.kite.tension);
        if (champDone) {
          this._applyMissionReward(champDone);
        }
        this.endlessMilestoneNext += Sky.ENDLESS_STAGE.milestone;
        this.score += 100;
        this._recordHighScore(false);
        Sky.audio.playStageClear();
        this._showToast('FESTIVAL MILESTONE! +100 BONUS', 'toast-good', 2.1);
        this._spawnFirework();
      }

      this._updateHUD();
    }

    _recordHighScore(announce) {
      if (this.raceMode || this.timeTrialMode || this.survivalMode || this.championshipMode) return; // Never pollute normal solo high score!
      if (this.score > this.highScore) {
        this.highScore = this.score;
        Sky.Storage.setHighScore(this.highScore);
      }
      if (!this.beatBestThisRun && this.runStartBest > 0 && this.score > this.runStartBest) {
        this.beatBestThisRun = true;
        if (announce) {
          this._showToast('NEW HIGH SCORE!', 'toast-good', 1.8);
        }
      } else if (!this.beatBestThisRun && this.runStartBest === 0 && this.score > 0) {
        this.beatBestThisRun = true;
      }
    }

    _collectToken(tok, def) {
      this.tokensCollected += 1;
      this.combo = this.comboTimer > 0 ? Math.min(P.MAX_COMBO, this.combo + 1) : 1;
      this.comboTimer = P.COMBO_WINDOW;
      this.maxCombo = Math.max(this.maxCombo, this.combo);

      const gained = def.points * this.combo;
      this.score += gained;
      this.stageScore += gained;

      this._recordHighScore(true);

      if (def.tensionDelta) {
        this.kite.tension = clamp(this.kite.tension + def.tensionDelta, 0, P.TENSION_SNAP);
      }
      if (def.timeDelta && !this.endless && !this.raceMode && !this.timeTrialMode && !this.survivalMode) {
        this.timer += def.timeDelta;
      } else if (def.timeDelta && this.raceMode) {
        // Race clock stays fixed & synchronized; award bonus points instead of time!
        this.score += 40;
      }
      if (def.shield) {
        this.kite.shieldTimer = Math.max(this.kite.shieldTimer, def.shield);
        if (!this.survivalMode) this._showToast('CALM BREEZE SHIELD ACTIVE!', 'toast-good', 1.5);
      }
      if (def.extraLife && !this.raceMode && !this.timeTrialMode) {
        if (this.lives < P.MAX_LIVES) {
          this.lives += 1;
          this._renderLives();
          if (!this.survivalMode) this._showToast('EXTRA LIFE COLLECTED!', 'toast-good', 1.5);
        }
      }

      Sky.audio.playCollect(this.combo, tok.type);
      this._addParticles(tok.x, tok.y, 12, [def.color, '#fff5dc', '#ffd166'], 'petal', 155);

      if (this.raceMode) {
        if (this.raceMgr) this.raceMgr.sendKiteTick(this.kite, this.bounds, this.score, this.combo, true);
        return;
      }
      if (this.timeTrialMode || this.survivalMode) return;

      const mDone = this.missions.onTokenCollected(tok.type);
      if (mDone) {
        this._applyMissionReward(mDone);
      }
      if (this.tutorialActive && this.tutorialStep === 2) {
        this._finishTutorial();
        this._showToast('GUIDE COMPLETE — ENJOY THE SKIES!', 'toast-good', 1.6);
      }
    }

    _updateAmbient(dt) {
      const wx = this.wind.vx;
      const wy = this.wind.vy;
      for (const c of this.clouds) {
        c.x += (16 + wx * 42) * c.speedMul * dt;
        if (c.x > this.worldW + 100) c.x = -100;
        if (c.x < -100) c.x = this.worldW + 100;
      }
      for (const k of this.ambientKites) {
        k.x += (k.speed + wx * 18) * dt;
        if (k.x > this.worldW + 40) k.x = -40;
        if (k.x < -40) k.x = this.worldW + 40;
      }
      for (const p of this.petals) {
        p.x += (wx * 120 + p.drift) * p.speedMul * dt;
        p.y += (wy * 40 + 36) * p.speedMul * dt;
        p.rot += p.rotSpeed * dt;
        if (p.x > this.worldW + 20) p.x = -20;
        if (p.x < -20) p.x = this.worldW + 20;
        if (p.y > this.groundY + 12) {
          p.y = -12;
          p.x = rand(0, this.worldW);
        }
      }
      for (let i = this.fireworks.length - 1; i >= 0; i--) {
        const fw = this.fireworks[i];
        let alive = false;
        for (const s of fw.sparks) {
          s.life -= dt;
          if (s.life > 0) {
            alive = true;
            s.vy += 40 * dt;
            s.x += s.vx * dt;
            s.y += s.vy * dt;
          }
        }
        if (!alive) this.fireworks.splice(i, 1);
      }
    }

    _updateParticlesAndPopups(dt) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          this.particles.splice(i, 1);
          continue;
        }
        p.vy += 120 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.rotSpeed * dt;
      }
      for (let i = this.popups.length - 1; i >= 0; i--) {
        const pop = this.popups[i];
        pop.life -= dt;
        if (pop.life <= 0) {
          this.popups.splice(i, 1);
          continue;
        }
        pop.y += pop.vy * dt;
        pop.vy *= 0.94;
      }
    }

    _updateHUD() {
      const stage = this.getCurrentStage();
      const scoreEl = this._ui['hud-score'];
      scoreEl.textContent = this.score.toLocaleString();
      if (this.score > this._lastScoreShown) {
        this._lastScoreShown = this.score;
        scoreEl.classList.remove('score-pop');
        if (scoreEl.offsetWidth >= 0) scoreEl.classList.add('score-pop');
      }
      this._ui['hud-best'].textContent = (this.championshipMode
        ? (this.championship ? this.championship.bestScore : 0)
        : this.timeTrialMode
          ? this.timeTrialBest
          : this.survivalMode ? this.survivalBestScore : this.highScore).toLocaleString();
      if (this._ui['hud-tt-tokens-val']) {
        this._ui['hud-tt-tokens-val'].textContent = String(this.tokensCollected);
      }

      const comboEl = this._ui['hud-combo'];
      if (this.combo >= 2 && this.comboTimer > 0) {
        comboEl.textContent = `x${this.combo}`;
        comboEl.classList.remove('hidden');
      } else {
        comboEl.classList.add('hidden');
      }

      if (this.raceMode) {
        this._ui['hud-stage-num'].textContent = 'KITE RACE';
        this._ui['hud-stage-name'].textContent = this.raceMgr && this.raceMgr.roomCode ? `ROOM ${this.raceMgr.roomCode}` : '1v1';
        this._ui['hud-timer'].textContent = formatTime(this.timer);
        this._ui['hud-timer-pill'].classList.toggle('urgent', this.timer <= 10);
        if (this.raceMgr && this.raceMgr.opponent && this._ui['race-opp-score']) {
          const oppSc = Math.round(this.raceMgr.opponent.score || 0);
          this._ui['race-opp-score'].textContent = oppSc.toLocaleString();
          if (this._ui['race-opp-bar']) {
            const denom = Math.max(100, this.score, oppSc);
            this._ui['race-opp-bar'].style.width = `${clamp((oppSc / denom) * 100, 0, 100)}%`;
          }
        }
      } else if (this.championshipMode && this.champRoundDef) {
        this._ui['hud-stage-num'].textContent = this.champRoundDef.hudLabel;
        this._ui['hud-stage-name'].textContent = this.survivalMode ? 'TARGET 1:30' : 'CHAMP';
        this._ui['hud-timer'].textContent = this.survivalMode ? formatTime(this.survivalTime) : formatTime(this.timer);
        this._ui['hud-timer-pill'].classList.toggle('urgent', !this.survivalMode && this.timer <= 10);
      } else if (this.timeTrialMode) {
        this._ui['hud-stage-num'].textContent = 'TIME TRIAL';
        this._ui['hud-stage-name'].textContent = '60s SPRINT';
        this._ui['hud-timer'].textContent = formatTime(this.timer);
        this._ui['hud-timer-pill'].classList.toggle('urgent', this.timer <= 10);
      } else if (this.survivalMode) {
        const maxLv = Sky.SURVIVAL_CONFIG ? Sky.SURVIVAL_CONFIG.MAX_LEVEL : 8;
        this._ui['hud-stage-num'].textContent = 'SURVIVAL';
        this._ui['hud-stage-name'].textContent = this.survivalLevel >= maxLv ? `LV ${this.survivalLevel} MAX` : `LV ${this.survivalLevel}`;
        this._ui['hud-timer'].textContent = formatTime(this.survivalTime);
        this._ui['hud-timer-pill'].classList.remove('urgent');
      } else if (this.endless) {
        this._ui['hud-stage-num'].textContent = 'ENDLESS';
        this._ui['hud-stage-name'].textContent = stage.code;
        this._ui['hud-goal-label'].textContent = 'NEXT BONUS';
        this._ui['hud-goal-text'].textContent = `${this.stageScore} / ${this.endlessMilestoneNext}`;
        const prevM = this.endlessMilestoneNext - stage.milestone;
        const pct = clamp(((this.stageScore - prevM) / stage.milestone) * 100, 0, 100);
        this._ui['hud-goal-fill'].style.width = `${pct}%`;
        this._ui['hud-timer'].textContent = formatTime(this.timer);
        this._ui['hud-timer-pill'].classList.remove('urgent');
      } else {
        this._ui['hud-stage-num'].textContent = `STAGE ${stage.num}`;
        this._ui['hud-stage-name'].textContent = stage.code;
        this._ui['hud-goal-label'].textContent = 'GOAL';
        this._ui['hud-goal-text'].textContent = `${this.stageScore} / ${stage.target}`;
        const goalPct = clamp((this.stageScore / stage.target) * 100, 0, 100);
        this._ui['hud-goal-fill'].style.width = `${goalPct}%`;
        this._ui['hud-goal-fill'].classList.toggle('near-done', goalPct >= 80);
        this._ui['hud-timer'].textContent = formatTime(this.timer);
        this._ui['hud-timer-pill'].classList.toggle('urgent', this.timer <= 10);
      }

      // Wind compass
      const deg = (this.wind.angle * 180) / Math.PI + 90;
      const arrowPath = this._ui['wind-arrow'].querySelector('path');
      if (arrowPath) arrowPath.style.transform = `rotate(${deg}deg)`;
      this._ui['hud-wind-dir'].textContent = this.wind.getCardinal();
      this._ui['hud-wind-label'].textContent = this.wind.getStrengthLabel();
      this._ui['hud-wind-fill'].style.width = `${clamp(this.wind.power * 100, 8, 100)}%`;

      // String tension bar, brass marker needle & edge vignette
      const tPct = Math.round(this.kite.tension);
      this._ui['hud-tension-pct'].textContent = `${tPct}%`;
      const fill = this._ui['hud-tension-fill'];
      fill.style.width = `${tPct}%`;
      if (this._ui['hud-tension-needle']) {
        this._ui['hud-tension-needle'].style.left = `${tPct}%`;
      }
      if (this.kite.isSlack) {
        fill.style.background = 'linear-gradient(90deg, #0fa3b1, #5ce1ee)';
      } else if (tPct >= 75) {
        fill.style.background = 'linear-gradient(90deg, #ff7b00, #ff2a4b)';
      } else if (tPct >= 52) {
        fill.style.background = 'linear-gradient(90deg, #ffc43d, #ff7b00)';
      } else {
        fill.style.background = 'linear-gradient(90deg, #26a66b, #ffc43d)';
      }

      const stateEl = this._ui['hud-tension-state'];
      this._tensionDock.classList.toggle('slack-on', Boolean(this.kite.isSlack));
      if (this.kite.isSlack) {
        stateEl.textContent = 'SLACK';
        stateEl.className = 'tension-state slack';
        this._tensionDock.classList.remove('danger');
      } else if (tPct >= 75) {
        stateEl.textContent = 'DANGER!';
        stateEl.className = 'tension-state danger';
        this._tensionDock.classList.add('danger');
      } else if (tPct >= 52) {
        stateEl.textContent = 'TAUT';
        stateEl.className = 'tension-state warm';
        this._tensionDock.classList.remove('danger');
      } else {
        stateEl.textContent = 'STEADY';
        stateEl.className = 'tension-state';
        this._tensionDock.classList.remove('danger');
      }

      this._ui['hud-shield-pill'].classList.toggle('hidden', this.kite.shieldTimer <= 0);

      // Mission HUD update
      const activeM = (this.raceMode || this.timeTrialMode || this.survivalMode) ? null : this.missions.active;
      const mEl = this._ui['hud-mission'];
      if (activeM) {
        mEl.classList.remove('hidden');
        this._ui['hud-mission-icon'].textContent = activeM.icon || '★';
        this._ui['hud-mission-title'].textContent = activeM.title;
        if (this._ui['hud-mission-desc']) {
          this._ui['hud-mission-desc'].textContent = activeM.shortDesc || activeM.desc;
        }
        const pct = clamp((this.missions.progress / activeM.target) * 100, 0, 100);
        this._ui['hud-mission-fill'].style.width = `${pct}%`;
        if (activeM.id === 'master_flyer') {
          this._ui['hud-mission-meta'].textContent = `${this.missions.progress.toFixed(1)} / ${activeM.target}s`;
        } else if (activeM.id === 'sweet_collector') {
          this._ui['hud-mission-meta'].textContent = `${this.missions.progress}/${activeM.target} · ${Math.ceil(this.missions.timeLeft)}s`;
        } else if (activeM.id === 'wind_survivor') {
          this._ui['hud-mission-meta'].textContent = this.missions.squallActive ? 'SURVIVE!' : 'STAGE 3+';
        } else if (activeM.id === 'festival_champion') {
          this._ui['hud-mission-meta'].textContent = '≥2♥ · <65%';
        } else {
          this._ui['hud-mission-meta'].textContent = `${this.missions.progress}/${activeM.target}`;
        }
      } else {
        mEl.classList.add('hidden');
      }

      const vigAlpha = tPct > 70 ? clamp(((tPct - 70) / 30) * (0.48 + Math.sin(this.time * 16) * 0.2), 0, 0.72) : 0;
      this._ui['tension-vignette'].style.opacity = String(vigAlpha);
    }

    _render() {
      if (this.mode === 'intro') return;
      const shakeX = this.shakeMag > 0.2 ? rand(-this.shakeMag, this.shakeMag) : 0;
      const shakeY = this.shakeMag > 0.2 ? rand(-this.shakeMag, this.shakeMag) : 0;

      this.renderer.render({
        worldW: this.worldW,
        worldH: this.worldH,
        groundY: this.groundY,
        scale: this.scale,
        time: this.time,
        stageFrom: this.stageFrom,
        stageTo: this.stageTo,
        stageBlend: this.stageBlend,
        stageNum: this.getCurrentStage().num,
        wind: this.wind,
        kite: this.kite,
        anchor: this.anchor,
        bounds: this.bounds,
        clouds: this.clouds,
        ambientKites: this.ambientKites,
        petals: this.petals,
        mugguRings: this.mugguRings,
        tokens: this.tokens,
        rivals: this.rivals,
        birds: this.birds,
        squalls: this.squalls,
        lanterns: this.lanterns,
        buntings: this.buntings,
        particles: this.particles,
        popups: this.popups,
        fireworks: this.fireworks,
        kiteTrail: this.kiteTrail,
        liveryId: this.liveryId,
        highContrastString: this.settings.highContrastString,
        reducedEffects: this.settings.reducedEffects,
        shakeX,
        shakeY,
        snapFlash: this.snapFlash,
        mode: this.mode,
        opponent: this.raceMode && (this.mode === 'playing' || this.mode === 'race_countdown') && this.raceMgr ? this.raceMgr.opponent : null
      });
    }
  }

  // Safe boot with visible fallback if anything unexpected occurs
  function boot() {
    try {
      Sky.instance = new SankrantiGame();
    } catch (err) {
      console.error('Sankranti Skykeeper failed to initialize:', err);
      const fallback = document.createElement('div');
      fallback.className = 'noscript-msg';
      fallback.innerHTML = '<h1>Sankranti Skykeeper</h1><p>Unable to start the game canvas. Please try a modern browser with HTML5 Canvas enabled.</p>';
      document.body.appendChild(fallback);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window);
