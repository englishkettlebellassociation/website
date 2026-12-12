/* Entry page: enter.html?c=COMP-ID */
(function () {
  var G = window.GKL, el = G.el, $ = function (id) { return document.getElementById(id); };
  var D, comp, season, groups = [];
  G.data().then(function (d) {
    D = d;
    comp = d.competitions.filter(function (c) { return c.id === G.param('c'); })[0];
    if (!comp) return chooser();
    season = +comp.date.slice(0, 4);
    $('comp-name').textContent = comp.name;
    document.title = 'Enter ' + comp.name + ' | Grassroots Kettlebell League';
    $('comp-meta').textContent = (comp.date ? G.date(comp.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : 'Date to be confirmed') + (comp.start ? ', lifting ' + comp.start + (comp.end ? '–' + comp.end : '') : '') +
      '. ' + [comp.venue, comp.town].filter(Boolean).join(', ') + '. Hosted by ' + comp.host + '.' +
      (comp.open && comp.closes ? ' Entries close ' + G.date(comp.closes, { weekday: 'long', day: 'numeric', month: 'long' }) + '.' : '');
    if (!comp.open) {
      $('closed').hidden = false;
      $('closed').textContent = comp.full ? 'Sorry, this competition is full.' : comp.status === 'Planned' ? 'Entries for this competition open soon.' : 'Entries for this competition are closed.';
      return;
    }
    build();
  }).catch(function () { G.failed($('pick')); $('pick').hidden = false; $('comp-meta').textContent = ''; });

  function chooser() {
    $('comp-meta').textContent = 'Choose a competition to enter.';
    var open = D.competitions.filter(function (c) { return c.open; }), box = $('pick'); box.hidden = false;
    box.appendChild(open.length ? G.compList(open) : el('p', null, 'No competitions are taking entries right now. See all dates on the competitions page.'));
  }

  function build() {
    $('entry').hidden = false;
    $('max-lifts').textContent = D.maxLifts;
    $('join-text').textContent = 'Join for ' + season + ' with this entry: ' + D.annualFee + ', once a season';
    $('have-text').textContent = 'I’ve already joined for ' + season;
    var byGroup = {}, order = [];
    D.lifts.filter(function (l) { return comp.lifts.indexOf(l.code) >= 0; }).map(function (l) {
      var o = {}; Object.keys(l).forEach(function (k) { o[k] = l[k]; });
      if (comp.bells && comp.bells[l.code]) o.bells = comp.bells[l.code];   // only the kettlebells the host has
      return o;
    }).filter(function (l) { return l.bells.length; }).forEach(function (l) {
      if (!byGroup[l.group]) { byGroup[l.group] = []; order.push(l.group); }
      byGroup[l.group].push(l);
    });
    order.forEach(function (g, gi) {
      var box = el('div', 'lift-group'), opts = el('div', 'lift-options');
      box.appendChild(el('h3', null, g));
      var name = 'lift-' + gi;
      var none = radio(name, '', 'Not this one'); none.querySelector('input').checked = true; opts.appendChild(none);
      byGroup[g].forEach(function (l) { opts.appendChild(radio(name, l.code, byGroup[g].length > 1 ? variant(l, g) : l.name)); });
      box.appendChild(opts);
      var f = el('div', 'field bell'); f.hidden = true;
      var lab = el('label', null, 'Kettlebell'); lab.htmlFor = 'bell-' + gi;
      var sel = el('select'); sel.id = 'bell-' + gi;
      f.appendChild(lab); f.appendChild(sel); box.appendChild(f);
      var grp = { name: g, box: box, field: f, select: sel, lifts: byGroup[g], code: '' };
      opts.addEventListener('change', function (e) {
        grp.code = e.target.value;
        var l = grp.lifts.filter(function (x) { return x.code === grp.code; })[0];
        if (grp.code && (chosen().length > D.maxLifts || (comp.places !== null && chosen().length > comp.places))) { none.querySelector('input').checked = true; grp.code = ''; l = null; $('lift-count').textContent = comp.places !== null && comp.places < D.maxLifts ? 'Only ' + comp.places + ' lift places are left.' : 'You can enter up to ' + D.maxLifts + ' lifts.'; }
        f.hidden = !l; box.classList.toggle('chosen', !!l);
        sel.innerHTML = '';
        if (l) { sel.appendChild(new Option('Choose…', '')); l.bells.forEach(function (b) { sel.appendChild(new Option(G.bell(b), b)); }); }
        update();
      });
      sel.addEventListener('change', update);
      groups.push(grp);
      $('lift-groups').appendChild(box);
    });
    // Levels: Advanced only for anyone who has represented England; no Beginner after a Beginner win
    var lv = D.levels || ['Beginner', 'Intermediate', 'Advanced'];
    lv.forEach(function (name) { var r = radio('level', name, name); r.querySelector('input').required = true; $('levels').appendChild(r); });
    function levels() {
      var eng = $('england').checked, won = (document.querySelector('input[name="won"]:checked') || {}).value;
      document.querySelectorAll('input[name="level"]').forEach(function (r, i) {
        var off = (eng && i < lv.length - 1) || (won === 'yes' && i === 0);
        r.disabled = off; r.parentNode.classList.toggle('is-off', off); if (off && r.checked) r.checked = false;
      });
      $('level-note').textContent = eng ? 'Anyone who has represented England lifts at ' + lv[lv.length - 1] + '.' :
        won === 'yes' ? 'Beginner winners move up to ' + (lv[1] || 'the next level') + '.' : won === 'break' ? 'After more than a year away you can choose ' + lv[0] + ' again.' : '';
    }
    $('england').addEventListener('change', levels);
    document.querySelectorAll('input[name="won"]').forEach(function (r) { r.addEventListener('change', levels); });
    ['born', 'sex'].forEach(function (id) { $(id).addEventListener('input', update); });
    document.querySelectorAll('input[name="membership"], input[name="level"]').forEach(function (r) { r.addEventListener('change', update); });
    $('entry').addEventListener('submit', send);
    update();
  }
  function radio(name, value, text) {
    var lab = el('label'), r = el('input'); r.type = 'radio'; r.name = name; r.value = value;
    lab.appendChild(r); lab.appendChild(document.createTextNode(text)); return lab;
  }
  // Shorter labels under each lift's heading: "One arm jerk, multi-switch" becomes "One arm, multi-switch"
  function variant(l, g) {
    var v = l.name.replace(new RegExp('\\s*\\b' + g + '\\b', 'i'), '').replace(/^[,\s]+|[,\s]+$/g, '');
    return v ? v.charAt(0).toUpperCase() + v.slice(1) : l.name;
  }
  function chosen() { return groups.filter(function (g) { return g.code; }); }

  function update() {
    var picks = chosen(), n = picks.length;
    $('lift-count').textContent = n ? n + ' of ' + D.maxLifts + (n === 1 ? ' lift' : ' lifts') + ' chosen' : 'Choose at least one lift.';
    var age = season - (+$('born').value);
    var young = $('born').value.length === 4 && age < 18;
    $('guardian-row').hidden = !young; $('guardian').required = young;
    var s = $('summary'); s.innerHTML = '';
    var lvl = document.querySelector('input[name="level"]:checked');
    if (lvl) { var lp = el('p', null, ''); lp.style.margin = '0 0 .5rem'; lp.appendChild(el('strong', null, 'Level: ')); lp.appendChild(document.createTextNode(lvl.value)); s.appendChild(lp); }
    s.appendChild(el('strong', null, 'Your lifts'));
    var ul = el('ul');
    if (!n) ul.appendChild(el('li', null, 'None chosen yet'));
    picks.forEach(function (g) {
      var l = g.lifts.filter(function (x) { return x.code === g.code; })[0];
      ul.appendChild(el('li', null, l.name + ', ' + (g.select.value ? G.bell(g.select.value) : 'kettlebell not chosen yet')));
    });
    s.appendChild(ul);
    s.appendChild(el('p', null, '')).style.margin = '0.75rem 0 0';
    s.lastChild.appendChild(el('strong', null, 'What you’ll pay'));
    var pay = el('ul');
    pay.appendChild(el('li', null, 'Entry fee ' + comp.hostFee + ' to ' + comp.host + ', for the competition itself.'));
    var m = document.querySelector('input[name="membership"]:checked');
    if (m && m.value === 'join') pay.appendChild(el('li', null, 'League membership ' + D.annualFee + ' for ' + season + ', once a season, for running the league.'));
    s.appendChild(pay);
    s.appendChild(el('p', 'small muted', 'Payment details come on the next screen and by email.')).style.margin = '0.5rem 0 0';
  }

  function fail(msg, field) { var e = $('error'); e.hidden = false; e.textContent = msg; if (field) field.focus(); }
  function send(ev) {
    ev.preventDefault(); $('error').hidden = true;
    var picks = chosen();
    if (!picks.length) return fail('Please choose at least one lift.', groups[0] && groups[0].box.querySelector('input'));
    var noBell = picks.filter(function (g) { return !g.select.value; })[0];
    if (noBell) return fail('Please choose a kettlebell for your ' + noBell.name.toLowerCase() + '.', noBell.select);
    var form = $('entry');
    var bad = Array.prototype.filter.call(form.querySelectorAll('[required]'), function (f) {
      if (f.type === 'radio') return !form.querySelector('input[name="' + f.name + '"]:checked');
      if (f.type === 'checkbox') return !f.checked;
      return !String(f.value).trim() || !f.checkValidity();
    })[0];
    if (bad) {
      var what = bad.type === 'checkbox' ? 'Please tick each box in “Check and send”.' : bad.type === 'radio' ? ({ photos: 'Please choose an option for photos.', won: 'Please say whether you’ve won at Beginner level.', level: 'Please choose your level.' }[bad.name] || 'Please choose an option for league membership.')
        : 'Please check: ' + ((form.querySelector('label[for="' + bad.id + '"]') || {}).textContent || 'this field').replace(/\s+/g, ' ').trim();
      return fail(what, bad);
    }
    var btn = $('send'); btn.disabled = true; btn.textContent = 'Sending…';
    G.send({
      action: 'entry', comp: comp.id, website: $('website').value,
      name: $('name').value.trim(), club: $('club').value.trim(), email: $('email').value.trim(), mobile: $('mobile').value.trim(),
      sex: $('sex').value, born: +$('born').value, level: form.querySelector('input[name="level"]:checked').value, england: $('england').checked,
      wonBeginner: form.querySelector('input[name="won"]:checked').value, membership: form.querySelector('input[name="membership"]:checked').value,
      emergencyName: $('ice-name').value.trim(), emergencyPhone: $('ice-phone').value.trim(), guardian: $('guardian').value.trim(),
      photos: form.querySelector('input[name="photos"]:checked').value === 'yes', notes: $('notes').value.trim(),
      lifts: picks.map(function (g) { return { code: g.code, bell: g.select.value }; })
    }).then(function (out) {
      form.hidden = true;
      var box = $('done'); box.hidden = false;
      box.appendChild(el('h2', null, 'You’re entered'));
      box.appendChild(el('p', null, 'Your entry number is ' + out.entryId + ', at ' + out.level + ' level. We’ve emailed you a copy with everything below. If it hasn’t arrived in a few minutes, check your spam folder.'));
      box.appendChild(el('h3', null, out.pay.length > 1 ? 'Now make two payments' : 'Now pay your entry fee'));
      if (out.pay.length > 1) box.appendChild(el('p', 'muted', 'They go to different places: the entry fee to the host club for the day itself, and the league fee once a season to run the league.'));
      G.payments(box, out.pay);
      if (/check/.test(out.membership)) box.appendChild(el('p', 'notice', 'We couldn’t find a league membership for this season under your email address. We’ll check and be in touch if needed.'));
      if (D.judging) box.appendChild(el('p', null, 'Everyone helps with judging: you’ll judge on your own platform two flights after each of your lifts. The head judge briefs everyone on the day.'));
      box.appendChild(el('p', 'small muted', 'The host will send flight times nearer the day. To change or withdraw, reply to your confirmation email.'));
      box.focus(); box.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }).catch(function (e) {
      btn.disabled = false; btn.textContent = 'Send my entry';
      fail(e && e.message && !/fetch|JSON/i.test(e.message) ? e.message : 'We couldn’t confirm your entry. Please check your email in a few minutes; if nothing arrives, try again.');
    });
  }
})();
