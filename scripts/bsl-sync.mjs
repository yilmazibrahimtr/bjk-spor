#!/usr/bin/env node
// BJK Spor — BSL (Türkiye Sigorta Basketbol Süper Ligi) fikstür + puan durumu senkronizasyonu
// Kaynak: API-Sports Basketball (https://v1.basketball.api-sports.io), başlık: x-apisports-key
// Node 22 yerleşik fetch kullanır — ek paket GEREKMEZ.
// Günlük bütçe: 2–3 istek (BSL_LEAGUE_ID verilirse 2; ücretsiz plan 100 istek/gün).
// TBF'nin kendi API'si (tools/tbf_local_sync.py) Türkiye dışı IP'leri Cloudflare ile engellediği için
// Kore'den / bulut sunucularından çalışan otomatik akış bu betiği kullanır.
//
// Kullanım:
//   API_SPORTS_KEY=... node scripts/bsl-sync.mjs          # fikstür + puan durumu → docs/data/lig-basketbol.json (bsl)
//   API_SPORTS_KEY=... node scripts/bsl-sync.mjs --dry-run
//   BSL_LEAGUE_ID=... BSL_SEASON=2026-2027 node scripts/bsl-sync.mjs   # lig/sezon aramasını atla
// scripts/update.js içinden: await syncBsl({ apiKey: process.env.API_SPORTS_KEY })
//
// Ortam değişkenleri: API_SPORTS_KEY, BSL_LEAGUE_ID, BSL_SEASON, BSL_API_BASE
// Güvenlik: hata / eksik anahtar / kısa puan durumu durumunda docs/data/lig-basketbol.json dosyasına DOKUNULMAZ.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(HERE, '..');
const DEFAULT_BASE = 'https://v1.basketball.api-sports.io';
const LIG_FILE = 'lig-basketbol.json';

const FINISHED_STATUSES = new Set(['FT', 'AOT', 'AWD', 'ABD']);
const MIN_BSL_TEAMS = 14; // scripts/verify-data.mjs felaket eşiği
const REQUEST_TIMEOUT_MS = 25000;

// ---------------------------------------------------------------------------
// İsim / takım normalleştirme (docs/player-names.js normKey kurallarıyla aynı)
// ---------------------------------------------------------------------------
const TR_MAP = {
  'İ': 'i', 'I': 'i', 'ı': 'i', 'Ş': 's', 'ş': 's', 'Ğ': 'g', 'ğ': 'g',
  'Ç': 'c', 'ç': 'c', 'Ö': 'o', 'ö': 'o', 'Ü': 'u', 'ü': 'u', 'Â': 'a', 'â': 'a', 'Î': 'i', 'î': 'i', 'Û': 'u', 'û': 'u',
};
export function normKey(s) {
  let t = '';
  for (const ch of String(s == null ? '' : s)) t += TR_MAP[ch] ?? ch;
  return t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
}
function foldTokens(s) {
  let t = '';
  for (const ch of String(s == null ? '' : s)) t += TR_MAP[ch] ?? ch;
  return t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
}

// API-Sports / TBF adları → sitedeki kanonik kısa adlar (clubs/standings ile aynı)
export const TEAM_ALIASES = {
  pizzabullsbordobandirma: 'Bandırma', bordobandirma: 'Bandırma', bandirma: 'Bandırma', teksutbandirma: 'Bandırma',
  besiktas: 'Beşiktaş', besiktasfuzulistanbul: 'Beşiktaş', besiktasbasketbol: 'Beşiktaş',
  fenerbahce: 'Fenerbahçe', fenerbahcebeko: 'Fenerbahçe',
  anadoluefes: 'Anadolu Efes', anadoluefesistanbul: 'Anadolu Efes',
  galatasaray: 'Galatasaray', galatasaraymcttechnic: 'Galatasaray',
  tofas: 'Tofaş', turktelekom: 'Türk Telekom',
  aliagapetkim: 'Aliağa Petkim', aliagapetkimspor: 'Aliağa Petkim',
  karsiyaka: 'Karşıyaka', karsiyakabasketbol: 'Karşıyaka',
  bahcesehir: 'Bahçeşehir Koleji', bahcesehirkoleji: 'Bahçeşehir Koleji',
  bioteknokentkorfez: 'Bioteknokent Körfez', bioteknokentkorfezbelediyesi: 'Bioteknokent Körfez', korfezbasketbol: 'Bioteknokent Körfez',
  trabzonspor: 'Trabzonspor',
  yukateldenizli: 'Yukatel Denizli', yukateldenizlibasket: 'Yukatel Denizli', denizlibasketbol: 'Yukatel Denizli',
  glintcayirova: 'Glint Çayırova', glintcayirovabelediyesi: 'Glint Çayırova', cayirovabelediyesi: 'Glint Çayırova',
  esenlererokspor: 'Esenler Erokspor', erokspor: 'Esenler Erokspor',
  bursaspor: 'Bursaspor', bursasporkoleji: 'Bursaspor',
};

function titleTr(raw) {
  return String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim()
    .split(' ').filter(Boolean)
    .map(w => {
      const low = w.toLocaleLowerCase('tr');
      const first = low.charAt(0) === 'i' && w.charAt(0) === 'İ' ? 'İ' : low.charAt(0).toLocaleUpperCase('tr');
      return first + low.slice(1);
    }).join(' ');
}

export function canonicalTeam(raw, knownTeams = []) {
  const name = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
  if (!name) return '';
  const k = normKey(name);
  if (!k) return name;
  if (TEAM_ALIASES[k]) return TEAM_ALIASES[k];
  const known = knownTeams.map(t => [normKey(t), t]).filter(x => x[0]);
  for (const [kk, t] of known) if (kk === k) return t;
  const hits = known.filter(([kk]) => kk.length >= 4 && (k.includes(kk) || kk.includes(k))).sort((a, b) => b[0].length - a[0].length);
  if (hits.length) return hits[0][1];
  const toks = new Set(foldTokens(name).filter(w => w.length >= 4));
  if (toks.size) {
    const scored = [];
    for (const [kk, t] of known) {
      const kt = new Set(foldTokens(t).filter(w => w.length >= 4));
      let sc = 0; for (const w of toks) if (kt.has(w)) sc++;
      if (sc) scored.push([sc, kk.length, t]);
    }
    scored.sort((a, b) => b[0] - a[0] || b[1] - a[1]);
    if (scored.length && (scored.length === 1 || scored[0][0] > scored[1][0])) return scored[0][2];
  }
  return titleTr(name);
}

export function knownTeamsFromPayload(payload) {
  const bsl = payload?.bsl || {};
  const names = [];
  for (const c of bsl.clubs || []) if (c?.team) names.push(c.team);
  for (const s of bsl.standings || []) if (s?.['Takım']) names.push(s['Takım']);
  for (const t of bsl.teamStats || []) if (t?.['Takım']) names.push(t['Takım']);
  for (const p of bsl.players || []) if (p?.team) names.push(p.team);
  const seen = new Set(); const out = [];
  for (const n of names) { const k = normKey(n); if (k && !seen.has(k)) { seen.add(k); out.push(n); } }
  return out;
}

// ---------------------------------------------------------------------------
// API-Sports istemcisi (yalnızca x-apisports-key başlığı)
// ---------------------------------------------------------------------------
function apiErrorText(j) {
  const e = j?.errors;
  if (!e) return '';
  if (Array.isArray(e)) return e.filter(Boolean).join(' ');
  if (typeof e === 'object') return Object.values(e).filter(Boolean).join(' ');
  return String(e);
}

async function apiGet({ baseUrl, apiKey, path: p, params = {}, fetchImpl = fetch }) {
  const url = new URL(baseUrl.replace(/\/+$/, '') + p);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  let res;
  try {
    res = await fetchImpl(url.toString(), {
      headers: { 'x-apisports-key': apiKey },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (e) {
    throw new Error(`API-Sports'a ulaşılamadı (${p}): ${e.message}`);
  }
  const text = await res.text();
  let j = null;
  try { j = JSON.parse(text); } catch { /* aşağıda hata olarak ele alınır */ }
  if (!res.ok) throw new Error(`API-Sports HTTP ${res.status} (${p})`);
  if (!j || typeof j !== 'object') throw new Error(`API-Sports geçersiz yanıt (${p})`);
  const err = apiErrorText(j);
  if (err) throw new Error(`API-Sports: ${err}`);
  if (!Array.isArray(j.response)) throw new Error(`API-Sports yanıtında response dizisi yok (${p})`);
  return j;
}

function leagueCandidates(resp) {
  const list = (resp || []).map(x => x && x.league ? { ...x.league, country: x.country, seasons: x.seasons } : x).filter(Boolean);
  const tr = list.filter(l => /turkey|türkiye|turkiye/i.test(String(l?.country?.name || '')));
  const pool = tr.length ? tr : list;
  const leagues = pool.filter(l => !/cup/i.test(String(l?.type || '')) && !/women|kadın|u\d\d/i.test(String(l?.name || '')));
  const named = leagues.filter(l => /super league|bsl|süper/i.test(String(l?.name || '')));
  if (named.length) named.sort((a, b) => String(a.name).localeCompare(String(b.name)));
  return (named.length ? named : leagues).map(l => ({ id: Number(l.id), name: l.name, seasons: (l.seasons || []).map(s => String(s.season)) }));
}

function pickSeason(candidate, seasons) {
  for (const s of seasons) if (candidate.seasons?.includes(s)) return s;
  return seasons[0];
}

// ---------------------------------------------------------------------------
// Dönüştürme: yaklaşan maçlar ve puan durumu
// ---------------------------------------------------------------------------
function toNum(v, d = 0) { const n = Number(v); return Number.isFinite(n) ? n : d; }

export function buildUpcoming(games, knownTeams) {
  const up = [];
  for (const g of games || []) {
    const st = String(g?.status?.short || '').toUpperCase();
    if (FINISHED_STATUSES.has(st)) continue;
    if (st && st !== 'NS' && st !== 'POST') continue; // canlı/iptal/askıdaki maçlar listeye girmez
    const home = canonicalTeam(g?.teams?.home?.name, knownTeams);
    const away = canonicalTeam(g?.teams?.away?.name, knownTeams);
    if (!home || !away) continue;
    const item = {
      id: g.id,
      date: g.date || null,
      week: String(g.week || g.stage || '').trim(),
      home, away,
      venue: String(g.venue || '').trim(),
      city: String(g.country?.name || '').trim(),
      status: st || 'NS',
      statusText: st === 'POST' ? 'Ertelendi' : 'Oynanmadı',
      source: 'api-sports',
    };
    up.push(item);
  }
  up.sort((a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999')) || (+a.id || 0) - (+b.id || 0));
  return up;
}

export function buildStandings(resp, knownTeams) {
  const flat = [];
  const walk = arr => { for (const x of arr || []) { if (Array.isArray(x)) walk(x); else if (x && typeof x === 'object') flat.push(x); } };
  walk(resp);
  const rows = flat.filter(r => r && r.team && r.team.name);
  if (!rows.length) return [];
  // Birden fazla aşama/grup varsa en çok satırı olanı (normal sezon) seç
  const byStage = new Map();
  for (const r of rows) { const s = String(r.stage || ''); if (!byStage.has(s)) byStage.set(s, []); byStage.get(s).push(r); }
  let chosen = rows;
  if (byStage.size > 1) {
    chosen = [...byStage.values()].sort((a, b) => b.length - a.length)[0];
  }
  const seen = new Set(); const out = [];
  for (const r of chosen) {
    const tid = r.team.id ?? r.team.name;
    if (seen.has(tid)) continue;
    seen.add(tid);
    const played = toNum(r.games?.played);
    const w = toNum(r.games?.win?.total ?? r.games?.win);
    const l = toNum(r.games?.lose?.total ?? r.games?.lose);
    const pf = toNum(r.points?.for);
    const pa = toNum(r.points?.against);
    out.push({
      'Sıra': toNum(r.position, out.length + 1) || out.length + 1,
      'Takım': canonicalTeam(r.team.name, knownTeams),
      'Maç': played, 'G': w, 'M': l,
      'G %': played ? +(w / played).toFixed(2) : 0,
      'Attığı': pf, 'Yediği': pa, 'Averaj': pf - pa,
      'Puan': 2 * w + l, // BSL: galibiyet 2, mağlubiyet 1 puan
    });
  }
  out.sort((a, b) => a['Sıra'] - b['Sıra'] || b['Averaj'] - a['Averaj']);
  out.forEach((r, i) => { r['Sıra'] = i + 1; });
  return out;
}

export function validateStandings(rows) {
  if (!Array.isArray(rows) || rows.length < MIN_BSL_TEAMS) return false;
  for (const r of rows) {
    if (!r || !r['Takım'] || typeof r['Maç'] !== 'number' || !Number.isFinite(r['Maç'])) return false;
    if (typeof r['G'] !== 'number' || typeof r['M'] !== 'number') return false;
  }
  if (!rows.some(r => /be[sş]ikta[sş]/i.test(r['Takım']))) return false;
  return true;
}

// Bulut yedek kaynağı: Drive sezon dosyasındaki BSL fikstürü (basketbol-2026-27.json → fixtures).
// API-Sports ücretsiz planı 2026-27 sezonuna erişemediğinde Beşiktaş'ın yaklaşan BSL maçları
// buradan gösterilir (ek istek yok; zaten depoda olan Excel verisi).
export function buildUpcomingFromSeasonFixtures(fixtures, knownTeams, nowMs = Date.now()) {
  const up = [];
  for (const f of fixtures || []) {
    if (String(f?.org || '').toUpperCase() !== 'BSL') continue;
    if (/Oynandı/i.test(String(f.note || ''))) continue;
    const opp = canonicalTeam(f.opp, knownTeams);
    if (!opp) continue;
    const d = f.date || null;
    if (d) {
      const t = Date.parse(String(d).length <= 10 ? `${d}T00:00:00+03:00` : d);
      if (Number.isFinite(t) && t < nowMs - 3 * 3600e3) continue; // tarihi geçmiş
    }
    const provisional = /geçici/i.test(String(f.note || ''));
    const week = String(f.round || '').replace(/^Week\s+(\d+)$/i, '$1. Hafta');
    up.push({
      id: null,
      date: d,
      week,
      home: f.home ? 'Beşiktaş' : opp,
      away: f.home ? opp : 'Beşiktaş',
      venue: String(f.venue || '').trim(),
      city: '',
      status: 'NS',
      statusText: provisional ? 'Tarih geçici' : 'Oynanmadı',
      ...(f.tv ? { broadcast: String(f.tv) } : {}),
      ...(provisional ? { provisional: true } : {}),
      source: 'drive-excel',
    });
  }
  up.sort((a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999')));
  return up;
}

export function readSeasonFixtures(outDir) {
  try {
    const p = path.join(outDir, 'basketbol-2026-27.json');
    const j = JSON.parse(fs.readFileSync(p, 'utf8'));
    return Array.isArray(j?.fixtures) ? j.fixtures : [];
  } catch { return []; }
}

// ---------------------------------------------------------------------------
// İstatistik ucu sondası (1 oynanmış maç): /games/statistics/players + /games/statistics/teams
// Amaç: API-Sports'un BSL 2026-27 için kutu skoru (2P/3P/FT/REB/AST/STL/BLK/TO/PF) verip
// vermediğini kesin olarak öğrenmek. İlk çalıştırmada bir kez çalışır (2 istek); sonrasında
// bsl.sync.probe kayıtlı olduğu için atlanır. Güvenli: hata olsa bile ana senkronu bozmaz.
// ---------------------------------------------------------------------------
export function summarizePlayerStats(rows, game) {
  const list = Array.isArray(rows) ? rows : [];
  const out = { ok: true, rows: list.length, gameId: game?.id ?? null };
  if (!list.length) { out.empty = true; return out; }
  const has = k => list.some(x => x && x[k] !== undefined && x[k] !== null);
  const hasDeep = (k, sub) => list.some(x => x && x[k] && x[k][sub] !== undefined && x[k][sub] !== null);
  out.fields = {
    player: list.some(x => x?.player?.name), type: has('type'), minutes: has('minutes'), points: has('points'),
    field_goals: hasDeep('field_goals', 'total') || hasDeep('field_goals', 'attempts'),
    threepoint_goals: hasDeep('threepoint_goals', 'total') || hasDeep('threepoint_goals', 'attempts'),
    freethrows_goals: hasDeep('freethrows_goals', 'total') || hasDeep('freethrows_goals', 'attempts'),
    rebounds: hasDeep('rebounds', 'total'), assists: has('assists'), steals: has('steals'), blocks: has('blocks'),
    turnovers: has('turnovers'), personal_fouls: has('personal_fouls') || has('fouls'),
    pir_or_efficiency: has('pir') || has('efficiency') || has('valuation'),
  };
  out.missing = Object.entries(out.fields).filter(([, v]) => !v).map(([k]) => k);
  const r = list.find(x => (Number(x?.minutes ? String(x.minutes).split(':')[0] : 0) > 0)) || list[0];
  const n = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const fgT = n(r?.field_goals?.total), fgA = n(r?.field_goals?.attempts);
  const ftT = n(r?.freethrows_goals?.total), ftA = n(r?.freethrows_goals?.attempts);
  const sample = {
    player: r?.player?.name ?? null, type: r?.type ?? null, minutes: r?.minutes ?? null, points: r?.points ?? null,
    field_goals: r?.field_goals ?? null, threepoint_goals: r?.threepoint_goals ?? null, freethrows_goals: r?.freethrows_goals ?? null,
    rebounds: r?.rebounds ?? null, assists: r?.assists ?? null, steals: r?.steals ?? null, blocks: r?.blocks ?? null,
    turnovers: r?.turnovers ?? null, personal_fouls: r?.personal_fouls ?? r?.fouls ?? null,
    pir: r?.pir ?? r?.efficiency ?? r?.valuation ?? null,
  };
  out.sample = sample;
  // Olası PIR hesabı: (PTS+REB+AST+STL+BLK) - (FGA-FGM) - (FTA-FTM) - TO - PF (kazanılan faul yoksa eksik hesaplanır)
  const reb = n(r?.rebounds?.total);
  if (fgT != null && fgA != null && ftT != null && ftA != null && sample.points != null && reb != null &&
      sample.assists != null && sample.steals != null && sample.blocks != null && sample.turnovers != null && sample.personal_fouls != null) {
    out.computedPIR = (sample.points + reb + sample.assists + sample.steals + sample.blocks) - (fgA - fgT) - (ftA - ftT) - sample.turnovers - sample.personal_fouls;
    out.computedPIRNote = 'kazanılan faul (FD) olmadan hesaplandı; API pir/efficiency alanı vermiyorsa yaklaşık değerdir';
  } else {
    out.computedPIR = null;
  }
  return out;
}

export function summarizeTeamStats(rows, game) {
  const list = Array.isArray(rows) ? rows : [];
  const out = { ok: true, rows: list.length, gameId: game?.id ?? null };
  if (!list.length) { out.empty = true; return out; }
  out.sample = list[0];
  return out;
}

async function runStatsProbe({ req, games, log, gameIdOverride }) {
  const finished = (games || []).filter(g => FINISHED_STATUSES.has(String(g?.status?.short || '').toUpperCase()) && g?.id != null);
  if (!finished.length) return { skipped: true, reason: 'oynanmış BSL maçı yok' };
  const wanted = gameIdOverride ? finished.find(g => String(g.id) === String(gameIdOverride)) : null;
  const g = wanted || finished[finished.length - 1];
  const probe = {
    checkedAt: new Date().toISOString(), gameId: g.id, date: g.date || null,
    match: `${g.teams?.home?.name ?? '?'} ${g.scores?.home?.total ?? '?'}-${g.scores?.away?.total ?? '?'} ${g.teams?.away?.name ?? '?'}`,
    status: g.status?.short || null,
  };
  try {
    const pj = await req('/games/statistics/players', { id: g.id });
    probe.players = summarizePlayerStats(pj.response, g);
  } catch (e) {
    probe.players = { ok: false, error: String(e?.message || e) };
  }
  try {
    const tj = await req('/games/statistics/teams', { id: g.id });
    probe.teams = summarizeTeamStats(tj.response, g);
  } catch (e) {
    probe.teams = { ok: false, error: String(e?.message || e) };
  }
  return probe;
}

export function parseAllowedYears(errMsg) {
  const m = /from\s+(\d{4})\s+to\s+(\d{4})/i.exec(String(errMsg || ''));
  return m ? { from: Number(m[1]), to: Number(m[2]) } : null;
}

export function pickAllowedSeason(league, years, seasons = []) {
  const list = (league?.seasons && league.seasons.length ? league.seasons : seasons).map(String);
  const ok = list.filter(s => {
    const nums = s.match(/\d{4}/g) || [];
    return nums.some(n => { const y = Number(n); return y >= years.from && y <= years.to; });
  });
  const lastYear = s => Number((String(s).match(/\d{4}/g) || [0]).pop());
  ok.sort((a, b) => lastYear(b) - lastYear(a));
  return ok[0] || String(years.to);
}

// Ücretsiz plan sezon kısıtı verdiğinde izinli en yeni sezonda 1 maçlık istatistik sondası (3 istek).
async function runFreePlanProbe({ req, league, years, seasons, log }) {
  const probeSeason = pickAllowedSeason(league, years, seasons);
  const out = { allowedYears: years, leagueId: league?.id ?? null, leagueName: league?.name ?? null, probeSeason };
  try {
    const gj = await req('/games', { league: league.id, season: probeSeason, timezone: 'Europe/Istanbul' });
    out.games = (gj.response || []).length;
    const finished = (gj.response || []).filter(g => FINISHED_STATUSES.has(String(g?.status?.short || '').toUpperCase()) && g?.id != null);
    out.finishedGames = finished.length;
    if (!finished.length) { out.note = 'izinli sezonda oynanmış maç bulunamadı'; return out; }
    const g = finished[finished.length - 1];
    out.gameId = g.id;
    out.date = g.date || null;
    out.match = `${g.teams?.home?.name ?? '?'} ${g.scores?.home?.total ?? '?'}-${g.scores?.away?.total ?? '?'} ${g.teams?.away?.name ?? '?'}`;
    try { out.players = summarizePlayerStats((await req('/games/statistics/players', { id: g.id })).response, g); }
    catch (e) { out.players = { ok: false, error: String(e?.message || e) }; }
    try { out.teams = summarizeTeamStats((await req('/games/statistics/teams', { id: g.id })).response, g); }
    catch (e) { out.teams = { ok: false, error: String(e?.message || e) }; }
  } catch (e) {
    out.error = String(e?.message || e);
  }
  log('BSL API-Sports ücretsiz plan sondası: ' + JSON.stringify(out));
  return out;
}

// Hata durumunda YALNIZCA bsl.sync metadata'sı güncellenir (veri dizilerine dokunulmaz).
export function applyErrorMeta(payload, info = {}) {
  const out = JSON.parse(JSON.stringify(payload));
  const bsl = out.bsl || (out.bsl = {});
  const prev = bsl.sync && typeof bsl.sync === 'object' ? bsl.sync : {};
  if (Array.isArray(info.upcoming)) bsl.upcoming = info.upcoming;
  bsl.sync = {
    ...prev,
    source: prev.source || 'api-sports',
    checked: info.checked || new Date().toISOString(),
    lastStatus: info.lastStatus || 'error-kept-previous',
    lastError: String(info.error || '').slice(0, 300),
    ...(info.leagueId ? { leagueId: info.leagueId } : {}),
    ...(info.leagueName ? { leagueName: info.leagueName } : {}),
    ...(info.season ? { season: info.season } : {}),
    ...(info.upcomingSource ? { upcomingSource: info.upcomingSource } : {}),
    ...(info.freePlanProbe ? { freePlanProbe: info.freePlanProbe } : {}),
    ...(info.probe ? { probe: info.probe } : {}),
    ...(Array.isArray(info.requestLog) ? { requestLog: info.requestLog.slice(-12) } : {}),
  };
  if (Array.isArray(info.upcoming)) bsl.sync.upcomingCount = info.upcoming.length;
  return out;
}

// ---------------------------------------------------------------------------
// Güvenli birleştirme (el bloğu, kulüpler, kadro, Excel kaynağı korunur)
// ---------------------------------------------------------------------------
const stableStringify = o => JSON.stringify(o, (k, v) => (k === 'checked' ? undefined : v));

export function mergeBsl(payload, { upcoming, standings, finishedGames, league, season, checked, probe }) {
  const out = JSON.parse(JSON.stringify(payload));
  const bsl = out.bsl || (out.bsl = {});
  const warnings = [];
  let appliedStandings = false;

  if (Array.isArray(upcoming)) bsl.upcoming = upcoming;

  const gamesNum = Number(finishedGames) || 0;
  if (Array.isArray(standings) && standings.length && validateStandings(standings)) {
    bsl.standings = standings;
    appliedStandings = true;
    if (gamesNum > 0) {
      bsl.games = gamesNum;
      const note = `NORMAL SEZON • ${standings.length} takım • ${gamesNum} tamamlanan maç`;
      bsl.note = note;
    }
  } else if (Array.isArray(standings) && standings.length) {
    warnings.push(`puan durumu güvenlik kontrolünden geçmedi (${standings.length} satır); önceki puan durumu korundu`);
  }

  const prevSync = bsl.sync && typeof bsl.sync === 'object' ? bsl.sync : {};
  bsl.sync = {
    ...prevSync,
    source: 'api-sports',
    leagueId: league?.id ?? prevSync.leagueId ?? null,
    leagueName: league?.name ?? prevSync.leagueName ?? 'BSL',
    season: season ?? prevSync.season ?? null,
    checked: checked || new Date().toISOString(),
    upcomingCount: Array.isArray(bsl.upcoming) ? bsl.upcoming.length : 0,
    finishedGames: appliedStandings ? gamesNum : (prevSync.finishedGames ?? null),
    standingsUpdated: appliedStandings,
    lastStatus: 'updated',
    lastError: null,
    upcomingSource: 'api-sports',
  };
  if (probe && typeof probe === 'object') bsl.sync.probe = probe;

  const before = stableStringify(payload);
  const after = stableStringify(out);
  return { payload: out, changed: before !== after, appliedStandings, warnings };
}

function writeJsonAtomic(file, obj) {
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(obj));
  fs.renameSync(tmp, file);
}

// ---------------------------------------------------------------------------
// Ana senkronizasyon
// ---------------------------------------------------------------------------
export async function syncBsl(opts = {}) {
  const root = opts.root || DEFAULT_ROOT;
  const outDir = opts.outDir || path.join(root, 'docs', 'data');
  const apiKey = opts.apiKey ?? process.env.API_SPORTS_KEY ?? '';
  const baseUrl = opts.baseUrl || process.env.BSL_API_BASE || DEFAULT_BASE;
  const leagueIdEnv = opts.leagueId ?? process.env.BSL_LEAGUE_ID ?? '';
  const seasons = opts.seasons || (process.env.BSL_SEASON ? [process.env.BSL_SEASON] : ['2026-2027', '2026']);
  const dryRun = !!opts.dryRun;
  const log = opts.log || (() => {});
  const fetchImpl = opts.fetchImpl || fetch;
  const now = opts.now || (() => new Date());
  // probe: 'auto' (ilk çalıştırmada bir kez), true (her çalıştırmada), false (hiç)
  const probeOpt = opts.probe ?? (process.env.BSL_PROBE === '1' ? true : process.env.BSL_PROBE === '0' ? false : 'auto');
  const probeGameId = opts.probeGameId || process.env.BSL_PROBE_GAME_ID || '';

  const ligPath = path.join(outDir, LIG_FILE);
  const summary = {
    ok: false, skipped: false, dryRun, wrote: false, changed: false, requests: 0,
    leagueId: null, leagueName: null, season: null, games: 0, finishedGames: 0,
    upcoming: 0, standingsApplied: false, warnings: [], error: null, requestLog: [],
  };

  if (!apiKey) {
    summary.ok = true; summary.skipped = true; summary.reason = 'API_SPORTS_KEY tanımlı değil';
    log('BSL API-Sports: API_SPORTS_KEY yok — senkronizasyon atlandı (veri değişmedi).');
    return summary;
  }

  let payload;
  try {
    payload = JSON.parse(fs.readFileSync(ligPath, 'utf8'));
    if (!payload || typeof payload !== 'object') throw new Error('geçersiz JSON');
  } catch (e) {
    summary.error = `${LIG_FILE} okunamadı: ${e.message}`;
    log('BSL API-Sports UYARI: ' + summary.error);
    return summary;
  }

  const req = async (p, params) => {
    summary.requests++;
    try {
      const j = await apiGet({ baseUrl, apiKey, path: p, params, fetchImpl });
      summary.requestLog.push({ path: p, params: compactParams(params), ok: true, results: (j.response || []).length });
      return j;
    } catch (e) {
      summary.requestLog.push({ path: p, params: compactParams(params), ok: false, error: String(e?.message || e).slice(0, 200) });
      throw e;
    }
  };

  let league = null;
  let season = null;
  try {
    // 1) Lig kimliği (BSL_LEAGUE_ID verilmişse atlanır)
    if (leagueIdEnv) {
      league = { id: Number(leagueIdEnv), name: 'BSL', seasons: [...seasons] };
    } else {
      const lj = await req('/leagues', { country: 'Turkey' });
      const cands = leagueCandidates(lj.response);
      if (!cands.length) {
        const lj2 = await req('/leagues', { search: 'BSL' });
        cands.push(...leagueCandidates(lj2.response));
      }
      if (!cands.length) throw new Error('Türkiye BSL ligi API-Sports listesinde bulunamadı');
      league = cands[0];
      summary.leagues = cands.slice(0, 4).map(c => ({ id: c.id, name: c.name, seasons: c.seasons.slice(-6) }));
      log('BSL API-Sports ligleri: ' + JSON.stringify(summary.leagues));
    }
    season = pickSeason(league, seasons);
    summary.leagueId = league.id; summary.leagueName = league.name; summary.season = season;

    // 2) Fikstür (oynanan + yaklaşan)
    let gj = await req('/games', { league: league.id, season, timezone: 'Europe/Istanbul' });
    if (!gj.response.length && seasons.indexOf(season) === 0 && seasons[1]) {
      const alt = seasons[1];
      log(`BSL API-Sports: ${season} için maç yok, ${alt} deneniyor…`);
      const gj2 = await req('/games', { league: league.id, season: alt, timezone: 'Europe/Istanbul' });
      if (gj2.response.length) { gj = gj2; season = alt; summary.season = alt; }
    }
    const games = gj.response;
    summary.games = games.length;
    const finishedGames = games.filter(g => FINISHED_STATUSES.has(String(g?.status?.short || '').toUpperCase())).length;
    summary.finishedGames = finishedGames;
    const known = knownTeamsFromPayload(payload);
    const upcoming = buildUpcoming(games, known);
    summary.upcoming = upcoming.length;

    // 3) Puan durumu
    let standings = [];
    const sj = await req('/standings', { league: league.id, season });
    standings = buildStandings(sj.response, known);
    if (!standings.length) summary.warnings.push('puan durumu boş döndü; önceki puan durumu korunacak');

    // 4) İsteğe bağlı tek seferlik istatistik sondası (kutu skoru alanları)
    let probe = null;
    const hasProbe = !!(payload?.bsl?.sync?.probe && typeof payload.bsl.sync.probe === 'object');
    const wantProbe = probeOpt === true || (probeOpt === 'auto' && !hasProbe) || !!probeGameId;
    if (wantProbe) {
      probe = await runStatsProbe({ req, games, log, gameIdOverride: probeGameId });
      summary.probe = probe;
      log('BSL API-Sports PROBE: ' + JSON.stringify(probe));
    }

    const merged = mergeBsl(payload, {
      upcoming, standings, finishedGames, league: { id: league.id, name: league.name }, season,
      checked: now().toISOString(), probe,
    });
    summary.standingsApplied = merged.appliedStandings;
    summary.warnings.push(...merged.warnings);

    if (dryRun) {
      summary.ok = true; summary.changed = merged.changed;
      log(`BSL API-Sports DRY-RUN: ${games.length} maç (${finishedGames} oynandı, ${upcoming.length} yaklaşan), ${standings.length} takım — dosya yazılmadı.`);
      return summary;
    }
    if (!merged.changed) {
      summary.ok = true; summary.wrote = false; summary.changed = false;
      log(`BSL API-Sports: değişiklik yok (${games.length} maç, ${upcoming.length} yaklaşan).`);
      return summary;
    }
    writeJsonAtomic(ligPath, merged.payload);
    summary.ok = true; summary.wrote = true; summary.changed = true;
    log(`BSL API-Sports: güncellendi — ${standings.length} takım, ${finishedGames} oynanan maç, ${upcoming.length} yaklaşan maç (${summary.requests} istek).`);
    return summary;
  } catch (e) {
    const msg = String(e?.message || e);
    summary.ok = false; summary.error = msg;
    summary.wrote = false;
    log('BSL API-Sports UYARI: ' + msg + ' — mevcut veri korundu.');
    log('BSL API-Sports istek günlüğü: ' + JSON.stringify(summary.requestLog));
    // Ücretsiz plan sezon kısıtı ("Free plans do not have access to this season, try from 2022 to 2024")
    const years = parseAllowedYears(msg);
    const cachedFp = payload?.bsl?.sync?.freePlanProbe;
    let usedCachedProbe = false;
    if (years && league && !summary.freePlanProbe) {
      if (cachedFp && probeOpt !== true && !probeGameId) {
        summary.freePlanProbe = cachedFp; // önceki sondanın sonucu önbellekten (ek istek yok)
        usedCachedProbe = true;
        log('BSL API-Sports ücretsiz plan sondası: önbellekten (yeni istek yok).');
      } else {
        summary.freePlanProbe = await runFreePlanProbe({ req, league, years, seasons, log });
        log('BSL API-Sports istek günlüğü (sonda dahil): ' + JSON.stringify(summary.requestLog));
      }
    }
    // Sezon kısıtı varsa: yaklaşan BSL maçları için Drive sezon fikstürüne geri düş (ek istek yok).
    // Yalnızca mevcut upcoming boşsa veya zaten drive-excel kaynaklıysa (TBF tam listesinin üzerine yazmaz).
    let fallbackUpcoming = null;
    if (years && payload?.bsl) {
      const prevUp = Array.isArray(payload.bsl.upcoming) ? payload.bsl.upcoming : [];
      const prevSrc = payload.bsl.sync && payload.bsl.sync.upcomingSource;
      if (!prevUp.length || prevSrc === 'drive-excel') {
        const fx = buildUpcomingFromSeasonFixtures(readSeasonFixtures(outDir), knownTeamsFromPayload(payload), now().getTime());
        if (fx.length) fallbackUpcoming = fx;
      }
    }
    if (fallbackUpcoming) {
      summary.fallbackUpcoming = fallbackUpcoming.length;
      log(`BSL API-Sports: yaklaşan ${fallbackUpcoming.length} Beşiktaş BSL maçı Drive sezon fikstüründen (basketbol-2026-27.json) yazılacak.`);
    }
    // Yalnızca bsl.sync metadata'sı (+ varsa drive-excel upcoming) güncellenir; diğer veri dizileri aynen kalır.
    if (!dryRun && payload && payload.bsl && typeof payload.bsl === 'object') {
      try {
        const meta = applyErrorMeta(payload, {
          checked: now().toISOString(), error: msg,
          leagueId: summary.leagueId, leagueName: summary.leagueName, season: summary.season,
          freePlanProbe: summary.freePlanProbe || undefined, probe: summary.probe || undefined,
          requestLog: usedCachedProbe ? undefined : summary.requestLog,
          upcoming: fallbackUpcoming || undefined,
          upcomingSource: fallbackUpcoming ? 'drive-excel' : undefined,
          lastStatus: fallbackUpcoming ? 'error-fallback' : 'error-kept-previous',
        });
        if (stableStringify(meta) !== stableStringify(payload)) {
          writeJsonAtomic(ligPath, meta);
          summary.wrote = true; summary.metaOnly = true;
        }
      } catch (we) {
        log('BSL API-Sports: hata metadata yazılamadı: ' + we.message);
      }
    }
    return summary;
  }
}

function compactParams(params = {}) {
  const out = {};
  for (const [k, v] of Object.entries(params || {})) { if (v !== undefined && v !== null && v !== '') out[k] = String(v).slice(0, 40); }
  return out;
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    console.log('Kullanım: API_SPORTS_KEY=... node scripts/bsl-sync.mjs [--dry-run]');
    console.log('Ortam: BSL_LEAGUE_ID (lig aramasını atla), BSL_SEASON (örn. 2026-2027), BSL_API_BASE');
    return;
  }
  const dryRun = args.includes('--dry-run');
  const res = await syncBsl({ dryRun, log: (...a) => console.log('[bsl]', ...a) });
  if (res.skipped) {
    console.log('[bsl] API_SPORTS_KEY tanımlı değil. GitHub Secrets → API_SPORTS_KEY ekleyin; scripts/update.js bunu otomatik çağırır.');
    return;
  }
  if (res.ok) {
    console.log(`[bsl] tamam: lig=${res.leagueId ?? '?'} sezon=${res.season ?? '?'} maç=${res.games} oynanan=${res.finishedGames} yaklaşan=${res.upcoming} puanDurumu=${res.standingsApplied ? 'güncel' : 'korundu'} istek=${res.requests} yazıldı=${res.wrote}`);
  } else {
    console.log(`[bsl] atlandı: ${res.error} — mevcut veri korundu.`);
  }
}

const invokedDirectly = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (invokedDirectly) {
  main().catch(e => { console.log('[bsl] beklenmeyen hata:', e?.message || e); });
}
