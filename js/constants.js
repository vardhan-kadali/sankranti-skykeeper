/* ==========================================================================
   Sankranti Skykeeper — Constants, Stage Definitions & Tuning
   ========================================================================== */
(function (root) {
  'use strict';

  const Sky = (root.Skykeeper = root.Skykeeper || {});

  Sky.PHYSICS = {
    FIXED_MAX_DT: 0.05,
    MIN_WORLD_W: 540,
    MIN_WORLD_H: 720,
    MAX_PLAY_HALF_W: 550,
    TOP_SAFE_Y: 122,
    GROUND_MARGIN: 140,
    TOUCH_GROUND_MARGIN: 300,
    KITE_BOTTOM_CLEARANCE: 88,

    // Kite movement
    ACCEL: 980,
    MAX_SPEED: 340,
    SLACK_ACCEL_MULT: 0.34,
    DRAG: 3.1,
    WIND_PUSH: 165,
    SLACK_WIND_PUSH: 255,
    BOUND_BOUNCE: 0.25,
    KITE_RADIUS: 20, // Forgiving hurtbox radius

    // String tension (0..100)
    TENSION_START: 22,
    TENSION_SNAP: 100,
    SNAP_GRACE_SECONDS: 0.28,
    TURN_SPIKE_THRESHOLD: 0.32, // dot product below which steering counts as sharp turn
    TURN_JERK_INSTANT: 7.5,
    TURN_SPIKE_RATE: 22,
    HEADWIND_RATE: 24,
    GUST_PRESSURE_RATE: 20,
    STRETCH_THRESHOLD: 0.78,
    STRETCH_RATE: 28,
    NATURAL_COOL_RATE: 12.5,
    TAILWIND_COOL_RATE: 11,
    SLACK_COOL_RATE: 44,
    SQUALL_TENSION_RATE: 27,

    // Lives & combo
    START_LIVES: 3,
    MAX_LIVES: 4,
    INVULN_DURATION: 1.9,
    COMBO_WINDOW: 4.4,
    MAX_COMBO: 5,
    MAGNET_RADIUS: 68,
    TOKEN_PICK_BONUS: 12
  };

  Sky.KITE_LIVERIES = {
    surya: {
      id: 'surya',
      name: 'Surya Gold',
      price: 0,
      pattern: 'sunburst',
      subtitle: 'Classic dawn crimson & sunburst gold',
      topLeft: '#e03e52',
      topRight: '#ffb703',
      bottomLeft: '#ffb703',
      bottomRight: '#d62246',
      accent: '#fff3cf',
      outline: '#2b1824',
      tailA: '#e03e52',
      tailB: '#ffb703',
      ribbon: '#ff9914'
    },
    peacock: {
      id: 'peacock',
      name: 'Peacock Dream',
      price: 25,
      pattern: 'peacock',
      subtitle: 'Sapphire & teal feather-eye motif',
      topLeft: '#0e5a8a',
      topRight: '#12a4b0',
      bottomLeft: '#18a378',
      bottomRight: '#093e63',
      accent: '#ffe89c',
      outline: '#0d2236',
      tailA: '#0fa3b1',
      tailB: '#26a66b',
      ribbon: '#5ce1e6'
    },
    blaze: {
      id: 'blaze',
      name: 'Sankranti Blaze',
      price: 45,
      pattern: 'blaze',
      subtitle: 'Fiery saffron chevrons & warm gold',
      topLeft: '#f45d01',
      topRight: '#ffc43d',
      bottomLeft: '#ff8811',
      bottomRight: '#c92c1d',
      accent: '#fff7d6',
      outline: '#38120c',
      tailA: '#f45d01',
      tailB: '#ffc43d',
      ribbon: '#ff521b'
    },
    rainbow: {
      id: 'rainbow',
      name: 'Rainbow Utsav',
      price: 70,
      pattern: 'rainbow',
      subtitle: 'Festival prism bands & tricolor ribbons',
      topLeft: '#ec4899',
      topRight: '#ffb703',
      bottomLeft: '#0fa3b1',
      bottomRight: '#7b2cbf',
      accent: '#fffef2',
      outline: '#211638',
      tailA: '#ec4899',
      tailB: '#0fa3b1',
      ribbon: '#ffbe0b',
      tailColors: ['#e03e52', '#ff9914', '#26a66b', '#0fa3b1', '#7b2cbf']
    },
    royal: {
      id: 'royal',
      name: 'Royal Patang',
      price: 100,
      pattern: 'royal',
      subtitle: 'Indigo & maroon gold lattice filigree',
      topLeft: '#26215c',
      topRight: '#8d1e42',
      bottomLeft: '#6e1637',
      bottomRight: '#1b1742',
      accent: '#ffd166',
      outline: '#161028',
      tailA: '#8d1e42',
      tailB: '#ffd166',
      ribbon: '#f5b82e',
      royalTrim: true
    },
    mayur: {
      id: 'mayur',
      name: 'Mayur Teal',
      price: 0,
      pattern: 'sunburst',
      topLeft: '#0fa3b1',
      topRight: '#a8e063',
      bottomLeft: '#ffd166',
      bottomRight: '#0b7285',
      accent: '#fffbe6',
      outline: '#162838',
      tailA: '#0fa3b1',
      tailB: '#ffd166',
      ribbon: '#26a66b'
    },
    gulal: {
      id: 'gulal',
      name: 'Gulal Rose',
      price: 0,
      pattern: 'sunburst',
      topLeft: '#ec4899',
      topRight: '#ffbe0b',
      bottomLeft: '#fb5607',
      bottomRight: '#9d174d',
      accent: '#fff5fb',
      outline: '#301432',
      tailA: '#9d174d',
      tailB: '#ffbe0b',
      ribbon: '#ec4899'
    }
  };

  // Ordered showcase in the cosmetic Kite Workshop (zero gameplay differences!)
  Sky.WORKSHOP_KITES = ['surya', 'peacock', 'blaze', 'rainbow', 'royal'];

  Sky.RIVAL_PALETTES = [
    { a: '#8338ec', b: '#ff006e', tail: '#8338ec' },
    { a: '#3a86ff', b: '#ffbe0b', tail: '#3a86ff' },
    { a: '#ef476f', b: '#06d6a0', tail: '#ef476f' },
    { a: '#fb5607', b: '#8338ec', tail: '#fb5607' },
    { a: '#073b4c', b: '#ffd166', tail: '#118ab2' }
  ];

  Sky.TOKENS = {
    laddu: {
      id: 'laddu',
      label: 'Til-Gul Laddu',
      points: 10,
      radius: 17,
      tensionDelta: -8,
      timeDelta: 0,
      color: '#e6a64c',
      glow: 'rgba(255, 198, 92, 0.55)'
    },
    marigold: {
      id: 'marigold',
      label: 'Marigold Ring',
      points: 25,
      radius: 19,
      tensionDelta: -3,
      timeDelta: 0,
      color: '#ff9914',
      glow: 'rgba(255, 153, 20, 0.6)'
    },
    sugarcane: {
      id: 'sugarcane',
      label: 'Sugarcane Star',
      points: 40,
      radius: 20,
      tensionDelta: -4,
      timeDelta: 4,
      color: '#26a66b',
      glow: 'rgba(56, 209, 134, 0.6)'
    },
    diya: {
      id: 'diya',
      label: 'Diya Charm',
      points: 75,
      radius: 21,
      tensionDelta: -18,
      timeDelta: 0,
      shield: 4.5,
      color: '#0fa3b1',
      glow: 'rgba(15, 200, 214, 0.65)'
    },
    firki: {
      id: 'firki',
      label: 'Spare Firki',
      points: 100,
      radius: 20,
      tensionDelta: -12,
      timeDelta: 0,
      extraLife: true,
      color: '#e03e52',
      glow: 'rgba(255, 94, 120, 0.68)'
    }
  };

  /* Five handcrafted stages transitioning sunrise -> midday -> afternoon -> golden hour -> twilight */
  Sky.STAGES = [
    {
      num: 1,
      code: 'BHOGI · PRABHAT',
      title: 'Bhogi Dawn Terrace',
      tip: 'Collect 150 pts! Watch the Muggu courtyard & Bhogi fire glow.',
      challenge: 'Gentle morning breeze & Til-Gul laddus',
      target: 150,
      duration: 50,
      windMin: 0.2,
      windMax: 0.45,
      windShiftMin: 5.5,
      windShiftMax: 8.5,
      tokenInterval: 1.55,
      rivalInterval: 3.8,
      birdInterval: 6.5,
      squallInterval: 0,
      lanternInterval: 0,
      buntingCount: 0,
      skyTop: '#2f4d8c',
      skyMid: '#df8c76',
      skyBottom: '#ffdba0',
      sunColor: '#ffe7a6',
      sunGlow: 'rgba(255, 190, 110, 0.58)',
      sunX: 0.74,
      sunY: 0.56,
      cloudTint: 'rgba(255, 232, 210, 0.88)',
      hillFar: '#7d6e8f',
      hillMid: '#5a506e',
      nightAmount: 0.14
    },
    {
      num: 2,
      code: 'MADHYAHNA',
      title: 'Village Courtyard',
      tip: 'Winds shift faster now—watch the Wind Compass!',
      challenge: 'Shifting breezes & swooping dove flocks',
      target: 230,
      duration: 54,
      windMin: 0.3,
      windMax: 0.6,
      windShiftMin: 4.5,
      windShiftMax: 7.2,
      tokenInterval: 1.45,
      rivalInterval: 2.9,
      birdInterval: 4.6,
      squallInterval: 0,
      lanternInterval: 0,
      buntingCount: 0,
      skyTop: '#1f7bc4',
      skyMid: '#5bbbf0',
      skyBottom: '#dff5ff',
      sunColor: '#fff9d6',
      sunGlow: 'rgba(255, 236, 153, 0.48)',
      sunX: 0.64,
      sunY: 0.14,
      cloudTint: 'rgba(255, 255, 255, 0.94)',
      hillFar: '#7fa8c4',
      hillMid: '#648ca8',
      nightAmount: 0
    },
    {
      num: 3,
      code: 'DOPAHAR',
      title: 'Rooftop Gusts',
      tip: 'Avoid wind squalls & swaying marigold buntings!',
      challenge: 'Wind squall bands & hanging torans',
      target: 300,
      duration: 58,
      windMin: 0.38,
      windMax: 0.76,
      windShiftMin: 3.8,
      windShiftMax: 6.4,
      tokenInterval: 1.38,
      rivalInterval: 2.5,
      birdInterval: 4.2,
      squallInterval: 9.2,
      lanternInterval: 0,
      buntingCount: 2,
      skyTop: '#1e8aa8',
      skyMid: '#67c7c2',
      skyBottom: '#ffe6b0',
      sunColor: '#ffefb3',
      sunGlow: 'rgba(255, 210, 110, 0.52)',
      sunX: 0.34,
      sunY: 0.19,
      cloudTint: 'rgba(255, 249, 232, 0.9)',
      hillFar: '#7aa5a8',
      hillMid: '#5a838c',
      nightAmount: 0.08
    },
    {
      num: 4,
      code: 'SANDHYA',
      title: 'Golden Hour Derby',
      tip: 'Glowing Kandil lanterns rise from the rooftops!',
      challenge: 'Rising sky lanterns & crosswind shifts',
      target: 380,
      duration: 62,
      windMin: 0.46,
      windMax: 0.88,
      windShiftMin: 3.3,
      windShiftMax: 5.5,
      tokenInterval: 1.3,
      rivalInterval: 2.2,
      birdInterval: 4.0,
      squallInterval: 8.0,
      lanternInterval: 3.6,
      buntingCount: 2,
      skyTop: '#564787',
      skyMid: '#e07a5f',
      skyBottom: '#ffd180',
      sunColor: '#ffe099',
      sunGlow: 'rgba(255, 160, 74, 0.56)',
      sunX: 0.22,
      sunY: 0.42,
      cloudTint: 'rgba(255, 224, 198, 0.84)',
      hillFar: '#8c6075',
      hillMid: '#66435e',
      nightAmount: 0.36
    },
    {
      num: 5,
      code: 'UTTARAYAN',
      title: 'Grand Sankranti Dusk',
      tip: 'Master the harvest gales for the Grand Festival!',
      challenge: 'Full twilight winds, lanterns & rival kites',
      target: 460,
      duration: 65,
      windMin: 0.52,
      windMax: 0.98,
      windShiftMin: 2.8,
      windShiftMax: 4.8,
      tokenInterval: 1.24,
      rivalInterval: 1.95,
      birdInterval: 3.7,
      squallInterval: 7.0,
      lanternInterval: 2.8,
      buntingCount: 2,
      skyTop: '#2a2d6b',
      skyMid: '#b5466d',
      skyBottom: '#ffad5a',
      sunColor: '#ffd485',
      sunGlow: 'rgba(255, 128, 82, 0.52)',
      sunX: 0.5,
      sunY: 0.54,
      cloudTint: 'rgba(255, 196, 176, 0.72)',
      hillFar: '#593961',
      hillMid: '#3d264d',
      nightAmount: 0.68
    }
  ];

  Sky.ENDLESS_STAGE = {
    num: 6,
    code: 'AAKASH UTSAV',
    title: 'Endless Celebration',
    tip: 'Sky lanterns & fireworks light the dusk—fly for the highest score!',
    target: 0,
    duration: 0,
    milestone: 350,
    windMin: 0.52,
    windMax: 1.0,
    windShiftMin: 2.6,
    windShiftMax: 4.5,
    tokenInterval: 1.2,
    rivalInterval: 1.85,
    birdInterval: 3.6,
    squallInterval: 6.5,
    lanternInterval: 2.5,
    buntingCount: 2,
    skyTop: '#161c46',
    skyMid: '#4c3575',
    skyBottom: '#d9725a',
    sunColor: '#ffdfb0',
    sunGlow: 'rgba(255, 166, 98, 0.35)',
    sunX: 0.76,
    sunY: 0.58,
    cloudTint: 'rgba(205, 168, 195, 0.42)',
    hillFar: '#362a52',
    hillMid: '#241a3a',
    nightAmount: 0.92
  };

  /* Progressive Andhra Sankranti bonus missions (optional, rewarded once per run) */
  Sky.MISSIONS = [
    {
      id: 'sweet_collector',
      title: 'Sweet Collector',
      desc: 'Collect 4 Til-Gul Laddus within 45s',
      shortDesc: 'Collect 4 Laddus',
      target: 4,
      timeLimit: 45,
      rewardPoints: 120,
      tensionDelta: -15,
      rewardLabel: '+120 pts · -15% tension',
      minStage: 1,
      icon: '●'
    },
    {
      id: 'master_flyer',
      title: 'Master Kite Flyer',
      desc: 'Keep string tension below 55% for 10s',
      shortDesc: 'Keep tension <55%',
      target: 10,
      tensionCap: 55,
      rewardPoints: 140,
      shieldSeconds: 4.0,
      rewardLabel: '+140 pts · Calm Shield',
      minStage: 1,
      icon: '◎'
    },
    {
      id: 'sky_explorer',
      title: 'Sky Explorer',
      desc: 'Collect 3 different token types in this run',
      shortDesc: 'Collect 3 token types',
      target: 3,
      rewardPoints: 150,
      timeBonus: 6,
      rewardLabel: '+150 pts · +6s time',
      minStage: 1,
      icon: '✦'
    },
    {
      id: 'muggu_master',
      title: 'Muggu Master',
      desc: 'Fly through 4 glowing Muggu Rings without losing a life',
      shortDesc: 'Pass 4 Muggu Rings',
      target: 4,
      rewardPoints: 180,
      timeBonus: 6,
      rewardLabel: '+180 pts · +6s time',
      minStage: 1,
      icon: '◌'
    },
    {
      id: 'wind_survivor',
      title: 'Wind Survivor',
      desc: 'Survive an active Wind Squall without snapping the string',
      shortDesc: 'Survive a Wind Squall',
      target: 1,
      rewardPoints: 160,
      tensionDelta: -20,
      shieldSeconds: 3.5,
      rewardLabel: '+160 pts · Shield',
      minStage: 3,
      icon: '≈'
    },
    {
      id: 'festival_champion',
      title: 'Festival Champion',
      desc: 'Clear a stage with ≥2 lives and tension below 65%',
      shortDesc: 'Clear stage: ≥2♥ & <65%',
      target: 1,
      rewardPoints: 220,
      extraLife: true,
      rewardLabel: '+220 pts · +1 Life',
      minStage: 1,
      icon: '★'
    }
  ];

  /* Daily Sankranti Challenges (resets locally per YYYY-MM-DD; total = 50 Workshop Coins) */
  Sky.DAILY_CHALLENGES = [
    {
      id: 'kite_collector',
      title: 'Kite Collector',
      desc: 'Collect 12 tokens in one completed valid solo run.',
      target: 12,
      reward: 15,
      unit: 'tokens'
    },
    {
      id: 'time_trial_ace',
      title: 'Time Trial Ace',
      desc: 'Score 200+ pts in one completed 60s Time Trial.',
      target: 200,
      reward: 20,
      unit: 'pts'
    },
    {
      id: 'festival_flyer',
      title: 'Festival Flyer',
      desc: 'Complete 2 valid solo runs (any solo mode).',
      target: 2,
      reward: 15,
      unit: 'runs'
    }
  ];

  /* Progressive Survival Mode V1 (never mutates Sky.STAGES or Sky.PHYSICS) */
  Sky.SURVIVAL_CONFIG = {
    STEP_SECONDS: 30,
    MAX_LEVEL: 8,
    BASE_WIND_MIN: 0.22,
    BASE_WIND_MAX: 0.48,
    CAP_WIND_MIN: 0.56,
    CAP_WIND_MAX: 1.0,
    BASE_SHIFT_MIN: 5.6,
    BASE_SHIFT_MAX: 8.6,
    CAP_SHIFT_MIN: 2.4,
    CAP_SHIFT_MAX: 4.2,
    BASE_TOKEN_INTERVAL: 1.52,
    CAP_TOKEN_INTERVAL: 1.26,
    BASE_RIVAL_INTERVAL: 3.8,
    CAP_RIVAL_INTERVAL: 1.65,
    BASE_BIRD_INTERVAL: 6.4,
    CAP_BIRD_INTERVAL: 3.1
  };

  Sky.getSurvivalLevel = function (elapsedSec) {
    const clean = Math.max(0, Number(elapsedSec) || 0);
    return Math.min(Sky.SURVIVAL_CONFIG.MAX_LEVEL, Math.floor(clean / Sky.SURVIVAL_CONFIG.STEP_SECONDS) + 1);
  };

  Sky.getSurvivalStage = function (level) {
    const cfg = Sky.SURVIVAL_CONFIG;
    const lv = Math.max(1, Math.min(cfg.MAX_LEVEL, Math.floor(Number(level) || 1)));
    const idx = lv - 1;
    const palettePool = [
      Sky.STAGES[0],
      Sky.STAGES[1],
      Sky.STAGES[2],
      Sky.STAGES[3],
      Sky.STAGES[4],
      Sky.ENDLESS_STAGE
    ];
    const palette = palettePool[Math.min(idx, palettePool.length - 1)];
    return Object.assign({}, palette, {
      num: lv,
      code: lv >= cfg.MAX_LEVEL ? `LV ${lv} MAX` : `LV ${lv}`,
      title: `Survival Level ${lv}`,
      target: 0,
      duration: 0,
      windMin: Math.min(cfg.CAP_WIND_MIN, +(cfg.BASE_WIND_MIN + idx * 0.048).toFixed(3)),
      windMax: Math.min(cfg.CAP_WIND_MAX, +(cfg.BASE_WIND_MAX + idx * 0.075).toFixed(3)),
      windShiftMin: Math.max(cfg.CAP_SHIFT_MIN, +(cfg.BASE_SHIFT_MIN - idx * 0.45).toFixed(2)),
      windShiftMax: Math.max(cfg.CAP_SHIFT_MAX, +(cfg.BASE_SHIFT_MAX - idx * 0.62).toFixed(2)),
      tokenInterval: Math.max(cfg.CAP_TOKEN_INTERVAL, +(cfg.BASE_TOKEN_INTERVAL - idx * 0.038).toFixed(2)),
      rivalInterval: Math.max(cfg.CAP_RIVAL_INTERVAL, +(cfg.BASE_RIVAL_INTERVAL - idx * 0.31).toFixed(2)),
      birdInterval: Math.max(cfg.CAP_BIRD_INTERVAL, +(cfg.BASE_BIRD_INTERVAL - idx * 0.47).toFixed(2)),
      squallInterval: lv >= 2 ? Math.max(6.0, +(11.5 - (lv - 2) * 1.1).toFixed(2)) : 0,
      lanternInterval: lv >= 3 ? Math.max(2.4, +(4.4 - (lv - 3) * 0.45).toFixed(2)) : 0,
      buntingCount: 0,
      maxRivals: lv >= 5 ? 5 : lv >= 3 ? 4 : 3,
      maxBirds: lv >= 6 ? 7 : lv >= 3 ? 6 : 4,
      rivalSpeedBonus: Math.min(98, idx * 14)
    });
  };

  /* Festival Championship V1 (4 sequential rounds, 1000 pts total, calibrated medals) */
  Sky.CHAMPIONSHIP_ROUNDS = [
    {
      id: 'token_rush',
      num: 1,
      title: 'Token Rush',
      hudLabel: 'R1/4 RUSH',
      desc: 'Collect as many festival tokens as possible in 60s.',
      duration: 60,
      weight: 200,
      weightPct: 20,
      kind: 'time_trial',
      stageIdx: 1
    },
    {
      id: 'combo_master',
      num: 2,
      title: 'Combo Master',
      hudLabel: 'R2/4 COMBO',
      desc: 'Chain consecutive pickups to maximize your combo in 60s.',
      duration: 60,
      weight: 200,
      weightPct: 20,
      kind: 'time_trial',
      stageIdx: 2
    },
    {
      id: 'survival_trial',
      num: 3,
      title: 'Survival Trial',
      hudLabel: 'R3/4 SURVIVE',
      desc: 'Survive escalating winds and hazards for 90s.',
      duration: 90,
      weight: 250,
      weightPct: 25,
      kind: 'survival',
      stageIdx: 0
    },
    {
      id: 'grand_finale',
      num: 4,
      title: 'Grand Finale',
      hudLabel: 'R4/4 FINALE',
      desc: '90s finale combining tokens, score, and combos.',
      duration: 90,
      weight: 350,
      weightPct: 35,
      kind: 'time_trial',
      stageIdx: 3
    }
  ];

  Sky.CHAMPIONSHIP_MEDALS = {
    bronze: { id: 'bronze', label: 'Bronze Medal', minScore: 0, reward: 20, rank: 1 },
    silver: { id: 'silver', label: 'Silver Medal', minScore: 550, reward: 35, rank: 2 },
    gold: { id: 'gold', label: 'Gold Medal', minScore: 800, reward: 50, rank: 3 }
  };

  Sky.scoreChampionshipRound = function (roundId, stats) {
    const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
    const s = stats || {};
    const score = Math.max(0, Number(s.score) || 0);
    const tokens = Math.max(0, Number(s.tokens) || 0);
    const maxCombo = Math.max(1, Number(s.maxCombo) || 1);
    const duration = Math.max(0, Number(s.duration) || 0);
    const livesRemaining = Math.max(0, Number(s.livesRemaining) || 0);

    if (roundId === 'token_rush') {
      const r = clamp01(clamp01(tokens / 26) * 0.7 + clamp01(score / 1000) * 0.3);
      return Math.round(r * 200);
    }
    if (roundId === 'combo_master') {
      const r = clamp01(clamp01(maxCombo / 5) * 0.6 + clamp01(score / 1000) * 0.4);
      return Math.round(r * 200);
    }
    if (roundId === 'survival_trial') {
      const r = clamp01(clamp01(duration / 90) * 0.55 + clamp01(livesRemaining / 3) * 0.25 + clamp01(score / 750) * 0.2);
      return Math.round(r * 250);
    }
    if (roundId === 'grand_finale') {
      const r = clamp01(clamp01(tokens / 34) * 0.35 + clamp01(score / 1500) * 0.45 + clamp01(maxCombo / 5) * 0.2);
      return Math.round(r * 350);
    }
    return 0;
  };

  Sky.getChampionshipMedal = function (totalScore) {
    const sc = Math.max(0, Number(totalScore) || 0);
    if (sc >= Sky.CHAMPIONSHIP_MEDALS.gold.minScore) return Sky.CHAMPIONSHIP_MEDALS.gold;
    if (sc >= Sky.CHAMPIONSHIP_MEDALS.silver.minScore) return Sky.CHAMPIONSHIP_MEDALS.silver;
    return Sky.CHAMPIONSHIP_MEDALS.bronze;
  };
})(window);
