/* Competition calendar data.
   Events come from two places, merged together:
   1. content/calendar.xlsx, built into the page when the site is published;
   2. the "Website" tab of the organisers' Google Sheet (events submitted through the Google Form
      and approved by the EKA), read live so approved events appear straight away.
   If the Google Sheet can't be reached, the page still shows the events from the spreadsheet. */
var EKA = window.EKA || {};
EKA.loadEvents = function (built, csvUrl, draw) {
  var done = false;
  function finish(extra) {
    if (done) return; done = true;
    var seen = {}, all = [];
    built.concat(extra || []).forEach(function (e) {
      if (!e || !e.name || !e.start) return;
      var key = e.name.trim().toLowerCase() + '|' + e.start;
      if (seen[key]) return; seen[key] = true; all.push(e);
    });
    all.sort(function (a, b) { return a.start < b.start ? -1 : a.start > b.start ? 1 : 0; });
    draw(all);
  }
  if (!csvUrl || csvUrl.indexOf('http') !== 0 || !window.fetch) return finish([]);
  setTimeout(function () { finish([]); }, 5000);   // don't keep people waiting if Google is slow
  fetch(csvUrl, { credentials: 'omit' })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); })
    .then(function (text) { finish(EKA.eventsFromCsv(text)); })
    .catch(function () { finish([]); });
};

EKA.parseCsv = function (text) {
  var rows = [], row = [], cell = '', q = false;
  for (var i = 0; i < text.length; i++) {
    var c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
};

EKA.isoDate = function (s) {
  s = (s || '').trim();
  if (!s || /^tbc$/i.test(s)) return null;
  var m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);          // UK format 27/02/2027
  if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  return null;
};

EKA.eventsFromCsv = function (text) {
  var rows = EKA.parseCsv(text);
  if (rows.length < 2) return [];
  var head = rows[0].map(function (h) { return h.trim().toLowerCase(); });
  function get(r, name) {
    var i = head.indexOf(name); if (i < 0) return null;
    var v = (r[i] || '').trim(); return v === '' || /^tbc$/i.test(v) ? null : v;
  }
  return rows.slice(1).map(function (r) {
    return {
      name: get(r, 'event name'), status: get(r, 'status') || 'Confirmed',
      type: get(r, 'type') || 'Domestic competition', fed: get(r, 'federation or series'),
      start: EKA.isoDate(get(r, 'start date')), end: EKA.isoDate(get(r, 'end date')),
      venue: get(r, 'venue'), town: get(r, 'town or city'), country: get(r, 'country'),
      lifts: get(r, 'lifts / events'), fees: get(r, 'entry fees (short summary)'),
      regOpen: EKA.isoDate(get(r, 'registration opens')), regClose: EKA.isoDate(get(r, 'registration closes')),
      track: get(r, 'selection track') || 'TBC', qual: get(r, 'qualification needed'),
      ekaDeadline: EKA.isoDate(get(r, 'eka entry and payment deadline')), ekaFee: get(r, 'fee payable to the eka'),
      ekaPay: get(r, 'eka entry and payment link'), link: get(r, 'event link'),
      timetable: get(r, 'timetable'), poster: /^https:\/\//i.test(get(r, 'poster') || '') ? get(r, 'poster') : null, tbc: /follow|tbc|to be confirmed/i.test(get(r, 'details') || '')
    };
  }).filter(function (e) { return e.name && e.start; });
};
window.EKA = EKA;
