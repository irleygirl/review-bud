/* Review bud: annotate screens with content design assessments.
   Everything runs in the browser. Nothing is sent anywhere. */
(function () {
  'use strict';

  // ---------- Constants ----------

  // Quality levels, from best to worst.
  var LEVELS = [
    { id: 'world-class', label: 'World-class', color: '#1b6e3a' },
    { id: 'great', label: 'Great', color: '#2b9348' },
    { id: 'good', label: 'Good', color: '#8aa61a' },
    { id: 'good-enough', label: 'Good enough', color: '#e0a800' },
    { id: 'below-standards', label: 'Below standards', color: '#e8590c' },
    { id: 'blocker', label: 'Blocker', color: '#c62828' }
  ];
  // Summary tiers. Each takes the color of its lowest level.
  var TIERS = [
    { id: 'needs-action', label: 'Needs action', levels: ['blocker', 'below-standards'], color: '#c62828' },
    { id: 'more-improvements', label: 'More improvements', levels: ['good-enough', 'good'], color: '#e0a800' },
    { id: 'positive', label: 'Positive examples', levels: ['great', 'world-class'], color: '#2b9348' }
  ];
  var DB_NAME = 'review-bud';
  var STANDARDS_KEY = 'review-bud.standards';
  var FIELDS_KEY = 'review-bud.fields';
  var DEFAULT_FIELDS = {
    issue: { label: 'Issue', hint: 'What works or breaks here' },
    reco: { label: 'CD reco', hint: 'The exact new copy' },
    impact: { label: 'Impact', hint: 'Can people use it, and how easily? Why change it?' }
  };
  var FILE_FORMAT = 'review-bud-project';

  // ---------- State ----------

  var project = emptyProject();
  var currentScreenId = null;
  var selectedAreaId = null;
  var shapeTool = 'rect';
  var drag = null;

  // ---------- Helpers ----------

  function $(id) { return document.getElementById(id); }
  function uid(prefix) { return prefix + '-' + Math.random().toString(36).slice(2, 9); }
  function level(id) { return LEVELS.find(function (l) { return l.id === id; }) || null; }
  function levelRank(id) { var i = LEVELS.findIndex(function (l) { return l.id === id; }); return i < 0 ? -1 : i; }
  // Examples are areas rated great or world-class. Issues are areas rated good or lower.
  function areaKind(a) {
    var r = levelRank(a.level);
    if (r < 0) return 'unrated';
    return r <= 1 ? 'example' : 'issue';
  }
  function worstRank(areas) {
    return areas.reduce(function (m, a) { return Math.max(m, levelRank(a.level)); }, -1);
  }
  function tierOf(levelId) { return TIERS.find(function (t) { return t.levels.indexOf(levelId) >= 0; }) || null; }
  function tierCounts(areas) {
    return TIERS.map(function (t) { return { tier: t, n: areas.filter(function (a) { return t.levels.indexOf(a.level) >= 0; }).length }; });
  }
  // The summary label is the lowest tier that has any areas.
  function summaryTier(areas) {
    var c = tierCounts(areas).filter(function (x) { return x.n; });
    return c.length ? c[0].tier : null;
  }
  function tierDots(areas) {
    return tierCounts(areas).filter(function (x) { return x.n; }).map(function (x) {
      return el('span', { 'class': 'tier-count', title: x.tier.label + ': ' + x.n }, [el('span', { 'class': 'dot', style: '--c:' + x.tier.color }), String(x.n)]);
    });
  }
  function countKind(areas, kind) { return areas.filter(function (a) { return areaKind(a) === kind; }).length; }
  function plural(n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); }
  function allAreas() { return project.screens.reduce(function (all, s) { return all.concat(s.areas); }, []); }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v == null || v === false) return;
        if (k === 'text') node.textContent = v;
        else if (k === 'on') Object.keys(v).forEach(function (ev) { node.addEventListener(ev, v[ev]); });
        else if (k === 'style') node.setAttribute('style', v);
        else node.setAttribute(k, v === true ? '' : v);
      });
    }
    (children || []).forEach(function (c) { if (c) node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return node;
  }
  function svgEl(tag, attrs) {
    var node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.keys(attrs || {}).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    return node;
  }
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }
  function download(filename, content, type) {
    var blob = new Blob([content], { type: type });
    var a = el('a', { href: URL.createObjectURL(blob), download: filename });
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function slug(s) { return String(s || 'review-bud').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'review-bud'; }

  function emptyProject() {
    return { format: FILE_FORMAT, version: 2, name: '', standards: loadSavedStandards(), fields: loadSavedFields(), screens: [] };
  }
  function currentScreen() { return project.screens.find(function (s) { return s.id === currentScreenId; }) || null; }
  function selectedArea() {
    var s = currentScreen();
    return s ? s.areas.find(function (a) { return a.id === selectedAreaId; }) || null : null;
  }
  function standardById(id) { return project.standards.find(function (s) { return s.id === id; }) || null; }
  function standardLabel(id) {
    var s = standardById(id);
    if (!s) return id;
    return s.code ? s.code + ' ' + s.name : s.name;
  }
  function renumber(screen) { screen.areas.forEach(function (a, i) { a.n = i + 1; }); }

  // ---------- Standards ----------

  function parseStandards(text) {
    var seen = {};
    var group = '';
    var out = [];
    text.split(/\r?\n/).map(cleanLine).filter(Boolean).forEach(function (line) {
      if (line.charAt(0) === '#') { group = line.replace(/^#+\s*/, ''); return; }
      var m = line.match(ID_RE);
      var code = m ? m[1].toUpperCase() : '';
      var name = m ? m[2].trim() : line;
      var id = code || slug(name);
      while (seen[id]) id += '-x';
      seen[id] = true;
      out.push({ id: id, code: code, name: name, group: group });
    });
    return out;
  }
  // Strip Markdown list markers, bold and code marks so pasted or imported lists read cleanly.
  function cleanLine(line) {
    return String(line).trim().replace(/^([-*+]|\d+[.)])\s+/, '').replace(/\*\*|__|`/g, '').trim();
  }
  var ID_RE = /^([A-Za-z]{1,5}[-.]?\d+[a-z]?)[\s:.\u2013\u2014-]+(.+)$/;
  // Turn a Markdown standards file into the one-rule-per-line list format.
  // If the file uses IDs, only lines that start with an ID become standards, so
  // explanations, do/don't examples and other prose in the file are skipped.
  function importStandardsText(text, fileName) {
    var lines = String(text).split(/\r?\n/);
    var hasIds = lines.some(function (l) { return ID_RE.test(cleanLine(l.replace(/^\s*#+\s*/, ''))); });
    var fallback = String(fileName || '').replace(/\.[^.]+$/, '').replace(/^\d+[-_ ]*/, '').replace(/[-_]+/g, ' ').trim();
    fallback = fallback ? fallback.charAt(0).toUpperCase() + fallback.slice(1) : '';
    var out = [];
    var hasGroup = false;
    lines.forEach(function (raw) {
      var isHeading = /^\s*#/.test(raw);
      var line = cleanLine(raw.replace(/^\s*#+\s*/, ''));
      if (!line || /^(-{3,}|\*{3,}|>)/.test(line)) return;
      var isRule = hasIds ? ID_RE.test(line) : !isHeading;
      if (isHeading && !ID_RE.test(line)) { out.push('# ' + line); hasGroup = true; return; }
      if (!isRule) return;
      if (!hasGroup && fallback) { out.push('# ' + fallback); hasGroup = true; }
      out.push(line);
    });
    return out.join('\n');
  }
  function loadSavedFields() {
    try {
      var f = JSON.parse(localStorage.getItem(FIELDS_KEY));
      return normalizeFields(f);
    } catch (e) { return normalizeFields(null); }
  }
  function normalizeFields(f) {
    f = f || {};
    // Files from v1.5 and earlier have note + impact. A custom Note title becomes the Issue title;
    // the old default titles move to the new defaults.
    if (f.note && !f.issue) f = Object.assign({}, f, { issue: f.note.label === 'Note' ? {} : f.note });
    if (f.impact && f.impact.label === 'User impact') f = Object.assign({}, f, { impact: { label: '', hint: f.impact.hint === 'Can people use it, and how easily?' ? undefined : f.impact.hint } });
    var out = {};
    Object.keys(DEFAULT_FIELDS).forEach(function (k) {
      var d = DEFAULT_FIELDS[k], v = f[k] || {};
      out[k] = { label: (v.label || '').trim() || d.label, hint: typeof v.hint === 'string' ? v.hint : d.hint };
    });
    return out;
  }
  function standardsToText(list) {
    var group = '';
    var lines = [];
    list.forEach(function (s) {
      if ((s.group || '') !== group) { group = s.group || ''; if (group) lines.push((lines.length ? '\n' : '') + '# ' + group); }
      lines.push(s.code ? s.code + ' ' + s.name : s.name);
    });
    return lines.join('\n');
  }
  function loadSavedStandards() {
    try { return JSON.parse(localStorage.getItem(STANDARDS_KEY)) || []; } catch (e) { return []; }
  }
  function saveStandardsLocally(list) {
    try { localStorage.setItem(STANDARDS_KEY, JSON.stringify(list)); } catch (e) { /* ignore */ }
  }

  // ---------- Autosave (IndexedDB, so screenshots fit) ----------

  function openDb() {
    return new Promise(function (resolve, reject) {
      var req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function () { req.result.createObjectStore('state'); };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }
  function dbGet(key) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var r = db.transaction('state').objectStore('state').get(key);
        r.onsuccess = function () { resolve(r.result); };
        r.onerror = function () { reject(r.error); };
      });
    });
  }
  function dbPut(key, value) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction('state', 'readwrite');
        tx.objectStore('state').put(value, key);
        tx.oncomplete = function () { resolve(); };
        tx.onerror = function () { reject(tx.error); };
      });
    });
  }
  function changed() {
    clearTimeout(changed.timer);
    changed.timer = setTimeout(function () {
      dbPut('project', JSON.parse(JSON.stringify(project))).catch(function () {
        toast('Autosave failed. Use Save to keep a copy on disk.');
      });
    }, 400);
  }

  // ---------- Loading projects ----------

  function normalizeProject(p) {
    if (!p || p.format !== FILE_FORMAT || !Array.isArray(p.screens)) throw new Error('Not a Review bud project file.');
    p.standards = Array.isArray(p.standards) ? p.standards : [];
    p.fields = p.fields ? normalizeFields(p.fields) : loadSavedFields();
    p.screens.forEach(function (s) {
      s.areas = Array.isArray(s.areas) ? s.areas : [];
      s.areas.forEach(normalizeArea);
      renumber(s);
    });
    return p;
  }
  // v1.6 split Note into Issue and CD reco. Old notes move into Issue as they are:
  // splitting them automatically could put text in the wrong field.
  function normalizeArea(a) {
    a.standardIds = Array.isArray(a.standardIds) ? a.standardIds : [];
    if (typeof a.issue !== 'string') a.issue = typeof a.note === 'string' ? a.note : '';
    delete a.note;
    a.reco = typeof a.reco === 'string' ? a.reco : '';
    a.impact = typeof a.impact === 'string' ? a.impact : '';
    a.removeText = !!a.removeText;
    a.layoutChange = !!a.layoutChange;
    return a;
  }
  function setProject(p) {
    project = normalizeProject(p);
    if (project.standards.length) saveStandardsLocally(project.standards);
    else project.standards = loadSavedStandards();
    currentScreenId = project.screens.length ? project.screens[0].id : null;
    selectedAreaId = null;
    renderAll();
    changed();
  }

  // ---------- Adding screens ----------

  function addImageFiles(files) {
    var images = Array.prototype.filter.call(files, function (f) { return /^image\//.test(f.type); });
    if (!images.length) { toast('Drop image files, such as PNG or JPG screenshots.'); return; }
    Promise.all(images.map(readImage)).then(function (screens) {
      screens.forEach(function (s) { project.screens.push(s); });
      currentScreenId = screens[screens.length - 1].id;
      selectedAreaId = null;
      renderAll();
      changed();
      toast(screens.length === 1 ? 'Screen added' : screens.length + ' screens added');
    });
  }
  function readImage(file) {
    return new Promise(function (resolve) {
      var reader = new FileReader();
      reader.onload = function () {
        var img = new Image();
        img.onload = function () {
          resolve({
            id: uid('screen'),
            title: file.name.replace(/\.[^.]+$/, ''),
            caption: '',
            image: reader.result,
            width: img.naturalWidth,
            height: img.naturalHeight,
            areas: []
          });
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  // ---------- Rendering: screen list ----------

  function levelBadge(rank) {
    var lv = LEVELS[rank];
    return lv ? [el('span', { 'class': 'dot', style: '--c:' + lv.color }), lv.label] : ['Not rated'];
  }

  function renderReviewSummary() {
    var box = $('review-summary');
    box.textContent = '';
    box.hidden = !project.screens.length;
    if (!project.screens.length) return;
    var areas = allAreas();
    var t = summaryTier(areas);
    box.appendChild(el('p', { 'class': 'rs-eyebrow', text: 'Review summary' }));
    box.appendChild(el('p', { 'class': 'rs-label' }, t
      ? [el('span', { 'class': 'dot', style: '--c:' + t.color }), t.label]
      : [el('span', { 'class': 'muted', text: 'Not rated yet' })]));
  }

  function renderList() {
    renderReviewSummary();
    var list = $('screen-list');
    list.textContent = '';
    project.screens.forEach(function (s) {
      var dots = tierDots(s.areas);
      var sub = dots.length ? dots : [el('span', { 'class': 'muted small', text: s.areas.length ? 'Not rated' : 'No areas yet' })];
      var selected = s.id === currentScreenId;
      var btn = el('button', {
        type: 'button', 'class': 'screen-item' + (selected ? ' selected' : ''),
        'aria-current': selected ? 'true' : null,
        on: {
          click: function () {
            if (renderList.justDragged) return;
            currentScreenId = s.id; selectedAreaId = null; renderAll();
          },
          keydown: function (e) {
            if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
            e.preventDefault();
            var from = project.screens.indexOf(s);
            moveScreen(from, from + (e.key === 'ArrowUp' ? -1 : 1), true);
          }
        }
      }, [
        el('span', { 'class': 'grip', 'aria-hidden': 'true' }),
        el('img', { src: s.image, alt: '', draggable: 'false' }),
        el('span', { 'class': 'meta' }, [el('span', { 'class': 'name', text: s.title || 'Untitled screen' }), el('span', { 'class': 'sub' }, sub)])
      ]);
      var trash = el('button', { type: 'button', 'class': 'trash', 'aria-label': 'Remove ' + (s.title || 'screen'), title: 'Remove screen',
        on: { click: function () { removeScreen(s); } } });
      trash.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6l1 2h4v2H4V5h4l1-2zm-3 6h12l-1 12H7L6 9zm4 2v8h1.5v-8H10zm3.5 0v8H15v-8h-1.5z"/></svg>';
      btn.title = 'Drag to reorder, or press Alt and an arrow key';
      var li = el('li', { 'class': 'screen-li', 'data-screen': s.id }, [btn, trash]);
      li.addEventListener('pointerdown', function (e) { startScreenDrag(e, li, s); });
      list.appendChild(li);
    });
  }

  // ---------- Reordering screens ----------

  function moveScreen(from, to, keepFocus) {
    if (to < 0 || to >= project.screens.length || from === to) return;
    var s = project.screens.splice(from, 1)[0];
    project.screens.splice(to, 0, s);
    renderList();
    changed();
    if (keepFocus) {
      var b = document.querySelector('.screen-li[data-screen="' + s.id + '"] .screen-item');
      if (b) b.focus();
    }
    toast('Moved to position ' + (to + 1) + ' of ' + project.screens.length);
  }

  function startScreenDrag(e, li, s) {
    if (e.button !== 0 || e.target.closest('.trash') || project.screens.length < 2) return;
    var list = $('screen-list');
    var startY = e.clientY, dragging = false, line = null, target = -1;
    var from = project.screens.indexOf(s);
    function indexAt(y) {
      var items = Array.prototype.slice.call(list.querySelectorAll('.screen-li'));
      for (var i = 0; i < items.length; i++) {
        var r = items[i].getBoundingClientRect();
        if (y < r.top + r.height / 2) return i;
      }
      return items.length;
    }
    function onMove(ev) {
      if (!dragging) {
        if (Math.abs(ev.clientY - startY) < 6) return;
        dragging = true;
        li.classList.add('lifted');
        document.body.classList.add('reordering');
        line = el('li', { 'class': 'dropline', 'aria-hidden': 'true' });
      }
      li.style.transform = 'translateY(' + (ev.clientY - startY) + 'px)';
      target = indexAt(ev.clientY);
      var items = list.querySelectorAll('.screen-li');
      if (target >= items.length) list.appendChild(line); else list.insertBefore(line, items[target]);
      // auto-scroll the nav when dragging near its edges
      var nav = list.closest('.screens');
      if (nav) {
        var r = nav.getBoundingClientRect();
        if (ev.clientY < r.top + 40) nav.scrollTop -= 8; else if (ev.clientY > r.bottom - 40) nav.scrollTop += 8;
      }
    }
    function onUp() {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointercancel', onUp);
      if (!dragging) return;
      document.body.classList.remove('reordering');
      renderList.justDragged = true;
      setTimeout(function () { renderList.justDragged = false; }, 0);
      var to = target > from ? target - 1 : target;
      if (to === from || target < 0) { renderList(); return; }
      moveScreen(from, to);
    }
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onUp);
  }


  // ---------- Rendering: canvas ----------

  function renderCanvas() {
    var s = currentScreen();
    $('empty-state').hidden = !!s;
    $('canvas').hidden = !s;
    $('toolbar').style.visibility = s ? 'visible' : 'hidden';
    $('screen-name-field').hidden = !s;
    if (!s) return;
    var nameInput = $('screen-name');
    if (document.activeElement !== nameInput) nameInput.value = s.title || '';
    var img = $('screen-img');
    if (img.getAttribute('src') !== s.image) img.src = s.image;
    img.alt = s.title || 'Screen';
    fitImage(s);
    var svg = $('overlay');
    svg.setAttribute('viewBox', '0 0 ' + s.width + ' ' + s.height);
    svg.textContent = '';
    // Outlines are drawn in the SVG with strokes that never scale. Numbers and resize handles are
    // HTML elements placed by percentage, so they keep their shape at any size.
    var marks = $('marks');
    marks.textContent = '';
    var shownW = $('screen-img').clientWidth || 400, shownH = $('screen-img').clientHeight || 800;
    var spots = placeNumbers(s, 26 / shownW, 26 / shownH, 4 / shownW, 4 / shownH);
    s.areas.forEach(function (a) {
      var lv = level(a.level);
      var color = lv ? lv.color : '#0b6c70';
      var selected = a.id === selectedAreaId;
      var x = a.x * s.width, y = a.y * s.height, w = a.w * s.width, h = a.h * s.height;
      var shape = a.shape === 'ellipse'
        ? svgEl('ellipse', { cx: x + w / 2, cy: y + h / 2, rx: w / 2, ry: h / 2 })
        : svgEl('rect', { x: x, y: y, width: w, height: h });
      shape.setAttribute('class', 'shape');
      shape.setAttribute('fill', color);
      shape.setAttribute('fill-opacity', selected ? '0.14' : '0.07');
      shape.setAttribute('stroke', color);
      shape.setAttribute('stroke-width', selected ? 3 : 2);
      shape.setAttribute('vector-effect', 'non-scaling-stroke');
      shape.setAttribute('data-role', 'move');
      shape.setAttribute('data-area', a.id);
      svg.appendChild(shape);

      var badge = el('span', {
        'class': 'badge' + (selected ? ' selected' : ''), 'data-role': 'move', 'data-area': a.id,
        style: '--c:' + color + ';left:' + (spots[a.id].x * 100) + '%;top:' + (spots[a.id].y * 100) + '%', text: String(a.n)
      });
      marks.appendChild(badge);
      if (selected) {
        [['nw', a.x, a.y], ['ne', a.x + a.w, a.y], ['sw', a.x, a.y + a.h], ['se', a.x + a.w, a.y + a.h]].forEach(function (c) {
          marks.appendChild(el('span', { 'class': 'handle ' + c[0], 'data-role': c[0], 'data-area': a.id,
            style: '--c:' + color + ';left:' + (c[1] * 100) + '%;top:' + (c[2] * 100) + '%' }));
        });
      }
    });
  }

  // ---------- Number placement ----------
  // Each number goes just outside its outline, in the first spot that is clear of other outlines,
  // other numbers and screen content. "Content" is any pixel that differs from the screen's background
  // color, read from a small copy of the screenshot.

  var inkCache = {};
  function inkMap(s) {
    var c = inkCache[s.id];
    if (c && c.src === s.image) return c.ready ? c : null;
    c = inkCache[s.id] = { src: s.image, ready: false };
    var img = new Image();
    img.onload = function () {
      var scale = Math.min(1, 480 / Math.max(img.naturalWidth, img.naturalHeight));
      var W = Math.max(1, Math.round(img.naturalWidth * scale)), H = Math.max(1, Math.round(img.naturalHeight * scale));
      var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      var ctx = cv.getContext('2d'); ctx.drawImage(img, 0, 0, W, H);
      var d = ctx.getImageData(0, 0, W, H).data;
      // Background = the most common color, in coarse buckets.
      var counts = {}, best = 0, bg = [255, 255, 255];
      for (var i = 0; i < d.length; i += 16) {
        var k = (d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4);
        counts[k] = (counts[k] || 0) + 1;
        if (counts[k] > best) { best = counts[k]; bg = [d[i], d[i + 1], d[i + 2]]; }
      }
      // Summed-area table of "content" pixels, so any rectangle can be checked at once.
      var sum = new Uint32Array((W + 1) * (H + 1));
      for (var y = 0; y < H; y++) {
        var row = 0;
        for (var x = 0; x < W; x++) {
          var o = (y * W + x) * 4;
          var ink = Math.max(Math.abs(d[o] - bg[0]), Math.abs(d[o + 1] - bg[1]), Math.abs(d[o + 2] - bg[2])) > 36 ? 1 : 0;
          row += ink;
          sum[(y + 1) * (W + 1) + x + 1] = sum[y * (W + 1) + x + 1] + row;
        }
      }
      c.W = W; c.H = H; c.sum = sum; c.ready = true;
      if (currentScreenId === s.id) renderCanvas();
    };
    img.src = s.image;
    return null;
  }
  function inkIn(m, b) {
    var x0 = clamp(Math.floor(b.x * m.W), 0, m.W), x1 = clamp(Math.ceil((b.x + b.w) * m.W), 0, m.W);
    var y0 = clamp(Math.floor(b.y * m.H), 0, m.H), y1 = clamp(Math.ceil((b.y + b.h) * m.H), 0, m.H);
    var area = (x1 - x0) * (y1 - y0);
    if (area <= 0) return 0;
    var S = m.sum, w = m.W + 1;
    return (S[y1 * w + x1] - S[y0 * w + x1] - S[y1 * w + x0] + S[y0 * w + x0]) / area;
  }
  function overlaps(p, q) { return p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h; }
  // bw, bh: number size; gx, gy: gap from the outline; all as fractions of the screen.
  function placeNumbers(s, bw, bh, gx, gy) {
    var m = inkMap(s);
    var placed = [], out = {};
    s.areas.forEach(function (a) {
      var spots = [
        { x: a.x + gx * 2.5, y: a.y - bh - gy },              // above, left
        { x: a.x + a.w - bw - gx * 2.5, y: a.y - bh - gy },   // above, right
        { x: a.x - bw - gx, y: a.y },                         // left, top
        { x: a.x + a.w + gx, y: a.y },                        // right, top
        { x: a.x + gx * 2.5, y: a.y + a.h + gy },             // below, left
        { x: a.x + a.w - bw - gx * 2.5, y: a.y + a.h + gy },  // below, right
        { x: a.x - bw - gx, y: a.y + a.h - bh },              // left, bottom
        { x: a.x + a.w + gx, y: a.y + a.h - bh },             // right, bottom
        { x: a.x - bw - gx, y: a.y - bh - gy },               // outside top-left corner
        { x: a.x + a.w + gx, y: a.y - bh - gy },              // outside top-right corner
        { x: a.x - bw - gx, y: a.y + a.h + gy },              // outside bottom-left corner
        { x: a.x + a.w + gx, y: a.y + a.h + gy }              // outside bottom-right corner
      ];
      // When no spot is clear, the number goes where it covers the least.
      var best = null;
      spots.forEach(function (p, i) {
        var b = { x: p.x, y: p.y, w: bw, h: bh };
        if (b.x < 0 || b.y < 0 || b.x + bw > 1 || b.y + bh > 1) return;
        var cost = i * 0.02;
        s.areas.forEach(function (o) { if (overlaps(b, o)) cost += o === a ? 50 : 20; });
        placed.forEach(function (q) { if (overlaps(b, q)) cost += 40; });
        if (m) cost += inkIn(m, b) * 10;
        if (!best || cost < best.cost) best = { cost: cost, x: b.x, y: b.y };
      });
      if (!best) best = { x: clamp(a.x, 0, 1 - bw), y: clamp(a.y - bh, 0, 1 - bh) };
      var spot = { x: best.x, y: best.y, w: bw, h: bh };
      placed.push(spot);
      out[a.id] = spot;
    });
    return out;
  }

  // Size the screenshot in pixels so it keeps its proportions in every browser.
  function fitImage(s) {
    s = s || currentScreen();
    if (!s) return;
    var wrap = $('canvas-wrap');
    var availW = Math.max(160, wrap.clientWidth - 48);
    var availH = Math.max(200, wrap.clientHeight - 48 - $('screen-name-field').offsetHeight - 16);
    var scale = Math.min(1, availW / s.width, availH / s.height);
    var img = $('screen-img');
    img.style.width = Math.round(s.width * scale) + 'px';
    img.style.height = Math.round(s.height * scale) + 'px';
    var canvas = $('canvas');
    canvas.style.width = img.style.width;
    canvas.style.height = img.style.height;
  }

  function renderLegend() {
    var lg = $('legend');
    lg.textContent = '';
    if (!currentScreen()) return;
    LEVELS.slice().reverse().forEach(function (l) {
      lg.appendChild(el('span', null, [el('span', { 'class': 'dot', style: '--c:' + l.color }), l.label]));
    });
  }

  // ---------- Canvas interaction ----------

  function pointFromEvent(e) {
    var s = currentScreen();
    var rect = $('overlay').getBoundingClientRect();
    return {
      x: clamp((e.clientX - rect.left) / rect.width, 0, 1),
      y: clamp((e.clientY - rect.top) / rect.height, 0, 1),
      s: s
    };
  }

  function onPointerDown(e) {
    var s = currentScreen();
    if (!s || e.button !== 0) return;
    var p = pointFromEvent(e);
    var role = e.target.getAttribute('data-role');
    var areaId = e.target.getAttribute('data-area');
    e.preventDefault();
    // take focus off any text box, so Delete and Esc act on the selected area
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    $('overlay').setPointerCapture(e.pointerId);
    if (role && areaId) {
      var a = s.areas.find(function (x) { return x.id === areaId; });
      if (selectedAreaId !== areaId) { selectedAreaId = areaId; renderCanvas(); renderPanels(); }
      drag = { mode: role, area: a, start: p, orig: { x: a.x, y: a.y, w: a.w, h: a.h }, moved: false };
    } else {
      var area = { id: uid('area'), n: s.areas.length + 1, shape: shapeTool, x: p.x, y: p.y, w: 0, h: 0, level: '', standardIds: [], issue: '', reco: '', impact: '', removeText: false, layoutChange: false };
      drag = { mode: 'draw', area: area, start: p, added: false };
    }
  }

  function onPointerMove(e) {
    if (!drag) return;
    var s = currentScreen();
    var p = pointFromEvent(e);
    var a = drag.area;
    var dx = p.x - drag.start.x, dy = p.y - drag.start.y;
    var min = 0.01;
    if (drag.mode === 'draw') {
      if (!drag.added) {
        if (Math.abs(dx) * s.width < 4 && Math.abs(dy) * s.height < 4) return;
        s.areas.push(a);
        drag.added = true;
        selectedAreaId = a.id;
      }
      a.x = Math.min(drag.start.x, p.x); a.y = Math.min(drag.start.y, p.y);
      a.w = Math.abs(dx); a.h = Math.abs(dy);
    } else if (drag.mode === 'move') {
      var o = drag.orig;
      a.x = clamp(o.x + dx, 0, 1 - o.w); a.y = clamp(o.y + dy, 0, 1 - o.h);
    } else {
      var or = drag.orig, left = or.x, top = or.y, right = or.x + or.w, bottom = or.y + or.h;
      if (drag.mode.indexOf('w') >= 0) left = clamp(or.x + dx, 0, right - min);
      if (drag.mode.indexOf('e') >= 0) right = clamp(right + dx, left + min, 1);
      if (drag.mode.indexOf('n') >= 0) top = clamp(or.y + dy, 0, bottom - min);
      if (drag.mode.indexOf('s') >= 0) bottom = clamp(bottom + dy, top + min, 1);
      a.x = left; a.y = top; a.w = right - left; a.h = bottom - top;
    }
    drag.moved = true;
    renderCanvas();
  }

  function onPointerUp() {
    if (!drag) return;
    var wasDraw = drag.mode === 'draw';
    var added = drag.added;
    var moved = drag.moved;
    drag = null;
    if (wasDraw && !added) {
      // a click on empty space clears the selection
      if (selectedAreaId) { selectedAreaId = null; renderCanvas(); renderPanels(); }
      return;
    }
    if (wasDraw) {
      renderList();
      renderPanels();
    }
    if (moved) changed();
  }

  // Add an outline of a set size, centered where a shape button was dropped.
  function dropShape(shape, clientX, clientY) {
    var s = currentScreen();
    if (!s) return;
    var rect = $('overlay').getBoundingClientRect();
    var w = Math.min(0.9, 160 / rect.width), h = Math.min(0.5, (shape === 'ellipse' ? 70 : 56) / rect.height);
    var cx = (clientX - rect.left) / rect.width, cy = (clientY - rect.top) / rect.height;
    var area = { id: uid('area'), n: s.areas.length + 1, shape: shape, x: clamp(cx - w / 2, 0, 1 - w), y: clamp(cy - h / 2, 0, 1 - h), w: w, h: h, level: '', standardIds: [], issue: '', reco: '', impact: '', removeText: false, layoutChange: false };
    s.areas.push(area);
    selectedAreaId = area.id;
    renderAll();
    changed();
  }

  function deleteArea(id) {
    var s = currentScreen();
    if (!s) return;
    s.areas = s.areas.filter(function (a) { return a.id !== id; });
    renumber(s);
    if (selectedAreaId === id) selectedAreaId = null;
    renderAll();
    changed();
  }

  // ---------- Rendering: panels ----------

  // Six compact swatches in one row, worst on the left. Works as a radio group.
  function levelScale(current, onPick, label) {
    var lv = level(current);
    var text = el('span', { 'class': 'scale-label' + (lv ? '' : ' unset'), text: lv ? lv.label : 'Not set' });
    var kind = el('span', { 'class': 'kind' });
    function showKind(id) {
      var k = id ? areaKind({ level: id }) : '';
      kind.textContent = k === 'example' ? 'Example' : k === 'issue' ? 'Issue' : '';
      kind.className = 'kind ' + k;
    }
    showKind(current);
    var track = el('div', { 'class': 'scale-track', role: 'radiogroup', 'aria-label': label || 'Level' });
    LEVELS.slice().reverse().forEach(function (l) {
      var step = el('button', {
        type: 'button', 'class': 'scale-step', role: 'radio', style: '--c:' + l.color,
        'aria-checked': String(current === l.id), 'aria-label': l.label,
        on: {
          click: function () { onPick(current === l.id ? '' : l.id); },
          mouseenter: function () { text.textContent = l.label; text.className = 'scale-label preview'; showKind(l.id); },
          mouseleave: function () { text.textContent = lv ? lv.label : 'Not set'; text.className = 'scale-label' + (lv ? '' : ' unset'); showKind(current); },
          focus: function () { text.textContent = l.label; },
          blur: function () { text.textContent = lv ? lv.label : 'Not set'; }
        }
      });
      track.appendChild(step);
    });
    return el('div', { 'class': 'scale' }, [track, el('span', { 'class': 'scale-text' }, [text, kind])]);
  }

  function textField(label, value, multiline, onInput, extra) {
    var id = uid('f');
    var input = multiline
      ? el('textarea', Object.assign({ id: id, rows: 2, 'class': 'grow' }, extra || {}))
      : el('input', Object.assign({ id: id, type: 'text' }, extra || {}));
    input.value = value || '';
    input.addEventListener('input', function () { onInput(input.value); changed(); });
    return el('div', { 'class': 'field' }, [el('label', { 'for': id, text: label }), input]);
  }

  // CD reco: the exact new copy, or with Layout or architecture change, a description of the change.
  // Remove text on its own needs no reco, so the box is set aside but its text is kept in case it's unchecked.
  function recoField(a, f) {
    var id = uid('f');
    var input = el('textarea', { id: id, rows: 2, 'class': 'grow' });
    input.value = a.reco || '';
    input.addEventListener('input', function () { a.reco = input.value; changed(); });
    function sync() {
      var setAside = a.removeText && !a.layoutChange;
      input.readOnly = setAside;
      input.classList.toggle('set-aside', setAside);
      input.placeholder = a.layoutChange ? 'Describe the change, such as "Move this above the form"' : setAside ? 'Not needed: the old text is removed' : f.hint;
    }
    function box(key, label) {
      var cb = el('input', { type: 'checkbox' });
      cb.checked = !!a[key];
      cb.addEventListener('change', function () { a[key] = cb.checked; sync(); changed(); });
      return el('label', { 'class': 'check' }, [cb, ' ' + label]);
    }
    sync();
    return el('div', { 'class': 'field' }, [
      el('label', { 'for': id, text: f.label }), input,
      el('div', { 'class': 'reco-checks' }, [box('removeText', 'Remove text'), box('layoutChange', 'Layout or architecture change')])
    ]);
  }

  function standardsBrowser(a) {
    var field = el('div', { 'class': 'field std-field' }, [el('span', { 'class': 'label', text: 'Standards' })]);
    if (!project.standards.length) {
      field.appendChild(el('p', { 'class': 'muted' }, ['No standards yet. ', el('button', { type: 'button', text: 'Add your standards', on: { click: openStandards } })]));
      return field;
    }
    var selected = el('div', { 'class': 'std-selected', 'aria-live': 'polite' });
    var filter = el('input', { type: 'search', 'class': 'std-filter', placeholder: 'Search or browse to add', 'aria-label': 'Search standards' });
    var list = el('div', { 'class': 'std-list' });
    var open = renderAreaPanel.openGroups || (renderAreaPanel.openGroups = {});

    function toggle(id, on) {
      if (on && a.standardIds.indexOf(id) < 0) a.standardIds.push(id);
      if (!on) a.standardIds = a.standardIds.filter(function (x) { return x !== id; });
      changed();
      drawSelected();
      drawList();
    }
    function drawSelected() {
      selected.textContent = '';
      if (!a.standardIds.length) { selected.appendChild(el('span', { 'class': 'muted', text: 'None tagged yet. Search or browse below' })); return; }
      a.standardIds.forEach(function (id) {
        var st = standardById(id);
        selected.appendChild(el('div', { 'class': 'tagged-row' }, [
          el('span', null, [st && st.code ? el('span', { 'class': 'std-id', text: st.code + ' ' }) : null, st ? st.name : id]),
          el('button', { type: 'button', 'aria-label': 'Remove ' + standardLabel(id), title: 'Remove', text: '×', on: { click: function () { toggle(id, false); } } })
        ]));
      });
    }
    function drawList() {
      var scroll = list.scrollTop;
      list.textContent = '';
      var q = filter.value.trim().toLowerCase();
      var groups = [];
      var byName = {};
      project.standards.forEach(function (st) {
        if (q && (st.code + ' ' + st.name + ' ' + (st.group || '')).toLowerCase().indexOf(q) < 0) return;
        var g = st.group || 'Standards';
        if (!byName[g]) { byName[g] = []; groups.push(g); }
        byName[g].push(st);
      });
      if (!groups.length) { list.appendChild(el('p', { 'class': 'std-empty', text: 'No standards match.' })); return; }
      groups.forEach(function (g) {
        var items = byName[g];
        var tagged = items.filter(function (st) { return a.standardIds.indexOf(st.id) >= 0; }).length;
        var details = el('details', { 'class': 'std-group' });
        details.open = q ? true : open[g] !== false;
        details.addEventListener('toggle', function () { if (!q) open[g] = details.open; });
        details.appendChild(el('summary', null, [g, el('span', { 'class': 'count', text: tagged ? tagged + ' of ' + items.length + ' tagged' : String(items.length) })]));
        items.forEach(function (st) {
          var cb = el('input', { type: 'checkbox' });
          cb.checked = a.standardIds.indexOf(st.id) >= 0;
          cb.addEventListener('change', function () { toggle(st.id, cb.checked); });
          details.appendChild(el('label', { 'class': 'std-row' }, [cb, el('span', null, [st.code ? el('span', { 'class': 'std-id', text: st.code + ' ' }) : null, st.name])]));
        });
        list.appendChild(details);
      });
      list.scrollTop = scroll;
    }
    filter.addEventListener('input', drawList);
    drawSelected();
    drawList();
    field.appendChild(selected);
    field.appendChild(filter);
    field.appendChild(list);
    return field;
  }

  function renderAreaPanel() {
    var panel = $('area-panel');
    panel.textContent = '';
    var s = currentScreen();
    var a = selectedArea();
    if (!s) return;
    if (!a) {
      panel.appendChild(el('h2', { text: 'Areas' }));
      panel.appendChild(el('p', { 'class': 'muted', text: s.areas.length
        ? 'Select an outlined area to assess it, or outline a new one'
        : 'Drag a shape onto the screen, or draw one, to outline an area' }));
      return;
    }
    var lv = level(a.level);
    var idx = s.areas.indexOf(a);
    function go(step) { var next = s.areas[(idx + step + s.areas.length) % s.areas.length]; selectedAreaId = next.id; renderCanvas(); renderPanels(); }
    var trash = el('button', { type: 'button', 'class': 'icon trash-btn', 'aria-label': 'Delete area ' + a.n, title: 'Delete area', on: { click: function () { deleteArea(a.id); } } });
    trash.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6l1 2h4v2H4V5h4l1-2zm-3 6h12l-1 12H7L6 9zm4 2v8h1.5v-8H10zm3.5 0v8H15v-8h-1.5z"/></svg>';
    panel.appendChild(el('div', { 'class': 'area-head', style: lv ? '--c:' + lv.color : null }, [
      el('h2', null, ['Area ' + a.n, el('span', { 'class': 'of', text: ' of ' + s.areas.length })]),
      el('div', { 'class': 'area-tools' }, [
        el('button', { type: 'button', 'class': 'icon', 'aria-label': 'Previous area', title: 'Previous area  [', text: '‹', on: { click: function () { go(-1); } } }),
        el('button', { type: 'button', 'class': 'icon', 'aria-label': 'Next area', title: 'Next area  ]', text: '›', on: { click: function () { go(1); } } }),
        trash
      ])
    ]));
    var levelField = el('div', { 'class': 'field' }, [el('span', { 'class': 'label', text: 'Level' })]);
    levelField.appendChild(levelScale(a.level, function (v) { a.level = v; renderCanvas(); renderPanels(); renderList(); changed(); }, 'Area level'));
    panel.appendChild(levelField);
    var F = project.fields;
    panel.appendChild(textField(F.issue.label, a.issue, true, function (v) { a.issue = v; }, { 'data-focus': 'true', placeholder: F.issue.hint }));
    panel.appendChild(recoField(a, F.reco));
    panel.appendChild(textField(F.impact.label, a.impact, true, function (v) { a.impact = v; }, { placeholder: F.impact.hint }));
    panel.appendChild(standardsBrowser(a));
    panel.appendChild(el('p', { 'class': 'shortcut' }, [el('kbd', { text: '[' }), el('kbd', { text: ']' }), ' switch area · ', el('kbd', { text: 'Delete' }), ' remove · ', el('kbd', { text: 'Esc' }), ' deselect']));
  }

  function renderPanels() { renderAreaPanel(); }
  function renderAll() {
    $('project-name').value = project.name || '';
    renderList(); renderCanvas(); renderLegend(); renderPanels();
  }

  function removeScreen(s) {
    if (!confirm('Remove "' + (s.title || 'this screen') + '" and its areas from the project?')) return;
    var i = project.screens.indexOf(s);
    project.screens.splice(i, 1);
    if (currentScreenId === s.id) {
      var next = project.screens[i] || project.screens[i - 1];
      currentScreenId = next ? next.id : null;
      selectedAreaId = null;
    }
    renderAll();
    changed();
  }

  // ---------- Standards dialog ----------

  function openStandards() {
    $('standards-text').value = standardsToText(project.standards);
    fillFieldInputs(project.fields);
    $('standards-dialog').showModal();
  }
  function fillFieldInputs(f) {
    ['issue', 'reco', 'impact'].forEach(function (k) { $('field-' + k + '-label').value = f[k].label; $('field-' + k + '-hint').value = f[k].hint; });
  }
  function importStandardFiles(files) {
    files = Array.prototype.slice.call(files || []).sort(function (a, b) { return a.name.localeCompare(b.name, undefined, { numeric: true }); });
    if (!files.length) return;
    Promise.all(files.map(function (f) { return f.text().then(function (t) { return importStandardsText(t, f.name); }); })).then(function (parts) {
      var parsed = parseStandards(parts.filter(Boolean).join('\n\n'));
      var text = standardsToText(parsed);
      var n = parsed.length;
      if (!n) { toast('No standards found in ' + (files.length > 1 ? 'those files' : 'that file') + '.'); return; }
      $('standards-text').value = text;
      toast(n + ' standards imported. Check the list, then Save.');
    });
  }
  function saveStandards() {
    var list = parseStandards($('standards-text').value);
    // keep links for standards that still exist (matched by id)
    var ids = {};
    list.forEach(function (s) { ids[s.id] = true; });
    var dropped = 0;
    project.screens.forEach(function (s) {
      s.areas.forEach(function (a) {
        var before = a.standardIds.length;
        a.standardIds = a.standardIds.filter(function (id) { return ids[id]; });
        dropped += before - a.standardIds.length;
      });
    });
    project.standards = list;
    saveStandardsLocally(list);
    var fields = {};
    ['issue', 'reco', 'impact'].forEach(function (k) { fields[k] = { label: $('field-' + k + '-label').value, hint: $('field-' + k + '-hint').value }; });
    project.fields = normalizeFields(fields);
    try { localStorage.setItem(FIELDS_KEY, JSON.stringify(project.fields)); } catch (e) { /* ignore */ }
    renderPanels();
    changed();
    toast(list.length + ' standards saved' + (dropped ? '. ' + dropped + ' tags to removed standards were cleared.' : ''));
  }

  // ---------- Export: images with outlines ----------

  function renderAnnotatedImage(s, maxWidth) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () {
        var scale = Math.min(1, maxWidth / s.width);
        var W = Math.round(s.width * scale), H = Math.round(s.height * scale);
        var c = document.createElement('canvas');
        c.width = W; c.height = H;
        var ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0, W, H);
        ctx.strokeStyle = '#c8c5be'; ctx.lineWidth = 2; ctx.strokeRect(1, 1, W - 2, H - 2);
        var unit = Math.max(W, H) / 600;
        var rr = Math.max(9, 11 * unit);
        var spots = placeNumbers(s, (2 * rr + 2) / W, (2 * rr + 2) / H, 3 * unit / W, 3 * unit / H);
        s.areas.forEach(function (a) {
          var lv = level(a.level);
          var color = lv ? lv.color : '#0b6c70';
          var x = a.x * W, y = a.y * H, w = a.w * W, h = a.h * H;
          ctx.lineWidth = Math.max(2, 2.5 * unit);
          ctx.strokeStyle = color;
          ctx.beginPath();
          if (a.shape === 'ellipse') ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
          else ctx.rect(x, y, w, h);
          ctx.stroke();
          var r = Math.max(9, 11 * unit);
          var sp = spots[a.id];
          var bx = (sp.x + sp.w / 2) * W, by = (sp.y + sp.h / 2) * H;
          ctx.beginPath();
          ctx.arc(bx, by, r, 0, Math.PI * 2);
          ctx.fillStyle = '#fff'; ctx.fill();
          ctx.lineWidth = Math.max(2, r * 0.22); ctx.strokeStyle = color; ctx.stroke();
          ctx.fillStyle = '#0d2b2f';
          ctx.font = '800 ' + Math.round(r * 1.1) + 'px Mulish, system-ui, sans-serif';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(String(a.n), bx, by + 1);
        });
        resolve({ src: c.toDataURL('image/png'), width: W, height: H });
      };
      img.src = s.image;
    });
  }

  // ---------- Export: Google Docs ----------

  function buildExportHtml() {
    var screens = project.screens;
    return Promise.all(screens.map(function (s) { return renderAnnotatedImage(s, 560); })).then(function (imgs) {
      var imgById = {};
      screens.forEach(function (s, i) { imgById[s.id] = imgs[i]; });
      var html = [];
      var today = new Date().toISOString().slice(0, 10);
      html.push('<h1>' + esc(project.name || 'Review bud export') + '</h1>');
      var every = allAreas();
      html.push('<p>Exported from Review bud on ' + today + '. Grouped by standard, then by summary tier: needs action (blocker, below standards), more improvements (good enough, good), positive examples (great, world-class).</p>');
      var st = summaryTier(every);
      html.push('<p><b>Review summary:</b> ' + esc(st ? st.label : 'Not rated yet') + ' (' + tierCounts(every).map(function (x) { return x.tier.label.toLowerCase() + ' ' + x.n; }).join(', ') + ')</p>');

      function screenBlock(s, areas, thisStd) {
        var out = [];
        out.push('<h3>' + esc(s.title || 'Untitled screen') + '</h3>');
        var im = imgById[s.id];
        out.push('<p><img src="' + im.src + '" width="' + Math.min(im.width, 420) + '" alt="' + esc(s.title) + ' with outlined areas"></p>');
        out.push('<ul>');
        areas.forEach(function (a) {
          var alv = level(a.level);
          var k = areaKind(a);
          var others = a.standardIds.filter(function (id) { return id !== thisStd; }).map(standardLabel);
          var parts = ['<b>Area ' + a.n + (k === 'example' ? ' (example)' : k === 'issue' ? ' (issue)' : '') + ': ' + esc(alv ? alv.label : 'Level not set') + '.</b>'];
          var FL = project.fields;
          if (a.issue) parts.push('<i>' + esc(FL.issue.label) + ':</i> ' + esc(a.issue));
          var reco = recoSummary(a);
          if (reco) parts.push('<i>' + esc(FL.reco.label) + ':</i> ' + reco);
          if (a.impact) parts.push('<i>' + esc(FL.impact.label) + ':</i> ' + esc(a.impact));
          if (others.length) parts.push('<i>Also tagged:</i> ' + esc(others.join('; ')));
          out.push('<li>' + parts.join(' ') + '</li>');
        });
        out.push('</ul>');
        return out.join('');
      }

      // Under each standard: examples first, then issues from blocker down.
      function section(title, stdId, pick) {
        var groups = [['Needs action', 'needs-action'], ['More improvements', 'more-improvements'], ['Positive examples', 'positive'], ['Not rated', 'unrated']];
        var total = 0;
        groups.forEach(function (g) {
          var rows = screens.map(function (s) {
            return { s: s, areas: s.areas.filter(function (a) { var t = tierOf(a.level); return pick(a) && (t ? t.id : 'unrated') === g[1]; }) };
          }).filter(function (r) { return r.areas.length; });
          if (!rows.length) return;
          if (!total) html.push('<h2>' + esc(title) + '</h2>');
          html.push('<p><b>' + g[0] + '</b></p>');
          rows.sort(function (a, b) { return g[1] === 'positive' ? worstRank(a.areas) - worstRank(b.areas) : worstRank(b.areas) - worstRank(a.areas); });
          rows.forEach(function (r) {
            r.areas.sort(function (x, y) { return levelRank(y.level) - levelRank(x.level); });
            html.push(screenBlock(r.s, r.areas, stdId));
          });
          total += rows.length;
        });
        return total;
      }

      var count = 0;
      project.standards.forEach(function (st) {
        count += section(standardLabel(st.id), st.id, function (a) { return a.standardIds.indexOf(st.id) >= 0; });
      });
      count += section('Not linked to a standard', null, function (a) { return !a.standardIds.length; });
      screens.filter(function (s) { return !s.areas.length; }).forEach(function (s) {
        if (!count) html.push('<h2>Screens</h2>');
        html.push(screenBlock(s, [], null));
        count++;
      });
      return { html: html.join('\n'), count: count };
    });
  }

  function openExport() {
    if (!project.screens.length) { toast('Add a screen first.'); return; }
    $('export-status').textContent = 'Preparing…';
    $('export-preview').textContent = '';
    $('export-dialog').showModal();
    buildExportHtml().then(function (res) {
      $('export-preview').innerHTML = res.html; // built from escaped text and generated images only
      $('export-status').textContent = 'Grouped by standard. Copy it, then paste into your standards doc.';
      openExport.html = res.html;
    });
  }

  function copyExport() {
    var html = openExport.html;
    if (!html) return;
    var preview = $('export-preview');
    var plain = preview.innerText;
    if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
      navigator.clipboard.write([new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([plain], { type: 'text/plain' })
      })]).then(function () { toast('Copied. Paste into your Google Doc.'); }, function () { copyBySelection(preview); });
    } else {
      copyBySelection(preview);
    }
  }
  function copyBySelection(node) {
    var range = document.createRange();
    range.selectNodeContents(node);
    var sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    sel.removeAllRanges();
    toast(ok ? 'Copied. Paste into your Google Doc.' : 'Copy was blocked. Select the preview and copy it by hand.');
  }

  // One line for the CD reco in the Google Docs copy.
  function recoSummary(a) {
    var text = (a.removeText && !a.layoutChange) ? '' : (a.reco || '').trim();
    var kinds = [];
    if (a.removeText) kinds.push('remove text');
    if (a.layoutChange) kinds.push('layout or architecture change');
    if (!text && !kinds.length) return '';
    return (text ? '<b>' + esc(text) + '</b>' : '') + (kinds.length ? (text ? ' ' : '') + '(' + kinds.join(', ') + ')' : '');
  }

  // ---------- Export: JSON ----------

  function buildJson() {
    return {
      format: 'review-bud-export',
      version: 1,
      exported: new Date().toISOString(),
      project: project.name || '',
      levels: LEVELS.map(function (l) { return { id: l.id, label: l.label }; }),
      standards: project.standards,
      fields: { issue: project.fields.issue.label, cdReco: project.fields.reco.label, impact: project.fields.impact.label },
      tiers: TIERS.map(function (t) { return { id: t.id, label: t.label, levels: t.levels }; }),
      summary: { label: (summaryTier(allAreas()) || {}).id || null, counts: tierCounts(allAreas()).reduce(function (o, x) { o[x.tier.id] = x.n; return o; }, {}) },
      screens: project.screens.map(function (s) {
        return {
          id: s.id,
          title: s.title,
          image: { width: s.width, height: s.height, note: 'Screenshots are kept in the saved project file, not in this export.' },
          summary: { label: (summaryTier(s.areas) || {}).id || null, counts: tierCounts(s.areas).reduce(function (o, x) { o[x.tier.id] = x.n; return o; }, {}) },
          areas: s.areas.map(function (a) {
            return {
              number: a.n,
              kind: areaKind(a),
              tier: (tierOf(a.level) || {}).id || null,
              shape: a.shape,
              box: { x: +a.x.toFixed(4), y: +a.y.toFixed(4), w: +a.w.toFixed(4), h: +a.h.toFixed(4) },
              level: a.level || null,
              standards: a.standardIds.map(function (id) { var st = standardById(id); return st ? { id: st.id, code: st.code, name: st.name } : { id: id }; }),
              issue: a.issue,
              cdReco: { text: a.reco, removeText: a.removeText, layoutChange: a.layoutChange },
              impact: a.impact
            };
          })
        };
      })
    };
  }

  // ---------- Header menus ----------

  function setupMenus() {
    var menus = Array.prototype.slice.call(document.querySelectorAll('.menu'));
    function items(m) { return Array.prototype.slice.call(m.querySelectorAll('[role="menuitem"]')); }
    function close(m, focusButton) {
      if (m.hidden) return;
      m.hidden = true;
      var b = $(m.getAttribute('aria-labelledby'));
      b.setAttribute('aria-expanded', 'false');
      if (focusButton) b.focus();
    }
    function closeAll() { menus.forEach(function (m) { close(m); }); }
    menus.forEach(function (m) {
      var btn = $(m.getAttribute('aria-labelledby'));
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var open = m.hidden;
        closeAll();
        if (open) { m.hidden = false; btn.setAttribute('aria-expanded', 'true'); items(m)[0].focus(); }
      });
      // Choosing an item closes the menu; the item's own click handler does the work.
      items(m).forEach(function (it) { it.addEventListener('click', function () { close(m); }); });
      m.addEventListener('keydown', function (e) {
        var list = items(m), i = list.indexOf(document.activeElement);
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(m, true); }
        else if (e.key === 'ArrowDown') { e.preventDefault(); list[(i + 1) % list.length].focus(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); list[(i - 1 + list.length) % list.length].focus(); }
        else if (e.key === 'Tab') close(m);
      });
    });
    document.addEventListener('pointerdown', function (e) { if (!e.target.closest('.menu-wrap')) closeAll(); }, true);
    // Save project is one step away in the menu, so it also has a shortcut.
    document.addEventListener('keydown', function (e) {
      if ((e.metaKey || e.ctrlKey) && (e.key === 's' || e.key === 'S')) { e.preventDefault(); $('btn-save').click(); }
    });
  }

  // ---------- Wiring ----------

  function init() {
    setupMenus();
    $('btn-new').addEventListener('click', function () {
      if (project.screens.length && !confirm('Start a new project? Save first if you want to keep this one. Your standards list stays.')) return;
      project = emptyProject();
      currentScreenId = null; selectedAreaId = null;
      renderAll(); changed();
    });
    $('btn-open').addEventListener('click', function () { $('file-open').click(); });
    $('file-open').addEventListener('change', function (e) {
      var f = e.target.files[0];
      e.target.value = '';
      if (!f) return;
      f.text().then(function (txt) {
        try { setProject(JSON.parse(txt)); toast('Opened ' + f.name); }
        catch (err) { toast('Could not open that file. ' + err.message); }
      });
    });
    $('btn-save').addEventListener('click', function () {
      download(slug(project.name) + '.reviewbud.json', JSON.stringify(project), 'application/json');
      toast('Saved to your downloads folder');
    });
    $('btn-json').addEventListener('click', function () {
      if (!project.screens.length) { toast('Add a screen first.'); return; }
      download(slug(project.name) + '.export.json', JSON.stringify(buildJson(), null, 2), 'application/json');
    });
    $('btn-standards').addEventListener('click', openStandards);
    $('btn-standards-save').addEventListener('click', saveStandards);
    $('btn-standards-import').addEventListener('click', function () { $('file-standards').click(); });
    $('file-standards').addEventListener('change', function (e) { importStandardFiles(e.target.files); e.target.value = ''; });
    $('btn-standards-export').addEventListener('click', function () {
      var text = standardsToText(parseStandards($('standards-text').value));
      if (!text) { toast('The list is empty.'); return; }
      download('review-bud-standards.md', text + '\n', 'text/markdown');
    });
    $('btn-fields-reset').addEventListener('click', function () { fillFieldInputs(normalizeFields(null)); });
    $('btn-standards-sample').addEventListener('click', function () {
      $('standards-text').value = standardsToText(window.REVIEW_BUD_DEMO.standards);
    });
    $('btn-copy').addEventListener('click', openExport);
    $('btn-export-copy').addEventListener('click', copyExport);
    $('btn-export-close').addEventListener('click', function () { $('export-dialog').close(); });
    $('btn-export-html').addEventListener('click', function () {
      if (!openExport.html) return;
      download(slug(project.name) + '.export.html', '<!DOCTYPE html><meta charset="utf-8"><title>' + esc(project.name || 'Review bud export') + '</title>' + openExport.html, 'text/html');
    });
    $('btn-add').addEventListener('click', function () { $('file-images').click(); });
    $('btn-empty-add').addEventListener('click', function () { $('file-images').click(); });
    $('file-images').addEventListener('change', function (e) { addImageFiles(e.target.files); e.target.value = ''; });
    $('btn-demo').addEventListener('click', function () {
      setProject(JSON.parse(JSON.stringify(window.REVIEW_BUD_DEMO.project)));
      project.standards = JSON.parse(JSON.stringify(window.REVIEW_BUD_DEMO.standards));
      renderAll(); changed();
      toast('Demo loaded. These screens are public mockups.');
    });
    $('project-name').addEventListener('input', function (e) { project.name = e.target.value; changed(); });

    document.querySelectorAll('.tool').forEach(function (b) {
      b.addEventListener('click', function () {
        shapeTool = b.getAttribute('data-shape');
        document.querySelectorAll('.tool').forEach(function (x) {
          var on = x === b;
          x.classList.toggle('active', on);
          x.setAttribute('aria-pressed', String(on));
        });
      });
    });

    document.querySelectorAll('.tool').forEach(function (b) {
      b.addEventListener('dragstart', function (e) {
        e.dataTransfer.setData('application/x-review-bud-shape', b.getAttribute('data-shape'));
        e.dataTransfer.effectAllowed = 'copy';
      });
    });
    var canvasEl = $('canvas');
    canvasEl.addEventListener('dragover', function (e) {
      if (Array.prototype.indexOf.call(e.dataTransfer.types, 'application/x-review-bud-shape') >= 0) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }
    });
    canvasEl.addEventListener('drop', function (e) {
      var shape = e.dataTransfer.getData('application/x-review-bud-shape');
      if (!shape) return;
      e.preventDefault();
      e.stopPropagation();
      dropShape(shape, e.clientX, e.clientY);
    });

    $('screen-name').addEventListener('input', function (e) {
      var s = currentScreen();
      if (!s) return;
      s.title = e.target.value;
      renderList();
      changed();
    });
    if (window.ResizeObserver) new ResizeObserver(function () { fitImage(); }).observe($('canvas-wrap'));
    else window.addEventListener('resize', function () { fitImage(); });

    var overlay = $('overlay');
    overlay.addEventListener('pointerdown', onPointerDown);
    $('marks').addEventListener('pointerdown', onPointerDown);
    overlay.addEventListener('pointermove', onPointerMove);
    overlay.addEventListener('pointerup', onPointerUp);
    overlay.addEventListener('pointercancel', onPointerUp);

    document.addEventListener('keydown', function (e) {
      var tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || e.target.isContentEditable) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedAreaId) { e.preventDefault(); deleteArea(selectedAreaId); }
      if ((e.key === '[' || e.key === ']') && currentScreen() && currentScreen().areas.length) {
        var sc = currentScreen(), i = sc.areas.findIndex(function (x) { return x.id === selectedAreaId; });
        var n = e.key === ']' ? (i + 1) % sc.areas.length : (i <= 0 ? sc.areas.length - 1 : i - 1);
        selectedAreaId = sc.areas[n].id; renderCanvas(); renderPanels();
      }
      if (e.key === 'Escape' && selectedAreaId) { selectedAreaId = null; renderCanvas(); renderPanels(); }
    });

    // Drag and drop screenshots anywhere
    var depth = 0;
    document.addEventListener('dragenter', function (e) { if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, 'Files') >= 0) { depth++; document.body.classList.add('dragging'); } });
    document.addEventListener('dragleave', function () { depth = Math.max(0, depth - 1); if (!depth) document.body.classList.remove('dragging'); });
    document.addEventListener('dragover', function (e) { e.preventDefault(); });
    document.addEventListener('drop', function (e) {
      e.preventDefault(); depth = 0; document.body.classList.remove('dragging');
      if (e.dataTransfer && e.dataTransfer.files.length) addImageFiles(e.dataTransfer.files);
    });

    dbGet('project').then(function (saved) {
      if (saved && saved.screens) {
        try { setProject(saved); return; } catch (e) { /* fall through */ }
      }
      renderAll();
    }).catch(function () { renderAll(); });
  }

  // expose a little for testing
  window.ReviewBud = { getProject: function () { return project; }, buildJson: buildJson, parseStandards: parseStandards };
  init();
})();
