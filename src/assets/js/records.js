/* England records: every result by an English lifter, from the kettlebellrecords results sheet.
   Data: assets/data/records.json, built from the sheet's published CSV each time the site builds (see build.py).
   If that file is missing, kettlebellrecords.org's copy is used instead.
   Ranked by IKMF points; the filters narrow it down. The view lives in the address, so links can be shared. */
(function () {
  'use strict';
  var KBR_SITE = 'https://www.kettlebellrecords.org/';
  var form = document.getElementById('rec-form');
  if (!form) return;
  var list = document.getElementById('rec-list'), summary = document.getElementById('rec-summary'), more = document.getElementById('rec-more');

  /* ---------- lifts and scoring (same rules as kettlebellrecords.org) ---------- */
  var LIFT = { // code: [name, bells, family]
    LC: ['Long Cycle (two bells)', 2, 'Long Cycle'], OALC: ['One Arm Long Cycle', 1, 'Long Cycle'],
    J: ['Jerk (two bells)', 2, 'Jerk'], OAJ: ['One Arm Jerk', 1, 'Jerk'],
    SN: ['Snatch', 1, 'Snatch'], DSN: ['Double Snatch', 2, 'Snatch'],
    BI: ['Biathlon', 2, 'Biathlon'], SBI: ['Single Bell Biathlon', 1, 'Biathlon'], MAR: ['Marathlon', 2, 'Marathlon'],
    OAHS: ['One Arm Half Snatch', 1, 'Half Snatch'], DHS: ['Double Half Snatch', 2, 'Half Snatch'],
    PEN: ['Pentathlon', 1, 'Pentathlon'], DPEN: ['Double Bell Pentathlon', 2, 'Pentathlon'],
    LCPP: ['Long Cycle Push Press', 2, 'Push Press'], DSPP: ['Double Strict Push Press', 2, 'Push Press']
  };
  var ORDER = Object.keys(LIFT);
  var IKMF = { 8: 1, 10: 1.3, 12: 1.63, 14: 1.98, 16: 2.37, 18: 2.77, 20: 3.22, 22: 3.69, 24: 4.2, 26: 4.74, 28: 5.32, 30: 5.95,
    32: 6.62, 34: 7.33, 36: 8.1, 38: 8.91, 40: 9.78, 42: 10.5682, 44: 11.4626, 46: 12.3942, 48: 13.363 };
  function coef(kg) { return IKMF[kg] || (kg && kg < 8 ? kg / 8 : null); }
  function short(code) { return LIFT[code] ? LIFT[code][0].replace(' (two bells)', '') : code; }
  /* IKMF points: reps × the kettlebell's IKMF coefficient. Two-bell lifts count both bells; a biathlon adds its
     halves (jerks, both bells for a double-bell biathlon, plus snatches); pentathlon points are used as they are. */
  function points(r) {
    if (r._p != null) return r._p;
    var c = coef(r.kb), v = r.score;
    if (r.lift === 'PEN' || r.lift === 'DPEN' || !c) v = r.score;
    else if (r.lift === 'BI' || r.lift === 'SBI' || r.lift === 'MAR') {
      var p = r.parts ? Object.keys(r.parts).map(function (k) { return r.parts[k]; }) : [];
      var bells = r.lift === 'SBI' ? 1 : 2;
      v = p.length === 2 && p[0] != null && p[1] != null ? p[0] * c * bells + p[1] * (coef(r.kb2) || c) : r.score * c * 2;
    } else v = r.score * c * LIFT[r.lift][1];
    return (r._p = Math.round(v * 10) / 10);
  }
  function isTest(r) { return r.set === 'Test set' || r.set === 'Training'; }
  function unverified(r) { return isTest(r) && !r.video; }
  function trusted(r) { return !r.flags && !unverified(r); }
  function catKey(r) { return [r.lift, r.dur || '', r.g, r.kb || '', r.bw ? r.bwop + r.bw : '', r.agl || ''].join('|'); }
  function durText(r) {
    if (r.lift === 'BI' || r.lift === 'SBI') return "10' + 10'";
    if (r.lift === 'MAR') return "30' + 30'";
    if (r.lift === 'PEN' || r.lift === 'DPEN') return "5 × 6'";
    if (!r.dur) return '';
    return r.dur >= 120 && r.dur % 60 === 0 ? r.dur / 60 + ' hours' : r.dur + "'";
  }
  function liftText(r) { var d = durText(r); return short(r.lift) + (d && !/^(BI|SBI|MAR|PEN|DPEN)$/.test(r.lift) ? ' ' + d : ''); }
  function bwText(r) { return !r.bw ? '' : r.bwop === '<' ? '−' + r.bw + 'kg' : r.bwop === '>' ? '+' + r.bw + 'kg' : r.bw + 'kg bodyweight'; }
  function fmt(n) { return n == null ? '' : (Math.round(n * 10) / 10).toLocaleString('en-GB'); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function kbChip(kg, two) { return kg ? '<span class="kb-chip kb-' + kg + '">' + (two ? '2×' : '') + kg + 'kg</span>' : ''; }

  /* ---------- state in the address ---------- */
  var KEYS = ['g', 'lift', 'dur', 'kb', 'ag', 'bw', 'set', 'q', 'rec', 'v', 'ut', 'all'];
  var S = {}, shown = 40, D = [];
  function read() {
    var p = new URLSearchParams(location.search); S = {};
    KEYS.forEach(function (k) { var v = p.get(k); if (v) S[k] = v; });
    var old = OLD_LINKS[(location.hash || '').slice(1)];   // links to the old per-lift tables
    if (old && !location.search) old.split('&').forEach(function (kv) { var a = kv.split('='); S[a[0]] = decodeURIComponent(a[1]); });
  }
  function write() {
    var p = new URLSearchParams();
    KEYS.forEach(function (k) { if (S[k]) p.set(k, S[k]); });
    history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p : '') + '#find');
  }
  var OLD_LINKS = {
    'biathlon-male': 'lift=BI&g=M', 'biathlon-female': 'lift=BI&g=F', 'jerks10-male': 'lift=J&dur=10&g=M', 'jerks10-female': 'lift=J&dur=10&g=F',
    'snatch10-male': 'lift=SN&dur=10&g=M', 'snatch10-female': 'lift=SN&dur=10&g=F', 'lc10-male': 'lift=LC&dur=10&g=M', 'lc10-female': 'lift=LC&dur=10&g=F',
    'oalc10': 'lift=OALC&dur=10', 'oaj10': 'lift=OAJ&dur=10', 'snatch12-male': 'lift=SN&dur=12&g=M', 'snatch12-female': 'lift=SN&dur=12&g=F',
    'marathon-male': 'dur=30&g=M', 'marathon-female': 'dur=30&g=F', 'pentathlon-male': 'lift=PEN&g=M', 'pentathlon-female': 'lift=PEN&g=F',
    'double-pentathlon': 'lift=DPEN', 'ikmf-games': 'lift=DSPP', '5min': 'dur=5'
  };

  /* ---------- filtering ---------- */
  function test(r, skip) {
    // a biathlon's jerk and snatch halves show only when looking at a jerk or snatch lift
    if (r.from && !(S.lift === 'J' || S.lift === 'OAJ' || S.lift === 'SN')) return false;
    if (r.flags) return false;
    if (!S.ut && unverified(r)) return false;
    if (S.g && skip !== 'g' && r.g !== S.g) return false;
    if (S.lift && skip !== 'lift' && r.lift !== S.lift) return false;
    if (S.dur && skip !== 'dur' && String(r.dur || '') !== S.dur) return false;
    if (S.kb && skip !== 'kb' && String(r.kb || '') !== S.kb) return false;
    if (S.ag && skip !== 'ag') { if (S.ag === 'Open' || S.ag === 'Vet' || S.ag === 'Junior' ? r.ag !== S.ag : r.agl !== S.ag) return false; }
    if (S.bw && skip !== 'bw' && (r.bw ? (r.bwop || '=') + r.bw : '') !== S.bw) return false;
    if (S.set && skip !== 'set' && (S.set === 'test' ? !isTest(r) : isTest(r))) return false;
    if (S.v && !r.video) return false;
    if (S.q) {
      var hay = (r.name + ' ' + (r.club || '') + ' ' + (r.comp || '') + ' ' + (r.coach || '') + ' ' + (r.year || '')).toLowerCase();
      if (!S.q.toLowerCase().split(/\s+/).every(function (w) { return hay.indexOf(w) > -1; })) return false;
    }
    return true;
  }
  function counts(key, val) {
    var c = {}; D.forEach(function (r) { if (!test(r, key)) return; var v = val(r); if (v === '' || v == null) return; c[v] = (c[v] || 0) + 1; }); return c;
  }
  function options(sel, key, opts, any) {
    var cur = S[key] || '';
    sel.innerHTML = '<option value="">' + any + '</option>' + opts.map(function (o) {
      return o.group ? '<optgroup label="' + esc(o.group) + '">' + o.items.map(opt).join('') + '</optgroup>' : opt(o);
    }).join('');
    function opt(o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === cur ? ' selected' : '') + '>' + esc(o[1]) + (o[2] != null ? ' (' + o[2] + ')' : '') + '</option>'; }
    if (cur && !sel.value) { sel.innerHTML += '<option value="' + esc(cur) + '" selected>' + esc(cur) + ' (0)</option>'; }
  }
  function renderControls() {
    var gc = counts('g', function (r) { return r.g; });
    form.querySelectorAll('[data-g]').forEach(function (b) {
      var v = b.getAttribute('data-g');
      b.setAttribute('aria-pressed', String((S.g || '') === v));
      var n = b.querySelector('.count'); if (n) n.textContent = (v ? gc[v] || 0 : '').toLocaleString('en-GB');
    });
    var lc = counts('lift', function (r) { return r.lift; }), fams = {};
    ORDER.forEach(function (c) { if (!lc[c]) return; var f = LIFT[c][2]; (fams[f] = fams[f] || []).push([c, LIFT[c][0], lc[c]]); });
    options(form.querySelector('#rec-lift'), 'lift', Object.keys(fams).map(function (f) { return { group: f, items: fams[f] }; }), 'Every lift');
    var dc = counts('dur', function (r) { return r.dur || ''; });
    options(form.querySelector('#rec-dur'), 'dur', Object.keys(dc).map(Number).sort(function (a, b) { return a - b; })
      .map(function (d) { return [d, d >= 120 && d % 60 === 0 ? d / 60 + ' hours' : d + ' minutes', dc[d]]; }), 'Any time');
    var kc = counts('kb', function (r) { return r.kb || ''; });
    options(form.querySelector('#rec-kb'), 'kb', Object.keys(kc).map(Number).sort(function (a, b) { return a - b; }).map(function (k) { return [k, k + 'kg', kc[k]]; }), 'Any kettlebell');
    var ac = counts('ag', function (r) { return r.ag; }), bands = counts('ag', function (r) { return r.ag !== 'Open' ? r.agl : ''; });
    var vet = Object.keys(bands).filter(function (b) { return /^Vet/.test(b); }).sort(), jun = Object.keys(bands).filter(function (b) { return /^Under/.test(b); }).sort();
    options(form.querySelector('#rec-ag'), 'ag', [['Open', 'Open', ac.Open || 0]]
      .concat(ac.Vet ? [{ group: 'Veteran', items: [['Vet', 'All veterans', ac.Vet]].concat(vet.map(function (b) { return [b, b, bands[b]]; })) }] : [])
      .concat(ac.Junior ? [{ group: 'Junior', items: [['Junior', 'All juniors', ac.Junior]].concat(jun.map(function (b) { return [b, b, bands[b]]; })) }] : []), 'Every age group');
    var bc = counts('bw', function (r) { return r.bw ? (r.bwop || '=') + r.bw : ''; });
    options(form.querySelector('#rec-bw'), 'bw', Object.keys(bc).sort(function (a, b) { return parseFloat(a.slice(1)) - parseFloat(b.slice(1)) || a.localeCompare(b); })
      .map(function (k) { var o = k[0], v = k.slice(1); return [k, o === '<' ? 'Under ' + v + 'kg' : o === '>' ? 'Over ' + v + 'kg' : v + 'kg (actual)', bc[k]]; }), 'Any bodyweight');
    var sc = { comp: 0, test: 0 }; D.forEach(function (r) { if (test(r, 'set')) sc[isTest(r) ? 'test' : 'comp']++; });
    options(form.querySelector('#rec-set'), 'set', [['comp', 'Competition only', sc.comp], ['test', 'Test sets only', sc.test]], 'Competition and test sets');
    ['rec', 'v', 'ut'].forEach(function (k) { form.querySelector('[name="' + k + '"]').checked = !!S[k]; });
    var q = form.querySelector('#rec-q'); if (document.activeElement !== q) q.value = S.q || '';
    if (S.ag || S.bw || S.set || S.rec || S.v || S.ut) form.querySelector('#rec-more-filters').open = true;
  }

  /* ---------- results ---------- */
  function render(keep) {
    if (!keep) shown = 40;
    renderControls();
    var rows = D.filter(function (r) { return test(r); });
    var best = {};
    rows.filter(trusted).forEach(function (r) { var k = catKey(r); if (!best[k] || r.score > best[k].score) best[k] = r; });
    var isBest = {}; Object.keys(best).forEach(function (k) { isBest[best[k].id] = 1; });
    if (S.rec) rows = rows.filter(function (r) { return isBest[r.id]; });
    rows.sort(function (a, b) { return points(b) - points(a) || b.score - a.score; });
    if (!S.all && !S.rec) {   // each lifter's best per lift and time, so one prolific lifter doesn't fill the list
      var seen = {};
      rows = rows.filter(function (r) { var k = r.name.toLowerCase() + '|' + r.lift + '|' + (r.dur || ''); if (seen[k]) return false; seen[k] = 1; return true; });
    }
    summary.innerHTML = rows.length ? rows.length.toLocaleString('en-GB') + ' result' + (rows.length === 1 ? '' : 's') +
      (!S.all && !S.rec ? ' (each lifter’s best per lift and time; <button type="button" class="link-button" data-all>show all</button>)' : '') +
      ', ranked by IKMF points.' : '';
    if (!rows.length) {
      list.innerHTML = '<li class="rec-empty">No English results match. Try removing a filter, or <a href="' + KBR_SITE + 'submit.html">submit one</a>.</li>';
      more.hidden = true; write(); return;
    }
    list.innerHTML = rows.slice(0, shown).map(function (r, i) { return row(r, i + 1, isBest[r.id]); }).join('');
    more.hidden = rows.length <= shown;
    more.textContent = 'Show more (' + (rows.length - shown) + ' left)';
    write();
  }

  function row(r, pos, best) {
    var two = LIFT[r.lift] && LIFT[r.lift][1] === 2 && !/^(BI|MAR|DPEN)$/.test(r.lift);
    var cat = [liftText(r), r.g === 'F' ? 'Women' : r.g === 'M' ? 'Men' : '', bwText(r), r.agl && r.agl !== 'Open' ? r.agl : ''].filter(Boolean).join(' · ');
    var tags = [];
    if (best) tags.push('<span class="tag tag-record">★ Category best</span>');
    if (r.rank) tags.push('<span class="tag tag-status">' + esc(r.rank) + '</span>');
    if (r.rat) tags.push('<span class="tag">✓ Ratified</span>');
    if (r.video) tags.push('<span class="tag">▶ Video</span>');
    if (isTest(r)) tags.push('<span class="tag">Test set</span>');
    if (r.from) tags.push('<span class="tag">From ' + (r.fromlift === 'MAR' ? 'marathlon' : 'biathlon') + '</span>');
    return '<li class="rec-row"><details><summary>' +
      '<span class="rec-pos">' + pos + '</span>' +
      '<span class="rec-who"><span class="rec-name">' + esc(r.name) + '</span>' +
      '<span class="rec-meta">' + esc(cat) + '</span>' +
      '<span class="rec-meta">' + esc([r.comp, r.year].filter(Boolean).join(', ')) + '</span>' +
      (tags.length ? '<span class="rec-tags">' + tags.join('') + '</span>' : '') + '</span>' +
      '<span class="rec-score">' + kbChip(r.kb, two) + '<span class="rec-num">' + fmt(r.score) + '</span><span class="rec-unit">' + (r.unit === 'pts' ? 'points' : 'reps') + '</span>' +
      '<span class="rec-pts">' + fmt(points(r)) + ' IKMF pts</span></span>' +
      '</summary>' + detail(r) + '</details></li>';
  }

  function detail(r) {
    var f = [];
    function add(k, v) { if (v != null && v !== '') f.push('<dt>' + k + '</dt><dd>' + v + '</dd>'); }
    add('Lift', esc(short(r.lift) + (durText(r) ? ', ' + durText(r) : '')));
    if (r.parts) add('Breakdown', Object.keys(r.parts).map(function (k) { return esc(k) + ' ' + (r.parts[k] == null ? '–' : r.parts[k]); }).join(' · '));
    if (r.pent) add('Events', r.pent.map(function (p) { return esc(p[0]) + ': ' + p[2] + ' × ' + p[1] + 'kg'; }).join('<br>'));
    if (r.rpm) add('Pace', r.rpm + ' reps a minute');
    add('Hand changes', esc([r.hc, r.hcm].filter(Boolean).join(', ')));
    add('Category', esc([r.g === 'F' ? 'Woman' : r.g === 'M' ? 'Man' : '', bwText(r), (r.agl || '') + (r.age ? ' (age ' + r.age + ')' : '')].filter(Boolean).join(' · ')));
    add('Club', esc(r.club)); add('Coach', esc(r.coach));
    add('Event', esc([r.comp, r.year].filter(Boolean).join(', ')));
    add('Set', esc(r.set)); add('Rules', esc(r.rules || r.fed));
    add('Rank', esc(r.rankraw || r.rank));
    add('Ratified', r.rat ? 'Yes' + (r.ratby ? ', by ' + esc(r.ratby) : '') : '');
    add('Notes', esc(r.info));
    add('Results table', r.table ? '<a href="' + esc(r.table) + '" target="_blank" rel="noopener">Open<span class="sr-only"> (opens in a new tab)</span></a>' : '');
    if (r.from) add('From', 'The ' + (LIFT[r.lift][2] === 'Snatch' ? 'snatch' : 'jerk') + ' half of a ' + (r.fromlift === 'MAR' ? 'marathlon' : 'biathlon'));
    // every video the result has: a biathlon may have one for the jerks and one for the snatches
    var vids = r.video || [], video = vids.map(function (u, i) {
      var id = (u.match(/(?:youtu\.be\/|v=|\/shorts\/|\/live\/|\/embed\/)([A-Za-z0-9_-]{11})/) || [])[1];
      var label = (r.vlabels && r.vlabels[i]) || (vids.length > 1 ? 'Video ' + (i + 1) : 'the video');
      return id ? '<div class="rec-video" data-yt="' + esc(id) + '"><button type="button" class="btn btn-primary btn-small" data-play>▶ Play ' + esc(label.replace(/^the /, 'the ')) + '</button></div>'
        : '<p><a href="' + esc(u) + '" target="_blank" rel="noopener">Watch ' + esc(label) + '<span class="sr-only"> (opens in a new tab)</span></a></p>';
    }).join('');
    var id = r.from || r.id, missing = [];
    if (!r.video) missing.push('video'); if (!r.club) missing.push('club'); if (!r.bw) missing.push('bodyweight');
    return '<div class="rec-detail">' + video + '<dl class="rec-facts">' + f.join('') + '</dl>' +
      '<p class="rec-links"><a href="' + KBR_SITE + 'records.html?r=' + id + '" target="_blank" rel="noopener">' + (missing.length ? 'Add missing info (' + missing.join(', ') + ')' : 'Add info') + '<span class="sr-only"> (opens in a new tab)</span></a> · ' +
      '<a href="' + KBR_SITE + 'submit.html?fix=' + id + '" target="_blank" rel="noopener">Report a correction<span class="sr-only"> (opens in a new tab)</span></a></p></div>';
  }

  /* ---------- events ---------- */
  form.addEventListener('change', function (e) {
    var t = e.target;
    if (t.tagName === 'SELECT') { S[t.name] = t.value; if (t.name === 'lift') { S.dur = ''; S.kb = ''; } render(); }
    else if (t.type === 'checkbox') { S[t.name] = t.checked ? '1' : ''; render(); }
  });
  form.addEventListener('click', function (e) {
    var b = e.target.closest('[data-g]'); if (b) { S.g = b.getAttribute('data-g'); render(); }
    if (e.target.closest('[data-reset]')) { S = {}; render(); }
  });
  var qt; form.querySelector('#rec-q').addEventListener('input', function (e) { clearTimeout(qt); qt = setTimeout(function () { S.q = e.target.value.trim(); render(); }, 200); });
  more.addEventListener('click', function () { shown += 60; render(true); });
  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-all]')) { S.all = '1'; render(); return; }
    var p = e.target.closest('[data-play]');
    if (p) {
      var box = p.parentNode;
      box.innerHTML = '<iframe src="https://www.youtube-nocookie.com/embed/' + encodeURIComponent(box.getAttribute('data-yt')) + '?autoplay=1&rel=0" title="Video" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>';
    }
  });

  /* ---------- data ---------- */
  read();
  list.innerHTML = '<li class="rec-empty">Loading the results…</li>';
  var bust = '?t=' + Math.floor(Date.now() / 300000);
  fetch('assets/data/records.json' + bust).then(function (x) { if (!x.ok) throw 0; return x.json(); })
    .catch(function () {   // not built yet: use kettlebellrecords.org's copy
      return fetch(KBR_SITE + 'data/results.json' + bust).then(function (x) { return x.json(); }).then(function (d) {
        d.results = d.results.filter(function (r) { return /^UK - England/.test(r.nat || ''); }); return d;
      });
    })
    .then(function (d) {
      D = d.results;
      var up = document.getElementById('rec-updated');
      if (up && d.meta && d.meta.updated) up.textContent = 'Updated ' + new Date(d.meta.updated.replace('Z', ':00Z')).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) + '.';
      render();
    })
    .catch(function () { list.innerHTML = '<li class="rec-empty">The results couldn’t load. Please refresh the page, or see them on <a href="' + KBR_SITE + 'records.html?nat=UK%20-%20England">kettlebellrecords.org</a>.</li>'; });
})();
