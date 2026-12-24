#!/usr/bin/env node
// bjk-spor statik arşiv çekirdeği (TEK SEFERLİK): docs/data/arsiv/ üretir.
// Günlük cron (scripts/update.js / .github/workflows/daily-sync.yml) bu klasörü okumaz ve yazmaz.
// Kaynaklar ücretsiz ve anahtarsızdır (API-Sports kullanılmaz):
//   - EuroLeague: api-live.euroleague.net v2 (fikstür + çeyrek skorları + kutu skoru) ve v3 (sezon istatistikleri)
//   - Futbol: site.api.espn.com (scoreboard / takım fikstürü / maç özeti) ve site.web.api.espn.com (puan durumu)
// Ham yanıtlar depoya girmez; bu betik önceden indirilmiş ham önbellekten (varsayılan: ARSIV_HAM ya da --raw)
// kompakt JSON dosyalarını üretir.
// Kullanım: node scripts/arsiv-olustur.mjs --raw <ham-önbellek-dizini> [--out docs/data/arsiv]

import { existsSync, mkdirSync, readFileSync, writeFileSync, statSync, rmSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const FREE = require('./free.js');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const args = process.argv.slice(2);
const argVal = (name, def) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? args[i + 1] : def; };
const RAW = path.resolve(argVal('--raw', process.env.ARSIV_HAM || ''));
const OUT = path.resolve(argVal('--out', path.join(ROOT, 'docs', 'data', 'arsiv')));
const SNAPSHOT = '2026-12-24';
if (!RAW || !existsSync(RAW)) { console.error('Ham önbellek dizini bulunamadı: --raw <dizin> (ya da ARSIV_HAM)'); process.exit(1); }

const readJSON = p => JSON.parse(readFileSync(p, 'utf8'));
const numOrNull = v => (v == null || v === '' || isNaN(+v) ? null : +v);
const seasonLabel = y => `${y}-${String((y + 1) % 100).padStart(2, '0')}`;

const OUTPUT_FILES = [];
let outDir = OUT;
function writeOut(rel, obj) {
  const p = path.join(outDir, rel);
  mkdirSync(path.dirname(p), { recursive: true });
  writeFileSync(p, JSON.stringify(obj));
  const bytes = statSync(p).size;
  OUTPUT_FILES.push({ file: rel.replace(/\\/g, '/'), bytes });
  return bytes;
}

// ---------------- 1) EuroLeague ----------------
function euroleagueFixtures() {
  const seasons = [];
  for (let y = 2000; y <= 2026; y++) {
    const p = path.join(RAW, 'el_games', `E${y}_games.json`);
    if (!existsSync(p)) continue;
    const j = readJSON(p);
    const data = j.data || [];
    const first = data[0] || {};
    const label = (first.season && first.season.alias) || seasonLabel(y);
    const fixtures = data.map(g => {
      const f = FREE.elGame(g);
      f.phase = (g.phaseType && g.phaseType.code) || '';
      return f;
    }).sort((a, b) => (String(a.date) < String(b.date) ? -1 : 1));
    const played = fixtures.filter(f => f.status !== 'NS' && f.status !== 'PST').length;
    const dates = fixtures.map(f => String(f.date || '').slice(0, 10)).filter(Boolean).sort();
    const obj = {
      season: `E${y}`, label, league: 'EuroLeague', team: 'BES',
      source: `api-live.euroleague.net/v2/competitions/E/seasons/E${y}/games`,
      count: fixtures.length, played,
      datedFrom: dates[0] || null, datedTo: dates[dates.length - 1] || null,
      fixtures,
    };
    const bytes = writeOut(`euroleague/fixtures/E${y}.json`, obj);
    seasons.push({ season: `E${y}`, label, file: `euroleague/fixtures/E${y}.json`, matches: fixtures.length, played, from: obj.datedFrom, to: obj.datedTo, bytes });
  }
  return seasons;
}

function euroleagueStats() {
  const seasons = [];
  const statKeys = (st) => st;
  for (let y = 2000; y <= 2026; y++) {
    const dir = path.join(RAW, 'el_v3');
    const fPT = path.join(dir, `${y}_players_traditional.json`);
    if (!existsSync(fPT)) continue;
    const label = seasonLabel(y);
    const out = {
      season: `E${y}`, label, league: 'EuroLeague',
      source: 'api-live.euroleague.net/v3/competitions/E/statistics',
      statisticMode: 'PerGame',
      players: [], teamStats: [], teamAdvanced: [], advanced: [],
    };
    try {
      const j = readJSON(fPT);
      out.players = (j.players || j.data || []).map(r => {
        const pl = r.player || {}, tm = pl.team || r.team || {};
        return {
          team: [tm.name, tm.tvCodes, tm.code].find(v => v != null && v !== '') || '', teamCode: tm.code || null,
          name: pl.name || '', img: pl.imageUrl || null,
          m: numOrNull(r.gamesPlayed), gs: numOrNull(r.gamesStarted), min: numOrNull(r.minutesPlayed), pts: numOrNull(r.pointsScored),
          p2m: numOrNull(r.twoPointersMade), p2a: numOrNull(r.twoPointersAttempted), p3m: numOrNull(r.threePointersMade), p3a: numOrNull(r.threePointersAttempted),
          ftm: numOrNull(r.freeThrowsMade), fta: numOrNull(r.freeThrowsAttempted),
          or: numOrNull(r.offensiveRebounds), dr: numOrNull(r.defensiveRebounds), reb: numOrNull(r.totalRebounds),
          ast: numOrNull(r.assists), stl: numOrNull(r.steals), to: numOrNull(r.turnovers), blk: numOrNull(r.blocks),
          pf: numOrNull(r.foulsCommited), fd: numOrNull(r.foulsDrawn), pir: numOrNull(r.pir),
        };
      }).filter(p => p.name && p.m);
    } catch (e) { console.warn('EL v3 players/traditional atlandı', y, e.message); }
    try {
      const j = readJSON(path.join(dir, `${y}_teams_traditional.json`));
      out.teamStats = (j.teams || j.data || []).map(r => {
        const tm = r.team || {};
        return {
          team: tm.name || '', code: tm.code || null, m: numOrNull(r.gamesPlayed), pts: numOrNull(r.pointsScored),
          p2m: numOrNull(r.twoPointersMade), p2a: numOrNull(r.twoPointersAttempted), p3m: numOrNull(r.threePointersMade), p3a: numOrNull(r.threePointersAttempted),
          ftm: numOrNull(r.freeThrowsMade), fta: numOrNull(r.freeThrowsAttempted),
          or: numOrNull(r.offensiveRebounds), dr: numOrNull(r.defensiveRebounds), reb: numOrNull(r.totalRebounds),
          ast: numOrNull(r.assists), stl: numOrNull(r.steals), to: numOrNull(r.turnovers), blk: numOrNull(r.blocks),
          pf: numOrNull(r.foulsCommited), pir: numOrNull(r.pir),
        };
      }).filter(t => t.team);
    } catch (e) { console.warn('EL v3 teams/traditional atlandı', y, e.message); }
    try {
      const j = readJSON(path.join(dir, `${y}_teams_advanced.json`));
      out.teamAdvanced = (j.teams || j.data || []).map(r => {
        const tm = r.team || {};
        return {
          team: tm.name || '', code: tm.code || null, m: numOrNull(r.gamesPlayed),
          efg: numOrNull(r.effectiveFieldGoalPercentage), ts: numOrNull(r.trueShootingPercentage),
          orPct: numOrNull(r.offensiveReboundsPercentage), drPct: numOrNull(r.defensiveReboundsPercentage), rebPct: numOrNull(r.reboundsPercentage),
          astTo: numOrNull(r.assistsToTurnoversRatio), astRatio: numOrNull(r.assistsRatio), toRatio: numOrNull(r.turnoversRatio),
          p2Rate: numOrNull(r.twoPointRate), p3Rate: numOrNull(r.threePointRate), ftRate: numOrNull(r.freeThrowsRate),
          pts2Pct: numOrNull(r.pointsFromTwoPointersPercentage), pts3Pct: numOrNull(r.pointsFromThreePointersPercentage), ptsFtPct: numOrNull(r.pointsFromFreeThrowsPercentage),
        };
      }).filter(t => t.team);
    } catch (e) { console.warn('EL v3 teams/advanced atlandı', y, e.message); }
    try {
      const j = readJSON(path.join(dir, `${y}_players_advanced.json`));
      out.advanced = (j.players || j.data || []).map(r => {
        const pl = r.player || {}, tm = pl.team || r.team || {};
        return {
          team: [tm.name, tm.tvCodes, tm.code].find(v => v != null && v !== '') || '', teamCode: tm.code || null,
          name: pl.name || '', age: numOrNull(pl.age), img: pl.imageUrl || null,
          m: numOrNull(r.gamesPlayed), min: numOrNull(r.minutesPlayed),
          efg: numOrNull(r.effectiveFieldGoalPercentage), ts: numOrNull(r.trueShootingPercentage),
          orPct: numOrNull(r.offensiveReboundsPercentage), drPct: numOrNull(r.defensiveReboundsPercentage), rebPct: numOrNull(r.reboundsPercentage),
          astTo: numOrNull(r.assistsToTurnoversRatio), astRatio: numOrNull(r.assistsRatio), toRatio: numOrNull(r.turnoversRatio),
          p2Rate: numOrNull(r.twoPointAttemptsRatio), p3Rate: numOrNull(r.threePointAttemptsRatio), ftRate: numOrNull(r.freeThrowsRate),
          poss: numOrNull(r.possesions),
        };
      }).filter(p => p.name && p.m);
    } catch (e) { console.warn('EL v3 players/advanced atlandı', y, e.message); }
    out.snapshot = y === 2026;
    const bytes = writeOut(`euroleague/stats/E${y}.json`, out);
    seasons.push({ season: `E${y}`, label, file: `euroleague/stats/E${y}.json`, players: out.players.length, teams: out.teamStats.length, advancedPlayers: out.advanced.length, snapshot: y === 2026, bytes });
  }
  return seasons;
}

function euroleagueBoxscores() {
  const out = {};
  for (const y of [2012, 2026]) {
    const games = readJSON(path.join(RAW, 'el_games', `E${y}_games.json`)).data || [];
    const first = games[0] || {};
    const label = (first.season && first.season.alias) || seasonLabel(y);
    const bjk = games.filter(g => {
      const lc = ((g.local || g.home || {}).club || {}).code;
      const rc = ((g.road || g.away || {}).club || {}).code;
      return lc === 'BES' || rc === 'BES';
    }).sort((a, b) => String(a.utcDate || a.date).localeCompare(String(b.utcDate || b.date)));
    const boxes = [];
    const notIncluded = [];
    for (const g of bjk) {
      const code = g.gameCode;
      const pm = path.join(RAW, 'el_game_meta', `${y}_${code}.json`);
      const ps = path.join(RAW, 'el_game_stats', `${y}_${code}.json`);
      if (!g.played) { notIncluded.push({ gameCode: code, reason: 'not-played', date: g.utcDate || g.date }); continue; }
      if (!existsSync(pm) || !existsSync(ps)) { notIncluded.push({ gameCode: code, reason: 'missing-box', date: g.utcDate || g.date }); continue; }
      const meta = readJSON(pm), stats = readJSON(ps);
      const box = FREE.parseElBoxscore(code, meta, stats);
      boxes.push({
        gameCode: code, date: g.utcDate || g.date, round: g.round ?? null, roundName: (g.roundName || g.roundAlias || ''), phase: (g.phaseType && g.phaseType.code) || '',
        venue: (g.venue && g.venue.name) || '',
        home: { code: (g.local.club && g.local.club.code) || null, name: (g.local.club && g.local.club.name) || '' },
        away: { code: (g.road.club && g.road.club.code) || null, name: (g.road.club && g.road.club.name) || '' },
        ...box,
      });
    }
    const obj = {
      season: `E${y}`, label, team: 'BES', teamName: 'Beşiktaş',
      source: `api-live.euroleague.net/v2/competitions/E/seasons/E${y}/games/{gameCode} ve /stats`,
      snapshot: y === 2026, count: boxes.length, seasonBjkGames: bjk.length,
      notIncluded, games: boxes,
    };
    const bytes = writeOut(`euroleague/boxscores/E${y}.json`, obj);
    out[`E${y}`] = { file: `euroleague/boxscores/E${y}.json`, label, games: boxes.length, bjkGamesInSeason: bjk.length, notIncluded: notIncluded.length, snapshot: y === 2026, bytes };
  }
  return out;
}

// ---------------- 2) ESPN futbol ----------------
const LEAGUES = {
  'tur.1': { name: 'Süper Lig', from: 2006, to: 2026 },
  'uefa.champions': { name: 'UEFA Şampiyonlar Ligi', from: 2001, to: 2026 },
  'uefa.europa': { name: 'UEFA Avrupa Ligi', from: 2009, to: 2026 },
  'uefa.europa.conf': { name: 'UEFA Konferans Ligi', from: 2021, to: 2026 },
};

function espnStatus(st) {
  const t = st || {};
  const d = `${t.description || ''} ${t.detail || ''} ${t.name || ''}`;
  if (t.completed || t.state === 'post') {
    if (/pen/i.test(d)) return 'PEN';
    if (/extra|aet/i.test(d)) return 'AET';
    return 'FT';
  }
  if (t.state === 'in') return 'LIVE';
  if (/postpon/i.test(d)) return 'PST';
  if (/cancel/i.test(d)) return 'CNC';
  return 'NS';
}

function compactTeam(x, done) {
  const t = (x && x.team) || {};
  return {
    id: numOrNull(t.id ?? (x && x.id)),
    name: t.displayName || t.name || '',
    abbr: t.abbreviation || '',
    score: done ? numOrNull(x && x.score) : null,
  };
}

function compactEspnFixture(ev, lg) {
  const c = (ev.competitions && ev.competitions[0]) || {};
  const comps = c.competitors || [];
  const H = comps.find(x => x.homeAway === 'home') || comps[0] || {};
  const A = comps.find(x => x.homeAway === 'away') || comps[1] || {};
  const st = (c.status && c.status.type) || (ev.status && ev.status.type) || {};
  const done = !!(st.completed || st.state === 'post');
  const status = espnStatus(st);
  const note = (c.notes && c.notes[0] && (c.notes[0].text || c.notes[0].headline)) || '';
  const slug = (ev.season && ev.season.slug) || '';
  const f = {
    id: 'e' + ev.id,
    date: ev.date || c.date || '',
    status,
    home: compactTeam(H, done),
    away: compactTeam(A, done),
    venue: (c.venue && (c.venue.fullName || c.venue.shortName)) || '',
  };
  if (note) f.note = note;
  if (lg !== 'tur.1' && slug) f.phase = slug;
  return f;
}

function espnFixtures() {
  const out = {};
  for (const [lg, info] of Object.entries(LEAGUES)) {
    const seasons = [];
    for (let s = info.from; s <= info.to; s++) {
      const map = new Map();
      for (const cal of [s, s + 1]) {
        const p = path.join(RAW, 'espn_scoreboard', `${lg}_${cal}.json`);
        if (!existsSync(p)) continue;
        const j = readJSON(p);
        for (const ev of j.events || []) {
          const sy = ev.season && ev.season.year;
          if (sy != null && +sy !== s) continue;
          map.set(String(ev.id), ev);
        }
      }
      const fixtures = [...map.values()].map(ev => compactEspnFixture(ev, lg))
        .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
      const played = fixtures.filter(f => /^(FT|AET|PEN)$/.test(f.status)).length;
      const dates = fixtures.map(f => f.date.slice(0, 10)).filter(Boolean).sort();
      const obj = {
        league: lg, leagueName: info.name, season: s, label: seasonLabel(s),
        source: `site.api.espn.com/apis/site/v2/sports/soccer/${lg}/scoreboard?dates=${s}|${s + 1}&limit=1000`,
        count: fixtures.length, played,
        datedFrom: dates[0] || null, datedTo: dates[dates.length - 1] || null,
        fixtures,
      };
      const bytes = writeOut(`futbol/fixtures/${lg}/${s}.json`, obj);
      seasons.push({ season: s, label: seasonLabel(s), file: `futbol/fixtures/${lg}/${s}.json`, matches: fixtures.length, played, from: obj.datedFrom, to: obj.datedTo, bytes });
    }
    out[lg] = seasons;
  }
  return out;
}

const STANDINGS_STATS = {
  gamesPlayed: 'gp', wins: 'w', ties: 'd', losses: 'l', pointsFor: 'gf', pointsAgainst: 'ga',
  pointDifferential: 'gd', points: 'pts', ppg: 'ppg', rank: 'rank', deductions: 'ded',
};

function compactStandingEntry(e) {
  const t = e.team || {};
  const stats = {};
  for (const st of e.stats || []) {
    const k = STANDINGS_STATS[st.name];
    if (!k) continue;
    const v = numOrNull(st.value != null ? st.value : st.displayValue);
    if (v != null) stats[k] = v;
  }
  const rank = stats.rank != null ? stats.rank : (e.note && e.note.rank != null ? e.note.rank : null);
  const out = {
    teamId: numOrNull(t.id), name: t.displayName || t.name || '', abbr: t.abbreviation || '',
    rank, stats,
  };
  if (e.note && e.note.description) out.note = e.note.description;
  return out;
}

function compactStandingsGroup(g) {
  const entries = ((g.standings && g.standings.entries) || []).map(compactStandingEntry)
    .sort((a, b) => (a.rank == null ? 999 : a.rank) - (b.rank == null ? 999 : b.rank));
  return { name: g.name || (g.standings && (g.standings.name || g.standings.displayName)) || '', entries };
}

function espnStandings() {
  const out = {};
  for (const [lg, info] of Object.entries(LEAGUES)) {
    const seasons = [];
    for (let s = info.from; s <= info.to; s++) {
      const p = path.join(RAW, 'espn_standings', `${lg}_${s}.json`);
      if (!existsSync(p)) continue;
      const j = readJSON(p);
      const groups = [];
      const children = j.children || [];
      if (children.length) {
        for (const ch of children) {
          const g = compactStandingsGroup(ch);
          if (g.entries.length) groups.push(g);
        }
      } else if (j.standings && j.standings.entries && j.standings.entries.length) {
        const g = compactStandingsGroup({ name: j.name || '', standings: j.standings });
        if (g.entries.length) groups.push(g);
      }
      const teams = groups.reduce((n, g) => n + g.entries.length, 0);
      const obj = {
        league: lg, leagueName: info.name, season: s, label: seasonLabel(s),
        source: `site.web.api.espn.com/apis/v2/sports/soccer/${lg}/standings?season=${s}`,
        groups,
      };
      const bytes = writeOut(`futbol/standings/${lg}/${s}.json`, obj);
      seasons.push({ season: s, label: seasonLabel(s), file: `futbol/standings/${lg}/${s}.json`, groups: groups.length, teamRows: teams, bytes, ...(teams === 0 ? { note: 'ESPN bu sezon için puan durumu döndürmedi (boş)' } : {}) });
    }
    out[lg] = seasons;
  }
  return out;
}

// ---------------- 3) Beşiktaş maç özetleri (kompakt-lite) ----------------
function teamScheduleEvents(s) {
  const p = path.join(RAW, 'espn_team', `${s}.json`);
  if (!existsSync(p)) return [];
  const j = readJSON(p);
  const out = [];
  for (const ev of j.events || []) {
    const comp = (ev.competitions && ev.competitions[0]) || {};
    const st = (comp.status && comp.status.type) || (ev.status && ev.status.type) || {};
    if (!(st.completed || st.state === 'post')) continue;
    out.push({ ev, comp, st });
  }
  return out;
}

function compactBjkMatch(ev, comp, parsed) {
  const lg = (ev.league && ev.league.slug) || '';
  const lgName = (ev.league && ev.league.name) || '';
  const note = (comp.notes && comp.notes[0] && (comp.notes[0].text || comp.notes[0].headline)) || '';
  const teamStats = parsed.stats.filter(t => t.stats && t.stats.length).map(t => ({
    team: t.team, homeAway: t.homeAway, stats: Object.fromEntries(t.stats.map(x => [x.k, x.v])),
  }));
  return {
    id: parsed.id,
    date: ev.date || comp.date || '',
    league: lg,
    leagueName: FREE.trLeague(lgName) || lgName,
    ...(note ? { note } : {}),
    venue: parsed.venue || (comp.venue && (comp.venue.fullName || comp.venue.shortName)) || '',
    attendance: parsed.attendance ?? (comp.attendance ?? null),
    status: parsed.status || (comp.status && comp.status.type && comp.status.type.description) || '',
    home: parsed.home, away: parsed.away, hs: parsed.hs, as: parsed.as,
    teamStats,
    events: parsed.events.map(e => ({ min: e.min, type: e.type, text: e.text, team: e.team, scoring: e.scoring, players: e.participants })),
    goals: parsed.goals.map(g => ({ min: g.minText, team: g.team, bjk: g.bjk, scorer: g.scorer, assist: g.assist, note: g.note })),
    cards: parsed.cards.map(c => ({ min: c.minText, team: c.team, player: c.player, card: c.card })),
    lineups: parsed.lineups.map(l => ({
      team: l.team, homeAway: l.homeAway, formation: l.formation || '',
      players: l.players.map(p => [p.name, p.jersey || '', p.pos || '', p.starter ? 1 : 0, p.subbedIn ? 1 : 0, p.subbedOut ? 1 : 0, p.subInMin ?? null, p.subOutMin ?? null]),
    })),
  };
}

function bjkSummaries() {
  const seasons = [];
  let total = 0;
  const allMissing = [];
  for (let s = 2006; s <= 2026; s++) {
    const events = teamScheduleEvents(s);
    const matches = [];
    const missing = [];
    for (const { ev, comp, st } of events) {
      const id = String(ev.id);
      const sp = path.join(RAW, 'espn_summary', `${id}.json`);
      if (!existsSync(sp)) { missing.push({ id: 'e' + id, date: ev.date || '', league: (ev.league && ev.league.slug) || '', note: 'ESPN özeti yok (HTTP 404/504)' }); continue; }
      try {
        const raw = readJSON(sp);
        const parsed = FREE.parseEspnSummary(id, raw);
        if (!parsed) { missing.push({ id: 'e' + id, date: ev.date || '', league: (ev.league && ev.league.slug) || '', note: 'özet ayrıştırılamadı' }); continue; }
        matches.push(compactBjkMatch(ev, comp, parsed));
      } catch (e) {
        missing.push({ id: 'e' + id, date: ev.date || '', league: (ev.league && ev.league.slug) || '', note: 'okuma hatası: ' + e.message });
      }
    }
    matches.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const obj = {
      season: s, label: seasonLabel(s), team: 1895, teamName: 'Beşiktaş',
      source: 'site.api.espn.com/apis/site/v2/sports/soccer/all/teams/1895/schedule?season={sezon} + all/summary?event={id}',
      format: 'compact-lite: skor, diziliş (oyuncu satırı = [ad, forma, pozisyon, ilk11, giren, çıkan, girişDk, çıkışDk]), önemli olaylar, goller/kartlar, varsa takım istatistikleri; oyuncu başına istatistik satırları yoktur',
      count: matches.length,
      missing,
      matches,
    };
    const bytes = writeOut(`futbol/bjk/${s}.json`, obj);
    const withStats = matches.filter(m => m.teamStats.length).length;
    const withLineups = matches.filter(m => m.lineups.some(l => l.players.length)).length;
    seasons.push({ season: s, label: seasonLabel(s), file: `futbol/bjk/${s}.json`, matches: matches.length, withTeamStats: withStats, withLineups, missing: missing.length, bytes });
    total += matches.length;
    allMissing.push(...missing);
  }
  return { seasons, total, missing: allMissing };
}

// ---------------- 4) Üretim ----------------
if (existsSync(outDir)) rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const elFixtures = euroleagueFixtures();
const elStats = euroleagueStats();
const elBox = euroleagueBoxscores();
const fx = espnFixtures();
const st = espnStandings();
const bjk = bjkSummaries();

const leagueMeta = {};
for (const [lg, info] of Object.entries(LEAGUES)) {
  const fxTotal = fx[lg].reduce((n, s) => n + s.matches, 0);
  const fxBytes = fx[lg].reduce((n, s) => n + s.bytes, 0);
  const stBytes = st[lg].reduce((n, s) => n + s.bytes, 0);
  leagueMeta[lg] = {
    name: info.name,
    seasonRange: [info.from, info.to],
    totalMatches: fxTotal,
    fixtures: { seasons: fx[lg], totalMatches: fxTotal, bytes: fxBytes },
    standings: { seasons: st[lg], bytes: stBytes },
  };
}

const fileTotals = OUTPUT_FILES.reduce((n, f) => n + f.bytes, 0);
const index = {
  archive: 'bjk-spor-arşiv-çekirdek',
  version: 1,
  generatedAt: new Date().toISOString(),
  snapshotDate: SNAPSHOT,
  note: 'Tek seferlik statik arşiv çekirdeği (scripts/arsiv-olustur.mjs). Günlük cron (scripts/update.js / daily-sync.yml) bu klasörü okumaz ve yazmaz; canlı güncel sezon verisi docs/data/*.json dosyalarındadır.',
  sizePolicy: "Hedef ~15-25 MB; ham ESPN özetleri (GB'lar) ve API-Sports yanıtları arşive dahil değildir.",
  euroleague: {
    source: 'api-live.euroleague.net (v2 games / v3 statistics)',
    fixtures: {
      seasons: elFixtures,
      totalMatches: elFixtures.reduce((n, s) => n + s.matches, 0),
      totalPlayed: elFixtures.reduce((n, s) => n + s.played, 0),
      bytes: elFixtures.reduce((n, s) => n + s.bytes, 0),
      note: 'Her fikstürde çeyrek skorları (quarters.home/away, uzatmalarda extra) ve faz kodu (phase: RS/PO/FF/PQ…) vardır. Puan durumu uç noktası yoktur; RS maçlarından hesaplanır.',
    },
    stats: {
      seasons: elStats,
      bytes: elStats.reduce((n, s) => n + s.bytes, 0),
      note: 'v3 PerGame: players (traditional), teamStats (traditional), teamAdvanced, advanced. E2026 devam eden sezondur (anlık görüntü).',
    },
    boxscores: elBox,
  },
  futbol: {
    source: 'ESPN site.api.espn.com (scoreboard, takım fikstürü, maç özeti) + site.web.api.espn.com (standings)',
    leagues: leagueMeta,
    bjk: {
      team: 1895, teamName: 'Beşiktaş',
      seasons: bjk.seasons,
      totalMatches: bjk.total,
      totalMissing: bjk.missing.length,
      bytes: bjk.seasons.reduce((n, s) => n + s.bytes, 0),
      missing: bjk.missing,
      note: 'Beşiktaş fikstürü ESPN takım takvimi (season 2006-2026) üzerinden toplanır; lig, Avrupa kupaları ve hazırlık maçlarını kapsar. Özetler kompakt-lite biçimindedir (oyuncu başına istatistik satırı yok).',
    },
  },
  totals: {
    files: OUTPUT_FILES.length + 1,
    bytes: fileTotals,
    mb: Math.round((fileTotals / 1048576) * 100) / 100,
  },
  gaps: [
    `tur.cup (Türkiye Kupası) ESPN'de yoktur: soccer/tur.cup HTTP 400 "Invalid sport/league combination" döner. Türkiye Kupası verisi TFF'den ayrı gelir (docs/data/kupa-futbol.json, scripts/tff-kupa.mjs). Bu arşivde tur.cup dosyası yoktur.`,
    `Eski UEFA Kupası (uefa.uefa) bu arşivin 4 liginden biri değildir. Beşiktaş'ın 2006-07 UEFA Kupası maçları özet dosyalarına giremedi: ESPN özeti 4 maç için HTTP 404 döndü (event 206675, 206684, 206710, 206723).`,
    'Süper Lig (tur.1) maç özetlerinde 2006-07…2014-15 ve 2019-20…2023-24 sezonlarında ESPN takım/oyuncu kutu istatistiği yoktur (yalnız kadro ve önemli olaylar); 2016-17…2018-19 ve 2024-25+ vardır. Özetlerde oyuncu başına istatistik satırları arşive dahil edilmemiştir (dosya boyutu için).',
    'Beşiktaş maç özetlerinde diziliş (ilk 11) bilgisi 2011-12…2015-16 sezonlarının çoğu maçında ESPN kaynağında boştur; 2006-07…2010-11 çoğunlukla vardır ve 2016-17 ve sonrasında tamdır.',
    'Puan durumu: Süper Lig 2006-2026 (ESPN 2000 sezonu boş), Şampiyonlar Ligi 2002-2026 (2001 boş döndü), Avrupa Ligi 2009-2026, Konferans Ligi 2021-2026. Şampiyonlar Ligi 2025-26 ve sonrası lig fazı tek grup (36 takım); önceki sezonlar gruplar hâlindedir.',
    'EuroLeague: puan durumu uç noktası yoktur (v2/v3 404). Çeyrek skorları fikstürdedir; kutu skorlarında +/- (plusMinus) yalnız E2012 ve sonrasında doludur (E2011 ve öncesinde oyuncu alanı 0).',
    `EuroLeague kutu skorları yalnız Beşiktaş'ın EuroLeague sezonları içindir: E2012 (2012-13, oynanmış tüm maçlar) ve E2026 (2026-27, devam eden sezon; yalnız oynanmış maçların anlık görüntüsü).`,
    `EuroLeague E2019 (COVID) 306 listelenen / 252 oynanmış; E2021 327/299; E2026 380 fikstürün 190'ı oynanmış (24 Aralık 2026 itibarıyla). E1999 ve öncesi boştur (HTTP 200 boş dizi).`,
    'Tüm ESPN ve EuroLeague verileri 24 Aralık 2026 anlık görüntüsüdür; 2026-27 sezonları (tur.1 2026, uefa.* 2026, E2026) devam etmektedir ve kısmi veri içerir.',
    'Şampiyonlar Ligi / Avrupa Ligi / Konferans Ligi fikstürleri eleme turlarını da içerir; UEFA sezonları takvim yılı scoreboard çağrılarından sezon yılına (season.year) göre birleştirilmiştir.',
  ],
  files: OUTPUT_FILES.slice().sort((a, b) => a.file.localeCompare(b.file)),
};
writeOut('index.json', index);

console.log('Arşiv üretildi:', path.relative(ROOT, OUT));
console.log('Toplam dosya:', OUTPUT_FILES.length, 'boyut:', (fileTotals / 1048576).toFixed(2), 'MB');
console.log('EL fixtures:', elFixtures.length, 'sezon,', elFixtures.reduce((n, s) => n + s.matches, 0), 'maç,', (elFixtures.reduce((n, s) => n + s.bytes, 0) / 1048576).toFixed(2), 'MB');
console.log('EL stats:', elStats.length, 'sezon,', (elStats.reduce((n, s) => n + s.bytes, 0) / 1048576).toFixed(2), 'MB');
for (const lg of Object.keys(LEAGUES)) console.log('ESPN', lg, fx[lg].length, 'sezon,', fx[lg].reduce((n, s) => n + s.matches, 0), 'maç,', (fx[lg].reduce((n, s) => n + s.bytes, 0) / 1048576).toFixed(2), 'MB; standings', (st[lg].reduce((n, s) => n + s.bytes, 0) / 1048576).toFixed(2), 'MB');
console.log('BJK özetleri:', bjk.total, 'maç,', (bjk.seasons.reduce((n, s) => n + s.bytes, 0) / 1048576).toFixed(2), 'MB, eksik', bjk.missing.length);
