/**
 * Jolly Space Cow - Title Interaction Engine
 * Manages the animated, interactive title with WebGL backgrounds and physics-based hit detection.
 */

/**
 * Jolly Space Cow - Newton's Cradle Physics Module
 * Handles pendulum kinematics, elastic letter collisions, wire rendering, and collision sparks.
 */
const NewtonsCradle = {
  _cradleLocked: false,
  _cradleScrollAccum: 0,
  _lastDragMoved: false,
  cradleState: null,
  cradleSparks: [],
  dragState: null,
  isDraggingLetter: false,
  _customSoundIndex: -1,

  /**
   * Check if Newton's Cradle mode is enabled.
   */
  isEnabled() {
    return this._cradleLocked;
  },

  /**
   * Cycles through all available sound effects in SoundEngine on pressing key '7'.
   */
  cycleCollisionSound(titleEngine) {
    const sEngine = window.SoundEngine || (typeof SoundEngine !== 'undefined' ? SoundEngine : null);
    if (!sEngine || !sEngine.sounds) return;
    const soundKeys = Object.keys(sEngine.sounds);
    if (!soundKeys.length) return;

    this._customSoundIndex = (this._customSoundIndex + 1) % soundKeys.length;
    const chosenKey = soundKeys[this._customSoundIndex];
    console.log(`🔊 Newton's Cradle sound cycled to [${this._customSoundIndex + 1}/${soundKeys.length}]: ${chosenKey}`);
    
    // Play an immediate sample preview of the chosen sound
    sEngine.play(chosenKey, 0.45, 1.0);
  },

  /**
   * Retrieves active collision sound effect key.
   */
  getCurrentCollisionSound(titleEngine) {
    const sEngine = window.SoundEngine || (typeof SoundEngine !== 'undefined' ? SoundEngine : null);
    if (this._customSoundIndex >= 0 && sEngine && sEngine.sounds) {
      const soundKeys = Object.keys(sEngine.sounds);
      if (soundKeys[this._customSoundIndex]) {
        return soundKeys[this._customSoundIndex];
      }
    }
    const isJelly = Boolean(titleEngine && titleEngine.jellyMode);
    return isJelly ? 'pop' : 'll_a';
  },

  /**
   * Toggle or set the cradle active state.
   */
  setLocked(locked, titleEngine) {
    this._cradleLocked = locked;
    if (!locked) {
      this.exit(titleEngine);
    }
  },

  /**
   * Triggers or kicks the Newton's Cradle letter simulation.
   * @param {object} titleEngine - Reference to TitleEngine
   * @param {object|null} clickedLetter - Specific letter clicked/dragged (or null for default)
   * @param {number} fontSize - Active font size
   */
  trigger(titleEngine, clickedLetter, fontSize) {
    const dpr = titleEngine.metrics.dpr;
    const now = performance.now();
    const seoTitle = document.getElementById('seo-title');
    if (!seoTitle || titleEngine.interactiveLetters.length === 0) return;

    // Cancel any active oSwapping so o-swap animation doesn't reset 'o' letters to 'idle' later
    titleEngine.oSwapping = false;
    titleEngine.oSwapState = null;

    const rect = seoTitle.getBoundingClientRect();
    const startX = (rect.left + rect.width / 2) * dpr - (titleEngine.metrics.totalWidth / 2);
    const yBase = (rect.top + rect.height / 2) * dpr;

    if (!this.cradleState || !this.cradleState.active) {
      const lettersMap = {};
      const letterNodes = [];

      titleEngine.interactiveLetters.forEach((item) => {
        if (!item.char.trim()) return;
        item.anim.mode = 'cradle';
        item.anim.start = now;
        const origX = startX + item.relX + item.width / 2;
        const origY = yBase;

        const node = {
          letter: item,
          index: item.index,
          origX: origX,
          origY: origY,
          width: item.width,
          theta: 0,
          omega: 0,
          squishX: 1.0,
          squishY: 1.0
        };
        lettersMap[item.index] = node;
        letterNodes.push(node);
      });

      // Sort nodes horizontally by resting origX position
      letterNodes.sort((a, b) => a.origX - b.origX);

      // Initial swing angle for clicked letter (or default to letter 'a' at index 8)
      const targetIndex = clickedLetter ? clickedLetter.index : 8;
      const clickedNode = lettersMap[targetIndex] || letterNodes[Math.floor(letterNodes.length / 2)];

      if (clickedNode) {
        // Swing pulled back towards left by default (approx -38 degrees) with initial downward push
        clickedNode.theta = -0.65;
        clickedNode.omega = -3.5;
      }

      this.cradleState = {
        active: true,
        lettersMap: lettersMap,
        nodes: letterNodes,
        lastTime: now
      };
      this.cradleSparks = [];
    } else if (clickedLetter && this.cradleState.lettersMap[clickedLetter.index]) {
      // Newton's cradle already active: kick the clicked letter to add momentum
      clickedLetter.anim.mode = 'cradle';
      const node = this.cradleState.lettersMap[clickedLetter.index];
      if (node) {
        const kickDir = clickedLetter.index < 7 ? -1 : 1;
        node.theta += kickDir * 0.45;
        node.omega += kickDir * 4.2;
      }
    }
  },

  /**
   * Updates Newton's Cradle pendulum mechanics and collision momentum transfers.
   */
  updatePhysics(titleEngine, dt, fontSize, yBase) {
    if (!this.cradleState || !this.cradleState.active) return;

    const dpr = titleEngine.metrics.dpr;
    const nodes = this.cradleState.nodes;
    const L = Math.max(fontSize * 2.1, 140 * dpr);
    const g = 14.5 * L; // Pendulum acceleration scaling (omega_0^2 = g/L = 14.5)
    const damping = Math.pow(0.996, dt * 60); // Air resistance

    // 1. Step individual pendulums
    nodes.forEach(node => {
      node.letter.anim.mode = 'cradle';
      if (this.dragState && this.dragState.hasMoved && this.dragState.letter.index === node.index) return; // Currently dragged by pointer

      const alpha = -(g / L) * Math.sin(node.theta);
      node.omega += alpha * dt;
      node.omega *= damping;
      node.theta += node.omega * dt;

      // Squish spring relaxation back to 1.0
      node.squishX += (1.0 - node.squishX) * Math.min(1.0, 14.0 * dt);
      node.squishY += (1.0 - node.squishY) * Math.min(1.0, 14.0 * dt);
    });

    // 2. Elastic collision momentum transfer between adjacent letters
    const restitution = 0.96; // High energy transfer for classic Newton's Cradle
    for (let i = 0; i < nodes.length - 1; i++) {
      const n1 = nodes[i];
      const n2 = nodes[i + 1];

      if (n1.letter.anim.mode !== 'cradle' || n2.letter.anim.mode !== 'cradle') continue;

      const x1 = n1.origX + L * Math.sin(n1.theta);
      const x2 = n2.origX + L * Math.sin(n2.theta);

      // Contact threshold based on letter widths
      const minDist = (n1.width + n2.width) * 0.47;
      const relDist = x2 - x1;

      // Relative angular velocity towards each other
      const relOmega = n1.omega - n2.omega;

      if (relDist <= minDist && relOmega > 0) {
        // Elastic collision velocity exchange
        const avgOmega = (n1.omega + n2.omega) / 2;
        const diffOmega = (n1.omega - n2.omega) / 2;

        n1.omega = avgOmega - restitution * diffOmega;
        n2.omega = avgOmega + restitution * diffOmega;

        // Position separation constraint to prevent overlap
        const overlap = minDist - relDist;
        const dTheta = overlap / L;
        n1.theta -= dTheta * 0.5;
        n2.theta += dTheta * 0.5;

        // Collision impact visual effects, squish & sound
        const impactVel = Math.abs(relOmega);
        if (impactVel > 0.05) {
          n1.squishX = 0.84; n1.squishY = 1.16;
          n2.squishX = 0.84; n2.squishY = 1.16;

          const sparkX = (x1 + x2) / 2;
          const sparkY = yBase - fontSize * 0.1;
          this.spawnCradleSpark(titleEngine, sparkX, sparkY, impactVel);

          const nowMs = performance.now();
          if (nowMs - (this._lastPopTime || 0) > 35) {
            this._lastPopTime = nowMs;
            const sEngine = window.SoundEngine || (typeof SoundEngine !== 'undefined' ? SoundEngine : null);
            if (sEngine && typeof sEngine.play === 'function') {
              const soundKey = this.getCurrentCollisionSound(titleEngine);
              const pitch = 0.95 + Math.min(0.4, impactVel * 0.12) + (Math.random() * 0.1 - 0.05);
              const vol = Math.min(0.85, 0.45 + impactVel * 0.15);
              sEngine.play(soundKey, vol, pitch);
            }
          }
        }
      }
    }

    // 3. Check for settling condition (motion decayed)
    if (!this.isDraggingLetter) {
      let maxEnergy = 0;
      nodes.forEach(node => {
        if (node.letter.anim.mode === 'cradle') {
          const kinetic = 0.5 * node.omega * node.omega;
          const potential = (g / L) * (1 - Math.cos(node.theta));
          maxEnergy = Math.max(maxEnergy, kinetic + potential);
        }
      });

      if (maxEnergy < 0.0002) {
        this.exit(titleEngine);
      }
    }
  },

  /**
   * Spawns collision sparks when letters collide in Newton's Cradle mode.
   */
  spawnCradleSpark(titleEngine, x, y, impactVel) {
    if (!this.cradleSparks) this.cradleSparks = [];
    const count = Math.min(6, 2 + Math.floor(impactVel * 3));
    const dpr = titleEngine.metrics.dpr;

    for (let i = 0; i < count; i++) {
      const angle = (Math.random() - 0.5) * Math.PI;
      const speed = (60 + Math.random() * 120) * dpr;
      this.cradleSparks.push({
        x: x,
        y: y,
        vx: Math.sin(angle) * speed,
        vy: -Math.abs(Math.cos(angle)) * speed,
        size: 1.5 + Math.random() * 2.0,
        life: 0.25 + Math.random() * 0.2,
        colour: Math.random() > 0.4 ? '#ffffff' : '#70e0ff'
      });
    }
  },

  /**
   * Renders suspension wires and collision sparks onto the canvas context.
   */
  renderWiresAndSparks(ctx, titleEngine, fontSize, dt) {
    const dpr = titleEngine.metrics.dpr;

    // Overhead suspension wires
    if (this.cradleState && this.cradleState.active) {
      const L = Math.max(fontSize * 2.1, 140 * dpr);
      ctx.save();
      this.cradleState.nodes.forEach(node => {
        if (node.letter.anim.mode !== 'cradle') return;
        const curX = node.origX + L * Math.sin(node.theta);
        const curY = node.origY + L * (1 - Math.cos(node.theta));
        const pivotX = node.origX;
        const pivotY = node.origY - L;

        // Suspension wire
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
        ctx.lineWidth = 1.5 * dpr;
        ctx.beginPath();
        ctx.moveTo(pivotX, pivotY);
        ctx.lineTo(curX, curY - (fontSize * 0.3 * dpr));
        ctx.stroke();

        // Pivot anchor rivet
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(pivotX, pivotY, 3.2 * dpr, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
    }

    // Spark particles
    if (this.cradleSparks && this.cradleSparks.length > 0) {
      ctx.save();
      this.cradleSparks.forEach(sp => {
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.life -= dt * 3.5;
        if (sp.life <= 0) return;
        ctx.globalAlpha = Math.max(0, sp.life);
        ctx.fillStyle = sp.colour;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.size * dpr, 0, Math.PI * 2);
        ctx.fill();
      });
      this.cradleSparks = this.cradleSparks.filter(sp => sp.life > 0);
      ctx.restore();
    }
  },

  /**
   * Evaluates state transform for a letter in 'cradle' mode.
   */
  evaluateLetterState(letter, titleEngine, state) {
    if (this.cradleState && this.cradleState.lettersMap) {
      const node = this.cradleState.lettersMap[letter.index];
      if (node) {
        const dpr = titleEngine.metrics.dpr;
        const fontSize = parseFloat(titleEngine.metrics.font.split(' ')[1]) || 80;
        const L = Math.max(fontSize * 2.1, 140 * dpr);
        state.x = node.origX + L * Math.sin(node.theta);
        state.y = node.origY + L * (1 - Math.cos(node.theta));
        state.rot = node.theta;
        state.scaleX = node.squishX;
        state.scaleY = node.squishY;
      }
    }
    return state;
  },

  /**
   * Cleanly exits Newton's Cradle mode, resetting all letters to idle.
   */
  exit(titleEngine) {
    this._cradleLocked = false;
    if (!this.cradleState) return;
    this.cradleState.active = false;
    if (this.cradleState.nodes) {
      this.cradleState.nodes.forEach(node => {
        if (node.letter.anim.mode === 'cradle') {
          node.letter.anim.mode = 'idle';
        }
      });
    }
    this.cradleState = null;
    this.cradleSparks = [];
    if (this.dragState) {
      this.dragState = null;
      this.isDraggingLetter = false;
      document.body.style.cursor = '';
    }
  },

  /**
   * Pointer drag handlers (PointerDown / PointerMove / PointerUp)
   */
  handlePointerDown(e, titleEngine) {
    if (e.button !== undefined && e.button !== 0) return;
    if (!this.isEnabled()) return;
    const dpr = titleEngine.metrics.dpr;
    const mx = e.clientX * dpr, my = e.clientY * dpr;
    const hitLetter = titleEngine.getLetterAtPoint(mx, my);

    if (hitLetter) {
      this.dragState = {
        letter: hitLetter,
        startX: mx,
        startY: my,
        lastMx: mx,
        lastMy: my,
        lastTime: performance.now(),
        hasMoved: false
      };
      this.isDraggingLetter = false;
    }
  },

  handlePointerMove(e, titleEngine) {
    if (!this.isEnabled()) return;
    const dpr = titleEngine.metrics.dpr;
    const mx = e.clientX * dpr, my = e.clientY * dpr;
    const now = performance.now();

    if (this.dragState && this.isEnabled()) {
      const dx = mx - this.dragState.startX;
      const dy = my - this.dragState.startY;

      if (!this.dragState.hasMoved && Math.hypot(dx, dy) > 4 * dpr) {
        this.dragState.hasMoved = true;
        this.isDraggingLetter = true;
        document.body.style.cursor = 'grabbing';

        const fontSize = parseFloat(titleEngine.metrics.font.split(' ')[1]) || 80;
        this.trigger(titleEngine, this.dragState.letter, fontSize);
      }

      if (this.dragState.hasMoved && this.cradleState && this.cradleState.active) {
        const node = this.cradleState.lettersMap[this.dragState.letter.index];
        if (node) {
          const fontSize = parseFloat(titleEngine.metrics.font.split(' ')[1]) || 80;
          const L = Math.max(fontSize * 2.1, 140 * dpr);
          const pivotX = node.origX;
          const pivotY = node.origY - L;

          const targetTheta = Math.atan2(mx - pivotX, my - pivotY);
          const clampedTheta = Math.max(-1.3, Math.min(1.3, targetTheta));

          const dt = Math.max(0.001, (now - this.dragState.lastTime) / 1000);
          const dTheta = clampedTheta - node.theta;
          const vTheta = dTheta / dt;

          node.theta = clampedTheta;
          node.omega = vTheta * 0.75;

          this.dragState.lastMx = mx;
          this.dragState.lastMy = my;
          this.dragState.lastTime = now;
        }
      }
    } else if (this.isEnabled()) {
      const hit = titleEngine.getLetterAtPoint(mx, my);
      if (hit && !this.isDraggingLetter) {
        document.body.style.cursor = 'grab';
      } else if (!this.isDraggingLetter) {
        document.body.style.cursor = '';
      }
    }
  },

  handlePointerUp(e, titleEngine) {
    if (this.dragState) {
      const wasMoved = this.dragState.hasMoved;
      this._lastDragMoved = wasMoved;
      const targetLetter = this.dragState.letter;

      this.dragState = null;
      this.isDraggingLetter = false;
      document.body.style.cursor = '';

      return { wasMoved, targetLetter };
    }
    return null;
  }
};

const TitleEngine = {
  canvas: null,
  ctx: null,
  webgl: { canvas: null, gl: null, program: null, timeLoc: null, resLoc: null },
  
  metrics: { font: '', spacing: '0px', dpr: 1, totalWidth: 0, y: 0, startX: 0 },
  interactiveLetters: [], // Array of { char, index, relX, width, anim: { mode, start, ... } }
  particles: [], // Array of active smoke particles
  cachedHulls: {},
  cachedTightHulls: {},
  isSpacePaused: false,
  playTransition: 0, // 0 = playing (ll), 1 = paused (triangle)
  oSwapping: false,
  oSwapState: null,
  colorMode: 0, 
  yClickCount: 0,
  currentHue: 0,
  lastHue: 0,
  hueRoster: [],
  hueRosterIndex: 0,
  fontReady: false,

  // --- Jelly Easter Egg ---
  jellyMode: false,       // True once the jelly easter egg is activated
  jellyTint: 0,           // 0→1 blend of jelly green overlay (animates in)

  // --- Configuration ---
  config: {
    physics: {
      gravity: 800,
      bounce: 0.72,
      airFriction: 0.985,
      floorFriction: 0.75,
      rotFriction: 0.8,
      stagnationTime: 800, // ms
      stillThreshold: 10,   // px/s
      floorThreshold: 5     // px
    },
    durations: {
      jump: 0.9,
      fall: 3.1, // Full cycle including flip
      reverse: 1.0,
      explode: 1.2,
      return: 0.8,
      swing: 2.0,
      flipShrink: 0.3,
      flipPause: 0.1,
      flipGrow: 0.3,
      swap: 0.9
    }
  },

  init() {
    this.canvas = document.getElementById('voronoi-canvas');
    if (!this.canvas) return;
    this.ctx = this.canvas.getContext('2d');
    
    if (this.canvas.parentElement !== document.body) {
      document.body.appendChild(this.canvas);
    }
    this.canvas.style.position = 'fixed';
    this.canvas.style.top = '0px';
    this.canvas.style.left = '0px';
    this.canvas.style.zIndex = '50';
    this.canvas.style.pointerEvents = 'none';
    this.canvas.style.opacity = '0';
    this._lastCanvasOpacity = '0';

    this.initWebGL();
    this.bindEvents();
    this.handleResize();
    this.initFontLoading();
    this.initialiseHueRoster();

    requestAnimationFrame((t) => this.render(t));
    console.log("🎨 Title Engine Initialised");
  },

  /**
   * Initialises font loading handlers so the canvas title accurately uses the
   * custom 'Outfit' font instead of defaulting to a system fallback font.
   */
  initFontLoading() {
    let fontHandled = false;

    const onFontReady = (force = false) => {
      const isLoaded = force || !document.fonts || !document.fonts.check || document.fonts.check('900 1em Outfit', 'Jolly Space Cow');
      if (isLoaded && !fontHandled) {
        fontHandled = true;
        this.fontReady = true;
        this.updateMetrics();
        console.log("🎨 Title Engine Metrics Updated (Fonts Loaded)");
      }
    };

    if (!document.fonts || !document.fonts.check || document.fonts.check('900 1em Outfit', 'Jolly Space Cow')) {
      onFontReady();
    }

    if (document.fonts) {
      // 1. Actively request the Outfit 900 font face for canvas rendering
      if (document.fonts.load) {
        document.fonts.load('900 1em Outfit', 'Jolly Space Cow').then((fonts) => {
          if (fonts && fonts.length > 0) {
            onFontReady(true);
          }
        }).catch(() => {});
      }

      // 2. Resolve on standard document.fonts.ready promise
      document.fonts.ready.then(() => {
        onFontReady();
      });

      // 3. Listen for loadingdone in case stylesheet loads asynchronously
      document.fonts.addEventListener('loadingdone', () => {
        onFontReady();
      });

      // 4. Fallback interval check to ensure custom font is caught promptly
      let checkCount = 0;
      const fontCheckTimer = setInterval(() => {
        checkCount++;
        if (document.fonts.check && document.fonts.check('900 1em Outfit', 'Jolly Space Cow')) {
          clearInterval(fontCheckTimer);
          onFontReady();
        } else if (checkCount >= 20) {
          clearInterval(fontCheckTimer);
          onFontReady(true);
        }
      }, 50);
    }

    // 5. Window load event guarantees all linked stylesheets are fully fetched
    if (document.readyState === 'complete') {
      onFontReady();
    } else {
      window.addEventListener('load', () => {
        if (document.fonts && document.fonts.load) {
          document.fonts.load('900 1em Outfit', 'Jolly Space Cow').then(onFontReady).catch(() => {});
        } else {
          onFontReady();
        }
      });
    }
  },

  initWebGL() {
    const webglCanvas = document.createElement('canvas');
    const gl = webglCanvas.getContext('webgl');
    if (!gl) return;

    const vs = `attribute vec2 position; void main() { gl_Position = vec4(position, 0.0, 1.0); }`;
    const fs = `
      precision mediump float;
      uniform float u_time;
      uniform vec2 u_resolution;
      uniform float u_hue;

      vec3 hueShift(vec3 color, float hue) {
        const vec3 k = vec3(0.57735);
        float cosAngle = cos(hue);
        return color * cosAngle + cross(k, color) * sin(hue) + k * dot(k, color) * (1.0 - cosAngle);
      }

      vec3 hash33(vec3 p) {
        p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)));
        return fract(sin(p) * 43758.5453123);
      }
      float voronoi(vec3 x) {
        vec3 p = floor(x); vec3 f = fract(x); float res = 100.0;
        for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
          vec3 b = vec3(float(i), float(j), float(k));
          vec3 r = vec3(b) - f + hash33(p + b);
          float d = dot(r, r); if (d < res) res = d;
        }
        return sqrt(res);
      }
      void main() {
        vec2 st = gl_FragCoord.xy / u_resolution.y;
        float t = u_time;
        float v1 = voronoi(vec3(st * 3.5 + vec2(t * 0.08, t * 0.06), t * 0.25));
        float v2 = voronoi(vec3(st * 5.0 - vec2(t * 0.12, t * -0.07), t * 0.35 + 50.0));
        float v3 = voronoi(vec3(st * 8.0 + vec2(t * 0.05, t * 0.1), t * 0.2 + 200.0));
        float edge1 = pow(v1 * 1.4, 5.0); float edge2 = pow(v2 * 1.3, 4.0); float edge3 = pow(v3 * 1.2, 3.5);
        float caustic = (edge1 + edge2 * 0.8 + edge3 * 0.35) * 0.7;
        float glow = (pow(v1 * 1.1, 2.0) + pow(v2 * 1.0, 2.0)) * 0.25;
        caustic = clamp(caustic, 0.0, 1.0); glow = clamp(glow, 0.0, 1.0);
        vec3 deepBlue = vec3(0.08, 0.42, 0.95); vec3 icyCyan = vec3(0.45, 0.82, 1.0); vec3 white = vec3(1.0, 1.0, 1.0);
        vec3 color = mix(deepBlue, icyCyan, glow); color = mix(color, white, caustic);
        
        if (abs(u_hue) > 0.001) {
          color = hueShift(color, u_hue);
          float gray = dot(color, vec3(0.299, 0.587, 0.114));
          color = mix(color, vec3(gray), 0.4); 
          color *= 0.85; 
        }
        
        color = color * 1.1 + vec3(0.02, 0.04, 0.08); gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
      }
    `;


    const compile = (type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s;
    };

    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(program);
    gl.useProgram(program);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, -1,1, 1,-1, 1,1]), gl.STATIC_DRAW);

    const pos = gl.getAttribLocation(program, "position");
    gl.enableVertexAttribArray(pos);
    gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);

    this.webgl = { 
      canvas: webglCanvas, gl, program, 
      timeLoc: gl.getUniformLocation(program, "u_time"), 
      resLoc: gl.getUniformLocation(program, "u_resolution"),
      hueLoc: gl.getUniformLocation(program, "u_hue")
    };
  },

  updateMetrics() {
    const seoTitle = document.getElementById('seo-title');
    if (!seoTitle) return;
    this.metrics.dpr = window.devicePixelRatio || 1;
    const comp = window.getComputedStyle(seoTitle);
    const fontSize = parseFloat(comp.fontSize) * this.metrics.dpr;
    this.metrics.fontSize = fontSize;
    this.metrics.font = `${comp.fontWeight} ${fontSize}px ${comp.fontFamily}`;
    const letterSpacingPx = parseFloat(comp.letterSpacing);
    this.metrics.spacing = isNaN(letterSpacingPx) ? '0px' : (letterSpacingPx * this.metrics.dpr) + 'px';
    
    const tempCtx = this.ctx;
    tempCtx.font = this.metrics.font;
    tempCtx.letterSpacing = this.metrics.spacing;
    
    const text = seoTitle.textContent.replace(/\s+/g, ' ').trim();
    this.metrics.totalWidth = tempCtx.measureText(text).width;

    this.updateLayoutMetrics();

    const oldLetters = this.interactiveLetters;
    this.interactiveLetters = [];
    
    const spacingPx = parseFloat(this.metrics.spacing) || 0;

    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      const x = tempCtx.measureText(text.substring(0, i)).width;
      const nextX = tempCtx.measureText(text.substring(0, i + 1)).width;
      const charWidth = nextX - x - spacingPx;
      
      const isOorEMorph = (i === 1) && oldLetters[i] && (
        (char.toLowerCase() === 'o' && oldLetters[i].char.toLowerCase() === 'e') ||
        (char.toLowerCase() === 'e' && oldLetters[i].char.toLowerCase() === 'o')
      );
      
      const existing = oldLetters[i] && (oldLetters[i].char === char || isOorEMorph) ? oldLetters[i].anim : { mode: 'idle', start: 0 };
      const currentChar = (isOorEMorph) ? oldLetters[i].char : char;

      this.interactiveLetters.push({ char: currentChar, index: i, relX: x, width: charWidth, anim: existing });
    }
    this.updateHulls();
  },

  updateLayoutMetrics() {
    const seoTitle = document.getElementById('seo-title');
    if (!seoTitle) return;
    const rect = seoTitle.getBoundingClientRect();
    const dpr = this.metrics.dpr || (window.devicePixelRatio || 1);
    const fontSize = this.metrics.fontSize || 0;
    this.metrics.rect = rect;
    this.metrics.y = (rect.top + rect.height / 2) * dpr + (fontSize * 0.05);
    this.metrics.startX = (rect.left + rect.width / 2) * dpr - (this.metrics.totalWidth / 2);
    this.metrics.floor = (window.innerHeight - 50) * dpr;
  },

  handleResize() {
    const dpr = window.devicePixelRatio || 1;
    this.metrics.dpr = dpr;
    const width = window.innerWidth * dpr;
    const height = window.innerHeight * dpr;
    
    if (this.canvas.width !== Math.floor(width) || this.canvas.height !== Math.floor(height)) {
      this.canvas.width = Math.floor(width);
      this.canvas.height = Math.floor(height);
      this.canvas.style.width = window.innerWidth + 'px';
      this.canvas.style.height = window.innerHeight + 'px';
      
      // Dynamic WebGL resolution scale:
      // Use a lower scale on mobile/touch devices (high DPR + small GPU = lag).
      // Desktop keeps the original 0.5 scale for razor-sharp, crisp caustics.
      const isMobile = window.matchMedia('(max-width: 768px)').matches ||
        (navigator.maxTouchPoints > 0 && window.innerWidth < 1024);
      const scale = isMobile ? 0.22 : 0.5;
      this.webgl.canvas.width = Math.floor(width * scale);
      this.webgl.canvas.height = Math.floor(height * scale);
      this.webgl.gl.viewport(0, 0, this.webgl.canvas.width, this.webgl.canvas.height);
      this.updateMetrics();
    } else {
      this.updateLayoutMetrics();
    }
  },

  updateHulls() {
    if (!this.metrics.font) return;
    const uniqueChars = [...new Set(this.interactiveLetters.map(l => l.char))];
    this.cachedHulls = {};
    this.cachedTightHulls = {};
    uniqueChars.forEach(char => {
      if (char.trim()) {
        this.cachedHulls[char] = this.calculateHullForLetter(char);
        this.cachedTightHulls[char] = this.calculateHullForLetter(char, 0);
      }
    });
  },

  calculateHullForLetter(letter, customPadding) {
    const font = this.metrics.font;
    if (!font) return [];
    const parts = font.split(' ');
    if (parts.length < 3) return [];
    
    const dpr = this.metrics.dpr || 1;
    const fontSize = this.metrics.fontSize || parseFloat(parts[1]) || 80;
    const tempCanvas = document.createElement('canvas');
    const tempCtx = tempCanvas.getContext('2d');
    tempCtx.font = font;
    const metrics = tempCtx.measureText(letter);
    const width = Math.ceil(metrics.width) || 1;
    const height = Math.ceil(fontSize * 2) || 1;
    tempCanvas.width = width; tempCanvas.height = height;
    tempCtx.font = font; tempCtx.textBaseline = 'middle'; tempCtx.fillStyle = 'white';
    tempCtx.fillText(letter, 0, height / 2);

    const data = tempCtx.getImageData(0, 0, width, height).data;
    const points = [];
    const step = Math.max(1, Math.floor(fontSize / 60));
    const padX = customPadding !== undefined ? customPadding : Math.max(2 * dpr, fontSize * 0.025);
    const padY = customPadding !== undefined ? customPadding : Math.max(3 * dpr, fontSize * 0.045);
    
    for (let y = 0; y < height; y += step) {
      for (let x = 0; x < width; x += step) {
        if (data[(y * width + x) * 4 + 3] > 10) {
          if (padX === 0 && padY === 0) {
            points.push({ x: x, y: y - height / 2 });
          } else {
            points.push({ x: x - padX, y: (y - height / 2) - padY });
            points.push({ x: x + padX, y: (y - height / 2) - padY });
            points.push({ x: x - padX, y: (y - height / 2) + padY });
            points.push({ x: x + padX, y: (y - height / 2) + padY });
          }
        }
      }
    }
    return Physics.getConvexHull(points);
  },

  /**
   * Returns the tight (unpadded) hull for a character, falling back to its padded hull.
   */
  getTightHull(char) {
    return (this.cachedTightHulls && this.cachedTightHulls[char]) || this.cachedHulls[char];
  },

  /**
   * Evaluates a single letter's hit state at canvas point, returning a candidate or null.
   */
  evaluateLetterCandidate(letter, point, state) {
    if (!letter || !letter.char.trim() || !this.cachedHulls[letter.char]) return null;
    if (Math.abs(state.scaleX) < 0.01 || Math.abs(state.scaleY) < 0.01) return null;

    const hitHull = Physics.getTransformedHull(
      this.cachedHulls[letter.char],
      state.x, state.y, state.scaleX, state.scaleY, state.rot,
      -letter.width / 2, 0
    );
    if (!Physics.isPointInPolygon(point, hitHull)) return null;

    const tightHull = Physics.getTransformedHull(
      this.getTightHull(letter.char),
      state.x, state.y, state.scaleX, state.scaleY, state.rot,
      -letter.width / 2, 0
    );
    const tightDist = Physics.getSignedDistanceToPolygon(point, tightHull);
    return { letter, z: state.z || 0, tightDist };
  },

  /**
   * Selects the single best hit candidate when multiple letter hitboxes overlap.
   * Prefers foreground letters (higher z) and then the deepest/closest tight-glyph match.
   */
  pickBestCandidate(candidates) {
    if (!candidates || candidates.length === 0) return null;
    let best = candidates[0];
    for (let i = 1; i < candidates.length; i++) {
      const cand = candidates[i];
      if (Math.abs(cand.z - best.z) > 1) {
        if (cand.z > best.z) best = cand;
      } else if (Math.abs(cand.tightDist - best.tightDist) > 1e-3) {
        if (cand.tightDist > best.tightDist) best = cand;
      } else if (cand.isOSwapHome && !best.isOSwapHome) {
        best = cand;
      }
    }
    return best;
  },

  /**
   * Retrieves the best-matching interactive letter occupying canvas point (mx, my), if any.
   */
  getLetterAtPoint(mx, my) {
    if (!this.interactiveLetters || !this.interactiveLetters.length) return null;
    const { y, startX, floor } = this.metrics;
    if (y === undefined) return null;

    const point = { x: mx, y: my };
    const candidates = [];
    for (let i = 0; i < this.interactiveLetters.length; i++) {
      const letter = this.interactiveLetters[i];
      if (!letter || !letter.char.trim() || !this.cachedHulls[letter.char]) continue;
      const state = this.updateLetterState(letter, 0, y, startX, floor);
      const candidate = this.evaluateLetterCandidate(letter, point, state);
      if (candidate) candidates.push(candidate);
    }

    const best = this.pickBestCandidate(candidates);
    return best ? best.letter : null;
  },

  /**
   * Evaluates CSS `ease` timing function: cubic-bezier(0.25, 0.1, 0.25, 1.0).
   */
  evalCssEase(t) {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    // Solve B_x(u) = t using Newton-Raphson for (x1=0.25, x2=0.25)
    const cx = 0.75;
    const bx = -0.75;
    const ax = 1.0;
    let u = t;
    for (let i = 0; i < 6; i++) {
      const err = ((ax * u + bx) * u + cx) * u - t;
      if (Math.abs(err) < 1e-5) break;
      const deriv = (3 * ax * u + 2 * bx) * u + cx;
      if (Math.abs(deriv) < 1e-6) break;
      u = Math.max(0, Math.min(1, u - err / deriv));
    }
    // Evaluate B_y(u) for (y1=0.1, y2=1.0)
    const cy = 0.3;
    const by = 2.4;
    const ay = -1.7;
    return ((ay * u + by) * u + cy) * u;
  },

  render(time) {
    const { ctx, metrics, webgl } = this;
    const dpr = metrics.dpr;

    // Keep the loop alive but skip drawing until the font is loaded and
    // metrics are valid — this prevents the brief flash of fallback-font text.
    if (!this.fontReady || !this.interactiveLetters.length) {
      requestAnimationFrame((t) => this.render(t));
      return;
    }

    // Start the synchronised hero entrance on the first ready animation frame
    // so CSS elements (.hero-kicker, .hero-sub, .hero-links) and the canvas
    // share the exact same t = 0 clock across all browsers (including Firefox).
    if (this.entranceStart === undefined) {
      this.entranceStart = time;
      document.body.classList.add('hero-ready');
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        this.entranceComplete = true;
        this._lastCanvasOpacity = '1';
        this.canvas.style.opacity = '1';
      }
    }

    let entranceOffsetY = 0;
    if (!this.entranceComplete) {
      const elapsedSec = (time - this.entranceStart) / 1000;
      const delay = 0.3;
      const duration = 0.7;
      if (elapsedSec < delay) {
        if (this._lastCanvasOpacity !== '0') {
          this._lastCanvasOpacity = '0';
          this.canvas.style.opacity = '0';
        }
        requestAnimationFrame((t) => this.render(t));
        return;
      } else if (elapsedSec < delay + duration) {
        const rawT = (elapsedSec - delay) / duration;
        const eased = this.evalCssEase(rawT);
        const opacityStr = eased.toFixed(4);
        if (this._lastCanvasOpacity !== opacityStr) {
          this._lastCanvasOpacity = opacityStr;
          this.canvas.style.opacity = opacityStr;
        }
        entranceOffsetY = (1 - eased) * 18 * dpr;
      } else {
        this.entranceComplete = true;
        if (this._lastCanvasOpacity !== '1') {
          this._lastCanvasOpacity = '1';
          this.canvas.style.opacity = '1';
        }
      }
    }

    // Refresh layout metrics from #seo-title so the canvas tracks layout and
    // any TrollScroll transforms accurately.
    this.updateLayoutMetrics();
    const rect = metrics.rect;
    if (!rect) {
      requestAnimationFrame((t) => this.render(t));
      return;
    }

    // 1. WebGL Background
    if (!this.lastTime) this.lastTime = time;
    if (!this.accumulatedTime) this.accumulatedTime = 0;
    if (!this.isSpacePaused) this.accumulatedTime += (time - this.lastTime);
    this.lastTime = time;

    // Update play transition progress
    const target = this.isSpacePaused ? 1 : 0;
    const diff = target - this.playTransition;
    if (Math.abs(diff) > 0.001) {
      this.playTransition += diff * 0.16; // Smooth transition
    } else {
      this.playTransition = target;
    }

    // Animate jelly tint blend-in (0 → 1 over ~0.8s)
    if (this.jellyMode && this.jellyTint < 1) {
      this.jellyTint = Math.min(1, this.jellyTint + 0.016);
    }

    const { gl, timeLoc, resLoc, hueLoc } = webgl;

    // WebGL Caustics update:
    // Only throttle during heavy full-alphabet physics/jelly animations to preserve GPU compute,
    // whilst keeping crisp 60fps updates during idle and single-letter interactions.
    const isPhysicsActive = this.interactiveLetters.some(l =>
      l.anim && (l.anim.mode === 'physics' || l.anim.mode === 'jelly')
    );
    this._glFrame = ((this._glFrame || 0) + 1) % (isPhysicsActive ? 2 : 1);
    if (!isPhysicsActive || this._glFrame === 0) {
      gl.uniform1f(timeLoc, this.accumulatedTime * 0.001);
      gl.uniform2f(resLoc, webgl.canvas.width, rect.height * dpr * 0.5);
      // Jelly mode: shift hue toward green (~2.1 rad)
      gl.uniform1f(hueLoc, this.jellyMode ? 2.1 + Math.sin(this.accumulatedTime * 0.001) * 0.15 : this.currentHue);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    
    // 2. Text Rendering
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.font = metrics.font;
    ctx.letterSpacing = metrics.spacing;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';

    const fontSize = metrics.fontSize || 0;
    const y = metrics.y + entranceOffsetY;
    const startX = metrics.startX;
    const floor = metrics.floor;

    if (!this.lastPhysTime) this.lastPhysTime = time;
    const dt = Math.min((time - this.lastPhysTime) / 1000, 0.1); 
    this.lastPhysTime = time;

    if (this.oSwapping && this.oSwapState) {
      this.updateOSwapState(dt);
    }

    if (NewtonsCradle.cradleState && NewtonsCradle.cradleState.active) {
      if (!NewtonsCradle.isEnabled()) {
        NewtonsCradle.exit(this);
      } else {
        NewtonsCradle.updatePhysics(this, dt, fontSize, y);
      }
    }

    const states = this.interactiveLetters.map((letter, i) => {
      if (letter.char === 'l' && (i === 2 || i === 3)) return null;
      return { letter, state: this.updateLetterState(letter, dt, y, startX, floor) };
    });

    // 2. Background Pass (z <= 0)
    states.forEach(item => {
      if (!item || item.state.z > 0) return;
      ctx.save();
      ctx.translate(item.state.x, item.state.y);
      ctx.rotate(item.state.rot);
      ctx.scale(item.state.scaleX, item.state.scaleY);
      ctx.fillText(item.letter.char, -item.letter.width / 2, 0);
      ctx.restore();
    });

    if (this.interactiveLetters[2].char === 'l') {
      this.renderPlayPauseTransition(this.interactiveLetters[2], this.interactiveLetters[3], startX, y, fontSize, dt, floor);
    }
    
    // Composite background letters
    ctx.globalCompositeOperation = 'source-in';
    ctx.drawImage(webgl.canvas, 0, 0, this.canvas.width, this.canvas.height);

    // --- Masked Shadow Pass ---
    // Only affects background letters
    ctx.globalCompositeOperation = 'source-atop';
    states.forEach(item => {
      if (!item || item.state.z <= 0 || item.state.shadow <= 0) return;
      
      const shadowAmt = item.state.shadow;
      // Offset text slightly above the letter baseline rather than 10,000px away,
      // avoiding massive 10,000x10,000 blur surface allocation and freeze in Firefox.
      const offY = -Math.max(fontSize * 2.5, 200 * dpr);
      
      ctx.save();
      ctx.shadowColor = `rgba(0, 0, 0, ${shadowAmt * 0.95})`;
      ctx.shadowBlur = 28 * shadowAmt * dpr;
      ctx.shadowOffsetX = 10 * shadowAmt * dpr;
      ctx.shadowOffsetY = (item.state.y - offY) + (35 * shadowAmt * dpr);
      
      ctx.translate(item.state.x, offY);
      ctx.rotate(item.state.rot);
      ctx.scale(item.state.scaleX, item.state.scaleY);
      ctx.fillText(item.letter.char, -item.letter.width / 2, 0);
      ctx.restore();
    });

    ctx.globalCompositeOperation = 'source-over';

    // 3. Foreground Pass (z > 0)
    // Uses a compact, reusable scratch canvas sized to the letter bounding box
    // instead of clearing and compositing a full multi-megapixel viewport every frame.
    if (!this.letterCanvas) {
      this.letterCanvas = document.createElement('canvas');
      this.letterCanvas.width = 512;
      this.letterCanvas.height = 512;
      this.letterCtx = this.letterCanvas.getContext('2d');
    }

    const glScaleX = webgl.canvas.width / this.canvas.width;
    const glScaleY = webgl.canvas.height / this.canvas.height;

    states.forEach(item => {
      if (!item || item.state.z <= 0) return;
      
      const maxScale = Math.max(item.state.scaleX, item.state.scaleY);
      const letterPad = Math.max(item.letter.width, fontSize) * maxScale * 1.4;
      const boxW = Math.min(512, Math.max(64, Math.ceil(letterPad * 2)));
      const boxH = Math.min(512, Math.max(64, Math.ceil(letterPad * 2)));
      const boxX = Math.round(item.state.x - boxW / 2);
      const boxY = Math.round(item.state.y - boxH / 2);

      const oCtx = this.letterCtx;
      oCtx.clearRect(0, 0, boxW, boxH);
      oCtx.save();
      oCtx.font = metrics.font;
      oCtx.letterSpacing = metrics.spacing;
      oCtx.textBaseline = 'middle';
      oCtx.translate(boxW / 2, boxH / 2);
      oCtx.rotate(item.state.rot);
      oCtx.scale(item.state.scaleX, item.state.scaleY);
      oCtx.fillStyle = '#fff';
      oCtx.fillText(item.letter.char, -item.letter.width / 2, 0);
      oCtx.restore();

      // Mask with caustics texture slice corresponding to the letter's screen location
      oCtx.globalCompositeOperation = 'source-in';
      const sx = Math.max(0, boxX * glScaleX);
      const sy = Math.max(0, boxY * glScaleY);
      const sw = Math.min(webgl.canvas.width - sx, boxW * glScaleX);
      const sh = Math.min(webgl.canvas.height - sy, boxH * glScaleY);
      if (sw > 0 && sh > 0) {
        oCtx.drawImage(webgl.canvas, sx, sy, sw, sh, 0, 0, boxW, boxH);
      }
      oCtx.globalCompositeOperation = 'source-over';

      // Composite back to main canvas
      ctx.drawImage(this.letterCanvas, 0, 0, boxW, boxH, boxX, boxY, boxW, boxH);
    });

    // Render Newton's Cradle overhead suspension wires and collision sparks
    NewtonsCradle.renderWiresAndSparks(ctx, this, fontSize, dt);

    // Update and render smoke particles
    if (this.particles && this.particles.length > 0) {
      this.particles.forEach(p => {
        // Once a particle hits its splay ground level, switch to horizontal flow
        if (!p.splayed && p.vy > 0 && p.y >= p.groundY) {
          p.splayed = true;
          p.vy = 0;
          // Preserve horizontal momentum and add a strong outward kick
          const dir = Math.sign(p.splayDir);
          p.vx = dir * (180 + Math.random() * 260) * p.dpr;
        }

        if (p.splayed) {
          // Spread outward; decelerate fairly quickly so it pools
          p.vx *= 0.90;
          p.vy = 0;
          p.growth *= 0.80; // puff up less once on the ground
        } else {
          p.vx *= 0.95;
          p.vy *= 0.95;
        }

        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.size += p.growth * dt;
        p.life -= p.decay * dt;
      });

      this.particles = this.particles.filter(p => p.life > 0);

      ctx.save();
      this.particles.forEach(p => {
        ctx.globalAlpha = p.life * p.alpha;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        if (p.isFire) {
          ctx.fillStyle = p.color;
        } else {
          ctx.fillStyle = p.color + p.life + ')';
        }
        ctx.fill();
      });
      ctx.restore();
    }
    
    requestAnimationFrame((t) => this.render(t));
  },

  renderPlayPauseTransition(l1, l2, startX, y, fontSize, dt, floor) {
    const { ctx, playTransition, metrics } = this;
    const dpr = metrics.dpr;
    const t = playTransition;
    
    // Ease for smooth motion
    const easeIn = t * t;
    const easeOut = 1 - Math.pow(1 - t, 3);
    
    const combinedWidth = (l2.relX + l2.width) - l1.relX;
    const centerX = startX + l1.relX + combinedWidth / 2;
    // Shift slightly left (2px * dpr) to visually balance the triangle
    const visualCenterX = centerX - 2 * dpr;

    // Update physical states even if we draw them differently
    const s1 = this.updateLetterState(l1, dt, y, startX, floor);
    const s2 = this.updateLetterState(l2, dt, y, startX, floor);

    ctx.save();
    
    // 1. Render 'll' with transition
    if (t < 0.99) {
      ctx.globalAlpha = 1 - easeIn;
      
      [ {l:l1, s:s1, dir: -1}, {l:l2, s:s2, dir: 1} ].forEach(item => {
        ctx.save();
        // Lerp from current physical position to center transition point
        const targetX = startX + item.l.relX + item.l.width / 2;
        const tx = item.s.x + (targetX - item.s.x) * t;
        const ty = item.s.y + (y - item.s.y) * t;
        const trot = item.s.rot * (1 - t) + (item.dir * Math.PI * 0.4) * t;
        const ts = item.s.scaleX * (1 - t) + 0.6 * t;
        
        ctx.translate(tx, ty);
        ctx.rotate(trot);
        ctx.scale(ts, ts);
        ctx.fillText(item.l.char, -item.l.width / 2, 0);
        ctx.restore();
      });
    }
    
    // 2. Render Play Triangle with transition
    if (t > 0.01) {
      ctx.save();
      ctx.globalAlpha = easeOut;
      const scale = 0.4 + easeOut * 0.6;
      
      // Use average physical position and rotation of 'l's so triangle explodes too
      const physCenterX = (s1.x + s2.x) / 2;
      const physCenterY = (s1.y + s2.y) / 2;
      const physRot = (s1.rot + s2.rot) / 2;
      const offset = visualCenterX - centerX;

      const rot = (1 - easeOut) * -Math.PI * 0.5 + physRot;
      
      ctx.translate(physCenterX + offset, physCenterY);
      ctx.rotate(rot);
      ctx.scale(scale, scale);
      
      const size = fontSize * 0.4;
      ctx.beginPath();
      // Balanced and centered triangle points
      ctx.moveTo(-0.5 * size, -0.6 * size);
      ctx.lineTo(0.6 * size, 0);
      ctx.lineTo(-0.5 * size, 0.6 * size);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    
    ctx.restore();
    ctx.globalAlpha = 1.0;
  },

  updateLetterState(letter, dt, yBase, startX, floor) {
    const dpr = this.metrics.dpr;
    const anim = letter.anim;
    const state = {
      x: startX + letter.relX + letter.width / 2,
      y: yBase,
      rot: 0,
      scaleX: 1,
      scaleY: 1,
      z: 0,
      shadow: 0
    };

    if (anim.mode === 'idle') return state;

    const p = (performance.now() - anim.start) / 1000;
    const durs = this.config.durations;

    switch (anim.mode) {
      case 'cradle':
        return NewtonsCradle.evaluateLetterState(letter, this, state);

      case 'jump':
        if (p <= durs.jump) {
          const res = this.getJumpParams(p / durs.jump);
          state.y += res.ty * dpr; state.scaleX = res.sx; state.scaleY = res.sy;
        } else anim.mode = 'idle';
        break;

      case 'fall':
        if (p <= 1.0) {
          const res = this.getFallParams(p, anim.fallDist);
          state.y += res.ty * dpr; state.rot = res.rot * Math.PI / 180;
        } else if (p <= 2.4) {
          state.y += anim.fallDist * dpr;
        } else if (p <= 2.7) {
          state.y += anim.fallDist * dpr;
          state.scaleX = Math.cos((p - 2.4) / 0.3 * Math.PI / 2);
        } else if (p <= 2.8) {
          state.y += anim.fallDist * dpr; state.scaleX = 0;
        } else if (p <= 3.1) {
          state.scaleX = Math.sin((p - 2.8) / 0.3 * Math.PI / 2);
        } else anim.mode = 'idle';
        break;

      case 'reverse':
        if (p <= durs.reverse) {
          const res = this.getFallParams(p, anim.fallDist);
          state.y += (anim.fallDist - res.ty) * dpr; state.rot = -res.rot * Math.PI / 180;
        } else anim.mode = 'idle';
        break;

      case 'explode':
        if (p <= durs.explode) {
          const t = 1 - Math.pow(1 - (p / durs.explode), 3);
          state.x += anim.exX * t * dpr; state.y += anim.exY * t * dpr; state.rot = anim.exRot * t;
        } else {
          state.x += anim.exX * dpr; state.y += anim.exY * dpr; state.rot = anim.exRot;
        }
        break;

      case 'return':
        if (p <= durs.return) {
          const t = Math.pow(1 - (p / durs.return), 2);
          state.x += (anim.curX || 0) * t; state.y += (anim.curY || 0) * t; state.rot = (anim.curRot || 0) * t;
        } else {
          anim.mode = 'idle'; anim.curX = 0; anim.curY = 0; anim.curRot = 0;
        }
        break;

      case 'physics':
        this.updatePhysics(letter, dt, floor, yBase);
        state.x += anim.px; state.y += anim.py; state.rot = anim.prot;
        break;

      case 'jelly': {
        // Jelly physics: falls with gravity and bounces with a pronounced wobbly squish.
        // Uses the same physics engine but overlays a continuous jelly wobble on top.
        this.updatePhysics(letter, dt, floor, yBase);
        state.x += anim.px;
        state.y += anim.py;
        state.rot = anim.prot * 0.5; // Reduce rotation — jelly wobbles rather than spins

        // Persistent jelly wobble: sinusoidal squish driven by time + per-letter phase offset
        const jellyAge = (performance.now() - anim.jellyStart) / 1000;
        const wobbleFreq = 3.5 + (letter.index % 3) * 0.4;
        const wobbleDecay = Math.max(0.15, 1.0 - jellyAge * 0.12);
        const wobble = Math.sin(jellyAge * wobbleFreq * Math.PI * 2 + anim.jellyPhase) * 0.22 * wobbleDecay;
        state.scaleX = 1.0 + wobble;
        state.scaleY = 1.0 - wobble * 0.8;
        break;
      }

      case 'flip_return':
        const { flipShrink, flipPause, flipGrow } = durs;
        if (p <= flipShrink) {
          state.x += anim.curX; state.y += anim.curY; state.rot = anim.curRot;
          state.scaleX = Math.cos(p / flipShrink * Math.PI / 2);
        } else if (p <= flipShrink + flipPause) {
          state.x += anim.curX; state.y += anim.curY; state.rot = anim.curRot;
          state.scaleX = 0;
        } else if (p <= flipShrink + flipPause + flipGrow) {
          state.scaleX = Math.sin((p - flipShrink - flipPause) / flipGrow * Math.PI / 2);
        } else {
          anim.mode = 'idle'; anim.px = 0; anim.py = 0; anim.prot = 0;
        }
        break;

      case 'swing':
        if (p <= durs.swing) {
          state.rot = this.getSwingParams(p).rot * Math.PI / 180;
        } else anim.mode = 'idle';
        break;

      case 'swap': {
        const swapState = this.oSwapState;
        if (!swapState) { anim.mode = 'idle'; break; }

        const focal = 600, zArc = 350;
        const o1Orig = swapState.o1.anim.origRelX;
        const o2Orig = swapState.o2.anim.origRelX;
        
        // Find the centre and radius of the rotation path
        const leftOrig = Math.min(o1Orig, o2Orig);
        const rightOrig = Math.max(o1Orig, o2Orig);
        const centreRelX = (leftOrig + rightOrig) / 2;
        const radiusX = (rightOrig - leftOrig) / 2;

        const startsOnLeft = (anim.origRelX === leftOrig);
        const xRel = startsOnLeft
          ? centreRelX - radiusX * Math.cos(swapState.theta)
          : centreRelX + radiusX * Math.cos(swapState.theta);

        const zSign = (letter === swapState.o1) ? -1 : 1;
        const z = zSign * zArc * Math.sin(swapState.theta);
        const pScale = focal / (focal - z);

        state.x = startX + xRel + letter.width / 2;
        state.scaleX = pScale;
        state.scaleY = pScale;
        state.z = z;
        state.shadow = z > 0 ? Math.abs(Math.sin(swapState.theta)) : 0;
        break;
      }

      case 'squishMorph': {
        const squishDuration = 0.6; // total animation time
        
        // Helper to evaluate keyframe-based scale values matching the CSS squishMorph keyframes:
        // 0%   -> scaleX(1.0), scaleY(1.0)
        // 30%  -> scaleX(1.5), scaleY(0.6)
        // 55%  -> scaleX(0.8), scaleY(1.2)
        // 75%  -> scaleX(1.1), scaleY(0.95)
        // 100% -> scaleX(1.0), scaleY(1.0)
        const getSquishScales = (t) => {
          let sx = 1.0, sy = 1.0;
          if (t <= 0.3) {
            const p = t / 0.3;
            sx = 1.0 + 0.5 * p;
            sy = 1.0 - 0.4 * p;
          } else if (t <= 0.55) {
            const p = (t - 0.3) / 0.25;
            sx = 1.5 - 0.7 * p;
            sy = 0.6 + 0.6 * p;
          } else if (t <= 0.75) {
            const p = (t - 0.55) / 0.2;
            sx = 0.8 + 0.3 * p;
            sy = 1.2 - 0.25 * p;
          } else {
            const p = (t - 0.75) / 0.25;
            sx = 1.1 - 0.1 * p;
            sy = 0.95 + 0.05 * p;
          }
          return { sx, sy };
        };

        if (p <= squishDuration) {
          const t = p / squishDuration;
          // Swap character at the peak squish (t = 0.3)
          if (t >= 0.3 && anim.targetChar) {
            letter.char = anim.targetChar;
          }
          const scales = getSquishScales(t);
          state.scaleX = scales.sx;
          state.scaleY = scales.sy;
        } else {
          if (anim.targetChar) {
            letter.char = anim.targetChar;
          }
          anim.mode = 'idle';
        }
        break;
      }

      case 'squish': {
        const squishDuration = 0.6;
        const getSquishScales = (t) => {
          let sx = 1.0, sy = 1.0;
          if (t <= 0.3) {
            const p = t / 0.3;
            sx = 1.0 + 0.5 * p;
            sy = 1.0 - 0.4 * p;
          } else if (t <= 0.55) {
            const p = (t - 0.3) / 0.25;
            sx = 1.5 - 0.7 * p;
            sy = 0.6 + 0.6 * p;
          } else if (t <= 0.75) {
            const p = (t - 0.55) / 0.2;
            sx = 0.8 + 0.3 * p;
            sy = 1.2 - 0.25 * p;
          } else {
            const p = (t - 0.75) / 0.25;
            sx = 1.1 - 0.1 * p;
            sy = 0.95 + 0.05 * p;
          }
          return { sx, sy };
        };

        if (p <= squishDuration) {
          const t = p / squishDuration;
          const scales = getSquishScales(t);
          state.scaleX = scales.sx;
          state.scaleY = scales.sy;
        } else {
          anim.mode = 'idle';
        }
        break;
      }

      case 'spin':
        if (p <= 0.6) {
          const ep = 1 - Math.pow(1 - (p / 0.6), 3);
          state.rot = ep * Math.PI * 2;
          const s = 1 + Math.sin(ep * Math.PI) * 0.3;
          state.scaleX = state.scaleY = s;
        } else {
          anim.mode = 'idle';
        }
        break;

      case 'rocket': {
        const durationRumble = 1.2;
        if (p <= durationRumble) {
          state.x += (Math.random() - 0.5) * 6 * dpr;
          state.y += (Math.random() - 0.5) * 6 * dpr;
          this.emitSmoke(state.x, state.y + letter.width * 0.2, dpr, 'rumble');
        } else {
          const tBlast = p - durationRumble;
          const accel = 2800; // pixels/sec^2
          const dy = -0.5 * accel * tBlast * tBlast;
          state.y += dy * dpr;
          this.emitSmoke(state.x, state.y + letter.width * 0.2, dpr, true);
          const isOffScreen = state.y < -150 * dpr;
          if (isOffScreen && !anim.returning) {
            anim.returning = true;
            setTimeout(() => {
              anim.mode = 'rocket_return';
              anim.start = performance.now();
              anim.returning = false;
            }, 3000);
          }
        }
        break;
      }

      case 'rocket_return': {
        const durationReturn = 1.8;
        if (p <= durationReturn) {
          const t = p / durationReturn;
          // Smooth glide-in ease-out (cubic)
          const ease = 1 - Math.pow(1 - t, 3);
          const startY = (window.innerHeight + 150) * dpr;
          const targetY = yBase;
          state.y = startY + (targetY - startY) * ease;
        } else {
          anim.mode = 'idle';
        }
        break;
      }
    }
    return state;
  },

  updatePhysics(letter, dt, floor, yBase) {
    const anim = letter.anim;
    const { physics: conf } = this.config;
    const dpr = this.metrics.dpr;

    anim.vy += conf.gravity * dpr * dt;
    anim.px += anim.vx * dt;
    anim.py += anim.vy * dt;
    anim.prot += anim.vrot * dt;
    
    anim.vx *= conf.airFriction;
    anim.vrot *= conf.airFriction;

    const absX = (this.metrics.startX || 0) + letter.relX + letter.width / 2 + anim.px; // Note: startX should be calculated or passed
    // To simplify, we use screen bounds directly for X
    const screenX = this.metrics.dpr * window.innerWidth;
    
    if (yBase + anim.py > floor) { 
      anim.py = floor - yBase; 
      anim.vy *= -conf.bounce; 
      anim.vx *= conf.floorFriction;
      anim.vrot *= conf.rotFriction;
      if (Math.abs(anim.vy) < 40 * dpr) anim.vy = 0;
    }
    
    // Bounds check
    const absScreenX = (window.innerWidth / 2) * dpr + (letter.relX - this.metrics.totalWidth / 2 + letter.width / 2) + anim.px;
    if (absScreenX > window.innerWidth * dpr) { anim.vx *= -conf.bounce; }
    if (absScreenX < 0) { anim.vx *= -conf.bounce; }

    // Stagnation
    const floorY = floor - yBase;
    const isOnFloor = Math.abs(anim.py - floorY) < conf.floorThreshold * dpr;
    const isStill = Math.abs(anim.vx) < conf.stillThreshold * dpr && Math.abs(anim.vy) < conf.stillThreshold * dpr;
    
    if (isOnFloor && isStill) {
      if (!anim.stagnantSince) anim.stagnantSince = performance.now();
      if (performance.now() - anim.stagnantSince > conf.stagnationTime) {
        anim.mode = 'flip_return';
        anim.start = performance.now();
        anim.curX = anim.px; anim.curY = anim.py; anim.curRot = anim.prot;
      }
    } else {
      anim.stagnantSince = null;
    }
    anim.curX = anim.px; anim.curY = anim.py; anim.curRot = anim.prot;
  },

  updateOSwapState(dt) {
    const swapState = this.oSwapState;
    if (!swapState) return;

    if (!swapState.settling) {
      swapState.omega *= Math.exp(-0.85 * dt);

      if (Math.abs(swapState.omega) < 1.2) {
        const lowerHome = Math.floor(swapState.theta / Math.PI) * Math.PI;
        const upperHome = lowerHome + Math.PI;
        
        if (swapState.omega >= 0) {
          swapState.targetTheta = upperHome;
          const settleDistance = upperHome - swapState.theta;
          swapState.settleStartTheta = swapState.theta;
          swapState.settleElapsed = 0;
          swapState.settleDuration = Math.min(1.05, Math.max(0.24, settleDistance / 1.65));
          swapState.settleStartOmega = Math.min(swapState.omega, settleDistance * 1.8 / swapState.settleDuration);
          swapState.settling = true;
        } else {
          swapState.targetTheta = lowerHome;
          const settleDistance = swapState.theta - lowerHome;
          swapState.settleStartTheta = swapState.theta;
          swapState.settleElapsed = 0;
          swapState.settleDuration = Math.min(1.05, Math.max(0.24, settleDistance / 1.65));
          swapState.settleStartOmega = -Math.min(Math.abs(swapState.omega), settleDistance * 1.8 / swapState.settleDuration);
          swapState.settling = true;
        }
      } else {
        const lowerHome = Math.floor(swapState.theta / Math.PI) * Math.PI;
        const upperHome = lowerHome + Math.PI;
        const nextTheta = swapState.theta + swapState.omega * dt;
        
        if (swapState.omega >= 0) {
          const willCrossHome = nextTheta >= upperHome;
          if (Math.abs(swapState.omega) < 1.6 && willCrossHome) {
            swapState.targetTheta = upperHome;
            const settleDistance = upperHome - swapState.theta;
            swapState.settleStartTheta = swapState.theta;
            swapState.settleElapsed = 0;
            swapState.settleDuration = Math.min(0.45, Math.max(0.18, settleDistance / 1.65));
            swapState.settleStartOmega = Math.min(swapState.omega, settleDistance * 1.8 / swapState.settleDuration);
            swapState.settling = true;
            return;
          }
        } else {
          const willCrossHome = nextTheta <= lowerHome;
          if (Math.abs(swapState.omega) < 1.6 && willCrossHome) {
            swapState.targetTheta = lowerHome;
            const settleDistance = swapState.theta - lowerHome;
            swapState.settleStartTheta = swapState.theta;
            swapState.settleElapsed = 0;
            swapState.settleDuration = Math.min(0.45, Math.max(0.18, settleDistance / 1.65));
            swapState.settleStartOmega = -Math.min(Math.abs(swapState.omega), settleDistance * 1.8 / swapState.settleDuration);
            swapState.settling = true;
            return;
          }
        }

        swapState.theta = nextTheta;
      }
    } else {
      swapState.settleElapsed += dt;
      const t = Math.min(swapState.settleElapsed / swapState.settleDuration, 1);
      const startTheta = swapState.settleStartTheta;
      const diff = swapState.targetTheta - startTheta;
      const startSlope = (swapState.settleStartOmega || 0) * swapState.settleDuration;
      const h00 = 2 * t * t * t - 3 * t * t + 1;
      const h10 = t * t * t - 2 * t * t + t;
      const h01 = -2 * t * t * t + 3 * t * t;

      swapState.theta = h00 * startTheta + h10 * startSlope + h01 * swapState.targetTheta;

      if (t >= 1) {
        swapState.theta = swapState.targetTheta;
        this.oSwapping = false;

        const targetIndex = Math.round(swapState.targetTheta / Math.PI);
        if (Math.abs(targetIndex % 2) === 1) {
          // Swap their home positions for layout purposes
          const tempRelX = swapState.o1.relX;
          swapState.o1.relX = swapState.o2.relX;
          swapState.o2.relX = tempRelX;

          const tempWidth = swapState.o1.width;
          swapState.o1.width = swapState.o2.width;
          swapState.o2.width = tempWidth;
        }

        swapState.o1.anim.mode = 'idle';
        swapState.o2.anim.mode = 'idle';
        this.oSwapState = null;
      }
    }
  },

  triggerOSwapSpeedUp(clickedLetter) {
    if (!this.oSwapping || !this.oSwapState) return;
    
    if (clickedLetter === this.oSwapState.o1) {
      this.oSwapState.omega += 8.5;
    } else if (clickedLetter === this.oSwapState.o2) {
      this.oSwapState.omega -= 8.5;
    }
    
    this.oSwapState.settling = false;
  },

  getFallParams(p, fallDist) {
    let ty = 0, rot = 0;
    if (p <= 0.6) { let t = Math.pow(p / 0.6, 3); ty = t * fallDist; rot = -3 + t * 7; }
    else if (p <= 0.75) { let t = Math.pow((p - 0.6) / 0.15, 2); ty = fallDist - t * 24; rot = 4 - t * 6; }
    else if (p <= 0.88) { let t = Math.pow((p - 0.75) / 0.13, 2); ty = (fallDist - 24) + t * 24; rot = -2 + t * 4; }
    else { let t = (p - 0.88) / 0.12; ty = fallDist; rot = 2 - t * 2; }
    return { ty, rot };
  },

  getJumpParams(t) {
    let ty = 0, sx = 1, sy = 1;
    if (t <= 0.25) { let p = Math.sin(t / 0.25 * Math.PI / 2); ty = -90 * p; sx = 1 - 0.1 * p; sy = 1 + 0.1 * p; }
    else if (t <= 0.5) { let p = 1 - Math.cos((t - 0.25) / 0.25 * Math.PI / 2); ty = -90 * (1 - p); sx = 0.9 + 0.4 * p; sy = 1.1 - 0.4 * p; }
    else if (t <= 0.65) { let p = Math.sin((t - 0.5) / 0.15 * Math.PI / 2); ty = -30 * p; sx = 1.3 - 0.35 * p; sy = 0.7 + 0.35 * p; }
    else if (t <= 0.8) { let p = 1 - Math.cos((t - 0.65) / 0.15 * Math.PI / 2); ty = -30 * (1 - p); sx = 0.95 + 0.15 * p; sy = 1.05 - 0.15 * p; }
    else { let p = Math.sin((t - 0.8) / 0.2 * Math.PI / 2); ty = 0; sx = 1.1 - 0.1 * p; sy = 0.9 + 0.1 * p; }
    return { ty, sx, sy };
  },

  getSwingParams(p) {
    const amplitude = 35, frequency = 3, decay = 4;
    return { rot: amplitude * Math.exp(-decay * p) * Math.cos(frequency * Math.PI * 2 * p) };
  },

  bindEvents() {
    window.addEventListener('click', (e) => this.handleClick(e));
    window.addEventListener('resize', () => this.handleResize());
    window.addEventListener('scroll', () => this.updateLayoutMetrics(), { passive: true });
    window.addEventListener('keydown', (e) => this.handleKeyDown(e));
    window.addEventListener('pointerdown', (e) => NewtonsCradle.handlePointerDown(e, this));
    window.addEventListener('pointermove', (e) => NewtonsCradle.handlePointerMove(e, this));
    window.addEventListener('pointerup', (e) => NewtonsCradle.handlePointerUp(e, this));
  },

  /**
   * Handles keyboard shortcuts for title interactions.
   * 'J' / 'j' — triggers 'J' jump and spawns/reveals Mr Finance.
   * 'E' / 'e' — toggles the Jolly 'o' between 'o' and 'e' (squish morph).
   * 'N' / 'n' — toggles Newton's Cradle physics mode.
   * 'Y' / 'y' — swings 'y' and changes the title colour hue.
   */
  handleKeyDown(e) {
    if (e.repeat) return; // Ignore key-repeat events
    if (e.key === 'j' || e.key === 'J') {
      console.log("⌨️ Key 'j' pressed (Mr Finance & Jump)");
      const jLetter = this.interactiveLetters[0];
      if (jLetter && jLetter.char === 'J') {
        const fontSize = parseFloat(this.metrics.font.split(' ')[1]) || 80;
        this.triggerInteraction(jLetter, 0, fontSize);
      }
    } else if (e.key === 'e' || e.key === 'E') {
      console.log("⌨️ Key 'e' pressed");
      this.toggleJollyO();
    } else if (e.key === 'n' || e.key === 'N') {
      console.log("⌨️ Key 'n' pressed (Newton's Cradle toggle)");
      NewtonsCradle.setLocked(!NewtonsCradle.isEnabled(), this);
      if (NewtonsCradle.isEnabled()) {
        const fontSize = parseFloat(this.metrics.font.split(' ')[1]) || 80;
        NewtonsCradle.trigger(this, null, fontSize);
      }
    } else if (e.key === 'c' || e.key === 'C') {
      console.log("⌨️ Key 'c' pressed (Starfield mode toggle)");
      const cLetter = this.interactiveLetters.find(l => l.char === 'c' && l.index === 9);
      if (cLetter) {
        this.handleStarfieldToggle(cLetter);
      } else if (window.toggleStarfieldMode) {
        window.toggleStarfieldMode();
      }
    } else if (e.key === '7') {
      console.log("⌨️ Key '7' pressed (Cycling collision sound)");
      NewtonsCradle.cycleCollisionSound(this);
    } else if (e.key === 'y' || e.key === 'Y') {
      console.log("⌨️ Key 'y' pressed (Colour hue change)");
      const yLetter = this.interactiveLetters.find(l => l.char === 'y');
      this.handleYInteraction(yLetter);
    }
  },

  /**
   * Toggles the 'o' in 'Jolly' (index 1) between 'o' and 'e' via the squishMorph animation.
   * Called by pressing the E key.
   */
  toggleJollyO() {
    if (this.jellyMode) return;
    const o1 = this.interactiveLetters[1];
    if (!o1) {
      console.warn("⚠️ Jolly 'o' letter not initialised yet.");
      return;
    }

    console.log("🔄 Toggling Jolly 'o'. Current char:", o1.char, "Mode:", o1.anim.mode);

    if (o1.anim.mode === 'idle') {
      o1.anim.mode = 'squishMorph';
      o1.anim.start = performance.now();
      o1.anim.targetChar = (o1.char.toLowerCase() === 'o') ? 'e' : 'o';
      console.log("🎯 Set morph targetChar to:", o1.anim.targetChar);
    }
  },

  handleClick(e) {
    if (NewtonsCradle.isEnabled()) {
      if (NewtonsCradle._lastDragMoved) {
        NewtonsCradle._lastDragMoved = false;
        return;
      }
      const dpr = this.metrics.dpr;
      const mx = e.clientX * dpr, my = e.clientY * dpr;
      const hit = this.getLetterAtPoint(mx, my);
      if (hit) {
        const fontSize = this.metrics.fontSize || 80;
        NewtonsCradle.trigger(this, hit, fontSize);
      }
      return;
    }

    const dpr = this.metrics.dpr;
    const mx = e.clientX * dpr, my = e.clientY * dpr;
    const { fontSize, y, startX, floor } = this.metrics;
    if (y === undefined) return;

    const point = { x: mx, y: my };
    const candidates = [];

    // Special detection for clicking the 'o' home locations during swap animation
    let matchedOSwapHome = false;
    if (this.oSwapping && this.oSwapState) {
      const { o1, o2 } = this.oSwapState;
      [o1, o2].forEach(oLetter => {
        if (!oLetter) return;
        const homeState = {
          x: startX + oLetter.relX + oLetter.width / 2,
          y: y,
          rot: 0,
          scaleX: 1,
          scaleY: 1,
          z: 0
        };
        const candidate = this.evaluateLetterCandidate(oLetter, point, homeState);
        if (candidate) {
          candidate.isOSwapHome = true;
          candidates.push(candidate);
          matchedOSwapHome = true;
        }
      });
    }

    // 'll' combined hitbox
    const l1 = this.interactiveLetters[2], l2 = this.interactiveLetters[3];
    if (l1 && l2 && l1.char === 'l' && l2.char === 'l') {
      const isPausedOrTransitioning = this.isSpacePaused || this.playTransition > 0.01;
      if (isPausedOrTransitioning) {
        // Play triangle hitbox (matches its current animated position, e.g. when bouncing)
        const s1 = this.updateLetterState(l1, 0, y, startX, floor);
        const s2 = this.updateLetterState(l2, 0, y, startX, floor);
        const cx = (s1.x + s2.x) / 2 - 2 * dpr;
        const cy = (s1.y + s2.y) / 2;
        const physRot = (s1.rot + s2.rot) / 2;
        const easeOut = 1 - Math.pow(1 - this.playTransition, 3);
        const scale = Math.max(0.7, 0.4 + easeOut * 0.6);
        const size = fontSize * 0.4 * scale;
        const baseTri = [
          { x: -0.5 * size, y: -0.6 * size },
          { x: 0.6 * size, y: 0 },
          { x: -0.5 * size, y: 0.6 * size }
        ];
        const tightTri = Physics.getTransformedHull(baseTri, cx, cy, 1, 1, physRot, 0, 0);
        const tightDist = Physics.getSignedDistanceToPolygon(point, tightTri);
        const pad = Math.max(4 * dpr, fontSize * 0.06);
        if (tightDist >= -pad) {
          candidates.push({ letter: l1, z: (s1.z + s2.z) / 2, tightDist });
        }
      } else if (l1.anim.mode === 'idle' && l2.anim.mode === 'idle' && this.cachedHulls['l']) {
        // Combined 'll' glyph hull at home position when idle (covers both 'l's and the narrow gap between them)
        const s1 = this.updateLetterState(l1, 0, y, startX, floor);
        const s2 = this.updateLetterState(l2, 0, y, startX, floor);
        const h1 = Physics.getTransformedHull(this.cachedHulls['l'], s1.x, s1.y, s1.scaleX, s1.scaleY, s1.rot, -l1.width / 2, 0);
        const h2 = Physics.getTransformedHull(this.cachedHulls['l'], s2.x, s2.y, s2.scaleX, s2.scaleY, s2.rot, -l2.width / 2, 0);
        const hitHull = Physics.getConvexHull([...h1, ...h2]);
        if (Physics.isPointInPolygon(point, hitHull)) {
          const tightGlyph = this.getTightHull('l');
          const t1 = Physics.getTransformedHull(tightGlyph, s1.x, s1.y, s1.scaleX, s1.scaleY, s1.rot, -l1.width / 2, 0);
          const t2 = Physics.getTransformedHull(tightGlyph, s2.x, s2.y, s2.scaleX, s2.scaleY, s2.rot, -l2.width / 2, 0);
          const tightHull = Physics.getConvexHull([...t1, ...t2]);
          const tightDist = Physics.getSignedDistanceToPolygon(point, tightHull);
          candidates.push({ letter: l1, z: 0, tightDist });
        }
      }
    }

    this.interactiveLetters.forEach(letter => {
      if (letter.char === 'l' && (letter.index === 2 || letter.index === 3)) return;
      if (matchedOSwapHome && this.oSwapState && (letter === this.oSwapState.o1 || letter === this.oSwapState.o2)) return;
      const state = this.updateLetterState(letter, 0, y, startX, floor);
      const candidate = this.evaluateLetterCandidate(letter, point, state);
      if (candidate) candidates.push(candidate);
    });

    const best = this.pickBestCandidate(candidates);
    if (best) {
      if (this.oSwapping && this.oSwapState && (best.isOSwapHome || best.letter === this.oSwapState.o1 || best.letter === this.oSwapState.o2)) {
        const { o1, o2 } = this.oSwapState;
        const leftHome = (o1.relX <= o2.relX) ? o1 : o2;
        const rightHome = (o1.relX <= o2.relX) ? o2 : o1;
        const leftCentreX = startX + leftHome.relX + leftHome.width / 2;
        const rightCentreX = startX + rightHome.relX + rightHome.width / 2;
        const midX = (leftCentreX + rightCentreX) / 2;
        const targetO = (point.x < midX) ? leftHome : rightHome;
        this.triggerOSwapSpeedUp(targetO);
      } else {
        this.triggerInteraction(best.letter, y, fontSize);
      }
    }
  },

  triggerInteraction(letter, yBase, fontSize) {
    const anim = letter.anim;
    if (letter.char === 'J' && letter.index === 0) {
      if (anim.mode === 'idle') {
        anim.mode = 'jump';
        anim.start = performance.now();
      }
      if (window.MrFinance) MrFinance.spawn();
    } else if (letter.char === 'w') {
      this.handleWInteraction(letter, yBase, fontSize);
    } else if (letter.char === 'p' && letter.index === 7) {
      this.handleExplosionInteraction();
    } else if (letter.char === 'y') {
      this.handleYInteraction(letter);
    } else if (letter.char === 'e' && letter.index === 1) {
      // The Jolly 'o' is currently showing as 'e' — clicking it triggers jelly mode!
      if (!this.jellyMode) this.triggerJellyMode();
    } else if (letter.char.toLowerCase() === 'o' && (letter.index === 1 || letter.index === 13)) {
      this.handleOSwap(letter);
    } else if (letter.char === 'l' && (letter.index === 2 || letter.index === 3)) {
      this.toggleSpace();
    } else if (letter.char === 'c' && letter.index === 9) {
      this.handleStarfieldToggle(letter);
    } else if (letter.char === 'S') {
      this.handleSInteraction(letter, yBase, fontSize);
    } else if (letter.char === 'e' && letter.index === 10) {
      // The 'e' in 'Space' — toggles the Jolly 'o' between 'o' and 'e'
      this.toggleJollyO();
    }
  },

  /**
   * (Legacy stub — interaction logic has moved to toggleJollyO and triggerInteraction.)
   * Kept to avoid any residual call-site errors during refactor.
   */
  handleEInteraction() {
    this.toggleJollyO();
  },

  /**
   * Triggers jelly mode: all letters fall with wobbly jelly physics and a green tint.
   */
  triggerJellyMode() {
    if (this.jellyMode) return;
    this.jellyMode = true;
    this.jellyTint = 0;

    const dpr = this.metrics.dpr;
    const now = performance.now();

    // Cancel active 'o' swapping to prevent snap-back behaviour
    if (this.oSwapping) {
      this.oSwapping = false;
      this.oSwapState = null;
    }

    if (NewtonsCradle.isEnabled()) {
      NewtonsCradle.setLocked(false, this);
    } else {
      NewtonsCradle.exit(this);
    }

    this.interactiveLetters.forEach((letter, i) => {
      // Stagger the launch slightly so they cascade like falling jelly blobs
      const delay = i * 45;
      setTimeout(() => {
        letter.anim.mode = 'jelly';
        letter.anim.start = now;
        letter.anim.jellyStart = now;
        letter.anim.jellyPhase = Math.random() * Math.PI * 2; // Random wobble phase per letter
        // Give each letter a gentle random lateral shove so they spread out
        const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.2;
        const speed = (200 + Math.random() * 400) * dpr;
        letter.anim.vx = Math.cos(angle) * speed;
        letter.anim.vy = Math.sin(angle) * speed;
        letter.anim.vrot = (Math.random() - 0.5) * 8;
        letter.anim.px = 0;
        letter.anim.py = 0;
        letter.anim.prot = 0;
        letter.anim.stagnantSince = null;
      }, delay);
    });

    console.log('🟢 Jelly Mode Activated! Everything is jelly now!');
  },

  handleStarfieldToggle(letter) {
    if (window.toggleStarfieldMode) {
      window.toggleStarfieldMode();
    }
    letter.anim.mode = 'spin';
    letter.anim.start = performance.now();
  },

  handleOSwap(clickedLetter) {
    const o1 = this.interactiveLetters[1];
    const o2 = this.interactiveLetters[13];
    // Only allow swapping when both letters are the 'o' character
    if (!o1 || !o2 || o1.char.toLowerCase() !== 'o' || o2.char.toLowerCase() !== 'o') return;

    // Prevent swapping if either 'o' is currently animating in another behaviour
    if ((o1.anim.mode !== 'idle' && o1.anim.mode !== 'swap') || 
        (o2.anim.mode !== 'idle' && o2.anim.mode !== 'swap')) {
      return;
    }

    if (!this.oSwapping) {
      this.oSwapping = true;
      
      const initialOmega = (clickedLetter === o1) ? 6.8 : -6.8;

      this.oSwapState = {
        theta: 0,
        omega: initialOmega,
        settling: false,
        targetTheta: 0,
        o1: o1,
        o2: o2
      };

      [o1, o2].forEach(l => {
        l.anim.mode = 'swap';
        l.anim.origRelX = l.relX;
        l.anim.isPrimary = (l === clickedLetter);
      });
    } else {
      this.triggerOSwapSpeedUp(clickedLetter);
    }
  },

  toggleSpace() {
    this.isSpacePaused = !this.isSpacePaused;
    window.spacePaused = this.isSpacePaused;
  },

  handleExplosionInteraction() {
    const isInPhysics = this.interactiveLetters.some(l => l.anim.mode === 'physics');
    const dpr = this.metrics.dpr;
    if (isInPhysics) {
      this.interactiveLetters.forEach(l => { if (l.anim.mode === 'physics' || l.anim.mode === 'fall') { l.anim.mode = 'return'; l.anim.start = performance.now(); } });
    } else {
      // Cancel active 'o' swapping to prevent snap-back behaviour
      if (this.oSwapping) {
        this.oSwapping = false;
        this.oSwapState = null;
      }
      if (NewtonsCradle.isEnabled()) {
        NewtonsCradle.setLocked(false, this);
      } else {
        NewtonsCradle.exit(this);
      }
      this.interactiveLetters.forEach(l => {
        l.anim.mode = 'physics'; l.anim.start = performance.now();
        const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI;
        const speed = (500 + Math.random() * 1000) * dpr;
        l.anim.vx = Math.cos(angle) * speed; l.anim.vy = Math.sin(angle) * speed; l.anim.vrot = (Math.random() - 0.5) * 15;
        l.anim.px = 0; l.anim.py = 0; l.anim.prot = 0;
      });
      this.shakeScreen();
    }
  },

  /**
   * Initialises the pregenerated hue roster.
   */
  initialiseHueRoster() {
    this.hueRoster = this.generateHueRoster();
    this.hueRosterIndex = 0;
  },

  /**
   * Generates a pregenerated randomised roster of hues.
   * Each cycle consists of 5 distinct non-blue colours followed by classic blue (0).
   * Cyan appears equally randomly across the cycle, but is strictly excluded from
   * the 5th position (immediately prior to the snap back to classic blue).
   */
  generateHueRoster() {
    const roster = [];
    const cycleCount = 4; // Pregenerate 4 cycles (24 steps) at a time

    for (let c = 0; c < cycleCount; c++) {
      // 4 distinct vibrant non-cyan colour families with subtle natural variation
      const nonCyanColours = [
        1.35 + (Math.random() - 0.5) * 0.3, // Purple / Magenta
        2.35 + (Math.random() - 0.5) * 0.3, // Red / Coral
        3.35 + (Math.random() - 0.5) * 0.3, // Gold / Amber
        4.35 + (Math.random() - 0.5) * 0.3  // Emerald / Green
      ];
      // Cyan / Aqua colour family
      const cyanColour = 5.35 + (Math.random() - 0.5) * 0.25;

      // Fisher-Yates shuffle the 4 non-cyan colours
      for (let i = nonCyanColours.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const temp = nonCyanColours[i];
        nonCyanColours[i] = nonCyanColours[j];
        nonCyanColours[j] = temp;
      }

      // Pick a random position for cyan among the first 4 slots (indices 0, 1, 2, or 3).
      // This guarantees cyan has an equal 25% chance of appearing in each of the first 4 slots,
      // and 0% chance of being in slot 5 (index 4) right before resetting to classic blue.
      const cyanIndex = Math.floor(Math.random() * 4);
      const cycle = [...nonCyanColours];
      cycle.splice(cyanIndex, 0, cyanColour);

      // Append the 5 varied colours followed by classic blue (0)
      roster.push(...cycle, 0);
    }

    return roster;
  },

  handleYInteraction(letter) {
    if (letter && letter.anim) {
      letter.anim.mode = 'swing';
      letter.anim.start = performance.now();
    }
    this.yClickCount++;

    if (!this.hueRoster || this.hueRoster.length === 0 || this.hueRosterIndex >= this.hueRoster.length) {
      this.initialiseHueRoster();
    }

    const nextHue = this.hueRoster[this.hueRosterIndex++];
    this.currentHue = nextHue;
    this.lastHue = nextHue;
  },

  handleWInteraction(letter, yCanvas, fontSize) {
    const anim = letter.anim;
    if (anim.mode === 'idle') {
      anim.mode = 'fall'; anim.start = performance.now();
      anim.fallDist = window.innerHeight - (yCanvas / this.metrics.dpr) - (fontSize / this.metrics.dpr) * 0.3;
      clearTimeout(anim.t1); clearTimeout(anim.t2);
      anim.t1 = setTimeout(() => { this.shakeScreen(); anim.t2 = setTimeout(() => { if (anim.mode === 'fall') anim.mode = 'idle'; }, 3500); }, 600);
    } else if (anim.mode === 'fall') {
      const p = (performance.now() - anim.start) / 1000;
      if (p >= 1.0 && p <= 2.4) {
        anim.mode = 'reverse'; anim.start = performance.now();
        clearTimeout(anim.t1); clearTimeout(anim.t2);
        anim.t1 = setTimeout(() => { this.shakeScreen(); anim.t2 = setTimeout(() => { if (anim.mode === 'reverse') anim.mode = 'idle'; }, 400); }, 600);
      }
    }
  },

  handleSInteraction(letter, yBase, fontSize) {
    const anim = letter.anim;
    if (anim.mode === 'idle') {
      anim.mode = 'rocket';
      anim.start = performance.now();
      anim.returning = false;
    }
  },

  emitSmoke(x, y, dpr, mode) {
    // Avoid performance lag on lower-end devices by limiting active particles
    if (this.particles.length >= 45) return;
    
    // Throttle rate of particle creation (spawn roughly 25% of frames)
    if (Math.random() > 0.25) return;

    const isBlasting = mode === true || mode === 'blast';
    const isRumble = mode === 'rumble';

    // Generate fire and smoke particles with Australian spelling-compliant comments
    const count = isBlasting ? 2 : 1;
    // Ground level is just below the letter — blast smoke splays out here
    const groundY = y + 40 * dpr;

    for (let i = 0; i < count; i++) {
      const isFire = isBlasting && Math.random() < 0.45;
      // Random left/right direction for splay
      const splayDir = Math.random() < 0.5 ? -1 : 1;

      if (isRumble) {
        // During rumble the smoke shoots directly left or right, hugging the ground
        this.particles.push({
          x: x + splayDir * (5 + Math.random() * 8) * dpr,
          y: y,
          vx: splayDir * (120 + Math.random() * 180) * dpr,
          vy: (5 + Math.random() * 15) * dpr, // tiny downward drift to hug the baseline
          alpha: 0.5 + Math.random() * 0.3,
          size: (6 + Math.random() * 8) * dpr,
          growth: (10 + Math.random() * 14) * dpr,
          color: `rgba(${185 + Math.random() * 20}, ${185 + Math.random() * 20}, ${185 + Math.random() * 20}, `,
          isFire: false,
          splayed: true,   // already splayed — skip the fall phase
          splayDir: splayDir,
          groundY: groundY,
          dpr: dpr,
          life: 1.0,
          decay: 1.2 + Math.random() * 0.8
        });
      } else {
        this.particles.push({
          x: x + (Math.random() - 0.5) * 14 * dpr,
          y: y,
          // Small horizontal drift on spawn; splay direction assigned for when it hits ground
          vx: splayDir * (10 + Math.random() * 20) * dpr,
          // Downward velocity so it falls toward the figurative ground
          vy: (isBlasting ? (60 + Math.random() * 100) : (30 + Math.random() * 50)) * dpr,
          alpha: 0.55 + Math.random() * 0.3,
          size: (7 + Math.random() * 10) * dpr,
          growth: (12 + Math.random() * 18) * dpr,
          // Establish orange/yellow flame or grey smoke colour
          color: isFire 
            ? `hsl(${15 + Math.random() * 20}, 100%, ${55 + Math.random() * 15}%)` 
            : `rgba(${175 + Math.random() * 25}, ${175 + Math.random() * 25}, ${175 + Math.random() * 25}, `,
          isFire: isFire,
          splayed: false,
          splayDir: splayDir,
          groundY: groundY,
          dpr: dpr,
          life: 1.0,
          decay: 1.0 + Math.random() * 0.8
        });
      }
    }
  },

  shakeScreen() {
    document.body.style.transition = 'transform 0.05s';
    document.body.style.transform = 'translateY(-4px)';
    setTimeout(() => { document.body.style.transform = 'translateY(3px)'; setTimeout(() => { document.body.style.transform = ''; }, 80); }, 50);
  }
};

TitleEngine.init();
