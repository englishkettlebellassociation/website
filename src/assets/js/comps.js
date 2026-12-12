/* Competitions page */
(function () {
  var G = window.GKL, el = G.el;
  G.data().then(function (d) {
    var today = new Date().toISOString().slice(0, 10);
    var up = d.competitions.filter(function (c) { return G.upcoming(c); });
    var past = d.competitions.filter(function (c) { return !G.upcoming(c) && c.status !== 'Cancelled'; }).reverse();
    var u = document.getElementById('upcoming'), p = document.getElementById('past'); u.innerHTML = ''; p.innerHTML = '';
    u.appendChild(up.length ? G.compList(up) : el('p', null, 'New dates are on their way. Check back soon.'));
    p.appendChild(past.length ? G.compList(past, true) : el('p', 'muted', 'None yet this season.'));
  }).catch(function () { G.failed(document.getElementById('upcoming')); document.getElementById('past').innerHTML = ''; });
})();
