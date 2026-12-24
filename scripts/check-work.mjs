#!/usr/bin/env node
// bjk-spor — S1 (ENGEL 1 & 2): Hızlı "iş var mı" ön denetim betiği (sıfır dış paket, <1 sn).
// Saatin 7, 22, 37 ve 52. dakikalarında çalışan akışın ilk adımıdır.
// Kurallar:
//  - Son denetim saatleri Actions cache / .bjk-sync-state.json üzerinden okunur (veri değişmese de tekrar ağır iş yapılmaz).
//  - Maç başlangıcından 100 dk sonra başlayıp 6 saat boyunca yalnız otomatik kaynaklı (apiId) hedef maç sorgulanır.
//  - Fikstür günde iki kez (~12 sa); kadro, lig ve Drive Excel günde bir kez (~24 sa) yenilenir.
//  - Otomatik kaynağı olmayan maçlar (ör. BSL / Körfez) ne fikstür işini tetikler ne de akışı kırmızı yapar.
//  - Önceki çalışma yarım kaldıysa (inProgress) sonraki çalışma kaldığı yerden devam eder.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mergeMatches, parseTimestampMs } from './birlestir.mjs';
import { DEFAULT_STATE_PATH, loadSyncState } from './sync-state.mjs';
import { bjkFiksturu, kupaHedefleri } from './tff-kupa.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'docs', 'data');

function readJSON(name) {
  try {
    return JSON.parse(fs.readFileSync(path.join(DATA, name), 'utf8'));
  } catch {
    return null;
  }
}

export function evaluateWork({
  nowMs = Date.now(),
  futbol = null,
  basketbol = null,
  apiF = null,
  apiB = null,
  ligB = null,
  kupa = null,
  index = null,
  syncState = null,
  forceFull = false,
} = {}) {
  const nowIso = new Date(nowMs).toISOString();
  const targetMatches = [];
  const autoStaleOver4h = [];
  const manualStaleOver4h = [];
  const staleOver24h = [];

  for (const [sport, seasonDoc, apiDoc] of [
    ['futbol', futbol, apiF],
    ['basketbol', basketbol, apiB],
  ]) {
    if (!seasonDoc && !apiDoc) continue;
    const { unified, staleness } = mergeMatches({
      sport,
      season: (seasonDoc && seasonDoc.season) || '2026-27',
      excelMatches: (seasonDoc && seasonDoc.matches) || [],
      excelFixtures: (seasonDoc && seasonDoc.fixtures) || [],
      apiFixtures: [...((apiDoc && apiDoc.teamFixtures) || []), ...(sport === 'futbol' ? bjkFiksturu(kupa) : [])],
      bjkTeamId: apiDoc && apiDoc.team,
      apiSource: apiDoc && apiDoc.source,
      apiChecked: apiDoc && apiDoc.checked,
      bslUpcoming: sport === 'basketbol' ? (ligB && ligB.bsl && ligB.bsl.upcoming) || [] : [],
      details: seasonDoc && seasonDoc.details,
      excelUpdated: seasonDoc && seasonDoc.updated,
      nowIso,
    });

    for (const m of unified) {
      if (m.status === 'ertelendi' || m.status === 'detay tamam') continue;
      if (!m.apiId) continue; // Kaynağı olmayan (elle güncellenen) maçlar otomatik yoklamaya girmez
      if (!m.hasTime && !m.dateTime) continue;
      const kickMs = parseTimestampMs(m.dateTime || m.date);
      if (!kickMs) continue;
      // A3: Maç başlangıcından 100 dakika sonra başlayıp 6 saat boyunca (100 dk .. 460 dk)
      const elapsedMin = (nowMs - kickMs) / 60000;
      if (elapsedMin >= 100 && elapsedMin <= 460) {
        targetMatches.push({ sport, apiId: m.apiId, id: m.id, rival: m.rival, dateTime: m.dateTime, status: m.status });
      }
      // Maç skoru yeni geldi ama detayı henüz tamamlanmamış (son 12 saat içinde bitmiş)
      if (m.status === 'skor geldi' && elapsedMin >= 0 && elapsedMin <= 720) {
        if (!targetMatches.some(t => t.apiId === m.apiId)) {
          targetMatches.push({ sport, apiId: m.apiId, id: m.id, rival: m.rival, dateTime: m.dateTime, status: m.status });
        }
      }
    }

    for (const s of staleness.autoStaleOver4h) autoStaleOver4h.push({ sport, id: s.id, apiId: s.apiId, rival: s.rival, dateTime: s.dateTime, staleHours: s.staleHours });
    for (const s of staleness.manualStaleOver4h) manualStaleOver4h.push({ sport, id: s.id, rival: s.rival, dateTime: s.dateTime, staleHours: s.staleHours });
    for (const s of staleness.staleOver24h) staleOver24h.push({ sport, id: s.id, apiId: s.apiId, rival: s.rival, dateTime: s.dateTime, staleHours: s.staleHours });
  }

  // Son denetim saatleri: syncState (Actions cache / .bjk-sync-state.json) + JSON dosyalarının en yenisi
  const jsonApiMs = Math.min(
    Date.parse((apiF && apiF.checked) || (index && index.api && index.api.futbol && index.api.futbol.checked) || 0) || 0,
    Date.parse((apiB && apiB.checked) || (index && index.api && index.api.basketbol && index.api.basketbol.checked) || 0) || 0,
  );
  const stateFixMs = Date.parse((syncState && syncState.lastFixturesCompletedAt) || 0) || 0;
  const lastApiMs = Math.max(jsonApiMs, stateFixMs);

  const jsonDailyMs = Date.parse((index && (index.fullChecked || index.checked || index.updated)) || 0) || 0;
  const stateDailyMs = Date.parse((syncState && syncState.lastDailyCompletedAt) || 0) || 0;
  const lastDailyMs = Math.max(jsonDailyMs, stateDailyMs);

  const ageApiH = lastApiMs ? (nowMs - lastApiMs) / 3600e3 : 999;
  const ageDailyH = lastDailyMs ? (nowMs - lastDailyMs) / 3600e3 : 999;

  // Yarım kalan çalışma varsa (inProgress) kaldığı yerden devam et
  const interrupted = syncState && syncState.inProgress && syncState.inProgress.mode ? syncState.inProgress : null;
  const resuming = Boolean(interrupted);

  const needsDaily = forceFull || (interrupted && interrupted.mode === 'daily') || ageDailyH >= 23;
  // ENGEL 2: Yalnız otomatik kaynağı olan (apiId) bayat maç fikstür yenilemesini tetikler; BSL tetiklemez!
  const needsFixtures = needsDaily || (interrupted && interrupted.mode === 'fixtures') || ageApiH >= 11.5 || autoStaleOver4h.some(s => !/^t\d+$/.test(String(s.apiId))); // kupa (TFF) maçı ESPN fikstürünü tetiklemez
  // Türkiye Kupası: herhangi bir takımın skoru beklenen maçı varsa TFF listesi yoklanır (tek istek)
  const kupaBekleyen = kupaHedefleri(kupa, nowMs);
  const needsMatchPoll = targetMatches.length > 0 || kupaBekleyen.length > 0 || (interrupted && interrupted.mode === 'match-poll');

  let mode = 'none';
  if (needsDaily) mode = 'daily';
  else if (needsMatchPoll) mode = 'match-poll';
  else if (needsFixtures) mode = 'fixtures';

  const hasWork = mode !== 'none';
  const completedSteps = resuming && interrupted && Array.isArray(interrupted.completedSteps) ? interrupted.completedSteps : [];
  const needsExcel = mode === 'daily' && !completedSteps.includes('excel');

  return {
    hasWork,
    mode,
    needsExcel,
    resuming,
    completedSteps,
    targetMatches,
    kupaBekleyen: kupaBekleyen.length,
    staleOver4h: [...autoStaleOver4h, ...manualStaleOver4h],
    autoStaleOver4h,
    manualStaleOver4h,
    staleOver24h,
    staleCritical: staleOver24h.length > 0,
    ageApiH: Math.round(ageApiH * 10) / 10,
    ageDailyH: Math.round(ageDailyH * 10) / 10,
  };
}

// CLI çalıştırması
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const forceFull = process.argv.includes('--force') || process.env.GITHUB_EVENT_NAME === 'workflow_dispatch';
  const ghOutput = process.argv.includes('--github-output') ? process.env.GITHUB_OUTPUT : null;
  const stateIdx = process.argv.indexOf('--state');
  const statePath = stateIdx >= 0 && process.argv[stateIdx + 1]
    ? path.resolve(process.argv[stateIdx + 1])
    : (process.env.SYNC_STATE_FILE ? path.resolve(process.env.SYNC_STATE_FILE) : DEFAULT_STATE_PATH);
  const syncState = loadSyncState(statePath);

  const res = evaluateWork({
    futbol: readJSON('futbol-2026-27.json'),
    basketbol: readJSON('basketbol-2026-27.json'),
    apiF: readJSON('api-futbol.json'),
    apiB: readJSON('api-basketbol.json'),
    ligB: readJSON('lig-basketbol.json'),
    kupa: readJSON('kupa-futbol.json'),
    index: readJSON('index.json'),
    syncState,
    forceFull,
  });

  console.log(`[check-work] hasWork=${res.hasWork} mode=${res.mode} resuming=${res.resuming} needsExcel=${res.needsExcel} targets=${res.targetMatches.length} kupa=${res.kupaBekleyen} autoStale4h=${res.autoStaleOver4h.length} manualStale4h=${res.manualStaleOver4h.length} stale24h=${res.staleOver24h.length} (api=${res.ageApiH}sa, daily=${res.ageDailyH}sa)`);
  if (res.targetMatches.length) {
    console.log('[check-work] hedef maçlar:', res.targetMatches.map(t => `${t.sport}:${t.apiId}(${t.rival})`).join(', '));
  }
  if (res.autoStaleOver4h.length) {
    console.log('[check-work] 4+ saat skorsuz otomatik maçlar:', res.autoStaleOver4h.map(s => `${s.sport}:${s.rival}(${s.staleHours}sa)`).join(', '));
  }
  if (res.manualStaleOver4h.length) {
    console.log('[check-work] elle güncellenen bekleyen maçlar (akışı durdurmaz):', res.manualStaleOver4h.map(s => `${s.sport}:${s.rival}(${s.staleHours}sa)`).join(', '));
  }

  if (ghOutput) {
    const lines = [
      `has_work=${res.hasWork}`,
      `mode=${res.mode}`,
      `resuming=${res.resuming}`,
      `needs_excel=${res.needsExcel}`,
      `target_matches=${res.targetMatches.map(t => `${t.sport}:${t.apiId}`).join(',')}`,
      `stale_critical=${res.staleCritical}`,
    ];
    fs.appendFileSync(ghOutput, lines.join('\n') + '\n');
  }
}
