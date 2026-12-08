'use strict';
/* ================= Economy pages: the world by continent, countries compared, one country ================= */
const ecoWaiting = intro => {
  if (!ECO_DATA.error) ecoLoad();
  return h('div', null, intro, card(null, null, h('div', { class: 'empty' }, ECO_DATA.error ? h('div', null, h('p', null, tr(ECO_DATA.error)), btn('Try again', 'play', () => { ECO_DATA.error = ''; App.render(); }, 'sm')) : tr('Loading economic data…')), null, 'c12'));
};
const ecoHeader = m => explainHeader(h('th', null, h('span', null, tr(m.label))), tr(m.label), [m.text, m.formula, m.src]);
const ecoChips = (items, current, pick) => h('div', { class: 'chips' }, items.map(([key, label]) => h('button', { type: 'button', class: 'chip tog' + (key === current ? ' on' : ''), onclick: () => pick(key) }, tr(label))));
const ecoOpen = iso => { ECO.country = iso; ecoSave(); hideTip(); App.go('country'); };
const ecoChange = () => { ecoSave(); hideTip(); App.render(); };
const yearIndex = () => { const Y = ECO_DATA.data.years, i = Y.indexOf(ECO.year); return i < 0 ? Y.length - 1 : i; };
const scopeChips = (current, pick) => ecoChips([['', 'World'], ...CONTINENTS], current, pick);
/* GDP, population and growth of a group of countries in one year; growth is weighted by GDP */
function ecoGroup(isos, i) {
  let gdp = 0, people = 0, weighted = 0, weight = 0, n = 0;
  for (const iso of isos) {
    const g = ecoValue(iso, 'gdp', i), p = ecoValue(iso, 'population', i), r = ecoValue(iso, 'growth', i);
    if (num(g)) { gdp += g; n++; if (num(p)) people += p; if (num(r)) { weighted += r * g; weight += g; } }
  }
  return { n, gdp: n ? gdp : null, population: people || null, perCapita: people ? gdp / people : null, growth: weight ? weighted / weight : null };
}
/* a sortable table of countries for one year */
function ecoTable(isos, keys) {
  const box = h('div', { class: 'tbl-wrap eco-years' });
  let index = ECO_DATA.data.years.length - 1;
  const paint = i => {
    index = i;
    const { key, dir } = ECO.sort;
    const rows = isos.map(iso => ({ iso, name: ecoName(iso), ...Object.fromEntries(keys.map(k => [k, ecoValue(iso, k, i)])) })).sort((a, b) => {
      const p = a[key], q = b[key];
      if (p == null || q == null) return (p == null) - (q == null) || a.name.localeCompare(b.name);
      return (typeof p === 'string' ? p.localeCompare(q) : p - q) * dir;
    });
    const sortable = (th, k, first) => { th.classList.add('srt'); th.addEventListener('click', () => { ECO.sort = { key: k, dir: ECO.sort.key === k ? -ECO.sort.dir : first }; ecoSave(); hideTip(); paint(index); }); if (ECO.sort.key === k) th.append(ECO.sort.dir === 1 ? ' ↑' : ' ↓'); return th; };
    const head = h('tr', null, sortable(h('th', null, tr('Country')), 'name', 1), keys.map(k => { const m = ecoMetric(k); return sortable(ecoHeader(m), k, m.kind === 'rank' ? 1 : -1); }));
    const top = box.scrollTop, left = box.scrollLeft;
    box.replaceChildren(h('table', { class: 'sp-tbl eco-tbl' }, h('thead', null, head), h('tbody', null, rows.map(r => h('tr', { class: 'company-row', onclick: () => ecoOpen(r.iso) },
      h('td', { class: 'notr' }, h('b', null, r.name)), keys.map(k => h('td', { class: 'notr eco-num' + (k === 'growth' ? ' ' + plClass(r[k]) : '') }, ecoFmt(ecoMetric(k), r[k]))))))));
    box.scrollTop = top; box.scrollLeft = left;
  };
  box.paint = paint;
  return box;
}

/* ---------- the world, continent by continent ---------- */
Views.world = () => {
  const intro = card('World economy', 'The whole world by continent and country. Move the year slider or press play; click a continent or a country to go deeper.', null, null, 'c12');
  if (!ECO_DATA.data) return ecoWaiting(intro);
  const D = ECO_DATA.data, scope = CONTINENTS.some(c => c[0] === ECO.world) ? ECO.world : '';
  const members = Object.fromEntries(CONTINENTS.map(([c]) => [c, ecoIsos(c)])), inScope = ecoIsos(scope);
  const kpiBox = h('div', { class: 'kpis' }), contBox = h('div', { class: 'eco-conts' }), tree = ecoTreemap(440);
  const gdp = ecoMetric('gdp'), bars = ecoBarList(gdp, [], 20), table = ecoTable(inScope, ['gdp', 'perCapita', 'growth', 'inflation', 'unemployment', 'debt', 'population', 'world']);
  const pickWorld = code => { ECO.world = code; ecoChange(); };
  const paint = i => {
    const all = ecoGroup(ecoIsos(''), i), here = ecoGroup(inScope, i);
    kpiBox.replaceChildren(
      kpi(tr('Nominal GDP') + ' · ' + contName(scope), ecoFmt(gdp, here.gdp), scope && all.gdp ? nf(here.gdp / all.gdp * 100, 1) + '% ' + tr('of the world') : D.years[i]),
      kpi(tr('Economic growth'), ecoFmt(ecoMetric('growth'), here.growth), tr('weighted by GDP')),
      kpi(tr('GDP per capita'), ecoFmt(ecoMetric('perCapita'), here.perCapita), D.years[i]),
      kpi(tr('Population'), ecoFmt(ecoMetric('population'), here.population), here.n + ' ' + tr('countries with data')));
    contBox.replaceChildren(...CONTINENTS.map(([code]) => {
      const g = ecoGroup(members[code], i), leader = members[code].filter(iso => num(ecoValue(iso, 'gdp', i))).sort((a, b) => ecoValue(b, 'gdp', i) - ecoValue(a, 'gdp', i))[0];
      return h('button', { type: 'button', class: 'eco-cont' + (scope === code ? ' on' : ''), style: { '--c': contColor(code) }, onclick: () => pickWorld(scope === code ? '' : code) },
        h('span', { class: 'eco-cont-n' }, contName(code)), h('b', { class: 'notr' }, ecoFmt(gdp, g.gdp)),
        h('small', null, (g.gdp && all.gdp ? nf(g.gdp / all.gdp * 100, 1) + '% ' + tr('of the world') : '—')),
        h('small', { class: 'notr ' + plClass(g.growth) }, num(g.growth) ? signedPct(g.growth / 100) : '—'),
        h('small', { class: 'muted notr' }, leader ? '№1 ' + ecoName(leader) : '—'));
    }));
    tree.paint(scope
      ? inScope.map(iso => ({ label: ecoName(iso), value: ecoValue(iso, 'gdp', i) || 0, color: contColor(scope), onclick: () => ecoOpen(iso) }))
      : CONTINENTS.flatMap(([code]) => members[code].map(iso => ({ label: ecoName(iso), value: ecoValue(iso, 'gdp', i) || 0, color: contColor(code), onclick: () => ecoOpen(iso) }))));
    bars.paint(inScope.map(iso => ({ label: ecoName(iso), value: ecoValue(iso, 'gdp', i), color: contColor(D.countries[iso].continent), onclick: () => ecoOpen(iso) })));
    table.paint(i);
  };
  const player = ecoPlayer(paint, yearIndex());
  const byContinent = key => CONTINENTS.map(([code]) => ({ name: contName(code), color: contColor(code), values: D.years.map((_, i) => ecoGroup(members[code], i)[key]) }));
  const gdpByCont = byContinent('gdp');
  const sums = D.years.map((_, i) => gdpByCont.reduce((a, s) => a + (s.values[i] || 0), 0));
  const shares = gdpByCont.map(s => ({ ...s, values: s.values.map((v, i) => sums[i] ? (v || 0) / sums[i] * 100 : null) }));
  const share = M('share', 'Share of world GDP', 'pct', '', ECO_WB, gdp.url);
  return h('div', null, intro,
    h('section', { class: 'card sc-bar eco-sticky' }, scopeChips(scope, pickWorld), player),
    kpiBox, contBox,
    card('Map of the world economy', 'Each rectangle is a country; the bigger it is, the larger its GDP in the chosen year.', h('div', null, tree, ecoSourceLine(gdp)), null, 'c12'),
    h('div', { class: 'grid' },
      card('Largest economies', 'Top 20 by nominal GDP in the chosen year. Click a country to open it.', h('div', null, bars, ecoSourceLine(gdp)), null, 'c6'),
      card('GDP by continent', 'Over 60 years. Early years include fewer countries, so part of the rise comes from better coverage.', h('div', null, ecoTime(gdp, D.years, gdpByCont, { type: 'stack', types: ['stack', 'line', 'bar'], height: 300 }), ecoSourceLine(gdp)), null, 'c6'),
      card('Share of world GDP', 'How the weight of each continent changed.', h('div', null, ecoTime(share, D.years, shares, { type: 'stack', types: ['stack', 'line'], height: 300 }), ecoSourceLine(gdp)), null, 'c6'),
      card('Growth by continent', 'Average real growth, weighted by the size of each economy.', h('div', null, ecoTime(ecoMetric('growth'), D.years, byContinent('growth'), { height: 300 }), ecoSourceLine(ecoMetric('growth'))), null, 'c6'),
      card('GDP per capita by continent', 'Total GDP divided by total population of the countries with data.', h('div', null, ecoTime(ecoMetric('perCapita'), D.years, byContinent('perCapita'), { height: 300 }), ecoSourceLine(ecoMetric('perCapita'))), null, 'c6'),
      card('Population by continent', 'Residents of the countries with GDP data.', h('div', null, ecoTime(ecoMetric('population'), D.years, byContinent('population'), { type: 'stack', types: ['stack', 'line'], height: 300 }), ecoSourceLine(ecoMetric('population'))), null, 'c6')),
    card('All countries', 'Click a column to sort and a country to open its page. The year follows the slider above.', table, null, 'c12'));
};

/* ---------- countries compared ---------- */
Views.economy = () => {
  const intro = card('Compare countries', 'Add up to eight countries from anywhere in the world, then switch indicator, zoom the charts and play through the years.', null, null, 'c12');
  if (!ECO_DATA.data) return ecoWaiting(intro);
  const D = ECO_DATA.data, m = ecoMetric(ECO.metric);
  ECO.picked = ECO.picked.filter(([iso]) => D.countries[iso]);
  const from = D.years.includes(ECO.from) ? ECO.from : D.years[0], start = D.years.indexOf(from), years = D.years.slice(start);
  const color = slot => `var(--eco${slot + 1})`;
  const series = key => ECO.picked.map(([iso, slot]) => ({ name: ecoName(iso), color: color(slot), values: ecoSeries(iso, key).slice(start) }));
  const addCountry = iso => {
    if (!iso || ECO.picked.length >= ECO_MAX || ECO.picked.some(p => p[0] === iso)) return;
    ECO.picked.push([iso, [...Array(ECO_MAX).keys()].find(s => !ECO.picked.some(p => p[1] === s))]); ecoChange();   // a country keeps its colour while it stays
  };
  const add = h('select', { class: 'sel csel', id: 'ecoAdd', onchange: e => addCountry(e.currentTarget.value) }, h('option', { value: '' }, tr('Add a country…')),
    CONTINENTS.map(([code]) => h('optgroup', { label: contName(code) }, ecoIsos(code).filter(iso => !ECO.picked.some(p => p[0] === iso)).map(iso => h('option', { value: iso }, ecoName(iso))))));
  add.disabled = ECO.picked.length >= ECO_MAX;
  const since = selectEl([[D.years[0], tr('Last 60 years')], ...[1980, 1990, 2000, 2010, 2015].map(y => [y, tr('Since') + ' ' + y])], from, v => { ECO.from = Number(v); ecoChange(); }, 'sel csel');
  since.id = 'ecoFrom';
  const legend = h('div', { class: 'chips eco-legend' }, ECO.picked.map(([iso, slot]) => h('span', { class: 'chip' }, h('i', { class: 'eco-key', style: { background: color(slot) } }),
    h('a', { href: '#/country', class: 'notr', onclick: e => { e.preventDefault(); ecoOpen(iso); } }, ecoName(iso)),
    h('button', { type: 'button', class: 'chip-x', title: tr('Remove'), onclick: () => { ECO.picked = ECO.picked.filter(p => p[0] !== iso); ecoChange(); } }, '×'))));

  const scope = CONTINENTS.some(c => c[0] === ECO.scope) ? ECO.scope : '', inScope = ecoIsos(scope);
  const slotOf = iso => ECO.picked.find(p => p[0] === iso);
  const group = () => [...new Set([...inScope, ...ECO.picked.map(p => p[0])])];
  const bars = ecoBarList(m, [], 15), bubbles = ecoBubbles(), table = ecoTable(inScope, ['gdp', 'perCapita', 'growth', 'debt', 'balance', 'inflation', 'unemployment', 'exports', 'world', 'rank']);
  const axisKeys = ['perCapita', 'ppp', 'gdp', 'population', 'growth', 'debt', 'balance', 'inflation', 'unemployment', 'exports', 'investment', 'services', 'industry', 'agriculture'];
  const bx = ecoMetric(ECO.bx), by = ecoMetric(ECO.by);
  const paint = i => {
    bars.paint(group().map(iso => ({ label: ecoName(iso), value: ecoValue(iso, m.key, i), mark: !!slotOf(iso), color: slotOf(iso) ? color(slotOf(iso)[1]) : 'var(--muted)', onclick: () => ecoOpen(iso) })));
    bubbles.paint({ mx: bx, my: by, onclick: ecoOpen, points: group().map(iso => ({ iso, label: ecoName(iso), x: ecoValue(iso, bx.key, i), y: ecoValue(iso, by.key, i), size: ecoValue(iso, 'gdp', i), mark: !!slotOf(iso), color: slotOf(iso) ? color(slotOf(iso)[1]) : contColor(D.countries[iso].continent) }))
      .filter(p => num(p.x) && num(p.y) && num(p.size)) });
    table.paint(i);
  };
  const player = ecoPlayer(paint, yearIndex());
  const axisSelect = (id, value, set) => { const s = selectEl(axisKeys.map(k => [k, tr(ecoMetric(k).label)]), value, v => { set(v); ecoChange(); }, 'sel csel'); s.id = id; return s; };
  const mini = ['gdp', 'perCapita', 'growth', 'debt', 'balance', 'inflation', 'unemployment', 'account', 'exports'].filter(k => k !== m.key);
  const none = h('div', { class: 'empty' }, tr('Add a country to draw the chart.'));
  return h('div', null, intro,
    h('section', { class: 'card sc-bar' }, ecoChips(ECO_METRICS.map(x => [x.key, x.label]), m.key, k => { ECO.metric = k; ecoChange(); }),
      h('div', { class: 'row' }, add, since, h('span', { class: 'sp' }), h('span', { class: 'muted small notr' }, ECO.picked.length + ' / ' + ECO_MAX)), legend),
    card(tr(m.label), tr(m.text), h('div', null, ECO.picked.length ? ecoTime(m, years, series(m.key), { height: 340 }) : none, ecoSourceLine(m)), null, 'c12'),
    ECO.picked.length ? h('div', { class: 'grid' }, mini.map(k => { const x = ecoMetric(k); return card(tr(x.label), null, h('div', null, ecoTime(x, years, series(k), { height: 200 }), ecoSourceLine(x)), btn('Enlarge', 'up', () => { ECO.metric = k; ecoChange(); scrollTo({ top: 0, behavior: 'smooth' }); }, 'sm ghost'), 'c6'); })) : null,
    h('section', { class: 'card sc-bar eco-sticky' }, h('div', { class: 'muted small' }, tr('The charts below show one year. Choose the group and play:')), scopeChips(scope, c => { ECO.scope = c; ecoChange(); }), player),
    h('div', { class: 'grid' },
      card('Ranking', tr('Highest values of the chosen indicator; your countries are highlighted.') + ' ' + tr(m.label), h('div', null, bars, ecoSourceLine(m)), null, 'c6'),
      card('Relationship between two indicators', 'Each circle is a country, as large as its GDP. Click a circle to open the country.', h('div', null,
        h('div', { class: 'row' }, field('Horizontal axis', axisSelect('ecoBx', bx.key, v => ECO.bx = v)), field('Vertical axis', axisSelect('ecoBy', by.key, v => ECO.by = v))), bubbles, ecoSourceLine(bx, by)), null, 'c6')),
    card('Table of countries', 'Click a column to sort and a country to open its page. A dash means the sources have no figure for that year.', table, null, 'c12'));
};

/* ---------- one country over time ---------- */
Views.country = () => {
  const intro = card('Country profile', 'Choose a country to see its economy from many angles, year by year.', null, null, 'c12');
  if (!ECO_DATA.data) return ecoWaiting(intro);
  const D = ECO_DATA.data, iso = D.countries[ECO.country] ? ECO.country : 'ROU', c = D.countries[iso], name = ecoName(iso);
  const pick = h('select', { class: 'sel csel', id: 'ecoCountry', onchange: e => { ECO.country = e.currentTarget.value; ecoChange(); } },
    CONTINENTS.map(([code]) => h('optgroup', { label: contName(code) }, ecoIsos(code).map(k => h('option', { value: k }, ecoName(k))))));
  pick.value = iso;
  const latest = key => { for (let i = D.years.length - 1; i >= 0; i--) if (num(ecoValue(iso, key, i))) return i; return -1; };
  const first = Math.max(0, D.years.findIndex((_, i) => ECO_METRICS.some(m => num(ecoValue(iso, m.key, i)))));
  const years = D.years.slice(first);
  const one = (key, color = 'var(--eco1)', label) => ({ name: label || name, color, values: ecoSeries(iso, key).slice(first) });
  const kpis = h('div', { class: 'kpis' }, ['gdp', 'perCapita', 'growth', 'world', 'rank', 'debt', 'balance', 'inflation', 'unemployment', 'population'].map(key => {
    const m = ecoMetric(key), i = latest(key), v = i < 0 ? null : ecoValue(iso, key, i), before = i > 0 ? ecoValue(iso, key, i - 1) : null;
    let sub = i < 0 ? tr('No data') : String(D.years[i]);
    if (i >= 0 && m.kind === 'rank') sub += ' · ' + tr('of') + ' ' + (key === 'world' ? D.worldCount[i] : D.continentCount[c.continent][i]);
    else if (num(v) && num(before)) sub += ' · ' + (m.kind === 'pct' ? (v >= before ? '▲ ' : '▼ ') + nf(Math.abs(v - before), 1) + ' pp' : before ? signedPct(v / before - 1) : '');
    return kpi(tr(m.label), ecoFmt(m, v), sub);
  }));
  const peers = ecoIsos(c.continent);
  /* the country next to the middle value of its continent: is it above or below the typical neighbour? */
  const median = key => D.years.slice(first).map((_, j) => { const v = peers.map(p => ecoValue(p, key, j + first)).filter(num).sort((a, b) => a - b); return v.length >= 3 ? (v[Math.floor((v.length - 1) / 2)] + v[Math.ceil((v.length - 1) / 2)]) / 2 : null; });
  const typical = tr('Typical in') + ' ' + contName(c.continent);
  const chart = (title, sub, m, series, opts, cls = 'c6') => card(title, sub, h('div', null, ecoTime(m, years, series, { height: 240, ...opts }), ecoSourceLine(...(opts?.sources || [m]))), null, cls);
  const single = (key, opts = {}, cls) => { const m = ecoMetric(key); return chart(tr(m.label), tr(m.text), m, [one(key)], opts, cls); };
  const versus = key => { const m = ecoMetric(key); return chart(tr(m.label), tr(m.text), m, [one(key), { name: typical, color: 'var(--muted)', values: median(key) }], {}); };
  const pctOf = (label, keys) => M(label, label, 'pct', '', ECO_WB, ecoMetric(keys).url);
  const topic = (label, ...cards) => [h('h2', { class: 'eco-topic' }, tr(label)), h('div', { class: 'grid' }, cards)];
  const neighbours = h('div'), bars = ecoBarList(ecoMetric('gdp'), [], 10), structure = h('div', { class: 'eco-struct' });
  const paintYear = i => {
    bars.paint(peers.map(p => ({ label: ecoName(p), value: ecoValue(p, 'gdp', i), mark: p === iso, color: p === iso ? 'var(--eco1)' : 'var(--muted)', onclick: () => { ECO.country = p; ecoChange(); } })));
    const parts = [['agriculture', 'Agriculture', 'var(--eco6)'], ['industry', 'Industry', 'var(--eco2)'], ['services', 'Services', 'var(--eco1)']].map(([k, l, col]) => [l, ecoValue(iso, k, i), col]);
    const known = parts.every(p => num(p[1])), other = known ? Math.max(0, 100 - parts.reduce((a, p) => a + p[1], 0)) : null;
    if (known) parts.push(['Other (taxes on products)', other, 'var(--muted)']);
    structure.replaceChildren(known ? h('div', null, h('div', { class: 'eco-stackbar notr' }, parts.map(([l, v, col]) => h('i', { style: { width: v + '%', background: col }, title: tr(l) + ' ' + nf(v, 1) + '%' }))),
      parts.map(([l, v, col]) => h('div', { class: 'eco-struct-row' }, h('i', { class: 'eco-key', style: { background: col } }), h('span', null, tr(l)), h('b', { class: 'notr' }, nf(v, 1) + '%')))) : h('div', { class: 'empty' }, tr('No data for this period.')));
  };
  const player = ecoPlayer(paintYear, yearIndex());
  const sectorsSeries = [one('agriculture', 'var(--eco6)', tr('Agriculture')), one('industry', 'var(--eco2)', tr('Industry')), one('services', 'var(--eco1)', tr('Services'))];
  const tableKeys = ['gdp', 'perCapita', 'growth', 'world', 'rank', 'debt', 'balance', 'inflation', 'unemployment', 'population', 'exports', 'imports', 'account'];
  const rows = [...D.years.keys()].reverse().filter(i => i >= first).map(i => h('tr', null, h('td', { class: 'notr' }, h('b', null, String(D.years[i]))),
    tableKeys.map(k => { const old = k === 'debt' && c.debtOld?.includes(i);
      return h('td', { class: 'notr eco-num' + (k === 'growth' ? ' ' + plClass(ecoValue(iso, k, i)) : ''), title: old ? tr('IMF historical database') : null }, ecoFmt(ecoMetric(k), ecoValue(iso, k, i)) + (old ? ' *' : '')); })));
  return h('div', null, intro,
    h('section', { class: 'card sc-bar' }, h('div', { class: 'row' }, field('Country', pick), h('span', { class: 'chip', style: { '--c': contColor(c.continent) } }, h('i', { class: 'eco-key', style: { background: contColor(c.continent) } }), contName(c.continent)),
      h('span', { class: 'sp' }), btn('Compare', 'matrix', () => { if (!ECO.picked.some(p => p[0] === iso)) { if (ECO.picked.length >= ECO_MAX) ECO.picked.pop(); ECO.picked.push([iso, [...Array(ECO_MAX).keys()].find(s => !ECO.picked.some(p => p[1] === s))]); } ecoSave(); App.go('economy'); }, 'sm'),
      h('span', { class: 'muted small' }, tr('Updated') + ' ', h('span', { class: 'notr' }, new Date(D.at).toLocaleDateString(I18N.locale))))),
    kpis,
    ...topic('Size and growth', single('gdp', { types: ['line', 'bar'] }), single('growth', { type: 'bar', types: ['bar', 'line'] }), versus('perCapita'), versus('ppp'), single('world'), single('rank')),
    ...topic('Public finances', versus('debt'), single('balance', { type: 'bar', types: ['bar', 'line'] })),
    ...topic('Prices, jobs and people', versus('inflation'), versus('unemployment'), single('population')),
    ...topic('Trade and money from abroad',
      chart(tr('Exports and imports (% of GDP)'), tr('When imports are above exports, the country buys more than it sells.'), pctOf('Share of GDP', 'exports'), [one('exports', 'var(--eco1)', tr('Exports (% of GDP)')), one('imports', 'var(--eco2)', tr('Imports (% of GDP)'))], {}),
      single('account', { type: 'bar', types: ['bar', 'line'] }), versus('investment'), single('fdi', { type: 'bar', types: ['bar', 'line'] })),
    h('h2', { class: 'eco-topic' }, tr('Structure of the economy')),
    chart(tr('What the economy is made of'), tr(ecoMetric('services').text), pctOf('Share of GDP', 'services'), sectorsSeries, { type: 'stack', types: ['stack', 'line'], height: 280, sources: [ecoMetric('services')] }, 'c12'),
    h('section', { class: 'card sc-bar eco-sticky' }, h('div', { class: 'muted small' }, tr('One year at a time: move the slider or press play.')), player),
    h('div', { class: 'grid' },
      card('Sectors in the chosen year', null, h('div', null, structure, ecoSourceLine(ecoMetric('services'))), null, 'c6'),
      card('Place among neighbours', tr('Largest economies of the same continent in the chosen year.') + ' ' + contName(c.continent), h('div', null, bars, ecoSourceLine(ecoMetric('gdp'))), null, 'c6')),
    card('Year by year', '* Debt from the IMF historical database.', h('div', { class: 'tbl-wrap eco-years' }, h('table', { class: 'sp-tbl eco-tbl' }, h('thead', null, h('tr', null, h('th', null, tr('Year')), tableKeys.map(k => ecoHeader(ecoMetric(k))))), h('tbody', null, rows))), null, 'c12'));
};
