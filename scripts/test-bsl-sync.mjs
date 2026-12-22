#!/usr/bin/env node
// scripts/bsl-sync.mjs için çevrimdışı mock testleri (internet gerekmez).
// Çalıştırma: node scripts/test-bsl-sync.mjs
// (node:test kullanır; Node 22'de yerleşiktir.)

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import {
  syncBsl, canonicalTeam, buildUpcoming, buildStandings, mergeBsl, normKey, validateStandings,
} from './bsl-sync.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const LIG_SRC = path.join(ROOT, 'docs', 'data', 'lig-basketbol.json');

const CANON_TEAMS = [
  'Bahçeşehir Koleji', 'Fenerbahçe', 'Anadolu Efes', 'Türk Telekom', 'Beşiktaş', 'Galatasaray',
  'Aliağa Petkim', 'Karşıyaka', 'Bioteknokent Körfez', 'Tofaş', 'Trabzonspor', 'Yukatel Denizli',
  'Bandırma', 'Glint Çayırova', 'Esenler Erokspor', 'Bursaspor',
];
// API-Sports'un Türkçe karaktersiz yazımları
const API_NAME = {
  'Bahçeşehir Koleji': 'Bahcesehir Koleji',
  'Fenerbahçe': 'Fenerbahce Beko',
  'Anadolu Efes': 'Anadolu Efes',
  'Türk Telekom': 'Turk Telekom',
  'Beşiktaş': 'Besiktas Fuzul Istanbul',
  'Galatasaray': 'Galatasaray',
  'Aliağa Petkim': 'Aliaga Petkim Spor',
  'Karşıyaka': 'Pinar Karsiyaka',
  'Bioteknokent Körfez': 'Bioteknokent Korfez',
  'Tofaş': 'Tofas',
  'Trabzonspor': 'Trabzonspor',
  'Yukatel Denizli': 'Yukatel Denizli Basket',
  'Bandırma': 'Bandirma Bordo',
  'Glint Çayırova': 'Glint Cayirova',
  'Esenler Erokspor': 'Esenler Erokspor',
  'Bursaspor': 'Bursaspor',
};

function makeGames() {
  const games = [];
  let id = 5000;
  const push = (home, away, hs, as, status, date, extra = {}) => {
    games.push({
      id: id++, date, time: date.slice(11, 16), timestamp: 0, timezone: 'Europe/Istanbul',
      stage: 'Regular Season', week: extra.week ?? 'Regular Season', venue: extra.venue ?? 'Salon',
      status: { long: status === 'FT' ? 'Game Finished' : 'Not Started', short: status, timer: null },
      league: { id: 999, name: 'Basketball Super League', type: 'League', season: '2026-2027', logo: null },
      country: { id: 1, name: 'Turkey', code: 'TR', flag: null },
      teams: { home: { id: 100 + id, name: API_NAME[home] || home, logo: null }, away: { id: 200 + id, name: API_NAME[away] || away, logo: null } },
      scores: { home: { total: hs, quarter_1: null, quarter_2: null, quarter_3: null, quarter_4: null, over_time: null },
                away: { total: as, quarter_1: null, quarter_2: null, quarter_3: null, quarter_4: null, over_time: null } },
    });
  };
  // 9 oynanmış maç (16 takım)
  const pairs = [
    ['Tofaş', 'Bandırma', 90, 89], ['Beşiktaş', 'Fenerbahçe', 80, 76], ['Anadolu Efes', 'Galatasaray', 88, 70],
    ['Türk Telekom', 'Bahçeşehir Koleji', 71, 79], ['Aliağa Petkim', 'Karşıyaka', 85, 80],
    ['Bioteknokent Körfez', 'Trabzonspor', 66, 74], ['Yukatel Denizli', 'Glint Çayırova', 90, 81],
    ['Esenler Erokspor', 'Bursaspor', 77, 69], ['Tofaş', 'Fenerbahçe', 70, 75],
  ];
  for (const [h, a, hs, as] of pairs) push(h, a, hs, as, 'FT', '2026-09-25T16:00:00+00:00');
  // Yaklaşan: 2 NS + 1 POST
  push('Beşiktaş', 'Fenerbahçe', 0, 0, 'NS', '2026-12-27T10:00:00+00:00', { week: '13. Hafta', venue: 'Sinan Erdem Spor Salonu' });
  push('Karşıyaka', 'Türk Telekom', 0, 0, 'NS', '2026-12-20T12:30:00+00:00', { week: '13. Hafta', venue: 'Karsiyaka Arena' });
  push('Aliağa Petkim', 'Tofaş', 0, 0, 'POST', '2026-12-28T15:00:00+00:00', { week: '13. Hafta' });
  // Listeye girmemesi gerekenler: canlı maç + iptal
  push('Galatasaray', 'Bursaspor', 40, 38, 'Q2', '2026-12-23T15:00:00+00:00');
  push('Bandırma', 'Anadolu Efes', 0, 0, 'CANC', '2026-12-29T15:00:00+00:00');
  return games;
}

function makeStandings(n = 16) {
  const rows = [];
  for (let i = 0; i < n; i++) {
    const team = CANON_TEAMS[i];
    const played = 12, w = Math.max(2, 10 - i), l = played - w;
    rows.push({
      position: i + 1, stage: 'Regular Season', group: { name: '', points: null },
      team: { id: 100 + i, name: API_NAME[team] || team, logo: null },
      league: { id: 999, name: 'Basketball Super League', type: 'League', season: '2026-2027', logo: null },
      country: { id: 1, name: 'Turkey', code: 'TR', flag: null },
      games: { played, win: { total: w, percentage: (w / played).toFixed(3) }, lose: { total: l, percentage: (l / played).toFixed(3) } },
      points: { for: 1000 - i * 10, against: 950 - i * 5 },
      form: 'WWLWL', description: null,
    });
  }
  return [rows];
}

// /games/statistics/players ve /games/statistics/teams örnek yanıtları (API-Sports biçimi)
function makePlayerStats(gameId) {
  const rows = [
    { type: 'starters', minutes: '25:19', points: 18, field_goals: { total: 7, attempts: 14, percentage: 50 }, threepoint_goals: { total: 1, attempts: 6, percentage: 17 }, freethrows_goals: { total: 3, attempts: 4, percentage: 75 }, rebounds: { total: 2 }, assists: 1, steals: 1, blocks: 1, turnovers: 3, personal_fouls: 3 },
    { type: 'bench', minutes: '0:00', points: 0, field_goals: { total: 0, attempts: 0, percentage: null }, threepoint_goals: { total: 0, attempts: 0, percentage: null }, freethrows_goals: { total: 0, attempts: 0, percentage: null }, rebounds: { total: 0 }, assists: 0, steals: 0, blocks: 0, turnovers: 0, personal_fouls: 0 },
  ];
  return rows.map((r, i) => ({
    game: { id: gameId }, team: { id: 100 + i }, player: { id: 900 + i, name: i === 0 ? 'Saybir Yigitcan' : 'Bench Player' },
    ...r,
  }));
}
function makeTeamStats(gameId) {
  return [
    { game: { id: gameId }, team: { id: 100 }, field_goals: { total: 30, attempts: 64, percentage: 47 }, threepoint_goals: { total: 6, attempts: 32, percentage: 19 }, freethrows_goals: { total: 24, attempts: 28, percentage: 86 }, rebounds: { total: 33, offence: 10, defense: 23 }, assists: 13, steals: 9, blocks: 5, turnovers: 17, personal_fouls: 27 },
  ];
}

function startServer(mode = 'ok') {
  const requests = [];
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    requests.push({ path: u.pathname, params: Object.fromEntries(u.searchParams) });
    const send = (status, obj) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
    const envelope = (response, extra = {}) => ({ get: u.pathname.slice(1), parameters: {}, errors: [], results: response.length, paging: { current: 1, total: 1 }, response, ...extra });
    if (req.headers['x-apisports-key'] !== 'test-key') { send(401, { errors: ['invalid api key'] }); return; }

    if (u.pathname === '/leagues') {
      if (mode === 'no-league') { send(200, envelope([])); return; }
      const country = u.searchParams.get('country');
      const search = (u.searchParams.get('search') || '').toLowerCase();
      const seasonsAll = mode === 'free-plan-limit'
        ? [{ season: '2023-2024' }, { season: '2024-2025' }]
        : [{ season: '2025-2026' }, { season: '2026-2027' }, { season: '2026' }];
      const list = [
        { id: 999, name: 'Basketball Super League', type: 'League', logo: null, country: { id: 1, name: 'Turkey', code: 'TR', flag: null }, seasons: seasonsAll },
        { id: 998, name: 'BSL Cup', type: 'Cup', logo: null, country: { id: 1, name: 'Turkey', code: 'TR', flag: null }, seasons: [{ season: '2026-2027' }] },
        { id: 12, name: 'NBA', type: 'League', logo: null, country: { id: 5, name: 'USA', code: 'US', flag: null }, seasons: [{ season: '2026-2027' }] },
      ];
      const out = country ? list.filter(x => x.country.name === country) : list.filter(x => search && (x.name.toLowerCase().includes(search) || (search === 'bsl' && /bsl|super league/i.test(x.name))));
      send(200, envelope(out)); return;
    }
    if (u.pathname === '/games') {
      if (mode === 'error-envelope') { send(200, { get: 'games', parameters: {}, errors: { access: 'You have reached the request limit for the day' }, results: 0, paging: { current: 1, total: 1 }, response: [] }); return; }
      if (mode === 'http500') { send(500, { message: 'sunucu hatası' }); return; }
      const season = u.searchParams.get('season');
      if (mode === 'free-plan-limit') {
        if (season === '2024-2025') { send(200, envelope(makeGames())); return; }
        send(200, { get: 'games', parameters: {}, errors: { plan: 'Free plans do not have access to this season, try from 2022 to 2024.' }, results: 0, paging: { current: 1, total: 1 }, response: [] }); return;
      }
      if (season !== '2026-2027') { send(200, envelope([])); return; }
      send(200, envelope(makeGames())); return;
    }
    if (u.pathname === '/standings') {
      if (mode === 'short-standings') { send(200, envelope(makeStandings(5))); return; }
      const season = u.searchParams.get('season');
      if (season !== '2026-2027') { send(200, envelope([])); return; }
      send(200, envelope(makeStandings(16))); return;
    }
    if (u.pathname === '/games/statistics/players') {
      if (mode === 'probe-error') { send(200, { get: 'games', parameters: {}, errors: { plans: 'Statistics are not available for the Free plan' }, results: 0, response: [] }); return; }
      const gid = Number(u.searchParams.get('id'));
      send(200, envelope(makePlayerStats(gid))); return;
    }
    if (u.pathname === '/games/statistics/teams') {
      if (mode === 'probe-error') { send(200, { get: 'games', parameters: {}, errors: { plans: 'Statistics are not available for the Free plan' }, results: 0, response: [] }); return; }
      const gid = Number(u.searchParams.get('id'));
      send(200, envelope(makeTeamStats(gid))); return;
    }
    send(404, { errors: ['not found'] });
  });
  return new Promise(resolve => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ baseUrl: `http://127.0.0.1:${port}`, requests, close: () => new Promise(r => server.close(r)) });
    });
  });
}

function tmpSetup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bsl-sync-test-'));
  const outDir = path.join(dir, 'docs', 'data');
  fs.mkdirSync(outDir, { recursive: true });
  const ligPath = path.join(outDir, 'lig-basketbol.json');
  fs.copyFileSync(LIG_SRC, ligPath);
  fs.copyFileSync(path.join(ROOT, 'docs', 'data', 'basketbol-2026-27.json'), path.join(outDir, 'basketbol-2026-27.json'));
  return { dir, outDir, ligPath, orig: JSON.parse(fs.readFileSync(ligPath, 'utf8')), origRaw: fs.readFileSync(ligPath, 'utf8') };
}

const silent = () => {};

// Hata durumunda değişmemesi gereken veri alanları (yalnızca bsl.sync metadata'sı güncellenir)
function assertDataUnchanged(before, after) {
  assert.deepEqual(after.el, before.el);
  const b = { ...before.bsl }; delete b.sync;
  const a = { ...after.bsl }; delete a.sync;
  assert.deepEqual(a, b);
  assert.equal(after.bsl.sync.lastStatus, 'error-kept-previous');
  assert.ok(after.bsl.sync.lastError && after.bsl.sync.lastError.length > 3);
}

test('birim: canonicalTeam ve normKey', () => {
  const known = CANON_TEAMS;
  assert.equal(canonicalTeam('Besiktas Fuzul Istanbul', known), 'Beşiktaş');
  assert.equal(canonicalTeam('Fenerbahce Beko', known), 'Fenerbahçe');
  assert.equal(canonicalTeam('Turk Telekom', known), 'Türk Telekom');
  assert.equal(canonicalTeam('Pinar Karsiyaka', known), 'Karşıyaka');
  assert.equal(canonicalTeam('Bandirma Bordo', known), 'Bandırma');
  assert.equal(canonicalTeam('Glint Cayirova', known), 'Glint Çayırova');
  assert.equal(canonicalTeam('Bioteknokent Korfez', known), 'Bioteknokent Körfez');
  assert.equal(canonicalTeam('Yukatel Denizli Basket', known), 'Yukatel Denizli');
  assert.equal(canonicalTeam('Aliaga Petkim Spor', known), 'Aliağa Petkim');
  assert.equal(canonicalTeam('Tofas', known), 'Tofaş');
  assert.equal(normKey('Beşiktaş'), normKey('Besiktas'));
});

test('birim: buildStandings puan = 2G + M, G % hesaplanır', () => {
  const rows = buildStandings(makeStandings(16), CANON_TEAMS);
  assert.equal(rows.length, 16);
  assert.equal(rows[0]['Takım'], 'Bahçeşehir Koleji');
  const r = rows[0];
  assert.equal(r['Puan'], 2 * r['G'] + r['M']);
  assert.equal(r['Averaj'], r['Attığı'] - r['Yediği']);
  assert.equal(r['G %'], +(r['G'] / r['Maç']).toFixed(2));
  assert.deepEqual(rows.map(x => x['Sıra']), Array.from({ length: 16 }, (_, i) => i + 1));
  assert.equal(validateStandings(rows), true);
  assert.equal(validateStandings(rows.slice(0, 5)), false);
});

test('API_SPORTS_KEY yok → atlanır, dosyaya dokunulmaz', async () => {
  const t = tmpSetup();
  const res = await syncBsl({ outDir: t.outDir, apiKey: '', log: silent });
  assert.equal(res.ok, true);
  assert.equal(res.skipped, true);
  assert.equal(res.requests, 0);
  assert.equal(fs.readFileSync(t.ligPath, 'utf8'), t.origRaw);
  fs.rmSync(t.dir, { recursive: true, force: true });
});

test('CLI: anahtar yokken çıkış kodu 0 ve açıklayıcı mesaj', () => {
  const env = { ...process.env };
  delete env.API_SPORTS_KEY;
  const out = execFileSync(process.execPath, [path.join(HERE, 'bsl-sync.mjs')], { env, encoding: 'utf8' });
  assert.match(out, /API_SPORTS_KEY tanımlı değil/);
});

test('tam senkronizasyon: upcoming + puan durumu güvenle birleşir', async () => {
  const t = tmpSetup();
  const srv = await startServer('ok');
  try {
    const res = await syncBsl({ outDir: t.outDir, apiKey: 'test-key', baseUrl: srv.baseUrl, log: silent });
    assert.equal(res.ok, true, JSON.stringify(res));
    assert.equal(res.wrote, true);
    assert.equal(res.changed, true);
    assert.equal(res.leagueId, 999);
    assert.equal(res.season, '2026-2027');
    assert.equal(res.games, 14);          // 9 oynanmış + 3 yaklaşan + 2 dışlanan
    assert.equal(res.finishedGames, 9);
    assert.equal(res.upcoming, 3);
    assert.equal(res.standingsApplied, true);
    assert.equal(res.requests, 5);        // /leagues + /games + /standings + 2 tek seferlik istatistik sondası
    assert.ok(res.probe && res.probe.players && res.probe.players.ok === true);
    assert.equal(res.probe.players.rows, 2);
    assert.equal(res.probe.players.fields.turnovers, true);
    assert.equal(res.probe.players.fields.personal_fouls, true);
    assert.equal(res.probe.players.sample.player, 'Saybir Yigitcan');
    assert.equal(res.probe.players.sample.minutes, '25:19');
    assert.equal(res.probe.players.computedPIR, 18 + 2 + 1 + 1 + 1 - (14 - 7) - (4 - 3) - 3 - 3);
    assert.equal(res.probe.teams.ok, true);
    assert.equal(res.probe.teams.rows, 1);

    const payload = JSON.parse(fs.readFileSync(t.ligPath, 'utf8'));
    const bsl = payload.bsl;
    const old = t.orig.bsl;
    // Korunan alanlar
    assert.deepEqual(payload.el, t.orig.el);
    assert.deepEqual(bsl.clubs, old.clubs);
    assert.deepEqual(bsl.roster, old.roster);
    assert.deepEqual(bsl.players, old.players);
    assert.deepEqual(bsl.teamStats, old.teamStats);
    assert.equal(bsl.title, old.title);
    assert.equal(bsl.source, old.source);
    assert.equal(bsl.hash, old.hash);
    assert.equal(bsl.modified, old.modified);

    // Yaklaşan maçlar: sıralı, kanonik adlar, canlı/iptal dışarıda
    const up = bsl.upcoming;
    assert.equal(up.length, 3);
    assert.deepEqual(up.map(u => u.date), ['2026-12-20T12:30:00+00:00', '2026-12-27T10:00:00+00:00', '2026-12-28T15:00:00+00:00']);
    assert.equal(up[0].home, 'Karşıyaka');
    assert.equal(up[0].away, 'Türk Telekom');
    assert.equal(up[0].venue, 'Karsiyaka Arena');
    assert.equal(up[0].week, '13. Hafta');
    assert.equal(up[0].status, 'NS');
    assert.equal(up[0].statusText, 'Oynanmadı');
    assert.equal(up[0].source, 'api-sports');
    assert.equal(up[1].home, 'Beşiktaş');
    assert.equal(up[1].away, 'Fenerbahçe');
    assert.equal(up[1].venue, 'Sinan Erdem Spor Salonu');
    assert.equal(up[2].status, 'POST');
    assert.equal(up[2].statusText, 'Ertelendi');
    assert.ok(!up.some(u => /Galatasaray|Bandırma/.test(u.home + u.away)), 'canlı/iptal maç yaklaşanlara girmemeli');
    assert.ok(up.every(u => u.home !== u.away));

    // Puan durumu
    const st = bsl.standings;
    assert.equal(st.length, 16);
    assert.deepEqual(st.map(s => s['Sıra']), Array.from({ length: 16 }, (_, i) => i + 1));
    assert.deepEqual(new Set(st.map(s => s['Takım'])), new Set(CANON_TEAMS));
    for (const s of st) {
      assert.equal(s['Puan'], 2 * s['G'] + s['M']);
      assert.equal(s['Maç'], 12);
      assert.equal(s['Averaj'], s['Attığı'] - s['Yediği']);
      assert.equal(typeof s['G %'], 'number');
    }
    assert.equal(bsl.games, 9);
    assert.match(bsl.note, /16 takım • 9 tamamlanan maç/);

    // Sync meta
    assert.equal(bsl.sync.source, 'api-sports');
    assert.equal(bsl.sync.leagueId, 999);
    assert.equal(bsl.sync.season, '2026-2027');
    assert.equal(bsl.sync.upcomingCount, 3);
    assert.equal(bsl.sync.finishedGames, 9);
    assert.equal(bsl.sync.standingsUpdated, true);
    assert.equal(bsl.sync.lastStatus, 'updated');
    assert.equal(bsl.sync.lastError, null);
    assert.equal(bsl.sync.upcomingSource, 'api-sports');
    assert.equal(bsl.sync.probe.players.ok, true);
    assert.equal(bsl.sync.probe.gameId, res.probe.gameId);

    // İstekler: doğru uç noktalar, yalnızca x-apisports-key
    assert.deepEqual(srv.requests.map(r => r.path), ['/leagues', '/games', '/standings', '/games/statistics/players', '/games/statistics/teams']);
    assert.equal(srv.requests[1].params.season, '2026-2027');
    assert.equal(srv.requests[1].params.timezone, 'Europe/Istanbul');

    // İkinci çalıştırma (farklı 'checked' zamanı): veri aynı → dosya yazılmaz, sonda tekrarlanmaz
    const rawAfter = fs.readFileSync(t.ligPath, 'utf8');
    const res2 = await syncBsl({ outDir: t.outDir, apiKey: 'test-key', baseUrl: srv.baseUrl, log: silent, now: () => new Date('2026-12-24T00:00:00Z') });
    assert.equal(res2.ok, true);
    assert.equal(res2.wrote, false);
    assert.equal(res2.requests, 3);
    assert.equal(fs.readFileSync(t.ligPath, 'utf8'), rawAfter);
  } finally {
    await srv.close();
    fs.rmSync(t.dir, { recursive: true, force: true });
  }
});

test('dry-run: dosyaya yazılmaz', async () => {
  const t = tmpSetup();
  const srv = await startServer('ok');
  try {
    const res = await syncBsl({ outDir: t.outDir, apiKey: 'test-key', baseUrl: srv.baseUrl, dryRun: true, log: silent });
    assert.equal(res.ok, true);
    assert.equal(res.wrote, false);
    assert.equal(res.changed, true);
    assert.equal(fs.readFileSync(t.ligPath, 'utf8'), t.origRaw);
  } finally {
    await srv.close();
    fs.rmSync(t.dir, { recursive: true, force: true });
  }
});

test('API hata zarfı (errors dolu) → veri korunur, yalnızca sync metadata güncellenir', async () => {
  const t = tmpSetup();
  const srv = await startServer('error-envelope');
  try {
    const res = await syncBsl({ outDir: t.outDir, apiKey: 'test-key', baseUrl: srv.baseUrl, log: silent });
    assert.equal(res.ok, false);
    assert.match(res.error, /request limit/i);
    assert.equal(res.metaOnly, true);
    const after = JSON.parse(fs.readFileSync(t.ligPath, 'utf8'));
    assertDataUnchanged(t.orig, after);
    assert.match(after.bsl.sync.lastError, /request limit/i);
  } finally {
    await srv.close();
    fs.rmSync(t.dir, { recursive: true, force: true });
  }
});

test('HTTP 500 → veri korunur', async () => {
  const t = tmpSetup();
  const srv = await startServer('http500');
  try {
    const res = await syncBsl({ outDir: t.outDir, apiKey: 'test-key', baseUrl: srv.baseUrl, log: silent });
    assert.equal(res.ok, false);
    assert.match(res.error, /HTTP 500/);
    const after = JSON.parse(fs.readFileSync(t.ligPath, 'utf8'));
    assertDataUnchanged(t.orig, after);
  } finally {
    await srv.close();
    fs.rmSync(t.dir, { recursive: true, force: true });
  }
});

test('lig bulunamazsa → veri korunur', async () => {
  const t = tmpSetup();
  const srv = await startServer('no-league');
  try {
    const res = await syncBsl({ outDir: t.outDir, apiKey: 'test-key', baseUrl: srv.baseUrl, log: silent });
    assert.equal(res.ok, false);
    assert.match(res.error, /bulunamadı/);
    const after = JSON.parse(fs.readFileSync(t.ligPath, 'utf8'));
    assertDataUnchanged(t.orig, after);
  } finally {
    await srv.close();
    fs.rmSync(t.dir, { recursive: true, force: true });
  }
});

test('ücretsiz plan sezon kısıtı → izinli sezonda 1 maçlık istatistik sondası + Drive fikstürüyle yaklaşanlar', async () => {
  const t = tmpSetup();
  const srv = await startServer('free-plan-limit');
  try {
    const res = await syncBsl({ outDir: t.outDir, apiKey: 'test-key', baseUrl: srv.baseUrl, log: silent, now: () => new Date('2026-12-23T00:00:00Z') });
    assert.equal(res.ok, false);
    assert.match(res.error, /Free plans do not have access to this season/);
    assert.equal(res.requests, 5); // /leagues + /games(2026-2027 hata) + /games(2024-2025) + players + teams
    assert.deepEqual(srv.requests.map(r => r.path), ['/leagues', '/games', '/games', '/games/statistics/players', '/games/statistics/teams']);
    assert.equal(srv.requests[1].params.season, '2026-2027');
    assert.equal(srv.requests[2].params.season, '2024-2025');
    const fp = res.freePlanProbe;
    assert.deepEqual(fp.allowedYears, { from: 2022, to: 2024 });
    assert.equal(fp.probeSeason, '2024-2025');
    assert.ok(fp.finishedGames >= 1);
    assert.equal(fp.players.ok, true);
    assert.equal(fp.players.fields.field_goals, true);
    assert.equal(fp.players.fields.threepoint_goals, true);
    assert.equal(fp.players.fields.freethrows_goals, true);
    assert.equal(fp.players.fields.turnovers, true);
    assert.equal(fp.players.fields.voluntary_fouls, undefined);
    assert.equal(fp.teams.ok, true);
    assert.equal(fp.teams.rows, 1);
    // veri dizileri (puan durumu, oyuncu, maç sayısı) korunur; yaklaşanlar Drive fikstüründen dolar
    const after = JSON.parse(fs.readFileSync(t.ligPath, 'utf8'));
    assert.deepEqual(after.el, t.orig.el);
    for (const k of ['standings', 'players', 'teamStats', 'games', 'clubs', 'roster', 'note', 'title']) {
      assert.deepEqual(after.bsl[k], t.orig.bsl[k], k + ' korunmalı');
    }
    assert.equal(after.bsl.sync.lastStatus, 'error-fallback');
    assert.equal(after.bsl.sync.upcomingSource, 'drive-excel');
    assert.equal(after.bsl.sync.freePlanProbe.probeSeason, '2024-2025');
    assert.equal(after.bsl.sync.requestLog.length, 5);
    assert.equal(after.bsl.sync.requestLog[1].ok, false);
    assert.equal(after.bsl.sync.requestLog[2].ok, true);
    // Drive sezon fikstürü → yaklaşan Beşiktaş BSL maçları (kanonik adlarla)
    const up = after.bsl.upcoming;
    assert.ok(Array.isArray(up) && up.length >= 10, 'Drive fikstüründen yaklaşan maçlar gelmeli');
    assert.equal(after.bsl.sync.upcomingCount, up.length);
    assert.ok(up.every(u => u.source === 'drive-excel'));
    assert.ok(up.every(u => u.home === 'Beşiktaş' || u.away === 'Beşiktaş'));
    assert.ok(up.every(u => CANON_TEAMS.includes(u.home) && CANON_TEAMS.includes(u.away)), 'tüm takımlar kanonik olmalı');
    assert.equal(up[0].date, '2026-12-26');
    assert.equal(up[0].week, '13. Hafta');
    assert.equal(up[0].home, 'Beşiktaş');
    assert.equal(up[0].away, 'Bioteknokent Körfez');
    assert.equal(up[0].statusText, 'Tarih geçici');
    assert.equal(up[0].venue, 'Turkcell Basketbol Gelişim Merkezi');

    // ikinci çalıştırma: sonda önbellekten → yalnızca 2 istek, dosya değişmez
    const raw = fs.readFileSync(t.ligPath, 'utf8');
    const res2 = await syncBsl({ outDir: t.outDir, apiKey: 'test-key', baseUrl: srv.baseUrl, log: silent, now: () => new Date('2026-12-24T00:00:00Z') });
    assert.equal(res2.ok, false);
    assert.equal(res2.requests, 2);
    assert.equal(res2.wrote, false);
    assert.equal(fs.readFileSync(t.ligPath, 'utf8'), raw);
  } finally {
    await srv.close();
    fs.rmSync(t.dir, { recursive: true, force: true });
  }
});

test('kısa puan durumu güvenlik kontrolü: standings korunur, upcoming güncellenir', async () => {
  const t = tmpSetup();
  const srv = await startServer('short-standings');
  try {
    const res = await syncBsl({ outDir: t.outDir, apiKey: 'test-key', baseUrl: srv.baseUrl, log: silent });
    assert.equal(res.ok, true);
    assert.equal(res.standingsApplied, false);
    assert.equal(res.wrote, true);
    assert.ok(res.warnings.some(w => /puan durumu/.test(w)));
    const payload = JSON.parse(fs.readFileSync(t.ligPath, 'utf8'));
    assert.deepEqual(payload.bsl.standings, t.orig.bsl.standings);
    assert.equal(payload.bsl.games, t.orig.bsl.games);
    assert.equal(payload.bsl.upcoming.length, 3);
    assert.equal(payload.bsl.sync.standingsUpdated, false);
  } finally {
    await srv.close();
    fs.rmSync(t.dir, { recursive: true, force: true });
  }
});

test('BSL_LEAGUE_ID verilirse lig araması atlanır (2 istek)', async () => {
  const t = tmpSetup();
  const srv = await startServer('ok');
  try {
    const res = await syncBsl({ outDir: t.outDir, apiKey: 'test-key', baseUrl: srv.baseUrl, leagueId: '999', seasons: ['2026-2027'], probe: false, log: silent });
    assert.equal(res.ok, true, JSON.stringify(res));
    assert.equal(res.requests, 2);
    assert.deepEqual(srv.requests.map(r => r.path), ['/games', '/standings']);
    assert.equal(res.leagueId, 999);
  } finally {
    await srv.close();
    fs.rmSync(t.dir, { recursive: true, force: true });
  }
});

test('istatistik sondası hata verse bile ana senkron tamamlanır', async () => {
  const t = tmpSetup();
  const srv = await startServer('probe-error');
  try {
    const res = await syncBsl({ outDir: t.outDir, apiKey: 'test-key', baseUrl: srv.baseUrl, log: silent });
    assert.equal(res.ok, true);
    assert.equal(res.wrote, true);
    assert.equal(res.probe.players.ok, false);
    assert.match(res.probe.players.error, /Statistics are not available/);
    assert.equal(res.probe.teams.ok, false);
    const payload = JSON.parse(fs.readFileSync(t.ligPath, 'utf8'));
    assert.equal(payload.bsl.standings.length, 16);
    assert.equal(payload.bsl.upcoming.length, 3);
    assert.equal(payload.bsl.sync.probe.players.ok, false);
  } finally {
    await srv.close();
    fs.rmSync(t.dir, { recursive: true, force: true });
  }
});

test('mergeBsl el bloğuna ve bilinmeyen alanlara dokunmaz', () => {
  const t = tmpSetup();
  const merged = mergeBsl(t.orig, {
    upcoming: [], standings: buildStandings(makeStandings(16), CANON_TEAMS), finishedGames: 9,
    league: { id: 999, name: 'BSL' }, season: '2026-2027', checked: '2026-12-23T00:00:00Z',
  });
  assert.equal(merged.appliedStandings, true);
  assert.deepEqual(merged.payload.el, t.orig.el);
  assert.deepEqual(merged.payload.bsl.clubs, t.orig.bsl.clubs);
  assert.deepEqual(merged.payload.bsl.teamStats, t.orig.bsl.teamStats);
  assert.equal(merged.payload.bsl.kind, 'basketbol');
  fs.rmSync(t.dir, { recursive: true, force: true });
});
