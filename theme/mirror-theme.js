/*
 * mirror-theme.js — single source of truth for the Poster mirror style.
 *
 * Works in the browser (window.MirrorTheme) and in Node (require), so the
 * MagicMirror front end, node_helper, the phone settings page and the touch
 * panel all share the same presets, fonts and maths.
 *
 *   const theme = MirrorTheme.resolveTheme(settings, 'portrait');
 *   MirrorTheme.applyTheme(rootElement, theme);   // sets the --mm-* CSS variables
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MirrorTheme = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* Style keys a preset controls. Everything else (scale, grid, clock format,
     night, reflection guide) is a display setting and survives preset changes. */
  const STYLE_KEYS = ['accent', 'background', 'text', 'muted', 'lines', 'displayFont', 'monoFont', 'weight', 'width', 'minutes', 'corners'];

  const PRESETS = {
    Acid:      { accent: '#cbff4d', background: '#000000', text: '#ffffff', muted: '#8a8a8a', lines: '#2e2e2e', displayFont: 'Bricolage Grotesque', monoFont: 'Space Mono',     weight: 800, width: 85,  minutes: 'outline', corners: 'square' },
    Signal:    { accent: '#ff5a1f', background: '#000000', text: '#f4f1ea', muted: '#8f8a82', lines: '#33302c', displayFont: 'Archivo',             monoFont: 'JetBrains Mono', weight: 900, width: 68,  minutes: 'solid',   corners: 'square' },
    Editorial: { accent: '#e9a27c', background: '#000000', text: '#f0eee9', muted: '#8c8a85', lines: '#2c2b29', displayFont: 'Fraunces',            monoFont: 'IBM Plex Mono',  weight: 300, width: 100, minutes: 'solid',   corners: 'round' },
    Electric:  { accent: '#5b7cff', background: '#000000', text: '#ffffff', muted: '#8a8fa3', lines: '#262a3a', displayFont: 'Unbounded',           monoFont: 'DM Mono',        weight: 700, width: 100, minutes: 'solid',   corners: 'round' },
    Couture:   { accent: '#d8c3a5', background: '#000000', text: '#f0eee9', muted: '#8f8b84', lines: '#2a2826', displayFont: 'Instrument Serif',    monoFont: 'Jost',           weight: 400, width: 100, minutes: 'italic',  corners: 'square' }
  };

  /* fit   = how much of the base clock size this font can use before the time overflows the width
     wdth  = font has a width axis (the Width setting only works for these)
     fixed = font has a single weight (Weight setting is disabled)
     track = letter-spacing for the big clock (default -0.06em) */
  const FONTS = {
    'Bricolage Grotesque': { short: 'Bricolage',     stack: "'Bricolage Grotesque', sans-serif", fit: 1,    wdth: true },
    'Archivo':             { short: 'Archivo',       stack: "'Archivo', sans-serif",             fit: 1,    wdth: true },
    'Space Grotesk':       { short: 'Space Grotesk', stack: "'Space Grotesk', sans-serif",       fit: 0.84 },
    'Inter Tight':         { short: 'Inter Tight',   stack: "'Inter Tight', sans-serif",         fit: 0.92 },
    'Syne':                { short: 'Syne',          stack: "'Syne', sans-serif",                fit: 0.8 },
    'Unbounded':           { short: 'Unbounded',     stack: "'Unbounded', sans-serif",           fit: 0.6 },
    'Fraunces':            { short: 'Fraunces',      stack: "'Fraunces', serif",                 fit: 0.86 },
    'Anton':               { short: 'Anton',         stack: "'Anton', sans-serif",               fit: 1.12, fixed: 400 },
    'Instrument Serif':    { short: 'Instrument',    stack: "'Instrument Serif', serif",         fit: 1,    fixed: 400, track: '-0.02em' },
    'Bodoni Moda':         { short: 'Bodoni',        stack: "'Bodoni Moda', serif",              fit: 0.82, track: '-0.03em' },
    'Playfair Display':    { short: 'Playfair',      stack: "'Playfair Display', serif",         fit: 0.84, track: '-0.03em' }
  };

  const LABEL_FONTS = {
    'Space Mono':     "'Space Mono', monospace",
    'JetBrains Mono': "'JetBrains Mono', monospace",
    'IBM Plex Mono':  "'IBM Plex Mono', monospace",
    'DM Mono':        "'DM Mono', monospace",
    'Geist Mono':     "'Geist Mono', monospace",
    'Jost':           "'Jost', sans-serif"
  };

  /* Swatches for the touch panel (no colour wheel on a mirror). */
  const PALETTES = {
    accent: [['Acid lime', '#cbff4d'], ['Signal orange', '#ff5a1f'], ['Electric blue', '#5b7cff'], ['Clay', '#e9a27c'], ['Cloud Dancer', '#f0eee9'], ['Champagne', '#d8c3a5'], ['Hot pink', '#ff4d8d'], ['Aqua', '#2ee6c5'], ['Sun yellow', '#ffd23f'], ['Lavender', '#b98cff'], ['Sky', '#7cc4ff'], ['Mint', '#9be3b4']],
    text: [['White', '#ffffff'], ['Warm white', '#f4f1ea'], ['Cloud Dancer', '#f0eee9'], ['Light grey', '#e6e6e6'], ['Silver', '#d9d9d9'], ['Lime', '#cbff4d']],
    muted: [['Grey', '#8a8a8a'], ['Warm grey', '#8f8a82'], ['Stone', '#8c8a85'], ['Cool grey', '#8a8fa3'], ['Light grey', '#a3a3a3'], ['Pale grey', '#b3b3b3']],
    lines: [['Graphite', '#2e2e2e'], ['Warm graphite', '#33302c'], ['Stone', '#2c2b29'], ['Ink blue', '#262a3a'], ['Faint', '#1f1f1f'], ['Strong', '#404040']],
    background: [['Black', '#000000'], ['Near black', '#0b0b0b'], ['Charcoal', '#141414']]
  };

  /* Base clock size in CSS px per surface, before font fit and the Clock size setting. */
  const BASE_CLOCK = { portrait: 430, landscape: 340, touch: 400, phonePreview: 84 };

  const DEFAULTS = Object.assign({ preset: 'Couture' }, PRESETS.Couture, {
    scale: 1,            // clock size multiplier, 0.7 – 1.15
    grid: true,          // faint column lines
    clockFormat: '24h',  // '24h' | '12h'
    night: false,        // dims everything except the clock
    showZone: false      // dashed reflection-zone guide (a setup aid, keep off day to day)
  });

  /* ---------- colour helpers ---------- */
  function hex(h) {
    let x = String(h || '').replace('#', '');
    if (x.length === 3) x = x.split('').map((c) => c + c).join('');
    return /^[0-9a-fA-F]{6}$/.test(x) ? x.toLowerCase() : 'ffffff';
  }
  function rgba(h, a) {
    const x = hex(h);
    return 'rgba(' + parseInt(x.slice(0, 2), 16) + ',' + parseInt(x.slice(2, 4), 16) + ',' + parseInt(x.slice(4, 6), 16) + ',' + a + ')';
  }
  function luminance(h) {
    const x = hex(h);
    const ch = [0, 2, 4].map((i) => {
      const c = parseInt(x.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  }
  /* Black or white, whichever reads better on the given colour. */
  function inkOn(h) {
    const L = luminance(h);
    return (L + 0.05) / 0.05 >= 1.05 / (L + 0.05) ? '#000000' : '#ffffff';
  }

  /* Merge saved settings over defaults; a named preset overrides the style keys. */
  function resolveStyle(settings) {
    const s = Object.assign({}, DEFAULTS, settings || {});
    const p = PRESETS[s.preset];
    if (p) STYLE_KEYS.forEach((k) => { s[k] = p[k]; });
    return s;
  }

  /* Apply one user change. Touching a style key turns the preset into 'Custom'. */
  function applyChange(settings, key, value) {
    const resolved = resolveStyle(settings);
    if (key === 'preset') {
      return PRESETS[value] ? Object.assign({}, resolved, PRESETS[value], { preset: value }) : Object.assign({}, resolved, { preset: 'Custom' });
    }
    const next = Object.assign({}, resolved, { [key]: value });
    if (STYLE_KEYS.indexOf(key) !== -1) next.preset = 'Custom';
    return next;
  }

  function resolveTheme(settings, surface) {
    const s = resolveStyle(settings);
    const f = FONTS[s.displayFont] || FONTS['Bricolage Grotesque'];
    const width = Math.max(62, Math.min(100, Number(s.width) || 100));
    const weight = Number(s.weight) || 400;
    const base = BASE_CLOCK[surface || 'portrait'] || BASE_CLOCK.portrait;
    const scale = Math.max(0.7, Math.min(1.15, Number(s.scale) || 1));
    const clockSize = Math.round(base * Math.min(1.15, f.fit * (f.wdth ? 85 / width : 1)) * scale);
    const outline = s.minutes === 'outline';
    const italic = s.minutes === 'italic';
    const round = s.corners === 'round';

    const vars = {
      '--mm-bg': s.background,
      '--mm-ink': s.text,
      '--mm-muted': s.muted,
      '--mm-line': s.lines,
      '--mm-accent': s.accent,
      '--mm-accent-ink': inkOn(s.accent),
      '--mm-soft': rgba(s.text, 0.72),
      '--mm-bar': rgba(s.text, 0.85),
      '--mm-track': rgba(s.text, 0.14),
      '--mm-grid': s.grid ? rgba(s.text, 0.07) : 'transparent',
      '--mm-zone-border': s.showZone ? rgba(s.text, 0.22) : 'transparent',
      '--mm-zone-label': s.showZone ? s.muted : 'transparent',
      '--mm-font-display': f.stack,
      '--mm-font-label': LABEL_FONTS[s.monoFont] || LABEL_FONTS['Space Mono'],
      '--mm-wdth': String(width),
      '--mm-clock-size': clockSize + 'px',
      '--mm-clock-weight': String(f.fixed || weight),
      '--mm-head-weight': String(f.fixed || Math.min(900, Math.max(400, weight - 100))),
      '--mm-clock-track': f.track || '-0.06em',
      '--mm-min-color': outline ? 'transparent' : s.accent,
      '--mm-min-stroke': outline ? Math.max(2, Math.round(clockSize / 140)) + 'px ' + s.accent : '0px transparent',
      '--mm-min-style': italic ? 'italic' : 'normal',
      '--mm-pill-radius': round ? '999px' : '0px',
      '--mm-dot-radius': round ? '50%' : '0px',
      '--mm-bar-radius': round ? '6px' : '0px',
      '--mm-dim': s.night ? '0.38' : '1'
    };
    return {
      settings: s,
      vars: vars,
      clockSize: clockSize,
      is12h: s.clockFormat === '12h',
      weightLocked: !!f.fixed,
      widthLocked: !f.wdth
    };
  }

  function applyTheme(el, theme) {
    Object.keys(theme.vars).forEach((k) => el.style.setProperty(k, theme.vars[k]));
  }

  /* Validate settings coming from the phone page or touch panel before saving. */
  function sanitize(input) {
    const out = resolveStyle({});
    const src = input || {};
    if (typeof src.preset === 'string' && (src.preset === 'Custom' || PRESETS[src.preset])) out.preset = src.preset;
    ['accent', 'background', 'text', 'muted', 'lines'].forEach((k) => { if (typeof src[k] === 'string' && /^#?[0-9a-fA-F]{6}$/.test(src[k])) out[k] = '#' + hex(src[k]); });
    if (FONTS[src.displayFont]) out.displayFont = src.displayFont;
    if (LABEL_FONTS[src.monoFont]) out.monoFont = src.monoFont;
    if (Number.isFinite(+src.weight)) out.weight = Math.max(300, Math.min(900, Math.round(+src.weight / 100) * 100));
    if (Number.isFinite(+src.width)) out.width = Math.max(62, Math.min(100, Math.round(+src.width)));
    if (Number.isFinite(+src.scale)) out.scale = Math.max(0.7, Math.min(1.15, +src.scale));
    if (['outline', 'solid', 'italic'].indexOf(src.minutes) !== -1) out.minutes = src.minutes;
    if (['square', 'round'].indexOf(src.corners) !== -1) out.corners = src.corners;
    if (['24h', '12h'].indexOf(src.clockFormat) !== -1) out.clockFormat = src.clockFormat;
    ['grid', 'night', 'showZone'].forEach((k) => { if (typeof src[k] === 'boolean') out[k] = src[k]; });
    return out;
  }

  return {
    STYLE_KEYS, PRESETS, FONTS, LABEL_FONTS, PALETTES, BASE_CLOCK, DEFAULTS,
    hex, rgba, luminance, inkOn,
    resolveStyle, applyChange, resolveTheme, applyTheme, sanitize
  };
});
