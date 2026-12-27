/* ==========================================================================
   Sankranti Skykeeper — Public Supabase Client Configuration (Kite Race V1)
   SECURITY: Only put your project URL and PUBLIC publishable (or anon) key
   here. NEVER place a service_role or secret key in frontend code!
   Leave enabled=false until supabase/schema.sql has been reviewed & applied.
   ========================================================================== */
(function (root) {
  'use strict';

  const Sky = (root.Skykeeper = root.Skykeeper || {});

  Sky.SUPABASE_CONFIG = {
    enabled: true,
    leaderboardEnabled: true,
    friendsEnabled: true,
    url: 'https://jnxktygrumdeyvzyeeto.supabase.co',
    publishableKey: 'sb_publishable_jJgO8vD3fmtF7VZa3VQ5og_kpXsz2Zj',
    sdkPath: 'js/vendor/supabase.min.js',
    raceDurationSec: 90,
    reconnectGraceSec: 15,
    tickIntervalMs: 145 // ~6.9 Hz max Broadcast rate (smoothly interpolated locally)
  };
})(window);
