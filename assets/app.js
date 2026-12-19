/* TurnLoRA project page: title sync, contents nav, charts, media, BibTeX copy. No external code. */
(function () {
  'use strict';
  var SVGNS = 'http://www.w3.org/2000/svg';
  var each = function (list, fn) { Array.prototype.forEach.call(list, fn); };
  var $ = function (id) { return document.getElementById(id); };
  var reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- title: <title> in index.html is the single source ---------- */
  function syncTitle() {
    var full = document.title.trim();
    var i = full.indexOf(': ');
    var name = i > 0 ? full.slice(0, i) : full;
    var claim = i > 0 ? full.slice(i + 2) : '';
    var n = document.querySelector('[data-title-name]');
    var c = document.querySelector('[data-title-claim]');
    if (n) n.textContent = name;
    if (c) {
      // Keep hyphenated words (Feed-Forward) on one line.
      c.textContent = '';
      claim.split(' ').forEach(function (w, k) {
        if (k) c.appendChild(document.createTextNode(' '));
        if (w.indexOf('-') > 0) { var sp = document.createElement('span'); sp.className = 'nw'; sp.textContent = w; c.appendChild(sp); }
        else c.appendChild(document.createTextNode(w));
      });
    }
    var b = $('bib-title');
    if (b) {
      // Protect the name, acronyms (VGGT) and words with a digit (3D) from BibTeX lower-casing.
      var safe = claim.split(' ').map(function (w) { return /\d|^[A-Z]{2,}$/.test(w) ? '{' + w + '}' : w; }).join(' ');
      b.textContent = '{{' + name + '}' + (claim ? ': ' + safe : '') + '}';
    }
  }

  /* ---------- contents nav: collapse toggle + current section (skips hidden sections) ---------- */
  var navUpdate = function () {};
  function nav() {
    var toggle = document.querySelector('.contents-toggle');
    var label = toggle ? toggle.querySelector('span') : null;
    var links = Array.prototype.slice.call(document.querySelectorAll('#nav-links a'));
    var close = function () { if (toggle) toggle.setAttribute('aria-expanded', 'false'); };
    if (toggle) {
      toggle.addEventListener('click', function () {
        toggle.setAttribute('aria-expanded', toggle.getAttribute('aria-expanded') === 'true' ? 'false' : 'true');
      });
      links.forEach(function (a) { a.addEventListener('click', close); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
      document.addEventListener('click', function (e) { if (!e.target.closest('.contents')) close(); });
    }
    var targets = links.map(function (a) { return document.getElementById(a.getAttribute('href').slice(1)); });
    navUpdate = function () {
      var navH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 0;
      var line = navH + 90, cur = 0;
      targets.forEach(function (t, k) {
        if (!t || links[k].hidden || t.offsetParent === null) return;
        if (t.getBoundingClientRect().top <= line) cur = k;
      });
      var doc = document.documentElement;
      if (window.innerHeight + window.scrollY >= doc.scrollHeight - 2) cur = targets.length - 1;
      links.forEach(function (a, k) {
        if (k === cur) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current');
      });
      if (label) label.textContent = links[cur].textContent;
    };
    var queued = false;
    window.addEventListener('scroll', function () {
      if (queued) return;
      queued = true;
      requestAnimationFrame(function () { queued = false; navUpdate(); });
    }, { passive: true });
    window.addEventListener('resize', function () { navUpdate(); });
    navUpdate();
  }

  /* ---------- shared chart helpers ---------- */
  function mk(tag, attrs) {
    var el = document.createElementNS(SVGNS, tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { el.setAttribute(k, attrs[k]); });
    return el;
  }
  function txt(tag, attrs, s) { var t = mk(tag, attrs); t.textContent = s; return t; }
  function num(cell) { var v = parseFloat(cell.textContent); return isNaN(v) ? null : v; }
  function cssVar(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  function makeTip(el) {
    var tip = document.createElement('div');
    tip.className = 'tip';
    tip.hidden = true;
    el.appendChild(tip);
    return tip;
  }
  // rows: [{value, name, cls}], head: strong text, foot: context line
  function fillTip(tip, head, rows, foot) {
    tip.textContent = '';
    var s = document.createElement('strong');
    s.textContent = head;
    tip.appendChild(s);
    rows.forEach(function (r) {
      var line = document.createElement('div');
      var key = document.createElement('span');
      key.className = 'key';
      key.style.background = 'var(--s-' + r.cls + ')';
      line.appendChild(key);
      line.appendChild(document.createTextNode(r.text));
      tip.appendChild(line);
    });
    if (foot) { var f = document.createElement('div'); f.textContent = foot; tip.appendChild(f); }
    tip.hidden = false;
  }
  function placeTip(tip, x, y, W) {
    var half = tip.offsetWidth / 2 + 4;
    tip.style.left = Math.min(Math.max(x, half), W - half) + 'px';
    tip.style.top = y + 'px';
  }
  // Rounded data end (right), square at the baseline (left).
  function barPath(x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w, h / 2));
    return 'M' + x + ',' + y + 'h' + (w - r) + 'a' + r + ',' + r + ' 0 0 1 ' + r + ',' + r +
      'v' + (h - 2 * r) + 'a' + r + ',' + r + ' 0 0 1 ' + (-r) + ',' + r + 'h' + (r - w) + 'z';
  }
  function onResize(el, fn) {
    if (window.ResizeObserver) new ResizeObserver(function () { fn(); }).observe(el);
    else window.addEventListener('resize', fn);
  }

  /* ---------- bar charts: horizontal bars in one or more panels, read from a table on the page ----------
     table: th[data-panel] marks a charted column (optional th[data-series], th[data-name]);
            tr[data-series] colours a row, tr[data-label] shortens its label, tr[data-skip] leaves it out,
            tr[data-gap] adds space above it. Non-numeric cells are printed as text (e.g. "collapses"). */
  function barSpec(el) {
    var table = $(el.getAttribute('data-table'));
    var panels = JSON.parse(el.getAttribute('data-panels'));
    var cols = [];
    // Charted headers sit in the last header row; a rowspan label cell before them shifts the body index.
    var last = table.tHead.rows[table.tHead.rows.length - 1].cells;
    var offset = table.tBodies[0].rows[0].cells.length - last.length;
    each(last, function (th, i) {
      if (!th.hasAttribute('data-panel')) return;
      cols.push({ panel: th.getAttribute('data-panel'), idx: i + offset, series: th.getAttribute('data-series'),
        name: th.getAttribute('data-name') });
    });
    var rows = [];
    each(table.tBodies[0].rows, function (tr) {
      if (tr.hasAttribute('data-skip')) return;
      var label = tr.getAttribute('data-label') || tr.cells[0].textContent.trim();
      var bars = {};
      panels.forEach(function (p) {
        bars[p.key] = cols.filter(function (c) { return c.panel === p.key; }).map(function (c) {
          var cell = tr.cells[c.idx];
          return { value: num(cell), text: cell.textContent.trim(), series: c.series || tr.getAttribute('data-series') || 'ours',
            name: c.name || label };
        });
      });
      rows.push({ label: label, gap: tr.hasAttribute('data-gap'), bars: bars });
    });
    panels.forEach(function (p) {
      p.max = p.max || 100; p.ticks = p.ticks ? p.ticks : [0, 50, 100];
      p.dp = p.dp === undefined ? 1 : p.dp; p.unit = p.unit || '';
    });
    return { panels: panels, rows: rows };
  }

  function drawBars(el) {
    var W = Math.floor(el.clientWidth);
    if (!W || W === el._w) return;
    el._w = W;
    var spec = barSpec(el);
    el.textContent = '';
    var tip = null;
    var BAR = 16, GAP = 2, ROWGAP = 12, RIGHT = 46, TITLE = 24, AXIS = 24;
    // measure labels once
    var probe = mk('svg', { width: 10, height: 10 });
    el.appendChild(probe);
    var lw = spec.rows.reduce(function (m, r) {
      var t = txt('text', { 'class': 'rowlab' }, r.label); probe.appendChild(t);
      return Math.max(m, t.getComputedTextLength());
    }, 0);
    el.removeChild(probe);
    var labW = Math.ceil(lw) + 12;
    var P = spec.panels.length;
    var stacked = P > 1 && (W - labW) / P < 100;
    var groups = stacked ? spec.panels.map(function (p) { return [p]; }) : [spec.panels];

    groups.forEach(function (panels, gi) {
      var svg = mk('svg', { width: W, role: 'group', 'aria-label': (el.getAttribute('data-label') || '') });
      if (stacked && gi) svg.style.marginTop = '10px';
      el.appendChild(svg);
      var pw = (W - labW) / panels.length;
      var maxBars = 1;
      spec.rows.forEach(function (r) { panels.forEach(function (p) { maxBars = Math.max(maxBars, r.bars[p.key].length); }); });
      var y = TITLE;
      var lay = spec.rows.map(function (r) {
        if (r.gap) y += 14;
        var n = Math.max.apply(null, panels.map(function (p) { return r.bars[p.key].length || 1; }));
        var h = n * BAR + (n - 1) * GAP, top = y;
        y += h + ROWGAP;
        return { top: top, h: h };
      });
      var noAxis = panels.every(function (p) { return !p.ticks.length; });
      var bottom = y - ROWGAP + 6, H = bottom + (noAxis ? 4 : AXIS);
      svg.setAttribute('height', H);
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      var grid = mk('g'), marks = mk('g');
      svg.appendChild(grid); svg.appendChild(marks);
      spec.rows.forEach(function (r, i) {
        svg.appendChild(txt('text', { 'class': 'rowlab', x: labW - 12, y: lay[i].top + lay[i].h / 2 + 5, 'text-anchor': 'end' }, r.label));
      });
      panels.forEach(function (p, k) {
        var x0 = labW + k * pw + (k ? 18 : 0), x1 = labW + (k + 1) * pw - RIGHT;
        var sx = function (v) { return x0 + (x1 - x0) * Math.min(v, p.max) / p.max; };
        var pt = txt('text', { 'class': 'ptitle', x: x0, y: 15 }, p.title);
        svg.appendChild(pt);
        var tl = pt.getComputedTextLength();
        if (x0 + tl > W) pt.setAttribute('x', Math.max(0, W - tl));   // long title on a narrow screen
        var ticks = (x1 - x0) < 170 && p.ticks.length > 3 ? [0, p.max / 2, p.max] : p.ticks;
        ticks.forEach(function (t) {
          var x = Math.round(sx(t)) + 0.5;
          if (t !== 0) grid.appendChild(mk('line', { 'class': 'grid', x1: x, x2: x, y1: TITLE - 4, y2: bottom }));
          grid.appendChild(txt('text', { 'class': 'tick', x: x, y: bottom + 18, 'text-anchor': 'middle' }, String(t)));
        });
        spec.rows.forEach(function (r, i) {
          r.bars[p.key].forEach(function (b, j) {
            var by = lay[i].top + j * (BAR + GAP);
            var g = mk('g');
            if (b.value === null) {
              g.appendChild(txt('text', { 'class': 'miss', x: x0 + 6, y: by + BAR / 2 + 4.5 }, b.text || '—'));
              marks.appendChild(g);
              return;
            }
            var bw = Math.max(1, sx(b.value) - x0), shown = b.value.toFixed(p.dp) + p.unit;
            g.appendChild(mk('path', { 'class': 'bar s-' + b.series, d: barPath(x0, by, bw, BAR, 4) }));
            g.appendChild(txt('text', { 'class': 'val', x: x0 + bw + 6, y: by + BAR / 2 + 4.5 }, shown));
            var hit = mk('rect', { 'class': 'hit', x: x0, y: by - GAP / 2, width: Math.max(1, x1 + RIGHT - x0 - 2), height: BAR + GAP,
              tabindex: 0, role: 'img', 'aria-label': r.label + (b.name !== r.label ? ', ' + b.name : '') + ', ' + p.title + ': ' + shown });
            g.appendChild(hit);
            marks.appendChild(g);
            var show = function () {
              if (!tip) tip = makeTip(el);
              g.classList.add('on');
              fillTip(tip, shown, [{ cls: b.series, text: b.name }], (b.name !== r.label ? r.label + ' · ' : '') + p.title);
              placeTip(tip, x0 + bw, svg.getBoundingClientRect().top - el.getBoundingClientRect().top + by, W);
            };
            var hide = function () { g.classList.remove('on'); if (tip) tip.hidden = true; };
            hit.addEventListener('pointerenter', show);
            hit.addEventListener('pointerleave', hide);
            hit.addEventListener('focus', show);
            hit.addEventListener('blur', hide);
          });
        });
        marks.appendChild(mk('line', { 'class': 'base', x1: x0 + 0.5, x2: x0 + 0.5, y1: TITLE - 4, y2: bottom }));
      });
    });
  }

  function charts() {
    each(document.querySelectorAll('.chart[data-chart="bars"]'), function (el) {
      try { drawBars(el); } catch (e) { el.textContent = ''; }
      onResize(el, function () { try { drawBars(el); } catch (e) { el.textContent = ''; } });
    });
  }

  /* ---------- BibTeX copy ---------- */
  function copy() {
    var btn = $('copy-bib');
    var code = $('bibtex');
    if (!btn || !code) return;
    function fallback(text) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      return ok;
    }
    btn.addEventListener('click', function () {
      var text = code.textContent;
      var done = function (ok) {
        btn.textContent = ok ? 'Copied' : 'Selected: press Ctrl+C';
        if (!ok) { var r = document.createRange(); r.selectNodeContents(code); var s = getSelection(); s.removeAllRanges(); s.addRange(r); }
        setTimeout(function () { btn.textContent = 'Copy'; }, 1800);
      };
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(fallback(text)); });
      } else {
        done(fallback(text));
      }
    });
  }

  syncTitle();
  nav();
  charts();
  copy();
})();
