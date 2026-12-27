/* ==========================================================================
   Sankranti Skykeeper — 1v1 Online Kite Race Manager (Supabase Realtime)
   Uses: Anonymous Auth, Private Channels, Presence, Throttled Broadcast (~7 Hz),
   and SECURITY DEFINER RPCs with non-recursive RLS.
   Lazily loads js/vendor/supabase.min.js ONLY when player opens Kite Race,
   keeping solo gameplay 100% offline-safe with zero startup overhead.
   ========================================================================== */
(function (root) {
  'use strict';

  const Sky = (root.Skykeeper = root.Skykeeper || {});
  const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;
  const VALID_LIVERIES = new Set(['surya', 'mayur', 'gulal']);
  const VALID_EVENTS = new Set(['forfeit', 'finish']);

  function validLivery(id) {
    return VALID_LIVERIES.has(id) ? id : 'surya';
  }

  // Stateless hash -> [0, 1) from (seed, index, salt) so both players share identical race spawns & winds
  function hash01(seed, idx, salt) {
    let h = ((Number(seed) >>> 0) ^ Math.imul((idx | 0) + 1, 0x9E3779B1) ^ Math.imul((salt | 0) + 1, 0x85EBCA6B)) >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x7FEB352D) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 0x846CA68B) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function getDeterministicWind(seed, elapsedSec) {
    const segLen = 6.5;
    const t = Math.max(0, Number(elapsedSec) || 0);
    const seg = Math.floor(t / segLen);
    const frac = (t - seg * segLen) / segLen;
    const smooth = frac * frac * (3 - 2 * frac);

    const sample = (s) => {
      const right = hash01(seed, s, 1) < 0.5;
      const base = right ? 0 : Math.PI;
      const ang = base + (hash01(seed, s, 2) * 2 - 1) * 0.58;
      const pow = 0.28 + hash01(seed, s, 3) * 0.42;
      return { ang, pow };
    };
    const a = sample(seg);
    const b = sample(seg + 1);
    let diff = ((b.ang - a.ang + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    const angle = a.ang + diff * Math.min(1, smooth * 1.4);
    const power = a.pow + (b.pow - a.pow) * Math.min(1, smooth * 1.4);
    return {
      angle,
      power,
      vx: Math.cos(angle) * power,
      vy: Math.sin(angle) * power
    };
  }

  function getDeterministicToken(seed, slotIdx) {
    const r = hash01(seed, slotIdx, 11);
    let type = 'laddu';
    if (r < 0.14) type = 'diya';
    else if (r < 0.36) type = 'sugarcane';
    else if (r < 0.68) type = 'marigold';
    const nx = 0.08 + hash01(seed, slotIdx, 12) * 0.84;
    const ny = 0.1 + hash01(seed, slotIdx, 13) * 0.78;
    const phase = hash01(seed, slotIdx, 14) * Math.PI * 2;
    return { type, nx, ny, phase };
  }

  function sanitizeName(raw) {
    const cleaned = String(raw || '')
      .replace(/[<>]/g, '')
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .trim()
      .slice(0, 14);
    return cleaned || 'Skykeeper';
  }

  function normalizeCode(raw) {
    return String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  }

  function clamp01(v) {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0.5;
  }

  // Deterministic Mulberry32 PRNG so both racers share wind shifts & token sequence
  function createRng(seed) {
    let s = (Number(seed) >>> 0) || 1;
    return function next() {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function safeAuthStorage() {
    const mem = new Map();
    return {
      getItem(k) {
        try {
          if (root.localStorage) return root.localStorage.getItem(k);
        } catch (_) {}
        return mem.has(k) ? mem.get(k) : null;
      },
      setItem(k, v) {
        try {
          if (root.localStorage) { root.localStorage.setItem(k, String(v)); return; }
        } catch (_) {}
        mem.set(k, String(v));
      },
      removeItem(k) {
        try {
          if (root.localStorage) { root.localStorage.removeItem(k); return; }
        } catch (_) {}
        mem.delete(k);
      }
    };
  }

  function friendlyError(err) {
    const msg = String((err && (err.message || err.error_description)) || err || 'Connection error');
    if (msg.includes('ROOM_FULL')) return 'That room already has 2 players.';
    if (msg.includes('ROOM_NOT_FOUND')) return 'Room code not found. Double-check the 6 characters.';
    if (msg.includes('ROOM_EXPIRED') || msg.includes('ROOM_CANCELLED')) return 'That room has expired or was closed.';
    if (msg.includes('ROOM_IN_PROGRESS')) return 'That race has already started.';
    if (msg.includes('INVALID_CODE')) return 'Enter a valid 6-character code (no 0, O, 1, or I).';
    if (msg.includes('NEED_TWO_PLAYERS')) return 'Waiting for a second player to join.';
    if (msg.includes('PLAYERS_NOT_READY')) return 'Both players must mark Ready before starting.';
    if (msg.includes('HOST_ONLY')) return 'Only the room host can start or rematch.';
    if (msg.includes('ROOM_FORBIDDEN')) return 'You are not a member of that room.';
    if (msg.includes('AUTH_REQUIRED')) return 'Anonymous sign-in failed. Please retry.';
    if (msg.toLowerCase().includes('fetch') || msg.toLowerCase().includes('network')) {
      return 'Network unavailable. Solo mode still works offline!';
    }
    return msg;
  }

  class RaceManager {
    constructor(callbacks) {
      this.cb = callbacks || {};
      this.cfg = Sky.SUPABASE_CONFIG || {};
      this.client = null;
      this.uid = null;
      this.sdkPromise = null;
      this.channel = null;

      // Room & clock state
      this.room = null;
      this.roomCode = null;
      this.serverOffsetMs = 0;
      this.mySeat = 1;
      this.isHost = false;
      this.displayName = 'Skykeeper';
      this.liveryId = 'surya';
      this.lastTickSentAt = 0;
      this.tickSeq = 0;
      this.lastRemoteSeq = -1;
      this.resultSubmittedRound = -1;

      // Opponent live interpolated state
      this.opponent = null;
      this.opponentConnected = false;
      this.opponentAway = false;
      this.disconnectTimer = 0;
      this.disconnectLeftSec = 0;
      this.myConnection = 'idle'; // idle | connecting | live | reconnecting
      this._graceInterval = 0;
      this._pollInterval = 0;
      this._disposed = false;
    }

    isConfigured() {
      const c = this.cfg;
      return Boolean(c && c.enabled && c.url && c.publishableKey);
    }

    estimatedServerNow() {
      return Date.now() + this.serverOffsetMs;
    }

    _syncClock(serverIso, rttStartMs) {
      if (!serverIso) return;
      const sMs = Date.parse(serverIso);
      if (!Number.isFinite(sMs)) return;
      const rtt = Math.max(0, Date.now() - (rttStartMs || Date.now()));
      const estLocal = Date.now() - rtt * 0.5;
      const sample = sMs - estLocal;
      this.serverOffsetMs = this.serverOffsetMs === 0
        ? sample
        : this.serverOffsetMs * 0.55 + sample * 0.45;
    }

    async _loadSdk() {
      if (root.supabase && typeof root.supabase.createClient === 'function') return root.supabase;
      if (Sky._sbSdkPromise) return Sky._sbSdkPromise;
      if (this.sdkPromise) return this.sdkPromise;

      const src = this.cfg.sdkPath || 'js/vendor/supabase.min.js';
      this.sdkPromise = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = src;
        script.async = true;
        script.onload = () => {
          if (root.supabase && typeof root.supabase.createClient === 'function') {
            resolve(root.supabase);
          } else {
            this.sdkPromise = null;
            Sky._sbSdkPromise = null;
            reject(new Error('Supabase SDK loaded without createClient.'));
          }
        };
        script.onerror = () => {
          this.sdkPromise = null;
          Sky._sbSdkPromise = null;
          reject(new Error('Could not load local Supabase SDK. Check connection or play Solo offline.'));
        };
        document.head.appendChild(script);
      });
      Sky._sbSdkPromise = this.sdkPromise;
      return this.sdkPromise;
    }

    async ensureReady(captchaToken) {
      if (!this.isConfigured()) {
        throw new Error('Online Kite Race is not configured yet on this build. Solo mode is ready to play!');
      }
      if (this.client && this.uid) return true;

      const sdk = await this._loadSdk();
      if (!this.client) {
        if (Sky._sbClient) {
          this.client = Sky._sbClient;
        } else {
          this.client = sdk.createClient(this.cfg.url, this.cfg.publishableKey, {
            auth: {
              persistSession: true,
              autoRefreshToken: true,
              detectSessionInUrl: false,
              storage: safeAuthStorage(),
              storageKey: 'sankranti_race_auth_v1'
            },
            realtime: {
              params: { eventsPerSecond: 10 }
            }
          });
          Sky._sbClient = this.client;
        }
      }

      const { data: sessData } = await this.client.auth.getSession();
      if (sessData && sessData.session && sessData.session.user) {
        this.uid = sessData.session.user.id;
        return true;
      }

      const opts = captchaToken ? { options: { captchaToken } } : undefined;
      const { data, error } = await this.client.auth.signInAnonymously(opts);
      if (error || !data || !data.user) {
        throw new Error(friendlyError(error || 'Anonymous sign-in unavailable.'));
      }
      this.uid = data.user.id;
      return true;
    }

    async _rpc(name, args) {
      const t0 = Date.now();
      const { data, error } = await this.client.rpc(name, args || {});
      if (error) throw new Error(friendlyError(error));
      if (data && data.server_now) {
        this._syncClock(data.server_now, t0);
      }
      return data;
    }

    _applyRoomState(state) {
      if (!state || !state.room_code) return;
      this.room = state;
      this.roomCode = state.room_code;
      this.isHost = Boolean(state.is_host);
      const members = Array.isArray(state.members) ? state.members : [];
      const me = members.find((m) => m.is_me);
      const opp = members.find((m) => !m.is_me);
      if (me) {
        this.mySeat = me.seat;
        this.displayName = me.display_name;
      }
      if (opp) {
        if (!this.opponent) {
          this.opponent = {
            name: opp.display_name,
            livery: opp.livery_id || 'mayur',
            nx: 0.5, ny: 0.45, targetNx: 0.5, targetNy: 0.45,
            tilt: 0, targetTilt: 0,
            tension: 22, score: opp.final_score || 0, combo: 0, snapped: false,
            forfeited: Boolean(opp.forfeited)
          };
        } else {
          this.opponent.name = opp.display_name;
          this.opponent.livery = opp.livery_id || this.opponent.livery;
          this.opponent.forfeited = Boolean(opp.forfeited);
          if (opp.final_score !== null && opp.final_score !== undefined) {
            this.opponent.score = opp.final_score;
          }
        }
      }
      if (this.cb.onRoomState) this.cb.onRoomState(state);
    }

    async createRoom(name, liveryId) {
      await this.ensureReady();
      this.displayName = sanitizeName(name);
      this.liveryId = liveryId || 'surya';
      const state = await this._rpc('create_race_room', {
        p_name: this.displayName,
        p_livery: this.liveryId
      });
      this.resultSubmittedRound = -1;
      this.opponent = null;
      this._applyRoomState(state);
      await this._subscribeChannel(state.room_code);
      return state;
    }

    async joinRoom(code, name, liveryId) {
      const cleanCode = normalizeCode(code);
      if (!CODE_RE.test(cleanCode)) {
        throw new Error('Enter a valid 6-character code (no 0, O, 1, or I).');
      }
      await this.ensureReady();
      this.displayName = sanitizeName(name);
      this.liveryId = liveryId || 'surya';
      const state = await this._rpc('join_race_room', {
        p_code: cleanCode,
        p_name: this.displayName,
        p_livery: this.liveryId
      });
      this.resultSubmittedRound = -1;
      this.opponent = null;
      this._applyRoomState(state);
      await this._subscribeChannel(state.room_code);
      await this._broadcast('lobby_state', { seat: this.mySeat, refresh: true });
      return state;
    }

    async setReady(isReady, liveryId) {
      if (!this.roomCode) return null;
      if (liveryId) this.liveryId = liveryId;
      const state = await this._rpc('set_race_ready', {
        p_code: this.roomCode,
        p_ready: Boolean(isReady),
        p_livery: this.liveryId
      });
      this._applyRoomState(state);
      await this._trackPresence(Boolean(isReady), false);
      await this._broadcast('lobby_state', { seat: this.mySeat, ready: Boolean(isReady), livery: this.liveryId });
      return state;
    }

    async startMatch() {
      if (!this.roomCode) return null;
      const state = await this._rpc('start_race_match', { p_code: this.roomCode });
      this._applyRoomState(state);
      await this._broadcast('race_start', {
        round: state.match_round,
        startAt: state.start_at,
        endAt: state.end_at,
        seed: state.race_seed
      });
      return state;
    }

    async recoverRoomState() {
      if (!this.roomCode || !this.client) return null;
      const state = await this._rpc('get_race_room_state', { p_code: this.roomCode });
      this._applyRoomState(state);
      return state;
    }

    async submitResult(score) {
      if (!this.roomCode || !this.room) return null;
      const round = this.room.match_round;
      if (this.resultSubmittedRound === round) return this.room;
      const capped = Math.max(0, Math.min(this.room.duration_s * 300, Math.round(Number(score) || 0)));
      // Retry briefly if local clock finishes slightly before authoritative server end_at
      let lastErr = null;
      for (let attempt = 0; attempt < 5; attempt++) {
        try {
          const state = await this._rpc('submit_race_result', {
            p_code: this.roomCode,
            p_score: capped,
            p_round: round
          });
          this.resultSubmittedRound = round;
          this._applyRoomState(state);
          await this._broadcast('race_event', { kind: 'finish', round, sc: capped });
          return state;
        } catch (err) {
          lastErr = err;
          if (!String(err && err.message).includes('MATCH_NOT_FINISHED')) break;
          await new Promise((r) => setTimeout(r, 450));
        }
      }
      throw lastErr || new Error('Could not submit race result.');
    }

    async requestRematch() {
      if (!this.roomCode) return null;
      const state = await this._rpc('rematch_race_room', { p_code: this.roomCode });
      this.resultSubmittedRound = -1;
      this.lastRemoteSeq = -1;
      this.tickSeq = 0;
      if (this.opponent) {
        this.opponent.score = 0;
        this.opponent.combo = 0;
        this.opponent.snapped = false;
        this.opponent.forfeited = false;
      }
      this._applyRoomState(state);
      await this._trackPresence(false, false);
      await this._broadcast('lobby_state', { seat: this.mySeat, rematch: true, round: state.match_round });
      return state;
    }

    async leaveRoom() {
      const code = this.roomCode;
      this._teardownChannel();
      if (code && this.client) {
        try {
          await this._broadcast('race_event', { kind: 'forfeit' });
        } catch (_) {}
        try {
          await this._rpc('leave_race_room', { p_code: code });
        } catch (_) {}
      }
      this.room = null;
      this.roomCode = null;
      this.opponent = null;
      this.opponentConnected = false;
      this.myConnection = 'idle';
      this.resultSubmittedRound = -1;
      this.lastRemoteSeq = -1;
      this.tickSeq = 0;
    }

    async _subscribeChannel(code) {
      this._teardownChannel();
      this.myConnection = 'connecting';
      if (this.cb.onConnection) this.cb.onConnection(this.myConnection);

      const ch = this.client.channel(`race:${code}`, {
        config: {
          private: true,
          broadcast: { self: false },
          presence: { key: this.uid }
        }
      });

      ch.on('presence', { event: 'sync' }, () => this._handlePresenceSync(ch));
      ch.on('presence', { event: 'leave' }, ({ key }) => {
        if (key && key !== this.uid) this._startReconnectGrace();
      });
      ch.on('presence', { event: 'join' }, ({ key }) => {
        if (key && key !== this.uid) this._clearReconnectGrace();
      });

      ch.on('broadcast', { event: 'lobby_state' }, () => {
        this.recoverRoomState().catch(() => {});
      });
      ch.on('broadcast', { event: 'race_start' }, () => {
        // Always pull authoritative timestamps from Postgres RPC (never trust broadcast blindly!)
        this.recoverRoomState().catch(() => {});
      });
      ch.on('broadcast', { event: 'kite_tick' }, ({ payload }) => {
        this._handleRemoteTick(payload);
      });
      ch.on('broadcast', { event: 'race_event' }, ({ payload }) => {
        if (!payload || typeof payload !== 'object' || !VALID_EVENTS.has(payload.kind)) return;
        this.recoverRoomState().catch(() => {});
      });

      this.channel = ch;
      await new Promise((resolve) => {
        let settled = false;
        const done = () => { if (!settled) { settled = true; resolve(); } };
        ch.subscribe(async (status) => {
          if (status === 'SUBSCRIBED') {
            this.myConnection = 'live';
            await this._trackPresence(false, false);
            if (this.cb.onConnection) this.cb.onConnection('live');
            done();
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            this.myConnection = 'reconnecting';
            if (this.cb.onConnection) this.cb.onConnection('reconnecting');
            done();
          }
        });
        setTimeout(done, 5000);
      });

      // Light safety poll (every 5s while waiting/finished) recovers any missed lobby/result messages
      this._pollInterval = setInterval(() => {
        if (!this.room || this._disposed) return;
        if (this.room.status === 'waiting' || this.room.status === 'countdown' ||
            (this.room.status === 'active' && this.estimatedServerNow() >= Date.parse(this.room.end_at || 0))) {
          this.recoverRoomState().catch(() => {});
        }
      }, 5000);
    }

    _handlePresenceSync(ch) {
      const state = ch.presenceState() || {};
      const keys = Object.keys(state);
      const otherKeys = keys.filter((k) => k !== this.uid);
      if (otherKeys.length > 0) {
        this.opponentConnected = true;
        this._clearReconnectGrace();
        const entry = (state[otherKeys[0]] && state[otherKeys[0]][0]) || {};
        this.opponentAway = Boolean(entry.away);
        if (this.opponent && typeof entry.livery === 'string' && VALID_LIVERIES.has(entry.livery)) {
          this.opponent.livery = entry.livery;
        }
      } else {
        this.opponentConnected = false;
      }
      if (this.cb.onPresence) this.cb.onPresence(this.opponentConnected, this.opponentAway);
    }

    _startReconnectGrace() {
      if (this._graceInterval) return;
      const status = this.room && this.room.status;
      if (status !== 'active' && status !== 'countdown') return;
      this.disconnectLeftSec = Number(this.cfg.reconnectGraceSec || 15);
      if (this.cb.onDisconnectTick) this.cb.onDisconnectTick(this.disconnectLeftSec);
      this._graceInterval = setInterval(() => {
        this.disconnectLeftSec -= 1;
        if (this.cb.onDisconnectTick) this.cb.onDisconnectTick(Math.max(0, this.disconnectLeftSec));
        if (this.disconnectLeftSec <= 0) {
          this._clearReconnectGrace();
          this.recoverRoomState().catch(() => {});
        }
      }, 1000);
    }

    _clearReconnectGrace() {
      if (this._graceInterval) {
        clearInterval(this._graceInterval);
        this._graceInterval = 0;
      }
      this.disconnectLeftSec = 0;
      if (this.cb.onDisconnectTick) this.cb.onDisconnectTick(0);
    }

    async _trackPresence(ready, away) {
      if (!this.channel) return;
      try {
        await this.channel.track({
          seat: this.mySeat,
          name: this.displayName,
          livery: this.liveryId,
          ready: Boolean(ready),
          away: Boolean(away)
        });
      } catch (_) {}
    }

    setAway(away) {
      if (!this.room) return;
      const me = (this.room.members || []).find((m) => m.is_me);
      this._trackPresence(me ? me.is_ready : false, Boolean(away));
    }

    async _broadcast(event, payload) {
      if (!this.channel) return;
      try {
        await this.channel.send({ type: 'broadcast', event, payload });
      } catch (_) {}
    }

    sendKiteTick(kite, bounds, score, combo, force) {
      if (!this.channel || !this.room) return;
      const now = Date.now();
      const minGap = Number(this.cfg.tickIntervalMs || 145);
      if (!force && now - this.lastTickSentAt < minGap) return;
      this.lastTickSentAt = now;
      this.tickSeq += 1;

      const w = Math.max(1, bounds.right - bounds.left);
      const h = Math.max(1, bounds.bottom - bounds.top);
      const nx = clamp01((kite.x - bounds.left) / w);
      const ny = clamp01((kite.y - bounds.top) / h);

      this._broadcast('kite_tick', {
        r: this.room.match_round,
        s: this.tickSeq,
        nx: Math.round(nx * 1000) / 1000,
        ny: Math.round(ny * 1000) / 1000,
        tilt: Math.round((kite.tilt || 0) * 100) / 100,
        t: Math.round(kite.tension || 0),
        sc: Math.max(0, Math.round(score || 0)),
        cb: Math.max(0, Math.round(combo || 0)),
        st: kite.snapped ? 1 : 0
      });
    }

    _handleRemoteTick(p) {
      if (!p || typeof p !== 'object' || !this.room || p.r !== this.room.match_round) return;
      if (typeof p.s !== 'number' || !Number.isFinite(p.s) || p.s <= this.lastRemoteSeq) return;
      // Strict numeric validation on untrusted peer Broadcast payload (display-only, NOT authoritative)
      const maxPts = (this.room.duration_s || 90) * 300;
      if (typeof p.nx !== 'number' || !Number.isFinite(p.nx) || p.nx < 0 || p.nx > 1) return;
      if (typeof p.ny !== 'number' || !Number.isFinite(p.ny) || p.ny < 0 || p.ny > 1) return;
      if (typeof p.tilt !== 'number' || !Number.isFinite(p.tilt) || Math.abs(p.tilt) > 1.2) return;
      if (typeof p.t !== 'number' || !Number.isFinite(p.t) || p.t < 0 || p.t > 100) return;
      if (typeof p.sc !== 'number' || !Number.isFinite(p.sc) || p.sc < 0 || p.sc > maxPts) return;
      if (typeof p.cb !== 'number' || !Number.isFinite(p.cb) || p.cb < 0 || p.cb > 5) return;
      if (p.st !== 0 && p.st !== 1) return;

      this.lastRemoteSeq = p.s;
      if (!this.opponent) {
        this.opponent = {
          name: 'Opponent', livery: 'mayur',
          nx: p.nx, ny: p.ny, targetNx: p.nx, targetNy: p.ny,
          tilt: 0, targetTilt: 0, tension: 22, score: 0, combo: 0, snapped: false, forfeited: false
        };
      }
      this.opponent.targetNx = p.nx;
      this.opponent.targetNy = p.ny;
      this.opponent.targetTilt = p.tilt;
      this.opponent.tension = p.t;
      this.opponent.score = Math.max(this.opponent.score, Math.round(p.sc));
      this.opponent.combo = Math.round(p.cb);
      this.opponent.snapped = p.st === 1;
    }

    stepInterpolation(dt) {
      if (!this.opponent) return;
      const k = 1 - Math.exp(-9.5 * Math.min(0.05, dt || 0.016));
      this.opponent.nx += (this.opponent.targetNx - this.opponent.nx) * k;
      this.opponent.ny += (this.opponent.targetNy - this.opponent.ny) * k;
      this.opponent.tilt += (this.opponent.targetTilt - this.opponent.tilt) * k;
    }

    _teardownChannel() {
      this._clearReconnectGrace();
      if (this._pollInterval) {
        clearInterval(this._pollInterval);
        this._pollInterval = 0;
      }
      if (this.channel && this.client) {
        try { this.client.removeChannel(this.channel); } catch (_) {}
      }
      this.channel = null;
    }

    dispose() {
      this._disposed = true;
      this._teardownChannel();
    }
  }

  Sky.RaceManager = RaceManager;
  Sky.raceUtils = {
    sanitizeName, normalizeCode, CODE_RE, validLivery,
    createRng, getDeterministicWind, getDeterministicToken, friendlyError
  };
})(window);
