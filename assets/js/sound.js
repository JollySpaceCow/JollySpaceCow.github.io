/**
 * Jolly Space Cow - Sound Engine
 * Hooks into TitleEngine.triggerInteraction() and shakeScreen()
 * to play matching sound effects.
 */

const SoundEngine = {
  ctx: null,
  buffers: {},
  unlocked: false,

  // Audio routing nodes
  masterGain: null,
  dryGain: null,
  reverbSend: null,
  reverbGain: null,
  reverbFilterHp: null,
  reverbFilterLp: null,
  convolver: null,

  // Reverb acoustics configuration
  reverb: {
    enabled: true,
    decay: 1.8,       // Tail length in seconds (RT60)
    preDelay: 0.018,   // Pre-delay in seconds
    wet: 0.28,        // Wet reverb output level
    dry: 0.95,        // Direct dry output level
  },

  // ll toggle state
  llToggle: false,

  // y + c pitch - random each click, subtle range
  yPitchMin: 0.9,
  yPitchMax: 1.1,
  cPitchMin: 0.9,
  cPitchMax: 1.1,

  // O spinning whoosh nodes (Web Audio, not a buffer)
  oSpinNodes: null,

  // Map each interaction to an audio file in /assets/audio/
  sounds: {
    J:              'Boing_SeResourceStd2nd_00001029.ogg',
    ll_a:           'Sound_effect_SeResourceStd2nd_00000267.ogg',
    ll_b:           'Sound_effect_SeResourceStd2nd_00000271.ogg',
    p_explode:      'Music_SeResourceStd2nd_00000133.ogg',
    p_return:       'Plop_SeResourceStd2nd_00000273.ogg',
    w_land:         'Bang_SeResourceStd2nd_00001014.ogg',
    S:              'Siren_SeResourceStd2nd_00001028.ogg',
    y:              'Whistling_Whistle_SeResourceStd2nd_00001034.ogg',
    c:              'Boing_SeResourceStd2nd_00001029.ogg',
    shake:          'Unknown_Sound_SeResourceStdSystem_00000133.ogg',
    pop:            'Plop_SeResourceStd2nd_00000273.ogg',
    moo:            'Moo.mp3',
    vineboom:       'vineboom.mp3',
    bup:            'Bup.mp3',
    bell:           'Bell_SeResourceStdSystem_00000134.ogg',
    bicycle_bell:   'Bicycle_bell_Bell_SeResourceStd2nd_00000237.ogg',
    boing_281:      'Boing_SeResourceStd2nd_00000281.ogg',
    boing_282:      'Boing_SeResourceStd2nd_00000282.ogg',
    boing_303:      'Boing_SeResourceStd2nd_00000303.ogg',
    boing_1040:     'Boing_Sound_effect_SeResourceStd2nd_00001040.ogg',
    clang:          'Clang_SeResourceStd2nd_00000231.ogg',
    coin:           'Coin_(dropping)_SeResourceStd2nd_00000270.ogg',
    plop_275:       'Plop_SeResourceStd2nd_00000275.ogg',
    plop_837:       'Plop_SeResourceStd2nd_00000837.ogg',
    se_274:         'Sound_effect_SeResourceStd2nd_00000274.ogg',
    se_1030:        'Sound_effect_SeResourceStd2nd_00001030.ogg',
    se_1031:        'Sound_effect_SeResourceStd2nd_00001031.ogg',
    se_1033:        'Sound_effect_SeResourceStd2nd_00001033.ogg',
    car_horn:       'Sound_effect_Vehicle_horn_car_horn_honking_SeResourceStd2nd_00000272.ogg',
    unknown_232:    'Unknown_Sound_SeResourceStd2nd_00000232.ogg',
    unknown_233:    'Unknown_Sound_SeResourceStd2nd_00000233.ogg',
    unknown_836:    'Unknown_Sound_SeResourceStd2nd_00000836.ogg',
    unknown_1015:   'Unknown_Sound_SeResourceStd2nd_00001015.ogg',
    unknown_1032:   'Unknown_Sound_SeResourceStd2nd_00001032.ogg',
    unknown_1035:   'Unknown_Sound_SeResourceStd2nd_00001035.ogg',
    unknown_1036:   'Unknown_Sound_SeResourceStd2nd_00001036.ogg',
    unknown_1037:   'Unknown_Sound_SeResourceStd2nd_00001037.ogg',
    unknown_1038:   'Unknown_Sound_SeResourceStd2nd_00001038.ogg',
    unknown_1039:   'Unknown_Sound_SeResourceStd2nd_00001039.ogg',
    unknown_1041:   'Unknown_Sound_SeResourceStd2nd_00001041.ogg',

    fin_head:       'Unknown_Sound_SeResourceStd2nd_00000836.ogg',
    fin_mid:        'Plop_SeResourceStd2nd_00000273.ogg',
    fin_legs:       'Plop_SeResourceStd2nd_00000837.ogg',
    fin_fall:       'Sound_effect_SeResourceStd2nd_00001033.ogg',
    fin_land:       'Bang_SeResourceStd2nd_00001014.ogg',
  },

  init() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      console.warn('🔇 Web Audio API not supported in this browser.');
      return;
    }
    this.ctx = new AudioCtx();
    this.unlocked = true;
    this.setupAudioGraph();
    this.preload();

    const resume = () => {
      if (this.ctx.state === 'suspended') this.ctx.resume();
    };
    window.addEventListener('click', resume);
    window.addEventListener('keydown', resume);
    window.addEventListener('pointerdown', resume);
    document.addEventListener('pointerdown', resume, true);

    this.patchTitleEngine();
    this.patchMrFinance();
    console.log('🔊 Sound Engine Initialised');
  },

  /**
   * Configures the master routing graph, dry output bus, and convolution reverb bus.
   */
  setupAudioGraph() {
    if (!this.ctx) return;

    // Master destination bus
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 1.0;
    this.masterGain.connect(this.ctx.destination);

    // Dry bus (direct audio)
    this.dryGain = this.ctx.createGain();
    this.dryGain.gain.value = this.reverb.dry;
    this.dryGain.connect(this.masterGain);

    // Reverb bus
    this.reverbSend = this.ctx.createGain();
    this.reverbSend.gain.value = 1.0;

    // High-pass filter cuts low-frequency rumble (sub-bass impacts) below 160Hz
    this.reverbFilterHp = this.ctx.createBiquadFilter();
    this.reverbFilterHp.type = 'highpass';
    this.reverbFilterHp.frequency.value = 160;

    // Low-pass filter tames harsh highs above 4500Hz for a warm cosmic acoustic feel
    this.reverbFilterLp = this.ctx.createBiquadFilter();
    this.reverbFilterLp.type = 'lowpass';
    this.reverbFilterLp.frequency.value = 4500;

    // Convolver node loaded with algorithmic stereo impulse response
    this.convolver = this.ctx.createConvolver();
    this.convolver.buffer = this.buildImpulseResponse(this.reverb.decay, this.reverb.preDelay);

    // Wet output gain
    this.reverbGain = this.ctx.createGain();
    this.reverbGain.gain.value = this.reverb.enabled ? this.reverb.wet : 0;

    // Connect reverb signal path
    this.reverbSend.connect(this.reverbFilterHp);
    this.reverbFilterHp.connect(this.reverbFilterLp);
    this.reverbFilterLp.connect(this.convolver);
    this.convolver.connect(this.reverbGain);
    this.reverbGain.connect(this.masterGain);
  },

  /**
   * Synthesises a stereo impulse response with early reflections,
   * frequency damping, and exponential decay.
   */
  buildImpulseResponse(decay = 1.8, preDelay = 0.018) {
    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * (decay + preDelay));
    const impulse = this.ctx.createBuffer(2, length, sampleRate);
    const left = impulse.getChannelData(0);
    const right = impulse.getChannelData(1);
    const preDelaySamples = Math.floor(sampleRate * preDelay);

    // Early reflection taps (subtle spatial cues)
    const earlyTaps = [
      { delay: 0.009, gain: 0.35, pan: -0.4 },
      { delay: 0.017, gain: 0.28, pan: 0.5 },
      { delay: 0.026, gain: 0.22, pan: -0.3 },
      { delay: 0.038, gain: 0.18, pan: 0.2 },
      { delay: 0.052, gain: 0.12, pan: -0.1 }
    ];

    for (const tap of earlyTaps) {
      const tapSample = Math.floor(sampleRate * (preDelay + tap.delay));
      if (tapSample < length) {
        const leftGain = tap.gain * (0.5 - tap.pan * 0.5);
        const rightGain = tap.gain * (0.5 + tap.pan * 0.5);
        left[tapSample] += leftGain;
        right[tapSample] += rightGain;
      }
    }

    // Diffuse stereo reverberant tail with air absorption damping
    let lpL = 0;
    let lpR = 0;
    const damping = 0.08;

    for (let i = preDelaySamples; i < length; i++) {
      const t = (i - preDelaySamples) / sampleRate;
      const envelope = Math.exp(-t * (3.0 / decay));

      const whiteL = (Math.random() * 2 - 1) * envelope;
      const whiteR = (Math.random() * 2 - 1) * envelope;

      lpL = lpL + (whiteL - lpL) * (1 - damping * Math.min(1, t / 0.8));
      lpR = lpR + (whiteR - lpR) * (1 - damping * Math.min(1, t / 0.8));

      left[i] += lpL;
      right[i] += lpR;
    }

    // Normalise peak amplitude
    let maxAmp = 0;
    for (let i = 0; i < length; i++) {
      if (Math.abs(left[i]) > maxAmp) maxAmp = Math.abs(left[i]);
      if (Math.abs(right[i]) > maxAmp) maxAmp = Math.abs(right[i]);
    }
    if (maxAmp > 0) {
      for (let i = 0; i < length; i++) {
        left[i] /= maxAmp;
        right[i] /= maxAmp;
      }
    }

    return impulse;
  },

  /**
   * Adjusts the wet reverb level (0.0 to 1.0).
   */
  setReverbWet(level = 0.28) {
    this.reverb.wet = Math.max(0, Math.min(1, level));
    if (this.reverbGain && this.ctx) {
      this.reverbGain.gain.setTargetAtTime(this.reverb.enabled ? this.reverb.wet : 0, this.ctx.currentTime, 0.05);
    }
  },

  /**
   * Enables or disables reverb processing.
   */
  toggleReverb(enable = !this.reverb.enabled) {
    this.reverb.enabled = Boolean(enable);
    if (this.reverbGain && this.ctx) {
      this.reverbGain.gain.setTargetAtTime(this.reverb.enabled ? this.reverb.wet : 0, this.ctx.currentTime, 0.05);
    }
  },

  /**
   * Updates reverb decay time and rebuilds the impulse response buffer.
   */
  setReverbDecay(seconds = 1.8) {
    this.reverb.decay = Math.max(0.2, Math.min(6.0, seconds));
    if (this.convolver && this.ctx) {
      this.convolver.buffer = this.buildImpulseResponse(this.reverb.decay, this.reverb.preDelay);
    }
  },

  async preload() {
    const base = 'assets/audio/';
    for (const [key, file] of Object.entries(this.sounds)) {
      try {
        const res = await fetch(base + file);
        if (!res.ok) { console.warn(`🔇 Missing: ${file}`); continue; }
        const arrayBuffer = await res.arrayBuffer();
        this.buffers[key] = await this.ctx.decodeAudioData(arrayBuffer);
      } catch (e) {
        console.warn(`🔇 Could not load sound "${key}": ${file}`, e);
      }
    }
    console.log('🔊 Sounds preloaded:', Object.keys(this.buffers));
  },

  play(key, volume = 1.0, pitch = 1.0, reverbSend = 1.0) {
    if (!this.ctx || !this.buffers[key]) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    const source = this.ctx.createBufferSource();
    source.buffer = this.buffers[key];
    source.playbackRate.value = pitch;
    const gain = this.ctx.createGain();
    gain.gain.value = volume;
    source.connect(gain);

    // Direct dry signal
    if (this.dryGain) {
      gain.connect(this.dryGain);
    } else {
      gain.connect(this.ctx.destination);
    }

    // Reverb send
    if (this.reverbSend && reverbSend > 0) {
      if (reverbSend === 1.0) {
        gain.connect(this.reverbSend);
      } else {
        const sendGain = this.ctx.createGain();
        sendGain.gain.value = reverbSend;
        gain.connect(sendGain);
        sendGain.connect(this.reverbSend);
      }
    }

    source.start(0);
  },

  // --- Procedural O spin sound ---
  startOSpin() {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    this.stopOSpin();

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = 150;

    const gain = this.ctx.createGain();
    gain.gain.value = 0;

    osc.connect(gain);

    // Connect to dry and reverb buses
    if (this.dryGain) {
      gain.connect(this.dryGain);
    } else {
      gain.connect(this.ctx.destination);
    }

    if (this.reverbSend) {
      gain.connect(this.reverbSend);
    }

    osc.start();

    this.oSpinNodes = { osc, gain };

    const drive = () => {
      if (!this.oSpinNodes) return;
      const state = TitleEngine.oSwapState;

      if (!state || !TitleEngine.oSwapping) {
        gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2);
        setTimeout(() => this.stopOSpin(), 600);
        return;
      }

      const omega = Math.abs(state.omega);
      const freq = 120 + (omega / 12) * 780;
      const vol  = Math.min(omega / 12, 1) * 0.2;

      osc.frequency.setTargetAtTime(freq, this.ctx.currentTime, 0.04);
      gain.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.04);

      requestAnimationFrame(drive);
    };

    requestAnimationFrame(drive);
  },

  stopOSpin() {
    if (!this.oSpinNodes) return;
    try {
      this.oSpinNodes.osc.stop();
      this.oSpinNodes.osc.disconnect();
      this.oSpinNodes.gain.disconnect();
    } catch (_) {}
    this.oSpinNodes = null;
  },

  // --- Mr Finance sounds ---
  patchMrFinance() {
    let finEl = null;
    let lastAnim = null;

    const animSoundMap = {
      'Receiving An Uppercut': () => SoundEngine.play('fin_head', 0.35),
      'Kidney Hit':            () => SoundEngine.play('fin_mid', 0.35),
      'Sweep Fall':            () => {
        SoundEngine.play('fin_legs', 0.35);
        setTimeout(() => SoundEngine.play('fin_fall', 0.3), 1500);
      },
      'Falling':               () => SoundEngine.play('fin_fall', 0.3),
      'Falling Flat Impact':   () => SoundEngine.play('fin_land', 0.35),
    };

    const watchAttr = (el) => {
      const obs = new MutationObserver(() => {
        const anim = el.getAttribute('animation-name');
        if (anim !== lastAnim) {
          lastAnim = anim;
          if (animSoundMap[anim]) animSoundMap[anim]();
        }
      });
      obs.observe(el, { attributes: true, attributeFilter: ['animation-name'] });
    };

    const bodyObs = new MutationObserver(() => {
      if (finEl) return;
      const el = document.querySelector('model-viewer[src*="FinanCharacter"]');
      if (el) {
        finEl = el;
        lastAnim = el.getAttribute('animation-name');
        watchAttr(el);
      }
    });
    bodyObs.observe(document.body, { childList: true, subtree: true });
  },

  patchTitleEngine() {
    const wait = setInterval(() => {
      if (typeof TitleEngine === 'undefined') return;
      clearInterval(wait);

      // --- triggerInteraction ---
      const origTrigger = TitleEngine.triggerInteraction.bind(TitleEngine);
      TitleEngine.triggerInteraction = (letter, yBase, fontSize) => {
        const char = letter.char;
        const idx  = letter.index;

        if (char === 'J' && idx === 0) {
          const pitch = 0.9 + Math.random() * 0.2;
          SoundEngine.play('J', 0.3, pitch);

        } else if (char === 'w') {
          // No sound on click itself — crash-down and return-up sounds play
          // via the shakeScreen patch below, at the exact moment each happens.
          // Additionally: if this click starts a fresh fall (idle → fall) and
          // it's never clicked again, title-engine.js silently snaps it back
          // to idle with no animation or sound. Rather than guess the timing
          // with a setTimeout (unreliable — the rAF loop can push our timer
          // past the real reset), we poll every frame and catch the actual
          // fall → idle transition the instant it happens.
          if (letter.anim.mode === 'idle') {
            const watch = () => {
              const m = letter.anim.mode;
              if (m === 'reverse') return; // clicked again — handled by shakeScreen instead
              if (m !== 'fall') return; // safety bail
              const elapsed = (performance.now() - letter.anim.start) / 1000;
              // 2.4s is when title-engine.js starts the shrink/flip/reappear
              // visual (durations 2.4→3.1s) before finally setting mode idle.
              // Fire right as that visual starts, not when it finishes.
              if (elapsed >= 2.4) {
                SoundEngine.play('S', 0.3);
                return;
              }
              requestAnimationFrame(watch);
            };
            requestAnimationFrame(watch);
          }

        } else if (char === 'p' && idx === 7) {
          const inPhysics = TitleEngine.interactiveLetters.some(l => l.anim.mode === 'physics');
          if (inPhysics) {
            SoundEngine.play('p_return', 0.3);
          } else {
            SoundEngine.play('p_explode', 0.3);
          }

        } else if (char === 'y') {
          const pitch = SoundEngine.yPitchMin + Math.random() * (SoundEngine.yPitchMax - SoundEngine.yPitchMin);
          SoundEngine.play('y', 0.3, pitch);

        } else if (char.toLowerCase() === 'o') {
          SoundEngine.startOSpin();

        } else if (char === 'l' && (idx === 2 || idx === 3)) {
          SoundEngine.llToggle = !SoundEngine.llToggle;
          SoundEngine.play(SoundEngine.llToggle ? 'll_a' : 'll_b', 0.3);

        } else if (char === 'c' && idx === 9) {
          const pitch = SoundEngine.cPitchMin + Math.random() * (SoundEngine.cPitchMax - SoundEngine.cPitchMin);
          SoundEngine.play('c', 0.3, pitch);

        } else if (char === 'S') {
          const pitch = 0.9 + Math.random() * 0.2;
          SoundEngine.play('S', 0.25, pitch);
        }

        origTrigger(letter, yBase, fontSize);
      };

      // --- shakeScreen ---
      // title-engine.js calls this both when w hits the ground (mode 'fall')
      // and when w arrives back home (mode 'reverse') — same 600ms delay
      // in both cases. Play the identical bang, same pitch, for both.
      const origShake = TitleEngine.shakeScreen.bind(TitleEngine);
      TitleEngine.shakeScreen = () => {
        const wFalling   = TitleEngine.interactiveLetters.some(l => l.char === 'w' && l.anim.mode === 'fall');
        const wReturning = TitleEngine.interactiveLetters.some(l => l.char === 'w' && l.anim.mode === 'reverse');
        if (wFalling) {
          SoundEngine.play('w_land', 0.3, 1.15);
        } else if (wReturning) {
          SoundEngine.play('w_land', 0.3, 0.85);
        } else {
          SoundEngine.play('shake', 0.25);
        }
        origShake();
      };

      console.log('🔊 TitleEngine patched with sounds');
    }, 50);
  }
};

window.SoundEngine = SoundEngine;
SoundEngine.init();
