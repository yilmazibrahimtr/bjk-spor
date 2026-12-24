#!/usr/bin/env node
// bjk-spor — S1 (A3 & A5): Hızlı "iş var mı" ön denetim betiği (sıfır dış paket, <1 sn).
// Saatin 7, 22, 37 ve 52. dakikalarında çalışan akışın ilk adımıdır.
// Kurallar:
//  - Maç başlangıcından 100 dk sonra başlayıp 6 saat boyunca, maç bitmiş & detayı tam olana kadar yalnız o maç sorgulanır.
//  - Fikstür günde iki kez (~12 saatte bir); kadro, lig geneli ve Drive Excel günde bir kez (~24 saatte bir) yenilenir.
//  - Başlangıcından 24 saat geçmiş skorsuz BJK maçı varsa akış kırmızıya döner (stale_critical=true).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mergeMatches, parseTimestampMs } from './birlestir.mjs';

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
  index = null,
  forceFull = false,
} = {}) {
  const nowIso = new Date(nowMs).toISOString();
  const targetMatches = [];
  const staleOver4h = [];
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
      apiFixtures: (apiDoc && apiDoc.teamFixtures) || [],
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
      if (!m.hasTime && !m.dateTime) continue;
      const kickMs = parseTimestampMs(m.dateTime || m.date);
      if (!kickMs) continue;
      // A3: Maç başlangıcından 100 dakika sonra başlayıp 6 saat boyunca (100 dk .. 460 dk)
      const elapsedMin = (nowMs - kickMs) / 60000;
      if (elapsedMin >= 100 && elapsedMin <= 460) {
        if (m.apiId) {
          targetMatches.push({ sport, apiId: m.apiId, id: m.id, rival: m.rival, dateTime: m.dateTime, status: m.status });
        }
      }
      // Maç skoru yeni geldi ama detayı henüz tamamlanmamış (son 12 saat içinde bitmiş)
      if (m.status === 'skor geldi' && m.apiId && elapsedMin >= 0 && elapsedMin <= 720) {
        if (!targetMatches.some(t => t.apiId === m.apiId)) {
          targetMatches.push({ sport, apiId: m.apiId, id: m.id, rival: m.rival, dateTime: m.dateTime, status: m.status });
        }
      }
    }

    for (const s of staleness.staleOver4h) staleOver4h.push({ sport, id: s.id, rival: s.rival, dateTime: s.dateTime, staleHours: s.staleHours });
    for (const s of staleness.staleOver24h) staleOver24h.push({ sport, id: s.id, rival: s.rival, dateTime: s.dateTime, staleHours: s.staleHours });
  }

  // Son yenileme zamanları (checked öncelikli)
  const lastApiMs = Math.min(
    Date.parse((apiF && apiF.checked) || (index && index.api && index.api.futbol && index.api.futbol.checked) || 0) || 0,
    Date.parse((apiB && apiB.checked) || (index && index.api && index.api.basketbol && index.api.basketbol.checked) || 0) || 0,
  );
  const lastDailyMs = Date.parse((index && (index.fullChecked || index.checked || index.updated)) || 0) || 0;
  const ageApiH = lastApiMs ? (nowMs - lastApiMs) / 3600e3 : 999;
  const ageDailyH = lastDailyMs ? (nowMs - lastDailyMs) / 3600e3 : 999;

  const needsDaily = forceFull || ageDailyH >= 23;
  const needsFixtures = needsDaily || ageApiH >= 11.5 || staleOver4h.length > 0;
  const needsMatchPoll = targetMatches.length > 0;

  let mode = 'none';
  if (needsDaily) mode = 'daily';
  else if (needsMatchPoll) mode = 'match-poll';
  else if (needsFixtures) mode = 'fixtures';

  const hasWork = mode !== 'none' || staleOver24h.length > 0;
  const needsExcel = mode === 'daily';

  return {
    hasWork,
    mode,
    needsExcel,
    targetMatches,
    staleOver4h,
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
  const res = evaluateWork({
    futbol: readJSON('futbol-2026-27.json'),
    basketbol: readJSON('basketbol-2026-27.json'),
    apiF: readJSON('api-futbol.json'),
    apiB: readJSON('api-basketbol.json'),
    ligB: readJSON('lig-basketbol.json'),
    index: readJSON('index.json'),
    forceFull,
  });

  console.log(`[check-work] hasWork=${res.hasWork} mode=${res.mode} needsExcel=${res.needsExcel} targets=${res.targetMatches.length} stale4h=${res.staleOver4h.length} stale24h=${res.staleOver24h.length} (api=${res.ageApiH}sa, daily=${res.ageDailyH}sa)`);
  if (res.targetMatches.length) {
    console.log('[check-work] hedef maçlar:', res.targetMatches.map(t => `${t.sport}:${t.apiId}(${t.rival})`).join(', '));
  }
  if (res.staleOver4h.length) {
    console.log('[check-work] 4+ saat skorsuz maçlar:', res.staleOver4h.map(s => `${s.sport}:${s.rival}(${s.staleHours}sa)`).join(', '));
  }

  if (ghOutput) {
    const lines = [
      `has_work=${res.hasWork}`,
      `mode=${res.mode}`,
      `needs_excel=${res.needsExcel}`,
      `target_matches=${res.targetMatches.map(t => `${t.sport}:${t.apiId}`).join(',')}`,
      `stale_critical=${res.staleCritical}`,
    ];
    fs.appendFileSync(ghOutput, lines.join('\n') + '\n');
  }
}
