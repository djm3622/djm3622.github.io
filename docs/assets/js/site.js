/*
 * Shell behavior: scrolled header, theme toggle and the waveform motif.
 * The header persists while site-player.js swaps <main>, so it is bound once;
 * waveforms live inside <main> and are rescanned on `site:navigation-complete`.
 *
 * Waveform usage: <div class="waveform" data-waveform aria-hidden="true"></div>
 * Add ="static" (data-waveform="static") for a single motionless frame.
 */
(function () {
  'use strict';

  var root = document.documentElement;
  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------- Header ---------- */

  var header = document.querySelector('.site-header');

  function updateHeader() {
    if (header) header.classList.toggle('is-scrolled', window.scrollY > 4);
  }

  // On narrow screens the nav row can scroll sideways; keep the active link in view.
  function revealActiveLink() {
    var nav = document.querySelector('.site-nav');
    var active = nav && nav.querySelector('.page-link.active');
    if (!active || nav.scrollWidth <= nav.clientWidth) return;
    nav.scrollLeft = active.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2;
  }

  window.addEventListener('scroll', updateHeader, { passive: true });
  updateHeader();
  revealActiveLink();

  /* ---------- Theme toggle ---------- */

  var toggle = document.getElementById('theme-toggle');
  var systemTheme = window.matchMedia('(prefers-color-scheme: dark)');

  function isDark() {
    if (root.getAttribute('data-theme')) {
      return root.getAttribute('data-theme') === 'dark';
    }
    return systemTheme.matches;
  }

  function updateToggle() {
    var dark = isDark();
    var action = dark ? 'Switch to light mode' : 'Switch to dark mode';
    toggle.setAttribute('aria-label', action);
    toggle.setAttribute('title', action);
    toggle.setAttribute('aria-pressed', String(dark));
  }

  function applyTheme(theme) {
    root.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('david-millard-theme', theme);
    } catch (error) {
      // The selected theme still applies for the current page.
    }
    updateToggle();
  }

  function toggleTheme() {
    var nextTheme = isDark() ? 'light' : 'dark';
    if (!document.startViewTransition || reducedMotion.matches) {
      applyTheme(nextTheme);
      return;
    }

    // Circular reveal from the button center; the keyframes are in site.css.
    var box = toggle.getBoundingClientRect();
    var x = box.left + box.width / 2;
    var y = box.top + box.height / 2;
    var radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    root.style.setProperty('--reveal-x', x + 'px');
    root.style.setProperty('--reveal-y', y + 'px');
    root.style.setProperty('--reveal-r', radius + 'px');
    root.classList.add('is-theme-transition');

    var transition = document.startViewTransition(function () { applyTheme(nextTheme); });
    activeReveal = transition;
    function cleanUp() {
      // A second click replaces the running reveal, which then owns the class.
      if (activeReveal === transition) root.classList.remove('is-theme-transition');
    }
    transition.ready.catch(function () {});
    transition.finished.then(cleanUp, cleanUp);
  }

  var activeReveal = null;

  if (toggle) {
    toggle.addEventListener('click', toggleTheme);
    systemTheme.addEventListener('change', function () {
      if (!root.getAttribute('data-theme')) updateToggle();
    });
    updateToggle();
  }

  /* ---------- Waveform ---------- */

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var FRAME_MS = 1000 / 30;
  var CYCLE_SECONDS = 12;
  var STEP_PX = 3;
  var waves = [];
  var frameRequest = 0;
  var lastFrame = 0;
  var elapsed = 4; // seconds; the starting phase of the first and static frames

  function drawWave(wave, seconds) {
    var width = wave.width;
    var height = wave.height;
    if (!width || !height) return;
    var middle = height / 2;
    var amplitude = middle - 2;
    var phase = (seconds / CYCLE_SECONDS) * Math.PI * 2;
    var path = '';
    for (var x = 0; x <= width + STEP_PX; x += STEP_PX) {
      var px = Math.min(x, width);
      var u = px / width;
      // Taper to a flat line at both ends, with a slow swell travelling through.
      var taper = Math.pow(Math.max(0, Math.sin(Math.PI * u)), 0.8);
      var swell = 0.62 + 0.38 * Math.sin(px / 118 - phase * 0.5);
      var y =
        0.58 * Math.sin(px / 21 - phase) +
        0.28 * Math.sin(px / 11.5 - phase * 2 + 1.1) +
        0.14 * Math.sin(px / 6.3 + phase + 2.4);
      path += (x ? 'L' : 'M') + px.toFixed(1) + ' ' + (middle - amplitude * taper * swell * y).toFixed(2);
    }
    wave.path.setAttribute('d', path);
  }

  function shouldAnimate(wave) {
    return wave.visible && !wave.isStatic && !reducedMotion.matches;
  }

  function tick(now) {
    frameRequest = 0;
    var running = waves.filter(shouldAnimate);
    if (!running.length || document.hidden) return;
    var delta = now - lastFrame;
    if (delta >= FRAME_MS - 2) {
      // Clamp so the trace resumes where it stopped after a pause.
      elapsed += Math.min(delta, 100) / 1000;
      lastFrame = now;
      running.forEach(function (wave) { drawWave(wave, elapsed); });
    }
    frameRequest = window.requestAnimationFrame(tick);
  }

  function schedule() {
    if (!frameRequest && !document.hidden && waves.some(shouldAnimate)) {
      frameRequest = window.requestAnimationFrame(tick);
    }
  }

  function findWave(element) {
    return waves.find(function (wave) { return wave.element === element; });
  }

  var visibility = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      var wave = findWave(entry.target);
      if (wave) wave.visible = entry.isIntersecting;
    });
    schedule();
  });

  var resize = new ResizeObserver(function (entries) {
    entries.forEach(function (entry) {
      var wave = findWave(entry.target);
      if (!wave) return;
      wave.width = entry.contentRect.width;
      wave.height = entry.contentRect.height;
      wave.svg.setAttribute('viewBox', '0 0 ' + wave.width + ' ' + wave.height);
      drawWave(wave, elapsed);
    });
  });

  function scanWaveforms() {
    waves = waves.filter(function (wave) {
      if (wave.element.isConnected) return true;
      visibility.unobserve(wave.element);
      resize.unobserve(wave.element);
      return false;
    });
    document.querySelectorAll('[data-waveform]').forEach(function (element) {
      if (findWave(element)) return;
      var svg = document.createElementNS(SVG_NS, 'svg');
      var path = document.createElementNS(SVG_NS, 'path');
      svg.setAttribute('aria-hidden', 'true');
      svg.appendChild(path);
      element.replaceChildren(svg);
      waves.push({
        element: element,
        svg: svg,
        path: path,
        width: 0,
        height: 0,
        visible: false,
        isStatic: element.getAttribute('data-waveform') === 'static'
      });
      visibility.observe(element);
      resize.observe(element);
    });
  }

  document.addEventListener('visibilitychange', schedule);
  reducedMotion.addEventListener('change', schedule);
  window.addEventListener('site:navigation-complete', function () {
    updateHeader();
    revealActiveLink();
    scanWaveforms();
  });
  scanWaveforms();
}());
