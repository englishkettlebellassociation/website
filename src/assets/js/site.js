/* Shared by every page: menu, links from config, and loading league data from the Google Sheet. */
(function () {
  var C = window.GKL_CONFIG || {};
  var GKL = window.GKL = {};

  // Menu button on phones
  var btn = document.querySelector('.menu-btn'), nav = document.getElementById('nav');
  if (btn && nav) btn.addEventListener('click', function () {
    var open = nav.classList.toggle('open'); btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  // Mark the current page in the menu
  var here = location.pathname.split('/').pop() || 'index.html';
  document.querySelectorAll('#nav a').forEach(function (a) { if (a.getAttribute('href') === here) a.setAttribute('aria-current', 'page'); });
  // Email and Facebook links from config
  document.querySelectorAll('[data-facebook]').forEach(function (a) { a.href = C.facebook; });
  var y = document.getElementById('year'); if (y) y.textContent = new Date().getFullYear();

  // Rotating photos: each visit shows a different photo from the set, never the same one twice on a page
  var shown = {};
  document.querySelectorAll('[data-rotate]').forEach(function (fig) {
    var pool = fig.getAttribute('data-rotate').split(' '), fresh = pool.filter(function (u) { return !shown[u]; });
    var pick = (fresh.length ? fresh : pool)[Math.floor(Math.random() * (fresh.length || pool.length))];
    shown[pick] = 1;
    var img = fig.querySelector('img'); if (img && pick) img.src = pick;
  });

  GKL.el = function (tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  GKL.param = function (k) { var m = location.search.match(new RegExp('[?&]' + k + '=([^&]+)')); return m ? decodeURIComponent(m[1]) : ''; };
  GKL.date = function (s, opts) { if (!s) return ''; var d = new Date(s.length === 10 ? s + 'T12:00:00' : s); return d.toLocaleDateString('en-GB', opts || { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }); };
  GKL.pts = function (n) { return (+n || 0).toLocaleString('en-GB', { minimumFractionDigits: 0, maximumFractionDigits: 2 }); };
  GKL.today = new Date().toISOString().slice(0, 10);
  GKL.upcoming = function (c) { return c.tbc || !c.date || c.date >= GKL.today; };   // dates to be confirmed count as coming up
  GKL.bell = function (b) { return String(b).replace(/^2x/, '2 × '); };

  // League data: competitions, lifts, results and the league table
  var loading = null;
  GKL.data = function () {
    if (loading) return loading;
    var url = C.scriptUrl || 'assets/js/sample-data.json';
    loading = fetch(url, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (d) {
        if (!C.scriptUrl || d.sample) {
          var note = GKL.el('p', 'sample-note', 'Competition dates for the new season are being arranged. Entries open here once dates are confirmed.');
          var main = document.querySelector('main'); if (main) main.insertBefore(note, main.firstChild);
        }
        return d;
      });
    return loading;
  };
  GKL.failed = function (box) {
    box.innerHTML = '';
    var p = GKL.el('p', 'notice', 'Sorry, the league information didn’t load. Please refresh the page, or ');
    var a = GKL.el('a', null, 'let us know'); a.href = 'contact.html'; p.appendChild(a); p.appendChild(document.createTextNode('.'));
    box.appendChild(p);
  };
  // Send a form to the Google Sheet. Plain text body, so the browser doesn't need a CORS pre-flight.
  GKL.send = function (payload) {
    if (!C.scriptUrl) return Promise.reject(new Error('This opens soon. Please check back shortly.'));
    return fetch(C.scriptUrl, { method: 'POST', body: JSON.stringify(payload) })
      .then(function (r) { return r.json(); })
      .then(function (out) { if (!out || !out.ok) throw new Error((out && out.error) || 'Not saved'); return out; });
  };
  // Show what to pay, with the reason for each payment
  GKL.payments = function (box, pays) {
    var ol = GKL.el('ol', 'pay-list');
    pays.forEach(function (p) {
      var li = GKL.el('li');
      var h = GKL.el('p', 'pay-what'); h.appendChild(GKL.el('strong', null, p.what + ': ' + p.amount)); li.appendChild(h);
      li.appendChild(GKL.el('p', 'pay-why', p.why));
      var how = GKL.el('p', 'pay-how');
      if (p.link) { var a = GKL.el('a', 'btn btn-small', 'Pay ' + p.to); a.href = p.link; a.target = '_blank'; a.rel = 'noopener'; how.appendChild(a); }
      else if (p.bank) how.textContent = 'Bank transfer to ' + p.bank.name + ', sort code ' + p.bank.sortCode + ', account ' + p.bank.account + '.';
      else how.textContent = p.details || '';
      li.appendChild(how);
      if (p.reference && !p.link) { var r = GKL.el('p', 'pay-ref', 'Reference: '); r.appendChild(GKL.el('strong', null, p.reference)); li.appendChild(r); }
      ol.appendChild(li);
    });
    box.appendChild(ol);
  };
})();
