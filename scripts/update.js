// bjk-spor veri hattı: Drive'daki Excel'leri indirir, okur ve docs/data altına JSON yazar.
// Fikstür için ücretsiz ESPN (futbol) ve EuroLeague (basketbol) servisleri kullanılır.
// İsteğe bağlı: API_SPORTS_KEY + USE_API_SPORTS=1 ise API-Sports'tan çeker.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const JSZip = require('jszip');
const X = require('./excel.js');
const { widgetResults } = require('./widget-sonuclari.js');
const PN = require('../docs/player-names.js');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'docs', 'data');
const SOURCES = JSON.parse(fs.readFileSync(path.join(ROOT, 'sources.json'), 'utf8'));
const DETAILS_FILE = path.join(ROOT, 'kaynak', 'futbol-mac-detaylari.json');
const FOOTBALL_DETAILS = fs.existsSync(DETAILS_FILE) ? JSON.parse(fs.readFileSync(DETAILS_FILE, 'utf8')) : [];
const API_KEY = process.env.API_SPORTS_KEY || '';
const FORCE_API = /^(1|true)$/i.test(process.env.FORCE_API || '');
const API_EVERY_H = 6;
fs.mkdirSync(OUT, { recursive: true });

const log = (...a) => console.log('[bjk]', ...a);
const readJSON = f => { try { return JSON.parse(fs.readFileSync(path.join(OUT, f), 'utf8')); } catch (e) { return null; } };
const stable = o => JSON.stringify(o, (k, v) => (k === 'updated' || k === 'checked' || k === 'leaguesChecked' ? undefined : v));
function writeIfChanged(file, obj) {
  const prev = readJSON(file);
  if (prev && stable(prev) === stable(obj)) { log('değişmedi:', file); return false; }
  fs.writeFileSync(path.join(OUT, file), JSON.stringify(obj));
  log('yazıldı:', file);
  return true;
}

let sharp = null; try { sharp = require('sharp'); } catch (e) { }
const IMG = path.join(ROOT, 'docs', 'img');
fs.mkdirSync(IMG, { recursive: true });
const usedImgs = new Set();
async function saveImage(bytes, size) {
  const h = crypto.createHash('sha1').update(bytes).digest('hex').slice(0, 14);
  const name = `${h}-${size}.png`, out = path.join(IMG, name);
  usedImgs.add(name);
  if (!fs.existsSync(out)) {
    if (sharp) await sharp(Buffer.from(bytes)).resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toFile(out);
    else fs.writeFileSync(out, Buffer.from(bytes));
  }
  return 'img/' + name;
}
async function storeImages(d) {
  const bytes = d.mediaBytes || {}, map = {};
  const conv = async (p, size) => { if (!p || !bytes[p]) return null; const k = p + size; if (!map[k]) map[k] = await saveImage(bytes[p], size); return map[k]; };
  for (const k of Object.keys(d.logos || {})) { const v = await conv(d.logos[k], 96); if (v) d.logos[k] = v; else delete d.logos[k]; }
  for (const pl of d.players) { if (pl.photo) pl.photo = await conv(pl.photo, 160); if (!pl.photo) delete pl.photo; }
}

async function download(id) {
  if (process.env.LOCAL_DIR) { // test için: LOCAL_DIR/<id>.xlsx
    const p = path.join(process.env.LOCAL_DIR, id + '.xlsx');
    return { buf: fs.readFileSync(p), modified: fs.statSync(p).mtime.toISOString() };
  }
  const urls = [
    `https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`,
    `https://drive.google.com/uc?export=download&id=${id}&confirm=t`,
    `https://docs.google.com/spreadsheets/d/${id}/export?format=xlsx`
  ];
  let last = '';
  for (const u of urls) {
    try {
      const r = await fetch(u, { redirect: 'follow', signal: AbortSignal.timeout(90000) });
      const buf = Buffer.from(await r.arrayBuffer());
      if (r.ok && buf.slice(0, 2).toString() === 'PK') return { buf, modified: r.headers.get('last-modified') ? new Date(r.headers.get('last-modified')).toISOString() : null };
      last = `${u} -> ${r.status}, ${buf.length} bayt (xlsx değil)`;
    } catch (e) { last = `${u} -> ${e.message}`; }
  }
  throw new Error('İndirilemedi: ' + last + ' — Drive paylaşımının "Bağlantıya sahip olan herkes" olduğundan emin olun.');
}

// ---------------- API-Sports ----------------
const HOSTS = { futbol: 'https://v3.football.api-sports.io', basketbol: 'https://v1.basketball.api-sports.io' };
let apiCalls = 0;
async function api(sport, p) {
  apiCalls++;
  const r = await fetch(HOSTS[sport] + p, { headers: { 'x-apisports-key': API_KEY } });
  const j = await r.json();
  const errs = j.errors && (Array.isArray(j.errors) ? j.errors : Object.values(j.errors));
  if (errs && errs.length) throw new Error(errs.join(' '));
  return j.response;
}
function normFixtures(sport, list) {
  return (list || []).map(x => sport === 'futbol' ? {
    id: x.fixture.id, date: x.fixture.date, status: x.fixture.status.short,
    league: { id: x.league.id, name: x.league.name, round: x.league.round },
    home: { id: x.teams.home.id, name: x.teams.home.name }, away: { id: x.teams.away.id, name: x.teams.away.name },
    hs: x.goals.home, as: x.goals.away, venue: x.fixture.venue && x.fixture.venue.name
  } : {
    id: x.id, date: x.date, status: x.status.short,
    league: { id: x.league.id, name: x.league.name, round: x.week || x.stage || '' },
    home: { id: x.teams.home.id, name: x.teams.home.name }, away: { id: x.teams.away.id, name: x.teams.away.name },
    hs: x.scores.home.total, as: x.scores.away.total, venue: ''
  }).sort((a, b) => (a.date < b.date ? -1 : 1));
}
function normStandings(sport, resp) {
  const groups = sport === 'futbol' ? ((resp && resp[0] && resp[0].league.standings) || []) : (resp || []);
  return groups.map(rows => ({
    name: (rows[0] && rows[0].group && (rows[0].group.name || rows[0].group)) || '',
    rows: rows.map(r => sport === 'futbol'
      ? { pos: r.rank, team: r.team.name, id: r.team.id, p: r.all.played, w: r.all.win, d: r.all.draw, l: r.all.lose, f: r.all.goals.for, a: r.all.goals.against, pts: r.points, form: r.form || '' }
      : { pos: r.position, team: r.team.name, id: r.team.id, p: r.games.played, w: r.games.win.total, l: r.games.lose.total, f: r.points.for, a: r.points.against, form: r.form || '' })
  }));
}
async function fetchApi(sport, seasonLabel, meta) {
  const y = +seasonLabel.slice(0, 4);
  const season = sport === 'futbol' ? String(y) : `${y}-${y + 1}`;
  const out = { sport, season, checked: new Date().toISOString(), team: null, leagues: [], teamFixtures: [], error: null };
  try {
    let team = meta[sport + 'Team'];
    if (!team) {
      const r = await api(sport, '/teams?search=Besiktas');
      const list = (r || []).map(x => x.team || x);
      const pick = list.find(t => /turkey/i.test(String((t.country && (t.country.name || t.country)) || '')) && !/\bW\b|women|u\d\d/i.test(t.name) && !t.national) || list[0];
      if (!pick) throw new Error('Beşiktaş API’de bulunamadı');
      team = meta[sport + 'Team'] = pick.id;
    }
    out.team = team;
    const tf = normFixtures(sport, await api(sport, sport === 'futbol' ? `/fixtures?team=${team}&season=${season}` : `/games?team=${team}&season=${season}`));
    out.teamFixtures = tf;
    const leagues = [...new Map(tf.map(f => [f.league.id, f.league])).values()].filter(l => !/friendl|club friendlies/i.test(l.name));
    for (const l of leagues) {
      const L = { id: l.id, name: l.name, standings: [], fixtures: [], error: null };
      try { L.standings = normStandings(sport, await api(sport, `/standings?league=${l.id}&season=${season}`)); } catch (e) { L.error = e.message; }
      try { L.fixtures = normFixtures(sport, await api(sport, sport === 'futbol' ? `/fixtures?league=${l.id}&season=${season}` : `/games?league=${l.id}&season=${season}`)); } catch (e) { L.error = (L.error ? L.error + ' / ' : '') + e.message; }
      out.leagues.push(L);
    }
  } catch (e) {
    out.error = /do not have access to this season/i.test(e.message)
      ? 'Ücretsiz API planı bu sezona erişim vermiyor. Fikstür için API-Sports’ta ücretli plan gerekiyor.'
      : /invalid api key/i.test(e.message) ? 'API anahtarı geçersiz. dashboard.api-football.com → Account → My Access sayfasındaki anahtarı GitHub’daki API_SPORTS_KEY ayarına yeniden yapıştırın.'
      : e.message.slice(0, 160);
  }
  return out;
}

// ---------------- widget özeti ----------------
const isBJK = s => /be[sş]ikta[sş]/i.test(s || '');
const norm = s => String(s == null ? '' : s).toLocaleLowerCase('tr').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i').replace(/[^a-z0-9]/g, '');
const num = v => (v == null || v === '' || isNaN(+v) ? null : +v);
const min2 = s => { const m = /^(\d+):(\d+)/.exec(String(s || '')); return m ? +m[1] + m[2] / 60 : 0; };
function leaderBoards(d) {
  const photo = n => { const p = d.players.find(x => norm(x.name) === norm(n)); return p && p.photo ? p.photo : null; };
  const out = {};
  if (d.sport === 'futbol') {
    const agg = {};
    for (const det of Object.values(d.details || {})) for (const p of det.players) {
      const a = agg[norm(p.name)] || (agg[norm(p.name)] = { name: p.name, xg: 0, tk: 0, sut: 0, kur: 0, n: 0 });
      if ((p.s['Dakika'] || 0) > 0) { a.n++; a.xg += p.s['Gol Beklentisi (xG)'] || 0; a.tk += p.s['Top kazanma'] || 0; a.sut += p.s['Toplam Şut'] || 0; a.kur += p.s['Kurtarış sayısı'] || 0; }
    }
    const top = (lab, fn, avgFn, minN = 0, dec = 0) => ({ label: lab, rows: d.players.map(p => ({ name: p.name, v: fn(p), avg: avgFn ? avgFn(p) : null, n: p.comp.all.m, photo: p.photo || null }))
      .filter(x => x.v != null && x.v > 0 && x.n >= minN).sort((a, b) => b.v - a.v).slice(0, 8).map(x => ({ ...x, v: dec ? +x.v.toFixed(dec) : x.v, avg: x.avg != null ? +x.avg.toFixed(2) : null })) });
    const A = p => agg[norm(p.name)] || {};
    out.gol = top('Gol kralı', p => p.comp.all.g, p => p.comp.all.m ? p.comp.all.g / p.comp.all.m : null);
    out.asist = top('Asist kralı', p => p.comp.all.a, p => p.comp.all.m ? p.comp.all.a / p.comp.all.m : null);
    out.golasist = top('Gol + asist', p => p.comp.all.g + p.comp.all.a);
    out.puan = top('Maç puanı ortalaması', p => p.comp.all.ort, null, 5, 2);
    out.dakika = top('En çok süre', p => p.comp.all.dk);
    out.xg = top('Gol beklentisi (xG)', p => A(p).xg, null, 0, 2);
    out.sut = top('Şut', p => A(p).sut);
    out.topkazanma = top('Top kazanma', p => A(p).tk);
    out.kurtaris = top('Kurtarış', p => A(p).kur);
  } else {
    const top = (lab, key, minN = 1) => ({ label: lab, rows: d.players.map(p => {
      const gs = p.games.filter(g => min2(g['Dakika']) > 0); const v = gs.reduce((t, g) => t + (num(typeof key === 'function' ? key(g) : g[key]) || 0), 0);
      return { name: p.name, v: +v.toFixed(1), avg: gs.length ? +(v / gs.length).toFixed(1) : null, n: gs.length, photo: p.photo || null };
    }).filter(x => x.n >= minN && x.v > 0).sort((a, b) => b.v - a.v).slice(0, 8) });
    out.sayi = top('Sayı kralı', 'Sayı');
    out.ribaund = top('Ribaund kralı', 'Total');
    out.asist = top('Asist kralı', 'AST');
    out.pir = top('Verimlilik (PIR)', 'PIR');
    out.ucluk = top('Üçlük isabeti', '3P İsabet');
    out.topcalma = top('Top çalma', 'STL');
    out.blok = top('Blok', 'Blocks F');
    out.dakika = top('En çok süre', g => min2(g['Dakika']));
  }
  return out;
}
function nextMatches(apiData, n = 4) {
  if (!apiData || !apiData.teamFixtures) return [];
  const now = Date.now() - 2 * 3600e3;
  return apiData.teamFixtures.filter(f => new Date(f.date) > now && !['FT', 'AET', 'PEN', 'CANC', 'AOT'].includes(f.status)).slice(0, n)
    .map(f => { const home = f.home.id === apiData.team; const o = home ? f.away : f.home; return { date: f.date, rival: o.name, rivalId: o.id, home, league: f.league.name, round: f.league.round || '', venue: f.venue || '' }; });
}
function tablesOf(d, apiData) {
  let t = (d.standings || []).map(x => ({ name: x.name, rows: x.rows.map(r => ({ pos: r.pos, team: r.team, p: r.p, w: r.w, d: r.d, l: r.l, f: r.f, a: r.a, pts: r.pts != null ? r.pts : null })) }));
  if (!t.length && apiData) t = (apiData.leagues || []).flatMap(l => (l.standings || []).map(g => ({ name: l.name, rows: g.rows })));
  return t.filter(x => x.rows.some(r => isBJK(r.team)));
}
function apiLogos(sport, apiData, logos) {
  if (!apiData) return;
  const base = sport === 'futbol' ? 'https://media.api-sports.io/football/teams/' : 'https://media.api-sports.io/basketball/teams/';
  const add = (id, name) => { const k = norm(name); if (id && k && !logos[k]) logos[k] = base + id + '.png'; };
  for (const l of apiData.leagues || []) { for (const g of l.standings || []) for (const r of g.rows) add(r.id, r.team); for (const f of l.fixtures || []) { add(f.home.id, f.home.name); add(f.away.id, f.away.name); } }
  for (const f of apiData.teamFixtures || []) { add(f.home.id, f.home.name); add(f.away.id, f.away.name); }
}

function addFootballDetails(data) {
  if (data.sport !== 'futbol' || !data.details) return false;
  let changed = false;
  for (const entry of FOOTBALL_DETAILS) {
    if (entry.season !== data.season) continue;
    const matches = data.matches.filter(m => m.date === entry.date && norm(m.Rakip) === norm(entry.opponent) && m.Skor === entry.score);
    if (matches.length !== 1) continue;
    const previous = data.details[entry.date];
    if (previous?.team?.length && previous.sourceUrl !== entry.sourceUrl) continue;
    const oldPlayers = new Map((previous?.players || []).map(player => [norm(player.name), player]));
    const detail = {
      sheet: 'Maç raporu', source: entry.source, sourceUrl: entry.sourceUrl, venue: entry.venue, team: entry.team,
      players: entry.players.map(player => {
        const old = oldPlayers.get(norm(player.name));
        return { ...old, ...player, name: old?.name || player.name, s: { ...old?.s, ...player.s } };
      })
    };
    if (stable(previous) === stable(detail)) continue;
    data.details[entry.date] = detail;
    changed = true;
  }
  return changed;
}

(async () => {
  const { preservePlayerPhotos } = await import('./oyuncu-gorsel.mjs');
  const meta = readJSON('api-meta.json') || {};
  const index = { updated: new Date().toISOString(), seasons: { futbol: [], basketbol: [] }, sources: [], leagues: [], errors: [] };
  const current = {};
  const apiStatuses = {};
  const recordSource = (src, status, extra = {}) => index.sources.push({ id: src.id || src, sport: src.sport || null, season: src.season || null, status, ...extra });
  for (const src of SOURCES.files) {
    const id = typeof src === 'string' ? src : src.id;
    try {
      const { buf, modified } = await download(id);
      // Drive'daki kopya, en son işlenen sürümden eskiyse (yedekleme gecikmesi) eski veriyi koru
      const known = fs.readdirSync(OUT).filter(f => /^(futbol|basketbol)-.*\.json$/.test(f)).map(f => readJSON(f)).filter(x => x && x.source === id && x.matches && x.matches.length).sort((a, b) => (a.updated < b.updated ? 1 : -1))[0];
      const lastWorkbook = known?.workbookModified || known?.updated;
      if (modified && lastWorkbook && modified < lastWorkbook) {
        if (addFootballDetails(known)) {
          known.workbookModified = lastWorkbook;
          known.updated = new Date().toISOString();
          writeIfChanged(`${known.sport}-${known.season || 'sezon'}.json`, known);
        }
        index.seasons[known.sport].push({ season: known.season, file: `${known.sport}-${known.season || 'sezon'}.json`, updated: known.updated, matches: known.matches.length, players: known.players.length });
        if (!current[known.sport] || (known.season || '') > (current[known.sport].season || '')) current[known.sport] = known;
        JSON.stringify(known).replace(/img\/([0-9a-f]+-\d+\.png)/g, (_, f) => { usedImgs.add(f); return _; });
        log('eski kopya atlandı:', id, modified, '<', known.updated);
        recordSource(src, 'kept-previous', { matches: known.matches.length, players: (known.players || []).length, updated: known.updated, note: 'Drive kopyası yayındaki sürümden eski' });
        continue;
      }
      const d = await X.parseExcel(buf, JSZip);
      d.source = id;
      if (d.sport !== src.sport || d.season !== src.season || !d.matches.length || !d.players.length) {
        throw new Error('Beklenen branş, sezon veya maç ve kadro bilgisi okunamadı.');
      }
      // Bozuk/eksik hesaplanmış kayıt: önceki iyi veriyi ezme
      if (known && known.matches.length && (!d.matches.length || !d.season)) {
        try {
          const z = await JSZip.loadAsync(buf); const wb = await z.file('xl/workbook.xml').async('string');
          const names = [...wb.matchAll(/<sheet [^>]*name="([^"]+)"/g)].map(m => m[1]);
          let f = 0, v = 0; for (const n of Object.keys(z.files).filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).slice(0, 6)) { const t = await z.file(n).async('string'); f += (t.match(/<f[ >]/g) || []).length; v += (t.match(/<f[^>]*>[^<]*<\/f><v>/g) || []).length; }
          log('UYARI', id, 'okunamadı (0 maç / sezon yok) — önceki veri korunuyor. Sayfalar:', names.slice(0, 12).join(' | '), `formül ${f}, değerli ${v}`);
        } catch (e) { log('UYARI', id, 'okunamadı', e.message); }
        JSON.stringify(known).replace(/img\/([0-9a-f]+-\d+\.png)/g, (_, f) => { usedImgs.add(f); return _; });
        index.seasons[known.sport].push({ season: known.season, file: `${known.sport}-${known.season || 'sezon'}.json`, updated: known.updated, matches: known.matches.length, players: known.players.length });
        if (!current[known.sport] || (known.season || '') > (current[known.sport].season || '')) current[known.sport] = known;
        index.errors.push({ id, error: 'Excel okunamadı; önceki veri gösteriliyor' });
        recordSource(src, 'kept-previous', { matches: known.matches.length, players: (known.players || []).length, updated: known.updated, note: 'Excel okunamadı; önceki veri korunuyor' });
        continue;
      }
      // Basketbol kadrolarındaki oyuncu adları her zaman "Adı Soyadı" (ör. Devon DOTSON → Devon Dotson)
      if (d.sport === 'basketbol' && Array.isArray(d.players)) d.players = PN.formatNames(d.players);
      await storeImages(d);
      d.updated = modified || new Date().toISOString();
      d.hash = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 12);
      const file = `${d.sport}-${d.season || 'sezon'}.json`;
      // hash aynıysa eski "updated" korunur
      const prev = readJSON(file);
      // Koruma: yeni Excel önceki sağlam veriye göre maç sayısını çok büyük ölçüde düşürüyorsa üzerine yazma
      if (prev?.matches?.length && (d.matches.length === 0 || d.matches.length < prev.matches.length * 0.8)) {
        throw new Error(`Maç sayısı beklenmedik şekilde düştü (${prev.matches.length} → ${d.matches.length}); önceki veri korunuyor.`);
      }
      preservePlayerPhotos(prev, d);
      const hasSupplement = addFootballDetails(d);
      if (hasSupplement && modified) d.workbookModified = modified;
      if (prev?.hash === d.hash) {
        d.updated = hasSupplement && stable(prev.details) !== stable(d.details) ? new Date().toISOString() : prev.updated;
      } else if (hasSupplement) {
        d.updated = new Date().toISOString();
      }
      const changed = writeIfChanged(file, d);
      index.seasons[d.sport].push({ season: d.season, file, updated: d.updated, matches: d.matches.length, players: d.players.length });
      if (!current[d.sport] || (d.season || '') > (current[d.sport].season || '')) current[d.sport] = d;
      recordSource(src, changed ? 'updated' : 'unchanged', { matches: d.matches.length, players: d.players.length, updated: d.updated });
      log('okundu:', id, d.sport, d.season, d.matches.length + ' maç');
    } catch (e) {
      log('HATA', id, e.message);
      index.errors.push({ id, error: e.message });
      // Hata durumunda yayındaki sağlam dosya yerinde kalır; index yine de onu listelesin
      const kept = src.sport && src.season ? readJSON(`${src.sport}-${src.season}.json`) : null;
      if (kept && kept.matches && kept.matches.length) {
        index.seasons[kept.sport].push({ season: kept.season, file: `${kept.sport}-${kept.season}.json`, updated: kept.updated, matches: kept.matches.length, players: (kept.players || []).length });
        if (!current[kept.sport] || (kept.season || '') > (current[kept.sport].season || '')) current[kept.sport] = kept;
        JSON.stringify(kept).replace(/img\/([0-9a-f]+-\d+\.png)/g, (_, f) => { usedImgs.add(f); return _; });
        recordSource(src, 'error-kept-previous', { matches: kept.matches.length, players: (kept.players || []).length, updated: kept.updated, error: e.message });
      } else {
        recordSource(src, 'error', { error: e.message });
      }
    }
  }
  for (const k of Object.keys(index.seasons)) index.seasons[k].sort((a, b) => (a.season < b.season ? 1 : -1));

  // Fikstür: ücretsiz kaynaklar (ESPN futbol, EuroLeague basketbol). USE_API_SPORTS=1 ise API-Sports kullanılır.
  const FREE = require('./free.js');
  const apiOut = {};
  for (const sport of ['futbol', 'basketbol']) {
    const prev = readJSON(`api-${sport}.json`);
    apiOut[sport] = prev;
    if (!current[sport] || !current[sport].season) continue;
    let a;
    if (API_KEY && process.env.USE_API_SPORTS === '1') a = await fetchApi(sport, current[sport].season, meta);
    else a = sport === 'futbol' ? await FREE.espnFootball(current[sport].season, log, prev) : await FREE.euroleague(current[sport].season, log);
    a.checked = new Date().toISOString();
    // Basketbol API oyuncu adları: "HIFI, NADIR" → "Nadir Hifi"
    if (sport === 'basketbol' && Array.isArray(a.players)) a.players = PN.normalizeApiPlayers(a.players);
    let status = 'updated';
    if (a.error && prev && prev.teamFixtures && prev.teamFixtures.length) { prev.error = a.error; prev.checked = a.checked; a = prev; status = 'error-kept-previous'; }
    // Koruma: canlı API eksik/beklenmedik derecede az fikstür döndürdüyse önceki sağlam veriyi koru
    else if (prev && prev.teamFixtures && prev.teamFixtures.length && (!a.teamFixtures || a.teamFixtures.length < prev.teamFixtures.length * 0.5)) {
      prev.error = `API eksik veri döndürdü (${(a.teamFixtures || []).length} fikstür); önceki veri korunuyor.`; prev.checked = a.checked; a = prev; status = 'error-kept-previous';
    }
    if (sport === 'basketbol' && Array.isArray(a.players)) a.players = PN.normalizeApiPlayers(a.players);
    preservePlayerPhotos(prev, a, true);
    apiOut[sport] = a;
    const changed = writeIfChanged(`api-${sport}.json`, a);
    if (changed) status = 'updated'; else if (status === 'updated') status = 'unchanged';
    apiStatuses[sport] = { status, fixtures: (a.teamFixtures || []).length, error: a.error || null };
  }
  if (API_KEY) fs.writeFileSync(path.join(OUT, 'api-meta.json'), JSON.stringify(meta));
  log('API çağrısı:', apiCalls);

  // Lig istatistik dosyaları (Süper Lig, Avrupa Ligi, EuroLeague, BSL) — kullanıcının Excel'leri
  const LG = require('./leagues.js');
  const LSRC = SOURCES.leagues || {};
  const ligStatuses = [];
  for (const [file, keys] of [['lig-futbol.json', ['sl', 'uel']], ['lig-basketbol.json', ['el', 'bsl']]]) {
    const prev = readJSON(file) || {};
    const outL = { ...prev };
    for (const k of keys) {
      const id = LSRC[k]; if (!id) continue;
      try {
        const { buf, modified } = await download(id);
        const hash = crypto.createHash('sha256').update(buf).digest('hex');
        if (prev[k]?.hash === hash && prev[k].source === id) { log('Lig dosyası değişmedi:', k); ligStatuses.push({ key: k, id, file, status: 'unchanged', modified: prev[k].modified || null }); continue; }
        if (prev[k]?.modified && modified && modified < prev[k].modified && prev[k].source === id) {
          log('Lig dosyası eski kopya, atlandı:', k);
          ligStatuses.push({ key: k, id, file, status: 'kept-previous', modified: prev[k].modified, note: 'Drive kopyası yayındaki sürümden eski' });
          continue;
        }
        const d = await LG.parseLeague(buf, JSZip);
        const ok = d.kind === 'futbol' ? d.teams.length > 0 : d.players.length > 0;
        if (!ok || d.kind !== (file === 'lig-futbol.json' ? 'futbol' : 'basketbol')) {
          throw new Error('Beklenen branş veya lig istatistikleri okunamadı.');
        }
        // Koruma: lig satır sayısı önceki sağlam veriye göre çok düşükse üzerine yazma
        const prevCount = prev[k] ? (prev[k].kind === 'futbol' ? (prev[k].teams || []).length : (prev[k].players || []).length) : 0;
        const newCount = d.kind === 'futbol' ? d.teams.length : d.players.length;
        if (prevCount && newCount < prevCount * 0.6) {
          throw new Error(`Lig satır sayısı beklenmedik şekilde düştü (${prevCount} → ${newCount}); önceki veri korunuyor.`);
        }
        d.modified = modified || new Date().toISOString();
        d.source = id; d.hash = hash;
        outL[k] = d;
        ligStatuses.push({ key: k, id, file, status: 'updated', modified: d.modified });
        log('Lig dosyası okundu:', k, d.title || '', d.note || '');
      } catch (e) {
        log('Lig dosyası okunamadı:', k, e.message);
        index.errors.push({ id, error: e.message });
        ligStatuses.push({ key: k, id, file, status: 'error-kept-previous', error: e.message, modified: prev[k]?.modified || null });
      }
    }
    writeIfChanged(file, outL);
  }
  index.leagues = ligStatuses;

  // BSL fikstür + puan durumu: API-Sports (yalnızca API_SPORTS_KEY varsa; 2–3 istek).
  // daily-sync.yml zaten API_SPORTS_KEY'i ortam değişkeni olarak geçiriyor — workflow düzenlemesi gerekmez.
  // Hata olsa da ana hattı durdurmaz; mevcut lig-basketbol.json korunur.
  if (API_KEY) {
    try {
      const { syncBsl } = await import('./bsl-sync.mjs');
      const bslSync = await syncBsl({ root: ROOT, outDir: OUT, apiKey: API_KEY, log });
      if (bslSync.skipped) log('BSL API-Sports: atlandı (' + (bslSync.reason || 'anahtar yok') + ')');
      else if (bslSync.ok) log(`BSL API-Sports: tamam — ${bslSync.finishedGames} oynanan, ${bslSync.upcoming} yaklaşan, puan durumu ${bslSync.standingsApplied ? 'güncel' : 'korundu'} (${bslSync.requests} istek, yazıldı=${bslSync.wrote})`);
      else log('BSL API-Sports: hata — önceki veri korundu: ' + bslSync.error);
    } catch (e) {
      log('BSL API-Sports: atlandı — ' + e.message);
    }
  }

  // 2.62: önceki widget.json'daki yerel (img/) armalar korunur; yoksa Drive aktarımı
  // katalogu uzaktaki URL'lerle değiştirip çevrimdışı armaları kaybettiriyordu.
  const prevWidget = readJSON('widget.json') || {};
  const logoMap = sp => {
    const m = { ...(sp === 'futbol' ? prevWidget.logos : prevWidget.logosB) };
    if (current[sp]) Object.assign(m, current[sp].logos || {});
    const a = apiOut[sp];
    if (a && a.logos) { for (const [n, url] of Object.entries(a.logos)) { const k = norm(n); if (k && !m[k]) m[k] = url; } }
    else apiLogos(sp, a, m);
    return m;
  };
  const logos = logoMap('futbol'), logosB = logoMap('basketbol');
  // Excel'deki takım adları (ör. "Bayer 04 Leverkusen", "Midjtjylland") farklı yazıldığında en yakın logoyu bağla
  const ALIAS = { praha: 'prague', munchen: 'munich', koln: 'cologne', sevilla: 'seville', napoli: 'naples', roma: 'roma', lisboa: 'lisbon', bialystok: 'bialystok', lyonnais: 'lyon', saint: 'st' };
  const DROP = new Set(['fc', 'sk', 'sc', 'cf', 'ac', 'as', 'afc', 'rsc', 'gnk', 'hnk', 'tc', 'sf', 'sfk', 'fk', 'kv', 'bk', 'if', 'ik', 'royale', 'royal', 'red', 'bull', 'olympique', 'de', 'of', 'the', 'club', 'calcio', 'cp', 'sv', 'vfb', 'vfl', 'tsg', 'ssc', 'ud', 'cd', 'rc', 'osc', 'aek', 'ofi', 'pfc', 'nk', 'jk', 'bb', 'sad', '04', '05', '1899', '1907', '1909', '1910', 'kulubu', 'spor', 'kulubu']);
  const fold = s => String(s || '').toLocaleLowerCase('tr').replace(/ø/g, 'o').replace(/ł/g, 'l').replace(/đ/g, 'd').replace(/ß/g, 'ss').replace(/æ/g, 'ae').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i');
  const core = s => fold(s).replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean).map(w => ALIAS[w] || w).filter(w => !DROP.has(w) || w === 'spor').filter(w => w !== 'spor').join('');
  const lev = (a, b) => { if (Math.abs(a.length - b.length) > 3) return 9; let p = Array.from({ length: b.length + 1 }, (_, j) => j); for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[b.length]; };
  const resolveNames = (sp, map) => {
    const names = new Set();
    const d = current[sp], a = apiOut[sp];
    if (d) { d.matches.forEach(m => names.add(m['Rakip'] || m.rakip)); (d.standings || []).forEach(t => t.rows.forEach(r => names.add(r.team))); }
    if (a) { (a.teamFixtures || []).forEach(f => { names.add(f.home.name); names.add(f.away.name); }); (a.leagues || []).forEach(l => (l.standings || []).forEach(g => g.rows.forEach(r => names.add(r.team)))); }
    const cores = Object.entries(a && a.logos ? Object.fromEntries(Object.entries(a.logos).map(([n, u]) => [n, u])) : {}).map(([n, u]) => [core(n), u]).concat(Object.entries(map).map(([k, u]) => [core(k), u])).filter(x => x[0].length >= 3);
    let added = 0; const miss = [];
    for (const n of names) {
      const k = norm(n); if (!k || map[k]) continue;
      const c = core(n); if (c.length < 3) continue;
      let hit = cores.find(x => x[0] === c);
      if (!hit && c.length >= 5) hit = cores.find(x => x[0].length >= 5 && Math.min(x[0].length, c.length) / Math.max(x[0].length, c.length) >= 0.6 && (x[0].includes(c) || c.includes(x[0])));
      if (!hit && c.length >= 6) { let bd = 9; for (const x of cores) { const dd = lev(c, x[0]); if (dd < bd) { bd = dd; hit = dd <= 2 ? x : hit; } } }
      if (hit) { map[k] = hit[1]; added++; } else miss.push(n);
    }
    log(`logo eşleştirme (${sp}): +${added}`, miss.length ? 'eksik: ' + miss.join(', ') : '');
  };
  resolveNames('futbol', logos); resolveNames('basketbol', logosB);
  const block = sp => {
    const d = current[sp]; if (!d) return null;
    return { season: d.season, results: widgetResults(d, 8), next: nextMatches(apiOut[sp]), tables: tablesOf(d, apiOut[sp]), leaders: leaderBoards(d) };
  };
  const widget = { futbol: block('futbol'), basketbol: block('basketbol'), logos, logosB };
  // PR #13: Geriye dönük uyumlu isteğe bağlı widget zenginleştirme alanları (eski alanlara dokunulmaz).
  try {
    const _isBjk = s => /\bbesiktas\b/.test(norm(s || ''));
    const _findSplit = (list, name) => {
      if (!Array.isArray(list)) return null;
      if (_isBjk(name)) return list.find(r => _isBjk(r.team)) || null;
      const k = norm(name || '');
      return k ? (list.find(r => norm(r.team) === k || norm(r.team).includes(k) || k.includes(norm(r.team))) || null) : null;
    };
    const _pickBjk = s => s ? { home: s.home || null, away: s.away || null, form: s.form || '' } : null;
    const fSplits = (apiOut.futbol && apiOut.futbol.splits) || {};
    const bSplits = (apiOut.basketbol && apiOut.basketbol.splits) || {};
    const splitsOut = {};
    const sfSL = _pickBjk(_findSplit(fSplits['tur.1'], 'Besiktas'));
    const sfEL = _pickBjk(_findSplit(fSplits['uefa.europa'], 'Besiktas'));
    const sbEL = _pickBjk(_findSplit(bSplits.E, 'Besiktas'));
    if (sfSL || sfEL) splitsOut.futbol = Object.assign({}, sfSL ? { 'tur.1': sfSL } : {}, sfEL ? { 'uefa.europa': sfEL } : {});
    if (sbEL) splitsOut.basketbol = { E: sbEL };
    if (Object.keys(splitsOut).length) widget.splits = splitsOut;

    const _mkBrief = (sp, nxList, spMap) => {
      const nx = Array.isArray(nxList) && nxList[0];
      if (!nx || !nx.rival) return null;
      const lgKey = sp === 'basketbol' ? 'E' : (/avrupa/i.test(nx.league || '') ? 'uefa.europa' : 'tur.1');
      const rSp = _findSplit(spMap[lgKey], nx.rival);
      return {
        rival: nx.rival,
        league: nx.league || '',
        date: nx.date || '',
        home: nx.home !== false,
        rivalForm: rSp ? (rSp.form || '') : '',
        rivalHome: rSp && rSp.home ? rSp.home : null,
        rivalAway: rSp && rSp.away ? rSp.away : null,
      };
    };
    const bf = _mkBrief('futbol', widget.futbol && widget.futbol.next, fSplits);
    const bb = _mkBrief('basketbol', widget.basketbol && widget.basketbol.next, bSplits);
    if (bf || bb) widget.nextBriefing = Object.assign({}, bf ? { futbol: bf } : {}, bb ? { basketbol: bb } : {});

    const bAdv = (apiOut.basketbol && Array.isArray(apiOut.basketbol.teamAdvanced)) ? apiOut.basketbol.teamAdvanced.find(t => _isBjk(t.team)) : null;
    if (bAdv) {
      widget.euroleagueV3 = {
        m: bAdv.m ?? null,
        efg: bAdv.efg ?? null,
        ts: bAdv.ts ?? null,
        orPct: bAdv.orPct ?? null,
        drPct: bAdv.drPct ?? null,
        rebPct: bAdv.rebPct ?? null,
        astTo: bAdv.astTo ?? null,
        toRatio: bAdv.toRatio ?? null,
      };
    }

    const ins = {};
    const fd = current.futbol;
    if (fd && Array.isArray(fd.matches) && fd.matches.length) {
      const fg = fd.matches.filter(m => _isBjk(m['İlk gol']));
      if (fg.length) {
        const w = fg.filter(m => m['Sonuç'] === 'G').length;
        ins.futbol = `İlk golü attığı ${fg.length} maçta %${Math.round((w / fg.length) * 100)} galibiyet (${w}G/${fg.length}M).`;
      }
    }
    const bd = current.basketbol;
    if (bd && Array.isArray(bd.matches) && bd.matches.length) {
      const lowTo = bd.matches.filter(m => m.team && Number(m.team['Top kaybı']) <= 12);
      if (lowTo.length) {
        const w = lowTo.filter(m => m.res === 'G').length;
        ins.basketbol = `≤12 top kaybı yaptığı ${lowTo.length} maçta %${Math.round((w / lowTo.length) * 100)} galibiyet (${w}G/${lowTo.length}M).`;
      }
    }
    if (Object.keys(ins).length) widget.insights = ins;
  } catch (e) {
    log('widget zenginleştirme atlandı:', e.message);
  }
  widget.updated = new Date().toISOString();
  writeIfChanged('widget.json', widget);
  // Temizlik: yalnızca son çıktılarda (widget + güncel sezon dosyaları) geçen yerel PNG'ler kalsın
  const referenced = new Set();
  const scanRefs = o => { for (const m of JSON.stringify(o).matchAll(/img\/([0-9a-f]{14}-\d+\.png)/g)) referenced.add(m[1]); };
  scanRefs(widget);
  for (const sp of ['futbol', 'basketbol']) if (current[sp]) scanRefs(current[sp]);
  if (!index.errors.length) for (const f of fs.readdirSync(IMG)) {
    if (/^[0-9a-f]{14}-\d+\.png$/.test(f) && !referenced.has(f)) fs.unlinkSync(path.join(IMG, f));
  }
  const st = a => a ? { checked: a.checked, error: a.error, source: a.source || 'API-Sports' } : null;
  index.api = {
    futbol: apiOut.futbol ? { ...st(apiOut.futbol), ...(apiStatuses.futbol || {}) } : null,
    basketbol: apiOut.basketbol ? { ...st(apiOut.basketbol), ...(apiStatuses.basketbol || {}) } : null,
    keySet: Boolean(API_KEY),
  };
  index.updated = new Date().toISOString();
  writeIfChanged('index.json', index);
  if (index.errors.length && !index.seasons.futbol.length && !index.seasons.basketbol.length) process.exit(1);
})();
