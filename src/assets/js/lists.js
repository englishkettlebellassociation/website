/* Shared lists: competitions and the league table */
(function () {
  var G = window.GKL, el = G.el;
  G.compList = function (list, past) {
    var ul = el('ul', 'comp-list');
    list.forEach(function (c) {
      var li = el('li', 'comp' + (past ? ' past' : ''));
      var dt = el('div', 'comp-date');
      if (c.date) {
        var d = new Date(c.date + 'T12:00:00');
        dt.appendChild(el('b', null, d.getDate()));
        dt.appendChild(el('span', null, d.toLocaleDateString('en-GB', { month: 'short' }) + ' ' + String(d.getFullYear()).slice(2)));
      } else { dt.appendChild(el('b', 'tbc', 'TBC')); dt.appendChild(el('span', null, 'Date')); }
      li.appendChild(dt);
      var info = el('div');
      info.appendChild(el('h3', null, c.name));
      info.appendChild(el('p', 'meta', [c.venue, c.town].filter(Boolean).join(', ') + (c.host ? '. Hosted by ' + c.host + '.' : '')));
      var bits = [];
      if (!past) {
        if (c.start) bits.push('Lifting ' + c.start + (c.end ? '–' + c.end : ''));
        if (c.hostFee) bits.push('Entry fee ' + c.hostFee);
        if (c.open && c.closes) bits.push('Entries close ' + G.date(c.closes, { day: 'numeric', month: 'long' }));
      }
      if (bits.length) info.appendChild(el('p', 'small', bits.join(' · ')));
      if (c.notes && !past) info.appendChild(el('p', 'small muted', c.notes));
      li.appendChild(info);
      var act = el('div', 'comp-actions');
      if (past) {
        if (c.results) { var r = el('a', 'btn btn-small btn-outline', 'Results'); r.href = 'results.html?c=' + encodeURIComponent(c.id) + '#comp-results'; act.appendChild(r); }
        else act.appendChild(el('span', 'tag closed', 'Results to come'));
      } else if (c.status === 'Cancelled') act.appendChild(el('span', 'tag full', 'Cancelled'));
      else if (c.open) {
        var a = el('a', 'btn btn-small', 'Enter'); a.href = 'enter.html?c=' + encodeURIComponent(c.id); act.appendChild(a);
        if (c.places !== null && c.places <= 15) act.appendChild(el('span', 'tag full', c.places + (c.places === 1 ? ' lift place' : ' lift places') + ' left'));
      } else if (c.full) act.appendChild(el('span', 'tag full', 'Full'));
      else if (c.status === 'Planned') act.appendChild(el('span', 'tag', 'Entries open soon'));
      else act.appendChild(el('span', 'tag closed', 'Entries closed'));
      li.appendChild(act);
      ul.appendChild(li);
    });
    return ul;
  };
  G.leagueTable = function (rows, clubs) {
    var wrap = el('div', 'table-wrap'), t = el('table'), head = el('tr');
    (clubs ? ['', 'Club', 'Lifters', 'Points'] : ['', 'Lifter', 'Club', 'Comps', 'Points']).forEach(function (h, i, a) {
      var th = el('th', (i >= a.length - 2 ? 'num' : '') + (!clubs && h === 'Comps' ? ' hide-narrow' : ''), h); th.scope = 'col'; head.appendChild(th);
    });
    var thead = el('thead'); thead.appendChild(head); t.appendChild(thead);
    var tb = el('tbody'), place = 0, last = null;
    rows.forEach(function (r, i) {
      var tr = el('tr');
      var pos = clubs ? (r.points !== last ? (place = i + 1) : place) : r.place; last = r.points;
      if (pos <= 3) tr.className = 'top3';
      tr.appendChild(el('td', 'pos', pos));
      if (clubs) { tr.appendChild(el('td', null, r.club)); tr.appendChild(el('td', 'num', r.lifters)); }
      else { tr.appendChild(el('td', null, r.name)); tr.appendChild(el('td', null, r.club || '')); tr.appendChild(el('td', 'num hide-narrow', r.comps)); }
      tr.appendChild(el('td', 'num', G.pts(r.points)));
      tb.appendChild(tr);
    });
    t.appendChild(tb); wrap.appendChild(t); return wrap;
  };
})();
