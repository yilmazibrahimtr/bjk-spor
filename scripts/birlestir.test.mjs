// bjk-spor — S1 (A1–A6) kapsamlı birim ve gerçek veri doğrulama testleri.
// Sıfır dış paket: yalnızca Node yerleşik node:test, node:assert/strict, node:fs.
// Çalıştırma: node --test scripts/birlestir.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import {
  mergeMatches,
  projectSeasonMatches,
  syncEuroLeagueStandings,
  computeTeamSummary,
  parseGoalNote,
  toKstDate,
  toUtcDate,
  sameOpponent,
} from './birlestir.mjs';
import { evaluateWork } from './check-work.mjs';

const require = createRequire(import.meta.url);
const FREE = require('./free.js');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.resolve(__dirname, '..', 'docs', 'data');
const readJson = name => JSON.parse(fs.readFileSync(path.join(DATA, name), 'utf8'));

test('A6: Asist notları parantez hatalarına rağmen doğru ayrıştırılır; pen ve k.k oyuncu sayılmaz', () => {
  assert.deepEqual(parseGoalNote('(Orkun Kökçü)'), { raw: '(Orkun Kökçü)', clean: 'Orkun Kökçü', kind: 'assist', assistPlayer: 'Orkun Kökçü' });
  assert.deepEqual(parseGoalNote('Hyeon-gyu Oh)'), { raw: 'Hyeon-gyu Oh)', clean: 'Hyeon-gyu Oh', kind: 'assist', assistPlayer: 'Hyeon-gyu Oh' });
  assert.deepEqual(parseGoalNote('(Václav Černý'), { raw: '(Václav Černý', clean: 'Václav Černý', kind: 'assist', assistPlayer: 'Václav Černý' });
  assert.equal(parseGoalNote('(pen)').assistPlayer, null);
  assert.equal(parseGoalNote('(pen)').kind, 'penalty');
  assert.equal(parseGoalNote('(penaltı)').assistPlayer, null);
  assert.equal(parseGoalNote('(k.k)').assistPlayer, null);
  assert.equal(parseGoalNote('(k.k)').kind, 'own_goal');
  assert.equal(parseGoalNote('(k.k.)').assistPlayer, null);
  assert.equal(parseGoalNote('kendi kalesine').assistPlayer, null);
  assert.equal(parseGoalNote('').assistPlayer, null);
});

test('A1: Çift kayıt (Excel + API + BSL) farklı rakip yazımlarıyla tekilleştirilir ve hazırlık maçları dışlanır', () => {
  const { unified } = mergeMatches({
    sport: 'futbol',
    season: '2026-27',
    excelMatches: [
      { No: 11, date: '2026-09-11', Organizasyon: 'Süper Lig', Rakip: 'Erzurumspor', Saha: 'İç saha', Atılan: 3, Yenilen: 0, Skor: '3-0', Sonuç: 'G' },
      { No: 12, date: '2026-09-17', Organizasyon: 'Avrupa Ligi', Rakip: 'Olympique Marseille', Saha: 'İç saha', Atılan: 4, Yenilen: 1, Skor: '4-1', Sonuç: 'G' },
    ],
    apiFixtures: [
      { id: 'e1', date: '2026-09-11T17:00Z', status: 'FT', league: { id: 'tur.1', name: 'Süper Lig' }, home: { id: 1895, name: 'Besiktas' }, away: { id: 99, name: 'Erzurum BB' }, hs: 3, as: 0 },
      { id: 'e2', date: '2026-09-17T19:00Z', status: 'FT', league: { id: 'uefa.europa', name: 'UEFA Avrupa Ligi' }, home: { id: 1895, name: 'Besiktas' }, away: { id: 100, name: 'Marseille' }, hs: 4, as: 1 },
      { id: 'e3', date: '2026-07-14T15:30Z', status: 'FT', league: { id: 'friendly', name: 'Club Friendly' }, home: { id: 1895, name: 'Besiktas' }, away: { id: 101, name: 'FC Spartak Trnava' }, hs: 2, as: 3 },
    ],
    bjkTeamId: 1895,
    apiSource: 'ESPN',
    nowIso: '2026-12-24T04:00:00Z',
  });

  assert.equal(unified.length, 2, 'Aynı iki maç çift sayılmamalı, hazırlık maçı eklenmemeli');
  assert.equal(unified[0].rival, 'Erzurumspor');
  assert.equal(unified[0].apiId, 'e1');
  assert.equal(unified[0].hasTime, true);
  assert.equal(unified[1].rival, 'Olympique Marseille');
  assert.equal(unified[1].apiId, 'e2');
  assert.ok(sameOpponent('Biotekno Körfez Basket', 'Bioteknokent Körfez'));
});

test('A1: Gece yarısını geçen KST tarihi (26 Ara 18:00 TRT = 27 Ara 00:00 KST) saatsiz kayıtla tekilleştirilir', () => {
  assert.equal(toUtcDate('2026-12-26T18:00:00+03:00'), '2026-12-26');
  assert.equal(toKstDate('2026-12-26T18:00:00+03:00'), '2026-12-27');

  const { unified } = mergeMatches({
    sport: 'basketbol',
    season: '2026-27',
    excelFixtures: [
      { date: '2026-12-26', home: true, org: 'BSL', round: 'Week 13', opp: 'Biotekno Körfez Basket', venue: 'Turkcell BGM', note: 'saat yok' },
    ],
    bslUpcoming: [
      { date: '2026-12-26T18:00:00+03:00', week: '13. Hafta', home: 'Beşiktaş', away: 'Bioteknokent Körfez', venue: 'Turkcell BGM', source: 'drive-excel' },
    ],
    nowIso: '2026-12-24T04:00:00Z',
  });

  assert.equal(unified.length, 1, 'Körfez maçı tek bir kayıtta birleşmeli');
  assert.equal(unified[0].hasTime, true);
  assert.equal(unified[0].utcDate, '2026-12-26');
  assert.equal(unified[0].kstDate, '2026-12-27');
  assert.equal(unified[0].dateTime, '2026-12-26T18:00:00+03:00');
});

test('A1: Ertelenen maç ve uzatma maçı doğru işaretlenir; ertelenen maç bayat sayılmaz', () => {
  const { unified, staleness } = mergeMatches({
    sport: 'basketbol',
    season: '2026-27',
    apiFixtures: [
      {
        id: 'el901', date: '2026-12-10T18:00:00Z', status: 'PST',
        league: { id: 'E', name: 'EuroLeague', round: '15. tur' },
        home: { id: 'BES', name: 'Besiktas' }, away: { id: 'OLY', name: 'Olympiacos' }, hs: null, as: null,
      },
      {
        id: 'el902', date: '2026-12-12T18:00:00Z', status: 'AOT',
        league: { id: 'E', name: 'EuroLeague', round: '16. tur' },
        home: { id: 'BES', name: 'Besiktas' }, away: { id: 'RMA', name: 'Real Madrid' }, hs: 96, as: 92,
        quarters: { home: [20, 22, 18, 22, 14], away: [22, 20, 20, 20, 10], extra: { home: { e1: 14 }, away: { e1: 10 } } },
      },
    ],
    bjkTeamId: 'BES',
    apiSource: 'EuroLeague',
    nowIso: '2026-12-24T04:00:00Z',
  });

  const pst = unified.find(m => m.apiId === 'el901');
  const ot = unified.find(m => m.apiId === 'el902');
  assert.equal(pst.status, 'ertelendi');
  assert.equal(pst.stale, false, 'Ertelenen maç bayat sayılmamalı');
  assert.equal(staleness.staleOver4h.length, 0);
  assert.equal(ot.overtime, true);
  assert.equal(ot.res, 'G');
  assert.equal(ot.bjkScore, 96);

  // Uzatma maçı splits hesabına da dahil edilmeli
  const splits = FREE.computeBasketSplits([
    { status: 'AOT', date: '2026-12-12T18:00:00Z', home: { id: 'BES', name: 'Besiktas' }, away: { id: 'RMA', name: 'Real Madrid' }, hs: 96, as: 92 },
  ]);
  const bjk = splits.find(x => x.code === 'BES');
  assert.equal(bjk.all.m, 1);
  assert.equal(bjk.all.w, 1);
});

test('A1: İki kaynakta skor farklıysa sessizce seçilmez; ikisi de saklanır ve "kontrol gerekli" işaretlenir', () => {
  const { unified, rawMerged } = mergeMatches({
    sport: 'futbol',
    season: '2026-27',
    excelMatches: [
      { No: 28, date: '2026-12-20', Organizasyon: 'Süper Lig', Rakip: 'Çaykur Rizespor', Saha: 'İç saha', Atılan: 3, Yenilen: 1, Skor: '3-1', Sonuç: 'G' },
    ],
    apiFixtures: [
      { id: 'e401888215', date: '2026-12-20T16:00Z', status: 'FT', league: { id: 'tur.1', name: 'Süper Lig' }, home: { id: 1895, name: 'Besiktas' }, away: { id: 7656, name: 'Caykur Rizespor' }, hs: 3, as: 0 },
    ],
    bjkTeamId: 1895,
    apiSource: 'ESPN',
    nowIso: '2026-12-24T04:00:00Z',
  });

  assert.equal(unified.length, 1);
  assert.equal(unified[0].needsReview, true);
  assert.equal(unified[0].reviewLabel, 'kontrol gerekli');
  assert.equal(unified[0].conflict.excel.score, '3-1');
  assert.equal(unified[0].conflict.api.score, '3-0');

  const projected = projectSeasonMatches('futbol', rawMerged);
  assert.equal(projected[0].reviewLabel, 'kontrol gerekli');
  assert.equal(projected[0].conflict.excel.score, '3-1');
});

test('A1: Excel geç geldiğinde önce canlı skor görünür, Excel gelince detay boş değerle ezilmeden tamamlanır', () => {
  // 1. Aşama: Yalnız canlı API skoru var (Excel gecikmiş)
  const step1 = mergeMatches({
    sport: 'basketbol',
    season: '2026-27',
    excelMatches: [],
    apiFixtures: [
      { id: 'el181', date: '2026-12-22T17:00:00Z', status: 'FT', league: { id: 'E', name: 'EuroLeague', round: '19. tur' }, home: { id: 'BES', name: 'Besiktas' }, away: { id: 'ULK', name: 'Fenerbahce Tarfin Istanbul' }, hs: 71, as: 90, venue: 'TURKCELL BDC' },
    ],
    bjkTeamId: 'BES',
    apiSource: 'EuroLeague',
    nowIso: '2026-12-23T01:00:00Z',
  });
  assert.equal(step1.unified[0].status, 'skor geldi');
  assert.equal(step1.unified[0].bjkScore, 71);
  assert.equal(step1.unified[0].oppScore, 90);

  // 2. Aşama: Excel ertesi gün oyuncu/takım detayıyla geldi ama saat bilgisi yok
  const step2 = mergeMatches({
    sport: 'basketbol',
    season: '2026-27',
    excelMatches: [
      { no: 31, date: '2026-12-22', org: 'EuroLeague', rival: 'Fenerbahçe Tarfin', bjkHome: true, pts: 71, opp: 90, res: 'M', team: { Ribaund: 33, Asist: 20, 'Top kaybı': 13, PIR: 67 } },
    ],
    apiFixtures: [
      { id: 'el181', date: '2026-12-22T17:00:00Z', status: 'FT', league: { id: 'E', name: 'EuroLeague', round: '19. tur' }, home: { id: 'BES', name: 'Besiktas' }, away: { id: 'ULK', name: 'Fenerbahce Tarfin Istanbul' }, hs: 71, as: 90, venue: 'TURKCELL BDC' },
    ],
    bjkTeamId: 'BES',
    apiSource: 'EuroLeague',
    nowIso: '2026-12-24T01:00:00Z',
  });
  assert.equal(step2.unified.length, 1);
  assert.equal(step2.unified[0].status, 'detay tamam');
  assert.equal(step2.unified[0].hasTime, true, 'Excel saatsiz olsa da canlı saat korunmalı');
  assert.equal(step2.unified[0].venue, 'TURKCELL BDC', 'Excel boş stadyumla canlı salonu ezmemeli');
});

test('A5: 4 saat geçmiş skorsuz maç "sonuç bekleniyor" verir, 24 saat geçince kritik olur ve eski maç "son maç" sayılmaz', () => {
  const { staleness } = mergeMatches({
    sport: 'basketbol',
    season: '2026-27',
    excelMatches: [
      { no: 30, date: '2026-12-20', org: 'BSL', rival: 'Esenler Erokspor', bjkHome: false, pts: 98, opp: 92, res: 'G' },
    ],
    apiFixtures: [
      { id: 'el181', date: '2026-12-22T17:00:00Z', status: 'NS', league: { id: 'E', name: 'EuroLeague' }, home: { id: 'BES', name: 'Besiktas' }, away: { id: 'ULK', name: 'Fenerbahce Tarfin' }, hs: null, as: null },
    ],
    bjkTeamId: 'BES',
    nowIso: '2026-12-22T22:00:00Z', // 5 saat sonra
  });
  assert.equal(staleness.staleOver4h.length, 1);
  assert.equal(staleness.staleOver24h.length, 0);
  assert.equal(staleness.staleOver4h[0].statusNote, 'sonuç bekleniyor');
  assert.equal(staleness.pendingLatest.apiId, 'el181', 'Eski Erokspor maçı son maç diye sunulmamalı');

  const after25h = mergeMatches({
    sport: 'basketbol',
    season: '2026-27',
    apiFixtures: [
      { id: 'el181', date: '2026-12-22T17:00:00Z', status: 'NS', league: { id: 'E', name: 'EuroLeague' }, home: { id: 'BES', name: 'Besiktas' }, away: { id: 'ULK', name: 'Fenerbahce Tarfin' }, hs: null, as: null },
    ],
    bjkTeamId: 'BES',
    nowIso: '2026-12-23T18:30:00Z', // 25.5 saat sonra
  });
  assert.equal(after25h.staleness.staleOver24h.length, 1);
  assert.equal(after25h.staleness.staleOver24h[0].criticalStale, true);
});

test('A3: Kaynak kapalı / 429-503 artan bekleme, günlük istek tavanı, bozuk JSON ve check-work penceresi', async () => {
  FREE.resetRequestReport({ espn: 5 });
  const waits = [];
  let calls = 0;
  const mockFetch = async () => {
    calls++;
    if (calls === 1) return { ok: false, status: 429, headers: new Headers() };
    if (calls === 2) return { ok: false, status: 503, headers: new Headers() };
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  };
  const r = await FREE.fetchWithBackoff('https://site.api.espn.com/test', {
    fetchFn: mockFetch,
    sleepFn: async ms => { waits.push(ms); },
    baseDelayMs: 100,
    maxRetries: 3,
  });
  assert.equal(r.status, 200);
  assert.deepEqual(waits, [100, 200], '429 ve 503 sonrası üstel bekleme uygulanmalı');
  assert.equal(FREE.getRequestReport().retries.espn, 2);

  // Günlük istek tavanı aşılınca hata verip istek göndermeyi durdurur
  FREE.resetRequestReport({ espn: 1 });
  await FREE.fetchWithBackoff('https://site.api.espn.com/one', { fetchFn: async () => ({ ok: true, status: 200 }), sleepFn: async () => {} });
  await assert.rejects(
    FREE.fetchWithBackoff('https://site.api.espn.com/two', { fetchFn: async () => ({ ok: true, status: 200 }), sleepFn: async () => {} }),
    /günlük istek tavanına ulaştı/,
  );

  // Bozuk / eksik JSON çökmez
  assert.equal(FREE.parseEspnSummary('1', null), null);
  assert.equal(FREE.parseEspnSummary('1', 'bozuk'), null);
  const emptyEl = FREE.parseElBoxscore(181, null, null);
  assert.deepEqual(emptyEl.homeQuarters, []);
  assert.deepEqual(emptyEl.homePlayers, []);

  // check-work: 100 dk – 6 saat penceresinde yalnız hedef maçı seçer, boşta hasWork=false döner
  const nowMs = Date.parse('2026-12-30T21:00:00Z'); // 19:00Z maçından 120 dk sonra
  const wPoll = evaluateWork({
    nowMs,
    apiB: { checked: '2026-12-30T20:00:00Z', team: 'BES', source: 'EuroLeague', teamFixtures: [{ id: 'el198', date: '2026-12-30T19:00:00Z', status: 'NS', league: { id: 'E', name: 'EuroLeague' }, home: { id: 'MUN', name: 'FC Bayern Munich' }, away: { id: 'BES', name: 'Besiktas' }, hs: null, as: null }] },
    apiF: { checked: '2026-12-30T20:00:00Z', team: 1895, source: 'ESPN', teamFixtures: [] },
    index: { fullChecked: '2026-12-30T15:00:00Z' },
  });
  assert.equal(wPoll.hasWork, true);
  assert.equal(wPoll.mode, 'match-poll');
  assert.equal(wPoll.needsExcel, false);
  assert.equal(wPoll.targetMatches.length, 1);
  assert.equal(wPoll.targetMatches[0].apiId, 'el198');

  const wIdle = evaluateWork({
    nowMs: Date.parse('2026-12-28T10:00:00Z'),
    apiB: { checked: '2026-12-28T08:00:00Z', team: 'BES', source: 'EuroLeague', teamFixtures: [{ id: 'el198', date: '2026-12-30T19:00:00Z', status: 'NS', league: { id: 'E', name: 'EuroLeague' }, home: { id: 'MUN', name: 'FC Bayern Munich' }, away: { id: 'BES', name: 'Besiktas' }, hs: null, as: null }] },
    apiF: { checked: '2026-12-28T08:00:00Z', team: 1895, source: 'ESPN', teamFixtures: [] },
    index: { fullChecked: '2026-12-28T05:00:00Z' },
  });
  assert.equal(wIdle.hasWork, false);
  assert.equal(wIdle.mode, 'none');
});

test('S1 Gerçek Veri Kabul Ölçütleri: Fenerbahçe Tarfin 71-90 M, 6G-13M EL, 14G-17M toplam, 61 gol, tek Körfez', () => {
  const b = readJson('basketbol-2026-27.json');
  const f = readJson('futbol-2026-27.json');
  const w = readJson('widget.json');

  // Basketbol: Fenerbahçe Tarfin son maç olarak 71-90 M görünür (Türkçe ad: "Fenerbahçe Tarfin")
  assert.equal(w.basketbol.results[0].score, '71-90');
  assert.equal(w.basketbol.results[0].res, 'M');
  assert.equal(w.basketbol.results[0].rival, 'Fenerbahçe Tarfin');
  // Sıra canlı veriyle değişebilir (ör. araya Türkiye Kupası maçı girer); Göztepe listede Türkçe adıyla bulunmalı.
  assert.ok((w.futbol.next || []).some(x => x.rival === 'Göztepe'), 'widget.json futbol.next içinde Göztepe Türkçe adıyla olmalı');

  // Basketbol kayıtları: EuroLeague 6G-13M, toplam 14G-17M, basketbol summary içinde futbol pts olmamalı
  assert.equal(b.matches.length, 31);
  assert.equal(b.summary.g, 14);
  assert.equal(b.summary.l, 17);
  assert.equal(b.summary.byComp.EuroLeague.g, 6);
  assert.equal(b.summary.byComp.EuroLeague.l, 13);
  assert.equal('pts' in b.summary.byComp.EuroLeague, false, 'Basketbol EuroLeague özetinde futbol puanı (pts) olmamalı');
  assert.equal('pts' in b.summary.byComp.BSL, false, 'Basketbol BSL özetinde futbol puanı (pts) olmamalı');
  const elTable = b.standings.find(t => /euroleague/i.test(t.name));
  const bjkRow = elTable.rows.find(r => /be[sş]ikta[sş]/i.test(r.team));
  assert.equal(bjkRow.p, 19);
  assert.equal(bjkRow.w, 6);
  assert.equal(bjkRow.l, 13);

  // EuroLeague Fenerbahçe Tarfin maçında çeyrek skorları ve oyuncu kutu skoru tamamlanmış olmalı
  const fbMatch = b.matches.find(m => m.date === '2026-12-22');
  assert.ok(fbMatch.quarters && fbMatch.quarters.home.length === 4);
  assert.equal(fbMatch.status, 'detay tamam');
  assert.ok(b.players.some(p => (p.games || []).some(g => +g['S.N.'] === +fbMatch.no)), 'Fenerbahçe maçının oyuncu kutu skoru olmalı');

  // Aralık Körfez maçı tek tarih/saatle (2026-12-26T18:00:00+03:00 = 27 Ara 00:00 KST) yer alır
  const korfezDec = (b.unified || []).filter(m => /k[oö]rfez/i.test(m.rival) && m.date.startsWith('2026-12'));
  assert.equal(korfezDec.length, 1);
  assert.equal(korfezDec[0].hasTime, true);
  assert.equal(korfezDec[0].kstDate, '2026-12-27');

  // Futbol: 28 maç (çift kayıt yok), 61/61 BJK golü ve Gaziantep golcüleri kadrodaki asıl adlarla eşleşmiş
  assert.equal(f.matches.length, 28);
  const sumAtilan = f.matches.reduce((s, m) => s + (+m['Atılan'] || 0), 0);
  const bjkGoals = f.goals.filter(g => g.bjk).length;
  assert.equal(sumAtilan, 61);
  assert.equal(bjkGoals, 61);
  const gazGoals = f.goals.filter(g => g.match === 27 && g.bjk).map(g => g.scorer);
  assert.deepEqual(gazGoals, ['Hyeon-gyu Oh', 'Hyeon-gyu Oh', 'Dušan Vlahović']);
});

test('ENGEL 1 Test 1: 28 Aralıkta Körfez (BSL, apiId yok) skoru yokken Bayern maçı biter — skor yayınlanır, akış yeşil kalır', async () => {
  const { evaluateStaleAlert } = await import('./check-stale-alert.mjs');
  const { emptySyncState } = await import('./sync-state.mjs');

  // 28 Aralık 16:00 UTC: Körfez maçı (26 Ara 18:00+03:00 = 26 Ara 15:00Z) üzerinden 49 saat geçmiş ama BSL (apiId=null)
  const atDec28 = mergeMatches({
    sport: 'basketbol',
    season: '2026-27',
    bslUpcoming: [
      { date: '2026-12-26T18:00:00+03:00', week: '13. Hafta', home: 'Beşiktaş', away: 'Bioteknokent Körfez', venue: 'Turkcell BGM', source: 'drive-excel' },
    ],
    apiFixtures: [
      { id: 'el198', date: '2026-12-30T19:00:00Z', status: 'NS', league: { id: 'E', name: 'EuroLeague', round: '20. tur' }, home: { id: 'MUN', name: 'FC Bayern Munich' }, away: { id: 'BES', name: 'Besiktas' }, hs: null, as: null },
    ],
    bjkTeamId: 'BES',
    apiSource: 'EuroLeague',
    nowIso: '2026-12-28T16:00:00Z',
  });
  const korfez = atDec28.unified.find(m => /k[oö]rfez/i.test(m.rival));
  assert.equal(korfez.manual, true);
  assert.equal(korfez.statusNote, 'sonuç bekleniyor · elle güncellenir');
  assert.equal(korfez.criticalStale, false);
  assert.equal(atDec28.staleness.staleOver24h.length, 0, 'Otomatik kaynağı olmayan BSL maçı staleOver24h içine girmemeli');

  // 30 Aralık 21:30 UTC: Körfez hâlâ skorsuz ama Bayern maçı 82-89 biter
  const atDec30 = mergeMatches({
    sport: 'basketbol',
    season: '2026-27',
    bslUpcoming: [
      { date: '2026-12-26T18:00:00+03:00', week: '13. Hafta', home: 'Beşiktaş', away: 'Bioteknokent Körfez', venue: 'Turkcell BGM', source: 'drive-excel' },
    ],
    apiFixtures: [
      { id: 'el198', date: '2026-12-30T19:00:00Z', status: 'FT', league: { id: 'E', name: 'EuroLeague', round: '20. tur' }, home: { id: 'MUN', name: 'FC Bayern Munich' }, away: { id: 'BES', name: 'Besiktas' }, hs: 82, as: 89 },
    ],
    bjkTeamId: 'BES',
    apiSource: 'EuroLeague',
    nowIso: '2026-12-30T21:30:00Z',
  });
  const projected = projectSeasonMatches('basketbol', atDec30.rawMerged);
  assert.equal(projected.length, 1);
  assert.equal(projected[0].rival, 'Bayern Münih');
  assert.equal(projected[0].pts, 89);
  assert.equal(projected[0].opp, 82);
  assert.equal(projected[0].res, 'G');
  assert.equal(atDec30.staleness.staleOver24h.length, 0);

  // Bayatlık uyarısı (check-stale-alert) BSL yüzünden kırmızıya dönmez (shouldFail=false)
  const alertRes = evaluateStaleAlert({
    index: { stale: { over4h: atDec30.staleness.staleOver4h, over24h: atDec30.staleness.staleOver24h } },
    state: emptySyncState(Date.parse('2026-12-30T21:30:00Z')),
    nowMs: Date.parse('2026-12-30T21:30:00Z'),
  });
  assert.equal(alertRes.shouldFail, false, 'BSL maçı akışı kırmızı yapmamalı');

  // Otomatik kaynaklı 24sa+ bayat maçta kırmızı uyarı günde en fazla 1 kez verilir
  const stateAuto = emptySyncState(Date.parse('2026-12-31T22:00:00Z'));
  const fakeAutoStale = { stale: { over24h: [{ sport: 'basketbol', apiId: 'el198', autoSource: true, manual: false, rival: 'Bayern Münih', staleHours: 27 }] } };
  assert.equal(evaluateStaleAlert({ index: fakeAutoStale, state: stateAuto, nowMs: Date.parse('2026-12-31T22:00:00Z') }).shouldFail, true);
  assert.equal(evaluateStaleAlert({ index: fakeAutoStale, state: stateAuto, nowMs: Date.parse('2026-12-31T22:15:00Z') }).shouldFail, false, 'Aynı gün 2. kez kırmızı olmamalı');
});

test('ENGEL 2 Test 2: Veri değişmeden art arda dört 15 dk çalışma — ağır iş yalnız 1 kez yapılır, BSL fikstür tetiklemez, istek sayacı gün boyu birikir', async () => {
  const { loadSyncState, saveSyncState, markRunStart, markRunComplete } = await import('./sync-state.mjs');
  const tmpState = path.join('/tmp', `bjk-sync-test-${Date.now()}.json`);
  try {
    const t0 = Date.parse('2026-12-28T07:07:00Z');
    const staleBslOnly = {
      bsl: { upcoming: [{ date: '2026-12-26T18:00:00+03:00', week: '13. Hafta', home: 'Beşiktaş', away: 'Bioteknokent Körfez', source: 'drive-excel' }] },
    };
    const oldIndex = { updated: '2026-12-26T00:00:00Z', fullChecked: '2026-12-26T00:00:00Z' }; // veri değişmediği için index eski kalır

    const modes = [];
    for (let i = 0; i < 4; i++) {
      const nowMs = t0 + i * 15 * 60e3;
      const st = loadSyncState(tmpState, nowMs);
      const w = evaluateWork({
        nowMs,
        ligB: staleBslOnly,
        apiF: { checked: '2026-12-26T00:00:00Z', team: 1895, source: 'ESPN', teamFixtures: [] },
        apiB: { checked: '2026-12-26T00:00:00Z', team: 'BES', source: 'EuroLeague', teamFixtures: [] },
        index: oldIndex,
        syncState: st,
      });
      modes.push(w.mode);
      if (w.hasWork) {
        markRunStart(st, w.mode, new Date(nowMs).toISOString());
        FREE.loadRequestReport(st.requests, { espn: 20 }, nowMs);
        await FREE.fetchWithBackoff('https://site.api.espn.com/mock', { fetchFn: async () => ({ ok: true, status: 200 }), sleepFn: async () => {} });
        st.requests = FREE.getRequestReport();
        markRunComplete(st, w.mode, new Date(nowMs).toISOString());
        saveSyncState(st, tmpState);
      }
    }
    assert.deepEqual(modes, ['daily', 'none', 'none', 'none'], 'Dört ardışık çalışmada ağır iş yalnız 1 kez yapılmalı');

    // Aynı gün sonraki çalışmada istek sayacı sıfırlanmadan devam eder
    const reloaded = loadSyncState(tmpState, t0 + 60 * 60e3);
    FREE.loadRequestReport(reloaded.requests, { espn: 20 }, t0 + 60 * 60e3);
    assert.equal(FREE.getRequestReport().counts.espn, 1, 'Günlük istek sayacı aynı günde sıfırlanmamalı');
  } finally {
    try { fs.unlinkSync(tmpState); } catch { }
  }
});

test('ENGEL 3 Test 3: ESPNden gelen beş aksanlı ve ters sıralı ad kadrodaki kişiye eşlenir; bilinmeyen ad kontrol gerekli olur', async () => {
  const { matchSquadPlayer } = await import('./birlestir.mjs');
  const f = readJson('futbol-2026-27.json');
  const cases = [
    ['Oh Hyeon-Gyu', 'Hyeon-gyu Oh'],
    ['Dusan Vlahovic', 'Dušan Vlahović'],
    ['Vaclav Cerny', 'Václav Černý'],
    ['Orkun Kokcu', 'Orkun Kökçü'],
    ['Ridvan Yilmaz', 'Rıdvan Yılmaz'],
    ['Ilhan Fakili', 'İlhan Fakılı'],
    ['Umit Akdag', 'Ümit Akdağ'],
  ];
  for (const [espnName, expected] of cases) {
    const res = matchSquadPlayer(espnName, f.players);
    assert.equal(res.matched, true, `${espnName} kadroya eşlenmeli`);
    assert.equal(res.name, expected, `${espnName} → ${expected}`);
  }
  const unknown = matchSquadPlayer('Bilinmeyen Deneme Oyuncusu', f.players);
  assert.equal(unknown.matched, false, 'Kadroda olmayan ad matched=false dönmeli (kontrol gerekli)');
});

test('ENGEL 2 Test 4: Yarıda kesilen çalışma sonraki çalışmada kaldığı yerden sürer', async () => {
  const { loadSyncState, saveSyncState, markRunStart, markStepDone, markRunComplete } = await import('./sync-state.mjs');
  const tmpState = path.join('/tmp', `bjk-resume-test-${Date.now()}.json`);
  try {
    const t0 = Date.parse('2026-12-28T07:07:00Z');
    const st = loadSyncState(tmpState, t0);
    markRunStart(st, 'daily', new Date(t0).toISOString());
    markStepDone(st, 'excel');
    markStepDone(st, 'api-futbol');
    saveSyncState(st, tmpState); // markRunComplete çağrılmadan yarıda kesildi!

    // 15 dakika sonra yeni çalışma: inProgress görünür, kaldığı yerden devam eder ve excel adımını atlar
    const t1 = t0 + 15 * 60e3;
    const stNext = loadSyncState(tmpState, t1);
    const wResume = evaluateWork({
      nowMs: t1,
      apiF: { checked: '2026-12-28T07:07:00Z', team: 1895, source: 'ESPN', teamFixtures: [] },
      apiB: { checked: '2026-12-28T07:07:00Z', team: 'BES', source: 'EuroLeague', teamFixtures: [] },
      index: { fullChecked: '2026-12-28T06:00:00Z' },
      syncState: stNext,
    });
    assert.equal(wResume.hasWork, true);
    assert.equal(wResume.resuming, true);
    assert.equal(wResume.mode, 'daily');
    assert.equal(wResume.needsExcel, false, 'Excel adımı zaten tamamlandığı için tekrar indirilmemeli');
    assert.deepEqual(wResume.completedSteps, ['excel', 'api-futbol']);

    // Kalan adımlar bitince markRunComplete çalışır ve sonraki denetim hasWork=false döner
    markRunComplete(stNext, 'daily', new Date(t1).toISOString());
    saveSyncState(stNext, tmpState);
    const t2 = t1 + 15 * 60e3;
    const wAfter = evaluateWork({
      nowMs: t2,
      apiF: { checked: '2026-12-28T07:07:00Z', team: 1895, source: 'ESPN', teamFixtures: [] },
      apiB: { checked: '2026-12-28T07:07:00Z', team: 'BES', source: 'EuroLeague', teamFixtures: [] },
      index: { fullChecked: '2026-12-27T00:00:00Z' },
      syncState: loadSyncState(tmpState, t2),
    });
    assert.equal(wAfter.hasWork, false);
    assert.equal(wAfter.resuming, false);
  } finally {
    try { fs.unlinkSync(tmpState); } catch { }
  }
});

