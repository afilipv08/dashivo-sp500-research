'use strict';
/* ================= Economy: yearly indicators of the European countries (World Bank + IMF), compared and per country ================= */
Object.assign(ICONS, { bank: '<path d="M3 9.5L12 4l9 5.5z"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20.5h18"/>' });
const ECO_URL = 'https://afilipv08.github.io/dashivo-sp500-research/data/economy.json';
const ECO_KEY = 'dashivo-sp500-economy';
const ECO_MAX = 8;   // one fixed colour per compared country; more lines than this cannot be told apart
const ECO_WB = 'World Bank, World Development Indicators';
const ECO_METRICS = [
  { key: 'gdp', label: 'Nominal GDP', text: 'Everything the economy produced in a year, in current US dollars (not adjusted for inflation).', formula: null, src: ECO_WB, url: 'https://data.worldbank.org/indicator/NY.GDP.MKTP.CD' },
  { key: 'world', label: 'World position', rank: true, text: 'Place by nominal GDP among all countries with data that year; 1 is the largest. Earlier years rank fewer countries.', formula: null, src: 'Calculated by the dashboard from World Bank GDP data', url: 'https://data.worldbank.org/indicator/NY.GDP.MKTP.CD' },
  { key: 'europe', label: 'Position in Europe', rank: true, text: 'Place by nominal GDP among the European countries with data that year, Russia and Turkey included; 1 is the largest.', formula: null, src: 'Calculated by the dashboard from World Bank GDP data', url: 'https://data.worldbank.org/indicator/NY.GDP.MKTP.CD' },
  { key: 'perCapita', label: 'GDP per capita', text: 'Nominal GDP divided by the population, in current US dollars.', formula: 'Nominal GDP / Population', src: ECO_WB, url: 'https://data.worldbank.org/indicator/NY.GDP.PCAP.CD' },
  { key: 'growth', label: 'Economic growth', pct: true, text: 'How much the volume of production changed from the year before, with price changes removed.', formula: 'Real GDP this year / Real GDP last year − 1', src: ECO_WB, url: 'https://data.worldbank.org/indicator/NY.GDP.MKTP.KD.ZG' },
  { key: 'debt', label: 'Public debt (% of GDP)', pct: true, text: 'Gross debt of the government compared with the size of the economy. Older years come from a historical database that may define debt differently; recent years can be estimates.', formula: 'Government gross debt / Nominal GDP', src: 'IMF: World Economic Outlook and Historical Public Debt database', url: 'https://www.imf.org/external/datamapper/GGXWDG_NGDP@WEO' }
];
const ecoMetric = key => ECO_METRICS.find(m => m.key === key) || ECO_METRICS[0];
const ECO = Object.assign({ metric: 'gdp', picked: [['ROU', 0], ['POL', 1], ['HUN', 2], ['CZE', 3], ['BGR', 4]], from: 1990, year: null, country: 'ROU', sort: { key: 'gdp', dir: -1 } }, store.get(ECO_KEY, {}) || {});
const ECO_DATA = { data: null, loading: false, error: '' };
const ecoSave = () => store.set(ECO_KEY, ECO);

async function ecoLoad() {
  if (ECO_DATA.data || ECO_DATA.loading) return;
  ECO_DATA.loading = true;
  try {
    const response = await fetch((window.dashboardStatic ? 'data/economy.json' : ECO_URL) + '?t=' + Date.now(), { cache: 'no-store' });
    if (!response.ok) throw Error(String(response.status));
    ECO_DATA.data = await response.json();
  } catch (e) { ECO_DATA.error = 'Economic data is unavailable right now.'; }
  ECO_DATA.loading = false;
  if (['economy', 'country'].includes(App.route())) App.render();
}
function ecoName(iso) {
  const c = ECO_DATA.data.countries[iso];
  try { return new Intl.DisplayNames([I18N.locale], { type: 'region' }).of(c.iso2) || c.name; } catch (e) { return c.name; }
}
const ecoSorted = () => Object.keys(ECO_DATA.data.countries).sort((a, b) => ecoName(a).localeCompare(ecoName(b), I18N.locale));
function ecoFmt(m, v) {
  if (!num(v)) return '—';
  if (m.rank) return '#' + v;
  if (m.pct) return nf(v, 1) + '%';
  if (m.key === 'perCapita') return '$' + nf(v, 0);
  return Math.abs(v) >= 1e12 ? '$' + nf(v / 1e12) + ' T' : Math.abs(v) >= 1e9 ? '$' + nf(v / 1e9, 1) + ' B' : '$' + nf(v / 1e6, 0) + ' M';
}
const ecoAxis = (m, v) => m.rank ? '#' + v : m.pct ? nf(v, 0) + '%' : v === 0 ? '0' : Math.abs(v) >= 1e12 ? nf(v / 1e12, 1) + ' T' : Math.abs(v) >= 1e9 ? nf(v / 1e9, 0) + ' B' : Math.abs(v) >= 1e6 ? nf(v / 1e6, 0) + ' M' : nf(v / 1e3, 0) + ' K';
function ecoTicks(lo, hi, rank) {
  if (hi === lo) { hi += 1; lo -= rank ? 0 : 1; }
  const raw = (hi - lo) / 4, base = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(s => s * base).find(s => s >= raw);
  const s = rank ? Math.max(1, Math.round(step)) : step, out = [];
  for (let v = Math.floor(lo / s) * s; v < hi + s - 1e-9; v += s) out.push(+v.toFixed(6));
  if (rank) { out[0] = Math.max(1, out[0]); return [...new Set(out)]; }
  return out;
}
/* line chart: series = [{ name, color, values }] over `years`; one value axis; hovering shows every series in that year */
function ecoChart(m, years, series, height = 320) {
  const box = h('div', { class: 'eco-chart notr' });
  const draw = () => {
    const W = box.clientWidth; if (!W) return;
    const all = series.flatMap(s => s.values).filter(num);
    if (!all.length) { box.replaceChildren(h('div', { class: 'empty' }, tr('No data for this period.'))); return; }
    const H = height, L = 52, R = 12, T = 10, B = 24;
    let lo = Math.min(...all), hi = Math.max(...all);
    if (!m.rank) { lo = Math.min(0, lo); hi = Math.max(0, hi); }
    const ticks = ecoTicks(lo, hi, m.rank); lo = ticks[0]; hi = ticks[ticks.length - 1];
    const x = i => L + (years.length > 1 ? i / (years.length - 1) : .5) * (W - L - R);
    const y = v => T + (m.rank ? (v - lo) / (hi - lo || 1) : 1 - (v - lo) / (hi - lo || 1)) * (H - T - B);   // rank 1 on top
    let svg = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(tr(m.label))}">`;
    for (const t of ticks) svg += `<line class="${t === 0 && !m.rank ? 'eco-zero' : 'eco-grid'}" x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/><text x="${L - 6}" y="${y(t) + 3.5}" text-anchor="end">${esc(ecoAxis(m, t))}</text>`;
    const every = Math.max(1, Math.ceil(years.length / Math.max(2, Math.floor((W - L) / 56))));
    years.forEach((yr, i) => { if ((years.length - 1 - i) % every === 0) svg += `<text x="${x(i)}" y="${H - 6}" text-anchor="${i === years.length - 1 ? 'end' : 'middle'}">${yr}</text>`; });
    for (const s of series) {
      let d = '', pen = false;
      s.values.forEach((v, i) => { if (!num(v)) { pen = false; return; } d += (pen ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1); pen = true; });
      svg += `<path class="eco-line" d="${d}" style="stroke:${s.color}"/>`;
      s.values.forEach((v, i) => { if (num(v) && !num(s.values[i - 1]) && !num(s.values[i + 1])) svg += `<circle cx="${x(i)}" cy="${y(v)}" r="3" style="fill:${s.color}"/>`; });   // a lone year still shows
    }
    svg += `<line class="eco-cross" y1="${T}" y2="${H - B}" visibility="hidden"/></svg>`;
    box.innerHTML = svg;
    const el = box.firstChild, cross = el.querySelector('.eco-cross');
    tipBind(el, e => {
      const px = e.clientX - el.getBoundingClientRect().left, i = clamp(Math.round((px - L) / (W - L - R) * (years.length - 1)), 0, years.length - 1);
      cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.setAttribute('visibility', 'visible');
      const rows = [...series].sort((a, b) => (num(b.values[i]) ? (m.rank ? -b.values[i] : b.values[i]) : -Infinity) - (num(a.values[i]) ? (m.rank ? -a.values[i] : a.values[i]) : -Infinity))
        .map(s => `<div class="tr"><span><i class="eco-key" style="background:${s.color}"></i>${esc(s.name)}</span><b>${esc(ecoFmt(m, s.values[i]))}</b></div>`);
      return `<b>${esc(tr(m.label))} · ${years[i]}</b>` + rows.join('');
    });
    el.addEventListener('mouseleave', () => cross.setAttribute('visibility', 'hidden'));
  };
  box.style.minHeight = height + 'px';
  let width = 0;
  new ResizeObserver(() => { if (box.clientWidth !== width) { width = box.clientWidth; draw(); } }).observe(box);
  return box;
}
const ecoSourceLine = m => h('p', { class: 'muted small' }, tr('Sources:') + ' ', h('a', { href: m.url, target: '_blank', rel: 'noopener' }, tr(m.src)));
const ecoWaiting = intro => {
  if (!ECO_DATA.error) ecoLoad();
  return h('div', null, intro, card(null, null, h('div', { class: 'empty' }, ECO_DATA.error ? h('div', null, h('p', null, tr(ECO_DATA.error)), btn('Try again', 'play', () => { ECO_DATA.error = ''; App.render(); }, 'sm')) : tr('Loading economic data…')), null, 'c12'));
};
const ecoHeader = (m, extra) => explainHeader(h('th', extra || null, h('span', null, tr(m.label))), tr(m.label), [m.text, m.formula, m.src]);
const ecoChips = (items, current, pick) => h('div', { class: 'chips' }, items.map(([key, label]) => h('button', { type: 'button', class: 'chip tog' + (key === current ? ' on' : ''), onclick: () => pick(key) }, tr(label))));

/* ---------- Europe compared ---------- */
Views.economy = () => {
  const intro = card('Europe compared', 'Pick an indicator and up to eight countries; move over the chart to read any year. The table below ranks every European country in the year you choose.', null, null, 'c12');
  if (!ECO_DATA.data) return ecoWaiting(intro);
  const D = ECO_DATA.data, m = ecoMetric(ECO.metric), last = D.years[D.years.length - 1];
  ECO.picked = ECO.picked.filter(([iso]) => D.countries[iso]);
  const from = D.years.includes(ECO.from) ? ECO.from : D.years[0], start = D.years.indexOf(from), years = D.years.slice(start);
  const series = ECO.picked.map(([iso, slot]) => ({ name: ecoName(iso), color: `var(--eco${slot + 1})`, values: D.countries[iso][m.key].slice(start) }));
  const change = () => { ecoSave(); App.render(); };
  const add = selectEl(ecoSorted().filter(iso => !ECO.picked.some(p => p[0] === iso)).map(iso => [iso, ecoName(iso)]), '', iso => {
    if (!iso) return;
    const slot = [...Array(ECO_MAX).keys()].find(s => !ECO.picked.some(p => p[1] === s));   // a country keeps its colour while it stays
    ECO.picked.push([iso, slot]); change();
  }, 'sel csel', tr('Add a country…'));
  add.id = 'ecoAdd'; add.disabled = ECO.picked.length >= ECO_MAX;
  const since = selectEl([[D.years[0], tr('Last 60 years')], ...[1980, 1990, 2000, 2010, 2015].map(y => [y, tr('Since') + ' ' + y])], from, v => { ECO.from = Number(v); change(); }, 'sel csel');
  since.id = 'ecoFrom';
  const legend = h('div', { class: 'chips eco-legend' }, ECO.picked.map(([iso, slot]) => h('span', { class: 'chip' }, h('i', { class: 'eco-key', style: { background: `var(--eco${slot + 1})` } }),
    h('a', { href: '#/country', class: 'notr', onclick: e => { e.preventDefault(); ECO.country = iso; ecoSave(); App.go('country'); } }, ecoName(iso)),
    h('button', { type: 'button', class: 'chip-x', title: tr('Remove'), onclick: () => { ECO.picked = ECO.picked.filter(p => p[0] !== iso); change(); } }, '×'))));

  const year = D.years.includes(ECO.year) ? ECO.year : last, yi = D.years.indexOf(year);
  const tableBox = h('div');
  const drawTable = () => {
    const { key, dir } = ECO.sort;
    const rows = Object.keys(D.countries).map(iso => ({ iso, name: ecoName(iso), ...Object.fromEntries(ECO_METRICS.map(x => [x.key, D.countries[iso][x.key][yi]])) }))
      .sort((a, b) => {
        const p = a[key], q = b[key];
        if (p == null || q == null) return (p == null) - (q == null) || a.name.localeCompare(b.name);
        return (typeof p === 'string' ? p.localeCompare(q) : p - q) * dir;
      });
    const sortBy = (th, k, firstDir) => { th.classList.add('srt'); th.addEventListener('click', () => { ECO.sort = { key: k, dir: ECO.sort.key === k ? -ECO.sort.dir : firstDir }; ecoSave(); $('#tip').style.opacity = 0; drawTable(); }); if (ECO.sort.key === k) th.append(ECO.sort.dir === 1 ? ' ↑' : ' ↓'); return th; };
    const head = h('tr', null, sortBy(h('th', null, tr('Country')), 'name', 1), ECO_METRICS.map(x => sortBy(ecoHeader(x), x.key, x.rank ? 1 : -1)));
    tableBox.replaceChildren(h('div', { class: 'tbl-wrap' }, h('table', { class: 'sp-tbl eco-tbl' }, h('thead', null, head), h('tbody', null, rows.map(r => h('tr', { class: 'company-row', onclick: () => { ECO.country = r.iso; ecoSave(); App.go('country'); } },
      h('td', { class: 'notr' }, h('b', null, r.name)), ECO_METRICS.map(x => h('td', { class: 'notr eco-num' + (x.key === 'growth' ? ' ' + plClass(r[x.key]) : '') }, ecoFmt(x, r[x.key])))))))));
  };
  drawTable();
  const yearSel = selectEl([...D.years].reverse(), year, v => { ECO.year = Number(v); change(); }, 'sel csel'); yearSel.id = 'ecoYear';
  return h('div', null, intro,
    h('section', { class: 'card sc-bar' }, ecoChips(ECO_METRICS.map(x => [x.key, x.label]), m.key, k => { ECO.metric = k; change(); }),
      h('div', { class: 'row' }, add, since, h('span', { class: 'sp' }), h('span', { class: 'muted small' }, nf(ECO.picked.length) + ' / ' + ECO_MAX)), legend),
    card(tr(m.label), tr(m.text), h('div', null, series.length ? ecoChart(m, years, series, 340) : h('div', { class: 'empty' }, tr('Add a country to draw the chart.')), ecoSourceLine(m)), null, 'c12'),
    card('All European countries', 'Click a column to sort and a country to open its page. A dash means the sources have no figure for that year.', h('div', null,
      h('div', { class: 'row eco-year' }, field('Year', yearSel), h('span', { class: 'muted small' }, tr('Countries ranked that year') + ': ' + (D.europeCount[yi] ?? '—') + ' ' + tr('in Europe') + ', ' + (D.worldCount[yi] ?? '—') + ' ' + tr('in the world'))), tableBox), null, 'c12'));
};

/* ---------- one country over time ---------- */
Views.country = () => {
  const intro = card('Country profile', 'Choose a country to follow every indicator year by year.', null, null, 'c12');
  if (!ECO_DATA.data) return ecoWaiting(intro);
  const D = ECO_DATA.data, iso = D.countries[ECO.country] ? ECO.country : 'ROU', c = D.countries[iso];
  const pick = selectEl(ecoSorted().map(k => [k, ecoName(k)]), iso, v => { ECO.country = v; ecoSave(); App.render(); }, 'sel csel'); pick.id = 'ecoCountry';
  const latest = key => { for (let i = D.years.length - 1; i >= 0; i--) if (num(c[key][i])) return [c[key][i], D.years[i], i]; return [null, null, -1]; };
  const first = D.years.findIndex((_, i) => ECO_METRICS.some(m => num(c[m.key][i])));
  const years = D.years.slice(Math.max(0, first));
  const kpis = h('div', { class: 'kpis' }, ECO_METRICS.map(m => {
    const [v, year, i] = latest(m.key);
    const of = m.rank && i >= 0 ? ' · ' + tr('of') + ' ' + (m.key === 'world' ? D.worldCount : D.europeCount)[i] : '';
    return kpi(tr(m.label), ecoFmt(m, v), year ? year + of : tr('No data'));
  }));
  const charts = ECO_METRICS.map(m => card(tr(m.label), tr(m.text), h('div', null, ecoChart(m, years, [{ name: ecoName(iso), color: 'var(--eco1)', values: c[m.key].slice(Math.max(0, first)) }], 220), ecoSourceLine(m)), null, 'c6'));
  const rows = [...D.years.keys()].reverse().filter(i => i >= first).map(i => h('tr', null, h('td', { class: 'notr' }, h('b', null, String(D.years[i]))),
    ECO_METRICS.map(m => h('td', { class: 'notr eco-num' + (m.key === 'growth' ? ' ' + plClass(c.growth[i]) : ''), title: m.key === 'debt' && c.debtSource[i] === 'hist' ? tr('IMF historical database') : null },
      ecoFmt(m, c[m.key][i]) + (m.key === 'debt' && c.debtSource[i] === 'hist' ? ' *' : '')))));
  return h('div', null, intro,
    h('section', { class: 'card sc-bar' }, h('div', { class: 'row' }, field('Country', pick), h('span', { class: 'sp' }), h('span', { class: 'muted small' }, tr('Updated') + ' ', h('span', { class: 'notr' }, new Date(D.at).toLocaleDateString(I18N.locale))))),
    kpis, h('div', { class: 'grid' }, charts),
    card('Year by year', '* Debt from the IMF historical database.', h('div', { class: 'tbl-wrap eco-years' }, h('table', { class: 'sp-tbl eco-tbl' }, h('thead', null, h('tr', null, h('th', null, tr('Year')), ECO_METRICS.map(m => ecoHeader(m)))), h('tbody', null, rows))), null, 'c12'));
};
