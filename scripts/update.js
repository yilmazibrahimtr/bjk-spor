// bjk-spor veri hattı: Drive'daki Excel'leri (yalnız değişmişse) ve canlı ESPN/EuroLeague verilerini
// tek maç kaydında (scripts/birlestir.mjs) birleştirir, maç detaylarını tamamlar ve docs/data altına yazar.
// Çalışma kipleri (SYNC_MODE): daily (varsayılan) | fixtures | match-poll
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
let JSZip = null;
try { JSZip = require('jszip'); } catch (e) { /* match-poll / fixtures kiplerinde gerekmez */ }
const X = require('./excel.js');
const { widgetResults } = require('./widget-sonuclari.js');
const PN = require('../docs/player-names.js');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'docs', 'data');
const SOURCES = JSON.parse(fs.readFileSync(path.join(ROOT, 'sources.json'), 'utf8'));
const DETAILS_FILE = path.join(ROOT, 'kaynak', 'futbol-mac-detaylari.json');
const FOOTBALL_DETAILS = fs.existsSync(DETAILS_FILE) ? JSON.parse(fs.readFileSync(DETAILS_FILE, 'utf8')) : [];
const API_KEY = process.env.API_SPORTS_KEY || '';
const SYNC_MODE = (process.env.SYNC_MODE || 'daily').toLowerCase();
const SKIP_EXCEL = /^(1|true)$/i.test(process.env.SKIP_EXCEL || '') || SYNC_MODE === 'match-poll' || SYNC_MODE === 'fixtures';
const TARGET_MATCHES_RAW = (process.env.TARGET_MATCHES || '').split(',').map(s => s.trim()).filter(Boolean);
const FAIL_ON_STALE_24H = /^(1|true)$/i.test(process.env.FAIL_ON_STALE_24H || '');
fs.mkdirSync(OUT, { recursive: true });

const log = (...a) => console.log('[bjk]', ...a);
const readJSON = f => { try { return JSON.parse(fs.readFileSync(path.join(OUT, f), 'utf8')); } catch (e) { return null; } };
const VOLATILE_KEYS = new Set(['updated', 'checked', 'leaguesChecked', 'playersChecked', 'statsChecked', 'fullChecked', 'staleHours', 'requestReport']);
const stable = o => JSON.stringify(o, (k, v) => (VOLATILE_KEYS.has(k) ? undefined : v));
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

async function download(id, prevMeta = null) {
  if (process.env.LOCAL_DIR) { // test için: LOCAL_DIR/<id>.xlsx
    const p = path.join(process.env.LOCAL_DIR, id + '.xlsx');
    return { buf: fs.readFileSync(p), modified: fs.statSync(p).mtime.toISOString(), etag: null, notModified: false };
  }
  const condHeaders = {};
  if (prevMeta && prevMeta.etag) condHeaders['If-None-Match'] = prevMeta.etag;
  if (prevMeta && prevMeta.modified) {
    const dt = new Date(prevMeta.modified);
    if (!Number.isNaN(dt.getTime())) condHeaders['If-Modified-Since'] = dt.toUTCString();
  }
  const urls = [
    `https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`,
    `https://drive.google.com/uc?export=download&id=${id}&confirm=t`,
    `https://docs.google.com/spreadsheets/d/${id}/export?format=xlsx`
  ];
  let last = '';
  for (const u of urls) {
    try {
      const r = await fetch(u, { headers: condHeaders, redirect: 'follow', signal: AbortSignal.timeout(90000) });
      if (r.status === 304) return { buf: null, modified: prevMeta && prevMeta.modified, etag: prevMeta && prevMeta.etag, notModified: true };
      const buf = Buffer.from(await r.arrayBuffer());
      const lm = r.headers.get('last-modified') ? new Date(r.headers.get('last-modified')).toISOString() : null;
      const etag = r.headers.get('etag') || null;
      if (r.ok && buf.slice(0, 2).toString() === 'PK') return { buf, modified: lm, etag, notModified: false };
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

// A2 + ENGEL 3 yardımcısı: ESPN tek maç özetinden eksik futbol gol ve detaylarını tamamlar.
// Tüm Beşiktaş oyuncu adları (gol, asist, kadro, kart, değişiklik) kadrodaki asıl ada eşlenir;
// eşleşmeyen adlar "kontrol gerekli" listesine (reviewItems) düşer. Excel verisi asla ezilmez.
async function enrichFootballDetails(seasonDoc, apiDoc, rawMerged, FREE, B, kupaOzeti = () => null) {
  if (!seasonDoc || !apiDoc) return false;
  if (!seasonDoc.details) seasonDoc.details = {};
  if (!Array.isArray(seasonDoc.goals)) seasonDoc.goals = [];
  const squad = Array.isArray(seasonDoc.players) ? seasonDoc.players : [];
  const reviewItems = [];
  let kaynak = 'ESPN';
  const addUnmatched = (matchDate, field, rawName) => {
    const clean = String(rawName || '').trim();
    if (!clean) return;
    if (reviewItems.some(r => r.matchDate === matchDate && r.field === field && r.rawName === clean)) return;
    reviewItems.push({ type: 'unmatched-player', matchDate, field, rawName: clean, source: kaynak, label: 'kontrol gerekli' });
  };
  const resolveBjkPlayer = (rawName, matchDate, field) => {
    const res = B.matchSquadPlayer(rawName, squad);
    if (!res.matched && rawName) addUnmatched(matchDate, field, rawName);
    return res.name;
  };

  let changed = false;

  // Daha önce ESPN'den eklenmiş gol kayıtlarındaki adları da kadro adlarıyla hizala
  const matchDateByNo = new Map((seasonDoc.matches || []).map(x => [x.No, x.date]));
  for (const g of seasonDoc.goals) {
    if (!g.bjk || (g.source !== 'ESPN' && g.source !== 'TFF')) continue;
    kaynak = g.source;
    const mDate = matchDateByNo.get(g.match) || '';
    const canonScorer = resolveBjkPlayer(g.scorer, mDate, 'gol');
    if (canonScorer && canonScorer !== g.scorer) { g.scorer = canonScorer; changed = true; }
    if (g.note) {
      const parsed = B.parseGoalNote(g.note);
      if (parsed.kind === 'assist' && parsed.assistPlayer) {
        const canonAssist = resolveBjkPlayer(parsed.assistPlayer, mDate, 'asist');
        const nextNote = `(${canonAssist})`;
        if (nextNote !== g.note) { g.note = nextNote; changed = true; }
      }
    }
  }

  let fetched = 0;
  const MAX_ENRICH = 6;

  for (const m of rawMerged) {
    if (fetched >= MAX_ENRICH) break;
    if (m.bjkScore == null || m.oppScore == null || !m.apiId) continue;
    const matchObj = seasonDoc.matches.find(x => x.date === m.date && norm(x.Rakip) === norm(m.rival)) || null;
    const matchNo = matchObj ? matchObj.No : m.excelNo;
    const tff = /^t\d+$/.test(String(m.apiId)); // Türkiye Kupası: detay TFF kaydından gelir, ek istek yok
    const kupaOz = tff ? kupaOzeti(m.apiId) : null;
    const imza = kupaOz ? crypto.createHash('sha1').update(JSON.stringify([kupaOz.hs, kupaOz.as, kupaOz.goals, kupaOz.cards, kupaOz.substitutions, kupaOz.lineups])).digest('hex').slice(0, 12) : null;
    if (tff) { // TFF kaydı sonradan düzeldiyse yalnız TFF'den yazılmış goller ve detay yenilenir; Excel'e dokunulmaz
      const eskiGol = matchNo != null ? seasonDoc.goals.filter(g => g.match === matchNo) : [];
      const eskiDet = seasonDoc.details[m.date];
      const degisti = kupaOz ? Boolean(eskiDet && eskiDet.source === 'TFF' && eskiDet.imza !== imza) : eskiGol.length > 0 && eskiGol.length !== m.bjkScore + m.oppScore;
      if (degisti) {
        if (eskiGol.every(g => g.source === 'TFF')) seasonDoc.goals = seasonDoc.goals.filter(g => g.match !== matchNo);
        if (eskiDet && eskiDet.source === 'TFF') delete seasonDoc.details[m.date];
        changed = true;
      }
    }
    const existingGoals = matchNo != null ? seasonDoc.goals.filter(g => g.match === matchNo) : [];
    const expectedTotalGoals = (m.bjkScore || 0) + (m.oppScore || 0);
    const missingGoals = matchNo != null && expectedTotalGoals > 0 && existingGoals.length === 0;
    const prevDet = seasonDoc.details[m.date];
    const missingDetail = !prevDet || !Array.isArray(prevDet.players) || !prevDet.players.length;
    if (!missingGoals && !missingDetail) continue;

    let sum = null;
    kaynak = tff ? 'TFF' : 'ESPN';
    try {
      if (tff) sum = kupaOz;
      else { sum = await FREE.espnMatchSummary(m.apiId); fetched++; }
    } catch (e) {
      log('ESPN maç özeti alınamadı:', m.apiId, e.message);
      continue;
    }
    if (!sum) continue;

    if (missingGoals && Array.isArray(sum.goals) && sum.goals.length) {
      const yazilan = new Set(); // aynı dakikada (90+2, 90+5) iki gol ayrı sayılır
      for (const g of sum.goals) {
        if (!g.scorer) continue;
        const isBjkGoal = Boolean(g.bjk);
        const scorer = isBjkGoal ? resolveBjkPlayer(g.scorer, m.date, 'gol') : g.scorer;
        let note = g.note || '';
        if (isBjkGoal && g.assist) {
          const canonAssist = resolveBjkPlayer(g.assist, m.date, 'asist');
          note = `(${canonAssist})`;
        }
        const anahtar = `${g.minText || g.min}|${norm(scorer)}`;
        if (yazilan.has(anahtar)) continue;
        yazilan.add(anahtar);
        seasonDoc.goals.push({
          match: matchNo,
          bjk: isBjkGoal,
          min: g.min ?? 0,
          scorer,
          note,
          source: kaynak,
        });
        changed = true;
      }
      seasonDoc.goals.sort((a, b) => (a.match - b.match) || ((a.min || 0) - (b.min || 0)));
    }

    if (missingDetail) {
      const bjkLineup = (sum.lineups || []).find(l => isBJK(l.team));
      const players = (bjkLineup ? bjkLineup.players : []).filter(p => p.starter || p.subbedIn).map(p => {
        const canonName = resolveBjkPlayer(p.name, m.date, 'kadro');
        const s = {};
        if (p.stats.minutes != null) s['Dakika'] = p.stats.minutes;
        if (p.stats.totalGoals != null) s['Gol'] = p.stats.totalGoals;
        if (p.stats.goalAssists != null) s['Asist'] = p.stats.goalAssists;
        if (p.stats.totalShots != null) s['Toplam Şut'] = p.stats.totalShots;
        if (p.stats.shotsOnTarget != null) s['İsabetli Şut'] = p.stats.shotsOnTarget;
        if (p.stats.foulsCommitted != null) s['Yapılan faul'] = p.stats.foulsCommitted;
        if (p.stats.foulsSuffered != null) s['Maruz kalınan faul'] = p.stats.foulsSuffered;
        if (p.stats.saves != null) s['Kurtarış sayısı'] = p.stats.saves;
        if (p.stats.yellowCards) s['Sarı kart (dk)'] = 1;
        if (p.stats.redCards) s['Kırmızı kart (dk)'] = 1;
        // ESPN puan üretmez: ratingPending=true, olmayan alan uydurulmaz
        return {
          name: canonName,
          status: p.starter ? 'İlk 11' : 'Yedek',
          jersey: p.jersey || '',
          pos: p.pos || '',
          ratingPending: true,
          s,
        };
      });
      const cards = (sum.cards || []).map(c => isBJK(c.team) ? { ...c, player: resolveBjkPlayer(c.player, m.date, 'kart') } : c);
      const substitutions = (sum.substitutions || []).map(sb => isBJK(sb.team) ? {
        ...sb,
        inPlayer: resolveBjkPlayer(sb.inPlayer, m.date, 'degisiklik-giren'),
        ...(sb.outPlayer ? { outPlayer: resolveBjkPlayer(sb.outPlayer, m.date, 'degisiklik-cikan') } : {}),
        ...(sb.outSameMinute ? { outSameMinute: resolveBjkPlayer(sb.outSameMinute, m.date, 'degisiklik-cikan') } : {}),
      } : sb);
      const homeSt = (sum.stats || []).find(t => t.homeAway === 'home');
      const awaySt = (sum.stats || []).find(t => t.homeAway === 'away');
      const bjkSt = m.home ? homeSt : awaySt;
      const oppSt = m.home ? awaySt : homeSt;
      const team = [];
      if (bjkSt && oppSt) {
        const LABELS = [
          ['possessionPct', 'Topla oynama (%)'], ['totalShots', 'Toplam şut'], ['shotsOnTarget', 'İsabetli şut'],
          ['wonCorners', 'Korner'], ['foulsCommitted', 'Faul'], ['yellowCards', 'Sarı kart'],
          ['redCards', 'Kırmızı kart'], ['offsides', 'Ofsayt'], ['saves', 'Kurtarış'],
        ];
        for (const [k, label] of LABELS) {
          const b = (bjkSt.stats || []).find(x => x.k === k);
          const r = (oppSt.stats || []).find(x => x.k === k);
          if (b || r) team.push({ sec: 'ESPN', k: label, b: b ? num(String(b.v).replace('%', '')) : null, r: r ? num(String(r.v).replace('%', '')) : null });
        }
      }
      if (players.length || team.length) {
        seasonDoc.details[m.date] = {
          ...(prevDet || {}),
          sheet: (prevDet && prevDet.sheet) || `${kaynak} Özet`,
          source: kaynak,
          ...(imza ? { imza } : {}),
          venue: (prevDet && prevDet.venue) || sum.venue || m.venue || '',
          formation: (bjkLineup && bjkLineup.formation) || '',
          cards,
          substitutions,
          players: (prevDet && prevDet.players && prevDet.players.length) ? prevDet.players : players,
          team: (prevDet && prevDet.team && prevDet.team.length) ? prevDet.team : team,
        };
        m.hasDetail = true;
        changed = true;
      }
    }
  }
  if (reviewItems.length) {
    seasonDoc.reviewItems = reviewItems;
    changed = true;
  } else if (seasonDoc.reviewItems && seasonDoc.reviewItems.length) {
    seasonDoc.reviewItems = [];
    changed = true;
  }
  return changed;
}

// A2 yardımcısı: EuroLeague maç kutu skoru ve çeyrek skorlarını tamamlar (Excel verisini asla ezmez).
async function enrichBasketDetails(seasonDoc, rawMerged, FREE) {
  if (!seasonDoc) return false;
  if (!Array.isArray(seasonDoc.players)) seasonDoc.players = [];
  let changed = false;
  let fetched = 0;
  const MAX_ENRICH = 6;

  for (const m of rawMerged) {
    if (fetched >= MAX_ENRICH) break;
    if (m.competition !== 'EuroLeague' || m.bjkScore == null || m.oppScore == null || !m.apiId) continue;
    const matchObj = seasonDoc.matches.find(x => x.date === m.date && norm(x.rival) === norm(m.rival)) || null;
    if (!matchObj) continue;
    const hasTeamBox = Boolean(matchObj.team && Object.keys(matchObj.team).length >= 5);
    const hasQuarters = Boolean(matchObj.quarters && Array.isArray(matchObj.quarters.home) && matchObj.quarters.home.length >= 4);
    const hasPlayersForNo = seasonDoc.players.some(p => (p.games || []).some(g => +g['S.N.'] === +matchObj.no));
    if (hasTeamBox && hasQuarters && hasPlayersForNo) continue;

    const bd = await FREE.euroleagueGameBreakdown(seasonDoc.season || '2026-27', m.apiId);
    fetched++;
    if (!bd) continue;

    if (!hasQuarters && bd.homeQuarters && bd.homeQuarters.length >= 4) {
      const q = {
        home: bd.homeQuarters,
        away: bd.awayQuarters,
        ...(bd.overtime ? { extra: bd.extraPeriods } : {}),
      };
      matchObj.quarters = q;
      m.quarters = q;
      if (bd.overtime) { matchObj.overtime = true; m.overtime = true; }
      changed = true;
    }

    const bjkIsHome = bd.homeCode ? bd.homeCode === 'BES' : Boolean(m.home);
    const bjkTot = bjkIsHome ? bd.homeTotal : bd.awayTotal;
    const bjkPlayers = bjkIsHome ? bd.homePlayers : bd.awayPlayers;

    if (!hasTeamBox && bjkTot) {
      matchObj.team = {
        Organizasyon: 'EuroLeague',
        Rakip: matchObj.rival,
        'Atılan sayı': m.bjkScore,
        'Yenilen sayı': m.oppScore,
        '2S isabet': bjkTot.p2m, '2S deneme': bjkTot.p2a,
        '3S isabet': bjkTot.p3m, '3S deneme': bjkTot.p3a,
        'SA isabet': bjkTot.ftm, 'SA deneme': bjkTot.fta,
        'Hücum rib.': bjkTot.or, 'Savunma rib.': bjkTot.dr,
        Ribaund: bjkTot.reb, Asist: bjkTot.ast,
        'Top çalma': bjkTot.stl, 'Top kaybı': bjkTot.to,
        Blok: bjkTot.blkF, PIR: bjkTot.pir,
        'Sonuç': m.res,
      };
      m.hasDetail = true;
      matchObj.status = 'detay tamam';
      changed = true;
    }

    if (!hasPlayersForNo && Array.isArray(bjkPlayers) && bjkPlayers.length) {
      const roundTag = matchObj.round ? `Regular Season Round ${matchObj.round}` : (matchObj.roundLabel || 'EuroLeague');
      const yerTag = matchObj.bjkHome ? 'İç Saha' : 'Deplasman';
      const byName = new Map(seasonDoc.players.map(p => [norm(PN.toFirstLast(p.name)), p]));

      for (const bp of bjkPlayers) {
        const displayName = PN.toFirstLast(bp.name);
        const k = norm(displayName);
        if (!k) continue;
        let target = byName.get(k);
        if (!target) {
          target = { name: displayName, no: bp.dorsal || '', pos: bp.position || '', games: [] };
          seasonDoc.players.push(target);
          byName.set(k, target);
        }
        if (!Array.isArray(target.games)) target.games = [];
        if (target.games.some(g => +g['S.N.'] === +matchObj.no)) continue;
        const played = bp.timePlayedSec > 0;
        const v = val => (played ? val : 'DNP');
        target.games.push({
          'S.N.': matchObj.no,
          TURNUVA: roundTag,
          YER: yerTag,
          'RAKİP': matchObj.rival,
          Dakika: bp.min,
          'İLK 5': played ? (bp.starter ? 1 : 0) : 'DNP',
          'Sayı': v(bp.pts),
          '2P İsabet': v(bp.p2m), '2P Deneme': v(bp.p2a),
          '3P İsabet': v(bp.p3m), '3P Deneme': v(bp.p3a),
          'FT İsabet': v(bp.ftm), 'FT Deneme': v(bp.fta),
          'O.R.': v(bp.or), 'D.R.': v(bp.dr), Total: v(bp.reb),
          AST: v(bp.ast), STL: v(bp.stl), TO: v(bp.to),
          'Blocks F': v(bp.blkF), 'Blocks A': v(bp.blkA),
          'Fouls C': v(bp.pf), 'Fouls D': v(bp.fd),
          PIR: v(bp.pir),
          source: 'EuroLeague',
        });
        changed = true;
      }
      m.hasDetail = true;
      matchObj.status = 'detay tamam';
    }
  }
  return changed;
}

(async () => {
  const { preservePlayerPhotos } = await import('./oyuncu-gorsel.mjs');
  const B = await import('./birlestir.mjs');
  const SS = await import('./sync-state.mjs');
  const TFF = await import('./tff-kupa.mjs');
  const FREE = require('./free.js');

  const statePath = process.env.SYNC_STATE_FILE ? path.resolve(process.env.SYNC_STATE_FILE) : SS.DEFAULT_STATE_PATH;
  const syncState = SS.loadSyncState(statePath);
  // ENGEL 2: Günlük istek sayacını önceki çalışmalardan devral (aynı UTC gününde sıfırlanmaz)
  FREE.loadRequestReport(syncState.requests);

  const nowIso = new Date().toISOString();
  const inProg = SS.markRunStart(syncState, SYNC_MODE, nowIso);
  const completedSteps = new Set(inProg.completedSteps || []);
  const checkpoint = stepName => {
    if (stepName) { SS.markStepDone(syncState, stepName); completedSteps.add(stepName); }
    syncState.requests = FREE.getRequestReport();
    SS.saveSyncState(syncState, statePath);
  };
  checkpoint(null);

  const meta = readJSON('api-meta.json') || {};
  const prevIndex = readJSON('index.json') || {};
  const index = {
    checked: nowIso,
    updated: prevIndex.updated || nowIso,
    fullChecked: SYNC_MODE === 'daily' ? nowIso : (prevIndex.fullChecked || prevIndex.checked || prevIndex.updated || nowIso),
    syncMode: SYNC_MODE,
    seasons: { futbol: [], basketbol: [] },
    sources: [],
    leagues: [],
    errors: [],
  };
  const current = {};
  const apiStatuses = {};
  const recordSource = (src, status, extra = {}) => index.sources.push({ id: src.id || src, sport: src.sport || null, season: src.season || null, status, ...extra });

  // ---------- 1. Sezon Excel dosyaları (yalnız daily kipinde, değişmişse ve önceki yarım çalışmada bitmediyse) ----------
  for (const src of SOURCES.files) {
    const id = typeof src === 'string' ? src : src.id;
    const known = (src.sport && src.season ? readJSON(`${src.sport}-${src.season}.json`) : null)
      || fs.readdirSync(OUT).filter(f => /^(futbol|basketbol)-.*\.json$/.test(f)).map(f => readJSON(f)).filter(x => x && x.source === id && x.matches && x.matches.length).sort((a, b) => (a.updated < b.updated ? 1 : -1))[0];

    if (SKIP_EXCEL || !JSZip || completedSteps.has('excel')) {
      if (known && known.matches && known.matches.length) {
        if (!current[known.sport] || (known.season || '') > (current[known.sport].season || '')) current[known.sport] = known;
        JSON.stringify(known).replace(/img\/([0-9a-f]+-\d+\.png)/g, (_, f) => { usedImgs.add(f); return _; });
        recordSource(src, completedSteps.has('excel') ? 'resumed-skipped' : 'skipped-fast-mode', { matches: known.matches.length, players: (known.players || []).length, updated: known.updated, note: completedSteps.has('excel') ? 'önceki çalışmadan devam' : `SYNC_MODE=${SYNC_MODE}` });
      }
      continue;
    }

    try {
      const prevMeta = meta.drive && meta.drive[id];
      const { buf, modified, etag, notModified } = await download(id, prevMeta);
      const lastWorkbook = known?.workbookModified || known?.updated;
      if (notModified || (modified && lastWorkbook && modified < lastWorkbook)) {
        if (known) {
          if (addFootballDetails(known)) {
            known.workbookModified = lastWorkbook;
            known.updated = nowIso;
          }
          if (!current[known.sport] || (known.season || '') > (current[known.sport].season || '')) current[known.sport] = known;
          JSON.stringify(known).replace(/img\/([0-9a-f]+-\d+\.png)/g, (_, f) => { usedImgs.add(f); return _; });
          log(notModified ? 'Drive 304 (değişmedi):' : 'eski kopya atlandı:', id);
          recordSource(src, notModified ? 'unchanged' : 'kept-previous', { matches: known.matches.length, players: (known.players || []).length, updated: known.updated, note: notModified ? 'HTTP 304 — Drive değişmedi' : 'Drive kopyası yayındaki sürümden eski' });
          continue;
        }
      }
      const d = await X.parseExcel(buf, JSZip);
      d.source = id;
      if (d.sport !== src.sport || d.season !== src.season || !d.matches.length || !d.players.length) {
        throw new Error('Beklenen branş, sezon veya maç ve kadro bilgisi okunamadı.');
      }
      if (d.sport === 'basketbol' && Array.isArray(d.players)) d.players = PN.formatNames(d.players);
      await storeImages(d);
      d.updated = modified || nowIso;
      d.hash = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 12);
      const file = `${d.sport}-${d.season || 'sezon'}.json`;
      const prev = readJSON(file);
      if (prev?.matches?.length && (d.matches.length === 0 || d.matches.length < prev.matches.length * 0.8)) {
        throw new Error(`Maç sayısı beklenmedik şekilde düştü (${prev.matches.length} → ${d.matches.length}); önceki veri korunuyor.`);
      }
      preservePlayerPhotos(prev, d);
      const hasSupplement = addFootballDetails(d);
      if (modified) d.workbookModified = modified;
      if (prev?.hash === d.hash) {
        d.updated = hasSupplement && stable(prev.details) !== stable(d.details) ? nowIso : prev.updated;
      } else if (hasSupplement) {
        d.updated = nowIso;
      }
      if (!meta.drive) meta.drive = {};
      meta.drive[id] = { etag: etag || null, modified: modified || d.updated };
      if (!current[d.sport] || (d.season || '') > (current[d.sport].season || '')) current[d.sport] = d;
      recordSource(src, prev?.hash === d.hash ? 'unchanged' : 'updated', { matches: d.matches.length, players: d.players.length, updated: d.updated });
      log('okundu:', id, d.sport, d.season, d.matches.length + ' maç');
    } catch (e) {
      log('HATA', id, e.message);
      index.errors.push({ id, error: e.message });
      const kept = src.sport && src.season ? readJSON(`${src.sport}-${src.season}.json`) : null;
      if (kept && kept.matches && kept.matches.length) {
        if (!current[kept.sport] || (kept.season || '') > (current[kept.sport].season || '')) current[kept.sport] = kept;
        JSON.stringify(kept).replace(/img\/([0-9a-f]+-\d+\.png)/g, (_, f) => { usedImgs.add(f); return _; });
        recordSource(src, 'error-kept-previous', { matches: kept.matches.length, players: (kept.players || []).length, updated: kept.updated, error: e.message });
      } else {
        recordSource(src, 'error', { error: e.message });
      }
    }
  }

  // ---------- 2. Canlı API kaynakları (ESPN futbol, EuroLeague basketbol) ----------
  const apiOut = {};
  const targetBySport = { futbol: [], basketbol: [] };
  for (const t of TARGET_MATCHES_RAW) {
    const [sp, apiId] = t.split(':');
    if (sp && apiId && targetBySport[sp]) targetBySport[sp].push(apiId);
  }

  for (const sport of ['futbol', 'basketbol']) {
    const prev = readJSON(`api-${sport}.json`);
    apiOut[sport] = prev;
    if (!current[sport] || !current[sport].season) continue;

    let a = null;
    let newlyFinished = false;
    if (SYNC_MODE === 'match-poll' && prev && Array.isArray(prev.teamFixtures)) {
      const targets = targetBySport[sport];
      if (!targets.length) {
        apiStatuses[sport] = { status: 'skipped', fixtures: prev.teamFixtures.length, error: prev.error || null };
        continue;
      }
      a = JSON.parse(JSON.stringify(prev));
      for (const apiId of targets) {
        const fx = a.teamFixtures.find(x => String(x.id) === String(apiId));
        if (!fx) continue;
        const wasDone = fx.status === 'FT' || fx.status === 'AOT';
        try {
          if (sport === 'futbol') {
            const sum = await FREE.espnMatchSummary(apiId);
            if (sum) {
              fx.hs = sum.hs; fx.as = sum.as;
              fx.status = sum.completed ? 'FT' : (sum.state === 'in' ? 'LIVE' : fx.status);
              if (!wasDone && fx.status === 'FT') newlyFinished = true;
            }
          } else {
            const bd = await FREE.euroleagueGameBreakdown(current[sport].season, apiId);
            if (bd) {
              if (bd.homeScore != null && bd.awayScore != null) { fx.hs = bd.homeScore; fx.as = bd.awayScore; }
              if (bd.homeQuarters && bd.homeQuarters.length >= 4) fx.quarters = { home: bd.homeQuarters, away: bd.awayQuarters, ...(bd.overtime ? { extra: bd.extraPeriods } : {}) };
              if (bd.played) { fx.status = bd.overtime ? 'AOT' : 'FT'; if (!wasDone) newlyFinished = true; }
            }
          }
        } catch (e) { log(`tek maç yoklama hatası (${sport}:${apiId}):`, e.message); }
      }
      // Maç yeni bittiyse puan durumu (splits) için tam lig fikstürünü tazele
      if (newlyFinished) {
        log(`maç tamamlandı (${sport}) — puan durumu yenileniyor`);
        a = sport === 'futbol'
          ? await FREE.espnFootball(current[sport].season, log, a, { skipPlayers: true })
          : await FREE.euroleague(current[sport].season, log, a, { skipStats: true });
      }
    } else if (API_KEY && process.env.USE_API_SPORTS === '1') {
      a = await fetchApi(sport, current[sport].season, meta);
    } else {
      const freeOpts = SYNC_MODE === 'fixtures'
        ? { skipLeagues: true, skipPlayers: true, skipStats: true }
        : {};
      a = sport === 'futbol'
        ? await FREE.espnFootball(current[sport].season, log, prev, freeOpts)
        : await FREE.euroleague(current[sport].season, log, prev, freeOpts);
    }

    a.checked = nowIso;
    if (sport === 'basketbol' && Array.isArray(a.players)) a.players = PN.normalizeApiPlayers(a.players);
    let status = 'updated';
    if (a.error && prev && prev.teamFixtures && prev.teamFixtures.length) {
      prev.error = a.error; prev.checked = a.checked; a = prev; status = 'error-kept-previous';
    } else if (prev && prev.teamFixtures && prev.teamFixtures.length && (!a.teamFixtures || a.teamFixtures.length < prev.teamFixtures.length * 0.5)) {
      prev.error = `API eksik veri döndürdü (${(a.teamFixtures || []).length} fikstür); önceki veri korunuyor.`; prev.checked = a.checked; a = prev; status = 'error-kept-previous';
    }
    if (sport === 'basketbol' && Array.isArray(a.players)) a.players = PN.normalizeApiPlayers(a.players);
    preservePlayerPhotos(prev, a, true);
    apiOut[sport] = a;
    const changed = writeIfChanged(`api-${sport}.json`, a);
    if (status === 'updated') status = 'ok';
    apiStatuses[sport] = { status, fixtures: (a.teamFixtures || []).length, error: a.error || null };
  }
  if (API_KEY) writeIfChanged('api-meta.json', meta);

  // ---------- 2b. Türkiye Kupası (TFF): bütün takımlar ----------
  let kupa = readJSON('kupa-futbol.json');
  if (current.futbol && current.futbol.season) {
    const beklenen = targetBySport.futbol.some(x => /^t\d+$/.test(x)) || TFF.kupaHedefleri(kupa, Date.now()).length > 0;
    if (SYNC_MODE !== 'match-poll' || beklenen) {
      if (!syncState.kupaDenendi) syncState.kupaDenendi = {};
      let ilk = true;
      const getText = async url => {
        if (!ilk) await new Promise(r => setTimeout(r, 700)); // siteye yük bindirme
        ilk = false;
        // Son 60 istek yalnız skor listesine ayrılır; maç ayrıntıları akşam skorunu engellemesin
        if (!/pageID=598/.test(url) && FREE.getRequestReport().counts.tff >= 200) throw new Error('tff ayrıntı tavanı doldu (200)');
        const r = await FREE.fetchWithBackoff(url, { source: 'tff', maxRetries: 1, headers: { Accept: 'text/html' } });
        return new TextDecoder('windows-1254').decode(await r.arrayBuffer());
      };
      const yeni = await TFF.kupaGuncelle({ prev: kupa, season: current.futbol.season, getText, kip: SYNC_MODE, denendi: syncState.kupaDenendi, log });
      if (yeni) { kupa = yeni; writeIfChanged('kupa-futbol.json', kupa); }
    }
  }
  checkpoint('kupa');

  // ---------- 3. Lig istatistik dosyaları (yalnız daily kipinde) ----------
  const LG = require('./leagues.js');
  const LSRC = SOURCES.leagues || {};
  const ligStatuses = [];
  if (!SKIP_EXCEL && JSZip) {
    for (const [file, keys] of [['lig-futbol.json', ['sl', 'uel']], ['lig-basketbol.json', ['el', 'bsl']]]) {
      const prev = readJSON(file) || {};
      const outL = { ...prev };
      for (const k of keys) {
        const id = LSRC[k]; if (!id) continue;
        try {
          const prevMeta = meta.drive && meta.drive[id];
          const { buf, modified, etag, notModified } = await download(id, prevMeta);
          if (notModified && prev[k]) {
            log('Lig dosyası 304 (değişmedi):', k);
            ligStatuses.push({ key: k, id, file, status: 'unchanged', modified: prev[k].modified || null });
            continue;
          }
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
          const prevCount = prev[k] ? (prev[k].kind === 'futbol' ? (prev[k].teams || []).length : (prev[k].players || []).length) : 0;
          const newCount = d.kind === 'futbol' ? d.teams.length : d.players.length;
          if (prevCount && newCount < prevCount * 0.6) {
            throw new Error(`Lig satır sayısı beklenmedik şekilde düştü (${prevCount} → ${newCount}); önceki veri korunuyor.`);
          }
          d.modified = modified || nowIso;
          d.source = id; d.hash = hash;
          if (!meta.drive) meta.drive = {};
          meta.drive[id] = { etag: etag || null, modified: d.modified };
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
  } else {
    index.leagues = Array.isArray(prevIndex.leagues) ? prevIndex.leagues : [];
  }
  if (ligStatuses.length) index.leagues = ligStatuses;

  // BSL fikstür + puan durumu (API_SPORTS_KEY varsa ve daily kipinde)
  if (API_KEY && SYNC_MODE === 'daily') {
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

  // ---------- 4. A1 + A2 + A5: Tek maç kaydı birleştirme, detay tamamlama, bayatlık denetimi ----------
  const ligB = readJSON('lig-basketbol.json') || {};
  const bslUpcoming = (ligB.bsl && Array.isArray(ligB.bsl.upcoming)) ? ligB.bsl.upcoming : [];
  const mergedBySport = {};
  const allStale4h = [];
  const allStale24h = [];

  for (const sport of ['futbol', 'basketbol']) {
    const doc = current[sport];
    if (!doc) continue;
    const apiDoc = apiOut[sport];
    const mergeRes = B.mergeMatches({
      sport,
      season: doc.season || '2026-27',
      excelMatches: doc.matches || [],
      excelFixtures: doc.fixtures || [],
      apiFixtures: [...((apiDoc && apiDoc.teamFixtures) || []), ...(sport === 'futbol' ? TFF.bjkFiksturu(kupa) : [])],
      bjkTeamId: apiDoc && apiDoc.team,
      apiSource: apiDoc && apiDoc.source,
      apiChecked: apiDoc && apiDoc.checked,
      bslUpcoming: sport === 'basketbol' ? bslUpcoming : [],
      details: doc.details || null,
      excelUpdated: doc.updated,
      nowIso,
    });

    // Tamamlanan birleşik maçları sezon matches dizisine yansıt
    doc.matches = B.projectSeasonMatches(sport, mergeRes.rawMerged, doc.details || null);

    // A2 + ENGEL 3: Eksik detayları canlı API'den tamamla ve oyuncu adlarını kadroyla eşle
    let enriched = false;
    if (sport === 'futbol') {
      enriched = await enrichFootballDetails(doc, apiDoc, mergeRes.rawMerged, FREE, B, id => TFF.bjkOzeti(kupa, id));
    } else {
      enriched = await enrichBasketDetails(doc, mergeRes.rawMerged, FREE);
      // EuroLeague puan durumunu güncel api-basketbol.json splits.E ile hizala (ör. 6G-13M)
      doc.standings = B.syncEuroLeagueStandings(doc.standings, apiDoc);
    }

    // Zenginleştirme sonrası durumları (detay tamam / skor geldi) bir kez daha netleştir
    const finalMerge = enriched ? B.mergeMatches({
      sport,
      season: doc.season || '2026-27',
      excelMatches: doc.matches || [],
      excelFixtures: doc.fixtures || [],
      apiFixtures: [...((apiDoc && apiDoc.teamFixtures) || []), ...(sport === 'futbol' ? TFF.bjkFiksturu(kupa) : [])],
      bjkTeamId: apiDoc && apiDoc.team,
      apiSource: apiDoc && apiDoc.source,
      apiChecked: apiDoc && apiDoc.checked,
      bslUpcoming: sport === 'basketbol' ? bslUpcoming : [],
      details: doc.details || null,
      excelUpdated: doc.updated,
      nowIso,
    }) : mergeRes;

    doc.matches = B.projectSeasonMatches(sport, finalMerge.rawMerged, doc.details || null);
    doc.unified = finalMerge.unified;
    doc.summary = B.computeTeamSummary(sport, finalMerge.unified);
    doc.staleMatches = finalMerge.staleness.staleOver4h.map(s => ({
      id: s.id, date: s.date, dateTime: s.dateTime, competition: s.competition, rival: s.rival,
      apiId: s.apiId || null, autoSource: Boolean(s.autoSource), manual: Boolean(s.manual),
      statusNote: s.statusNote, staleHours: s.staleHours, criticalStale: s.criticalStale,
    }));
    doc.pendingLatest = finalMerge.staleness.pendingLatest ? {
      id: finalMerge.staleness.pendingLatest.id,
      date: finalMerge.staleness.pendingLatest.date,
      dateTime: finalMerge.staleness.pendingLatest.dateTime,
      competition: finalMerge.staleness.pendingLatest.competition,
      rival: finalMerge.staleness.pendingLatest.rival,
      home: finalMerge.staleness.pendingLatest.home,
      autoSource: Boolean(finalMerge.staleness.pendingLatest.autoSource),
      manual: Boolean(finalMerge.staleness.pendingLatest.manual),
      statusNote: finalMerge.staleness.pendingLatest.statusNote || 'sonuç bekleniyor',
    } : null;

    // Basketbol fixtures listesini birleşik saatli kayıtlarla tutarlı tut (ör. Körfez tek tarih/saat)
    if (sport === 'basketbol') {
      doc.fixtures = finalMerge.unified
        .filter(m => m.status === 'planlandı' || m.status === 'canlı' || m.status === 'ertelendi')
        .map(m => ({
          date: m.dateTime || m.date,
          hasTime: m.hasTime,
          home: m.home,
          org: m.competition,
          round: m.round || '',
          opp: m.rival,
          venue: m.venue || '',
          status: m.status,
          source: m.source,
        }));
    }

    mergedBySport[sport] = finalMerge;
    for (const s of finalMerge.staleness.staleOver4h) {
      allStale4h.push({ sport, id: s.id, apiId: s.apiId || null, autoSource: Boolean(s.autoSource), manual: Boolean(s.manual), rival: s.rival, dateTime: s.dateTime, staleHours: s.staleHours, statusNote: s.statusNote });
    }
    for (const s of finalMerge.staleness.staleOver24h) {
      allStale24h.push({ sport, id: s.id, apiId: s.apiId || null, autoSource: true, manual: false, rival: s.rival, dateTime: s.dateTime, staleHours: s.staleHours, statusNote: s.statusNote });
    }

    const file = `${doc.sport}-${doc.season || 'sezon'}.json`;
    doc.checked = nowIso;
    const prevFile = readJSON(file);
    if (!prevFile || stable(prevFile) !== stable(doc)) {
      doc.updated = nowIso;
    } else {
      doc.updated = prevFile.updated || doc.updated;
    }
    writeIfChanged(file, doc);
    index.seasons[doc.sport].push({ season: doc.season, file, updated: doc.updated, matches: doc.matches.length, players: (doc.players || []).length });
    const srcEntry = index.sources.find(s => s.sport === doc.sport && s.season === doc.season);
    if (srcEntry) { srcEntry.matches = doc.matches.length; srcEntry.players = (doc.players || []).length; srcEntry.updated = doc.updated; }
    log(`birleşik ${sport}: ${doc.matches.length} oynanan, ${finalMerge.unified.length} toplam kayıt (bayat>4sa: ${finalMerge.staleness.staleOver4h.length}, oto>24sa: ${finalMerge.staleness.staleOver24h.length})`);
  }
  checkpoint('merge');
  for (const k of Object.keys(index.seasons)) index.seasons[k].sort((a, b) => (a.season < b.season ? 1 : -1));

  // ---------- 5. Logolar + Widget özeti (yalnız birleşik listeden + Türkçe takım adları!) ----------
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
  const ALIAS = { praha: 'prague', munchen: 'munich', koln: 'cologne', sevilla: 'seville', napoli: 'naples', roma: 'roma', lisboa: 'lisbon', bialystok: 'bialystok', lyonnais: 'lyon', saint: 'st' };
  const DROP = new Set(['fc', 'sk', 'sc', 'cf', 'ac', 'as', 'afc', 'rsc', 'gnk', 'hnk', 'tc', 'sf', 'sfk', 'fk', 'kv', 'bk', 'if', 'ik', 'royale', 'royal', 'red', 'bull', 'olympique', 'de', 'of', 'the', 'club', 'calcio', 'cp', 'sv', 'vfb', 'vfl', 'tsg', 'ssc', 'ud', 'cd', 'rc', 'osc', 'aek', 'ofi', 'pfc', 'nk', 'jk', 'bb', 'sad', '04', '05', '1899', '1907', '1909', '1910', 'kulubu', 'spor', 'kulubu']);
  const fold = s => String(s || '').toLocaleLowerCase('tr').replace(/ø/g, 'o').replace(/ł/g, 'l').replace(/đ/g, 'd').replace(/ß/g, 'ss').replace(/æ/g, 'ae').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i');
  const core = s => fold(s).replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean).map(w => ALIAS[w] || w).filter(w => !DROP.has(w) || w === 'spor').filter(w => w !== 'spor').join('');
  const lev = (a, b) => { if (Math.abs(a.length - b.length) > 3) return 9; let p = Array.from({ length: b.length + 1 }, (_, j) => j); for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[b.length]; };
  const resolveNames = (sp, map) => {
    const names = new Set();
    const d = current[sp], a = apiOut[sp];
    if (d) { d.matches.forEach(m => names.add(m['Rakip'] || m.rakip || m.rival)); (d.standings || []).forEach(t => t.rows.forEach(r => names.add(r.team))); }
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

  function unifiedNextMatches(sport, n = 4) {
    const mRes = mergedBySport[sport];
    if (!mRes || !Array.isArray(mRes.unified)) return nextMatches(apiOut[sport], n);
    const cutoff = Date.now() - 2 * 3600e3;
    return mRes.unified
      .filter(m => (m.status === 'planlandı' || m.status === 'canlı') && (B.parseTimestampMs(m.dateTime || m.date) || 0) > cutoff)
      .slice(0, n)
      .map(m => ({
        date: m.dateTime || m.date,
        hasTime: m.hasTime,
        rival: B.displayTeamName(m.rival, sport),
        rivalId: null,
        home: m.home,
        league: m.competition,
        round: m.round || '',
        venue: m.venue || '',
        source: m.source,
      }));
  }

  const block = sp => {
    const d = current[sp]; if (!d) return null;
    return {
      season: d.season,
      results: widgetResults(d, 8).map(r => ({ ...r, rival: B.displayTeamName(r.rival, sp) })),
      next: unifiedNextMatches(sp, 4),
      tables: tablesOf(d, apiOut[sp]),
      leaders: leaderBoards(d),
      summary: d.summary || null,
      ...(d.pendingLatest ? { pendingLatest: d.pendingLatest } : {}),
    };
  };
  const widget = {
    futbol: block('futbol'),
    basketbol: block('basketbol'),
    logos,
    logosB,
    bslUpdated: (ligB.bsl && ligB.bsl.modified) || null,
  };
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
        rival: B.displayTeamName(nx.rival, sp),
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
  widget.checked = nowIso;
  widget.updated = (prevWidget && stable(prevWidget) === stable(widget)) ? (prevWidget.updated || nowIso) : nowIso;
  writeIfChanged('widget.json', widget);

  // TAMGA oyuncu/takım widget'ları: tek yalın dosya. Üretilemezse önceki dosya kalır.
  try {
    const { odakVerisi, rakipleriTamamla } = require('./widget-odak.js');
    const onceki = readJSON('widget-odak.json');
    // EuroLeague rakip takım toplamları: yalnız eksik maçlar sorulur, kayıt birikir.
    const elSezon = (current.basketbol && current.basketbol.season) || '';
    let elRakip = readJSON('el-rakip.json');
    if (!elRakip || (elSezon && elRakip.season !== elSezon)) elRakip = { kind: 'el-rakip', source: 'EuroLeague', season: elSezon, games: {} };
    try {
      const n = await rakipleriTamamla(elRakip.games, current.basketbol && current.basketbol.matches, id => FREE.euroleagueGameBreakdown(current.basketbol.season, id));
      if (n) { elRakip.updated = nowIso; writeIfChanged('el-rakip.json', elRakip); log(`EuroLeague rakip istatistiği: ${n} maç eklendi`); }
    } catch (e) { log('EuroLeague rakip istatistiği alınamadı:', e.message); }
    const odak = { kind: 'widget-odak', surum: 1, ...odakVerisi(current.futbol, current.basketbol, kupa, elRakip.games) };
    if (!odak.f.maclar.length || !odak.f.oyuncular.length) throw new Error('futbol özeti boş');
    odak.updated = onceki && stable(onceki) === stable(odak) ? onceki.updated || nowIso : nowIso;
    writeIfChanged('widget-odak.json', odak);
  } catch (e) { log('widget-odak üretilemedi, önceki dosya korunuyor:', e.message); }

  // Temizlik: yalnızca son çıktılarda (widget + güncel sezon dosyaları) geçen yerel PNG'ler kalsın
  const referenced = new Set();
  const scanRefs = o => { for (const m of JSON.stringify(o).matchAll(/img\/([0-9a-f]{14}-\d+\.png)/g)) referenced.add(m[1]); };
  scanRefs(widget);
  for (const sp of ['futbol', 'basketbol']) if (current[sp]) scanRefs(current[sp]);
  if (!index.errors.length && !SKIP_EXCEL) for (const f of fs.readdirSync(IMG)) {
    if (/^[0-9a-f]{14}-\d+\.png$/.test(f) && !referenced.has(f)) fs.unlinkSync(path.join(IMG, f));
  }

  const reqReport = FREE.getRequestReport();
  log('Kaynak istek raporu:', JSON.stringify(reqReport));
  const st = a => a ? { checked: a.checked, error: a.error, source: a.source || 'API-Sports' } : null;
  if (kupa) index.kupa = { source: 'TFF', checked: kupa.checked, error: kupa.error || null, matches: kupa.matches.length };
  index.api = {
    futbol: apiOut.futbol ? { ...st(apiOut.futbol), ...(apiStatuses.futbol || {}) } : null,
    basketbol: apiOut.basketbol ? { ...st(apiOut.basketbol), ...(apiStatuses.basketbol || {}) } : null,
    keySet: Boolean(API_KEY),
  };
  index.stale = {
    over4h: allStale4h,
    over24h: allStale24h,
  };
  index.reviewItems = [
    ...((current.futbol && Array.isArray(current.futbol.reviewItems)) ? current.futbol.reviewItems : []),
    ...((current.basketbol && Array.isArray(current.basketbol.reviewItems)) ? current.basketbol.reviewItems : []),
  ];
  index.requestReport = reqReport;
  index.updated = (prevIndex && stable(prevIndex) === stable(index)) ? (prevIndex.updated || nowIso) : nowIso;
  writeIfChanged('index.json', index);

  // ENGEL 2: Çalışma tamamlandı — denetim saatini ve günlük istek sayacını .bjk-sync-state.json içine kaydet
  SS.markRunComplete(syncState, SYNC_MODE, nowIso);
  syncState.requests = reqReport;
  SS.saveSyncState(syncState, statePath);

  if (index.errors.length && !index.seasons.futbol.length && !index.seasons.basketbol.length) process.exit(1);
})();


