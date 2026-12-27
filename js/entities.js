/* ==========================================================================
   Sankranti Skykeeper — Entities, Wind System & Kite Physics
   ========================================================================== */
(function (root) {
  'use strict';

  const Sky = (root.Skykeeper = root.Skykeeper || {});
  const P = Sky.PHYSICS;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function rand(lo, hi) {
    return lo + Math.random() * (hi - lo);
  }

  function angleLerp(a, b, t) {
    let diff = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    return a + diff * t;
  }

  Sky.math = { clamp, lerp, rand, angleLerp };

  /* ------------------------------------------------------------------------
     Wind System
     ------------------------------------------------------------------------ */
  class WindSystem {
    constructor() {
      this.angle = 0.08;
      this.targetAngle = 0.08;
      this.power = 0.25;
      this.targetPower = 0.28;
      this.shiftTimer = 4.0;
      this.gustPulse = 0;
      this.vx = 0;
      this.vy = 0;
      this._updateVector(0);
    }

    reset(stage) {
      this.angle = rand(-0.45, 0.45) + (Math.random() < 0.5 ? 0 : Math.PI);
      this.targetAngle = this.angle;
      this.power = lerp(stage.windMin, stage.windMax, 0.25);
      this.targetPower = this.power;
      this.shiftTimer = rand(stage.windShiftMin, stage.windShiftMax);
      this.gustPulse = 0;
      this._updateVector(0);
    }

    pickNewTarget(stage) {
      // Favor horizontal/diagonal winds that feel dramatic & kite-friendly
      const goRight = Math.random() < 0.5;
      const base = goRight ? 0 : Math.PI;
      this.targetAngle = base + rand(-0.68, 0.68);
      this.targetPower = rand(stage.windMin, stage.windMax);
      this.shiftTimer = rand(stage.windShiftMin, stage.windShiftMax);
      if (this.targetPower > 0.72) {
        this.gustPulse = 1.0;
      }
      return this.targetPower > 0.72;
    }

    update(dt, stage, simTime) {
      this.shiftTimer -= dt;
      let gustWarning = false;
      if (this.shiftTimer <= 0) {
        gustWarning = this.pickNewTarget(stage);
      }

      const blend = 1 - Math.exp(-1.25 * dt);
      this.angle = angleLerp(this.angle, this.targetAngle, blend);
      this.power = lerp(this.power, this.targetPower, blend);
      this.gustPulse = Math.max(0, this.gustPulse - dt * 0.55);
      this._updateVector(simTime || 0);
      return gustWarning;
    }

    _updateVector(simTime) {
      const wobble = 1 + Math.sin((simTime || 0) * 2.1) * 0.08;
      const eff = clamp(this.power * wobble, 0, 1.05);
      this.vx = Math.cos(this.angle) * eff;
      this.vy = Math.sin(this.angle) * eff;
    }

    getCardinal() {
      // Convert radians (0 = East/Right, PI/2 = South/Down) to compass label
      const deg = ((this.angle * 180) / Math.PI + 360) % 360;
      const dirs = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];
      return dirs[Math.round(deg / 45) % 8];
    }

    getStrengthLabel() {
      if (this.power < 0.34) return 'CALM';
      if (this.power < 0.6) return 'BREEZE';
      if (this.power < 0.8) return 'GUSTY';
      return 'GALE';
    }
  }

  /* ------------------------------------------------------------------------
     Player Kite (Patang) + Tension & Tail Physics
     ------------------------------------------------------------------------ */
  class PlayerKite {
    constructor() {
      this.x = 640;
      this.y = 320;
      this.vx = 0;
      this.vy = 0;
      this.tilt = 0;
      this.tension = P.TENSION_START;
      this.snapGrace = 0;
      this.prevInputX = 0;
      this.prevInputY = 0;
      this.twangCooldown = 0;
      this.isSlack = false;
      this.invuln = 0;
      this.shieldTimer = 0;
      this.flutterPhase = 0;
      this.snapped = false;
      this.snapTimer = 0;
      this.snapAngle = 0;
      this.snapVelX = 0;
      this.snapVelY = 0;
      this.looseString = [];
      this.tail = [];
      this.ribbonLeft = [];
      this.ribbonRight = [];
      this.sparksTimer = 0;
      this.resetTail();
    }

    reset(anchorX, startY) {
      this.x = anchorX;
      this.y = startY;
      this.vx = 0;
      this.vy = 0;
      this.tilt = 0;
      this.tension = P.TENSION_START;
      this.snapGrace = 0;
      this.prevInputX = 0;
      this.prevInputY = 0;
      this.twangCooldown = 0;
      this.isSlack = false;
      this.invuln = 0;
      this.shieldTimer = 0;
      this.snapped = false;
      this.snapTimer = 0;
      this.looseString = [];
      this.resetTail();
    }

    respawn(anchorX, startY) {
      this.x = anchorX;
      this.y = startY;
      this.vx = 0;
      this.vy = -60;
      this.tilt = 0;
      this.tension = P.TENSION_START;
      this.snapGrace = 0;
      this.prevInputX = 0;
      this.prevInputY = 0;
      this.invuln = P.INVULN_DURATION;
      this.snapped = false;
      this.snapTimer = 0;
      this.looseString = [];
      this.resetTail();
    }

    triggerSnap(wind, anchorX, anchorY) {
      this.snapped = true;
      this.snapTimer = 1.05;
      this.snapAngle = this.tilt;
      this.snapVelX = wind.vx * 180 + this.vx * 0.4;
      this.snapVelY = -80 + wind.vy * 80;
      this.tension = 0;
      this.snapGrace = 0;

      // Capture broken curling string from anchor toward mid-air
      this.looseString = [];
      const steps = 14;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        this.looseString.push({
          x: lerp(anchorX, this.x, t * 0.72),
          y: lerp(anchorY, this.y, t * 0.72),
          vx: rand(-30, 30) + wind.vx * 65 * t,
          vy: rand(-20, 40) + 40 * t
        });
      }
    }

    resetTail() {
      this.tail = [];
      this.ribbonLeft = [];
      this.ribbonRight = [];
      for (let i = 0; i < 12; i++) {
        this.tail.push({ x: this.x, y: this.y + i * 7 });
      }
      for (let i = 0; i < 7; i++) {
        this.ribbonLeft.push({ x: this.x - 18, y: this.y + i * 6 });
        this.ribbonRight.push({ x: this.x + 18, y: this.y + i * 6 });
      }
    }

    updateDemo(dt, bounds, wind, t) {
      // Graceful looping flight on Start screen behind the menu card
      const cx = (bounds.left + bounds.right) * 0.5;
      const cy = bounds.top + (bounds.bottom - bounds.top) * 0.34;
      const rx = Math.min(260, (bounds.right - bounds.left) * 0.34);
      const ry = Math.min(72, (bounds.bottom - bounds.top) * 0.16);
      const targetX = cx + Math.sin(t * 0.62) * rx;
      const targetY = cy + Math.sin(t * 1.24) * ry;
      this.vx = (targetX - this.x) * 2.5;
      this.vy = (targetY - this.y) * 2.5;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      this.tilt = lerp(this.tilt, clamp(this.vx * 0.0022 + wind.vx * 0.18, -0.5, 0.5), 1 - Math.exp(-6 * dt));
      this.tension = 26 + Math.sin(t * 1.4) * 8 + wind.power * 16;
      this.flutterPhase += dt * (8 + wind.power * 9);
      this._updateRibbons(dt, wind);
    }

    update(dt, input, wind, bounds, anchor, inSquall, onTwang) {
      this.invuln = Math.max(0, this.invuln - dt);
      this.shieldTimer = Math.max(0, this.shieldTimer - dt);
      this.twangCooldown = Math.max(0, this.twangCooldown - dt);
      this.flutterPhase += dt * (9 + wind.power * 12 + (this.tension / 100) * 14);

      if (this.snapped) {
        this.snapTimer -= dt;
        this.snapVelY += 180 * dt;
        this.x += this.snapVelX * dt;
        this.y += this.snapVelY * dt;
        this.snapAngle += (wind.vx >= 0 ? 1 : -1) * 3.8 * dt;
        this.tilt = this.snapAngle;
        for (let i = 1; i < this.looseString.length; i++) {
          const p = this.looseString[i];
          p.vy += 120 * dt;
          p.vx *= 0.96;
          p.x += (p.vx + wind.vx * 45) * dt;
          p.y += p.vy * dt;
        }
        this._updateRibbons(dt, wind);
        return { snappedNow: false, finishedSnap: this.snapTimer <= 0 };
      }

      this.isSlack = Boolean(input.slack);
      const ix = input.x;
      const iy = input.y;
      const inputMag = Math.hypot(ix, iy);
      const accelScale = this.isSlack ? P.SLACK_ACCEL_MULT : 1.0;

      // Apply player steering + wind drift
      const windPush = this.isSlack ? P.SLACK_WIND_PUSH : P.WIND_PUSH;
      this.vx += (ix * P.ACCEL * accelScale + wind.vx * windPush) * dt;
      this.vy += (iy * P.ACCEL * accelScale + wind.vy * windPush * 0.78) * dt;

      // Subtle aerodynamic lift in gentle upward direction when moving horizontally
      const damp = Math.exp(-P.DRAG * dt);
      this.vx *= damp;
      this.vy *= damp;

      const speed = Math.hypot(this.vx, this.vy);
      if (speed > P.MAX_SPEED) {
        const s = P.MAX_SPEED / speed;
        this.vx *= s;
        this.vy *= s;
      }

      this.x += this.vx * dt;
      this.y += this.vy * dt;

      // Keep kite softly inside visible sky arena
      if (this.x < bounds.left) {
        this.x = bounds.left;
        this.vx = Math.abs(this.vx) * P.BOUND_BOUNCE;
      } else if (this.x > bounds.right) {
        this.x = bounds.right;
        this.vx = -Math.abs(this.vx) * P.BOUND_BOUNCE;
      }
      if (this.y < bounds.top) {
        this.y = bounds.top;
        this.vy = Math.abs(this.vy) * P.BOUND_BOUNCE;
      } else if (this.y > bounds.bottom) {
        this.y = bounds.bottom;
        this.vy = -Math.abs(this.vy) * P.BOUND_BOUNCE;
      }

      // Compute kite tilt smoothly from steering velocity & wind
      const targetTilt = clamp(this.vx * 0.002 + wind.vx * 0.14, -0.58, 0.58);
      this.tilt = lerp(this.tilt, targetTilt, 1 - Math.exp(-9 * dt));

      /* ----- String Tension Calculation ----- */
      let dTension = 0;

      // 1. Sudden steering / sharp direction reversal
      const prevMag = Math.hypot(this.prevInputX, this.prevInputY);
      if (!this.isSlack && inputMag > 0.35) {
        if (prevMag > 0.35) {
          const dot = (ix * this.prevInputX + iy * this.prevInputY) / (inputMag * prevMag);
          if (dot < P.TURN_SPIKE_THRESHOLD) {
            const sharpness = clamp((P.TURN_SPIKE_THRESHOLD - dot) / (P.TURN_SPIKE_THRESHOLD + 1), 0, 1);
            dTension += sharpness * P.TURN_SPIKE_RATE * (0.75 + wind.power * 0.85);
            if (dot < -0.45 && this.twangCooldown <= 0) {
              this.tension += P.TURN_JERK_INSTANT * (0.7 + wind.power * 0.65);
              this.twangCooldown = 0.36;
              if (onTwang) onTwang(0.75);
            }
          }
        }

        // 2. Pulling directly against strong wind
        const windMag = Math.hypot(wind.vx, wind.vy);
        if (windMag > 0.25) {
          const windAlign = (ix * wind.vx + iy * wind.vy) / (inputMag * windMag);
          if (windAlign < -0.2) {
            dTension += Math.abs(windAlign) * windMag * P.HEADWIND_RATE;
          } else if (windAlign > 0.45) {
            dTension -= windAlign * P.TAILWIND_COOL_RATE;
          }
        }
      }

      // 3. Strong wind gust ambient strain
      if (wind.power > 0.56 && !this.isSlack) {
        dTension += (wind.power - 0.56) * P.GUST_PRESSURE_RATE * 1.45;
      }

      // 4. Outer line stretch strain
      const distFromAnchor = Math.hypot(this.x - anchor.x, this.y - anchor.y);
      const maxReach = Math.hypot(
        Math.max(Math.abs(bounds.left - anchor.x), Math.abs(bounds.right - anchor.x)),
        Math.max(120, anchor.y - bounds.top)
      );
      const stretch = clamp(distFromAnchor / Math.max(1, maxReach), 0, 1);
      if (stretch > P.STRETCH_THRESHOLD && !this.isSlack) {
        dTension += (stretch - P.STRETCH_THRESHOLD) * P.STRETCH_RATE;
      }

      // 5. Wind squall zone strain
      if (inSquall && !this.isSlack) {
        dTension += P.SQUALL_TENSION_RATE;
      }

      // 6. Natural relief vs active slack release
      if (this.isSlack) {
        dTension -= P.SLACK_COOL_RATE;
      } else {
        const calmBonus = inputMag < 0.2 ? 1.25 : 0.72;
        const windPenalty = 1 - wind.power * 0.42;
        dTension -= P.NATURAL_COOL_RATE * calmBonus * windPenalty;
      }

      // Diya calm shield halves tension spikes!
      if (this.shieldTimer > 0 && dTension > 0) {
        dTension *= 0.42;
      }

      this.tension = clamp(this.tension + dTension * dt, 0, P.TENSION_SNAP);

      // Update smoothed previous input direction (slightly slower so snappy taps register clearly!)
      const inputBlend = 1 - Math.exp(-4.8 * dt);
      this.prevInputX = lerp(this.prevInputX, ix, inputBlend);
      this.prevInputY = lerp(this.prevInputY, iy, inputBlend);

      // Snap grace period at 100% tension
      let snappedNow = false;
      if (this.tension >= 99.5) {
        this.snapGrace += dt;
        if (this.snapGrace >= P.SNAP_GRACE_SECONDS) {
          this.triggerSnap(wind, anchor.x, anchor.y);
          snappedNow = true;
        }
      } else {
        this.snapGrace = Math.max(0, this.snapGrace - dt * 1.8);
      }

      this._updateRibbons(dt, wind);
      return { snappedNow, finishedSnap: false };
    }

    _updateRibbons(dt, wind) {
      const cos = Math.cos(this.tilt);
      const sin = Math.sin(this.tilt);
      const toWorld = (lx, ly) => ({
        x: this.x + lx * cos - ly * sin,
        y: this.y + lx * sin + ly * cos
      });

      this._solveChain(this.tail, toWorld(0, 29), 7.5, dt, wind, 1.0);
      this._solveChain(this.ribbonLeft, toWorld(-24, 2), 6.2, dt, wind, 0.85);
      this._solveChain(this.ribbonRight, toWorld(24, 2), 6.2, dt, wind, 0.85);
    }

    _solveChain(chain, anchorPt, segLen, dt, wind, flutterScale) {
      chain[0].x = anchorPt.x;
      chain[0].y = anchorPt.y;
      const windDriftX = wind.vx * 115 * dt;
      const windDriftY = (wind.vy * 55 + 95) * dt;
      for (let i = 1; i < chain.length; i++) {
        const prev = chain[i - 1];
        const cur = chain[i];
        const wave = Math.sin(this.flutterPhase - i * 0.72) * (1.2 + wind.power * 2.2) * flutterScale;
        cur.x += windDriftX + wave;
        cur.y += windDriftY;
        const dx = cur.x - prev.x;
        const dy = cur.y - prev.y;
        const dist = Math.hypot(dx, dy) || 0.001;
        cur.x = prev.x + (dx / dist) * segLen;
        cur.y = prev.y + (dy / dist) * segLen;
      }
    }
  }

  /* ------------------------------------------------------------------------
     Bunting Obstacle Builder (Fair horizontal garland arcs with clear gaps)
     ------------------------------------------------------------------------ */
  function createBuntings(bounds, count) {
    const buntings = [];
    if (!count || count <= 0) return buntings;
    const width = bounds.right - bounds.left;
    const lowY = bounds.bottom - 18;
    const span = Math.min(200, width * 0.28);

    if (count >= 1) {
      buntings.push({
        x1: bounds.left + 8,
        y1: lowY - 38,
        x2: bounds.left + 8 + span,
        y2: lowY - 8,
        sag: 30,
        phase: rand(0, Math.PI * 2),
        radius: 13
      });
    }
    if (count >= 2) {
      buntings.push({
        x1: bounds.right - 8 - span,
        y1: lowY - 8,
        x2: bounds.right - 8,
        y2: lowY - 38,
        sag: 30,
        phase: rand(0, Math.PI * 2),
        radius: 13
      });
    }
    return buntings;
  }

  function getBuntingPoint(b, t, time) {
    const sway = Math.sin(time * 2.0 + b.phase) * 7 * Math.sin(t * Math.PI);
    const x = lerp(b.x1, b.x2, t);
    const y = lerp(b.y1, b.y2, t) + Math.sin(t * Math.PI) * (b.sag + sway * 0.6);
    return { x, y };
  }

  /* ------------------------------------------------------------------------
     Background Clouds & Petals
     ------------------------------------------------------------------------ */
  function createClouds(worldW, worldH) {
    const clouds = [];
    for (let i = 0; i < 8; i++) {
      clouds.push({
        x: rand(-60, worldW + 60),
        y: rand(42, Math.min(worldH * 0.45, 320)),
        scale: rand(0.65, 1.38),
        speedMul: rand(0.45, 1.05),
        puffs: Math.floor(rand(3, 5))
      });
    }
    return clouds;
  }

  function createPetals(worldW, worldH) {
    const petals = [];
    const colors = ['#ff9914', '#ffb703', '#ff5e78', '#fff4cc', '#ffd166', '#f4a261'];
    for (let i = 0; i < 22; i++) {
      petals.push({
        x: rand(0, worldW),
        y: rand(0, worldH),
        size: rand(3.5, 6.2),
        rot: rand(0, Math.PI * 2),
        rotSpeed: rand(-3.5, 3.5),
        speedMul: rand(0.6, 1.35),
        drift: rand(-18, 28),
        color: colors[i % colors.length],
        alpha: rand(0.45, 0.85)
      });
    }
    return petals;
  }

  /* ------------------------------------------------------------------------
     Distant Background Kites (Purely decorative, low-contrast depth)
     ------------------------------------------------------------------------ */
  function createAmbientKites(worldW, groundY) {
    const palettes = [
      ['#e05a6d', '#ffd166'],
      ['#3fa7b8', '#fff0b3'],
      ['#d9822b', '#ff9aa2'],
      ['#8b6ab8', '#ffd166'],
      ['#3ca374', '#ffdf85']
    ];
    const list = [];
    for (let i = 0; i < 7; i++) {
      const p = palettes[i % palettes.length];
      list.push({
        rx: (i + 0.5) / 7 + rand(-0.04, 0.04),
        y: rand(65, Math.max(150, groundY - 190)),
        size: rand(7.5, 13.5),
        speed: rand(8, 18) * (i % 2 === 0 ? 1 : -1),
        phase: rand(0, Math.PI * 2),
        colorA: p[0],
        colorB: p[1],
        alpha: rand(0.32, 0.52),
        x: ((i + 0.5) / 7) * worldW
      });
    }
    return list;
  }

  /* ------------------------------------------------------------------------
     Decorative Muggu Rings (For Mission: Muggu Master)
     ------------------------------------------------------------------------ */
  function createMugguRing(bounds, existing) {
    const padX = Math.min(82, (bounds.right - bounds.left) * 0.16);
    const padY = 48;
    let x = rand(bounds.left + padX, bounds.right - padX);
    let y = rand(bounds.top + padY, bounds.bottom - padY);
    for (let attempt = 0; attempt < 8; attempt++) {
      const tooClose = existing && existing.some(r => Math.hypot(r.x - x, r.y - y) < 120);
      if (!tooClose) break;
      x = rand(bounds.left + padX, bounds.right - padX);
      y = rand(bounds.top + padY, bounds.bottom - padY);
    }
    return {
      x,
      y,
      radius: 34,
      phase: rand(0, Math.PI * 2)
    };
  }

  /* ------------------------------------------------------------------------
     Bonus Mission Manager (Optional, one active at a time, rewarded once)
     ------------------------------------------------------------------------ */
  class MissionManager {
    constructor() {
      this.reset();
    }

    reset() {
      this.active = null;
      this.progress = 0;
      this.timeLeft = 0;
      this.completedIds = new Set();
      this.completedList = [];
      this.seenTokenTypes = new Set();
      this.squallActive = false;
      this.squallFailed = false;
      this.totalBonusPoints = 0;
    }

    ensureActive(stageNum) {
      if (this.active) return this.active;
      const defs = Sky.MISSIONS || [];
      // Prefer Wind Survivor immediately once Stage 3+ starts if not yet completed
      let next = null;
      if (stageNum >= 3) {
        next = defs.find(m => m.id === 'wind_survivor' && !this.completedIds.has(m.id));
      }
      if (!next) {
        next = defs.find(m => !this.completedIds.has(m.id) && (m.minStage || 1) <= stageNum);
      }
      if (!next) return null;

      this.active = next;
      this.progress = 0;
      this.timeLeft = next.timeLimit || 0;
      this.squallActive = false;
      this.squallFailed = false;
      // Sky Explorer reflects distinct types already gathered in this run
      if (next.id === 'sky_explorer') {
        this.progress = Math.min(next.target, this.seenTokenTypes.size);
      }
      return this.active;
    }

    allDone() {
      const total = (Sky.MISSIONS || []).length;
      return total > 0 && this.completedIds.size >= total;
    }

    _completeActive() {
      const m = this.active;
      if (!m || this.completedIds.has(m.id)) return null;
      this.completedIds.add(m.id);
      const entry = {
        id: m.id,
        title: m.title,
        rewardPoints: m.rewardPoints,
        rewardLabel: m.rewardLabel
      };
      this.completedList.push(entry);
      this.totalBonusPoints += m.rewardPoints;
      this.active = null;
      this.progress = 0;
      this.timeLeft = 0;
      this.squallActive = false;
      this.squallFailed = false;
      return m;
    }

    onTokenCollected(tokenId) {
      this.seenTokenTypes.add(tokenId);
      if (!this.active) return null;

      if (this.active.id === 'sweet_collector' && tokenId === 'laddu') {
        this.progress += 1;
        if (this.progress >= this.active.target) return this._completeActive();
      } else if (this.active.id === 'sky_explorer') {
        this.progress = Math.min(this.active.target, this.seenTokenTypes.size);
        if (this.progress >= this.active.target) return this._completeActive();
      }
      return null;
    }

    onRingPassed() {
      if (!this.active || this.active.id !== 'muggu_master') return null;
      this.progress += 1;
      if (this.progress >= this.active.target) return this._completeActive();
      return null;
    }

    onLifeLost(reason) {
      if (!this.active) return false;
      if (this.active.id === 'muggu_master' && this.progress > 0) {
        this.progress = 0;
        return 'Muggu Ring streak reset!';
      }
      if (this.active.id === 'wind_survivor' && reason === 'snap' && this.squallActive) {
        this.squallFailed = true;
      }
      return false;
    }

    onSquallState(isSquallActiveNow) {
      if (!this.active || this.active.id !== 'wind_survivor') return null;
      if (isSquallActiveNow && !this.squallActive) {
        this.squallActive = true;
        this.squallFailed = false;
      } else if (!isSquallActiveNow && this.squallActive) {
        this.squallActive = false;
        if (!this.squallFailed) {
          this.progress = 1;
          return this._completeActive();
        }
        this.squallFailed = false;
      }
      return null;
    }

    onStageCleared(lives, tension) {
      if (!this.active || this.active.id !== 'festival_champion') return null;
      if (lives >= 2 && tension < 65) {
        this.progress = 1;
        return this._completeActive();
      }
      return null;
    }

    update(dt, stageNum, tension, snapped) {
      // Auto-check Sky Explorer if already satisfied on activation
      this.ensureActive(stageNum);
      if (!this.active) return null;

      if (this.active.id === 'sky_explorer' && this.progress >= this.active.target) {
        return this._completeActive();
      }

      if (this.active.id === 'sweet_collector' && this.active.timeLimit) {
        this.timeLeft -= dt;
        if (this.timeLeft <= 0) {
          // Gracefully restart mission timer & signal a single non-spammy reset notice
          this.timeLeft = this.active.timeLimit;
          this.progress = 0;
          return { resetNotice: 'Sweet Collector reset — try again!' };
        }
      }

      if (this.active.id === 'master_flyer') {
        if (!snapped && tension < (this.active.tensionCap || 55)) {
          this.progress = Math.min(this.active.target, this.progress + dt);
          if (this.progress >= this.active.target) return this._completeActive();
        } else {
          // Gentle decay instead of harsh instant wipe keeps tension play rewarding
          this.progress = Math.max(0, this.progress - dt * 1.4);
        }
      }

      return null;
    }
  }

  Sky.entities = {
    WindSystem,
    PlayerKite,
    MissionManager,
    createBuntings,
    getBuntingPoint,
    createClouds,
    createPetals,
    createAmbientKites,
    createMugguRing
  };
})(window);
