/* ==========================================================================
   Sankranti Skykeeper — Animated Opening Story Cinematic
   "The Festival Awakens" (14s original Canvas 2D sequence, zero assets).
   Scenes:
     1. 0.0–3.4s  A Beautiful Festival Morning (sunrise, village, muggu, birds)
     2. 3.4–6.6s  The Special Kite (rooftop flyer, wind gust, kite release)
     3. 6.6–10.2s The Sky Comes Alive (rising kite camera, panorama, kites)
     4. 10.2–14s  Title Reveal (SANKRANTI SKYKEEPER — KEEP THE FESTIVAL FLYING!)
   ========================================================================== */
(function (root) {
  'use strict';

  const Sky = (root.Skykeeper = root.Skykeeper || {});

  const DURATION_FULL = 14.0;
  const DURATION_REDUCED = 4.6;

  function clamp(v, min, max) { return v < min ? min : v > max ? max : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smoothstep(a, b, x) {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function easeOutCubic(t) { return 1 - Math.pow(1 - clamp(t, 0, 1), 3); }
  function easeOutBack(t) {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    const x = clamp(t, 0, 1);
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  }
  function mixRgb(a, b, t) {
    const k = clamp(t, 0, 1);
    return `rgb(${Math.round(lerp(a[0], b[0], k))},${Math.round(lerp(a[1], b[1], k))},${Math.round(lerp(a[2], b[2], k))})`;
  }

  function drawRoundRect(ctx, x, y, w, h, r) {
    if (typeof ctx.roundRect === 'function') {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      return;
    }
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  class StoryIntro {
    constructor(opts) {
      this.overlay = opts.overlay;
      this.canvas = opts.canvas;
      this.skipBtn = opts.skipBtn;
      this.captionEl = opts.captionEl;
      this.onFinish = opts.onFinish || function () {};
      this.ctx = this.canvas ? this.canvas.getContext('2d') : null;

      this.active = false;
      this.rafId = 0;
      this.lastTs = 0;
      this.elapsed = 0;
      this.duration = DURATION_FULL;
      this.reducedMotion = false;
      this.viewW = 1280;
      this.viewH = 720;

      this._gustCuePlayed = false;
      this._titleCuePlayed = false;
      this._lastCaption = '';
      this._resizeHandler = () => this._resize();
      this._keyHandler = (e) => {
        if (!this.active) return;
        if (e.code === 'Escape' || e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          this.stop(true);
        }
      };
      this._skipHandler = (e) => {
        if (e) e.stopPropagation();
        if (Sky.audio) {
          Sky.audio.unlock();
          Sky.audio.playClick();
        }
        this.stop(true);
      };
      this._unlockHandler = () => {
        if (!this.active || !Sky.audio) return;
        Sky.audio.unlock();
        if (!Sky.audio.musicPlaying) Sky.audio.playMusic('menu');
      };

      // Deterministic clouds, birds, background village kites & sparkle motes
      this.clouds = [
        { rx: 0.14, ry: 0.22, s: 1.05, spd: 0.011 },
        { rx: 0.44, ry: 0.15, s: 0.85, spd: 0.008 },
        { rx: 0.72, ry: 0.24, s: 1.2, spd: 0.013 },
        { rx: 0.9, ry: 0.17, s: 0.78, spd: 0.009 },
        { rx: 0.28, ry: 0.34, s: 0.72, spd: 0.015 }
      ];
      this.birds = [];
      for (let i = 0; i < 9; i++) {
        this.birds.push({
          rx: (i * 0.13 + 0.05) % 1.0,
          ry: 0.18 + (i % 4) * 0.065,
          spd: 0.036 + (i % 3) * 0.012,
          phase: i * 1.4,
          size: 0.7 + (i % 3) * 0.25
        });
      }
      const palette = ['#0fa3b1', '#ec4899', '#ff9914', '#8338ec', '#26a66b', '#fb5607', '#3a86ff', '#e03e52'];
      this.skyKites = [];
      for (let i = 0; i < 14; i++) {
        this.skyKites.push({
          rx: 0.06 + ((i * 0.173) % 0.88),
          baseRy: 0.2 + ((i * 0.29) % 0.5),
          delay: 0.15 + i * 0.18,
          scale: 0.42 + (i % 4) * 0.14,
          colorA: palette[i % palette.length],
          colorB: i % 2 === 0 ? '#ffd166' : '#fff3cf',
          phase: i * 0.95,
          drift: (i % 2 === 0 ? 1 : -1) * (0.008 + (i % 3) * 0.004)
        });
      }
      this.motes = [];
      for (let i = 0; i < 34; i++) {
        this.motes.push({
          rx: (i * 0.317) % 1,
          ry: (i * 0.541) % 1,
          r: 1.4 + (i % 4) * 0.95,
          spd: 0.025 + (i % 5) * 0.01,
          phase: i * 1.13
        });
      }
      this.houses = [
        { rx: -0.02, w: 0.12, h: 0.13, wall: '#f2e0c4', roof: '#c44f38', win: 2 },
        { rx: 0.09, w: 0.11, h: 0.16, wall: '#d3e5db', roof: '#b84b34', win: 2 },
        { rx: 0.19, w: 0.13, h: 0.12, wall: '#f5d0c0', roof: '#b53f2f', win: 3 },
        { rx: 0.31, w: 0.12, h: 0.15, wall: '#fceec7', roof: '#c95c3c', win: 2 },
        { rx: 0.42, w: 0.14, h: 0.17, wall: '#f3d8b8', roof: '#a93f31', win: 3 },
        { rx: 0.55, w: 0.12, h: 0.14, wall: '#cde3e2', roof: '#b64935', win: 2 },
        { rx: 0.66, w: 0.13, h: 0.16, wall: '#f6d5c4', roof: '#c35136', win: 2 },
        { rx: 0.78, w: 0.12, h: 0.13, wall: '#efe2c3', roof: '#b44332', win: 2 },
        { rx: 0.89, w: 0.13, h: 0.15, wall: '#d7e6d6', roof: '#bc4d36', win: 2 }
      ];
    }

    play() {
      if (!this.overlay || !this.canvas || !this.ctx) {
        this.onFinish(false);
        return;
      }
      // Guarantee only one cinematic animation loop ever runs
      this._cancelLoop();
      this._detachListeners();

      this.active = true;
      this.elapsed = 0;
      this._gustCuePlayed = false;
      this._titleCuePlayed = false;
      this._lastCaption = '';
      this.reducedMotion = Boolean(
        (root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches) ||
        (Sky.Storage && Sky.Storage.getSettings && Sky.Storage.getSettings().reducedEffects)
      );
      this.duration = this.reducedMotion ? DURATION_REDUCED : DURATION_FULL;

      this.overlay.classList.remove('hidden');
      this.overlay.style.opacity = '1';
      this._setCaption('');
      this._resize();

      root.addEventListener('resize', this._resizeHandler);
      root.addEventListener('keydown', this._keyHandler);
      this.overlay.addEventListener('pointerdown', this._unlockHandler, { passive: true });
      if (this.skipBtn) this.skipBtn.addEventListener('click', this._skipHandler);

      if (Sky.audio) {
        Sky.audio.playMusic('menu');
        Sky.audio.updateAmbience(true, 0.25, 0);
      }

      this.lastTs = performance.now();
      this._render(0);
      this.rafId = requestAnimationFrame((ts) => this._tick(ts));
    }

    stop(skipped) {
      if (!this.active) return;
      this.active = false;
      this._cancelLoop();
      this._detachListeners();
      this._setCaption('');
      if (this.overlay) {
        this.overlay.classList.add('hidden');
        this.overlay.style.opacity = '1';
      }
      if (Sky.audio) {
        Sky.audio.updateAmbience(false, 0, 0);
      }
      this.onFinish(Boolean(skipped));
    }

    _cancelLoop() {
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
    }

    _detachListeners() {
      root.removeEventListener('resize', this._resizeHandler);
      root.removeEventListener('keydown', this._keyHandler);
      if (this.overlay) this.overlay.removeEventListener('pointerdown', this._unlockHandler);
      if (this.skipBtn) this.skipBtn.removeEventListener('click', this._skipHandler);
    }

    _resize() {
      if (!this.canvas || !this.ctx) return;
      this.viewW = Math.max(300, root.innerWidth || 1280);
      this.viewH = Math.max(300, root.innerHeight || 720);
      const dpr = Math.min(root.devicePixelRatio || 1, 2);
      this.canvas.width = Math.round(this.viewW * dpr);
      this.canvas.height = Math.round(this.viewH * dpr);
      this.canvas.style.width = `${this.viewW}px`;
      this.canvas.style.height = `${this.viewH}px`;
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    _setCaption(text) {
      if (!this.captionEl || this._lastCaption === text) return;
      this._lastCaption = text;
      this.captionEl.textContent = text;
      this.captionEl.classList.toggle('visible', Boolean(text));
    }

    _tick(ts) {
      if (!this.active) return;
      const rawDt = (ts - this.lastTs) / 1000;
      this.lastTs = ts;
      const dt = clamp(Number.isFinite(rawDt) ? rawDt : 0.016, 0.001, 0.05);
      this.elapsed += dt;

      if (!this.reducedMotion) {
        if (!this._gustCuePlayed && this.elapsed >= 4.9 && Sky.audio) {
          this._gustCuePlayed = true;
          Sky.audio.playGustAlert();
          Sky.audio.updateAmbience(true, 0.62, 0);
        }
        if (!this._titleCuePlayed && this.elapsed >= 10.35 && Sky.audio) {
          this._titleCuePlayed = true;
          Sky.audio.playGrandCelebration();
          Sky.audio.updateAmbience(true, 0.3, 0);
        }
      } else if (!this._titleCuePlayed && this.elapsed >= 0.4 && Sky.audio) {
        this._titleCuePlayed = true;
        Sky.audio.playStageClear();
      }

      this._render(this.elapsed);

      if (this.elapsed >= this.duration) {
        this.stop(false);
        return;
      }
      this.rafId = requestAnimationFrame((nextTs) => this._tick(nextTs));
    }

    _render(t) {
      const ctx = this.ctx;
      const W = this.viewW;
      const H = this.viewH;
      if (!ctx) return;

      // Gentle opacity fade-out in final 0.7s directly into the Main Menu
      if (this.overlay) {
        const fadeOutStart = this.duration - 0.65;
        if (t > fadeOutStart) {
          this.overlay.style.opacity = String(clamp(1 - (t - fadeOutStart) / 0.65, 0, 1));
        } else {
          this.overlay.style.opacity = '1';
        }
      }

      if (this.reducedMotion) {
        this._renderReducedMotion(ctx, W, H, t);
        return;
      }

      // Compute scene weights with silky cross-fades
      if (t < 3.4) {
        this._renderScene1Morning(ctx, W, H, t);
        this._setCaption(t > 0.35 && t < 3.1 ? 'Makar Sankranti dawns over the village' : '');
      } else if (t < 6.6) {
        if (t < 3.95) {
          const blend = smoothstep(3.4, 3.95, t);
          this._renderScene1Morning(ctx, W, H, t);
          ctx.save();
          ctx.globalAlpha = blend;
          this._renderScene2Rooftop(ctx, W, H, t);
          ctx.restore();
        } else {
          this._renderScene2Rooftop(ctx, W, H, t);
        }
        this._setCaption(t > 4.0 && t < 6.35 ? 'A warm breeze awaits its special kite' : '');
      } else if (t < 10.2) {
        if (t < 7.15) {
          const blend = smoothstep(6.6, 7.15, t);
          this._renderScene2Rooftop(ctx, W, H, t);
          ctx.save();
          ctx.globalAlpha = blend;
          this._renderScene3SkyAlive(ctx, W, H, t);
          ctx.restore();
        } else {
          this._renderScene3SkyAlive(ctx, W, H, t);
        }
        this._setCaption(t > 7.2 && t < 9.95 ? 'Higher into the sunlit harvest sky' : '');
      } else {
        if (t < 10.8) {
          const blend = smoothstep(10.2, 10.8, t);
          this._renderScene3SkyAlive(ctx, W, H, t);
          ctx.save();
          ctx.globalAlpha = blend;
          this._renderScene4Title(ctx, W, H, t);
          ctx.restore();
        } else {
          this._renderScene4Title(ctx, W, H, t);
        }
        this._setCaption('');
      }
    }

    _renderReducedMotion(ctx, W, H, t) {
      this._drawSky(ctx, W, H, 0.88);
      this._drawSun(ctx, W * 0.72, H * 0.34, Math.min(W, H) * 0.085, 0.9);
      this._drawClouds(ctx, W, H, 0.5, 0.85);
      this._drawVillageBand(ctx, W, H, H * 0.78, 0, 1);
      this._drawTitleLockup(ctx, W, H, smoothstep(0.15, 0.9, t), t);
      this._setCaption('');
    }

    /* ---------------- SCENE 1: A Beautiful Festival Morning (0–3.4s) ---------------- */
    _renderScene1Morning(ctx, W, H, t) {
      const p = clamp(t / 3.4, 0, 1);
      const unit = Math.min(W, H);
      this._drawSky(ctx, W, H, p * 0.72);

      // Slowly rising golden sun behind distant Andhra hills
      const sunX = W * lerp(0.68, 0.62, p);
      const sunY = H * lerp(0.76, 0.44, easeOutCubic(p));
      this._drawSun(ctx, sunX, sunY, unit * 0.095, 0.35 + p * 0.65);

      // Subtle slow cinematic camera pan + gentle zoom
      const camZoom = lerp(1.0, 1.07, p);
      const camPanX = lerp(-W * 0.03, W * 0.03, p);
      ctx.save();
      ctx.translate(W * 0.5, H * 0.62);
      ctx.scale(camZoom, camZoom);
      ctx.translate(-W * 0.5 + camPanX, -H * 0.62);

      this._drawClouds(ctx, W, H, t, 0.75 + p * 0.25);
      this._drawBirds(ctx, W, H, t, 0.85, 5);
      this._drawVillageBand(ctx, W, H, H * 0.77, camPanX * 0.4, 1);
      this._drawMuggu(ctx, W * 0.5, H * 0.84, Math.max(34, Math.min(68, unit * 0.12)), t * 0.15);

      // Peaceful floating marigold petals
      this._drawMotes(ctx, W, H, t, 0.45, 16);
      ctx.restore();
    }

    /* ---------------- SCENE 2: The Special Kite (3.4–6.6s) ---------------- */
    _renderScene2Rooftop(ctx, W, H, t) {
      const local = clamp((t - 3.4) / 3.2, 0, 1);
      const unit = Math.min(W, H);
      const isPortrait = H > W;
      this._drawSky(ctx, W, H, 0.78 + local * 0.14);
      this._drawSun(ctx, W * 0.78, H * 0.3, unit * 0.09, 1);
      this._drawClouds(ctx, W, H, t, 0.92);

      // Subtle warm rooftop camera push-in
      const terraceY = H * (isPortrait ? 0.72 : 0.76);
      this._drawHills(ctx, W, terraceY - H * 0.08, '#7575a3', 0.42);
      this._drawGopuram(ctx, W * 0.18, terraceY - H * 0.06, unit * 0.14, 0.68);
      this._drawPalm(ctx, W * 0.88, terraceY - H * 0.02, unit * 0.21, t);

      // Terracotta rooftop parapet & festival garland
      ctx.fillStyle = '#cf6d4d';
      ctx.fillRect(0, terraceY, W, H - terraceY);
      ctx.fillStyle = '#e7956d';
      ctx.fillRect(0, terraceY, W, 14);
      ctx.fillStyle = '#9a432d';
      ctx.fillRect(0, terraceY + 14, W, 5);
      // Sugarcane pair + toran accent on terrace edge
      this._drawSugarcane(ctx, W * (isPortrait ? 0.18 : 0.22), terraceY + 6, unit * 0.17);
      this._drawToranRow(ctx, 0, W, terraceY + 19);

      // Kite release timing inside Scene 2
      const gustP = smoothstep(0.42, 0.78, local);
      const releaseP = smoothstep(0.66, 1.0, local);

      // Young kite flyer (consistent peacock-teal kurta, ivory dhoti, red firki)
      const flyerX = W * (isPortrait ? 0.46 : 0.42);
      const flyerY = terraceY + 4;
      const charScale = clamp(unit / 420, 0.78, 1.55);
      const armLift = lerp(0.15, -1.15, releaseP) - Math.sin(gustP * Math.PI) * 0.35;
      this._drawFlyer(ctx, flyerX, flyerY, charScale, armLift, gustP > 0.15);

      // Hero Surya Gold kite position: held -> tugs in gust -> leaps skyward!
      const holdX = flyerX + 46 * charScale;
      const holdY = flyerY - 92 * charScale + Math.sin(t * 4) * 5;
      const riseX = flyerX + 46 * charScale + W * 0.18 * releaseP + Math.sin(t * 6) * 8 * gustP;
      const riseY = holdY - H * 0.44 * easeOutCubic(releaseP);
      const kiteX = releaseP > 0 ? riseX : holdX + Math.sin(t * 8) * 6 * gustP;
      const kiteY = releaseP > 0 ? riseY : holdY - 12 * gustP;
      const kiteRot = lerp(-0.18, 0.28, gustP) + Math.sin(t * 5) * 0.08;
      const kiteSize = clamp(unit * 0.085, 28, 52) * lerp(1, 0.88, releaseP);

      // Flowing thread from firki spool to kite
      const spoolX = flyerX - 24 * charScale;
      const spoolY = flyerY - 46 * charScale;
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 251, 232, 0.94)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(spoolX, spoolY);
      const ctrlX = lerp(spoolX, kiteX, 0.48) - (18 - 32 * gustP);
      const ctrlY = lerp(spoolY, kiteY, 0.56) + (26 - 38 * releaseP);
      ctx.quadraticCurveTo(ctrlX, ctrlY, kiteX, kiteY);
      ctx.stroke();
      ctx.restore();

      this._drawHeroKite(ctx, kiteX, kiteY, kiteSize, kiteRot, t, gustP > 0.2 ? 1.4 : 0.85);

      // Sweeping wind gust ribbons + swirling golden petals!
      if (gustP > 0.02) {
        this._drawWindRibbons(ctx, W, H, t, gustP);
        this._drawMotes(ctx, W, H, t * 1.8, gustP * 0.9, 24);
      }
    }

    /* ---------------- SCENE 3: The Sky Comes Alive (6.6–10.2s) ---------------- */
    _renderScene3SkyAlive(ctx, W, H, t) {
      const local = clamp((t - 6.6) / 3.6, 0, 1);
      const unit = Math.min(W, H);
      this._drawSky(ctx, W, H, 0.94 + local * 0.06);
      this._drawSun(ctx, W * lerp(0.76, 0.68, local), H * lerp(0.28, 0.22, local), unit * 0.095, 1);

      // Camera ascends smoothly: village drops into wide festival panorama
      const horizonY = H * lerp(0.76, 0.94, easeOutCubic(local));
      this._drawClouds(ctx, W, H, t * 1.25, 1);
      this._drawVillageBand(ctx, W, H, horizonY, -W * 0.05 * local, lerp(1, 0.56, local));

      // Other colourful festival kites gradually appear across the sky!
      this._drawSkyKites(ctx, W, H, t, local);
      this._drawBirds(ctx, W, H, t * 1.2, 0.95, 8);
      this._drawWindRibbons(ctx, W, H, t, 0.52);

      // Hero Surya kite soaring dramatically upward in smooth arc
      const kx = W * lerp(0.32, 0.58, easeOutCubic(local)) + Math.sin(t * 2.8) * 18;
      const ky = H * lerp(0.68, 0.28, easeOutCubic(local)) + Math.cos(t * 2.2) * 10;
      const kSize = clamp(unit * 0.095, 30, 58) * lerp(1.05, 0.85, local);
      const kRot = 0.22 + Math.sin(t * 3.1) * 0.14;

      // Luminous curved manja reaching down to the festival village
      const ax = W * 0.48;
      const ay = horizonY + 12;
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 250, 232, 0.82)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.bezierCurveTo(ax + 12, lerp(ay, ky, 0.4), kx - 48, lerp(ay, ky, 0.72), kx, ky);
      ctx.stroke();
      ctx.restore();

      this._drawHeroKite(ctx, kx, ky, kSize, kRot, t, 1.5);
      this._drawMotes(ctx, W, H, t * 1.4, 0.72, 26);
    }

    /* ---------------- SCENE 4: Title Reveal (10.2–14.0s) ---------------- */
    _renderScene4Title(ctx, W, H, t) {
      const local = clamp((t - 10.2) / 3.8, 0, 1);
      const unit = Math.min(W, H);
      this._drawSky(ctx, W, H, 1);

      // Radiant sunbeams centered softly behind title
      const cx = W * 0.5;
      const cy = H * 0.42;
      this._drawSun(ctx, cx, cy, unit * 0.14, 0.92);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(t * 0.07);
      const rayCount = 12;
      for (let i = 0; i < rayCount; i++) {
        const a = (i / rayCount) * Math.PI * 2;
        ctx.fillStyle = 'rgba(255, 244, 198, 0.09)';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, Math.max(W, H) * 0.75, a, a + 0.15);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      this._drawClouds(ctx, W, H, t * 0.95, 0.95);
      this._drawVillageBand(ctx, W, H, H * 0.92, -W * 0.04, 0.58);
      this._drawSkyKites(ctx, W, H, t, 1);
      this._drawBirds(ctx, W, H, t, 0.7, 6);

      // Hero Surya kite gracefully framing top-right corner
      const hx = W * (W > H ? 0.79 : 0.76) + Math.sin(t * 1.9) * 14;
      const hy = H * (W > H ? 0.25 : 0.22) + Math.cos(t * 2.3) * 10;
      this._drawHeroKite(ctx, hx, hy, clamp(unit * 0.082, 26, 50), 0.18 + Math.sin(t * 2.6) * 0.1, t, 1.3);

      // Golden festival motes
      this._drawMotes(ctx, W, H, t * 1.25, 0.85, 34);

      this._drawTitleLockup(ctx, W, H, local, t);
    }

    _drawTitleLockup(ctx, W, H, local, t) {
      const enter = easeOutBack(clamp(local / 0.34, 0, 1));
      const tagAlpha = smoothstep(0.18, 0.44, local);
      const isShort = H < 420;
      const cx = W * 0.5;
      const cy = H * (isShort ? 0.46 : 0.45);

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Subtle warm atmospheric scrim behind text (keeps golden sun radiant)
      const scrimR = Math.min(W * 0.46, 360);
      const grad = ctx.createRadialGradient(cx, cy, 10, cx, cy, scrimR);
      grad.addColorStop(0, 'rgba(30, 34, 72, 0.24)');
      grad.addColorStop(1, 'rgba(30, 34, 72, 0)');
      ctx.fillStyle = grad;
      ctx.globalAlpha = smoothstep(0, 0.25, local);
      ctx.beginPath();
      ctx.arc(cx, cy, scrimR, 0, Math.PI * 2);
      ctx.fill();

      // Main Title
      const topFs = clamp(Math.min(W * 0.048, H * 0.068), 16, 30);
      const mainFs = clamp(Math.min(W * 0.105, H * 0.135), 26, 68);
      const teluguFs = clamp(topFs * 0.72, 12, 19);

      ctx.globalAlpha = smoothstep(0.0, 0.22, local);
      ctx.translate(cx, cy);
      ctx.scale(lerp(0.84, 1, enter), lerp(0.84, 1, enter));

      // Small Telugu festival greeting
      ctx.font = `900 ${teluguFs}px "Segoe UI", system-ui, sans-serif`;
      ctx.fillStyle = '#ffe599';
      ctx.shadowColor = 'rgba(20, 18, 48, 0.75)';
      ctx.shadowBlur = 10;
      ctx.fillText('మకర సంక్రాంతి', 0, -mainFs * 1.18);

      // SANKRANTI kicker
      ctx.font = `900 ${topFs}px "Trebuchet MS", "Segoe UI", system-ui, sans-serif`;
      ctx.fillStyle = '#ffd166';
      ctx.fillText('S A N K R A N T I', 0, -mainFs * 0.72);

      // SKYKEEPER bold hero wordmark
      ctx.font = `900 ${mainFs}px "Trebuchet MS", "Segoe UI", system-ui, sans-serif`;
      ctx.lineWidth = Math.max(3, mainFs * 0.09);
      ctx.strokeStyle = '#1a2142';
      ctx.lineJoin = 'round';
      ctx.shadowColor = 'rgba(18, 18, 46, 0.6)';
      ctx.shadowBlur = 22;
      ctx.strokeText('SKYKEEPER', 0, 0);
      const tGrad = ctx.createLinearGradient(0, -mainFs * 0.5, 0, mainFs * 0.5);
      tGrad.addColorStop(0, '#fffdf0');
      tGrad.addColorStop(0.55, '#ffd166');
      tGrad.addColorStop(1, '#ff9914');
      ctx.fillStyle = tGrad;
      ctx.fillText('SKYKEEPER', 0, 0);

      // Tagline
      ctx.globalAlpha = tagAlpha;
      const tagFs = clamp(Math.min(W * 0.036, H * 0.048), 11, 20);
      ctx.font = `800 ${tagFs}px "Trebuchet MS", "Segoe UI", system-ui, sans-serif`;
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(26, 33, 66, 0.85)';
      ctx.shadowBlur = 12;
      const tagY = mainFs * 0.82 + Math.sin(t * 2.2) * 1.5;
      ctx.strokeText('KEEP THE FESTIVAL FLYING!', 0, tagY);
      ctx.fillStyle = '#fff9e6';
      ctx.fillText('KEEP THE FESTIVAL FLYING!', 0, tagY);

      ctx.restore();
    }

    /* ---------------- Shared Original Art Helpers ---------------- */
    _drawSky(ctx, W, H, dayP) {
      const top = mixRgb([36, 46, 98], [52, 132, 214], dayP);
      const mid = mixRgb([138, 92, 128], [108, 182, 240], dayP);
      const low = mixRgb([238, 152, 98], [218, 240, 255], dayP);
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, top);
      g.addColorStop(0.55, mid);
      g.addColorStop(1, low);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }

    _drawSun(ctx, x, y, r, alpha) {
      ctx.save();
      ctx.globalAlpha = clamp(alpha, 0, 1);
      const glow = ctx.createRadialGradient(x, y, r * 0.3, x, y, r * 3.4);
      glow.addColorStop(0, 'rgba(255, 245, 195, 0.92)');
      glow.addColorStop(0.38, 'rgba(255, 206, 102, 0.38)');
      glow.addColorStop(1, 'rgba(255, 196, 61, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, r * 3.4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#fff4c2';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    _drawClouds(ctx, W, H, t, alpha) {
      ctx.save();
      ctx.globalAlpha = clamp(alpha, 0, 1);
      for (const c of this.clouds) {
        const cx = ((c.rx + t * c.spd) % 1.25 - 0.12) * W;
        const cy = c.ry * H;
        const s = c.s * clamp(Math.min(W, H) / 600, 0.65, 1.35);
        ctx.fillStyle = 'rgba(255, 251, 242, 0.9)';
        ctx.beginPath();
        ctx.arc(cx, cy, 24 * s, 0, Math.PI * 2);
        ctx.arc(cx + 22 * s, cy - 8 * s, 28 * s, 0, Math.PI * 2);
        ctx.arc(cx + 48 * s, cy, 22 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(232, 226, 220, 0.38)';
        ctx.beginPath();
        ctx.ellipse(cx + 22 * s, cy + 12 * s, 42 * s, 8 * s, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawHills(ctx, W, baseY, color, alpha) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, baseY + 140);
      ctx.quadraticCurveTo(W * 0.18, baseY - 58, W * 0.38, baseY - 8);
      ctx.quadraticCurveTo(W * 0.58, baseY - 68, W * 0.78, baseY - 14);
      ctx.quadraticCurveTo(W * 0.92, baseY - 48, W, baseY - 12);
      ctx.lineTo(W, baseY + 180);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    _drawGopuram(ctx, x, baseY, h, alpha) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#5c527a';
      const tiers = 5;
      for (let i = 0; i < tiers; i++) {
        const tw = h * (0.42 - i * 0.062);
        const th = h / tiers;
        ctx.fillRect(x - tw * 0.5, baseY - (i + 1) * th, tw, th + 1);
      }
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      ctx.arc(x, baseY - h - 3, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    _drawPalm(ctx, x, baseY, h, t) {
      ctx.save();
      const sway = Math.sin(t * 1.4 + x * 0.02) * 5;
      ctx.strokeStyle = '#6b4f3a';
      ctx.lineWidth = Math.max(4, h * 0.065);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, baseY);
      ctx.quadraticCurveTo(x - 10, baseY - h * 0.55, x + sway, baseY - h);
      ctx.stroke();

      const tx = x + sway;
      const ty = baseY - h;
      ctx.strokeStyle = '#2d6a4f';
      ctx.lineWidth = Math.max(3, h * 0.048);
      for (const a of [-2.6, -2.0, -1.2, -0.5, 0.25]) {
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.quadraticCurveTo(tx + Math.cos(a) * h * 0.28, ty + Math.sin(a) * h * 0.14 - 8, tx + Math.cos(a) * h * 0.48, ty + Math.sin(a) * h * 0.34 + 12);
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawVillageBand(ctx, W, H, groundY, panX, scaleMul) {
      const s = scaleMul || 1;
      this._drawHills(ctx, W, groundY - 26 * s, '#6d6b99', 0.45);
      this._drawGopuram(ctx, W * 0.22 + panX * 0.35, groundY - 20 * s, Math.min(W, H) * 0.14 * s, 0.72);
      this._drawPalm(ctx, W * 0.1 + panX * 0.5, groundY, Math.min(W, H) * 0.2 * s, this.elapsed);
      this._drawPalm(ctx, W * 0.87 + panX * 0.5, groundY, Math.min(W, H) * 0.19 * s, this.elapsed + 1);

      // Houses
      for (const h of this.houses) {
        const hx = h.rx * W + panX * 0.6;
        const hw = h.w * W;
        const hh = h.h * H * s;
        ctx.fillStyle = h.wall;
        ctx.fillRect(hx, groundY - hh, hw, hh + 2);
        // Slanted terracotta roof
        ctx.fillStyle = h.roof;
        ctx.beginPath();
        ctx.moveTo(hx - 4, groundY - hh);
        ctx.lineTo(hx + hw * 0.1, groundY - hh - 14 * s);
        ctx.lineTo(hx + hw * 0.9, groundY - hh - 14 * s);
        ctx.lineTo(hx + hw + 4, groundY - hh);
        ctx.closePath();
        ctx.fill();
        // Warm arched windows
        ctx.fillStyle = '#384166';
        for (let w = 0; w < h.win; w++) {
          const wx = hx + (hw / (h.win + 1)) * (w + 1) - 4 * s;
          ctx.fillRect(wx, groundY - hh * 0.62, 8 * s, 12 * s);
        }
      }

      // Ground courtyard
      const cg = ctx.createLinearGradient(0, groundY, 0, H);
      cg.addColorStop(0, '#c66441');
      cg.addColorStop(1, '#8c3b27');
      ctx.fillStyle = cg;
      ctx.fillRect(0, groundY, W, Math.max(0, H - groundY));
      this._drawToranRow(ctx, 0, W, groundY);
    }

    _drawToranRow(ctx, x0, x1, y) {
      ctx.save();
      const step = 20;
      for (let x = x0; x < x1 + step; x += step) {
        ctx.fillStyle = '#1e7e46';
        ctx.beginPath();
        ctx.moveTo(x - 6, y);
        ctx.lineTo(x + 6, y);
        ctx.lineTo(x, y + 7);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = (Math.floor(x / step) % 2 === 0) ? '#ff9914' : '#e03e52';
        ctx.beginPath();
        ctx.arc(x + step * 0.5, y + 2, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawMuggu(ctx, cx, cy, r, rot) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, 0.38);
      ctx.rotate(rot);
      ctx.strokeStyle = 'rgba(255, 252, 240, 0.9)';
      ctx.lineWidth = 2.6;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.save();
        ctx.rotate(a);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(r * 0.42, -r * 0.25, r, 0);
        ctx.quadraticCurveTo(r * 0.42, r * 0.25, 0, 0);
        ctx.stroke();
        ctx.restore();
      }
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e03e52';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.12, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    _drawSugarcane(ctx, x, y, h) {
      ctx.save();
      for (const tilt of [-0.14, 0.1]) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(tilt);
        ctx.fillStyle = '#2d8a4e';
        ctx.fillRect(-4, -h, 8, h);
        ctx.fillStyle = '#9be564';
        for (let yy = -h + 10; yy < 0; yy += 16) ctx.fillRect(-4, yy, 8, 2);
        ctx.restore();
      }
      ctx.restore();
    }

    _drawFlyer(ctx, x, y, s, armAngle, smilingBig) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(s, s);
      // Shadow
      ctx.fillStyle = 'rgba(40, 18, 12, 0.24)';
      ctx.beginPath();
      ctx.ellipse(0, 2, 24, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      // Ivory dhoti / legs
      ctx.fillStyle = '#fff8e8';
      ctx.strokeStyle = '#2a2235';
      ctx.lineWidth = 2;
      drawRoundRect(ctx, -14, -28, 28, 28, 6);
      ctx.fill();
      ctx.stroke();
      // Peacock-teal kurta
      ctx.fillStyle = '#0fa3b1';
      drawRoundRect(ctx, -16, -62, 32, 38, 8);
      ctx.fill();
      ctx.stroke();
      // Raising arm holding kite/string
      ctx.save();
      ctx.translate(14, -52);
      ctx.rotate(armAngle);
      ctx.strokeStyle = '#d9996c';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(28, -4);
      ctx.stroke();
      ctx.restore();
      // Left arm holding red/gold firki spool
      ctx.save();
      ctx.translate(-14, -50);
      ctx.strokeStyle = '#d9996c';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-14, 6);
      ctx.stroke();
      ctx.fillStyle = '#e03e52';
      ctx.strokeStyle = '#2a2235';
      ctx.lineWidth = 1.6;
      ctx.fillRect(-20, 0, 10, 14);
      ctx.strokeRect(-20, 0, 10, 14);
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(-22, 0, 14, 3);
      ctx.fillRect(-22, 11, 14, 3);
      ctx.restore();
      // Head
      ctx.fillStyle = '#e3a87d';
      ctx.beginPath();
      ctx.arc(0, -76, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Hair
      ctx.fillStyle = '#222138';
      ctx.beginPath();
      ctx.arc(0, -79, 15, Math.PI, Math.PI * 2);
      ctx.fill();
      // Eyes & cheerful smile
      ctx.fillStyle = '#1a2142';
      ctx.beginPath();
      ctx.arc(-5, -75, 1.8, 0, Math.PI * 2);
      ctx.arc(5, -75, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#6b2c1a';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, -71, smilingBig ? 5.2 : 3.8, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
      ctx.restore();
    }

    _drawHeroKite(ctx, x, y, size, rot, t, flutter) {
      const liv = (Sky.KITE_LIVERIES && Sky.KITE_LIVERIES.surya) || {
        topLeft: '#e03e52', topRight: '#ffb703', bottomLeft: '#ffb703', bottomRight: '#d62246', outline: '#2b1824'
      };
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);

      // Flowing twin ribbon tails
      ctx.lineWidth = Math.max(3, size * 0.11);
      ctx.lineCap = 'round';
      for (const side of [-1, 1]) {
        ctx.strokeStyle = side === -1 ? liv.topLeft : liv.topRight;
        ctx.beginPath();
        ctx.moveTo(side * size * 0.12, size * 0.92);
        const w1 = Math.sin(t * 7 + side) * size * 0.34 * flutter;
        const w2 = Math.cos(t * 6.2 + side) * size * 0.45 * flutter;
        ctx.bezierCurveTo(side * 6 + w1, size * 1.45, side * 4 - w2, size * 1.9, w1 * 0.9, size * 2.35);
        ctx.stroke();
      }

      // Bottom triangular tassel
      ctx.fillStyle = liv.bottomRight;
      ctx.strokeStyle = liv.outline;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, size * 0.85);
      ctx.lineTo(-size * 0.25, size * 1.24);
      ctx.lineTo(size * 0.25, size * 1.24);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 4 shaded diamond panels
      const panels = [
        [[0, -size], [0, 0], [-size * 0.86, 0], liv.topLeft],
        [[0, -size], [size * 0.86, 0], [0, 0], liv.topRight],
        [[-size * 0.86, 0], [0, 0], [0, size], liv.bottomLeft],
        [[0, 0], [size * 0.86, 0], [0, size], liv.bottomRight]
      ];
      for (const [p1, p2, p3, col] of panels) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.lineTo(p3[0], p3[1]);
        ctx.closePath();
        ctx.fill();
      }
      // Crisp outer border
      ctx.strokeStyle = liv.outline;
      ctx.lineWidth = 2.4;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -size);
      ctx.lineTo(size * 0.86, 0);
      ctx.lineTo(0, size);
      ctx.lineTo(-size * 0.86, 0);
      ctx.closePath();
      ctx.stroke();

      // Bamboo spine & bowed cross-spar
      ctx.strokeStyle = '#fff8e6';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -size);
      ctx.lineTo(0, size);
      ctx.moveTo(-size * 0.86, 0);
      ctx.quadraticCurveTo(0, -size * 0.34, size * 0.86, 0);
      ctx.stroke();
      ctx.fillStyle = '#fff8e6';
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.14, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    _drawSkyKites(ctx, W, H, t, progress) {
      for (const k of this.skyKites) {
        const appear = smoothstep(k.delay * 0.6, k.delay * 0.6 + 0.45, progress * 1.8 + 0.15);
        if (appear <= 0.02) continue;
        const x = ((k.rx + t * k.drift) % 1.12 + 1.12) % 1.12 * W - W * 0.06;
        const y = k.baseRy * H + Math.sin(t * 2.2 + k.phase) * 14 + (1 - appear) * H * 0.3;
        const s = clamp(Math.min(W, H) * 0.042, 12, 28) * k.scale;
        ctx.save();
        ctx.globalAlpha = appear * 0.92;
        ctx.translate(x, y);
        ctx.rotate(Math.sin(t * 2.5 + k.phase) * 0.25);
        ctx.strokeStyle = k.colorA;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, s);
        ctx.quadraticCurveTo(Math.sin(t * 6 + k.phase) * s, s * 1.8, 0, s * 2.6);
        ctx.stroke();
        ctx.fillStyle = k.colorA;
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.lineTo(s * 0.82, 0);
        ctx.lineTo(0, s);
        ctx.lineTo(-s * 0.82, 0);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = k.colorB;
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.lineTo(s * 0.82, 0);
        ctx.lineTo(0, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    _drawBirds(ctx, W, H, t, alpha, count) {
      ctx.save();
      ctx.strokeStyle = `rgba(38, 42, 74, ${0.72 * alpha})`;
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      for (let i = 0; i < Math.min(count, this.birds.length); i++) {
        const b = this.birds[i];
        const x = ((b.rx + t * b.spd) % 1.15 - 0.08) * W;
        const y = b.ry * H + Math.sin(t * 2.1 + b.phase) * 8;
        const flap = Math.sin(t * 7.5 + b.phase) * 5 * b.size;
        const span = 10 * b.size;
        ctx.beginPath();
        ctx.moveTo(x - span, y - flap);
        ctx.quadraticCurveTo(x - span * 0.4, y - span * 0.4, x, y);
        ctx.quadraticCurveTo(x + span * 0.4, y - span * 0.4, x + span, y - flap);
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawWindRibbons(ctx, W, H, t, alpha) {
      ctx.save();
      ctx.strokeStyle = `rgba(255, 248, 224, ${0.42 * alpha})`;
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      for (let i = 0; i < 6; i++) {
        const rx = ((t * (0.42 + i * 0.06) + i * 0.21) % 1.3 - 0.2) * W;
        const ry = H * (0.18 + i * 0.11);
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.quadraticCurveTo(rx + 60, ry - 10 + Math.sin(t * 4 + i) * 8, rx + 125, ry - 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawMotes(ctx, W, H, t, alpha, count) {
      ctx.save();
      for (let i = 0; i < Math.min(count, this.motes.length); i++) {
        const m = this.motes[i];
        const x = ((m.rx + t * m.spd * 0.7) % 1.05 - 0.02) * W;
        const y = ((m.ry - t * m.spd * 0.45) % 1.05 + 1.05) % 1.05 * H;
        const tw = 0.45 + 0.55 * Math.sin(t * 3.8 + m.phase);
        ctx.globalAlpha = alpha * tw;
        ctx.fillStyle = i % 3 === 0 ? '#ffd166' : i % 3 === 1 ? '#fff7d1' : '#ff9914';
        ctx.beginPath();
        ctx.arc(x, y, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  Sky.StoryIntro = StoryIntro;
})(window);
