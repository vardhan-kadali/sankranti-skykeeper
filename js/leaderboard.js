/* ==========================================================================
   Sankranti Skykeeper — Global Festival Leaderboard V1 (Beta)
   Reuses the shared Supabase client & anonymous session from js/race.js.
   Safely disabled by default until supabase/migrations/20261227_global_leaderboard_v1.sql
   is applied and `leaderboardEnabled: true` is set in js/supabase-config.js.
   ========================================================================== */
(function (root) {
  'use strict';

  const Sky = (root.Skykeeper = root.Skykeeper || {});
  const NAME_RE = /^[A-Za-z0-9_]{3,16}$/;
  const CACHE_TTL_MS = 20000;
  const ACTIVE_RUNS_KEY = 'sankranti_skykeeper_lb_runs_v1';

  const AVATARS = [
    { id: 'surya_kite', label: 'Surya', bg: '#ffe3a8', svg: '<polygon points="16,4 27,15 16,26 5,15" fill="#e03e52" stroke="#2b1824" stroke-width="1.6"/><polygon points="16,4 27,15 16,15" fill="#ffb703"/>' },
    { id: 'peacock_feather', label: 'Mayur', bg: '#c8f2f0', svg: '<ellipse cx="16" cy="16" rx="9" ry="11" fill="#12a4b0" stroke="#0d2236" stroke-width="1.5"/><circle cx="16" cy="15" r="5" fill="#0e5a8a"/><circle cx="16" cy="15" r="2.3" fill="#ffe89c"/>' },
    { id: 'bhogi_flame', label: 'Bhogi', bg: '#ffdcc4', svg: '<path d="M16 4c5 6 8 10 8 15a8 8 0 1 1-16 0c0-5 3-9 8-15z" fill="#f45d01" stroke="#38120c" stroke-width="1.5"/><path d="M16 12c2.5 3 4 5 4 8a4 4 0 1 1-8 0c0-3 1.5-5 4-8z" fill="#ffd166"/>' },
    { id: 'marigold_star', label: 'Marigold', bg: '#fff0bf', svg: '<circle cx="16" cy="16" r="10" fill="#ff9914" stroke="#6c2408" stroke-width="1.5"/><circle cx="16" cy="16" r="5" fill="#ffe066"/>' },
    { id: 'muggu_lotus', label: 'Muggu', bg: '#e8dff7', svg: '<polygon points="16,4 21,11 28,16 21,21 16,28 11,21 4,16 11,11" fill="#7b2cbf" stroke="#211638" stroke-width="1.4"/><circle cx="16" cy="16" r="4" fill="#fffaf0"/>' },
    { id: 'sugarcane_crest', label: 'Harvest', bg: '#d4f5e4', svg: '<polygon points="16,4 20,12 28,16 20,20 16,28 12,20 4,16 12,12" fill="#26a66b" stroke="#0a3322" stroke-width="1.4"/><circle cx="16" cy="16" r="3" fill="#fffbd1"/>' },
    { id: 'diya_glow', label: 'Diya', bg: '#d1eef5', svg: '<path d="M6 18q10 9 20 0z" fill="#f48c06" stroke="#3b1d0c" stroke-width="1.4"/><path d="M16 6q5 6 0 11q-5-5 0-11z" fill="#ffe89c" stroke="#965609" stroke-width="1.1"/>' },
    { id: 'royal_patang', label: 'Royal', bg: '#ebd8f2', svg: '<polygon points="16,4 27,15 16,26 5,15" fill="#26215c" stroke="#161028" stroke-width="1.6"/><polygon points="16,4 27,15 16,15" fill="#8d1e42"/><circle cx="16" cy="15" r="3.4" fill="#ffd166"/>' }
  ];

  const AVATAR_MAP = new Map(AVATARS.map((a) => [a.id, a]));

  function friendlyLbError(err) {
    const msg = String((err && (err.message || err.error_description)) || err || 'Connection error');
    if (msg.includes('NAME_TAKEN')) return 'That display name is already taken. Try another!';
    if (msg.includes('INVALID_DISPLAY_NAME')) return 'Use 3–16 letters, numbers, or underscores only.';
    if (msg.includes('INVALID_AVATAR')) return 'Choose one of the preset Sankranti avatars.';
    if (msg.includes('PROFILE_REQUIRED')) return 'Create your leaderboard profile first.';
    if (msg.includes('RATE_LIMITED')) return 'Too many requests — please wait a minute.';
    if (msg.includes('DUPLICATE_SUBMISSION')) return 'This run was already submitted.';
    if (msg.includes('RUN_TOO_SHORT') || msg.includes('INCOMPLETE')) return 'Only full completed runs qualify.';
    if (msg.includes('INVALID_SCORE') || msg.includes('INVALID_TOKENS') || msg.includes('DURATION_MISMATCH')) {
      return 'Score rejected by server validation.';
    }
    if (msg.toLowerCase().includes('fetch') || msg.toLowerCase().includes('network')) {
      return 'Offline — check your connection and try again.';
    }
    return msg;
  }

  function safeReadRuns() {
    try {
      const raw = root.localStorage && root.localStorage.getItem(ACTIVE_RUNS_KEY);
      if (!raw) return {};
      const p = JSON.parse(raw);
      return p && typeof p === 'object' ? p : {};
    } catch (_) {
      return {};
    }
  }

  function safeWriteRuns(map) {
    try {
      if (root.localStorage) root.localStorage.setItem(ACTIVE_RUNS_KEY, JSON.stringify(map || {}));
    } catch (_) {}
  }

  class LeaderboardManager {
    constructor() {
      this.cfg = Sky.SUPABASE_CONFIG || {};
      this.client = null;
      this.uid = null;
      this.profile = null;
      this.cache = new Map();
      this.submittedIds = new Set();
      this.activeRuns = safeReadRuns();
    }

    isEnabled() {
      const c = Sky.SUPABASE_CONFIG || this.cfg;
      return Boolean(c && c.enabled && c.leaderboardEnabled === true && c.url && c.publishableKey);
    }

    _getHelper() {
      if (!this._raceHelper && Sky.RaceManager) {
        this._raceHelper = new Sky.RaceManager({});
      }
      return this._raceHelper;
    }

    async ensureReady() {
      if (!this.isEnabled()) {
        throw new Error('LEADERBOARD_NOT_ENABLED');
      }
      if (this.client && this.uid) return true;
      const helper = this._getHelper();
      if (!helper) throw new Error('Supabase module unavailable.');
      await helper.ensureReady();
      this.client = helper.client;
      this.uid = helper.uid;
      return true;
    }

    async _rpc(name, args) {
      const { data, error } = await this.client.rpc(name, args || {});
      if (error) throw new Error(friendlyLbError(error));
      return data;
    }

    async fetchMyProfile() {
      await this.ensureReady();
      const res = await this._rpc('get_my_leaderboard_profile', {});
      this.profile = res && res.has_profile ? { display_name: res.display_name, avatar_id: res.avatar_id } : null;
      return this.profile;
    }

    async saveProfile(name, avatarId) {
      const clean = String(name || '').trim();
      if (!NAME_RE.test(clean)) {
        throw new Error('Use 3–16 letters, numbers, or underscores only.');
      }
      if (!AVATAR_MAP.has(avatarId)) {
        throw new Error('Choose one of the preset Sankranti avatars.');
      }
      await this.ensureReady();
      const res = await this._rpc('upsert_leaderboard_profile', {
        p_display_name: clean,
        p_avatar_id: avatarId
      });
      this.profile = { display_name: res.display_name, avatar_id: res.avatar_id };
      this.cache.clear();
      return this.profile;
    }

    async fetchPage(mode, period, offset, limit, force) {
      await this.ensureReady();
      const key = `${mode}:${period}:${offset}:${limit}`;
      const hit = this.cache.get(key);
      if (!force && hit && Date.now() - hit.at < CACHE_TTL_MS) {
        return hit.data;
      }
      const data = await this._rpc('get_leaderboard_page', {
        p_mode: mode,
        p_period: period,
        p_limit: limit || 25,
        p_offset: offset || 0
      });
      this.cache.set(key, { at: Date.now(), data });
      return data;
    }

    async fetchMyEntry(mode, period) {
      await this.ensureReady();
      return this._rpc('get_my_leaderboard_entry', {
        p_mode: mode,
        p_period: period
      });
    }

    async registerRun(mode) {
      if (!this.isEnabled() || !['time_trial', 'survival', 'championship'].includes(mode)) return null;
      try {
        await this.ensureReady();
        if (!this.profile) {
          await this.fetchMyProfile();
          if (!this.profile) return null;
        }
        const res = await this._rpc('register_leaderboard_run', { p_mode: mode });
        if (res && res.run_id) {
          this.activeRuns[mode] = res.run_id;
          safeWriteRuns(this.activeRuns);
          return res.run_id;
        }
      } catch (_) {
        // Non-blocking: leaderboard errors must never affect gameplay.
      }
      return null;
    }

    clearActiveRun(mode) {
      if (this.activeRuns[mode]) {
        delete this.activeRuns[mode];
        safeWriteRuns(this.activeRuns);
      }
    }

    async submitScore(mode, payload) {
      if (!this.isEnabled()) return { skipped: true };
      const runId = payload && payload.runId ? payload.runId : this.activeRuns[mode];
      if (!runId || this.submittedIds.has(runId)) return { skipped: true };
      const cleanScore = Number(payload && payload.score);
      const cleanTokens = Number(payload && payload.tokens);
      const cleanDur = Number(payload && payload.durationMs);
      if (!Number.isFinite(cleanScore) || cleanScore < 0 || !Number.isFinite(cleanTokens) || cleanTokens < 0 || !Number.isFinite(cleanDur) || cleanDur < 0) {
        return { accepted: false, error: 'Score rejected by validation.' };
      }
      try {
        await this.ensureReady();
        const res = await this._rpc('submit_leaderboard_score', {
          p_run_id: runId,
          p_mode: mode,
          p_score: Math.floor(cleanScore),
          p_tokens: Math.floor(cleanTokens),
          p_duration_ms: Math.floor(cleanDur),
          p_peak_level: Math.max(1, Math.min(8, Math.floor(Number(payload.peakLevel) || 1))),
          p_round_scores: payload.roundScores || null,
          p_best_round: payload.bestRound || null
        });
        this.submittedIds.add(runId);
        this.clearActiveRun(mode);
        this.cache.clear();
        return { accepted: Boolean(res && res.accepted), data: res };
      } catch (err) {
        return { accepted: false, error: friendlyLbError(err) };
      }
    }

    clearCache() {
      this.cache.clear();
    }
  }

  Sky.LeaderboardManager = LeaderboardManager;
  Sky.LEADERBOARD_AVATARS = AVATARS;
  Sky.leaderboardUtils = { NAME_RE, AVATAR_MAP, friendlyLbError };
})(window);
