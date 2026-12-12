/* Home page: next competitions and league leaders */
(function () {
  var G = window.GKL, el = G.el;
  G.data().then(function (d) {
    var today = new Date().toISOString().slice(0, 10);
    var next = d.competitions.filter(function (c) { return G.upcoming(c) && c.status !== 'Cancelled'; }).slice(0, 3);
    var box = document.getElementById('next'); box.innerHTML = '';
    if (!next.length) box.appendChild(el('p', null, 'New dates are on their way. Check back soon, or follow us on Facebook.'));
    else box.appendChild(G.compList(next));
    var seasons = Object.keys(d.table || {}).sort().reverse(), lb = document.getElementById('leaders'); lb.innerHTML = '';
    var t = seasons.length ? d.table[seasons[0]] : null;
    if (!t || !t.clubs.length) { lb.appendChild(el('p', null, 'The table starts with the season’s first results.')); return; }
    lb.appendChild(el('p', 'muted', 'Clubs, ' + seasons[0] + ' season. Tables for each level are on the results page.'));
    lb.appendChild(G.leagueTable(t.clubs.slice(0, 5), true));
  }).catch(function () { G.failed(document.getElementById('next')); document.getElementById('leaders').innerHTML = ''; });
})();
