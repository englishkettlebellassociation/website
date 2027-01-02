/* Find your qualification target: the tool on the Qualify page and the competition entry page.
   The page provides the targets as window.EKA_TARGETS (built from content/qualification-targets.xlsx).
   With window.EKA_FINDER_BY_LIFT = true (the Qualify page) results are grouped by lift, one card each, with the
   federations and categories every target covers. A switch shows the older view by federation.
   A page can add hooks in window.EKAFinderHooks: line(li, row, kb) for each target line, render(details) after each update. */
(function () {
  var D = window.EKA_TARGETS;
  if (!D || !document.getElementById('finder')) return;
  var rows = D.r.map(function (r) {
    var o = {}; D.k.forEach(function (k, i) { o[k] = D.v[k][r[i]]; }); o.t = r[D.k.length]; return o;
  });
  // IKMF coefficients (points = reps x coefficient) for marathon, half marathon and 12-minute snatch
  var COEF = { 8: 1.00, 10: 1.30, 12: 1.63, 14: 1.98, 16: 2.37, 18: 2.77, 20: 3.22, 22: 3.69, 24: 4.20, 26: 4.74, 28: 5.32, 30: 5.95, 32: 6.62, 34: 7.33, 36: 8.10, 38: 8.91, 40: 9.78 };
  var uid = 0;
  var HOOKS = window.EKAFinderHooks || {};
  function $(id) { return document.getElementById(id); }
  var el = { sex: $('fd-sex'), born: $('fd-born'), bw: $('fd-bw'), year: $('fd-year'), student: $('fd-student'), para: $('fd-para'),
             lift: $('fd-lift'), fed: $('fd-fed'), kb: $('fd-kb'), summary: $('finder-summary'), results: $('finder-results') };

  // Competition year: from September, default to next year
  (function () {
    var now = new Date(), y = now.getFullYear(), def = now.getMonth() >= 8 ? y + 1 : y;
    if (HOOKS.year) { y = def = HOOKS.year; }
    (HOOKS.year ? [y] : [y, y + 1, y + 2]).forEach(function (v) { var o = document.createElement('option'); o.value = v; o.textContent = v; el.year.appendChild(o); });
    el.year.value = def;
  })();

  // ---------- lifts ----------
  function family(l) { return l.replace(/, (single switch|multi-switch)$/, ''); }
  function switchOf(l) { var m = l.match(/, (single switch|multi-switch)$/); return m ? m[1] : ''; }
  function minutesOf(l) { var m = l.match(/(\d+)'/); return m ? +m[1] : 0; }
  function liftGroup(fam) {
    if (/biathlon|all-round|pentathlon|chosen/i.test(fam)) return 'Multi-lift and other';
    var m = minutesOf(fam);
    if (m >= 60) return 'Marathon: 60 minutes';
    if (m >= 30) return 'Half marathon: 30 minutes';
    return 'Up to 15 minutes';
  }
  var GROUP_ORDER = ['Up to 15 minutes', 'Half marathon: 30 minutes', 'Marathon: 60 minutes', 'Multi-lift and other'];
  function shortEvent(e) { return e === 'Championship / Cup' ? 'Championship / Cup' : e ? 'Grand Prix / European Games' : ''; }

  // ---------- bodyweight ----------
  function range(w) {
    var m;
    if ((m = w.match(/^Up to (\d+(?:\.\d+)?)kg/))) return { lo: -1, hi: +m[1] };
    if ((m = w.match(/^Over (\d+(?:\.\d+)?)kg/))) return { lo: +m[1], hi: 1e9 };
    if ((m = w.match(/^(\d+(?:\.\d+)?)–(\d+(?:\.\d+)?)kg/))) return { lo: +m[1], hi: +m[2] };
    return { lo: -1, hi: 1e9, any: true };
  }
  function pickCategory(list, bw) {   // list: rows that differ only by bodyweight category
    var any = list.filter(function (r) { return range(r.w).any; });
    if (any.length) return any[0];
    var sorted = list.slice().sort(function (a, b) { return range(a.w).hi - range(b.w).hi; });
    for (var i = 0; i < sorted.length; i++) { if (bw <= range(sorted[i].w).hi) return sorted[i]; }
    return sorted[sorted.length - 1];
  }

  // ---------- age groups ----------
  function ageInfo(f, a) {
    var s = a.toLowerCase(), m;
    if (/para|disabled/.test(s)) return { kind: 'para' };
    if (f === 'WKSF' && /student/.test(s)) return { kind: 'student' };
    if (f === 'IKMF') {
      if ((m = s.match(/(\d+)-(\d+) years/))) return { kind: /^open/.test(s) ? 'adult' : /^veteran/.test(s) ? 'vet' : 'junior', min: +m[1], max: +m[2] };
      if ((m = s.match(/(\d+)\+ years/))) return { kind: 'vet', min: +m[1], max: 200 };
    }
    if (f === 'IUKL') {
      if (/^u16/.test(s)) return { kind: 'junior', min: 0, max: 16 };
      if (/^u18/.test(s)) return { kind: 'junior', min: 17, max: 18 };
      if (/^u23/.test(s)) return { kind: 'u23', min: 19, max: 23 };
      if (/^adult/.test(s)) return { kind: 'adult' };
      if ((m = s.match(/veteran (\d+)-(\d+)/))) return { kind: 'vet', min: +m[1], max: +m[2] };
      if ((m = s.match(/veteran (\d+)\+/))) return { kind: 'vet', min: +m[1], max: 200 };
    }
    if (f === 'WKSF') {
      if ((m = s.match(/^(\d+)-(\d+) years/))) return { kind: +m[1] >= 19 ? 'u23' : 'junior', min: +m[1], max: +m[2] };
      if (/^(amateur|elite|open)/.test(s)) return { kind: 'adult' };
      if ((m = s.match(/master (\d+)-(\d+)/))) return { kind: 'vet', min: +m[1], max: +m[2] };
      if ((m = s.match(/master \+(\d+)/))) return { kind: 'vet', min: +m[1], max: 200 };
    }
    return { kind: 'adult' };
  }
  function eligibility(f, a, age, flags) {
    var g = ageInfo(f, a);
    if (g.kind === 'para') return flags.para ? { tag: 'Para-athlete category', order: 4, cls: 'is-special' } : null;
    if (g.kind === 'student') return flags.student ? { tag: 'Student category', order: 4, cls: 'is-special' } : null;
    if (g.kind === 'vet') {
      if (age >= g.min && age <= g.max) return { tag: 'Your age group', order: 0 };
      if (age > g.max) return { tag: 'Younger age group, open to you', order: 1, cls: 'is-down' };   // veterans can lift down, e.g. to stay on a heavier kettlebell
      return null;
    }
    if (g.kind === 'adult') {
      if (age >= 40) return { tag: 'Open to all ages', order: 2, cls: 'is-open' };
      if (age >= 19) return { tag: 'Your age group', order: 0 };
      if (age >= 14) return { tag: f === 'IUKL' ? 'Lifting up: needs a doctor’s permission and IUKL approval' : 'Lifting up, if the federation allows', order: 3, cls: 'is-up' };
      return null;
    }
    // junior and under-23 groups
    if (age >= g.min && age <= g.max) return { tag: 'Your age group', order: 0 };
    if (age < g.min && age <= 18 && (g.kind === 'junior' || age >= 14)) {
      var tag = 'Lifting up, if the federation allows';
      if (f === 'IUKL') tag = g.kind === 'junior' && age <= 16 ? 'Lifting up: U16 lifters can also enter U18' : 'Lifting up: needs a doctor’s permission and IUKL approval';
      return { tag: tag, order: 3, cls: 'is-up' };
    }
    return null;
  }

  // ---------- state ----------
  function details() {
    var born = parseInt(el.born.value, 10), bw = parseFloat(el.bw.value);
    return {
      sex: el.sex.value, age: born >= 1900 ? +el.year.value - born : null, bw: bw > 0 ? Math.round(bw) : null,
      flags: { student: el.student.checked, para: el.para.checked }
    };
  }
  function complete(d) { return d.sex && d.age !== null && d.age >= 5 && d.age <= 100 && d.bw; }

  function kbMatches(r, kb) {
    if (!kb) return true;
    if (r.b === kb || /chosen/i.test(r.b)) return true;
    if (r.b === '' && r.u === 'points') return /^2x/.test(kb) === /^double/i.test(r.l);   // IKMF points: any kettlebell
    return false;
  }
  function kbNum(kb) { var m = (kb || '').match(/(\d+)kg/); return m ? +m[1] : 0; }

  function eligibleRows(d) {
    var cache = {};
    return rows.filter(function (r) {
      if (HOOKS.filter && !HOOKS.filter(r)) return false;   // e.g. an entry page for one federation's lifts
      if (d.sex && r.s !== d.sex) return false;
      if (d.age === null) return true;
      var key = r.f + '|' + r.a;
      if (!(key in cache)) cache[key] = eligibility(r.f, r.a, d.age, d.flags);
      r._el = cache[key];
      return !!cache[key];
    });
  }

  function fillSelect(sel, opts, anyLabel, grouped) {
    var cur = sel.value;
    sel.innerHTML = '';
    var o0 = document.createElement('option'); o0.value = ''; o0.textContent = anyLabel; sel.appendChild(o0);
    function add(parent, v) { var o = document.createElement('option'); o.value = v; o.textContent = v.replace(/^2x/, '2×'); parent.appendChild(o); }
    if (grouped) {
      GROUP_ORDER.forEach(function (gname) {
        var items = opts.filter(function (v) { return liftGroup(v) === gname; });
        if (!items.length) return;
        var og = document.createElement('optgroup'); og.label = gname;
        items.forEach(function (v) { add(og, v); });
        sel.appendChild(og);
      });
    } else opts.forEach(function (v) { add(sel, v); });
    sel.value = opts.indexOf(cur) >= 0 ? cur : '';
  }
  function uniq(list, fn) { var seen = {}, out = []; list.forEach(function (r) { var v = fn(r); if (v && !seen[v]) { seen[v] = 1; out.push(v); } }); return out; }
  function liftSort(a, b) { return minutesOf(a) - minutesOf(b) || a.localeCompare(b); }
  function kbSort(a, b) { var da = /^2x/.test(a), db = /^2x/.test(b); return da - db || kbNum(a) - kbNum(b); }

  function refreshFilters(base) {
    var lift = el.lift.value, fed = el.fed.value, kb = el.kb.value;
    var forLift = base.filter(function (r) { return (!fed || r.f === fed) && kbMatches(r, kb); });
    var forFed = base.filter(function (r) { return (!lift || family(r.l) === lift) && kbMatches(r, kb); });
    var forKb = base.filter(function (r) { return (!lift || family(r.l) === lift) && (!fed || r.f === fed); });
    fillSelect(el.lift, uniq(forLift, function (r) { return /chosen/i.test(r.l) ? '' : family(r.l); }).sort(liftSort), 'Any lift', true);
    fillSelect(el.fed, uniq(forFed, function (r) { return r.f; }).sort(), 'Any federation');
    var kbs = uniq(forKb, function (r) { return /\d/.test(r.b) ? r.b : ''; });
    // IKMF points targets work with any kettlebell in 2kg steps (magnetic discs make the in-between weights), in pairs
    // for double lifts. IUKL and WKSF, and IKMF lifts with a set kettlebell, only list the weights in the targets.
    var anySingle = forKb.some(function (r) { return r.b === '' && r.u === 'points' && !/^double/i.test(r.l); });
    var anyDouble = forKb.some(function (r) { return r.b === '' && r.u === 'points' && /^double/i.test(r.l); });
    Object.keys(COEF).map(Number).forEach(function (k) {
      if (anySingle && kbs.indexOf(k + 'kg') < 0) kbs.push(k + 'kg');
      if (anyDouble && k <= 32 && kbs.indexOf('2x' + k + 'kg') < 0) kbs.push('2x' + k + 'kg');
    });
    fillSelect(el.kb, kbs.sort(kbSort), 'Any kettlebell');
  }

  // ---------- rendering ----------
  // Competition kettlebell colours. 2kg steps take the colour of the next 4kg bell up, with black stripes (site.css)
  var KB_COLOUR = { 8: 'pink', 12: 'blue', 16: 'yellow', 20: 'purple', 24: 'green', 28: 'orange', 32: 'red', 36: 'grey', 40: 'white', 44: 'silver', 48: 'gold' };
  function kbColour(k) { return k % 4 === 2 ? KB_COLOUR[k + 2] : KB_COLOUR[k]; }
  function kbChip(b) {
    var span = document.createElement('span'), k = kbNum(b);
    var c = kbColour(k);
    span.className = 'kb-chip' + (c ? ' kb-' + k : '');
    span.textContent = b.replace(/^2x/, '2 × ');
    if (c) span.title = c.charAt(0).toUpperCase() + c.slice(1) + ' competition kettlebell' + (k % 4 === 2 ? ' with black stripes' : '');
    return span;
  }
  function fmtMin(t) { return String(t).replace(/\.5$/, '½'); }
  function cap1(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function liftLine(r, kb) {
    var li = document.createElement('li'); li.className = 'tl';
    var warnLine = null;
    var main = document.createElement('div'); main.className = 'tl-main';
    var name = document.createElement('span'); name.className = 'tl-lift'; name.textContent = family(r.l);
    var meta = document.createElement('span'); meta.className = 'tl-meta';
    meta.textContent = [cap1(switchOf(r.l)), shortEvent(r.e), r.w].filter(Boolean).join(' · ');
    main.appendChild(name); main.appendChild(meta);
    var tgt = document.createElement('div'); tgt.className = 'tl-target';
    var timed = r.u === 'minutes', pts = r.u === 'points', bi = /biathlon/i.test(r.l) && !timed;   // biathlon targets are a points score
    if (r.t === null || r.t === undefined) {
      tgt.innerHTML = '<span class="tl-text">Agreed individually</span>';
      if (HOOKS.text && HOOKS.text(r)) { tgt.firstChild.textContent = HOOKS.text(r); li.classList.add('tl-long'); }
    } else {
      tgt.innerHTML = '<span class="tl-num"></span> <span class="tl-unit"></span>';
      tgt.querySelector('.tl-num').textContent = timed ? fmtMin(r.t) : r.t;
      tgt.querySelector('.tl-unit').textContent = timed ? (r.t === 1 ? 'minute' : 'minutes') : (pts || bi) ? 'points' : 'reps';
      var k = kbNum(kb);
      if (pts && r.b === '' && !/pentathlon/i.test(r.l)) {
        // Sense check: IKMF caps the reps that count in half marathon and marathon sets,
        // so a light kettlebell may not be able to reach the points target at all.
        var cap = repCap(r.l), lightest = null;
        Object.keys(COEF).map(Number).sort(function (x, y) { return x - y; }).some(function (kg) {
          if (!cap || Math.ceil(r.t / COEF[kg]) <= cap.max) { lightest = kg; return true; } return false;
        });
        var sub = document.createElement('span'); sub.className = 'tl-sub';
        if (k && COEF[k]) {
          var reps = Math.ceil(r.t / COEF[k]);
          if (cap && reps > cap.max) {
            li.classList.add('is-impossible');
            sub.classList.add('is-over');
            sub.appendChild(document.createTextNode('Above max pace on ')); sub.appendChild(kbChip(kb));
            warnLine = document.createElement('p'); warnLine.className = 'tl-warn';
            warnLine.appendChild(document.createTextNode('On ' + kb.replace(/^2x/, '2 × ') + ' you’d need ' + reps + ' reps, which forces you above IKMF’s maximum pace of ' + cap.rpm + ' a minute (' + cap.max + ' reps in ' + cap.mins + ' minutes). Reps above the maximum don’t count. ' +
              (lightest ? 'Use ' : 'No kettlebell weight reaches this target.')));
            if (lightest) { warnLine.appendChild(kbChip(lightest + 'kg')); warnLine.appendChild(document.createTextNode(' or heavier.')); }
          } else {
            sub.appendChild(document.createTextNode(reps + ' reps on ')); sub.appendChild(kbChip(kb));
          }
        } else if (cap && lightest && lightest > 8) {
          sub.appendChild(document.createTextNode('Needs ')); sub.appendChild(kbChip(lightest + 'kg')); sub.appendChild(document.createTextNode(' or heavier'));
        }
        if (sub.childNodes.length) tgt.appendChild(sub);
      }
    }
    var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'tl-info';
    var pid = 'tl-panel-' + (++uid);
    btn.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-controls', pid);
    btn.innerHTML = '<span aria-hidden="true">i</span><span class="sr-only"></span>';
    btn.querySelector('.sr-only').textContent = 'How this target is set: ' + family(r.l);
    var panel = document.createElement('div'); panel.className = 'tl-panel'; panel.id = pid; panel.hidden = true;
    var built = false;
    btn.addEventListener('click', function () {
      var open = btn.getAttribute('aria-expanded') !== 'true';
      btn.setAttribute('aria-expanded', String(open)); panel.hidden = !open;
      if (open && !built) { buildPanel(panel, r, kb); built = true; }
    });
    li.appendChild(main); li.appendChild(tgt); li.appendChild(btn);
    if (HOOKS.line) HOOKS.line(li, r, kb);
    if (warnLine) li.appendChild(warnLine);
    li.appendChild(panel);
    return li;
  }
  function buildPanel(box, r, kb) {
    var timed = r.u === 'minutes';
    if (timed) addNote(box, /biathlon/i.test(r.l)
      ? 'Lift safely and with control for ' + fmtMin(r.t) + ' minutes of each lift. There is no rep target.'
      : 'Lift safely and with control for ' + fmtMin(r.t) + ' minutes, half the competition set. There is no rep target.');
    var basis = timed ? (r.n || '').replace(/^Controlled lifting for half the competition set duration[^.]*\.?\s*/, '') : r.n;
    if (basis) addNote(box, basis);
    if (switchOf(r.l) === 'single switch') addNote(box, 'Single switch: one hand change in the set, which is harder than multi-switch, so targets are lower.');
    if (/biathlon/i.test(r.l) && !timed && !/point/i.test(r.n || '')) addNote(box, 'Biathlon is scored in points: 1 point for each jerk rep (with two kettlebells) and half a point for each snatch rep.');
    if (r.u === 'points' && !/pentathlon/i.test(r.l)) box.appendChild(pointsHelper(r.t, kb || r.b, r.l));
    if (/pentathlon/i.test(r.l) && r.u === 'points') box.appendChild(pentaHelper(r.t, r.l, r.s));
  }

  // ---------- results by lift (Qualify page) ----------
  var BY_LIFT = !!window.EKA_FINDER_BY_LIFT, view = 'lift';
  function make(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; }
  function anyBell(r) { return r.b === '' && r.u === 'points' && !/pentathlon/i.test(r.l); }
  function isPro(r) {   // the open / professional divisions
    if (r.f === 'IKMF') return ageInfo(r.f, r.a).kind === 'adult';
    return /^(elite|open)|^adult\/open pro/i.test(r.a) || (/^adult\/open$/i.test(r.a) && kbNum(r.b) === (r.s === 'Male' ? 32 : 24));
  }
  function tierOf(r, age) {
    if (isPro(r)) return age >= 19 ? 'pro' : 'more';
    return r._el.order === 0 || r._el.order === 4 ? 'own' : 'more';
  }
  function catName(r) {
    return r.a.replace(/\s*\(\d+(?:\/\d+)?kg\)$/, '').replace(/ : .*$/, '').replace(/ division$/i, '').replace(/(\d)-(\d)/g, '$1–$2').replace(/^Elite$/, 'Open / Elite');
  }
  function onBell(r, bell) {   // reps an IKMF points target needs on a kettlebell, or null if IKMF's maximum pace rules it out
    var c = COEF[kbNum(bell)]; if (!c) return null;
    var n = Math.ceil(r.t / c - 1e-9), cap = repCap(r.l);
    return cap && n > cap.max ? null : n;
  }
  function unitOf(r) { return r.u === 'minutes' ? (r.t === 1 ? 'minute' : 'minutes') : (r.u === 'points' || /biathlon/i.test(r.l)) ? 'points' : 'reps'; }
  function buildBlocks(items, kb) {
    var blocks = [], byKey = {};
    function block(l, bell, unit) {
      var k = l + '|' + bell + '|' + unit;
      if (!byKey[k]) { byKey[k] = { l: l, bell: bell, unit: unit, rows: [] }; blocks.push(byKey[k]); }
      return byKey[k];
    }
    items.forEach(function (r) { if (!anyBell(r)) block(r.l, r.b, r.t === null || r.t === undefined ? '' : unitOf(r)).rows.push({ r: r, v: r.t }); });
    items.filter(anyBell).forEach(function (r) {
      var placed = false;   // IKMF points: join the rep targets for the same lift, converted to that kettlebell
      blocks.forEach(function (b) {
        if (b.l !== r.l || b.unit !== 'reps' || !kbNum(b.bell)) return;
        b.rows.push({ r: r, v: onBell(r, b.bell), conv: true }); placed = true;
      });
      if (!placed) {
        var n = kb ? onBell(r, kb) : null;
        block(r.l, kb || '', kb && n !== null ? 'reps' : 'points').rows.push(kb && n !== null ? { r: r, v: n, conv: true } : { r: r, v: r.t });
      }
    });
    blocks.sort(function (x, y) { return x.l.localeCompare(y.l) || kbNum(y.bell) - kbNum(x.bell); });
    return blocks;
  }
  function blockNode(b, label) {
    var box = make('div', 'bl-block'), top = make('div', 'bl-top'), left = make('div', 'bl-what'), right = make('div', 'bl-target');
    if (label) left.appendChild(make('span', 'bl-label', label));
    var how = make('span', 'bl-how');
    if (kbNum(b.bell)) { how.appendChild(kbChip(b.bell)); }
    else if (b.unit === 'points') how.appendChild(document.createTextNode(/pentathlon/i.test(b.l) ? 'Your choice of kettlebells' : 'Any kettlebell'));
    if (switchOf(b.l)) how.appendChild(document.createTextNode((how.childNodes.length ? ' · ' : '') + cap1(switchOf(b.l))));
    left.appendChild(how);
    var vals = b.rows.filter(function (x) { return x.v !== null && x.v !== undefined; }).map(function (x) { return x.v; });
    var max = Math.max.apply(null, vals), min = Math.min.apply(null, vals), same = max === min;
    var close = max - min <= Math.max(2, max * 0.03);   // near enough to show as one number; otherwise show the range
    var show = function (v) { return b.unit === 'minutes' ? fmtMin(v) : v; };
    if (!vals.length) right.appendChild(make('span', 'tl-text', 'Agreed individually'));
    else {
      right.appendChild(make('span', 'tl-num', close ? show(max) : show(min) + '–' + show(max)));
      right.appendChild(document.createTextNode(' ')); right.appendChild(make('span', 'tl-unit', b.unit));
      if (vals.length > 1) right.appendChild(make('span', 'tl-sub', same ? 'same for ' + (vals.length === 2 ? 'both' : 'all ' + vals.length) : close ? 'reaches ' + (vals.length === 2 ? 'both' : 'all ' + vals.length) : 'depends on category'));
      else if (b.rows[0].conv) right.appendChild(make('span', 'tl-sub', b.rows[0].r.t + ' points'));
      else if (b.unit === 'points' && !b.bell) {
        var cap = repCap(b.l), light = cap && Object.keys(COEF).map(Number).sort(function (x, y) { return x - y; }).filter(function (kg) { return Math.ceil(max / COEF[kg]) <= cap.max; })[0];
        if (light > 8) { var s = make('span', 'tl-sub', 'Needs '); s.appendChild(kbChip(light + 'kg')); s.appendChild(document.createTextNode(' or heavier')); right.appendChild(s); }
      }
    }
    top.appendChild(left); top.appendChild(right); box.appendChild(top);
    var ul = make('ul', 'bl-cats');
    b.rows.sort(function (x, y) { return x.r._el.order - y.r._el.order || x.r.f.localeCompare(y.r.f); }).forEach(function (x) {
      var r = x.r, li = make('li', 'bl-cat'), txt = make('div', 'bl-cat-text');
      txt.appendChild(make('span', 'bl-fed bl-' + r.f.toLowerCase(), r.f)); txt.appendChild(document.createTextNode(' '));
      txt.appendChild(make('strong', '', catName(r)));
      var bits = [r.w, shortEvent(r.e)];
      if (r._el.order === 3 || r._el.order === 4) bits.push(r._el.tag);
      if (anyBell(r) && b.bell) bits.push('any kettlebell, by points');
      txt.appendChild(make('span', 'bl-cat-meta', bits.filter(Boolean).join(' · ')));
      var val = make('span', 'bl-cat-val');
      if (x.v === null && x.conv) { val.textContent = r.t + ' points'; txt.appendChild(make('span', 'bl-cat-warn', 'Too many reps on ' + b.bell + ' for IKMF’s maximum pace: use a heavier kettlebell')); }
      else if (x.v !== null && x.v !== undefined && b.rows.length > 1) {   // a single category: the large number already says it
        val.textContent = (b.unit === 'minutes' ? fmtMin(x.v) : x.v) + ' ' + b.unit;
        if (x.conv) val.appendChild(make('span', 'tl-sub', r.t + ' points'));
      }
      var btn = make('button', 'tl-info bl-info'), pid = 'tl-panel-' + (++uid), panel = make('div', 'tl-panel'), built = false;
      btn.type = 'button'; btn.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-controls', pid);
      btn.innerHTML = '<span aria-hidden="true">i</span>'; btn.appendChild(make('span', 'sr-only', 'How this target is set: ' + r.f + ' ' + catName(r) + ', ' + family(r.l)));
      panel.id = pid; panel.hidden = true;
      btn.addEventListener('click', function () {
        var open = btn.getAttribute('aria-expanded') !== 'true';
        btn.setAttribute('aria-expanded', String(open)); panel.hidden = !open;
        if (open && !built) { buildPanel(panel, r, b.bell); built = true; }
      });
      li.setAttribute('data-target', r.f + '|' + r.a + '|' + r.l + '|' + r.e + '|' + r.b + '|' + r.t);
      li.appendChild(txt); li.appendChild(val); li.appendChild(btn); li.appendChild(panel); ul.appendChild(li);
    });
    box.appendChild(ul);
    return box;
  }
  function ownLabel(b, age) {
    if (age < 19 && b.rows.every(function (x) { return x.r._el.order === 0; })) return 'Your age group';
    var names = { adult: 'Amateur', u23: 'Under 23', vet: 'Veteran', junior: 'Junior', student: 'Student', para: 'Para-athlete' }, out = [];
    b.rows.forEach(function (x) { var n = names[ageInfo(x.r.f, x.r.a).kind]; if (out.indexOf(n) < 0) out.push(n); });
    return age >= 40 && out.length === 1 && out[0] === 'Veteran' ? 'Your age group' : out.join(' / ');
  }
  function renderByLift(picked, d, kb, lift, fed) {
    var lifts = {}, names = [];
    picked.forEach(function (r) { var k = family(r.l); if (!lifts[k]) { lifts[k] = { own: [], pro: [], more: [] }; names.push(k); } lifts[k][tierOf(r, d.age)].push(r); });
    if (!names.length) { el.summary.textContent = 'Nothing matches. Try “Any” for one of the lift options.'; return; }
    el.summary.textContent = names.length + (names.length === 1 ? ' lift' : ' lifts') + ' for a ' + d.age + '-year-old ' + d.sex.toLowerCase() + ' lifter at ' + d.bw + 'kg in ' + el.year.value +
      (fed ? ', ' + fed + ' only' : '') + '.' + (!lift ? ' Choose a lift to narrow this down.' : '');
    GROUP_ORDER.forEach(function (g) {
      var inGroup = names.filter(function (n) { return liftGroup(n) === g; }).sort(liftSort);
      if (!inGroup.length) return;
      var sec = make('section', 'finder-fed'); sec.appendChild(make('h3', '', g));
      var grid = make('div', 'finder-cards bl-cards');
      inGroup.forEach(function (n) {
        var L = lifts[n], card = make('article', 'finder-card bl-card'), head = make('header'); head.appendChild(make('h4', '', n)); card.appendChild(head);
        var own = buildBlocks(L.own, kb), pro = buildBlocks(L.pro, kb), more = buildBlocks(L.more, kb);
        own.forEach(function (b) { card.appendChild(blockNode(b, ownLabel(b, d.age))); });
        pro.forEach(function (b) { card.appendChild(blockNode(b, 'Open / Pro')); });
        if (more.length) {
          var det = make('details', 'bl-more'), c = L.more.length;
          det.appendChild(make('summary', '', (d.age < 19 ? 'Lifting up an age group' : d.age >= 40 ? 'Younger and amateur categories' : 'Other categories') + ' (' + c + ')'));
          more.forEach(function (b) { det.appendChild(blockNode(b, '')); });
          if (!own.length && !pro.length) det.open = true;
          card.appendChild(det);
        }
        grid.appendChild(card);
      });
      sec.appendChild(grid); el.results.appendChild(sec);
    });
  }
  function addViewSwitch() {
    var bar = make('div', 'bl-switch'); bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Group targets by');
    bar.appendChild(make('span', '', 'Group by'));
    [['lift', 'Lift'], ['fed', 'Federation']].forEach(function (o) {
      var b = make('button', view === o[0] ? 'is-on' : '', o[1]); b.type = 'button'; b.setAttribute('aria-pressed', String(view === o[0]));
      b.addEventListener('click', function () {
        view = o[0];
        bar.querySelectorAll('button').forEach(function (x) { var on = x === b; x.classList.toggle('is-on', on); x.setAttribute('aria-pressed', String(on)); });
        render();
      });
      bar.appendChild(b);
    });
    el.summary.parentNode.insertBefore(bar, el.summary);
  }
  if (BY_LIFT) addViewSwitch();

  function render() {
    var d = details();
    el.results.innerHTML = '';
    var ready = complete(d);
    var base = eligibleRows(ready ? d : { sex: d.sex, age: null });
    refreshFilters(base);
    if (!ready) {
      el.summary.textContent = 'Enter your sex, year of birth and bodyweight to see the categories you can enter.';
      return;
    }
    var lift = el.lift.value, fed = el.fed.value, kb = el.kb.value;
    var list = base.filter(function (r) { return (!lift || family(r.l) === lift || /chosen/i.test(r.l)) && (!fed || r.f === fed) && kbMatches(r, kb); });
    // one bodyweight category per federation / age group / lift / event / kettlebell
    var byLift = {}, order = [];
    list.forEach(function (r) {
      var k = [r.f, r.a, r.l, r.e, r.b].join('|');
      if (!byLift[k]) { byLift[k] = []; order.push(k); }
      byLift[k].push(r);
    });
    var picked = order.map(function (k) { return pickCategory(byLift[k], d.bw); });
    if (BY_LIFT && view === 'lift') { renderByLift(picked, d, kb, lift, fed); return; }
    // cards: federation / age group / kettlebell
    var cards = {}, cardOrder = [];
    picked.forEach(function (r) {
      var k = [r.f, r.a, r.b].join('|');
      if (!cards[k]) { cards[k] = { f: r.f, a: r.a, b: r.b, el: r._el, items: [] }; cardOrder.push(k); }
      cards[k].items.push(r);
    });
    var n = cardOrder.length;
    if (!n) { el.summary.textContent = 'Nothing matches. Try “Any” for one of the lift options.'; return; }
    el.summary.textContent = n + (n === 1 ? ' category' : ' categories') + (lift ? ' for ' + lift : '') +
      ' for a ' + d.age + '-year-old ' + d.sex.toLowerCase() + ' lifter at ' + d.bw + 'kg in ' + el.year.value + '.' +
      (!lift && !fed ? ' Choose a lift or federation to narrow this down.' : '');
    ['IKMF', 'IUKL', 'WKSF'].forEach(function (f) {
      var fc = cardOrder.map(function (k) { return cards[k]; }).filter(function (c) { return c.f === f; });
      if (!fc.length) return;
      function firstNum(a) { var m = a.match(/(\d+)[-+–]/); return m ? +m[1] : 0; }
      fc.sort(function (x, y) { return x.el.order - y.el.order || firstNum(y.a) - firstNum(x.a) || kbNum(y.b) - kbNum(x.b); });   // nearest younger age group first
      var sec = document.createElement('section'); sec.className = 'finder-fed';
      var h = document.createElement('h3'); h.textContent = f; sec.appendChild(h);
      var grid = document.createElement('div'); grid.className = 'finder-cards';
      fc.forEach(function (c) {
        var card = document.createElement('article'); card.className = 'finder-card';
        var head = document.createElement('header');
        var h4 = document.createElement('h4'); h4.textContent = c.a.replace(/\s*\(\d+(?:\/\d+)?kg\)$/, '').replace(' : ', ', ').replace(/(\d)-(\d)/g, '$1–$2');
        var meta = document.createElement('p'); meta.className = 'finder-card-meta';
        if (c.b === '') meta.textContent = 'Any kettlebell, points target';
        else if (/kg$/.test(c.b)) { meta.appendChild(kbChip(c.b)); meta.appendChild(document.createTextNode(/^2x/.test(c.b) ? ' kettlebells' : ' kettlebell')); }
        else meta.textContent = c.b;
        var tag = document.createElement('p'); tag.className = 'finder-tag' + (c.el.cls ? ' ' + c.el.cls : '');
        tag.textContent = c.el.tag;
        head.appendChild(h4); head.appendChild(meta); head.appendChild(tag);
        card.appendChild(head);
        var ul = document.createElement('ul'); ul.className = 'tl-list';
        c.items.sort(function (x, y) { return (x.e || '').localeCompare(y.e || '') || minutesOf(x.l) - minutesOf(y.l) || x.l.localeCompare(y.l); })
          .forEach(function (r) { ul.appendChild(liftLine(r, kb)); });
        card.appendChild(ul); grid.appendChild(card);
      });
      sec.appendChild(grid); el.results.appendChild(sec);
    });
    var bad = el.results.querySelectorAll('.tl.is-impossible').length;
    if (bad) el.summary.textContent += ' ' + (bad === 1 ? 'One target' : bad + ' targets') + ' would force you above IKMF’s maximum pace on ' + kb.replace(/^2x/, '2 × ') + ': see the red notes.';
  }

  ['sex', 'born', 'bw', 'year', 'student', 'para', 'lift', 'fed', 'kb'].forEach(function (k) {
    el[k].addEventListener(el[k].tagName === 'INPUT' && el[k].type !== 'checkbox' ? 'input' : 'change', function () { update(); });
  });

  function addNote(box, text) { var p = document.createElement('p'); p.className = 'target-note'; p.textContent = text; box.appendChild(p); }

  // IKMF maximum average pace for half marathon (30') and marathon (60') single-kettlebell lifts.
  // Reps above the cap are annulled, so a lighter kettlebell that needs more reps than this can't reach the target.
  function repCap(lift) {
    var m = lift.match(/(30|60)'/);
    if (!m || /double/i.test(lift)) return null;
    var mins = +m[1], rpm = null;
    if (/half snatch/i.test(lift)) rpm = 18;
    else if (/long cycle/i.test(lift)) rpm = 13;
    else if (/jerk/i.test(lift)) rpm = 20;
    else if (/snatch/i.test(lift)) rpm = 20;
    return rpm ? { max: rpm * mins, rpm: rpm, mins: mins } : null;
  }

  function pointsHelper(points, bell, lift) {
    var cap = repCap(lift);
    var kgs = Object.keys(COEF).map(Number).sort(function (a, b) { return a - b; });
    var need = {}; kgs.forEach(function (kg) { need[kg] = Math.ceil(points / COEF[kg]); });
    var ok = kgs.filter(function (kg) { return !cap || need[kg] <= cap.max; });
    var lightest = ok[0];

    var d = document.createElement('div'); d.className = 'target-reps';
    var lab = document.createElement('label'); var bid = 'bell-' + (++uid); lab.htmlFor = bid; lab.textContent = 'Reps needed with a';
    var sel = document.createElement('select'); sel.id = bid;
    kgs.forEach(function (kg) { var o = document.createElement('option'); o.value = kg; o.textContent = kg + 'kg kettlebell'; sel.appendChild(o); });
    var preset = parseInt((bell.match(/(\d+)kg/) || [0, 0])[1], 10);
    sel.value = String(COEF[preset] ? Math.max(preset, lightest || preset) : (lightest && lightest > 24 ? lightest : 24));
    var out = document.createElement('strong');
    var warn = document.createElement('p'); warn.className = 'target-warn'; warn.setAttribute('role', 'status');
    function calc() {
      var kg = +sel.value, n = need[kg];
      out.textContent = n + ' reps';
      if (cap && n > cap.max) {
        warn.textContent = 'Not possible: the most reps that count in ' + cap.mins + ' minutes is ' + cap.max + ' (' + cap.rpm + ' a minute). ' +
          (lightest ? 'Choose ' + lightest + 'kg or heavier.' : 'No kettlebell weight reaches this target within the limit.');
        warn.hidden = false; out.classList.add('is-over');
      } else {
        warn.hidden = true; out.classList.remove('is-over');
        if (cap) { warn.textContent = ''; }
      }
    }
    sel.addEventListener('change', calc); calc();
    d.appendChild(lab); d.appendChild(sel); d.appendChild(document.createTextNode(': ')); d.appendChild(out); d.appendChild(warn);

    var info = document.createElement('p'); info.className = 'target-note';
    info.textContent = cap
      ? 'Maximum pace for this lift: ' + cap.rpm + ' reps a minute, so no more than ' + cap.max + ' reps count in ' + cap.mins + ' minutes. ' + (lightest ? 'Lightest kettlebell that can reach the target: ' + lightest + 'kg.' : '')
      : 'IKMF scores are reps × the coefficient for your kettlebell.';
    d.appendChild(info);

    // Every weight at a glance
    var det = document.createElement('details'); det.className = 'target-table';
    var sum = document.createElement('summary'); sum.textContent = 'Show reps for every kettlebell weight'; det.appendChild(sum);
    var tbl = document.createElement('table');
    tbl.innerHTML = '<thead><tr><th scope="col">Kettlebell</th><th scope="col">Reps needed</th></tr></thead>';
    var tb = document.createElement('tbody');
    kgs.forEach(function (kg) {
      var tr = document.createElement('tr'); var over = cap && need[kg] > cap.max;
      if (over) tr.className = 'is-over';
      tr.innerHTML = '<td>' + kg + 'kg</td><td>' + need[kg] + (over ? ' <span>over the ' + cap.max + ' limit</span>' : '') + '</td>';
      tb.appendChild(tr);
    });
    tbl.appendChild(tb); det.appendChild(tbl); d.appendChild(det);

    var p2 = document.createElement('p'); p2.className = 'target-note';
    p2.textContent = 'With two kettlebells, use the weight of one. 2kg magnetic discs can make in-between weights.';
    d.appendChild(p2);
    return d;
  }

  // IKMF pentathlon: points per rep = kettlebell weight / 8 (weight of one kettlebell for the double pentathlon).
  // Each lift has a maximum rep count; reps above it score nothing.
  function pentaHelper(target, lift, sex) {
    var double = /double/i.test(lift);
    var lifts = double
      ? [['Clean', 42], ['Long cycle press', 30], ['Jerk', 36], ['Half snatch', 30], ['Strict push press', 36]]
      : [['Clean', 120], ['Long cycle press', 60], ['Jerk', 120], ['Half snatch', 108], ['Strict push press', 120]];
    var mins = double ? 3 : 6;
    var weights = []; for (var kg = 4; kg <= 48; kg += 2) weights.push(kg);   // 48kg is the heaviest IKMF kettlebell
    // Starting plan based on real results (kettlebellrecords.org England and international pentathlon tables):
    // the clean is usually lifted about a third heavier than the average weight, the other four a little lighter.
    var WEIGHT_RATIO = [1.33, 0.92, 0.96, 0.88, 0.88];

    var d = document.createElement('div'); d.className = 'target-reps penta';
    var intro = document.createElement('p'); intro.className = 'target-note';
    intro.textContent = 'Plan your pentathlon: choose a kettlebell and reps for each lift' + (double ? ' (the weight of one of the pair)' : '') +
      '. Each rep scores the kettlebell weight ÷ 8, so a ' + (double ? '2 × 24kg' : '24kg') + ' rep is worth 3 points. Each lift lasts ' + mins + ' minutes. The starting plan below assumes maximum reps on the first four lifts, with any shortfall on the strict push press, and kettlebells split the way lifters usually do in competition (a heavier clean, the other four similar). Adjust it to suit you.';
    d.appendChild(intro);

    var tbl = document.createElement('table'); tbl.className = 'penta-table';
    tbl.innerHTML = '<thead><tr><th scope="col">Lift</th><th scope="col">Kettlebell (kg)</th><th scope="col">Reps</th><th scope="col">Points</th></tr></thead>';
    var tb = document.createElement('tbody'); tbl.appendChild(tb);
    var rowsEls = lifts.map(function (L, i) {
      var tr = document.createElement('tr');
      var th = document.createElement('th'); th.scope = 'row'; th.innerHTML = L[0] + '<span>max ' + L[1] + ' reps</span>';
      var sel = document.createElement('select'); sel.setAttribute('aria-label', L[0] + ' kettlebell');
      weights.forEach(function (kg) { var o = document.createElement('option'); o.value = kg; o.textContent = (double ? '2×' : '') + kg; sel.appendChild(o); });
      var inp = document.createElement('input'); inp.type = 'number'; inp.min = 0; inp.max = L[1]; inp.inputMode = 'numeric';
      inp.setAttribute('aria-label', L[0] + ' reps'); inp.placeholder = '0';
      var pts = document.createElement('td'); pts.className = 'penta-pts';
      var td1 = document.createElement('td'); td1.appendChild(sel);
      var td2 = document.createElement('td'); td2.appendChild(inp);
      tr.appendChild(th); tr.appendChild(td1); tr.appendChild(td2); tr.appendChild(pts); tb.appendChild(tr);
      sel.addEventListener('change', update); inp.addEventListener('input', update);
      return { sel: sel, inp: inp, pts: pts, cap: L[1] };
    });
    d.appendChild(tbl);

    // Starting plan: maximum reps on the first four lifts, with any shortfall taken on the final lift
    // (strict push press). Kettlebells follow the usual competition pattern of a heavier clean.
    (function startingPlan() {
      function snap(kg) { return Math.min(48, Math.max(4, Math.round(kg / 2) * 2)); }
      var plan = null;
      for (var mean = 4; mean <= 48; mean += 0.5) {
        var kgs = WEIGHT_RATIO.map(function (r) { return snap(mean * r); });
        var maxPts = kgs.reduce(function (a, kg, i) { return a + lifts[i][1] * kg / 8; }, 0);
        if (maxPts >= target) { plan = kgs; break; }
      }
      if (!plan) plan = lifts.map(function () { return 48; });
      rowsEls.forEach(function (r, i) { r.sel.value = String(plan[i]); });
      fillReps();
    })();

    var total = document.createElement('p'); total.className = 'penta-total'; total.setAttribute('aria-live', 'polite');
    var warn = document.createElement('p'); warn.className = 'target-warn'; warn.hidden = true;
    var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'btn btn-small penta-suggest';
    btn.textContent = 'Fill reps for these kettlebells';
    d.appendChild(total); d.appendChild(warn); d.appendChild(btn);

    function f(r) { return +r.sel.value / 8; }
    function round1(x) { return Math.round(x * 100) / 100; }
    function update() {
      var sum = 0, maxPossible = 0;
      rowsEls.forEach(function (r) {
        var reps = parseInt(r.inp.value, 10) || 0;
        var counted = Math.min(reps, r.cap);
        var p = counted * f(r);
        r.pts.textContent = round1(p);
        r.inp.classList.toggle('is-over', reps > r.cap);
        sum += p; maxPossible += r.cap * f(r);
      });
      sum = round1(sum);
      total.textContent = sum >= target
        ? 'Total ' + sum + ' points: target of ' + target + ' reached ✓'
        : 'Total ' + sum + ' points: ' + round1(target - sum) + ' more needed for ' + target;
      total.classList.toggle('is-done', sum >= target);
      var over = rowsEls.some(function (r) { return (parseInt(r.inp.value, 10) || 0) > r.cap; });
      if (maxPossible < target) {
        warn.textContent = 'Not possible with these kettlebells: even maximum reps on every lift score ' + round1(maxPossible) + ' points. Choose heavier kettlebells for some lifts.';
        warn.hidden = false;
      } else if (over) {
        warn.textContent = 'Reps above a lift’s maximum don’t score. Points shown only count up to the maximum.';
        warn.hidden = false;
      } else warn.hidden = true;
    }

    // Maximum reps on the first four lifts; the final lift (strict push press) makes up the rest.
    // If the first four alone already pass the target, reps come off the push press first, then earlier lifts.
    function fillReps() {
      var n = rowsEls.length;
      rowsEls.forEach(function (r) { r.inp.value = r.cap; });
      var need = target;
      for (var i = 0; i < n - 1; i++) need -= rowsEls[i].cap * f(rowsEls[i]);
      var last = rowsEls[n - 1];
      if (need > 0) {
        last.inp.value = Math.min(last.cap, Math.ceil(need / f(last)));
      } else {
        last.inp.value = 0;
        // first four exceed the target on their own: trim from the half snatch backwards
        var spare = -need;
        for (var j = n - 2; j >= 0 && spare > 0; j--) {
          var r = rowsEls[j], cut = Math.min(r.cap, Math.floor(spare / f(r)));
          r.inp.value = r.cap - cut; spare -= cut * f(r);
        }
      }
    }
    btn.addEventListener('click', function () { fillReps(); update(); });
    update();
    return d;
  }

  function update() { render(); if (HOOKS.render) HOOKS.render(details()); }
  window.EKAFinder = {
    rows: rows, el: el, details: details, complete: complete, eligibleRows: eligibleRows, pickCategory: pickCategory,
    COEF: COEF, family: family, switchOf: switchOf, kbNum: kbNum, kbChip: kbChip, fmtMin: fmtMin, shortEvent: shortEvent, update: update
  };
  update();
})();
