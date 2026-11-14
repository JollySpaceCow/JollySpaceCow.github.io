/**
 * Jolly Space Cow - Core Application Orchestrator
 * Handles shared UI components, service workers, and global state.
 */

const App = {
  init() {
    this.cleanAddressBarUrl();
    this.registerServiceWorker();
    this.initNavigation();
    this.initFooter();
    this.initMooSound();
    console.log("🚀 Jolly Space Cow App Initialised");
  },

  /**
   * Cleans trailing .html or index.html from the browser address bar.
   */
  cleanAddressBarUrl() {
    try {
      const pathname = window.location.pathname;
      if (pathname.endsWith('/index.html') || pathname === '/index.html') {
        const cleanPath = pathname.replace(/\/index\.html$/, '/') + window.location.search + window.location.hash;
        window.history.replaceState(null, '', cleanPath);
      } else if (pathname.endsWith('.html')) {
        const cleanPath = pathname.replace(/\.html$/, '') + window.location.search + window.location.hash;
        window.history.replaceState(null, '', cleanPath);
      }
    } catch {
      // Gracefully ignore in restrictive environments
    }
  },

  /**
   * Registers the Service Worker for offline support and caching.
   */
  registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js')
          .then(reg => {
            console.log('✅ ServiceWorker registered');
            // Check for service worker updates immediately on load
            reg.update();
          })
          .catch(err => console.warn('❌ ServiceWorker failed:', err));

        // Reload the page automatically when a new service worker takes over control
        let refreshing = false;
        navigator.serviceWorker.addEventListener('controllerchange', () => {
          if (!refreshing) {
            refreshing = true;
            window.location.reload();
          }
        });
      });
    }
  },

  /**
   * Highlights the active navigation link based on the current URL.
   */
  initNavigation() {
    // Normalise current pathname (e.g. '/videos.html' -> 'videos', '/' -> '', '/index.html' -> '')
    const rawPath = window.location.pathname.replace(/\/index\.html$/, '/').replace(/\.html$/, '');
    let cleanCurrent = rawPath.replace(/^\/+|\/+$/g, '');
    if (cleanCurrent === 'home') cleanCurrent = '';

    const navLinks = document.querySelectorAll('.nav-links a');
    
    navLinks.forEach(link => {
      const href = link.getAttribute('href') || '';
      let cleanHref = href.replace(/\/index\.html$/, '/').replace(/\.html$/, '').replace(/^\/+|\/+$/g, '').replace(/^\.\/?/, '');
      if (cleanHref === 'home') cleanHref = '';

      if (cleanCurrent === cleanHref) {
        link.classList.add('active');
      } else {
        link.classList.remove('active');
      }
    });

    // Handle transparent nav on scroll for non-home pages if needed
    const nav = document.querySelector('nav');
    if (nav && !document.body.classList.contains('is-home')) {
      window.addEventListener('scroll', () => {
        if (window.scrollY > 20) {
          nav.classList.add('is-scrolled');
        } else {
          nav.classList.remove('is-scrolled');
        }
      });
    }
  },

  /**
   * Ensures the footer is consistent and has the correct year.
   */
  initFooter() {
    const footer = document.querySelector('.site-footer');
    if (footer) {
      footer.innerHTML = `© ${new Date().getFullYear()} Jolly Space Cow`;
    }
  },



  /**
   * Adds click listener to the 'moo' kicker to play the moo sound.
   * Supports polyphony (overlapping sounds) for spamming.
   */
  /**
   * High-performance Moo Interaction System
   * Optimised for "senior-grade" spamming and low memory churn.
   */
  initMooSound() {
    const kicker = document.querySelector('.hero-kicker');
    if (!kicker) return;

    const PATHS = ['assets/audio/moo.wav', 'assets/audio/Moo.mp3'];
    let workingPath = null;
    const POOL_SIZE = 8; // Audio object pool to prevent GC thrashing during spam
    const audioPool = [];
    let poolIndex = 0;

    // 1. Path Discovery: Find the first working audio path
    const discoverPath = async () => {
      for (const path of PATHS) {
        try {
          const testAudio = new Audio(path);
          await new Promise((resolve, reject) => {
            testAudio.oncanplaythrough = resolve;
            testAudio.onerror = reject;
            // Short timeout to avoid hanging if file is weird
            setTimeout(reject, 1000);
          });
          workingPath = path;
          // 2. Initialise Pool once path is found
          for (let i = 0; i < POOL_SIZE; i++) audioPool.push(new Audio(workingPath));
          console.log(`🔊 Moo System: Using ${workingPath}`);
          break;
        } catch (e) {
          continue;
        }
      }
    };

    discoverPath();

    kicker.addEventListener('click', (e) => {
      // 3. Optimised Playback (routes through SoundEngine with reverb when available)
      if (window.SoundEngine && window.SoundEngine.buffers && window.SoundEngine.buffers.moo) {
        window.SoundEngine.play('moo', 0.5);
      } else if (workingPath && audioPool.length > 0) {
        const sound = audioPool[poolIndex];
        sound.currentTime = 0;
        sound.play().catch(() => {});
        poolIndex = (poolIndex + 1) % POOL_SIZE;
      }

      // 4. Visual Feedback: Floating Text
      const pop = document.createElement('div');
      pop.className = 'moo-pop';
      pop.innerText = 'moo!';
      pop.style.left = `${e.clientX}px`;
      pop.style.top = `${e.clientY}px`;
      document.body.appendChild(pop);
      setTimeout(() => pop.remove(), 800);

      // 5. Visual Feedback: Kicker Spring (Class-based for performance)
      kicker.classList.remove('is-popping');
      void kicker.offsetWidth; // Force reflow to restart animation
      kicker.classList.add('is-popping');
      setTimeout(() => kicker.classList.remove('is-popping'), 150);
    });
  }
};

// Initialise on DOM Load
document.addEventListener('DOMContentLoaded', () => App.init());
