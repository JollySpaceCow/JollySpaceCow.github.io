/* ── SPACE BACKGROUND ENGINE ── */

(function() {
  const cv = document.getElementById('space-canvas');
  if (!cv) return;
  const cx = cv.getContext('2d', { alpha: false }); // Optimisation: no alpha compositing
  let W, H, stars = [], mouse = { x: 0.5, y: 0.5 }, smoothMouse = { x: 0.5, y: 0.5 };

  // --- Offscreen caches for nebulae and mouse glow ---
  // Nebulae are slow to redraw (radial gradients); render at low-res and stretch to fill.
  const nebOffscreen = document.createElement('canvas');
  const nebCtx = nebOffscreen.getContext('2d');
  const NEBULA_SCALE = 0.15; // 15% of screen resolution — smooth blobs need no detail

  // Mouse glow is a fixed radial gradient; bake it once into a tiny canvas.
  const glowOffscreen = document.createElement('canvas');
  glowOffscreen.width = 64; glowOffscreen.height = 64;
  const glowCtx = glowOffscreen.getContext('2d');
  const glowGr = glowCtx.createRadialGradient(32, 32, 0, 32, 32, 32);
  glowGr.addColorStop(0, 'rgba(200,169,110,0.03)');
  glowGr.addColorStop(1, 'transparent');
  glowCtx.fillStyle = glowGr;
  glowCtx.fillRect(0, 0, 64, 64);

  function resize() {
    W = cv.width = window.innerWidth;
    H = cv.height = window.innerHeight;
    const isMobile = window.innerWidth < 768 || (navigator.maxTouchPoints > 0 && window.innerWidth < 1024);
    initStars(isMobile ? 120 : 250); // Optimised star count for smooth rendering across devices
    buildNebulaCache(); // Bake static nebulae and Milky Way onto offscreen canvas
  }

  function mkStar() {
    return {
      x: Math.random() * W,
      y: Math.random() * H,
      r: Math.random() * 1.5 + 0.1,
      speed: Math.random() * 0.018 + 0.003,
      opacity: Math.random() * 0.75 + 0.1,
      twinkle: Math.random() * Math.PI * 2,
      ts: Math.random() * 0.02 + 0.005,
      hue: Math.random() < 0.08 ? (Math.random() < 0.5 ? 210 : 45) : 0,
      sat: Math.random() < 0.08 ? 80 : 0,
    };
  }

  function initStars(n) {
    stars = Array.from({ length: n }, () => mkStar());
  }

  const nebulae = [
    { x: 0.15, y: 0.25, r: 0.22, h: 220, o: 0.03 },
    { x: 0.82, y: 0.55, r: 0.2,  h: 260, o: 0.025 },
    { x: 0.48, y: 0.78, r: 0.18, h: 195, o: 0.02 },
    { x: 0.68, y: 0.18, r: 0.15, h: 30,  o: 0.02 },
  ];

  /**
   * Bakes the Milky Way band and all four nebulae onto a small offscreen canvas
   * once per resize. In the render loop we just drawImage() this cache.
   * This eliminates four radial gradient + one linear gradient construction per frame.
   */
  function buildNebulaCache() {
    const nW = Math.ceil(W * NEBULA_SCALE);
    const nH = Math.ceil(H * NEBULA_SCALE);
    nebOffscreen.width = nW;
    nebOffscreen.height = nH;
    nebCtx.clearRect(0, 0, nW, nH);

    // --- Milky Way band ---
    const cy2 = nH * 0.48;
    const milkyGr = nebCtx.createLinearGradient(0, cy2 - nH * 0.15, 0, cy2 + nH * 0.15);
    milkyGr.addColorStop(0, 'transparent');
    milkyGr.addColorStop(0.5, 'rgba(160,180,255,0.015)');
    milkyGr.addColorStop(1, 'transparent');
    nebCtx.save();
    nebCtx.translate(nW * 0.5, cy2);
    nebCtx.rotate(-0.18);
    nebCtx.fillStyle = milkyGr;
    nebCtx.fillRect(-nW * 0.8, -nH * 0.15, nW * 1.6, nH * 0.3);
    nebCtx.restore();

    // --- Nebulae at their home positions (no time offset — drift is applied on draw) ---
    const maxDim = Math.max(nW, nH);
    for (let i = 0; i < nebulae.length; i++) {
      const b = nebulae[i];
      const px = b.x * nW;
      const py = b.y * nH;
      const radius = b.r * maxDim;
      const gr = nebCtx.createRadialGradient(px, py, 0, px, py, radius);
      gr.addColorStop(0, `hsla(${b.h},60%,60%,${b.o})`);
      gr.addColorStop(1, 'transparent');
      nebCtx.fillStyle = gr;
      nebCtx.fillRect(px - radius, py - radius, radius * 2, radius * 2);
    }
  }

  /**
   * Draws the pre-baked nebula cache with a tiny time-driven positional offset
   * on each nebula, giving the illusion of organic drift without rebuilding gradients.
   * We achieve this by drawing the full offscreen canvas with a very slight translate.
   */
  function drawNebulaCache(t) {
    // Apply a gentle screen-space drift (≤ 1% of screen) via canvas transform
    const driftX = Math.sin(t * 0.0002) * W * 0.005;
    const driftY = Math.cos(t * 0.00025) * H * 0.005;
    cx.save();
    cx.translate(driftX, driftY);
    cx.drawImage(nebOffscreen, 0, 0, W, H);
    cx.restore();
  }

  /** Draws a soft golden radial glow at the current (smoothed) mouse position. */
  function drawMouseGlow() {
    const px = smoothMouse.x * W, py = smoothMouse.y * H;
    const SIZE = 500;
    // Draw the pre-baked 64×64 glow canvas stretched to 500×500 at the mouse position
    cx.drawImage(glowOffscreen, px - SIZE / 2, py - SIZE / 2, SIZE, SIZE);
  }

  let shoot = null, shootStart = 0;
  function maybeShoot(t) {
    if (!shoot && Math.random() < 0.0005) {
      shoot = { x: Math.random() * W * 0.8, y: Math.random() * H * 0.4, len: Math.random() * 120 + 60, angle: Math.PI / 5 + (Math.random() - 0.5) * 0.2 };
      shootStart = t;
    }
    if (shoot) {
      const p = (t - shootStart) / 800;
      if (p > 1) { shoot = null; return; }
      const tail = Math.min(p * 2, 1);
      const ex = shoot.x + Math.cos(shoot.angle) * shoot.len * tail;
      const ey = shoot.y + Math.sin(shoot.angle) * shoot.len * tail;
      const sx = ex - Math.cos(shoot.angle) * shoot.len * Math.min(tail, 0.3);
      const sy = ey - Math.sin(shoot.angle) * shoot.len * Math.min(tail, 0.3);
      cx.strokeStyle = `rgba(255,255,240,${0.8 * (p > 0.5 ? 1 - (p-0.5)/0.5 : 1)})`;
      cx.lineWidth = 1.2;
      cx.beginPath(); cx.moveTo(sx, sy); cx.lineTo(ex, ey); cx.stroke();
    }
  }

  let lastTime = 0, accumulatedTime = 0;
  function draw(t) {
    if (!lastTime) lastTime = t;
    if (window.spacePaused) {
      lastTime = t;
      requestAnimationFrame(draw);
      return;
    }
    accumulatedTime += (t - lastTime);
    lastTime = t;

    cx.fillStyle = 'rgb(4,4,12)'; 
    cx.fillRect(0, 0, W, H);
    cx.fillStyle = 'rgba(10,10,25,0.15)'; 
    cx.fillRect(0, 0, W, H);

    smoothMouse.x += (mouse.x - smoothMouse.x) * 0.05;
    smoothMouse.y += (mouse.y - smoothMouse.y) * 0.05;

    drawNebulaCache(accumulatedTime);
    drawMouseGlow();

    const mode = window.starfieldMode || 0;
    const centerX = W / 2, centerY = H / 2;

    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      s.twinkle += s.ts;

      const px = s.x + (smoothMouse.x - 0.5) * s.r * 12;
      const py = s.y + (smoothMouse.y - 0.5) * s.r * 12;

      let op = s.opacity * (0.7 + 0.3 * Math.sin(s.twinkle));

      if (mode >= 1) { // Warp, Warpspeed, or Hyperspace
        let dx = s.x - centerX, dy = s.y - centerY;

        let f = s.r * 0.0005 + 0.0001;
        if (mode === 1) f *= 1.2;  // Gentle warp
        if (mode === 2) f *= 12;   // Warpspeed
        if (mode === 3) f *= 22;   // Hyperspace: fast & exhilarating without strobe teleports

        let vx = dx * f, vy = dy * f;
        s.x += vx; s.y += vy;

        if (s.x < -100 || s.x > W + 100 || s.y < -100 || s.y > H + 100) {
          let angle = Math.random() * Math.PI * 2;
          let dist = Math.random() * 35;
          s.x = centerX + Math.cos(angle) * dist;
          s.y = centerY + Math.sin(angle) * dist;
        }

        // True 3D perspective:
        // Vanishing point is at viewport centre (furthest from camera).
        // Screen edges are in the foreground (closest to camera).
        const distFromCentre = Math.hypot(px - centerX, py - centerY);
        const maxDist = Math.hypot(centerX, centerY);
        const cameraProximity = Math.min(1.0, distFromCentre / (maxDist * 0.85));

        // Fade in stars as they leave the vanishing point so they do not pop in abruptly
        const centreFade = Math.min(1.0, Math.max(0.05, distFromCentre / 60));
        op = Math.min(1.0, op * 1.5 * centreFade);

        let col = s.sat > 0 ? `hsla(${s.hue},${s.sat}%, 90%, ${op})` : `rgba(240,240,255, ${op})`;
        if (mode === 3) {
          // Vibrant rainbow hue per star, shifting smoothly over time
          col = `hsla(${(accumulatedTime * 0.12 + i * 2.5) % 360}, 95%, 65%, ${op})`;
        }

        // Dynamic trail length based on mode and camera proximity
        const baseTrail = mode === 3 ? 24 : (mode === 2 ? 16 : 7);
        const trailLength = baseTrail * (0.2 + 0.8 * cameraProximity);

        let tx = px - vx * trailLength;
        let ty = py - vy * trailLength;
        let streakDx = px - tx;
        let streakDy = py - ty;
        let streakLen = Math.hypot(streakDx, streakDy);

        // A star's streak must NEVER overshoot past the vanishing point centre!
        // Clamping ensures trails always taper neatly back toward the centre rather than crossing hemispheres.
        const maxTrailDist = Math.max(0, distFromCentre - 2);
        if (streakLen > maxTrailDist && streakLen > 0.001) {
          const clampScale = maxTrailDist / streakLen;
          tx = px - streakDx * clampScale;
          ty = py - streakDy * clampScale;
          streakDx = px - tx;
          streakDy = py - ty;
          streakLen = Math.hypot(streakDx, streakDy);
        }

        // Dynamic thickness:
        // Ultra-fine hairline (0.35px) far away at the centre,
        // swelling up to dramatic width (up to 7.0px in Hyperspace) right beside the camera!
        const maxThickness = mode === 3 ? 7.2 : (mode === 2 ? 5.5 : 3.5);
        const headW = 0.35 + Math.pow(cameraProximity, 1.8) * maxThickness * (s.r / 1.2);

        // Taper along the streak: tail is deeper in space, so it tapers down
        const tailDist = Math.hypot(tx - centerX, ty - centerY);
        const tailProximity = Math.min(1.0, tailDist / (maxDist * 0.85));
        const tailW = Math.max(0.15, 0.2 + Math.pow(tailProximity, 1.8) * maxThickness * 0.2 * (s.r / 1.2));

        if (streakLen < 1.2) {
          cx.fillStyle = col;
          cx.beginPath();
          cx.arc(px, py, headW * 0.5, 0, Math.PI * 2);
          cx.fill();
        } else {
          const nx = -streakDy / streakLen;
          const ny = streakDx / streakLen;
          const dirX = streakDx / streakLen;
          const dirY = streakDy / streakLen;

          // Draw tapered energy beam from tail to head
          cx.fillStyle = col;
          cx.beginPath();
          cx.moveTo(px + dirX * headW * 0.5, py + dirY * headW * 0.5);
          cx.lineTo(px + nx * (headW * 0.5), py + ny * (headW * 0.5));
          cx.lineTo(tx + nx * (tailW * 0.5), ty + ny * (tailW * 0.5));
          cx.lineTo(tx - nx * (tailW * 0.5), ty - ny * (tailW * 0.5));
          cx.lineTo(px - nx * (headW * 0.5), py - ny * (headW * 0.5));
          cx.closePath();
          cx.fill();

          // Anti-aliased centerline
          cx.strokeStyle = col;
          cx.lineWidth = Math.max(0.4, headW * 0.5);
          cx.beginPath();
          cx.moveTo(px, py);
          cx.lineTo(tx, ty);
          cx.stroke();

          // Foreground beam cores:
          // In mode 3 (Hyperspace), use a high-lightness rainbow tint so colors remain dazzling and saturated.
          // In mode 1 & 2, use a crisp white-hot core.
          if (headW > 2.6 && op > 0.35) {
            if (mode === 3) {
              cx.strokeStyle = `hsla(${(accumulatedTime * 0.12 + i * 2.5) % 360}, 100%, 88%, ${op * 0.95})`;
            } else {
              cx.strokeStyle = `rgba(255, 255, 255, ${op * 0.9})`;
            }
            cx.lineWidth = Math.max(0.6, headW * 0.28);
            cx.beginPath();
            cx.moveTo(px, py);
            cx.lineTo(tx, ty);
            cx.stroke();
          }
        }
      } else {
        let col = s.sat > 0 ? `hsla(${s.hue},${s.sat}%, 90%, ${op})` : `rgba(240,240,255, ${op})`;
        cx.fillStyle = col;
        // Use fillRect for all stars — avoids expensive path/arc construction per star
        cx.fillRect(px - s.r, py - s.r, s.r * 2, s.r * 2);
        
        s.x -= (s.r * 0.2 + 0.05);
        if (s.x < -20) { s.x = W + 20; s.y = Math.random() * H; }
      }
    }

    maybeShoot(accumulatedTime);
    requestAnimationFrame(draw);
  }

  window.addEventListener('resize', resize);
  document.addEventListener('mousemove', e => { mouse.x = e.clientX / window.innerWidth; mouse.y = e.clientY / window.innerHeight; });
  
  resize(); 
  window.spacePaused = false;
  window.starfieldMode = 0; // 0: Drift, 1: Warp, 2: Warpspeed, 3: Hyperspace
  requestAnimationFrame(draw);

  // Global toggle function for Title Engine to call
  window.toggleStarfieldMode = function() {
    const prevMode = window.starfieldMode || 0;
    window.starfieldMode = (prevMode + 1) % 4;
    console.log("🌌 Starfield Mode:", window.starfieldMode);

    // When dropping back out of warp into normal drift (mode 0),
    // re-initialise stars across the full viewport so they do not cluster around the warp centre.
    if (window.starfieldMode === 0 && prevMode !== 0) {
      initStars(300);
    }

    return window.starfieldMode;
  };
})();
