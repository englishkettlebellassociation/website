/* Competition entry pages (enter.html, enter-*.html). Works with target-finder.js: the lifter picks a lift
   and kettlebell, ticks the targets they want, then sends the entry to a Google Sheet
   (tools/competition-entry-webapp.gs). Settings are in window.EKA_ENTRY on each page.
   kind 'qualifier': a qualifying competition (host fee by bank transfer, EKA qualification fee).
   kind 'team':      an England team event (one federation, entry fee paid in the EKA store). */
(function () {
  var C = window.EKA_ENTRY;
  if (!C) return;
  function $(id) { return document.getElementById(id); }
  function make(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  var F = null;                           // window.EKAFinder, once the finder has started
  var basket = [];                        // { key, f, s, a, l, e, b, w, t, u, tag, kb, fam }
  var closes = new Date(C.closes);
  var isClosed = new Date() > closes;
  var accepting = !!C.scriptUrl && !isClosed;
  var TEAM = C.kind === 'team';
  var payLink = C.payLink || C.ekaStore;

  // ---------- event facts ----------
  function money(n) { return '£' + n; }
  function longDate(d) { return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); }
  $('ef-date').textContent = C.date;
  $('ef-venue').textContent = C.venue + (C.host ? '. Hosted by ' + C.host + '.' : '');
  $('ef-closes').textContent = longDate(closes) + (C.closesNote ? '. ' + C.closesNote : '');
  $('ef-fees').innerHTML = '';
  var storeLink = make('a', null, 'EKA store'); storeLink.href = payLink; storeLink.target = '_blank'; storeLink.rel = 'noopener';
  if (TEAM) {
    $('ef-fees').appendChild(document.createTextNode((C.feeText ? C.feeText + ' ' : '') + 'You pay the EKA, in pounds, in the '));
  } else {
    $('ef-fees').appendChild(document.createTextNode('Host fee ' + money(C.hostFee) + ', paid by bank transfer (details by email when you enter). EKA qualification fee ' +
      money(C.ekaFirst) + ' for your first lift and ' + money(C.ekaExtra) + ' for each additional lift, paid in the '));
  }
  $('ef-fees').appendChild(storeLink);
  var BACS_TIP = 'Please choose bank transfer (BACS) at the store checkout if you can: it costs the EKA less than a card payment.';
  $('ef-fees').appendChild(document.createTextNode((TEAM ? ' once you’ve entered here. ' : '. ') + BACS_TIP));
  $('ef-intro').innerHTML = C.intro || (TEAM
    ? 'Enter here first, then pay your entry fee in the EKA store. The EKA sends the organiser one entry for the whole England team. You need to be a current <a href="membership.html">EKA member</a> and to <a href="qualification.html">meet the qualifying standard</a>.'
    : 'One set on the platform can count for more than one federation, so you can qualify the same lift for IKMF, IUKL and WKSF at once. You need to be a current <a href="membership.html">EKA member</a> to qualify.');
  $('en-pay-text').textContent = TEAM
    ? 'I’ll pay my entry fee in the EKA store by the EKA deadline. My place is confirmed once I’ve paid and met the qualifying standard.'
    : 'I’ll pay the ' + money(C.hostFee) + ' host fee by bank transfer and the EKA qualification fee in the EKA store before entries close.';
  $('en-privacy').textContent = TEAM
    ? 'The EKA uses your details to enter you with the England team. It shares your name, date of birth, sex, club, lifts, categories and bodyweight with the event organiser, keeps your emergency contact for the event, and deletes your entry details within 6 months of the event. Your results may be published.'
    : C.host + ' uses your details only to run this competition and keep you safe on the day, and deletes them within 6 months. ' +
      'Your name, club, lifts and results may be shared with the EKA and published as results.';
  if (C.feds && C.feds.length === 1) $('fd-fed-field').hidden = true;
  if (C.askDob) { $('en-dob-field').hidden = false; $('en-dob').required = true; }
  if (C.askQualified) { $('en-qualified-set').hidden = false; document.querySelector('input[name="en-qualified"]').required = true; }
  (C.declarations || []).forEach(function (text, i) {
    var lab = make('label'), box = document.createElement('input');
    box.type = 'checkbox'; box.required = true; box.id = 'en-decl-' + i; box.setAttribute('data-text', text);
    lab.appendChild(box); lab.appendChild(document.createTextNode(' ' + text));
    $('en-extra-decl').appendChild(lab);
  });
  if (isClosed) {
    if (TEAM) {   // nothing left to do on a closed team event, so leave out how to enter and pay
      $('ef-closes').textContent = 'Entries have closed';
      $('ef-fees').parentNode.style.display = 'none';
      $('ef-intro').style.display = 'none';
    }
    $('entry-closed').hidden = false;
    $('entry-closed').textContent = 'Entries for the ' + C.event + ' have closed. You can still look up your targets below. Questions: ' + (C.contact || 'use the contact page') + '.';
  } else if (!C.scriptUrl) {
    $('entry-closed').hidden = false;
    $('entry-closed').textContent = 'Entries open soon. You can plan your lifts and see your targets now.';
  }

  // ---------- describing a target ----------
  function ageName(a) { return a.replace(/\s*\(\d+(?:\/\d+)?kg\)\)?$/, '').replace(' : ', ', ').replace(/(\d)-(\d)/g, '$1–$2'); }
  function kbText(kb) { return kb.replace(/^2x/, '2 × '); }
  function targetText(r) {
    if (r.t === null || r.t === undefined) return 'target agreed individually with the EKA';
    if (r.u === 'minutes') return F.fmtMin(r.t) + ' minutes of controlled lifting';
    if (r.u === 'points') {
      var k = F.kbNum(r.kb), c = F.COEF[k];
      return r.t + ' points' + (c ? ' (' + Math.ceil(r.t / c) + ' reps on ' + kbText(r.kb) + ')' : '');
    }
    return r.t + (/biathlon/i.test(r.l) ? ' points (1 per jerk, half per snatch)' : ' reps');
  }
  function setKey(fam, kb) { return fam + '|' + kb; }
  function rowKey(r) { return [r.f, r.a, r.l, r.e, r.b].join('|'); }
  function kbFor(r, kb) {
    if (/\d/.test(r.b)) return r.b;
    if (/pentathlon/i.test(r.l)) return 'your choice of kettlebells';   // the weight can change from lift to lift
    return kb;
  }
  function sets() {
    var out = [], idx = {};
    basket.forEach(function (it) {
      var k = setKey(it.fam, it.kb);
      if (!(k in idx)) { idx[k] = out.length; out.push({ fam: it.fam, kb: it.kb, items: [] }); }
      out[idx[k]].items.push(it);
    });
    return out;
  }
  function say(text) { $('entry-msg').textContent = text || ''; }

  // ---------- ticking a target ----------
  function toggle(r, kb, on) {
    var fam = F.family(r.l), sk = setKey(fam, kb);
    if (on) {
      var newSet = !basket.some(function (it) { return setKey(it.fam, it.kb) === sk; });
      if (newSet && sets().length >= C.maxLifts) {
        say('You can enter up to ' + C.maxLifts + ' lifts. Remove one from “Your lifts” to add another.');
        return false;
      }
      // Qualifier: one age group per federation and event within a set, so a new tick replaces the old one.
      // Team events: a lifter can enter more than one category (e.g. a veteran in Open and Veteran), each a separate entry.
      if (!TEAM) basket = basket.filter(function (it) { return !(setKey(it.fam, it.kb) === sk && it.f === r.f && it.e === r.e); });
      basket.push({ key: rowKey(r), f: r.f, s: r.s, a: r.a, l: r.l, e: r.e, b: r.b, w: r.w, t: r.t, u: r.u,
                    tag: r._el ? r._el.tag : '', kb: kb, fam: fam });
      say('');
    } else {
      basket = basket.filter(function (it) { return !(it.key === rowKey(r) && it.kb === kb); });
    }
    return true;
  }

  window.EKAFinderHooks = {
    year: C.year,
    filter: function (r) {
      if (C.feds && C.feds.indexOf(r.f) < 0) return false;
      if (C.lifts && !/chosen/i.test(r.l) && C.lifts.indexOf(r.l.replace(/, (single switch|multi-switch)$/, '')) < 0) return false;
      return true;
    },
    line: function (li, r, kb) {
      F = F || window.EKAFinder;
      var lift = F.el.lift.value, bell = kbFor(r, kb);
      if (!lift || !bell || isClosed) return;
      var lab = make('label', 'tl-enter'), box = document.createElement('input');
      box.type = 'checkbox'; box.setAttribute('data-key', rowKey(r) + '#' + bell);
      box.checked = basket.some(function (it) { return it.key === rowKey(r) && it.kb === bell; });
      lab.appendChild(box);
      lab.appendChild(document.createTextNode(TEAM ? ' Enter this category' : ' Enter this for ' + r.f));
      if (box.checked) li.classList.add('is-entered');
      box.addEventListener('change', function () {
        if (!toggle(r, bell, box.checked)) box.checked = false;
        syncTicks(); drawBasket();
      });
      li.appendChild(lab);
    },
    render: function (d) {
      F = F || window.EKAFinder;
      revalidate(d);
      var sum = F.el.summary;
      if (F.complete(d) && !isClosed) {
        if (!F.el.lift.value) sum.textContent += ' Choose a lift to enter it.';
        else if (!F.el.kb.value && F.el.results.querySelector('.tl') && !F.el.results.querySelector('.tl-enter')) sum.textContent += ' Choose your kettlebell to enter it.';
        else if (F.el.results.querySelector('.tl-enter')) sum.textContent += TEAM ? ' Tick the category you want to enter.' : ' Tick each federation you want this lift to count for.';
      }
      var young = d.age !== null && d.age < 18;
      $('en-guardian-row').hidden = !young;
      $('en-guardian').required = young;
      drawBasket();
    }
  };

  // If the lifter changes their age, bodyweight or category options, keep each tick in step
  function revalidate(d) {
    if (!basket.length) return;
    if (!F.complete(d)) return;
    var eligible = F.eligibleRows(d), dropped = 0;
    basket = basket.filter(function (it) {
      var same = eligible.filter(function (r) { return r.f === it.f && r.a === it.a && r.l === it.l && r.e === it.e && r.b === it.b; });
      if (!same.length) { dropped++; return false; }
      var r = F.pickCategory(same, d.bw);
      it.w = r.w; it.t = r.t; it.s = r.s; it.tag = r._el ? r._el.tag : it.tag;
      return true;
    });
    if (dropped) say(dropped === 1 ? 'One lift no longer fits your details, so it has been removed.' : dropped + ' lifts no longer fit your details, so they have been removed.');
  }

  // Keep the tick boxes in the results in step with the list, without redrawing the results
  function syncTicks() {
    var on = {}; basket.forEach(function (it) { on[it.key + '#' + it.kb] = 1; });
    Array.prototype.forEach.call(document.querySelectorAll('.tl-enter input'), function (box) {
      box.checked = !!on[box.getAttribute('data-key')];
      box.closest('.tl').classList.toggle('is-entered', box.checked);
    });
  }

  function ekaFee(n) { return n ? C.ekaFirst + C.ekaExtra * (n - 1) : 0; }

  function drawBasket() {
    var list = $('basket-list'), all = sets();
    list.innerHTML = '';
    $('entry-basket').classList.toggle('is-empty', !all.length);
    if (!all.length) {
      list.appendChild(make('p', 'entry-empty', TEAM ? 'Nothing yet. Choose a lift and kettlebell above, then tick the category you want to enter.' : 'Nothing yet. Choose a lift and kettlebell above, then tick each federation you want it to count for.'));
      $('basket-fees').textContent = '';
      $('entry-form').hidden = true;
      return;
    }
    all.forEach(function (s, i) {
      var box = make('div', 'basket-set');
      var head = make('div', 'basket-head');
      var h = make('h3', null, 'Lift ' + (i + 1) + ': ' + s.fam + ', ');
      if (/\d/.test(s.kb)) h.appendChild(F.kbChip(s.kb)); else h.appendChild(document.createTextNode(s.kb));
      head.appendChild(h);
      var more = make('button', 'btn btn-small btn-outline basket-edit', 'Change');
      more.type = 'button';
      more.addEventListener('click', function () {
        F.el.lift.value = s.fam; F.el.kb.value = s.kb; F.el.fed.value = '';
        F.update();
        if (F.el.lift.value !== s.fam) { F.el.lift.value = s.fam; F.update(); }
        if (F.el.kb.value !== s.kb) { F.el.kb.value = s.kb; F.update(); }
        F.el.summary.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      head.appendChild(more);
      box.appendChild(head);
      var ul = make('ul', 'basket-items');
      s.items.sort(function (a, b) { return a.f.localeCompare(b.f) || (a.e || '').localeCompare(b.e || ''); }).forEach(function (it) {
        var li = make('li');
        var txt = make('div', 'basket-text');
        var top = make('p', 'basket-fed');
        top.appendChild(make('strong', null, it.f));
        top.appendChild(document.createTextNode(' ' + [ageName(it.a), it.w, F.switchOf(it.l), F.shortEvent(it.e)].filter(Boolean).join(' · ')));
        txt.appendChild(top);
        txt.appendChild(make('p', 'basket-target', 'Target: ' + targetText(it)));
        if (it.tag && it.tag !== 'Your age group') txt.appendChild(make('p', 'basket-tag', it.tag));
        li.appendChild(txt);
        var rm = make('button', 'basket-remove', '×');
        rm.type = 'button'; rm.setAttribute('aria-label', 'Remove ' + it.f + ' from lift ' + (i + 1));
        rm.addEventListener('click', function () {
          basket = basket.filter(function (x) { return x !== it; });
          say(''); syncTicks(); drawBasket();
        });
        li.appendChild(rm);
        ul.appendChild(li);
      });
      box.appendChild(ul);
      var switches = {}; s.items.forEach(function (it) { var w = F.switchOf(it.l); if (w) switches[w] = 1; });
      if (Object.keys(switches).length > 1)
        box.appendChild(make('p', 'basket-note', 'This set mixes single-switch and multi-switch targets. One set can only be lifted one way, so tell us in “Anything else?” how you plan to lift it.'));
      list.appendChild(box);
    });
    var n = all.length;
    $('basket-fees').textContent = TEAM
      ? basket.length + (basket.length === 1 ? ' entry' : ' entries') + (n < C.maxLifts ? ' (you can add up to ' + (C.maxLifts - n) + ' more ' + (C.maxLifts - n === 1 ? 'lift' : 'lifts') + ')' : '') + '. You’ll pay the entry fee in the EKA store after you send this.'
      : n + (n === 1 ? ' lift' : ' lifts') + ' on the platform' +
        (n < C.maxLifts ? ' (you can add ' + (C.maxLifts - n) + ' more)' : '') + '. Fees: host fee ' + money(C.hostFee) + ', EKA qualification fee ' + money(ekaFee(n)) + '.';
    if (n < C.maxLifts) {
      var add = make('button', 'btn btn-outline btn-small basket-add', 'Add another lift');
      add.type = 'button';
      add.addEventListener('click', function () {
        F.el.lift.value = ''; F.el.fed.value = ''; F.el.kb.value = ''; F.update();
        F.el.lift.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setTimeout(function () { F.el.lift.focus({ preventScroll: true }); }, 400);
      });
      list.appendChild(add);
    }
    $('entry-form').hidden = !accepting;
    jump();
  }

  // A "Your lifts" button that follows you down the page until the list is on screen
  var jumper = make('a', 'basket-jump'); jumper.href = '#entry-basket'; jumper.hidden = true;
  document.body.appendChild(jumper);
  function jump() {
    var n = basket.length ? sets().length : 0, b = $('entry-basket');
    jumper.textContent = 'Your lifts (' + n + ') ↓';
    jumper.hidden = !n || b.hidden || b.getBoundingClientRect().top < window.innerHeight - 60;
  }
  window.addEventListener('scroll', jump, { passive: true });
  window.addEventListener('resize', jump);

  // ---------- sending the entry ----------
  var form = $('entry-form'), err = $('entry-error'), btn = $('entry-submit');
  function showError(text, field) {
    err.hidden = false; err.textContent = text;
    if (field) field.focus();
  }
  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    err.hidden = true;
    var d = F.details();
    if (!F.complete(d)) { showError('Please fill in “About you” at the top: sex, year of birth and bodyweight.', F.el.sex); return; }
    if (!basket.length) { showError('Please choose at least one lift.'); return; }
    var bad = Array.prototype.filter.call(form.querySelectorAll('[required]'), function (f) {
      if (f.type === 'radio') return !form.querySelector('input[name="' + f.name + '"]:checked');
      if (f.type === 'checkbox') return !f.checked;
      return !f.value.trim() || !f.checkValidity();
    });
    if (bad.length) {
      var lab = bad[0].type === 'radio' ? (bad[0].name === 'en-qualified' ? 'Qualification' : 'Photos and video') : (form.querySelector('label[for="' + bad[0].id + '"]') || bad[0].parentNode).textContent.trim();
      showError(bad[0].type === 'checkbox' ? 'Please tick each box in the declaration.' : 'Please check: ' + lab.replace(/\s+/g, ' ').slice(0, 80), bad[0]);
      return;
    }
    if (C.askDob && +$('en-dob').value.slice(0, 4) !== +F.el.born.value) {
      showError('Your date of birth doesn’t match the year of birth in “About you”. Please check both.', $('en-dob')); return;
    }
    var all = sets();
    var qual = form.querySelector('input[name="en-qualified"]:checked');
    var payload = {
      kind: TEAM ? 'team' : 'qualifier', event: C.event, eventDate: C.date, website: $('en-website').value,
      dob: C.askDob ? $('en-dob').value : '', qualified: qual ? qual.value : '',
      declarations: (C.declarations || []).slice(), entries: basket.length,
      name: $('en-name').value.trim(), email: $('en-email').value.trim(), mobile: $('en-mobile').value.trim(), club: $('en-club').value.trim(),
      sex: d.sex, born: +F.el.born.value, age: d.age, bodyweight: d.bw, student: d.flags.student, para: d.flags.para,
      emergencyName: $('en-ice-name').value.trim(), emergencyPhone: $('en-ice-phone').value.trim(), guardian: $('en-guardian').value.trim(),
      photos: form.querySelector('input[name="en-photos"]:checked').value === 'yes', notes: $('en-notes').value.trim(),
      ekaFee: ekaFee(all.length),
      lifts: []
    };
    all.forEach(function (s, i) {
      s.items.forEach(function (it) {
        payload.lifts.push({ set: i + 1, lift: s.fam, kettlebell: kbText(s.kb), federation: it.f, liftName: it.l, event: it.e || '',
                             ageGroup: ageName(it.a), category: it.w, target: targetText(it), note: it.tag === 'Your age group' ? '' : it.tag });
      });
    });
    btn.disabled = true; btn.textContent = 'Sending…';
    fetch(C.scriptUrl, { method: 'POST', body: JSON.stringify(payload) })   // plain text, so no CORS pre-flight
      .then(function (res) { return res.json(); })
      .then(function (out) {
        if (!out || !out.ok) throw new Error((out && out.error) || 'not saved');
        done(payload, out);
      })
      .catch(function (e) {
        btn.disabled = false; btn.textContent = 'Send my entry';
        showError(e && e.message && e.message !== 'Failed to fetch' && !/JSON/.test(e.message) ? e.message :
          'We couldn’t confirm your entry. Please check your email in a few minutes. If no confirmation arrives, try again or ' + (C.contact ? 'email ' + C.contact : 'get in touch through the contact page') + '.');
      });
  });

  function done(p, out) {
    form.hidden = true; $('entry-basket').hidden = true; jumper.hidden = true;
    var box = $('entry-done'); box.hidden = false; box.innerHTML = '';
    if (TEAM) { teamDone(box, p); return; }
    box.appendChild(make('h2', null, 'Thank you, ' + p.name.split(' ')[0] + '. You’re entered.'));
    box.appendChild(make('p', null, 'We’ve emailed a copy of your entry and your targets to ' + p.email + '. If it hasn’t arrived in a few minutes, check your spam folder.'));
    box.appendChild(make('h3', null, 'Now pay your fees'));
    var ol = make('ol', 'steps');
    var li1 = make('li');
    li1.appendChild(make('strong', null, 'Host fee: ' + money(C.hostFee)));
    if (out.bank) {
      li1.appendChild(document.createTextNode('By bank transfer to ' + out.bank.name + ', sort code ' + out.bank.sortCode + ', account ' + out.bank.account + ', reference '));
      li1.appendChild(make('span', 'entry-ref', out.ref));
      li1.appendChild(document.createTextNode('.'));
    } else li1.appendChild(document.createTextNode('By bank transfer: the details are in your email.'));
    var li2 = make('li');
    li2.appendChild(make('strong', null, 'EKA qualification fee: ' + money(p.ekaFee)));
    var a = make('a', 'btn btn-primary btn-small', 'Pay in the EKA store'); a.href = payLink; a.target = '_blank'; a.rel = 'noopener';
    li2.appendChild(a);
    li2.appendChild(make('p', 'small-print', BACS_TIP));
    ol.appendChild(li1); ol.appendChild(li2); box.appendChild(ol);
    box.appendChild(make('p', 'small-print', 'To change your entry, reply to the confirmation email. We’ll send flight times nearer the day.'));
    box.focus();
    box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // England team events: confirm, then take the lifter on to the EKA store to pay
  function teamDone(box, p) {
    box.appendChild(make('h2', null, 'Thank you, ' + p.name.split(' ')[0] + '. Your entry is in.'));
    box.appendChild(make('p', null, 'We’ve emailed a copy to ' + p.email + '. Your last step is to pay your entry fee in the EKA store' +
      (C.payNote ? ' (' + C.payNote + ')' : '') + '. Your place is confirmed once you’ve paid and met the qualifying standard.'));
    box.appendChild(make('p', null, BACS_TIP));
    var go = make('a', 'btn btn-primary', 'Pay my entry fee'); go.href = payLink;
    var wrap = make('p', 'entry-go'); wrap.appendChild(go); box.appendChild(wrap);
    var count = make('p', 'small-print'); box.appendChild(count);
    var left = 8, stop = make('button', 'link-button', 'Stay on this page'); stop.type = 'button';
    function tick() {
      if (left <= 0) { window.location.href = payLink; return; }
      count.textContent = 'Taking you to the EKA store in ' + left + ' second' + (left === 1 ? '' : 's') + '. ';
      count.appendChild(stop); left--;
    }
    var timer = setInterval(tick, 1000); tick();
    stop.addEventListener('click', function () { clearInterval(timer); count.textContent = 'Pay whenever you’re ready, using the button above or the link in your email.'; });
    box.focus();
    box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
})();
