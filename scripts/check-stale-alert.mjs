#!/usr/bin/env node
// bjk-spor — S1 (ENGEL 1): Ayrı ve en son adımda çalışan bayatlık uyarısı denetimi.
// Kurallar:
//  - Yalnız otomatik kaynağı olan (apiId !== null) ve 24+ saat skorsuz kalan BJK maçları kırmızı uyarı verir.
//  - Otomatik kaynağı olmayan maçlar (ör. BSL / Körfez) asla akışı kırmızı yapmaz.
//  - Kırmızı uyarı günde (UTC) en fazla 1 kez verilir (lastStaleAlertDate).
//  - Veri doğrulama, commit ve yayın adımlarından SONRA çalışır; veri yayınını asla engellemez.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_STATE_PATH, loadSyncState, saveSyncState } from './sync-state.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'docs', 'data');

export function evaluateStaleAlert({ index, state, nowMs = Date.now() }) {
  const todayUtc = new Date(nowMs).toISOString().slice(0, 10);
  const raw24 = (index && index.stale && Array.isArray(index.stale.over24h)) ? index.stale.over24h : [];
  // Yalnız otomatik kaynağı olan maçlar (manual=true veya autoSource=false olanlar hariç)
  const auto24 = raw24.filter(x => x && x.autoSource !== false && x.manual !== true && x.apiId != null);

  if (!auto24.length) {
    return { shouldFail: false, reason: 'none', matches: [] };
  }
  if (state && state.lastStaleAlertDate === todayUtc) {
    return { shouldFail: false, reason: 'already-alerted-today', matches: auto24 };
  }
  if (state) state.lastStaleAlertDate = todayUtc;
  return { shouldFail: true, reason: 'auto-stale-over-24h', matches: auto24 };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const stateArgIdx = process.argv.indexOf('--state');
  const statePath = stateArgIdx >= 0 && process.argv[stateArgIdx + 1]
    ? path.resolve(process.argv[stateArgIdx + 1])
    : (process.env.SYNC_STATE_FILE ? path.resolve(process.env.SYNC_STATE_FILE) : DEFAULT_STATE_PATH);
  let index = null;
  try {
    index = JSON.parse(fs.readFileSync(path.join(DATA, 'index.json'), 'utf8'));
  } catch {
    console.log('[stale-alert] index.json okunamadı; uyarı atlandı.');
    process.exit(0);
  }
  const state = loadSyncState(statePath);
  const res = evaluateStaleAlert({ index, state });
  if (res.shouldFail) {
    saveSyncState(state, statePath);
    console.error(`[stale-alert] KIRMIZI UYARI (günlük 1/1): 24+ saattir skoru gelmeyen otomatik kaynaklı maç(lar): ${res.matches.map(m => `${m.sport}:${m.rival}(${m.apiId},${m.staleHours}sa)`).join(', ')}`);
    process.exit(1);
  }
  if (res.reason === 'already-alerted-today') {
    console.log(`[stale-alert] Bilgi: 24+ saat bayat otomatik maç için bugünkü kırmızı uyarı zaten verildi (${state.lastStaleAlertDate}).`);
  } else {
    console.log('[stale-alert] OK — otomatik kaynaklı 24+ saat bayat maç yok.');
  }
}
