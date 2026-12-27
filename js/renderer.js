/* ==========================================================================
   Sankranti Skykeeper — Premium 2.5D Stylized Canvas 2D Renderer
   Zero external assets. Features multi-layer parallax, 2.5D village depth,
   volumetric sunbeams, seamless shaded clouds, heroic 2.5D paper kite,
   Andhra Pradesh Sankranti courtyard, and smooth festive VFX.
   ========================================================================== */
(function (root) {
  'use strict';

  const Sky = (root.Skykeeper = root.Skykeeper || {});
  const { clamp, lerp } = Sky.math;

  function parseHex(color) {
    if (typeof color !== 'string') return [255, 255, 255];
    const trimmed = color.trim();
    if (trimmed.startsWith('rgb')) {
      const nums = trimmed.match(/[\d.]+/g);
      if (nums && nums.length >= 3) {
        return [
          clamp(Math.round(Number(nums[0])), 0, 255),
          clamp(Math.round(Number(nums[1])), 0, 255),
          clamp(Math.round(Number(nums[2])), 0, 255)
        ];
      }
      return [255, 255, 255];
    }
    const c = trimmed.replace('#', '');
    if (c.length === 3) {
      return [
        parseInt(c[0] + c[0], 16) || 0,
        parseInt(c[1] + c[1], 16) || 0,
        parseInt(c[2] + c[2], 16) || 0
      ];
    }
    return [
      parseInt(c.slice(0, 2), 16) || 0,
      parseInt(c.slice(2, 4), 16) || 0,
      parseInt(c.slice(4, 6), 16) || 0
    ];
  }

  function rgbStr(rgb, a) {
    return a === undefined
      ? `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`
      : `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})`;
  }

  function mixHex(a, b, t) {
    const ca = parseHex(a);
    const cb = parseHex(b);
    return `rgb(${Math.round(lerp(ca[0], cb[0], t))},${Math.round(lerp(ca[1], cb[1], t))},${Math.round(lerp(ca[2], cb[2], t))})`;
  }

  function shadeHex(hex, factor) {
    const c = parseHex(hex);
    return `rgb(${clamp(Math.round(c[0] * factor), 0, 255)},${clamp(Math.round(c[1] * factor), 0, 255)},${clamp(Math.round(c[2] * factor), 0, 255)})`;
  }

  function drawRoundRect(ctx, x, y, w, h, r) {
    if (typeof ctx.roundRect === 'function') {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
      return;
    }
    const rad = Array.isArray(r) ? r : [r, r, r, r];
    const [tl, tr, br, bl] = rad;
    ctx.beginPath();
    ctx.moveTo(x + tl, y);
    ctx.lineTo(x + w - tr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + tr);
    ctx.lineTo(x + w, y + h - br);
    ctx.quadraticCurveTo(x + w, y + h, x + w - br, y + h);
    ctx.lineTo(x + bl, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - bl);
    ctx.lineTo(x, y + tl);
    ctx.quadraticCurveTo(x, y, x + tl, y);
    ctx.closePath();
  }

  function traceSmoothChain(ctx, chain) {
    if (!chain || chain.length < 2) return;
    ctx.beginPath();
    ctx.moveTo(chain[0].x, chain[0].y);
    for (let i = 1; i < chain.length - 1; i++) {
      const mx = (chain[i].x + chain[i + 1].x) * 0.5;
      const my = (chain[i].y + chain[i + 1].y) * 0.5;
      ctx.quadraticCurveTo(chain[i].x, chain[i].y, mx, my);
    }
    const last = chain[chain.length - 1];
    ctx.lineTo(last.x, last.y);
  }

  function tensionColor(t) {
    if (t < 45) return mixHex('#fffaf0', '#ffd166', t / 45);
    if (t < 75) return mixHex('#ffd166', '#ff7b00', (t - 45) / 30);
    return mixHex('#ff7b00', '#ff2a4b', Math.min(1, (t - 75) / 25));
  }

  class GameRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.stars = this._makeStars();
      this.motes = this._makeMotes();
      this._villageCacheW = -1;
      this._villageHouses = [];
      this._flagPoles = [];
    }

    _makeStars() {
      const list = [];
      for (let i = 0; i < 48; i++) {
        list.push({
          rx: (i * 0.2371 + 0.07) % 1,
          ry: (i * 0.4193 + 0.05) % 0.56,
          r: 0.9 + (i % 3) * 0.65,
          phase: i * 1.37
        });
      }
      return list;
    }

    _makeMotes() {
      const list = [];
      for (let i = 0; i < 24; i++) {
        list.push({
          rx: (i * 0.173 + 0.11) % 1,
          ry: (i * 0.291 + 0.08) % 0.88,
          r: 1.5 + (i % 4) * 0.95,
          speed: 0.015 + (i % 5) * 0.008,
          phase: i * 0.93
        });
      }
      return list;
    }

    _ensureVillage(worldW) {
      const key = Math.round(worldW / 40) * 40 + 160;
      if (this._villageCacheW === key && this._villageHouses.length) return;
      this._villageCacheW = key;
      this._villageHouses = [];
      this._flagPoles = [];

      let bx = -110;
      let idx = 0;
      while (bx < worldW + 150) {
        const bw = 66 + ((idx * 29) % 42);
        const bh = 48 + ((idx * 37) % 46);
        const pitched = idx % 2 === 0;
        const sideW = 12 + (idx % 3) * 3;
        this._villageHouses.push({
          x: bx,
          w: bw,
          h: bh,
          sideW,
          pitched,
          variant: idx % 5,
          hasTank: !pitched && idx % 3 === 1,
          hasToran: idx % 3 === 0,
          hasDoor: bw >= 76 && idx % 2 === 1,
          hasLights: idx % 2 === 0,
          hasVeranda: pitched && bw >= 82 && idx % 4 === 0
        });
        if (idx % 4 === 1) {
          this._flagPoles.push({
            x: bx + bw * 0.52,
            hOff: bh,
            color: idx % 8 === 1 ? '#ff9914' : '#e03e52',
            phase: idx * 1.4
          });
        }
        bx += bw - 4;
        idx++;
      }
    }

    render(state) {
      const ctx = this.ctx;
      const {
        worldW, worldH, scale, time,
        stageFrom, stageTo, stageBlend, stageNum,
        wind, kite, anchor, bounds,
        clouds, ambientKites, petals, mugguRings,
        tokens, rivals, birds, squalls, lanterns, buntings,
        particles, popups, fireworks, kiteTrail,
        liveryId, highContrastString, reducedEffects,
        shakeX, shakeY, snapFlash, mode
      } = state;

      this._ensureVillage(worldW);

      ctx.save();
      ctx.scale(scale, scale);
      if (shakeX || shakeY) {
        ctx.translate(shakeX, shakeY);
      }

      const t = clamp(stageBlend, 0, 1);
      const skyTop = mixHex(stageFrom.skyTop, stageTo.skyTop, t);
      const skyMid = mixHex(stageFrom.skyMid, stageTo.skyMid, t);
      const skyBottom = mixHex(stageFrom.skyBottom, stageTo.skyBottom, t);
      const nightAmt = lerp(stageFrom.nightAmount, stageTo.nightAmount, t);
      const hillFar = mixHex(stageFrom.hillFar, stageTo.hillFar, t);
      const hillMid = mixHex(stageFrom.hillMid, stageTo.hillMid, t);
      const groundY = state.groundY;

      // Subtle 2.5D camera parallax offset driven by kite horizontal glide
      const pNorm = clamp((kite.x - anchor.x) / Math.max(220, worldW * 0.5), -1, 1);

      const sunBaseX = lerp(stageFrom.sunX, stageTo.sunX, t) * worldW;
      const sunBaseY = lerp(stageFrom.sunY, stageTo.sunY, t) * (worldH - 120);
      const sunX = sunBaseX - pNorm * 10;
      const sunY = sunBaseY;

      // 1. Multi-stop atmospheric sky gradient
      const skyGrad = ctx.createLinearGradient(0, 0, 0, groundY + 20);
      skyGrad.addColorStop(0, skyTop);
      skyGrad.addColorStop(0.46, skyMid);
      skyGrad.addColorStop(0.84, mixHex(stageFrom.skyBottom, stageTo.skyBottom, t));
      skyGrad.addColorStop(1, nightAmt > 0.5 ? '#ff9f68' : '#fff7dc');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(-30, -30, worldW + 60, worldH + 60);

      // Warm horizon scatter glow directly below sun
      const sunHorizon = ctx.createRadialGradient(sunX, groundY - 20, 20, sunX, groundY - 20, worldW * 0.58);
      sunHorizon.addColorStop(0, nightAmt > 0.55 ? 'rgba(255, 146, 92, 0.28)' : 'rgba(255, 240, 190, 0.34)');
      sunHorizon.addColorStop(1, 'rgba(255, 240, 190, 0)');
      ctx.fillStyle = sunHorizon;
      ctx.fillRect(-20, 0, worldW + 40, groundY + 20);

      // 2. Twilight stars
      if (nightAmt > 0.22) {
        const starAlpha = clamp((nightAmt - 0.22) / 0.68, 0, 0.92);
        ctx.fillStyle = '#fff9df';
        for (const s of this.stars) {
          const twinkle = 0.5 + Math.sin(time * 2.4 + s.phase) * 0.5;
          ctx.globalAlpha = starAlpha * twinkle;
          ctx.beginPath();
          ctx.arc(s.rx * worldW - pNorm * 6, s.ry * groundY, s.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      // 3. Luminous sun + feathered volumetric god-rays
      this._drawSun(ctx, sunX, sunY, time, mixHex(stageFrom.sunColor, stageTo.sunColor, t), nightAmt, reducedEffects);

      // 4. Layered chrysanthemum fireworks (dusk / celebration)
      this._drawFireworks(ctx, fireworks);

      // 5. Seamless 2.5D shaded clouds (parallax)
      this._drawClouds(ctx, clouds, stageTo.cloudTint, nightAmt, -pNorm * 18, time);

      // 6. Distant low-contrast traditional kites (parallax)
      if (ambientKites && ambientKites.length) {
        this._drawAmbientKites(ctx, ambientKites, time, nightAmt, -pNorm * 22);
      }

      // 7. Multi-layer 2.5D Andhra skyline: Far hills -> Gopuram & palms -> Haze -> 2.5D Village -> Haridasu/Gangireddu
      this._drawSkyline(ctx, worldW, groundY, time, wind, hillFar, hillMid, nightAmt, pNorm);

      // 7b. Light drifting Bhogi morning mist veil (Stage 1 dawn atmosphere)
      if ((stageNum || 1) === 1) {
        this._drawDawnMist(ctx, worldW, groundY, time, wind.vx, reducedEffects);
      }

      // 8. Golden sunlit dust motes (subtle atmosphere)
      if (!reducedEffects && nightAmt < 0.7) {
        this._drawSunMotes(ctx, worldW, groundY, time, pNorm, 1 - nightAmt * 0.8);
      }

      // 9. Wind streaks & drifting marigold petals
      this._drawWindStreaks(ctx, worldW, groundY, time, wind, reducedEffects);
      this._drawPetals(ctx, reducedEffects ? petals.slice(0, 10) : petals);

      // 10. Wind squalls (telegraph & active ribbons)
      for (const sq of squalls) {
        this._drawSquall(ctx, sq, time);
      }

      // 11. Decorative Muggu Festival Rings (Mission: Muggu Master)
      if (mugguRings && mugguRings.length) {
        for (const ring of mugguRings) {
          this._drawMugguRing(ctx, ring, time);
        }
      }

      // 12. Swaying festive bunting obstacles
      for (const b of buntings) {
        this._drawBunting(ctx, b, time);
      }

      // 13. Floating Sky Lanterns (Kandils)
      for (const l of lanterns) {
        this._drawLantern(ctx, l, time);
      }

      // 14. Festival Tokens (glossy 2.5D readability)
      for (const tok of tokens) {
        this._drawToken(ctx, tok, time);
      }

      // 15. Distinct Rival Kites & Smooth Feathered Doves
      for (const rk of rivals) {
        this._drawRivalKite(ctx, rk, time, bounds, worldW);
      }
      for (const b of birds) {
        this._drawBird(ctx, b, time, worldW);
      }

      // 16. Foreground 2.5D Andhra courtyard terrace (visible Muggu, Gobbemmalu, large Bhogi fire, Pongali pot & sugarcane)
      this._drawForegroundTerrace(ctx, worldW, worldH, groundY, anchor, kite, time, wind, nightAmt, stageNum || 1, reducedEffects);

      // 17. Dynamic catenary kite string (manja)
      if (!kite.snapped) {
        this._drawString(ctx, anchor, kite, wind, time, highContrastString);
      } else {
        this._drawLooseString(ctx, kite.looseString);
      }

      // 17b. Optional Online Kite Race opponent indicator (null in solo mode!)
      if (state.opponent) {
        this._drawOpponentKite(ctx, state.opponent, bounds, time);
      }

      // 18. Heroic 2.5D Player Kite motion trail + body
      const livery = Sky.KITE_LIVERIES[liveryId] || Sky.KITE_LIVERIES.surya;
      if (!reducedEffects && kiteTrail && kiteTrail.length > 1 && !kite.snapped) {
        this._drawKiteTrail(ctx, kiteTrail, livery);
      }
      const blinkSkip = mode === 'playing' && kite.invuln > 0 && Math.floor(kite.invuln * 14) % 2 === 0;
      if (!blinkSkip) {
        this._drawPlayerKite(ctx, kite, livery, time, nightAmt);
      }

      // 19. Particles & floating score popups
      this._drawParticles(ctx, particles);
      this._drawPopups(ctx, popups);

      // 20. Brief warm flash on string snap
      if (snapFlash && snapFlash > 0.01) {
        ctx.fillStyle = `rgba(255, 224, 180, ${snapFlash * 0.45})`;
        ctx.fillRect(-30, -30, worldW + 60, worldH + 60);
      }

      ctx.restore();
    }

    _drawSun(ctx, x, y, time, color, nightAmt, reducedEffects) {
      const r = 42 * (1 - nightAmt * 0.14);

      // Wide silky corona glow
      const outer = ctx.createRadialGradient(x, y, r * 0.4, x, y, r * 4.4);
      outer.addColorStop(0, nightAmt > 0.5 ? 'rgba(255, 200, 130, 0.5)' : 'rgba(255, 249, 210, 0.72)');
      outer.addColorStop(0.28, nightAmt > 0.5 ? 'rgba(255, 152, 92, 0.22)' : 'rgba(255, 226, 130, 0.28)');
      outer.addColorStop(0.65, nightAmt > 0.5 ? 'rgba(255, 120, 90, 0.06)' : 'rgba(255, 228, 150, 0.07)');
      outer.addColorStop(1, 'rgba(255, 224, 128, 0)');
      ctx.fillStyle = outer;
      ctx.beginPath();
      ctx.arc(x, y, r * 4.4, 0, Math.PI * 2);
      ctx.fill();

      // Soft feathered volumetric sunbeams (radial fade, zero hard triangles!)
      if (!reducedEffects) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(time * 0.045);
        const rays = 8;
        for (let i = 0; i < rays; i++) {
          ctx.rotate((Math.PI * 2) / rays);
          const len = r * (i % 2 === 0 ? 4.3 : 3.2);
          const rayGrad = ctx.createLinearGradient(0, 0, 0, len);
          rayGrad.addColorStop(0, nightAmt > 0.5 ? 'rgba(255, 212, 138, 0.12)' : 'rgba(255, 250, 215, 0.16)');
          rayGrad.addColorStop(0.55, nightAmt > 0.5 ? 'rgba(255, 180, 110, 0.04)' : 'rgba(255, 244, 180, 0.05)');
          rayGrad.addColorStop(1, 'rgba(255, 248, 200, 0)');
          ctx.fillStyle = rayGrad;
          ctx.beginPath();
          ctx.moveTo(-6, r * 0.6);
          ctx.lineTo(-r * 0.72, len);
          ctx.lineTo(r * 0.72, len);
          ctx.lineTo(6, r * 0.6);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      // Luminous shaded core disc
      const disc = ctx.createRadialGradient(x - r * 0.25, y - r * 0.25, r * 0.1, x, y, r);
      disc.addColorStop(0, '#fffef4');
      disc.addColorStop(0.75, color);
      disc.addColorStop(1, nightAmt > 0.45 ? '#ffb066' : '#ffe38c');
      ctx.fillStyle = disc;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    _drawSunMotes(ctx, worldW, groundY, time, pNorm, intensity) {
      ctx.fillStyle = '#fff5cf';
      for (const m of this.motes) {
        const mx = ((m.rx * worldW + time * 14 * m.speed * 10 - pNorm * 26) % (worldW + 40) + (worldW + 40)) % (worldW + 40) - 20;
        const my = m.ry * (groundY - 60) + Math.sin(time * 1.4 + m.phase) * 14 + 36;
        const alpha = (0.14 + Math.sin(time * 2.2 + m.phase) * 0.1) * intensity;
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.beginPath();
        ctx.arc(mx, my, m.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    _drawFireworks(ctx, fireworks) {
      if (!fireworks.length) return;
      for (const fw of fireworks) {
        for (const p of fw.sparks) {
          const a = clamp(p.life / p.maxLife, 0, 1);
          // Trailing glow streak
          ctx.globalAlpha = a * 0.46;
          ctx.strokeStyle = fw.color;
          ctx.lineWidth = 2.4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 0.11, p.y - p.vy * 0.11);
          ctx.stroke();

          // Bright ember tip
          ctx.globalAlpha = a * 0.94;
          ctx.fillStyle = a > 0.62 ? '#fffbe0' : fw.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 2.1 + a * 1.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    }

    _drawClouds(ctx, clouds, tint, nightAmt, offsetX, time) {
      // Seamless 2.5D shaded clouds — individual filled puffs eliminate winding cutout seams!
      const shadowColor = nightAmt > 0.55
        ? 'rgba(72, 46, 86, 0.55)'
        : nightAmt > 0.25
          ? 'rgba(176, 118, 128, 0.36)'
          : 'rgba(116, 174, 214, 0.38)';
      const rimColor = nightAmt > 0.55
        ? 'rgba(255, 210, 180, 0.22)'
        : 'rgba(255, 255, 245, 0.85)';

      for (const c of clouds) {
        const cx = c.x + offsetX * (0.5 + c.speedMul * 0.5);
        const cy = c.y + Math.sin(time * 0.45 + c.y) * 2.5;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(c.scale, c.scale);

        const puffs = [
          [-26, 6, 18, 12],
          [26, 6, 20, 13],
          [-10, -4, 20, 16],
          [11, -8, 19, 16],
          [0, 5, 29, 13]
        ];
        if (c.puffs >= 4) puffs.push([38, 10, 13, 9]);

        // Pass 1: Cool atmospheric underside shadow
        ctx.fillStyle = shadowColor;
        for (const [px, py, rx, ry] of puffs) {
          ctx.beginPath();
          ctx.ellipse(px, py + 4.5, rx * 0.98, ry * 0.92, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        // Pass 2: Seamless bright cloud body
        ctx.fillStyle = tint;
        for (const [px, py, rx, ry] of puffs) {
          ctx.beginPath();
          ctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        // Pass 3: Soft sunlit top rim highlight
        ctx.fillStyle = rimColor;
        ctx.beginPath();
        ctx.ellipse(-9, -9, 12, 6, -0.15, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(12, -13, 12, 6, 0.1, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }
    }

    _drawAmbientKites(ctx, list, time, nightAmt, offsetX) {
      const fade = nightAmt > 0.6 ? 0.5 : 0.88;
      for (const k of list) {
        const bobY = k.y + Math.sin(time * 1.6 + k.phase) * 6;
        const tilt = Math.sin(time * 1.3 + k.phase) * 0.22;
        ctx.save();
        ctx.globalAlpha = k.alpha * fade;
        ctx.translate(k.x + offsetX, bobY);
        ctx.rotate(tilt);

        ctx.strokeStyle = 'rgba(255, 250, 235, 0.32)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(-8, 22, -16, 48);
        ctx.stroke();

        const s = k.size;
        ctx.fillStyle = k.colorA;
        ctx.beginPath();
        ctx.moveTo(0, -s); ctx.lineTo(s * 0.85, 0); ctx.lineTo(0, s); ctx.lineTo(-s * 0.85, 0);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = k.colorB;
        ctx.beginPath();
        ctx.moveTo(0, -s); ctx.lineTo(s * 0.85, 0); ctx.lineTo(0, 0);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = k.colorA;
        ctx.beginPath();
        ctx.moveTo(0, s - 1); ctx.lineTo(-s * 0.35, s * 1.55); ctx.lineTo(s * 0.35, s * 1.55);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }

    _drawSkyline(ctx, worldW, groundY, time, wind, hillFar, hillMid, nightAmt, pNorm) {
      // Layer A: Far atmospheric mountain ridges (slowest parallax)
      const farShift = -pNorm * 14;
      const farGrad = ctx.createLinearGradient(0, groundY - 145, 0, groundY);
      farGrad.addColorStop(0, hillFar);
      farGrad.addColorStop(1, mixHex(hillFar, '#fff3d6', nightAmt > 0.5 ? 0.08 : 0.4));
      ctx.fillStyle = farGrad;
      ctx.beginPath();
      ctx.moveTo(-40, groundY + 10);
      for (let x = -40; x <= worldW + 60; x += 50) {
        const rx = x - farShift;
        const y = groundY - 94 - Math.sin(rx * 0.0055 + 0.9) * 32 - Math.cos(rx * 0.013) * 14;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(worldW + 60, groundY + 20);
      ctx.closePath();
      ctx.fill();

      // Layer B: Mid-far hill ridge + Dravidian Rajagopuram + Coconut palms
      const midShift = -pNorm * 26;
      const midGrad = ctx.createLinearGradient(0, groundY - 110, 0, groundY);
      midGrad.addColorStop(0, hillMid);
      midGrad.addColorStop(1, mixHex(hillMid, '#f8e6c8', nightAmt > 0.5 ? 0.05 : 0.25));
      ctx.fillStyle = midGrad;
      ctx.beginPath();
      ctx.moveTo(-40, groundY + 10);
      for (let x = -40; x <= worldW + 60; x += 48) {
        const rx = x - midShift;
        const y = groundY - 64 - Math.sin(rx * 0.0075 + 2.1) * 18 - Math.cos(rx * 0.019) * 9;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(worldW + 60, groundY + 20);
      ctx.closePath();
      ctx.fill();

      // Detailed Dravidian Temple Gopuram with tiers & sunlit rim
      this._drawGopuram(ctx, worldW * 0.22 + midShift, groundY - 56, hillMid, nightAmt);

      // Coconut / Toddy palm groves catching breeze
      this._drawPalm(ctx, worldW * 0.08 + midShift, groundY - 38, 78, wind.vx, time, hillMid, nightAmt);
      this._drawPalm(ctx, worldW * 0.13 + midShift, groundY - 34, 58, wind.vx, time + 0.9, shadeHex(hillMid, 1.08), nightAmt);
      this._drawPalm(ctx, worldW * 0.85 + midShift, groundY - 40, 82, wind.vx, time + 1.2, hillMid, nightAmt);
      this._drawPalm(ctx, worldW * 0.91 + midShift, groundY - 36, 60, wind.vx, time + 2.4, shadeHex(hillMid, 1.08), nightAmt);

      // Soft atmospheric mist veil separating far hills from midground village
      const haze = ctx.createLinearGradient(0, groundY - 82, 0, groundY + 4);
      haze.addColorStop(0, 'rgba(255, 246, 224, 0)');
      haze.addColorStop(1, nightAmt > 0.5 ? 'rgba(255, 168, 120, 0.18)' : 'rgba(255, 248, 226, 0.36)');
      ctx.fillStyle = haze;
      ctx.fillRect(-30, groundY - 82, worldW + 60, 86);

      // Layer C: 2.5D Andhra village houses (parallax)
      const vilShift = -pNorm * 40;
      ctx.save();
      ctx.translate(vilShift, 0);

      const wallBases = nightAmt > 0.55
        ? ['#4b3556', '#5e3c50', '#394b63', '#674642', '#425264']
        : ['#fae7c4', '#f4be79', '#88cbb7', '#e9967a', '#f7f0dd'];
      const roofTile = nightAmt > 0.55 ? '#3d222e' : '#b8492e';
      const roofLight = nightAmt > 0.55 ? '#5b3446' : '#d86544';
      const roofDark = nightAmt > 0.55 ? '#261420' : '#7b2a1a';
      const winColor = nightAmt > 0.25 ? '#ffd166' : '#3a5772';

      for (const h of this._villageHouses) {
        const bx = h.x;
        const bw = h.w;
        const bh = h.h;
        const by = groundY - bh + 2;
        const baseColor = wallBases[h.variant];

        // Extruded 2.5D right-side shadowed wall
        ctx.fillStyle = shadeHex(baseColor, 0.78);
        ctx.beginPath();
        ctx.moveTo(bx + bw - h.sideW, by);
        ctx.lineTo(bx + bw, by + 5);
        ctx.lineTo(bx + bw, groundY + 12);
        ctx.lineTo(bx + bw - h.sideW, groundY + 12);
        ctx.closePath();
        ctx.fill();

        // Main sunlit front facade with subtle vertical gradient
        const frontW = bw - h.sideW;
        const wallGrad = ctx.createLinearGradient(bx, by, bx, groundY);
        wallGrad.addColorStop(0, shadeHex(baseColor, 1.04));
        wallGrad.addColorStop(1, shadeHex(baseColor, 0.9));
        ctx.fillStyle = wallGrad;
        ctx.fillRect(bx, by, frontW, bh + 12);

        // Stucco base plinth strip
        ctx.fillStyle = nightAmt > 0.5 ? 'rgba(20,14,28,0.4)' : 'rgba(130, 82, 58, 0.24)';
        ctx.fillRect(bx, groundY - 12, frontW, 14);

        // Eave overhang drop shadow onto front facade
        ctx.fillStyle = 'rgba(30, 20, 42, 0.22)';
        ctx.fillRect(bx, by, frontW, 7);

        if (h.pitched) {
          // Dimensional pitched Mangalore terracotta tile roof
          const ridgeY = by - 19;
          ctx.fillStyle = roofTile;
          ctx.beginPath();
          ctx.moveTo(bx - 6, by + 3);
          ctx.lineTo(bx + 11, ridgeY);
          ctx.lineTo(bx + frontW - 6, ridgeY);
          ctx.lineTo(bx + frontW + 5, by + 3);
          ctx.closePath();
          ctx.fill();

          // Shaded side gable slope
          ctx.fillStyle = roofDark;
          ctx.beginPath();
          ctx.moveTo(bx + frontW - 6, ridgeY);
          ctx.lineTo(bx + bw + 3, by + 6);
          ctx.lineTo(bx + frontW + 5, by + 3);
          ctx.closePath();
          ctx.fill();

          // Corrugated Mangalore tile ribs
          ctx.strokeStyle = roofLight;
          ctx.lineWidth = 1.1;
          for (let rx = bx + 8; rx < bx + frontW - 2; rx += 9) {
            ctx.beginPath();
            ctx.moveTo(rx, ridgeY + 2);
            ctx.lineTo(rx - 3, by + 2);
            ctx.stroke();
          }

          // Sunlit terracotta ridge cap
          ctx.strokeStyle = nightAmt > 0.5 ? '#7c4c5c' : '#f29f6d';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(bx + 11, ridgeY);
          ctx.lineTo(bx + frontW - 6, ridgeY);
          ctx.stroke();
        } else {
          // 2.5D Flat terrace parapet with sunlit top & shadowed lip
          ctx.fillStyle = roofLight;
          ctx.fillRect(bx - 2, by - 7, frontW + 4, 4);
          ctx.fillStyle = roofDark;
          ctx.fillRect(bx - 2, by - 3, frontW + 4, 4);
          // Side parapet depth
          ctx.fillStyle = shadeHex(roofDark, 0.85);
          ctx.beginPath();
          ctx.moveTo(bx + frontW + 2, by - 7);
          ctx.lineTo(bx + bw + 2, by - 2);
          ctx.lineTo(bx + bw + 2, by + 3);
          ctx.lineTo(bx + frontW + 2, by + 1);
          ctx.closePath();
          ctx.fill();

          if (h.hasTank) {
            // Cylindrical 2.5D rooftop water tank
            ctx.fillStyle = nightAmt > 0.55 ? '#2d2742' : '#4f7a96';
            ctx.fillRect(bx + 10, by - 21, 15, 14);
            ctx.fillStyle = nightAmt > 0.55 ? '#3d3458' : '#73a3c2';
            ctx.beginPath();
            ctx.ellipse(bx + 17.5, by - 21, 7.5, 3, 0, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Recessed arched windows with warm shutters & glint
        const cols = Math.max(2, Math.floor((frontW - 14) / 21));
        for (let c = 0; c < cols; c++) {
          const wx = bx + 10 + c * 20;
          const wy = by + 14;
          // Recessed frame shadow
          ctx.fillStyle = 'rgba(46, 26, 22, 0.35)';
          drawRoundRect(ctx, wx - 1.5, wy - 1.5, 12, 16, [6, 6, 1, 1]);
          ctx.fill();
          // Window pane
          ctx.fillStyle = winColor;
          drawRoundRect(ctx, wx, wy, 9, 13, [4.5, 4.5, 1, 1]);
          ctx.fill();
          // Subtle glass sky highlight (day) or warm inner bloom (night)
          if (nightAmt > 0.25) {
            ctx.fillStyle = 'rgba(255, 220, 120, 0.22)';
            ctx.beginPath();
            ctx.arc(wx + 4.5, wy + 7, 11, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.fillStyle = 'rgba(255, 252, 240, 0.35)';
            ctx.fillRect(wx + 1.5, wy + 2, 2.2, 8);
          }
        }

        // Carved teakwood doorway on wider houses
        if (h.hasDoor) {
          const dx = bx + frontW * 0.5 - 6;
          ctx.fillStyle = nightAmt > 0.5 ? '#26141a' : '#633322';
          drawRoundRect(ctx, dx, groundY - 22, 12, 22, [5, 5, 0, 0]);
          ctx.fill();
          ctx.fillStyle = 'rgba(255, 198, 92, 0.35)';
          ctx.beginPath();
          ctx.arc(dx + 9, groundY - 11, 1.3, 0, Math.PI * 2);
          ctx.fill();
        }

        // Festive mango-leaf toran beneath eave
        if (nightAmt <= 0.5 && h.hasToran) {
          ctx.fillStyle = '#21874a';
          for (let lx = bx + 6; lx < bx + frontW - 6; lx += 11) {
            ctx.beginPath();
            ctx.moveTo(lx - 3, by + 3);
            ctx.lineTo(lx + 3, by + 3);
            ctx.lineTo(lx, by + 9.5);
            ctx.closePath();
            ctx.fill();
          }
        }

        // Warm rooftop fairy lights at dusk
        if (nightAmt > 0.3 && h.hasLights) {
          for (let lx = bx + 6; lx < bx + frontW - 4; lx += 13) {
            ctx.fillStyle = 'rgba(255, 214, 102, 0.35)';
            ctx.beginPath();
            ctx.arc(lx, by + 2, 4.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#fff3b0';
            ctx.beginPath();
            ctx.arc(lx, by + 2, 1.8, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // Animated fluttering festival flags on select rooftops
      for (const fp of this._flagPoles) {
        const py = groundY - fp.hOff - 2;
        ctx.strokeStyle = '#6c4228';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(fp.x, py);
        ctx.lineTo(fp.x, py - 24);
        ctx.stroke();

        const dir = wind.vx >= 0 ? 1 : -1;
        const flutter = Math.sin(time * 9 + fp.phase) * 3.5;
        ctx.fillStyle = fp.color;
        ctx.beginPath();
        ctx.moveTo(fp.x, py - 23);
        ctx.quadraticCurveTo(fp.x + dir * 10, py - 21 + flutter * 0.5, fp.x + dir * 18, py - 18 + flutter);
        ctx.lineTo(fp.x, py - 12);
        ctx.closePath();
        ctx.fill();
      }

      // Respectful shaded 2.5D Haridasu & Gangireddu village courtyard tributes
      if (worldW >= 520) {
        this._drawHaridasuMotif(ctx, worldW * 0.145, groundY, nightAmt, time);
        this._drawGangiredduMotif(ctx, worldW * 0.805, groundY, nightAmt, time);
      }

      ctx.restore();
    }

    _drawGopuram(ctx, cx, baseY, color, nightAmt) {
      const lit = nightAmt > 0.45 ? shadeHex(color, 1.25) : '#f6d29b';
      const dark = shadeHex(color, 0.85);
      ctx.save();
      ctx.translate(cx, baseY);

      // 4 tapering Dravidian tiers with sunlit left trim & cornice bands
      const tiers = [
        [56, 0, -18],
        [44, -18, -36],
        [32, -36, -52],
        [20, -52, -66]
      ];
      for (const [w, y0, y1] of tiers) {
        ctx.fillStyle = color;
        ctx.fillRect(-w * 0.5, y1, w, y0 - y1);
        ctx.fillStyle = dark;
        ctx.fillRect(w * 0.18, y1, w * 0.32, y0 - y1);
        // Horizontal cornice lip
        ctx.fillStyle = lit;
        ctx.globalAlpha = 0.55;
        ctx.fillRect(-w * 0.55, y1, w * 1.1, 3.2);
        ctx.globalAlpha = 1;
      }
      // Barrel-vaulted sala crown
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(-12, -66);
      ctx.quadraticCurveTo(0, -80, 12, -66);
      ctx.closePath();
      ctx.fill();

      // Golden Kalasam finials
      ctx.fillStyle = '#ffd166';
      for (const kx of [-6, 0, 6]) {
        ctx.beginPath();
        ctx.arc(kx, -76, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawPalm(ctx, x, baseY, height, windVx, time, color, nightAmt) {
      const sway = windVx * 18 + Math.sin(time * 2 + x) * 4;
      const topX = x + sway;
      const topY = baseY - height;
      ctx.save();
      // Slightly curved slender trunk with sunlit edge
      ctx.strokeStyle = color;
      ctx.lineWidth = 6.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, baseY + 46);
      ctx.quadraticCurveTo(x + sway * 0.35 - 5, baseY - height * 0.45, topX, topY);
      ctx.stroke();

      // Layered coconut fronds (dark inner + lighter sunlit outer tips)
      const frondLight = nightAmt > 0.5 ? shadeHex(color, 1.3) : mixHex(color, '#ffe49e', 0.25);
      for (let i = 0; i < 7; i++) {
        const ang = -Math.PI + i * 0.5 + sway * 0.014;
        const ex = topX + Math.cos(ang) * 34;
        const ey = topY + Math.sin(ang) * 18 + 11;
        const mx = topX + Math.cos(ang) * 19;
        const my = topY + Math.sin(ang) * 13 - 9;

        ctx.strokeStyle = i % 2 === 0 ? color : frondLight;
        ctx.lineWidth = 4.2;
        ctx.beginPath();
        ctx.moveTo(topX, topY);
        ctx.quadraticCurveTo(mx, my, ex, ey);
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawHaridasuMotif(ctx, x, baseY, nightAmt, time) {
      // Dignified shaded 2.5D Haridasu silhouette with Akshaya Patra & fluttering saffron angavastram
      const robe = nightAmt > 0.5 ? '#261b3e' : '#352a54';
      const robeLit = nightAmt > 0.5 ? '#3d2c5c' : '#53447c';
      const gold = '#f6c144';
      ctx.save();
      ctx.translate(x, baseY);

      // Soft ground contact shadow
      ctx.fillStyle = 'rgba(26, 20, 42, 0.28)';
      ctx.beginPath();
      ctx.ellipse(0, 1, 16, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Flowing dhoti & torso
      ctx.fillStyle = robe;
      drawRoundRect(ctx, -10, -37, 20, 36, [7, 7, 2, 2]);
      ctx.fill();
      ctx.fillStyle = robeLit;
      drawRoundRect(ctx, -10, -37, 8, 34, [7, 2, 1, 2]);
      ctx.fill();

      // Saffron ceremonial shawl catching breeze
      const sway = Math.sin(time * 2.8) * 2.5;
      ctx.strokeStyle = '#ff9914';
      ctx.lineWidth = 4.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-7, -30);
      ctx.quadraticCurveTo(1, -24, 9 + sway * 0.4, -15);
      ctx.stroke();

      // Head + traditional conical kalasam headgear
      ctx.fillStyle = '#6c422c';
      ctx.beginPath();
      ctx.arc(0, -44, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#d64e2e';
      ctx.beginPath();
      ctx.moveTo(-7, -47); ctx.lineTo(0, -59); ctx.lineTo(7, -47);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(-6, -48, 12, 2);

      // Gleaming brass Akshaya Patra vessel
      const potGrad = ctx.createRadialGradient(-2, -65, 1, 0, -63, 7.5);
      potGrad.addColorStop(0, '#fff3b0');
      potGrad.addColorStop(0.55, gold);
      potGrad.addColorStop(1, '#b87616');
      ctx.fillStyle = potGrad;
      ctx.beginPath();
      ctx.arc(0, -63, 7.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e03e52';
      ctx.fillRect(-5.5, -66, 11, 2.2);

      // Raised arm with chipla castanets
      ctx.strokeStyle = robe;
      ctx.lineWidth = 3.6;
      ctx.beginPath();
      ctx.moveTo(7, -32);
      ctx.lineTo(15, -42 + sway);
      ctx.stroke();
      ctx.fillStyle = gold;
      ctx.beginPath();
      ctx.arc(16, -43 + sway, 2.7, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    _drawGangiredduMotif(ctx, x, baseY, nightAmt, time) {
      // Dignified shaded 2.5D Gangireddu ceremonial bull in rich crimson-gold joolu cloth
      const coat = nightAmt > 0.5 ? '#2b1e3e' : '#4d374c';
      const coatLit = nightAmt > 0.5 ? '#42305c' : '#6e5066';
      const nod = Math.sin(time * 1.9) * 1.8;
      ctx.save();
      ctx.translate(x, baseY);

      // Ground contact shadow
      ctx.fillStyle = 'rgba(26, 20, 42, 0.28)';
      ctx.beginPath();
      ctx.ellipse(0, 1, 24, 5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Legs
      ctx.strokeStyle = coat;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-14, -18); ctx.lineTo(-14, 0);
      ctx.moveTo(-6, -18); ctx.lineTo(-6, 0);
      ctx.moveTo(8, -18); ctx.lineTo(8, 0);
      ctx.moveTo(15, -18); ctx.lineTo(15, 0);
      ctx.stroke();

      // Contoured shaded body
      const bGrad = ctx.createLinearGradient(-18, -36, 18, -14);
      bGrad.addColorStop(0, coatLit);
      bGrad.addColorStop(1, coat);
      ctx.fillStyle = bGrad;
      drawRoundRect(ctx, -20, -35, 40, 20, 8.5);
      ctx.fill();

      // Rich crimson-emerald-gold joolu ceremonial saddlecloth
      ctx.fillStyle = '#d62246';
      drawRoundRect(ctx, -14, -36, 26, 15, [4, 4, 2, 2]);
      ctx.fill();
      ctx.fillStyle = '#0fa3b1';
      ctx.fillRect(-10, -33, 18, 6);
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 1.8;
      ctx.strokeRect(-14, -36, 26, 15);
      // Fringe bells
      ctx.fillStyle = '#ffd166';
      for (let fx = -11; fx <= 10; fx += 5.2) {
        ctx.beginPath();
        ctx.arc(fx, -21, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Head & curved ivory horns with marigold ornaments
      ctx.fillStyle = coatLit;
      ctx.beginPath();
      ctx.ellipse(-23, -33 + nod, 8.5, 6.2, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f8ecd4';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-24, -37 + nod);
      ctx.quadraticCurveTo(-29, -48 + nod, -21, -52 + nod);
      ctx.moveTo(-19, -37 + nod);
      ctx.quadraticCurveTo(-17, -48 + nod, -12, -50 + nod);
      ctx.stroke();

      ctx.fillStyle = '#ff9914';
      ctx.beginPath();
      ctx.arc(-21, -52 + nod, 2.6, 0, Math.PI * 2);
      ctx.arc(-12, -50 + nod, 2.6, 0, Math.PI * 2);
      ctx.fill();

      // Brass neck bell
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      ctx.arc(-20, -24 + nod * 0.5, 3, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    _drawWindStreaks(ctx, worldW, groundY, time, wind, reducedEffects) {
      const count = reducedEffects ? 3 : Math.floor(4 + wind.power * 8);
      const len = 42 + wind.power * 72;
      const ux = Math.cos(wind.angle);
      const uy = Math.sin(wind.angle);
      ctx.save();
      ctx.strokeStyle = `rgba(255, 252, 240, ${0.14 + wind.power * 0.22})`;
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      for (let i = 0; i < count; i++) {
        const speed = 135 + wind.power * 255 + (i % 3) * 35;
        const px = ((i * 197 + time * speed * ux) % (worldW + 160) + (worldW + 160)) % (worldW + 160) - 80;
        const py = ((i * 89 + 55 + time * speed * uy * 0.4) % (groundY - 70) + (groundY - 70)) % (groundY - 70) + 45;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px - ux * len, py - uy * len);
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawPetals(ctx, petals) {
      for (const p of petals) {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size, p.size * 0.52, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }

    _drawMugguRing(ctx, ring, time) {
      const pulse = 1 + Math.sin(time * 5 + ring.phase) * 0.06;
      const r = ring.radius * pulse;
      ctx.save();
      ctx.translate(ring.x, ring.y);

      const aura = ctx.createRadialGradient(0, 0, r * 0.5, 0, 0, r * 1.45);
      aura.addColorStop(0, 'rgba(255, 214, 102, 0)');
      aura.addColorStop(0.68, 'rgba(255, 196, 61, 0.36)');
      aura.addColorStop(1, 'rgba(255, 153, 20, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.45, 0, Math.PI * 2);
      ctx.fill();

      // 2.5D bevel ring
      ctx.strokeStyle = 'rgba(122, 46, 18, 0.55)';
      ctx.lineWidth = 7.5;
      ctx.beginPath();
      ctx.arc(0, 1.5, r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#ff9914';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#fff9e6';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([8, 6]);
      ctx.lineDashOffset = -time * 28;
      ctx.beginPath();
      ctx.arc(0, 0, r - 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.rotate(time * 0.8 + ring.phase);
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        ctx.fillStyle = i % 2 === 0 ? '#e03e52' : '#fff7dc';
        ctx.beginPath();
        ctx.arc(Math.cos(a) * r, Math.sin(a) * r, 3.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawSquall(ctx, sq, time) {
      const { x, y, w, h } = sq;
      ctx.save();
      if (sq.state === 'telegraph') {
        const pulse = 0.25 + Math.sin(time * 14) * 0.16;
        ctx.fillStyle = `rgba(255, 224, 128, ${pulse * 0.55})`;
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = `rgba(255, 100, 35, ${0.5 + pulse})`;
        ctx.lineWidth = 2.6;
        ctx.setLineDash([12, 10]);
        ctx.strokeRect(x, y + 2, w, h - 4);
        ctx.setLineDash([]);

        const dir = sq.dir >= 0 ? 1 : -1;
        ctx.fillStyle = `rgba(224, 62, 82, ${0.65 + pulse * 0.4})`;
        for (let i = 0; i < 3; i++) {
          const cx = x + (dir > 0 ? 52 : w - 52) + i * 32 * dir;
          const cy = y + h * 0.5;
          ctx.beginPath();
          ctx.moveTo(cx + 12 * dir, cy);
          ctx.lineTo(cx - 8 * dir, cy - 12);
          ctx.lineTo(cx - 8 * dir, cy + 12);
          ctx.closePath();
          ctx.fill();
        }
      } else {
        const grad = ctx.createLinearGradient(x, y, x, y + h);
        grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
        grad.addColorStop(0.5, 'rgba(255, 244, 218, 0.4)');
        grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(x, y, w, h);

        const dir = sq.dir >= 0 ? 1 : -1;
        ctx.strokeStyle = 'rgba(255, 252, 240, 0.9)';
        ctx.lineWidth = 2.8;
        ctx.lineCap = 'round';
        for (let i = 0; i < 6; i++) {
          const phase = ((time * 430 * dir + i * 175) % w + w) % w;
          const lx = x + phase;
          const ly = y + (i + 0.65) * (h / 6.2) + Math.sin(time * 9 + i) * 5;
          ctx.beginPath();
          ctx.moveTo(lx, ly);
          ctx.lineTo(lx - 78 * dir, ly);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    _drawDawnMist(ctx, worldW, groundY, time, windVx, reducedEffects) {
      // Soft rolling Bhogi morning mist across far ridge & rooftops
      const baseGrad = ctx.createLinearGradient(0, groundY - 120, 0, groundY + 8);
      baseGrad.addColorStop(0, 'rgba(255, 232, 206, 0)');
      baseGrad.addColorStop(0.55, 'rgba(255, 234, 212, 0.24)');
      baseGrad.addColorStop(1, 'rgba(255, 224, 188, 0.34)');
      ctx.fillStyle = baseGrad;
      ctx.fillRect(-30, groundY - 120, worldW + 60, 128);

      const puffs = reducedEffects ? 2 : 5;
      ctx.fillStyle = 'rgba(255, 240, 224, 0.22)';
      for (let i = 0; i < puffs; i++) {
        const span = worldW + 320;
        const speed = 10 + i * 3 + windVx * 12;
        const mx = (((i * 290 + time * speed) % span) + span) % span - 160;
        const my = groundY - 38 - (i % 3) * 26 + Math.sin(time * 0.6 + i) * 5;
        ctx.beginPath();
        ctx.ellipse(mx, my, 120 + (i % 2) * 40, 18 + (i % 3) * 6, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    _drawBunting(ctx, b, time) {
      const segs = 9;
      ctx.save();
      // Shaded bamboo poles
      ctx.strokeStyle = '#5c381c';
      ctx.lineWidth = 6.5;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1); ctx.lineTo(b.x1, b.y1 + 125);
      ctx.moveTo(b.x2, b.y2); ctx.lineTo(b.x2, b.y2 + 125);
      ctx.stroke();
      ctx.strokeStyle = '#a06a3a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(b.x1 - 1.5, b.y1); ctx.lineTo(b.x1 - 1.5, b.y1 + 125);
      ctx.moveTo(b.x2 - 1.5, b.y2); ctx.lineTo(b.x2 - 1.5, b.y2 + 125);
      ctx.stroke();

      ctx.strokeStyle = '#1b0f26';
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      for (let i = 0; i <= 18; i++) {
        const pt = Sky.entities.getBuntingPoint(b, i / 18, time);
        if (i === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.stroke();

      const colors = ['#ff9914', '#e03e52', '#26a66b', '#ffd166'];
      for (let i = 1; i < segs; i++) {
        const pt = Sky.entities.getBuntingPoint(b, i / segs, time);
        const sway = Math.sin(time * 4 + i + b.phase) * 3;
        // Drop shadow pennant
        ctx.fillStyle = 'rgba(26, 20, 42, 0.28)';
        ctx.beginPath();
        ctx.moveTo(pt.x - 9, pt.y + 3);
        ctx.lineTo(pt.x + 9, pt.y + 3);
        ctx.lineTo(pt.x + sway + 1, pt.y + 21);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = colors[i % colors.length];
        ctx.beginPath();
        ctx.moveTo(pt.x - 9, pt.y);
        ctx.lineTo(pt.x + 9, pt.y);
        ctx.lineTo(pt.x + sway, pt.y + 18);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#1b0f26';
        ctx.lineWidth = 2.4;
        ctx.stroke();

        ctx.fillStyle = i % 2 === 0 ? '#ffb703' : '#ff7b00';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 5.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff3b0';
        ctx.beginPath();
        ctx.arc(pt.x - 1.5, pt.y - 1.5, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawLantern(ctx, l, time) {
      const sway = Math.sin(time * 2.8 + l.phase) * 0.14;
      ctx.save();
      ctx.translate(l.x, l.y);
      ctx.rotate(sway);

      const glow = ctx.createRadialGradient(0, 4, 4, 0, 4, 38);
      glow.addColorStop(0, 'rgba(255, 224, 128, 0.8)');
      glow.addColorStop(0.55, 'rgba(255, 124, 48, 0.25)');
      glow.addColorStop(1, 'rgba(255, 110, 40, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 4, 38, 0, Math.PI * 2);
      ctx.fill();

      // Bold angular caution diamond Kandil body (distinct hazard silhouette vs friendly Diya!)
      const lGrad = ctx.createLinearGradient(-16, 0, 16, 0);
      lGrad.addColorStop(0, shadeHex(l.color, 1.18));
      lGrad.addColorStop(0.5, l.color);
      lGrad.addColorStop(1, shadeHex(l.color, 0.72));
      ctx.fillStyle = lGrad;
      ctx.strokeStyle = '#1b0b20';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(0, -23); ctx.lineTo(13, -15); ctx.lineTo(20, 1);
      ctx.lineTo(12, 18); ctx.lineTo(0, 21); ctx.lineTo(-12, 18); ctx.lineTo(-20, 1); ctx.lineTo(-13, -15);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Bamboo vertical ribs
      ctx.strokeStyle = 'rgba(255, 240, 200, 0.35)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-6, -17); ctx.quadraticCurveTo(-9, 1, -5, 17);
      ctx.moveTo(6, -17); ctx.quadraticCurveTo(9, 1, 5, 17);
      ctx.stroke();

      // Glowing flame core + crisp dark caution mark
      ctx.fillStyle = '#fff8c4';
      ctx.beginPath();
      ctx.ellipse(0, 4, 7, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1b0b20';
      ctx.fillRect(-1.5, -2, 3, 7);
      ctx.beginPath();
      ctx.arc(0, 8.2, 1.9, 0, Math.PI * 2);
      ctx.fill();

      // Tassels
      ctx.strokeStyle = '#ff7b00';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-6, 18); ctx.lineTo(-8, 28);
      ctx.moveTo(0, 18); ctx.lineTo(0, 32);
      ctx.moveTo(6, 18); ctx.lineTo(8, 28);
      ctx.stroke();
      ctx.restore();
    }

    _drawToken(ctx, tok, time) {
      const def = Sky.TOKENS[tok.type];
      const bob = Math.sin(time * 4.2 + tok.phase) * 5;
      const pulse = 1 + Math.sin(time * 6 + tok.phase) * 0.08;

      ctx.save();
      ctx.translate(tok.x, tok.y + bob);

      // Soft outer halo + bright dotted pickup ring (non-color cue: Bright White Rim = COLLECT!)
      const halo = ctx.createRadialGradient(0, 0, 5, 0, 0, def.radius * 1.9);
      halo.addColorStop(0, def.glow);
      halo.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, def.radius * 1.9, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.rotate(time * 0.9 + tok.phase);
      ctx.strokeStyle = 'rgba(255, 254, 242, 0.92)';
      ctx.lineWidth = 2.0;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, def.radius + 3.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      ctx.scale(pulse, pulse);

      // Subtle 2.5D shadow cushion
      ctx.fillStyle = 'rgba(26, 20, 42, 0.22)';
      ctx.beginPath();
      ctx.ellipse(0, 5, 13, 9, 0, 0, Math.PI * 2);
      ctx.fill();

      if (tok.type === 'laddu') {
        // Glossy 2.5D Til-Gul Laddu with bright ivory pickup rim
        const g = ctx.createRadialGradient(-4, -5, 2, 0, 0, 14);
        g.addColorStop(0, '#ffe39e');
        g.addColorStop(0.55, '#e8a23c');
        g.addColorStop(1, '#a95d16');
        ctx.fillStyle = g;
        ctx.strokeStyle = '#fffef2';
        ctx.lineWidth = 3.0;
        ctx.beginPath();
        ctx.arc(0, 0, 13.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#fff9e6';
        for (const [sx, sy] of [[-5, -4], [4, -6], [6, 3], [-4, 5], [0, 0], [-1, -7]]) {
          ctx.beginPath();
          ctx.ellipse(sx, sy, 2.3, 1.4, sx * 0.3, 0, Math.PI * 2);
          ctx.fill();
        }
        // Specular glint
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.beginPath();
        ctx.ellipse(-5, -6, 3.2, 1.8, -0.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (tok.type === 'marigold') {
        // Sculpted 2-tier 2.5D Genda Phool rosette with bright ivory pickup rim
        ctx.rotate(time * 1.1 + tok.phase);
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4;
          ctx.fillStyle = '#ea6e0c';
          ctx.strokeStyle = '#fffef2';
          ctx.lineWidth = 2.0;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * 10.5, Math.sin(a) * 10.5, 6.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#ffb703';
          ctx.beginPath();
          ctx.arc(Math.cos(a) * 9.5, Math.sin(a) * 9.5, 4.2, 0, Math.PI * 2);
          ctx.fill();
        }
        const cg = ctx.createRadialGradient(-2, -2, 1, 0, 0, 7);
        cg.addColorStop(0, '#fff7c2');
        cg.addColorStop(1, '#ff8800');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(0, 0, 6.8, 0, Math.PI * 2);
        ctx.fill();
      } else if (tok.type === 'sugarcane') {
        // Glossy beveled emerald Harvest Star with bright ivory pickup rim (+4s bonus!)
        ctx.rotate(time * 1.5 + tok.phase);
        const sg = ctx.createLinearGradient(-16, -16, 16, 16);
        sg.addColorStop(0, '#6ff7b0');
        sg.addColorStop(0.5, '#22a367');
        sg.addColorStop(1, '#0e613c');
        ctx.fillStyle = sg;
        ctx.strokeStyle = '#fffef2';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const r = i % 2 === 0 ? 18.5 : 8.5;
          const a = (i * Math.PI) / 4;
          if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
          else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Facet highlight lines
        ctx.strokeStyle = 'rgba(220, 255, 224, 0.72)';
        ctx.lineWidth = 1.4;
        for (let i = 0; i < 8; i += 2) {
          const a = (i * Math.PI) / 4;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(a) * 16, Math.sin(a) * 16);
          ctx.stroke();
        }
        ctx.fillStyle = '#fffbd1';
        ctx.beginPath();
        ctx.arc(0, 0, 4.8, 0, Math.PI * 2);
        ctx.fill();
      } else if (tok.type === 'diya') {
        // Friendly cupped Diya badge with bright ivory pickup rim (clearly distinct from hazard lantern!)
        const dg = ctx.createRadialGradient(-4, -3, 2, 0, 2, 17);
        dg.addColorStop(0, '#5be7f5');
        dg.addColorStop(0.6, '#0fa3b1');
        dg.addColorStop(1, '#095663');
        ctx.fillStyle = dg;
        ctx.strokeStyle = '#fffef2';
        ctx.lineWidth = 3.0;
        ctx.beginPath();
        ctx.arc(0, 2, 16.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#f48c06';
        ctx.beginPath();
        ctx.moveTo(-10, 4); ctx.quadraticCurveTo(0, 14, 10, 4); ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#fff5bd';
        ctx.beginPath();
        ctx.moveTo(0, -11); ctx.quadraticCurveTo(6.5, -2, 0, 4); ctx.quadraticCurveTo(-6.5, -2, 0, -11);
        ctx.fill();
      } else if (tok.type === 'firki') {
        ctx.rotate(Math.sin(time * 3 + tok.phase) * 0.25);
        ctx.fillStyle = '#ffd166';
        ctx.strokeStyle = '#fffef2';
        ctx.lineWidth = 2.6;
        drawRoundRect(ctx, -14, -7, 28, 14, 3);
        ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#e03e52';
        drawRoundRect(ctx, -9, -11, 18, 22, 2);
        ctx.fill(); ctx.stroke();
        ctx.strokeStyle = '#fff7e6';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-9, -4); ctx.lineTo(9, -4);
        ctx.moveTo(-9, 1); ctx.lineTo(9, 1);
        ctx.moveTo(-9, 6); ctx.lineTo(9, 6);
        ctx.stroke();
      }

      // Rotating star glint on high-value tokens
      if (tok.type === 'diya' || tok.type === 'sugarcane' || tok.type === 'firki') {
        const gA = clamp(Math.sin(time * 6 + tok.phase), 0, 1);
        if (gA > 0.25) {
          ctx.globalAlpha = gA;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(10, -10, 2.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
        }
      }

      ctx.restore();
    }

    _drawEdgeChevron(ctx, x, y, dirRight, color) {
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = color;
      ctx.strokeStyle = '#fffaf0';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      if (dirRight) {
        ctx.moveTo(-10, -9); ctx.lineTo(4, 0); ctx.lineTo(-10, 9);
      } else {
        ctx.moveTo(10, -9); ctx.lineTo(-4, 0); ctx.lineTo(10, 9);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    _drawRivalKite(ctx, rk, time, bounds, worldW) {
      if (rk.x < -12) {
        this._drawEdgeChevron(ctx, 20, clamp(rk.y, 120, bounds.bottom), true, rk.palette.a);
        return;
      }
      if (rk.x > worldW + 12) {
        this._drawEdgeChevron(ctx, worldW - 20, clamp(rk.y, 120, bounds.bottom), false, rk.palette.a);
        return;
      }

      ctx.save();
      ctx.translate(rk.x, rk.y);
      ctx.rotate(Math.sin(time * 5 + rk.phase) * 0.12 + rk.vx * 0.0014);

      // Subtle dark drop-shadow so rival stands off clouds cleanly
      ctx.fillStyle = 'rgba(26, 20, 42, 0.22)';
      const s = rk.size * 0.92;
      ctx.beginPath();
      ctx.moveTo(2, -s + 4); ctx.lineTo(s * 0.92 + 2, 4); ctx.lineTo(2, s + 4); ctx.lineTo(-s * 0.92 + 2, 4);
      ctx.closePath();
      ctx.fill();

      // Sharp ribbon tail
      ctx.strokeStyle = shadeHex(rk.palette.tail, 0.85);
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, s * 0.92);
      ctx.quadraticCurveTo(Math.sin(time * 9 + rk.phase) * 14, s * 1.6, Math.sin(time * 6 + rk.phase) * 9, s * 2.15);
      ctx.stroke();

      // Twin notched fighter-kite bottom fins (distinct from Hero kite!)
      ctx.fillStyle = shadeHex(rk.palette.a, 0.8);
      ctx.beginPath();
      ctx.moveTo(0, s * 0.72); ctx.lineTo(-8, s * 1.24); ctx.lineTo(0, s * 1.02); ctx.lineTo(8, s * 1.24);
      ctx.closePath();
      ctx.fill();

      // 2.5D shaded diamond panels
      ctx.fillStyle = shadeHex(rk.palette.a, 1.06);
      ctx.beginPath();
      ctx.moveTo(0, -s); ctx.lineTo(s * 0.9, 0); ctx.lineTo(0, s); ctx.lineTo(-s * 0.9, 0);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = rk.palette.b;
      ctx.beginPath();
      ctx.moveTo(0, -s); ctx.lineTo(s * 0.9, 0); ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = shadeHex(rk.palette.b, 0.84);
      ctx.beginPath();
      ctx.moveTo(0, s); ctx.lineTo(-s * 0.9, 0); ctx.lineTo(0, 0);
      ctx.closePath();
      ctx.fill();

      // Heavy dark rival casing outline + subtle danger core chevron (DODGE cue!)
      ctx.strokeStyle = '#140b24';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(0, -s); ctx.lineTo(s * 0.9, 0); ctx.lineTo(0, s); ctx.lineTo(-s * 0.9, 0);
      ctx.closePath();
      ctx.stroke();

      // Cross spars
      ctx.strokeStyle = 'rgba(255, 245, 224, 0.72)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, -s); ctx.lineTo(0, s);
      ctx.moveTo(-s * 0.9, 0); ctx.quadraticCurveTo(0, -s * 0.48, s * 0.9, 0);
      ctx.stroke();

      // Crisp dark danger exclamation mark at center
      ctx.fillStyle = '#140b24';
      ctx.fillRect(-1.5, -6, 3, 7);
      ctx.beginPath();
      ctx.arc(0, 4.2, 1.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    _drawBird(ctx, b, time, worldW) {
      if (b.x < -12) {
        this._drawEdgeChevron(ctx, 20, b.y, true, '#5b6a8c');
        return;
      }
      if (b.x > worldW + 12) {
        this._drawEdgeChevron(ctx, worldW - 20, b.y, false, '#5b6a8c');
        return;
      }

      const flap = Math.sin(time * 13 + b.phase);
      const dir = b.vx >= 0 ? 1 : -1;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.scale(dir, 1);

      // Far wing (darker cool depth, bold hazard outline)
      ctx.fillStyle = '#cdd6e8';
      ctx.strokeStyle = '#181c36';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(2, -1);
      ctx.quadraticCurveTo(1, -15 * flap - 5, 11, -9 * flap - 3);
      ctx.quadraticCurveTo(6, -1, 2, -1);
      ctx.fill();
      ctx.stroke();

      // Tail fan
      ctx.fillStyle = '#e6ecf7';
      ctx.beginPath();
      ctx.moveTo(-10, 1); ctx.lineTo(-20, -4); ctx.lineTo(-17, 6); ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Shaded plump dove body (heavy dark contour = dodge!)
      const bodyGrad = ctx.createLinearGradient(0, -5, 0, 8);
      bodyGrad.addColorStop(0, '#fffdf9');
      bodyGrad.addColorStop(1, '#c8d3e8');
      ctx.fillStyle = bodyGrad;
      ctx.strokeStyle = '#181c36';
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.ellipse(0, 2, 13.5, 6.8, -0.08, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Head + eye + beak
      ctx.fillStyle = '#fffdf9';
      ctx.beginPath();
      ctx.arc(11, -3, 5.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#1f2544';
      ctx.beginPath();
      ctx.arc(13, -4, 1.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ff9914';
      ctx.beginPath();
      ctx.moveTo(15.5, -4); ctx.lineTo(22, -2); ctx.lineTo(15.5, 0.2); ctx.closePath();
      ctx.fill();

      // Near flapping wing with crisp white rim
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(-3, 0);
      ctx.quadraticCurveTo(-9, -19 * flap - 4, 8, -13 * flap - 2);
      ctx.quadraticCurveTo(3, -1, -3, 0);
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }

    _drawForegroundTerrace(ctx, worldW, worldH, groundY, anchor, kite, time, wind, nightAmt, stageNum, reducedEffects) {
      const tension = kite.tension;
      const snapped = kite.snapped;
      const wallTop = groundY;
      const deckTop = wallTop + 11;
      const rimColor = nightAmt > 0.5 ? '#9c6352' : '#f9cfa0';
      const rimSide = nightAmt > 0.5 ? '#6d413b' : '#dc7c4d';
      const deckTopColor = nightAmt > 0.5 ? '#4c3040' : '#bf5d3c';
      const deckBotColor = nightAmt > 0.5 ? '#26182c' : '#853927';

      // 1. Perspective terracotta courtyard deck gradient
      const deckGrad = ctx.createLinearGradient(0, deckTop, 0, worldH);
      deckGrad.addColorStop(0, deckTopColor);
      deckGrad.addColorStop(0.55, mixHex(deckTopColor, deckBotColor, 0.55));
      deckGrad.addColorStop(1, deckBotColor);
      ctx.fillStyle = deckGrad;
      ctx.fillRect(-30, wallTop, worldW + 60, worldH - wallTop + 40);

      // Subtle perspective flagstone courtyard lines converging toward horizon center
      ctx.strokeStyle = nightAmt > 0.5 ? 'rgba(255, 224, 180, 0.08)' : 'rgba(255, 232, 198, 0.16)';
      ctx.lineWidth = 1.4;
      const vanishX = anchor.x;
      const vanishY = wallTop - 160;
      for (let i = -8; i <= 8; i++) {
        const bx = anchor.x + i * Math.max(90, worldW * 0.1);
        ctx.beginPath();
        ctx.moveTo(vanishX + (bx - vanishX) * 0.6, deckTop);
        ctx.lineTo(bx, worldH + 20);
        ctx.stroke();
      }
      // Horizontal flagstone rows
      for (const ry of [deckTop + 18, deckTop + 44, deckTop + 76]) {
        if (ry < worldH) {
          ctx.beginPath();
          ctx.moveTo(-20, ry);
          ctx.lineTo(worldW + 20, ry);
          ctx.stroke();
        }
      }

      // Warm diagonal sunlight wash across left-center courtyard (daytime)
      if (nightAmt < 0.55) {
        const sunWash = ctx.createRadialGradient(anchor.x, wallTop + 26, 20, anchor.x, wallTop + 34, worldW * 0.34);
        sunWash.addColorStop(0, 'rgba(255, 232, 158, 0.24)');
        sunWash.addColorStop(1, 'rgba(255, 232, 158, 0)');
        ctx.fillStyle = sunWash;
        ctx.fillRect(0, wallTop, worldW, worldH - wallTop);
      }

      // 2. Beveled 2.5D stone parapet ledge (sunlit top face + shadowed front edge)
      ctx.fillStyle = rimSide;
      ctx.fillRect(-20, wallTop + 3, worldW + 40, 11);
      ctx.fillStyle = rimColor;
      ctx.fillRect(-20, wallTop - 4, worldW + 40, 8);
      // Ambient occlusion shadow cast beneath parapet lip onto terrace deck
      const ao = ctx.createLinearGradient(0, wallTop + 13, 0, wallTop + 28);
      ao.addColorStop(0, 'rgba(28, 14, 18, 0.32)');
      ao.addColorStop(1, 'rgba(28, 14, 18, 0)');
      ctx.fillStyle = ao;
      ctx.fillRect(-20, wallTop + 13, worldW + 40, 16);

      // 3. Prominently visible Andhra Chukkala Muggu positioned cleanly above the sleek bottom Tension Bar!
      const rx = anchor.x;
      const ry = wallTop + 34;
      this._drawChukkalaMuggu(ctx, rx, ry, nightAmt);

      // Flanking smaller Muggu medallions on wide desktop views so the courtyard feels opulent!
      if (worldW >= 820) {
        this._drawMiniMuggu(ctx, rx - 210, ry + 8, nightAmt);
        this._drawMiniMuggu(ctx, rx + 210, ry + 8, nightAmt);
      }

      // Three festive Gobbemmalu resting right around the center Muggu
      this._drawGobbemmalu(ctx, rx - 78, wallTop + 31, time);
      this._drawGobbemmalu(ctx, rx + 78, wallTop + 31, time + 0.8);
      this._drawGobbemmalu(ctx, rx + 106, wallTop + 26, time + 1.5);

      // Left courtyard prop: Shaded sugarcane bundle
      const leftPropX = Math.max(46, anchor.x - Math.min(285, worldW * 0.3));
      this._drawSugarcaneBundle(ctx, leftPropX, wallTop + 2, wind.vx);

      // Right courtyard props: Glossy overflowing Pongali Pot + glowing brass diya
      const rightPropX = Math.min(worldW - 64, anchor.x + Math.min(265, worldW * 0.28));
      this._drawPongaliPotAndDiya(ctx, rightPropX, wallTop + 2, time);

      // 4. Shaded swaying Mango-leaf & Marigold Toran garland along the parapet front edge
      const step = 38;
      ctx.strokeStyle = '#1b5134';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-10, wallTop + 10);
      for (let x = -10; x <= worldW + 20; x += step) {
        const sag = 8 + Math.sin(time * 2 + x * 0.04) * 2;
        ctx.quadraticCurveTo(x + step * 0.5, wallTop + 10 + sag, x + step, wallTop + 10);
      }
      ctx.stroke();
      for (let x = 14; x < worldW; x += step) {
        ctx.fillStyle = '#1f7a44';
        ctx.beginPath();
        ctx.moveTo(x - 4.5, wallTop + 11);
        ctx.lineTo(x + 4.5, wallTop + 11);
        ctx.lineTo(x, wallTop + 23);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#38a862';
        ctx.beginPath();
        ctx.moveTo(x - 2, wallTop + 11);
        ctx.lineTo(x + 1, wallTop + 11);
        ctx.lineTo(x, wallTop + 20);
        ctx.closePath();
        ctx.fill();

        const mColor = Math.floor(x / step) % 2 === 0 ? '#ff9914' : '#ffd166';
        ctx.fillStyle = mColor;
        ctx.beginPath();
        ctx.arc(x + step * 0.5, wallTop + 13, 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff5cf';
        ctx.beginPath();
        ctx.arc(x + step * 0.5 - 1.5, wallTop + 11.5, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // 4b. Unobstructed, 2.4x larger Bhogi Mantalu bonfire drawn AFTER the toran!
      if (stageNum === 1 || nightAmt >= 0.3) {
        const fireX = worldW < 700
          ? Math.max(82, rx - 122)
          : Math.max(115, rx - 160);
        this._drawBhogiBonfire(ctx, fireX, wallTop + 34, time, nightAmt, wind.vx, reducedEffects);
      }

      // 5. Upgraded bright 2.5D Stylized Kite Flier with face & animated arm holding firki spool
      this._drawKiteFlier(ctx, anchor, kite, wind, time, tension, snapped);
    }

    _drawChukkalaMuggu(ctx, rx, ry, nightAmt) {
      ctx.save();
      ctx.translate(rx, ry);
      ctx.scale(1, 0.34);

      // Soft chalk glow base for contrast on terracotta deck
      const baseGlow = ctx.createRadialGradient(0, 0, 14, 0, 0, 68);
      baseGlow.addColorStop(0, nightAmt > 0.5 ? 'rgba(255, 214, 102, 0.25)' : 'rgba(255, 250, 232, 0.28)');
      baseGlow.addColorStop(1, 'rgba(255, 250, 232, 0)');
      ctx.fillStyle = baseGlow;
      ctx.beginPath();
      ctx.arc(0, 0, 68, 0, Math.PI * 2);
      ctx.fill();

      // Double diamond rice-flour frame
      ctx.strokeStyle = 'rgba(255, 252, 244, 0.88)';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(0, -60); ctx.lineTo(60, 0); ctx.lineTo(0, 60); ctx.lineTo(-60, 0); ctx.closePath();
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 214, 102, 0.72)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -48); ctx.lineTo(48, 0); ctx.lineTo(0, 48); ctx.lineTo(-48, 0); ctx.closePath();
      ctx.stroke();

      // 8-petal lotus loop with traditional chukkalu dots
      for (let i = 0; i < 8; i++) {
        ctx.rotate(Math.PI / 4);
        ctx.strokeStyle = '#fffcf5';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.ellipse(30, 0, 20, 10, 0, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = '#fffcf5';
        ctx.beginPath();
        ctx.arc(43, 0, 2.8, 0, Math.PI * 2);
        ctx.arc(17, 0, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }

      // Rich Pasupu-Kumkum core
      ctx.fillStyle = '#ffbe0b';
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#d62246';
      ctx.beginPath();
      ctx.arc(0, 0, 10.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff9e6';
      ctx.beginPath();
      ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    _drawMiniMuggu(ctx, rx, ry, nightAmt) {
      ctx.save();
      ctx.translate(rx, ry);
      ctx.scale(1, 0.34);
      ctx.globalAlpha = nightAmt > 0.5 ? 0.65 : 0.78;
      ctx.strokeStyle = '#fffaf0';
      ctx.lineWidth = 2.6;
      for (let i = 0; i < 6; i++) {
        ctx.rotate(Math.PI / 3);
        ctx.beginPath();
        ctx.ellipse(18, 0, 11, 5.5, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      ctx.arc(0, 0, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e03e52';
      ctx.beginPath();
      ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    _drawGobbemmalu(ctx, x, y, time) {
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = 'rgba(26, 14, 18, 0.3)';
      ctx.beginPath();
      ctx.ellipse(0, 3, 12, 3.8, 0, 0, Math.PI * 2);
      ctx.fill();

      const g = ctx.createLinearGradient(-9, -8, 9, 4);
      g.addColorStop(0, '#78563a');
      g.addColorStop(1, '#432d1c');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-10, 3);
      ctx.quadraticCurveTo(0, -12, 10, 3);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      ctx.arc(0, -5, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e03e52';
      ctx.beginPath();
      ctx.arc(0, -5.5, 2, 0, Math.PI * 2);
      ctx.fill();

      const sway = Math.sin(time * 3 + x) * 0.6;
      ctx.fillStyle = '#ff9914';
      ctx.beginPath();
      ctx.ellipse(-3 + sway, -9.5, 3, 1.7, -0.4, 0, Math.PI * 2);
      ctx.ellipse(3 + sway, -9.5, 3, 1.7, 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    _drawBhogiBonfire(ctx, x, y, time, nightAmt, windVx, reducedEffects) {
      if (x < 38) return;
      ctx.save();
      ctx.translate(x, y);
      const scale = 2.4;
      const flickA = Math.sin(time * 13) * 3.8;
      const flickB = Math.cos(time * 17.5 + 1.2) * 3.0;
      const lean = (windVx || 0) * 6;

      // Dynamic warm firelight wash bouncing onto the terracotta courtyard!
      const glowR = 96 + nightAmt * 50;
      const halo = ctx.createRadialGradient(0, -24, 10, 0, -24, glowR);
      halo.addColorStop(0, nightAmt > 0.3 ? 'rgba(255, 190, 68, 0.72)' : 'rgba(255, 198, 84, 0.48)');
      halo.addColorStop(0.5, 'rgba(255, 118, 36, 0.18)');
      halo.addColorStop(1, 'rgba(255, 110, 40, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, -24, glowR, 0, Math.PI * 2);
      ctx.fill();

      // Soft curling wind-drifted smoke wisps (light single wisp when reducedEffects is ON)
      const smokeCount = reducedEffects ? 1 : 4;
      for (let i = 0; i < smokeCount; i++) {
        const prog = ((time * 0.42 + i * (1 / smokeCount)) % 1);
        const sy = -78 - prog * 74;
        const sx = (windVx || 0) * prog * 48 + Math.sin(time * 2.1 + i * 1.9) * (6 + prog * 14);
        const sr = 10 + prog * 18;
        ctx.globalAlpha = (1 - prog) * (reducedEffects ? 0.14 : 0.28);
        ctx.fillStyle = nightAmt > 0.45 ? '#b4a5bd' : '#efe3d6';
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      ctx.save();
      ctx.scale(scale, scale);

      // River-stone base ring
      ctx.fillStyle = 'rgba(26, 14, 18, 0.3)';
      ctx.beginPath();
      ctx.ellipse(0, 3, 21, 5.2, 0, 0, Math.PI * 2);
      ctx.fill();
      for (const [sx, sy, rx] of [[-15, 2, 5.6], [-6, 3.2, 5.8], [4, 3.2, 5.8], [14, 2, 5.5]]) {
        ctx.fillStyle = '#5c4b47';
        ctx.beginPath();
        ctx.ellipse(sx, sy, rx, 3.1, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#8b746c';
        ctx.beginPath();
        ctx.ellipse(sx - 1, sy - 0.9, rx * 0.48, 1.3, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Stacked firewood logs with ember-lit core
      ctx.strokeStyle = '#3f2212';
      ctx.lineWidth = 5.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-16, 1); ctx.lineTo(14, -7);
      ctx.moveTo(16, 1); ctx.lineTo(-14, -7);
      ctx.moveTo(-11, 2); ctx.lineTo(11, -3);
      ctx.stroke();

      // Side flickering flame tongue (left)
      ctx.fillStyle = '#ff6b14';
      ctx.beginPath();
      ctx.moveTo(-13, -3);
      ctx.quadraticCurveTo(-15 + lean * 0.25, -18 + flickB * 0.35, -7 + lean * 0.35, -26 + flickB * 0.5);
      ctx.quadraticCurveTo(-2, -16, -2, -3);
      ctx.closePath();
      ctx.fill();

      // Side flickering flame tongue (right)
      ctx.fillStyle = '#ff6b14';
      ctx.beginPath();
      ctx.moveTo(2, -3);
      ctx.quadraticCurveTo(6 + lean * 0.25, -18 - flickB * 0.3, 9 + lean * 0.4, -27 - flickB * 0.45);
      ctx.quadraticCurveTo(15, -16, 13, -3);
      ctx.closePath();
      ctx.fill();

      // Main crimson-orange Bhogi flame
      const fGrad = ctx.createLinearGradient(0, -39, 0, -2);
      fGrad.addColorStop(0, '#ffae22');
      fGrad.addColorStop(0.55, '#ff6d14');
      fGrad.addColorStop(1, '#c92a1a');
      ctx.fillStyle = fGrad;
      ctx.beginPath();
      ctx.moveTo(-14, -2);
      ctx.quadraticCurveTo(-11, -24 + flickA * 0.4, lean * 0.55, -39 + flickA);
      ctx.quadraticCurveTo(11, -22 - flickA * 0.4, 14, -2);
      ctx.closePath();
      ctx.fill();

      // Bright golden-white flickering inner core
      ctx.fillStyle = '#fff08a';
      ctx.beginPath();
      ctx.moveTo(-7.8, -2);
      ctx.quadraticCurveTo(-4.5, -18, lean * 0.3, -27 + flickA * 0.65);
      ctx.quadraticCurveTo(4.5, -18, 7.8, -2);
      ctx.closePath();
      ctx.fill();

      ctx.restore();

      // Rising glowing embers (suppressed when reducedEffects is ON!)
      if (!reducedEffects) {
        for (let i = 0; i < 6; i++) {
          const ey = -((time * 48 + i * 22) % 92) - 42;
          const ex = Math.sin(time * 4.5 + i * 1.9) * 18 + (windVx || 0) * (-ey * 0.14);
          ctx.globalAlpha = clamp(1 - (-ey - 42) / 92, 0, 1);
          ctx.fillStyle = i % 2 === 0 ? '#fff5b8' : '#ffb703';
          ctx.beginPath();
          ctx.arc(ex, ey, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      ctx.restore();
    }

    _drawSugarcaneBundle(ctx, x, y, windVx) {
      ctx.save();
      ctx.translate(x, y);
      // Contact shadow
      ctx.fillStyle = 'rgba(26, 14, 18, 0.25)';
      ctx.beginPath();
      ctx.ellipse(0, 4, 20, 5, 0, 0, Math.PI * 2);
      ctx.fill();

      for (let i = -1; i <= 1; i++) {
        ctx.strokeStyle = i === 0 ? '#24945e' : '#1b7348';
        ctx.lineWidth = 7;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(i * 6.5, 4);
        ctx.lineTo(i * 10.5 + windVx * 4, -58);
        ctx.stroke();

        // Sunlit highlight edge
        ctx.strokeStyle = '#6fe08f';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(i * 6.5 - 2, 2);
        ctx.lineTo(i * 10.5 - 2 + windVx * 4, -56);
        ctx.stroke();

        // Nodes
        ctx.strokeStyle = '#d9ffbe';
        ctx.lineWidth = 2;
        for (let k = 12; k < 52; k += 13) {
          ctx.beginPath();
          ctx.moveTo(i * 6.5 - 3 + (i * k) / 14, -k);
          ctx.lineTo(i * 6.5 + 3.5 + (i * k) / 14, -k);
          ctx.stroke();
        }
      }
      // Tied crimson silk bow ribbon
      ctx.strokeStyle = '#e03e52';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(-11, -24); ctx.lineTo(11, -24);
      ctx.stroke();

      // Arching leafy sugarcane crown
      ctx.strokeStyle = '#2ca56d';
      ctx.lineWidth = 2.8;
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(windVx * 4, -56);
        ctx.quadraticCurveTo(s * 18 + windVx * 6, -70, s * 26 + windVx * 8, -48);
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawPongaliPotAndDiya(ctx, x, y, time) {
      ctx.save();
      ctx.translate(x, y);

      // Soft contact shadow
      ctx.fillStyle = 'rgba(26, 14, 18, 0.25)';
      ctx.beginPath();
      ctx.ellipse(6, 4, 28, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Rising steam wisps
      ctx.strokeStyle = 'rgba(255, 252, 245, 0.58)';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      for (let i = -1; i <= 1; i++) {
        const lift = (time * 18 + (i + 1) * 9) % 26;
        ctx.globalAlpha = clamp(1 - lift / 26, 0, 0.65);
        ctx.beginPath();
        ctx.moveTo(i * 4, -29 - lift * 0.4);
        ctx.quadraticCurveTo(i * 7 + Math.sin(time * 4 + i) * 4, -40 - lift * 0.7, i * 2, -48 - lift);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Glossy 2.5D clay Pongali pot
      const pGrad = ctx.createRadialGradient(-5, -15, 2, 0, -10, 18);
      pGrad.addColorStop(0, '#f28b5a');
      pGrad.addColorStop(0.55, '#c4522a');
      pGrad.addColorStop(1, '#7a2b14');
      ctx.fillStyle = pGrad;
      ctx.strokeStyle = '#4e1b0d';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, -10, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Turmeric band & kumkum dots
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, -10, 16, 0.12 * Math.PI, 0.88 * Math.PI);
      ctx.stroke();

      // Mango leaves around neck
      ctx.fillStyle = '#268a4d';
      ctx.beginPath();
      ctx.moveTo(-10, -22); ctx.lineTo(-18, -15); ctx.lineTo(-8, -17); ctx.closePath();
      ctx.moveTo(10, -22); ctx.lineTo(18, -15); ctx.lineTo(8, -17); ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#fff3cf';
      ctx.fillRect(-8, -27, 16, 6);
      ctx.strokeStyle = '#4e1b0d';
      ctx.lineWidth = 1.6;
      ctx.strokeRect(-8, -27, 16, 6);

      // Creamy overflowing Pongali sweet rice
      ctx.fillStyle = '#fffef7';
      ctx.beginPath();
      ctx.ellipse(0, -28, 10, 4.5, 0, 0, Math.PI * 2);
      ctx.ellipse(-6.5, -24, 3.6, 5.4, -0.2, 0, Math.PI * 2);
      ctx.ellipse(6.5, -24, 3.4, 4.8, 0.2, 0, Math.PI * 2);
      ctx.fill();

      // Glowing brass terrace Diya
      const flick = Math.sin(time * 12) * 1.4;
      ctx.fillStyle = 'rgba(255, 224, 128, 0.42)';
      ctx.beginPath();
      ctx.arc(28, -9, 18 + flick * 0.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f48c06';
      ctx.beginPath();
      ctx.moveTo(19, -1); ctx.quadraticCurveTo(28, 7, 37, -1); ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fff8c4';
      ctx.beginPath();
      ctx.ellipse(28, -8, 3.4, 5.8 + flick * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    _drawKiteFlier(ctx, anchor, kite, wind, time, tension, snapped) {
      const fx = anchor.x - 20;
      const fy = anchor.y + 34;
      const lookDir = clamp((kite.x - fx) / 220, -1, 1);
      const tNorm = clamp((tension || 0) / 100, 0, 1);
      const pullBob = snapped ? 0 : Math.sin(time * (3.2 + tNorm * 10)) * (1.2 + tNorm * 2.8);
      const armReach = kite.isSlack ? 3.5 : -2.5 * tNorm;
      ctx.save();

      // Ground contact shadow beneath feet
      ctx.fillStyle = 'rgba(26, 14, 18, 0.28)';
      ctx.beginPath();
      ctx.ellipse(fx, fy + 2, 19, 5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Bright festive fluttering marigold-gold Angavastram scarf
      const scarfSway = wind.vx * 24 + Math.sin(time * 6) * 5;
      ctx.strokeStyle = '#e03e52';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(fx - 4, fy - 38);
      ctx.quadraticCurveTo(fx - 17 + scarfSway * 0.55, fy - 24, fx - 27 + scarfSway, fy - 11);
      ctx.stroke();
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(fx - 4, fy - 36);
      ctx.quadraticCurveTo(fx - 16 + scarfSway * 0.55, fy - 23, fx - 25 + scarfSway, fy - 10);
      ctx.stroke();

      // Bright festive Peacock-Teal & Gold Kurta (pops crisply against terracotta!)
      const kGrad = ctx.createLinearGradient(fx - 13, fy - 44, fx + 13, fy);
      kGrad.addColorStop(0, '#28b8c7');
      kGrad.addColorStop(0.55, '#0fa3b1');
      kGrad.addColorStop(1, '#096a78');
      ctx.fillStyle = kGrad;
      ctx.strokeStyle = '#18243d';
      ctx.lineWidth = 1.8;
      drawRoundRect(ctx, fx - 12.5, fy - 44, 25, 36, [11, 11, 4, 4]);
      ctx.fill();
      ctx.stroke();
      // Ivory dhoti hem
      ctx.fillStyle = '#fff5df';
      drawRoundRect(ctx, fx - 11.5, fy - 11, 23, 12, [2, 2, 4, 4]);
      ctx.fill();
      ctx.stroke();
      // Golden kurta zari trim
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(fx - 11.5, fy - 13, 23, 2.8);

      // Left balancing arm reacting gently with breeze
      ctx.strokeStyle = '#0c8896';
      ctx.lineWidth = 5.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(fx - 10, fy - 35);
      ctx.quadraticCurveTo(fx - 16, fy - 28 + pullBob * 0.6, fx - 14 - lookDir * 3, fy - 20 + pullBob * 0.5);
      ctx.stroke();

      // Warm skin-toned head tilted subtly toward the kite with simple expressive face
      ctx.save();
      ctx.translate(fx, fy - 54);
      ctx.rotate(lookDir * 0.16 - 0.08);
      ctx.fillStyle = '#f2be91';
      ctx.strokeStyle = '#2d1c16';
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.arc(0, 0, 10.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Festive dark hair cap with warm sunlit sheen
      ctx.fillStyle = '#231c2e';
      ctx.beginPath();
      ctx.arc(-1, -3, 10.6, Math.PI * 0.96, Math.PI * 2.02);
      ctx.closePath();
      ctx.fill();
      // Eyes looking up toward the kite
      const exOff = lookDir * 1.8;
      ctx.fillStyle = '#1f1624';
      ctx.beginPath();
      ctx.arc(-2.5 + exOff, -0.5, 1.4, 0, Math.PI * 2);
      ctx.arc(4.2 + exOff, -0.5, 1.4, 0, Math.PI * 2);
      ctx.fill();
      // Subtle festive kumkum tilakam dot on forehead
      ctx.fillStyle = '#e03e52';
      ctx.beginPath();
      ctx.arc(0.8 + exOff * 0.6, -4.6, 1.25, 0, Math.PI * 2);
      ctx.fill();
      // Rosy cheek tint
      ctx.fillStyle = 'rgba(232, 108, 108, 0.35)';
      ctx.beginPath();
      ctx.ellipse(-4.5 + exOff * 0.5, 2.5, 2, 1.1, 0, 0, Math.PI * 2);
      ctx.ellipse(6.0 + exOff * 0.5, 2.5, 2, 1.1, 0, 0, Math.PI * 2);
      ctx.fill();
      // Joyful smile (turns focused flat/oh at >75% danger tension!)
      ctx.strokeStyle = '#5c2c24';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      if (tNorm > 0.75 && !snapped) {
        ctx.ellipse(1 + exOff, 4.6, 2.2, 1.6, 0, 0, Math.PI * 2);
      } else {
        ctx.arc(1 + exOff, 2.4, 3.6, 0.15 * Math.PI, 0.85 * Math.PI);
      }
      ctx.stroke();
      ctx.restore();

      // Animated pulling arm holding firki spool right near anchor
      const elbowX = fx + 15 + lookDir * 4;
      const elbowY = fy - 37 + pullBob + armReach;
      ctx.strokeStyle = '#0c8896';
      ctx.lineWidth = 6.2;
      ctx.beginPath();
      ctx.moveTo(fx + 8, fy - 36);
      ctx.quadraticCurveTo(elbowX, elbowY, anchor.x, anchor.y + pullBob * 0.4);
      ctx.stroke();
      // Hand
      ctx.fillStyle = '#f2be91';
      ctx.beginPath();
      ctx.arc(anchor.x - 1, anchor.y + pullBob * 0.4, 3.8, 0, Math.PI * 2);
      ctx.fill();

      // 3D beveled spinning wooden Firki / Charkhi spool
      ctx.save();
      ctx.translate(anchor.x, anchor.y + pullBob * 0.4);
      ctx.rotate(snapped ? 0 : time * (1.2 + tension * 0.08));
      ctx.fillStyle = '#e09f2d';
      ctx.strokeStyle = '#3b1724';
      ctx.lineWidth = 1.8;
      drawRoundRect(ctx, -11, -5.5, 22, 11, 2);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff5dc';
      drawRoundRect(ctx, -6.5, -9, 13, 18, 1.5);
      ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(224, 159, 45, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-6, -3); ctx.lineTo(6, -3);
      ctx.moveTo(-6, 3); ctx.lineTo(6, 3);
      ctx.stroke();
      ctx.restore();

      ctx.restore();
    }

    _drawString(ctx, anchor, kite, wind, time, highContrast) {
      // Purely visual catenary + slack drape (does NOT affect physics, collisions, or controls)
      const dx = kite.x - anchor.x;
      const dy = kite.y - anchor.y;
      const dist = Math.max(1, Math.hypot(dx, dy));
      const tNorm = clamp(kite.tension / 100, 0, 1);
      const looseness = 1 - tNorm;
      const color = tensionColor(kite.tension);

      // Weight 1.0 when kite is overhead (dx ≈ 0), 0.0 when far left/right
      const overheadWeight = 1 - clamp(Math.abs(dx) / Math.max(120, Math.abs(dy) * 0.9), 0, 1);
      const horizWeight = 1 - overheadWeight * 0.45;
      const drapeScale = Math.min(115, dist * 0.36);
      const looseFactor = Math.min(1.55, Math.pow(looseness, 1.1) + (kite.isSlack ? 0.55 : 0));

      // Gentle breeze flutter on loose line + high-frequency buzz when taut (>62%)
      const flutter = looseFactor > 0.2 ? Math.sin(time * 4.2) * (3 + looseFactor * 5) : 0;
      const vibAmp = tNorm > 0.62 ? Math.sin(time * 58) * ((tNorm - 0.62) * 14) : 0;
      const perpX = -dy / dist;
      const perpY = dx / dist;

      // Downward catenary sag (strong on horizontal/far strings) + smooth bow when overhead
      const sagY = drapeScale * (0.48 + 0.52 * horizWeight) * looseFactor;
      const windXScale = clamp(Math.abs(dy) / 160, 0.25, 1.0);
      const windPushX = wind.vx * drapeScale * 0.68 * windXScale * looseFactor;
      // Graceful C-curve bow when overhead (avoids cancelling at the midpoint!)
      const bowX = drapeScale * 0.58 * overheadWeight * looseFactor;

      const p1x = anchor.x + dx * 0.33;
      const p1y = anchor.y + dy * 0.33;
      const p2x = anchor.x + dx * 0.67;
      const p2y = anchor.y + dy * 0.67;

      const c1x = p1x + windPushX * 0.85 + bowX * 1.1 + flutter * overheadWeight + perpX * vibAmp;
      const c1y = Math.min(anchor.y + 28, p1y + sagY * 1.05 + flutter * (1 - overheadWeight) * 0.35 + perpY * vibAmp);
      const c2x = p2x + windPushX * 0.95 + bowX * 0.72 - flutter * overheadWeight * 0.35 + perpX * vibAmp;
      const c2y = Math.min(anchor.y + 28, p2y + sagY * 0.95 - flutter * (1 - overheadWeight) * 0.15 + perpY * vibAmp);

      const traceCurve = () => {
        ctx.beginPath();
        ctx.moveTo(anchor.x, anchor.y);
        ctx.bezierCurveTo(c1x, c1y, c2x, c2y, kite.x, kite.y);
      };

      ctx.save();
      if (tNorm > 0.62) {
        ctx.strokeStyle = `rgba(255, 62, 86, ${(tNorm - 0.62) * 0.95})`;
        ctx.lineWidth = highContrast ? 8.5 : 6.5;
        traceCurve();
        ctx.stroke();
      } else if (kite.isSlack) {
        // Cool teal shimmer while actively releasing line
        ctx.strokeStyle = 'rgba(46, 196, 212, 0.35)';
        ctx.lineWidth = 5;
        traceCurve();
        ctx.stroke();
      }

      ctx.strokeStyle = highContrast ? 'rgba(18, 22, 48, 0.78)' : 'rgba(26, 33, 66, 0.38)';
      ctx.lineWidth = highContrast ? 5.2 : 3.2;
      traceCurve();
      ctx.stroke();

      ctx.strokeStyle = color;
      ctx.lineWidth = (highContrast ? 3.0 : 2.0) + tNorm * 1.1;
      traceCurve();
      ctx.stroke();
      ctx.restore();
    }

    _drawLooseString(ctx, points) {
      if (!points || points.length < 2) return;
      ctx.save();
      ctx.strokeStyle = '#ff9aa2';
      ctx.lineWidth = 2.2;
      traceSmoothChain(ctx, points);
      ctx.stroke();
      ctx.restore();
    }

    _drawRibbon(ctx, chain, color, baseWidth) {
      if (!chain || chain.length < 2) return;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      // Dark thin edge shadow behind ribbon for silky 2.5D separation
      ctx.strokeStyle = 'rgba(26, 20, 42, 0.28)';
      ctx.lineWidth = baseWidth + 2;
      traceSmoothChain(ctx, chain);
      ctx.stroke();
      // Main vibrant ribbon
      ctx.strokeStyle = color;
      ctx.lineWidth = baseWidth;
      traceSmoothChain(ctx, chain);
      ctx.stroke();
      // Glossy inner highlight stripe
      ctx.strokeStyle = 'rgba(255, 250, 232, 0.48)';
      ctx.lineWidth = Math.max(1, baseWidth * 0.28);
      traceSmoothChain(ctx, chain);
      ctx.stroke();
      ctx.restore();
    }

    _drawKiteTrail(ctx, trail, livery) {
      if (trail.length < 2) return;
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 1; i < trail.length; i++) {
        const a = (i / trail.length) * 0.28;
        ctx.strokeStyle = livery.accent;
        ctx.globalAlpha = a;
        ctx.lineWidth = (i / trail.length) * 14;
        ctx.beginPath();
        ctx.moveTo(trail[i - 1].x, trail[i - 1].y);
        ctx.lineTo(trail[i].x, trail[i].y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.restore();
    }

    _drawKitePattern(ctx, s, livery) {
      const pat = livery.pattern || 'sunburst';
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(0, -s); ctx.lineTo(s, 0); ctx.lineTo(0, s); ctx.lineTo(-s, 0);
      ctx.closePath();
      if (typeof ctx.clip === 'function') ctx.clip();

      if (pat === 'peacock') {
        // Iridescent peacock feather eye-spots on upper panels
        for (const side of [-1, 1]) {
          const ex = side * s * 0.36;
          const ey = -s * 0.14;
          ctx.fillStyle = '#ffe89c';
          ctx.beginPath();
          ctx.ellipse(ex, ey, s * 0.21, s * 0.15, side * -0.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#26a66b';
          ctx.beginPath();
          ctx.ellipse(ex, ey, s * 0.14, s * 0.1, side * -0.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#0b2545';
          ctx.beginPath();
          ctx.arc(ex, ey, s * 0.065, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = 'rgba(255, 232, 156, 0.5)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(0, s * 0.28, s * 0.36, 0, Math.PI * 2);
        ctx.stroke();
      } else if (pat === 'blaze') {
        // Bold saffron/gold flame chevrons sweeping outward
        for (let i = 0; i < 3; i++) {
          const off = -s * 0.36 + i * s * 0.32;
          ctx.strokeStyle = i === 1 ? '#fff7d6' : '#ffd166';
          ctx.lineWidth = i === 1 ? 2.6 : 1.8;
          ctx.beginPath();
          ctx.moveTo(-s * 0.72, off + s * 0.22);
          ctx.lineTo(0, off - s * 0.18);
          ctx.lineTo(s * 0.72, off + s * 0.22);
          ctx.stroke();
        }
      } else if (pat === 'rainbow') {
        // Vibrant diagonal festival prism bands
        const bands = ['#e03e52', '#ff9914', '#ffd166', '#26a66b', '#0fa3b1', '#7b2cbf'];
        const bw = (s * 2.4) / bands.length;
        ctx.rotate(-Math.PI / 4);
        for (let i = 0; i < bands.length; i++) {
          ctx.fillStyle = bands[i];
          ctx.fillRect(-s * 1.4, -s * 1.2 + i * bw, s * 2.8, bw + 0.8);
        }
      } else if (pat === 'royal') {
        // Traditional diamond filigree lattice + antique gold border dots
        ctx.strokeStyle = 'rgba(255, 209, 102, 0.68)';
        ctx.lineWidth = 1.4;
        for (const r of [s * 0.68, s * 0.44]) {
          ctx.beginPath();
          ctx.moveTo(0, -r); ctx.lineTo(r, 0); ctx.lineTo(0, r); ctx.lineTo(-r, 0);
          ctx.closePath();
          ctx.stroke();
        }
        ctx.fillStyle = '#ffd166';
        for (const [dx, dy] of [[0, -s * 0.56], [s * 0.56, 0], [0, s * 0.56], [-s * 0.56, 0]]) {
          ctx.beginPath();
          ctx.arc(dx, dy, s * 0.06, 0, Math.PI * 2);
          ctx.fill();
        }
      } else {
        // Subtle sunlit paper-grain sheen on default kites
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
        ctx.lineWidth = 1;
        for (const d of [-10, -4, 2]) {
          ctx.beginPath();
          ctx.moveTo(4, -s + 14 + d);
          ctx.lineTo(s - 10 + d * 0.6, -4);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    _drawPlayerKite(ctx, kite, livery, time, nightAmt) {
      // Smooth curved 2.5D silk ribbons trailing behind (cosmetic tail palette per kite!)
      const leftCol = (livery.tailColors && livery.tailColors[1]) || livery.ribbon;
      const rightCol = (livery.tailColors && livery.tailColors[3]) || livery.tailB || livery.ribbon;
      this._drawRibbon(ctx, kite.ribbonLeft, leftCol, 3.8);
      this._drawRibbon(ctx, kite.ribbonRight, rightCol, 3.8);
      this._drawRibbon(ctx, kite.tail, livery.tailA, livery.royalTrim ? 6.2 : 5.4);

      // Subtle hero halo so your kite ALWAYS stands out cleanly from rivals & clouds
      ctx.save();
      const auraR = nightAmt > 0.4 ? 54 : 46;
      const aura = ctx.createRadialGradient(kite.x, kite.y, 12, kite.x, kite.y, auraR);
      aura.addColorStop(0, nightAmt > 0.4 ? 'rgba(255, 224, 150, 0.38)' : 'rgba(255, 252, 238, 0.42)');
      aura.addColorStop(1, 'rgba(255, 252, 238, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(kite.x, kite.y, auraR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Calm Breeze Shield bubble (Diya Charm / Master Flyer reward)
      if (kite.shieldTimer > 0 && !kite.snapped) {
        ctx.save();
        const r = 44 + Math.sin(time * 8) * 3;
        const sg = ctx.createRadialGradient(kite.x - 10, kite.y - 10, 6, kite.x, kite.y, r);
        sg.addColorStop(0, 'rgba(220, 255, 255, 0.28)');
        sg.addColorStop(0.75, 'rgba(15, 210, 224, 0.14)');
        sg.addColorStop(1, 'rgba(15, 210, 224, 0.5)');
        ctx.fillStyle = sg;
        ctx.strokeStyle = 'rgba(110, 240, 255, 0.92)';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(kite.x, kite.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      ctx.save();
      ctx.translate(kite.x, kite.y);
      const jitter = kite.tension > 72 && !kite.snapped ? Math.sin(time * 65) * 0.045 : 0;
      ctx.rotate(kite.tilt + jitter);

      const s = 31; // Hero scale clearly larger than rival kites!

      // Soft cast drop shadow behind paper kite
      ctx.fillStyle = 'rgba(26, 20, 42, 0.24)';
      ctx.beginPath();
      ctx.moveTo(4, -s + 6); ctx.lineTo(s + 4, 6); ctx.lineTo(4, s + 6); ctx.lineTo(-s + 4, 6);
      ctx.closePath();
      ctx.fill();

      // Layered 2.5D swallowtail bottom triangle
      ctx.fillStyle = shadeHex(livery.tailA, 0.85);
      ctx.strokeStyle = livery.outline;
      ctx.lineWidth = 2.2;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(0, s - 6);
      ctx.lineTo(-12.5, s + 15);
      ctx.lineTo(0, s + 8);
      ctx.lineTo(12.5, s + 15);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // 4 Beveled 2.5D shaded paper facets (simulating bowed tensioned kite paper!)
      const gTL = ctx.createLinearGradient(-s, -s, 0, 0);
      gTL.addColorStop(0, shadeHex(livery.topLeft, 1.15));
      gTL.addColorStop(1, shadeHex(livery.topLeft, 0.92));
      ctx.fillStyle = gTL;
      ctx.beginPath();
      ctx.moveTo(0, -s); ctx.lineTo(-s, 0); ctx.lineTo(0, 0); ctx.closePath();
      ctx.fill();

      const gTR = ctx.createLinearGradient(0, -s, s, 0);
      gTR.addColorStop(0, shadeHex(livery.topRight, 1.24));
      gTR.addColorStop(1, livery.topRight);
      ctx.fillStyle = gTR;
      ctx.beginPath();
      ctx.moveTo(0, -s); ctx.lineTo(s, 0); ctx.lineTo(0, 0); ctx.closePath();
      ctx.fill();

      const gBL = ctx.createLinearGradient(-s, 0, 0, s);
      gBL.addColorStop(0, livery.bottomLeft);
      gBL.addColorStop(1, shadeHex(livery.bottomLeft, 0.78));
      ctx.fillStyle = gBL;
      ctx.beginPath();
      ctx.moveTo(0, s); ctx.lineTo(-s, 0); ctx.lineTo(0, 0); ctx.closePath();
      ctx.fill();

      const gBR = ctx.createLinearGradient(0, 0, s, s);
      gBR.addColorStop(0, shadeHex(livery.bottomRight, 0.94));
      gBR.addColorStop(1, shadeHex(livery.bottomRight, 0.7));
      ctx.fillStyle = gBR;
      ctx.beginPath();
      ctx.moveTo(0, s); ctx.lineTo(s, 0); ctx.lineTo(0, 0); ctx.closePath();
      ctx.fill();

      // Unique cosmetic body pattern clipped cleanly to diamond paper
      this._drawKitePattern(ctx, s, livery);

      // Crisp double outer border (outer dark ink + fine warm gold edge rim)
      ctx.strokeStyle = livery.outline;
      ctx.lineWidth = livery.royalTrim ? 3.4 : 3;
      ctx.beginPath();
      ctx.moveTo(0, -s); ctx.lineTo(s, 0); ctx.lineTo(0, s); ctx.lineTo(-s, 0);
      ctx.closePath();
      ctx.stroke();

      ctx.strokeStyle = livery.royalTrim ? 'rgba(255, 209, 102, 0.92)' : 'rgba(255, 245, 210, 0.52)';
      ctx.lineWidth = livery.royalTrim ? 1.8 : 1.2;
      ctx.beginPath();
      ctx.moveTo(0, -s + 2.5); ctx.lineTo(s - 2.5, 0); ctx.lineTo(0, s - 2.5); ctx.lineTo(-s + 2.5, 0);
      ctx.closePath();
      ctx.stroke();

      // Bamboo vertical spine & bowed cross-spar with subtle shadow underneath
      ctx.strokeStyle = 'rgba(26, 18, 24, 0.35)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, -s + 2); ctx.lineTo(0, s - 2);
      ctx.moveTo(-s + 2, 1.5); ctx.quadraticCurveTo(0, -s * 0.52, s - 2, 1.5);
      ctx.stroke();

      ctx.strokeStyle = livery.accent;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(0, -s + 1); ctx.lineTo(0, s - 1);
      ctx.moveTo(-s + 1, 0); ctx.quadraticCurveTo(0, -s * 0.55, s - 1, 0);
      ctx.stroke();

      // Ornate golden central joining medallion (where manja bridle meets!)
      const mg = ctx.createRadialGradient(-1.5, -1.5, 1, 0, 0, 7.2);
      mg.addColorStop(0, '#fffef2');
      mg.addColorStop(0.6, livery.accent);
      mg.addColorStop(1, '#d99a26');
      ctx.fillStyle = mg;
      ctx.strokeStyle = livery.outline;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, 0, 6.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = livery.topLeft;
      ctx.beginPath();
      ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    _drawOpponentKite(ctx, opp, bounds, time) {
      const bw = Math.max(1, bounds.right - bounds.left);
      const bh = Math.max(1, bounds.bottom - bounds.top);
      const ox = bounds.left + clamp(opp.nx, 0, 1) * bw;
      const oy = bounds.top + clamp(opp.ny, 0, 1) * bh;
      const liv = Sky.KITE_LIVERIES[opp.livery] || Sky.KITE_LIVERIES.mayur;
      const s = 21;

      ctx.save();
      ctx.globalAlpha = opp.snapped ? 0.32 : 0.62;
      ctx.translate(ox, oy);

      // Subtle dashed ghost halo so player NEVER confuses opponent with hazards or self!
      ctx.strokeStyle = 'rgba(255, 250, 232, 0.85)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(0, 0, s + 9 + Math.sin(time * 4) * 1.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.save();
      ctx.rotate(clamp(opp.tilt || 0, -0.55, 0.55));
      ctx.fillStyle = liv.topLeft;
      ctx.beginPath();
      ctx.moveTo(0, -s); ctx.lineTo(-s, 0); ctx.lineTo(0, 0); ctx.closePath();
      ctx.fill();
      ctx.fillStyle = liv.topRight;
      ctx.beginPath();
      ctx.moveTo(0, -s); ctx.lineTo(s, 0); ctx.lineTo(0, 0); ctx.closePath();
      ctx.fill();
      ctx.fillStyle = liv.bottomLeft;
      ctx.beginPath();
      ctx.moveTo(0, s); ctx.lineTo(-s, 0); ctx.lineTo(0, 0); ctx.closePath();
      ctx.fill();
      ctx.fillStyle = liv.bottomRight;
      ctx.beginPath();
      ctx.moveTo(0, s); ctx.lineTo(s, 0); ctx.lineTo(0, 0); ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#fff9e6';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -s); ctx.lineTo(s, 0); ctx.lineTo(0, s); ctx.lineTo(-s, 0);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();

      // Compact pill tag above opponent kite (safe plain fillText!)
      ctx.globalAlpha = 0.88;
      const tag = `${String(opp.name || 'RIVAL').slice(0, 10)} · ${Math.round(opp.score || 0)}`;
      ctx.font = '800 10.5px "Trebuchet MS", "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const tw = Math.min(130, Math.max(58, tag.length * 6.4 + 14));
      ctx.fillStyle = 'rgba(22, 28, 58, 0.84)';
      drawRoundRect(ctx, -tw * 0.5, -s - 24, tw, 17, 9);
      ctx.fill();
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = '#fff7dc';
      ctx.fillText(tag, 0, -s - 15.5);

      ctx.restore();
    }

    _drawParticles(ctx, particles) {
      for (const p of particles) {
        const a = clamp(p.life / p.maxLife, 0, 1);
        ctx.globalAlpha = a;
        ctx.fillStyle = p.color;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        if (p.shape === 'petal') {
          ctx.beginPath();
          ctx.ellipse(0, 0, p.size * 1.4, p.size * 0.72, 0, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === 'ring') {
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 3 * a;
          ctx.beginPath();
          ctx.arc(0, 0, p.size * (2.6 - a * 1.4), 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.fillRect(-p.size * 0.5, -p.size * 0.5, p.size, p.size);
        }
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }

    _drawPopups(ctx, popups) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const pop of popups) {
        const a = clamp(pop.life / pop.maxLife, 0, 1);
        ctx.globalAlpha = a;
        ctx.font = `900 ${pop.size}px "Trebuchet MS", "Segoe UI", system-ui, sans-serif`;
        ctx.strokeStyle = 'rgba(26, 20, 42, 0.88)';
        ctx.lineWidth = 4.5;
        ctx.lineJoin = 'round';
        ctx.strokeText(pop.text, pop.x, pop.y);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, pop.x, pop.y);
      }
      ctx.restore();
    }
  }

  Sky.GameRenderer = GameRenderer;

  // Shared preview renderer for the cosmetic Kite Workshop (identical artwork to gameplay!)
  Sky.drawKitePreview = function (canvas, liveryId, time) {
    if (!canvas || !canvas.getContext) return;
    const ctx = canvas.getContext('2d');
    const livery = (Sky.KITE_LIVERIES && Sky.KITE_LIVERIES[liveryId]) || Sky.KITE_LIVERIES.surya;
    const dpr = Math.min(root.devicePixelRatio || 1, 2);
    const cssW = canvas.clientWidth || canvas.width || 160;
    const cssH = canvas.clientHeight || canvas.height || 160;
    if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    // Subtle sunlit sky medallion backdrop
    const bg = ctx.createRadialGradient(cssW * 0.5, cssH * 0.42, 8, cssW * 0.5, cssH * 0.45, Math.max(cssW, cssH) * 0.52);
    bg.addColorStop(0, 'rgba(255, 244, 196, 0.72)');
    bg.addColorStop(0.55, 'rgba(130, 196, 245, 0.36)');
    bg.addColorStop(1, 'rgba(130, 196, 245, 0)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, cssW, cssH);

    const t = time || 0;
    const cx = cssW * 0.5 + Math.sin(t * 1.8) * 3;
    const cy = cssH * 0.39 + Math.cos(t * 2.1) * 4;
    const s = Math.min(cssW, cssH) * 0.25;
    const tilt = Math.sin(t * 1.6) * 0.1;

    // Animated flowing tail & side ribbons matching gameplay kite
    const tailCols = livery.tailColors || [livery.tailA, livery.tailB || livery.ribbon, livery.ribbon];
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < Math.min(3, tailCols.length); i++) {
      const side = i === 0 ? 0 : i === 1 ? -1 : 1;
      ctx.strokeStyle = tailCols[i];
      ctx.lineWidth = side === 0 ? (livery.royalTrim ? 5.2 : 4.2) : 2.8;
      ctx.beginPath();
      const sx = cx + side * s * 0.35;
      const sy = cy + s * (side === 0 ? 0.92 : 0.48);
      const sway1 = Math.sin(t * 4.5 + i * 1.2) * s * 0.42;
      const sway2 = Math.cos(t * 3.8 + i) * s * 0.5;
      ctx.moveTo(sx, sy);
      ctx.bezierCurveTo(sx + sway1, sy + s * 0.65, sx - sway2, sy + s * 1.25, sx + sway1 * 0.55, sy + s * 1.68);
      ctx.stroke();
    }
    ctx.restore();

    // Reuse exact gameplay kite drawing logic via lightweight fake renderer shim
    const fake = {
      x: cx, y: cy, tilt, tension: 20, snapped: false, shieldTimer: 0,
      tail: [], ribbonLeft: [], ribbonRight: []
    };
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(tilt);
    const scaleRatio = s / 31;
    ctx.scale(scaleRatio, scaleRatio);
    ctx.translate(-cx, -cy);
    const dummy = Object.create(GameRenderer.prototype);
    dummy._drawRibbon = function () {};
    dummy._drawPlayerKite(ctx, fake, livery, t, 0);
    ctx.restore();
  };
})(window);
