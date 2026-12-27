/* ==========================================================================
   Sankranti Skykeeper — Friends & Rivalry System V1 (Beta)
   Reuses the shared Supabase singleton client & anonymous session from js/race.js
   and the shared preset avatar definitions from js/leaderboard.js.
   Strictly Supabase-backed (no localStorage friendship database).
   Feature-gated by `friendsEnabled: true` in js/supabase-config.js until
   supabase/migrations/20261228_friends_rivalry_v1.sql is applied and verified live.
   ========================================================================== */
(function (root) {
  'use strict';

  const Sky = (root.Skykeeper = root.Skykeeper || {});
  const NAME_RE = /^[A-Za-z0-9_]{3,16}$/;
  const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;

  function friendlyFriendsError(err) {
    const msg = String((err && (err.message || err.error_description)) || err || 'Connection error');
    if (msg.includes('PROFILE_REQUIRED')) return 'Create your Global Leaderboard profile first.';
    if (msg.includes('CANNOT_REQUEST_SELF')) return 'You cannot send a friend request to yourself.';
    if (msg.includes('CANNOT_BLOCK_SELF')) return 'You cannot block yourself.';
    if (msg.includes('ALREADY_FRIENDS')) return 'You are already friends with this player.';
    if (msg.includes('DUPLICATE_REQUEST')) return 'A pending request already exists between you two.';
    if (msg.includes('PLAYER_UNAVAILABLE')) return 'That player is unavailable right now.';
    if (msg.includes('NOT_FRIENDS')) return 'This player is not in your friends list.';
    if (msg.includes('NOT_BLOCKED')) return 'This player is not in your block list.';
    if (msg.includes('REQUEST_NOT_PENDING') || msg.includes('REQUEST_NOT_FOUND')) {
      return 'That friend request is no longer active.';
    }
    if (msg.includes('REQUEST_FORBIDDEN') || msg.includes('RECIPIENT_ONLY') || msg.includes('REQUESTER_ONLY')) {
      return 'You do not have permission for that action.';
    }
    if (msg.includes('DUPLICATE_INVITE')) return 'An active race invite was already sent for that room.';
    if (msg.includes('INVITE_EXPIRED')) return 'That race invitation has expired.';
    if (msg.includes('INVITE_NOT_PENDING') || msg.includes('INVITE_NOT_FOUND')) {
      return 'That race invitation is no longer active.';
    }
    if (msg.includes('INVITE_FORBIDDEN') || msg.includes('INVITER_ONLY')) {
      return 'You do not have permission for that invitation action.';
    }
    if (msg.includes('ROOM_UNAVAILABLE')) return 'That race room is no longer waiting for players.';
    if (msg.includes('ROOM_FULL')) return 'That race room already has 2 players.';
    if (msg.includes('ROOM_FORBIDDEN')) return 'Join or create that race room first.';
    if (msg.includes('INVALID_CODE')) return 'Invalid 6-character race room code.';
    if (msg.includes('RATE_LIMITED')) return 'Too many actions — please wait a minute.';
    if (msg.toLowerCase().includes('fetch') || msg.toLowerCase().includes('network')) {
      return 'Offline — check your connection and try again.';
    }
    return msg;
  }

  class FriendsManager {
    constructor() {
      this.cfg = Sky.SUPABASE_CONFIG || {};
      this.client = null;
      this.uid = null;
      this._raceHelper = null;
    }

    isEnabled() {
      const c = Sky.SUPABASE_CONFIG || this.cfg;
      return Boolean(c && c.enabled && c.leaderboardEnabled === true && c.friendsEnabled === true && c.url && c.publishableKey);
    }

    _getHelper() {
      if (!this._raceHelper && Sky.RaceManager) {
        this._raceHelper = new Sky.RaceManager({});
      }
      return this._raceHelper;
    }

    async ensureReady() {
      if (!this.isEnabled()) {
        throw new Error('FRIENDS_NOT_ENABLED');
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
      await this.ensureReady();
      const { data, error } = await this.client.rpc(name, args || {});
      if (error) throw new Error(friendlyFriendsError(error));
      return data;
    }

    async searchCandidate(query) {
      const clean = String(query || '').trim();
      if (!NAME_RE.test(clean)) {
        return { found: false, invalid: true };
      }
      return this._rpc('search_friend_candidates', { p_query: clean });
    }

    async sendRequest(targetName) {
      return this._rpc('send_friend_request', { p_target_name: String(targetName || '').trim() });
    }

    async fetchRequests() {
      return this._rpc('get_friend_requests', {});
    }

    async respondRequest(requestId, action) {
      return this._rpc('respond_friend_request', { p_request_id: requestId, p_action: action });
    }

    async fetchFriends() {
      return this._rpc('get_friends', {});
    }

    async removeFriend(friendName) {
      return this._rpc('remove_friend', { p_friend_name: String(friendName || '').trim() });
    }

    async blockPlayer(targetName) {
      return this._rpc('block_player', { p_target_name: String(targetName || '').trim() });
    }

    async unblockPlayer(targetName) {
      return this._rpc('unblock_player', { p_target_name: String(targetName || '').trim() });
    }

    async fetchFriendsLeaderboard(mode, period) {
      return this._rpc('get_friends_leaderboard', { p_mode: mode, p_period: period });
    }

    async fetchRivalrySummary(period) {
      return this._rpc('get_my_rivalry_summary', { p_period: period });
    }

    async createRaceInvite(friendName, roomCode) {
      const cleanCode = String(roomCode || '').trim().toUpperCase();
      if (!CODE_RE.test(cleanCode)) {
        throw new Error('Invalid 6-character race room code.');
      }
      return this._rpc('create_friend_race_invite', {
        p_friend_name: String(friendName || '').trim(),
        p_room_code: cleanCode
      });
    }

    async fetchRaceInvites() {
      return this._rpc('get_friend_race_invites', {});
    }

    async respondRaceInvite(inviteId, action) {
      return this._rpc('respond_friend_race_invite', {
        p_invite_id: inviteId,
        p_action: action
      });
    }
  }

  Sky.FriendsManager = FriendsManager;
  Sky.friendsUtils = { NAME_RE, CODE_RE, friendlyFriendsError };
})(window);
