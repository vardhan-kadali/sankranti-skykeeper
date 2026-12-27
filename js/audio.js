/* ==========================================================================
   Sankranti Skykeeper — Procedural Web Audio SFX & Original Soundtrack V2
   100% original synthesized instrumental-inspired compositions built around
   Raga Mohanam / Bhupali (D major pentatonic: Sa Ri2 Ga3 Pa Dha2).
   Note: These are stylized Web Audio synthesized voices inspired by bansuri
   flute, nadaswaram, mridangam, tanpura & temple bells — NOT recordings of
   real acoustic instruments.
   Zero external audio files; gracefully degrades if Web Audio is unavailable.
   ========================================================================== */
(function (root) {
  'use strict';

  const Sky = (root.Skykeeper = root.Skykeeper || {});

  /* D Major Pentatonic — Raga Mohanam / Bhupali */
  const N = {
    D2: 73.42, A2: 110.00,
    D3: 146.83, E3: 164.81, Fs3: 185.00, A3: 220.00, B3: 246.94,
    D4: 293.66, E4: 329.63, Fs4: 369.99, A4: 440.00, B4: 493.88,
    D5: 587.33, E5: 659.25, Fs5: 739.99, A5: 880.00, B5: 987.77,
    D6: 1174.66, E6: 1318.51
  };

  /* ------------------------------------------------------------------------
     Original Motif-Linked 64-Step Compositions (A + A' + B + Resolution)
     Signature Motif: D -> E -> F# -> A -> F# -> E -> D (soaring kite contour)
     Each entry: [step, freq, durSteps, vel?]
     ------------------------------------------------------------------------ */
  const TRACKS = {
    menu: {
      bpm: 74,
      stepBeats: 0.5, // eighth-note grid (64 steps ≈ 25.9s loop)
      length: 64,
      droneLevel: 0.095,
      // Warm gentle flute introduction with generous breathing pauses
      flute: [
        // Phrase A (bars 1-2): serene opening motif
        [0, N.A4, 3, 0.85], [3, N.B4, 1.5, 0.8], [4.5, N.D5, 4.5, 1.0],
        [10, N.E5, 2, 0.9], [12, N.D5, 3, 0.82],
        // Phrase A' (bars 3-4): lifts gracefully like a rising kite
        [16, N.D5, 2, 0.88], [18, N.E5, 1.5, 0.92], [20, N.Fs5, 3.5, 1.0],
        [24, N.A5, 2.5, 0.92], [27, N.Fs5, 1.5, 0.82], [29, N.E5, 2.5, 0.78],
        // Phrase B (bars 5-6): contemplative warm lower reply
        [34, N.B4, 2, 0.82], [36, N.A4, 2.5, 0.84], [39, N.Fs4, 2.5, 0.78],
        [42, N.A4, 2, 0.85], [44, N.B4, 3, 0.88],
        // Resolution (bars 7-8): quiet rest + gentle descent home to Sa/Pa
        [50, N.D5, 2.5, 0.85], [53, N.B4, 1.5, 0.76], [55, N.A4, 3, 0.8],
        [59, N.Fs4, 2, 0.7], [61, N.D5, 3, 0.62]
      ],
      // Soft distant nadaswaram echo only during Phrase B -> Resolution
      nada: [
        [32, N.D4, 2, 0.55], [46, N.D5, 3, 0.6], [60, N.A4, 3.5, 0.5]
      ],
      // Subtle pentatonic bass/tanpura pulse
      bass: [
        [0, N.D3, 12, 0.45], [16, N.D3, 12, 0.42],
        [32, N.B3, 10, 0.36], [48, N.A3, 12, 0.42]
      ],
      mridangam: [
        [0, 'thom', 0.48], [16, 'thom', 0.44], [24, 'dhin', 0.36],
        [32, 'thom', 0.46], [44, 'tha', 0.34], [48, 'dhin', 0.42], [58, 'nam', 0.32]
      ],
      bells: [[0, N.D5, 0.45], [32, N.A5, 0.36], [48, N.D5, 0.4]],
      manjira: [],
      variationFlute: [[28, N.D5, 1.5, 0.65], [62, N.A4, 2, 0.5]]
    },

    gameplay: {
      bpm: 112,
      stepBeats: 0.5, // 64 steps ≈ 17.1s seamless loop
      length: 64,
      droneLevel: 0.068,
      // Catchy, breezy flute melody built on the Sankranti Signature Motif
      flute: [
        // A: Motif call (bars 1-2)
        [0, N.D5, 1.5, 0.95], [2, N.E5, 1, 0.9], [3, N.Fs5, 2, 1.0],
        [6, N.A5, 1.5, 0.95], [8, N.Fs5, 1, 0.85], [9, N.E5, 1.5, 0.82], [11, N.D5, 2.5, 0.92],
        // A': Buoyant answer with breathing space (bars 3-4)
        [16, N.E5, 1, 0.88], [17, N.Fs5, 1.5, 0.94], [19, N.A5, 2, 1.0],
        [22, N.B5, 1.5, 0.92], [24, N.A5, 2, 0.88], [26, N.Fs5, 2, 0.8],
        // B: Call-and-response window leaving room for nadaswaram (bars 5-6)
        [32, N.B4, 1.5, 0.86], [34, N.D5, 1.5, 0.92], [36, N.E5, 2.5, 0.96],
        [44, N.Fs5, 1.5, 0.92], [46, N.E5, 1.5, 0.84],
        // Resolution + lift back to loop start (bars 7-8)
        [48, N.D5, 1.5, 0.94], [50, N.B4, 1, 0.84], [51, N.A4, 1.5, 0.8], [53, N.B4, 1.5, 0.82],
        [55, N.D5, 2, 0.94], [58, N.E5, 1.5, 0.86], [60, N.Fs5, 1.5, 0.88], [62, N.E5, 1.8, 0.78]
      ],
      // Tasteful nadaswaram responses (fills natural flute breaths!)
      nada: [
        [13, N.Fs4, 1.2, 0.62], [14.5, N.A4, 1.5, 0.68],
        [28, N.E5, 1.4, 0.65], [30, N.D5, 1.8, 0.72],
        [39, N.A4, 1.4, 0.68], [41, N.B4, 1.4, 0.7], [42.5, N.D5, 1.4, 0.72],
        [56, N.A4, 1.4, 0.62], [60, N.A4, 1.6, 0.6]
      ],
      // Pure Mohanam bass foundation (Sa - Dha - Pa - Sa)
      bass: [
        [0, N.D3, 6, 0.65], [8, N.D3, 6, 0.55],
        [16, N.Fs3, 6, 0.55], [24, N.A3, 6, 0.58],
        [32, N.B3, 6, 0.58], [40, N.A3, 6, 0.58],
        [48, N.D3, 6, 0.62], [56, N.A3, 5, 0.6]
      ],
      // Adi Tala groove with dynamic velocity accents & bar-8 turnaround fill
      mridangam: [
        [0, 'thom', 0.95], [2, 'tha', 0.62], [4, 'dhin', 0.8], [6, 'nam', 0.64],
        [8, 'thom', 0.78], [10, 'dhin', 0.68], [12, 'tha', 0.74], [14, 'nam', 0.58],
        [16, 'thom', 0.92], [18, 'tha', 0.6], [20, 'dhin', 0.82], [22, 'tha', 0.65],
        [24, 'thom', 0.8], [26, 'dhin', 0.7], [28, 'nam', 0.66], [30, 'tha', 0.62],
        [32, 'thom', 0.95], [34, 'tha', 0.64], [36, 'dhin', 0.84], [38, 'nam', 0.62],
        [40, 'thom', 0.78], [42, 'dhin', 0.72], [44, 'tha', 0.76], [46, 'tha', 0.6],
        [48, 'thom', 0.94], [50, 'tha', 0.64], [52, 'dhin', 0.8], [54, 'nam', 0.62],
        // Subtle turnaround fill leading smoothly to step 0
        [56, 'thom', 0.88], [58, 'dhin', 0.72], [60, 'tha', 0.76], [61, 'tha', 0.66], [62, 'dhin', 0.84], [63, 'nam', 0.72]
      ],
      bells: [[0, N.D5, 0.52], [16, N.A5, 0.4], [32, N.D5, 0.52], [48, N.A5, 0.42]],
      manjira: [4, 12, 20, 28, 36, 44, 52, 60],
      // Subtle sparkle variation played every second loop
      variationFlute: [
        [22, N.D6, 1.5, 0.62], [38, N.Fs5, 1.2, 0.58], [40, N.A5, 1.6, 0.64]
      ]
    },

    celebration: {
      bpm: 122,
      stepBeats: 0.5, // 64 steps ≈ 15.7s grand finale loop
      length: 64,
      droneLevel: 0.082,
      // Soaring celebratory bansuri counter-melody
      flute: [
        [0, N.Fs5, 1.5, 0.95], [2, N.A5, 1.5, 0.98], [4, N.B5, 2, 1.0],
        [6, N.A5, 1, 0.88], [7, N.Fs5, 1, 0.86], [8, N.E5, 2, 0.9], [11, N.Fs5, 1.5, 0.86], [13, N.A5, 2, 0.94],
        [16, N.A5, 1.5, 0.96], [18, N.B5, 1.5, 0.98], [20, N.D6, 2.5, 1.0],
        [23, N.B5, 1.5, 0.92], [25, N.A5, 2, 0.9], [28, N.Fs5, 2.5, 0.86],
        // Joyful duet climax
        [32, N.B5, 1.5, 0.95], [34, N.D6, 2, 1.0], [36, N.E6, 2.5, 0.86],
        [39, N.D6, 1.5, 0.92], [41, N.B5, 1.5, 0.9], [43, N.A5, 2, 0.9],
        // Grand concluding resolution back to D
        [48, N.Fs5, 1.5, 0.92], [50, N.A5, 1.5, 0.96], [52, N.B5, 1.5, 0.94],
        [54, N.A5, 1.5, 0.9], [56, N.Fs5, 1.5, 0.88], [58, N.E5, 1.5, 0.84], [60, N.D5, 3.8, 0.96]
      ],
      // Expressive festive nadaswaram main motif harmony
      nada: [
        [0, N.D5, 2, 0.85], [3, N.E5, 1.5, 0.82], [5, N.Fs5, 2.5, 0.9],
        [8, N.A5, 2.5, 0.92], [11, N.Fs5, 1.5, 0.82], [13, N.E5, 2, 0.8],
        [16, N.D5, 2, 0.86], [19, N.Fs5, 2, 0.9], [22, N.A5, 2.5, 0.92], [26, N.Fs5, 2, 0.84],
        [32, N.Fs5, 2.5, 0.92], [36, N.A5, 2.5, 0.96], [40, N.B5, 2, 0.94], [43, N.A5, 2, 0.88], [46, N.Fs5, 1.8, 0.82],
        [48, N.D5, 2, 0.9], [51, N.E5, 1.5, 0.86], [53, N.Fs5, 2.2, 0.92], [56, N.A5, 2, 0.9], [60, N.D5, 3.8, 0.95]
      ],
      bass: [
        [0, N.D3, 6, 0.72], [8, N.A3, 6, 0.66],
        [16, N.D3, 6, 0.7], [24, N.Fs3, 6, 0.64],
        [32, N.B3, 6, 0.68], [40, N.A3, 6, 0.68],
        [48, N.D3, 6, 0.72], [56, N.A3, 3.5, 0.66], [60, N.D3, 3.8, 0.74]
      ],
      // Exuberant mridangam with festive korvai turnaround
      mridangam: [
        [0, 'thom', 1.0], [2, 'tha', 0.68], [3, 'tha', 0.56], [4, 'dhin', 0.88], [6, 'nam', 0.7],
        [8, 'thom', 0.9], [10, 'dhin', 0.76], [11, 'tha', 0.62], [12, 'thom', 0.82], [14, 'nam', 0.68],
        [16, 'thom', 1.0], [18, 'tha', 0.7], [19, 'tha', 0.58], [20, 'dhin', 0.88], [22, 'nam', 0.72],
        [24, 'thom', 0.88], [26, 'dhin', 0.78], [28, 'thom', 0.82], [30, 'dhin', 0.74],
        [32, 'thom', 1.0], [34, 'tha', 0.72], [36, 'dhin', 0.9], [38, 'nam', 0.72],
        [40, 'thom', 0.9], [42, 'dhin', 0.8], [44, 'thom', 0.85], [46, 'tha', 0.68],
        [48, 'thom', 0.98], [50, 'tha', 0.72], [52, 'dhin', 0.88], [54, 'nam', 0.74],
        // Joyful korvai ending into step 60 resolution hit
        [56, 'thom', 0.95], [57, 'tha', 0.65], [58, 'dhin', 0.84], [59, 'nam', 0.74],
        [60, 'thom', 1.0], [62, 'dhin', 0.72]
      ],
      bells: [
        [0, N.D5, 0.7], [8, N.A5, 0.5], [16, N.D5, 0.68], [24, N.A5, 0.52],
        [32, N.D6, 0.52], [40, N.A5, 0.52], [48, N.D5, 0.68], [60, N.D6, 0.78]
      ],
      manjira: [2, 6, 10, 14, 18, 22, 26, 30, 34, 38, 42, 46, 50, 54, 58, 62],
      variationFlute: [[12, N.D6, 1.5, 0.7], [46, N.D6, 1.8, 0.68]]
    }
  };

  function clamp01(v) {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0;
  }

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.sfxBus = null;
      this.musicBus = null;
      this.musicDry = null;
      this.musicWet = null;
      this.musicReverb = null;
      this.musicComp = null;
      this.musicFilter = null;
      this.droneGain = null;
      this.windGain = null;
      this.windFilter = null;
      this.tensionOsc = null;
      this.tensionGain = null;
      this.noiseBuffer = null;
      this.whiteNoiseBuffer = null;

      // Persistent audio preferences
      const legacyMuted = Sky.Storage ? Sky.Storage.isMuted() : false;
      const prefs = Sky.Storage && Sky.Storage.getAudioPrefs
        ? Sky.Storage.getAudioPrefs()
        : { musicEnabled: !legacyMuted, sfxEnabled: !legacyMuted, musicVolume: 0.55, sfxVolume: 0.78 };

      this.globalMuted = legacyMuted;
      this.musicEnabled = prefs.musicEnabled;
      this.sfxEnabled = prefs.sfxEnabled;
      this.musicVolume = clamp01(prefs.musicVolume);
      this.sfxVolume = clamp01(prefs.sfxVolume);
      this.muted = this.globalMuted || (!this.musicEnabled && !this.sfxEnabled);

      this.initialized = false;
      this.currentTrackName = null;
      this.desiredTrack = 'menu';
      this.musicPlaying = false;
      this.isPaused = false;
      this.musicFadingOut = false;
      this.schedulerId = 0;
      this._fadeStopTimer = 0;
      this.nextNoteTime = 0;
      this.stepIndex = 0;
      this.loopCount = 0;
      this.prevFluteFreq = null;
      this.prevNadaFreq = null;
      this._lastTanpuraStep = -1;
    }

    unlock() {
      if (this.initialized) {
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        if (this.desiredTrack && !this.musicPlaying && !this.musicFadingOut) {
          this.playMusic(this.desiredTrack, true);
        }
        return;
      }
      try {
        const AudioCtx = root.AudioContext || root.webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();

        this.master = this.ctx.createGain();
        this.master.gain.value = 1.0;
        this.master.connect(this.ctx.destination);

        // Independent SFX bus (kept crystal-clear above music)
        this.sfxBus = this.ctx.createGain();
        this.sfxBus.gain.value = this._effectiveSfxGain();
        this.sfxBus.connect(this.master);

        // Music bus chain:
        // voices -> musicFilter (warm pause lowpass) -> dry + subtle stereo reverb -> soft compressor -> musicBus -> master
        this.musicBus = this.ctx.createGain();
        this.musicBus.gain.value = 0.0001;
        this.musicBus.connect(this.master);

        if (typeof this.ctx.createDynamicsCompressor === 'function') {
          this.musicComp = this.ctx.createDynamicsCompressor();
          this.musicComp.threshold.value = -14;
          this.musicComp.knee.value = 18;
          this.musicComp.ratio.value = 4.2;
          this.musicComp.attack.value = 0.008;
          this.musicComp.release.value = 0.16;
          this.musicComp.connect(this.musicBus);
        } else {
          this.musicComp = this.musicBus;
        }

        this.musicFilter = this.ctx.createBiquadFilter();
        this.musicFilter.type = 'lowpass';
        this.musicFilter.frequency.value = 6800;
        this.musicFilter.Q.value = 0.55;

        this.musicDry = this.ctx.createGain();
        this.musicDry.gain.value = 0.86;
        this.musicFilter.connect(this.musicDry);
        this.musicDry.connect(this.musicComp);

        // Gentle synthesized open-courtyard reverb send
        if (typeof this.ctx.createConvolver === 'function') {
          try {
            this.musicReverb = this.ctx.createConvolver();
            this.musicReverb.buffer = this._buildReverbImpulse(1.75, 2.8);
            const revFilter = this.ctx.createBiquadFilter();
            revFilter.type = 'lowpass';
            revFilter.frequency.value = 3000;
            this.musicWet = this.ctx.createGain();
            this.musicWet.gain.value = 0.22;
            this.musicFilter.connect(this.musicReverb);
            this.musicReverb.connect(revFilter);
            revFilter.connect(this.musicWet);
            this.musicWet.connect(this.musicComp);
          } catch (_) {
            this.musicReverb = null;
          }
        }

        this._buildNoiseBuffers();
        this._setupWindBed();
        this._setupTensionHum();
        this._setupTanpuraDrone();
        this.initialized = true;

        if (this.desiredTrack && !this.musicFadingOut) {
          this.playMusic(this.desiredTrack, true);
        }
      } catch (_) {
        this.initialized = false;
      }
    }

    _buildNoiseBuffers() {
      const sr = this.ctx.sampleRate;
      const len = sr * 2;

      // Smooth pink-ish wind noise
      this.noiseBuffer = this.ctx.createBuffer(1, len, sr);
      const pink = this.noiseBuffer.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        last = (last + 0.03 * w) / 1.03;
        pink[i] = last * 3.1;
      }

      // Short crisp white burst buffer for breath & mridangam skin transients
      const burstLen = Math.floor(sr * 0.25);
      this.whiteNoiseBuffer = this.ctx.createBuffer(1, burstLen, sr);
      const white = this.whiteNoiseBuffer.getChannelData(0);
      for (let i = 0; i < burstLen; i++) {
        white[i] = Math.random() * 2 - 1;
      }
    }

    _buildReverbImpulse(seconds, decay) {
      const sr = this.ctx.sampleRate;
      const len = Math.floor(sr * seconds);
      const ir = this.ctx.createBuffer(2, len, sr);
      for (let ch = 0; ch < 2; ch++) {
        const data = ir.getChannelData(ch);
        let smooth = 0;
        for (let i = 0; i < len; i++) {
          const env = Math.pow(1 - i / len, decay);
          const w = (Math.random() * 2 - 1) * env;
          // Gentle warm air damping (avoid metallic fizz)
          smooth = smooth * 0.55 + w * 0.45;
          data[i] = smooth * 0.7;
        }
      }
      return ir;
    }

    _connectPanned(node, panVal, dest) {
      if (typeof this.ctx.createStereoPanner === 'function' && panVal !== 0) {
        const panner = this.ctx.createStereoPanner();
        panner.pan.value = Math.max(-1, Math.min(1, panVal));
        node.connect(panner);
        panner.connect(dest);
      } else {
        node.connect(dest);
      }
    }

    _setupWindBed() {
      if (!this.ctx || !this.noiseBuffer) return;
      const source = this.ctx.createBufferSource();
      source.buffer = this.noiseBuffer;
      source.loop = true;

      this.windFilter = this.ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass';
      this.windFilter.frequency.value = 320;
      this.windFilter.Q.value = 0.7;

      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0;

      source.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(this.sfxBus);
      source.start();
    }

    _setupTensionHum() {
      if (!this.ctx) return;
      this.tensionOsc = this.ctx.createOscillator();
      this.tensionOsc.type = 'triangle';
      this.tensionOsc.frequency.value = 210;

      this.tensionGain = this.ctx.createGain();
      this.tensionGain.gain.value = 0;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 780;

      this.tensionOsc.connect(filter);
      filter.connect(this.tensionGain);
      this.tensionGain.connect(this.sfxBus);
      this.tensionOsc.start();
    }

    _setupTanpuraDrone() {
      if (!this.ctx) return;
      this.droneGain = this.ctx.createGain();
      this.droneGain.gain.value = 0.0001;

      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 460;
      lp.connect(this.droneGain);
      this.droneGain.connect(this.musicFilter);

      // Slow subtle breathing LFO modulating tanpura warmth
      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      lfo.frequency.value = 0.16;
      lfoGain.gain.value = 120;
      lfo.connect(lfoGain);
      lfoGain.connect(lp.frequency);
      lfo.start();

      // Gentle Sa-Pa-Sa tanpura foundation
      for (const [freq, type, vol, detune] of [
        [N.D3, 'sawtooth', 0.12, -2.5],
        [N.A3, 'triangle', 0.14, 1.8],
        [N.D4, 'sine', 0.18, 0]
      ]) {
        const osc = this.ctx.createOscillator();
        osc.type = type;
        osc.frequency.value = freq;
        osc.detune.value = detune;
        const g = this.ctx.createGain();
        g.gain.value = vol;
        osc.connect(g);
        g.connect(lp);
        osc.start();
      }
    }

    _effectiveSfxGain() {
      return this.globalMuted || !this.sfxEnabled ? 0 : this.sfxVolume * 0.58;
    }

    _effectiveMusicGain() {
      if (this.globalMuted || !this.musicEnabled || this.musicFadingOut) return 0;
      const pauseDuck = this.isPaused ? 0.28 : 1.0;
      return this.musicVolume * 0.42 * pauseDuck;
    }

    _syncBusGains(fadeSec) {
      this.muted = this.globalMuted || (!this.musicEnabled && !this.sfxEnabled);
      if (!this.initialized || !this.ctx) return;
      const now = this.ctx.currentTime;
      const tc = Math.max(0.025, fadeSec || 0.08);
      if (this.sfxBus) {
        this.sfxBus.gain.setTargetAtTime(this._effectiveSfxGain(), now, 0.04);
      }
      if (this.musicBus) {
        this.musicBus.gain.setTargetAtTime(this._effectiveMusicGain(), now, tc);
      }
      if (this.musicFilter) {
        this.musicFilter.frequency.setTargetAtTime(this.isPaused ? 1050 : 6800, now, 0.14);
      }
    }

    _persistPrefs() {
      if (!Sky.Storage) return;
      Sky.Storage.setMuted(this.globalMuted);
      if (Sky.Storage.setAudioPrefs) {
        Sky.Storage.setAudioPrefs({
          musicEnabled: this.musicEnabled,
          sfxEnabled: this.sfxEnabled,
          musicVolume: this.musicVolume,
          sfxVolume: this.sfxVolume
        });
      }
    }

    /* ----- Public Controls (Independent Music / SFX + Global Mute) ----- */
    setMuted(muted) {
      this.globalMuted = Boolean(muted);
      this._persistPrefs();
      this._syncBusGains(0.08);
    }

    toggleMute() {
      if (this.globalMuted) {
        this.globalMuted = false;
        if (!this.musicEnabled && !this.sfxEnabled) {
          this.musicEnabled = true;
          this.sfxEnabled = true;
        }
      } else {
        this.globalMuted = true;
      }
      this._persistPrefs();
      this._syncBusGains(0.08);
      return this.globalMuted;
    }

    setMusicEnabled(enabled) {
      this.musicEnabled = Boolean(enabled);
      if (this.musicEnabled) this.globalMuted = false;
      this._persistPrefs();
      this._syncBusGains(0.14);
      if (this.musicEnabled && this.initialized && this.desiredTrack && !this.musicPlaying && !this.musicFadingOut) {
        this.playMusic(this.desiredTrack, true);
      }
    }

    setSfxEnabled(enabled) {
      this.sfxEnabled = Boolean(enabled);
      if (this.sfxEnabled) this.globalMuted = false;
      this._persistPrefs();
      this._syncBusGains(0.05);
    }

    setMusicVolume(vol) {
      this.musicVolume = clamp01(vol);
      this._persistPrefs();
      this._syncBusGains(0.06);
    }

    setSfxVolume(vol) {
      this.sfxVolume = clamp01(vol);
      this._persistPrefs();
      this._syncBusGains(0.05);
    }

    getPrefs() {
      return {
        globalMuted: this.globalMuted,
        musicEnabled: this.musicEnabled,
        sfxEnabled: this.sfxEnabled,
        musicVolume: this.musicVolume,
        sfxVolume: this.sfxVolume
      };
    }

    /* ----- Music Playback, Seamless Lookahead Scheduler & Transitions ----- */
    playMusic(trackName, forceRestart) {
      if (!TRACKS[trackName]) return;
      this.desiredTrack = trackName;
      this.musicFadingOut = false;
      this.isPaused = false;
      clearTimeout(this._fadeStopTimer);

      if (!this.initialized || !this.ctx) return;
      if (this.currentTrackName === trackName && this.musicPlaying && !forceRestart) {
        this._syncBusGains(0.28);
        return;
      }

      const prevPlaying = this.musicPlaying;
      this.currentTrackName = trackName;
      this.stepIndex = 0;
      this.loopCount = 0;
      this.prevFluteFreq = null;
      this.prevNadaFreq = null;
      this._lastTanpuraStep = -1;
      this.nextNoteTime = this.ctx.currentTime + (prevPlaying ? 0.18 : 0.08);
      this.musicPlaying = true;

      const track = TRACKS[trackName];
      if (this.droneGain) {
        this.droneGain.gain.setTargetAtTime(track.droneLevel, this.ctx.currentTime, 0.5);
      }

      this._syncBusGains(prevPlaying ? 0.24 : 0.36);

      if (!this.schedulerId) {
        this.schedulerId = setInterval(() => this._scheduleLoop(), 45);
      }
    }

    setPaused(paused) {
      this.isPaused = Boolean(paused);
      this._syncBusGains(0.18);
    }

    fadeOutMusic(durationSec) {
      this.musicFadingOut = true;
      const d = Math.max(0.25, durationSec || 1.25);
      if (this.initialized && this.ctx && this.musicBus) {
        this.musicBus.gain.setTargetAtTime(0, this.ctx.currentTime, d * 0.3);
        if (this.droneGain) {
          this.droneGain.gain.setTargetAtTime(0, this.ctx.currentTime, d * 0.28);
        }
      }
      clearTimeout(this._fadeStopTimer);
      this._fadeStopTimer = setTimeout(() => {
        if (this.musicFadingOut) {
          this.stopMusic();
        }
      }, Math.round(d * 1150));
    }

    stopMusic() {
      this.musicPlaying = false;
      this.currentTrackName = null;
      if (this.schedulerId) {
        clearInterval(this.schedulerId);
        this.schedulerId = 0;
      }
      if (this.droneGain && this.ctx) {
        this.droneGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.08);
      }
    }

    _scheduleLoop() {
      if (!this.initialized || !this.ctx || !this.musicPlaying) return;
      if (this.ctx.state !== 'running') return;
      const track = TRACKS[this.currentTrackName];
      if (!track) return;

      const lookAhead = 0.16;
      const secPerStep = (60 / track.bpm) * track.stepBeats;

      // Guard against long background tab pauses piling up old notes
      if (this.nextNoteTime < this.ctx.currentTime - 0.28) {
        this.nextNoteTime = this.ctx.currentTime + 0.06;
      }

      while (this.nextNoteTime < this.ctx.currentTime + lookAhead) {
        const s = this.stepIndex % track.length;
        this._scheduleStep(track, s, this.nextNoteTime, secPerStep);
        this.nextNoteTime += secPerStep;
        this.stepIndex = this.stepIndex + 1;
        if (this.stepIndex >= track.length) {
          this.stepIndex = 0;
          this.loopCount += 1;
        }
      }
    }

    _scheduleStep(track, step, t, secPerStep) {
      if (this.globalMuted || !this.musicEnabled) return;
      const isAltLoop = this.loopCount % 2 === 1;

      // Soft periodic plucked tanpura shruti shimmer (Pa - Sa' - Sa' - Sa)
      if (step % 16 === 0 && step !== this._lastTanpuraStep) {
        this._lastTanpuraStep = step;
        const seq = [N.A3, N.D4, N.D4, N.D3];
        for (let i = 0; i < seq.length; i++) {
          this._playTanpuraPluck(seq[i], t + i * secPerStep * 1.8, track.droneLevel * 0.85);
        }
      } else if (step % 16 !== 0) {
        this._lastTanpuraStep = -1;
      }

      // Bansuri / Venu flute melody (supports fractional step offsets cleanly via floor match!)
      const matchStep = (at) => at >= step && at < step + 1;
      for (const [at, freq, durSteps, vel] of track.flute) {
        if (matchStep(at)) {
          const offset = (at - step) * secPerStep;
          const v = vel === undefined ? 1 : vel;
          const baseVol = this.currentTrackName === 'menu' ? 0.22 : this.currentTrackName === 'celebration' ? 0.16 : 0.19;
          this._playFlute(freq, durSteps * secPerStep, t + offset, baseVol * v);
          this.prevFluteFreq = freq;
        }
      }

      // Subtle melodic variation every other loop for living freshness
      if (isAltLoop && track.variationFlute) {
        for (const [at, freq, durSteps, vel] of track.variationFlute) {
          if (matchStep(at)) {
            const offset = (at - step) * secPerStep;
            this._playFlute(freq, durSteps * secPerStep, t + offset, 0.12 * (vel || 1));
          }
        }
      }

      // Nadaswaram expressive responses & festive lead
      for (const [at, freq, durSteps, vel] of track.nada) {
        if (matchStep(at)) {
          const offset = (at - step) * secPerStep;
          const v = vel === undefined ? 1 : vel;
          const baseVol = this.currentTrackName === 'celebration' ? 0.1 : this.currentTrackName === 'menu' ? 0.045 : 0.072;
          this._playNadaswaram(freq, durSteps * secPerStep, t + offset, baseVol * v);
          this.prevNadaFreq = freq;
        }
      }

      // Warm Mohanam bass pluck foundation
      if (track.bass) {
        for (const [at, freq, durSteps, vel] of track.bass) {
          if (matchStep(at)) {
            const offset = (at - step) * secPerStep;
            this._playBassPluck(freq, durSteps * secPerStep, t + offset, 0.12 * (vel || 1));
          }
        }
      }

      // Mridangam percussion strokes
      for (const [at, hit, vel] of track.mridangam) {
        if (matchStep(at)) {
          const offset = (at - step) * secPerStep;
          const baseVol = this.currentTrackName === 'menu' ? 0.12 : this.currentTrackName === 'celebration' ? 0.2 : 0.175;
          this._playMridangam(hit, t + offset, baseVol * (vel || 1));
        }
      }

      // Temple bells on key tala sam & resolutions
      if (track.bells) {
        for (const [at, freq, vel] of track.bells) {
          if (matchStep(at)) {
            const offset = (at - step) * secPerStep;
            const pan = (step % 32 === 0) ? -0.35 : 0.35;
            this._playBell(freq, 1.35, t + offset, 0.062 * (vel || 1), pan);
          }
        }
      }

      // Soft manjira cymbal shimmer
      if (track.manjira && track.manjira.includes(step)) {
        const pan = (step % 8 === 0) ? -0.45 : 0.45;
        this._playManjira(t, this.currentTrackName === 'celebration' ? 0.026 : 0.017, pan);
      }
    }

    /* ----- Upgraded Synthesized Instrument-Inspired Voices ----- */
    _playFlute(freq, dur, start, peak) {
      try {
        const osc = this.ctx.createOscillator();
        const harm = this.ctx.createOscillator();
        const harmGain = this.ctx.createGain();
        const vib = this.ctx.createOscillator();
        const vibGain = this.ctx.createGain();
        const lp = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();

        osc.type = 'sine';
        harm.type = 'triangle';
        // Expressive gamaka pitch glide from previous note
        if (this.prevFluteFreq && Math.abs(this.prevFluteFreq - freq) < freq * 0.48) {
          osc.frequency.setValueAtTime(this.prevFluteFreq, start);
          osc.frequency.exponentialRampToValueAtTime(freq, start + Math.min(0.08, dur * 0.24));
          harm.frequency.setValueAtTime(this.prevFluteFreq * 2, start);
          harm.frequency.exponentialRampToValueAtTime(freq * 2, start + Math.min(0.08, dur * 0.24));
        } else {
          osc.frequency.setValueAtTime(freq, start);
          harm.frequency.setValueAtTime(freq * 2, start);
        }

        // Delayed blooming vibrato
        vib.frequency.value = 5.2;
        vibGain.gain.setValueAtTime(0, start);
        vibGain.gain.linearRampToValueAtTime(freq * 0.0085, start + Math.min(0.22, dur * 0.55));
        vib.connect(vibGain);
        vibGain.connect(osc.frequency);

        harmGain.gain.value = 0.11;
        lp.type = 'lowpass';
        lp.frequency.value = 2350;
        lp.Q.value = 0.6;

        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(peak, start + 0.065);
        gain.gain.setValueAtTime(peak * 0.84, start + Math.max(0.08, dur * 0.66));
        gain.gain.exponentialRampToValueAtTime(0.0001, start + dur + 0.09);

        osc.connect(lp);
        harm.connect(harmGain);
        harmGain.connect(lp);
        lp.connect(gain);

        // Subtle bamboo breath-air onset puff
        if (this.whiteNoiseBuffer) {
          const bSrc = this.ctx.createBufferSource();
          bSrc.buffer = this.whiteNoiseBuffer;
          const bBp = this.ctx.createBiquadFilter();
          bBp.type = 'bandpass';
          bBp.frequency.value = Math.min(3400, freq * 2.2);
          bBp.Q.value = 2.6;
          const bGain = this.ctx.createGain();
          bGain.gain.setValueAtTime(0.0001, start);
          bGain.gain.linearRampToValueAtTime(peak * 0.14, start + 0.025);
          bGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.11);
          bSrc.connect(bBp); bBp.connect(bGain); bGain.connect(lp);
          bSrc.start(start); bSrc.stop(start + 0.12);
        }

        this._connectPanned(gain, -0.22, this.musicFilter);

        osc.start(start); harm.start(start); vib.start(start);
        const stopAt = start + dur + 0.11;
        osc.stop(stopAt); harm.stop(stopAt); vib.stop(stopAt);
      } catch (_) {}
    }

    _playNadaswaram(freq, dur, start, peak) {
      try {
        const oscA = this.ctx.createOscillator();
        const oscB = this.ctx.createOscillator();
        const bp1 = this.ctx.createBiquadFilter();
        const bp2 = this.ctx.createBiquadFilter();
        const lp = this.ctx.createBiquadFilter();
        const mix = this.ctx.createGain();
        const gain = this.ctx.createGain();

        oscA.type = 'sawtooth';
        oscB.type = 'triangle';
        oscB.detune.value = 4.5; // Subtle lush reed shimmer

        const glideFrom = (this.prevNadaFreq && Math.abs(this.prevNadaFreq - freq) < freq * 0.5)
          ? this.prevNadaFreq
          : freq * 0.95;
        oscA.frequency.setValueAtTime(glideFrom, start);
        oscA.frequency.exponentialRampToValueAtTime(freq, start + 0.06);
        oscB.frequency.setValueAtTime(glideFrom, start);
        oscB.frequency.exponentialRampToValueAtTime(freq, start + 0.06);

        // Dual warm double-reed formant shaping (prevents harsh buzzy timbre)
        bp1.type = 'bandpass';
        bp1.frequency.value = Math.min(1450, freq * 1.65);
        bp1.Q.value = 1.6;

        bp2.type = 'bandpass';
        bp2.frequency.value = Math.min(2600, freq * 2.95);
        bp2.Q.value = 2.0;

        const g2 = this.ctx.createGain();
        g2.gain.value = 0.45;

        lp.type = 'lowpass';
        lp.frequency.value = 2850;

        mix.gain.value = 0.85;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(peak, start + 0.045);
        gain.gain.setValueAtTime(peak * 0.82, start + Math.max(0.07, dur * 0.72));
        gain.gain.exponentialRampToValueAtTime(0.0001, start + dur + 0.07);

        oscA.connect(mix); oscB.connect(mix);
        mix.connect(bp1); mix.connect(bp2);
        bp1.connect(lp); bp2.connect(g2); g2.connect(lp);
        lp.connect(gain);

        this._connectPanned(gain, 0.24, this.musicFilter);

        oscA.start(start); oscB.start(start);
        const stopAt = start + dur + 0.09;
        oscA.stop(stopAt); oscB.stop(stopAt);
      } catch (_) {}
    }

    _playMridangam(type, start, peak) {
      try {
        if (type === 'thom') {
          // Deep resonant left-head membrane with warm pitch bend
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(132, start);
          osc.frequency.exponentialRampToValueAtTime(68, start + 0.17);
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.linearRampToValueAtTime(peak, start + 0.007);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.24);
          osc.connect(gain);
          this._connectPanned(gain, -0.08, this.musicFilter);
          osc.start(start);
          osc.stop(start + 0.26);
        } else {
          // Right-head tuned strokes (dhin resonant, tha crisp, nam bright ring)
          const fStart = type === 'dhin' ? 305 : type === 'nam' ? 430 : 245;
          const dur = type === 'dhin' ? 0.15 : type === 'nam' ? 0.11 : 0.075;
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(fStart, start);
          osc.frequency.exponentialRampToValueAtTime(fStart * 0.72, start + dur);
          gain.gain.setValueAtTime(peak * (type === 'dhin' ? 0.78 : 0.65), start);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
          osc.connect(gain);
          this._connectPanned(gain, 0.14, this.musicFilter);
          osc.start(start);
          osc.stop(start + dur + 0.02);

          // Crisp short skin-slap transient
          if (this.whiteNoiseBuffer && (type === 'tha' || type === 'nam')) {
            const nSrc = this.ctx.createBufferSource();
            nSrc.buffer = this.whiteNoiseBuffer;
            const hp = this.ctx.createBiquadFilter();
            hp.type = 'bandpass';
            hp.frequency.value = type === 'nam' ? 2400 : 1400;
            hp.Q.value = 1.4;
            const nG = this.ctx.createGain();
            nG.gain.setValueAtTime(peak * 0.26, start);
            nG.gain.exponentialRampToValueAtTime(0.0001, start + 0.032);
            nSrc.connect(hp); hp.connect(nG);
            this._connectPanned(nG, 0.14, this.musicFilter);
            nSrc.start(start); nSrc.stop(start + 0.04);
          }
        }
      } catch (_) {}
    }

    _playTanpuraPluck(freq, start, peak) {
      try {
        const osc = this.ctx.createOscillator();
        const lp = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(freq * 4.2, start);
        lp.frequency.exponentialRampToValueAtTime(freq * 1.4, start + 1.1);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(peak, start + 0.08);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.45);
        osc.connect(lp); lp.connect(gain); gain.connect(this.musicFilter);
        osc.start(start); osc.stop(start + 1.5);
      } catch (_) {}
    }

    _playBassPluck(freq, dur, start, peak) {
      try {
        const osc = this.ctx.createOscillator();
        const lp = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        lp.type = 'lowpass';
        lp.frequency.value = 420;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(peak, start + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + Math.max(0.25, dur));
        osc.connect(lp); lp.connect(gain); gain.connect(this.musicFilter);
        osc.start(start); osc.stop(start + Math.max(0.3, dur) + 0.04);
      } catch (_) {}
    }

    _playBell(freq, dur, start, peak, pan) {
      try {
        for (const [ratio, relVol] of [[1, 1], [2.756, 0.28], [4.07, 0.12]]) {
          const osc = this.ctx.createOscillator();
          const gain = this.ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq * ratio, start);
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.linearRampToValueAtTime(peak * relVol, start + 0.008);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + dur / Math.sqrt(ratio));
          osc.connect(gain);
          this._connectPanned(gain, pan || 0, this.musicFilter);
          osc.start(start);
          osc.stop(start + dur + 0.05);
        }
      } catch (_) {}
    }

    _playManjira(start, peak, pan) {
      try {
        for (const [freq, rel] of [[3136, 0.6], [4698, 0.35]]) {
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, start);
          g.gain.setValueAtTime(peak * rel, start);
          g.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
          osc.connect(g);
          this._connectPanned(g, pan || 0, this.musicFilter);
          osc.start(start);
          osc.stop(start + 0.18);
        }
      } catch (_) {}
    }

    /* ----- Ambience & Sound Effects (Harmonized to D Mohanam on sfxBus) ----- */
    updateAmbience(active, windPower, tensionPct) {
      if (!this.initialized || !this.ctx || !this.windGain || !this.tensionGain) return;
      const now = this.ctx.currentTime;
      if (!active || this.globalMuted || !this.sfxEnabled) {
        this.windGain.gain.setTargetAtTime(0, now, 0.08);
        this.tensionGain.gain.setTargetAtTime(0, now, 0.06);
        return;
      }

      const w = Math.max(0, Math.min(1, windPower));
      this.windGain.gain.setTargetAtTime(0.025 + w * 0.11, now, 0.12);
      this.windFilter.frequency.setTargetAtTime(240 + w * 620, now, 0.15);

      const tNorm = Math.max(0, (tensionPct - 62) / 38);
      this.tensionGain.gain.setTargetAtTime(tNorm * 0.1, now, 0.05);
      this.tensionOsc.frequency.setTargetAtTime(195 + tNorm * 240, now, 0.05);
    }

    _playTone(freq, duration, type, peakGain, slideTo, delay) {
      if (!this.initialized || this.globalMuted || !this.sfxEnabled || !this.ctx || !this.sfxBus) return;
      try {
        const start = this.ctx.currentTime + (delay || 0);
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = type || 'sine';
        osc.frequency.setValueAtTime(freq, start);
        if (slideTo) {
          osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), start + duration);
        }
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(peakGain, start + 0.014);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
        osc.connect(gain);
        gain.connect(this.sfxBus);
        osc.start(start);
        osc.stop(start + duration + 0.02);
      } catch (_) {}
    }

    playClick() {
      this._playTone(587.33, 0.06, 'triangle', 0.11, 369.99);
    }

    playCollect(combo, tokenId) {
      // Harmonized in D Mohanam pentatonic (matches background music!)
      const scale = [N.D5, N.E5, N.Fs5, N.A5, N.B5, N.D6];
      const idx = Math.min(scale.length - 1, Math.max(0, (combo || 1) - 1));
      const base = scale[idx];
      if (tokenId === 'diya' || tokenId === 'firki') {
        this._playTone(base, 0.22, 'triangle', 0.18, base * 1.015, 0);
        this._playTone(base * 1.25, 0.26, 'sine', 0.16, base * 1.26, 0.06);
        this._playTone(base * 1.5, 0.34, 'sine', 0.18, base * 1.5, 0.12);
      } else if (tokenId === 'sugarcane') {
        this._playTone(base, 0.15, 'triangle', 0.16, null, 0);
        this._playTone(base * 1.5, 0.22, 'sine', 0.16, null, 0.055);
      } else {
        this._playTone(base, 0.16, 'sine', 0.16, base * 1.02, 0);
        this._playTone(base * 1.5, 0.14, 'triangle', 0.09, null, 0.03);
      }
    }

    playStringTwang(intensity) {
      const k = Math.max(0.3, Math.min(1, intensity || 0.6));
      this._playTone(220 + k * 90, 0.12, 'sawtooth', 0.055 * k, 146.83);
    }

    playSnap() {
      if (!this.initialized || this.globalMuted || !this.sfxEnabled || !this.ctx) return;
      this._playTone(620, 0.09, 'sawtooth', 0.26, 110, 0);
      this._playTone(340, 0.26, 'triangle', 0.24, 65, 0.04);
      this._playTone(980, 0.05, 'square', 0.14, 220, 0);
    }

    playHit() {
      this._playTone(170, 0.2, 'sawtooth', 0.22, 62, 0);
      this._playTone(293.66, 0.12, 'triangle', 0.12, 98, 0.02);
    }

    playShieldBreak() {
      this._playTone(739.99, 0.22, 'sine', 0.18, 1174.66, 0);
      this._playTone(587.33, 0.25, 'triangle', 0.12, 369.99, 0.05);
    }

    playStageClear() {
      const notes = [N.D5, N.Fs5, N.A5, N.D6];
      notes.forEach((n, i) => {
        this._playTone(n, 0.38, 'triangle', 0.16, n * 1.004, i * 0.09);
        this._playTone(n * 0.5, 0.32, 'sine', 0.08, null, i * 0.09);
      });
    }

    playGameOver() {
      this.fadeOutMusic(1.3);
      // Gentle resolving descending Mohanam cadence
      const notes = [N.A4, N.Fs4, N.E4, N.D4];
      notes.forEach((n, i) => {
        this._playTone(n, 0.34, 'triangle', 0.14, n * 0.985, i * 0.13);
      });
    }

    playGustAlert() {
      this._playTone(369.99, 0.16, 'sine', 0.09, 493.88, 0);
      this._playTone(493.88, 0.2, 'sine', 0.08, 369.99, 0.14);
    }

    playRingPass(count) {
      const notes = [N.D5, N.E5, N.Fs5, N.A5];
      const f = notes[Math.min(notes.length - 1, Math.max(0, (count || 1) - 1))];
      this._playTone(f, 0.2, 'sine', 0.16, f * 1.03, 0);
      this._playTone(f * 1.5, 0.18, 'triangle', 0.09, null, 0.045);
    }

    playMissionComplete() {
      const chord = [N.D5, N.Fs5, N.A5, N.D6];
      chord.forEach((n, i) => {
        this._playTone(n, 0.3, i % 2 === 0 ? 'triangle' : 'sine', 0.14, n * 1.008, i * 0.07);
      });
    }

    playGrandCelebration() {
      const melody = [
        [N.D5, 0.0, 0.28], [N.E5, 0.11, 0.28], [N.Fs5, 0.22, 0.34],
        [N.A5, 0.36, 0.42], [N.D6, 0.54, 0.65], [N.A5, 0.72, 0.48], [N.D6, 0.88, 0.75]
      ];
      for (const [freq, delay, dur] of melody) {
        this._playTone(freq, dur, 'triangle', 0.15, freq * 1.004, delay);
        this._playTone(freq * 0.5, dur * 0.9, 'sine', 0.08, null, delay);
      }
      this._playTone(N.Fs6 || 1479.98, 0.9, 'sine', 0.055, null, 0.54);
      this._playTone(N.D6, 1.0, 'sine', 0.05, null, 0.88);
    }
  }

  Sky.audio = new SoundEngine();
})(window);
