// bjk-spor — S1 (ENGEL 1 & 2): Çalışma durumu ve günlük istek sayacı yöneticisi.
// Git commit üretmeden Actions cache (veya yerel .bjk-sync-state.json) üzerinden:
//  - Son denetim saatlerini (lastDailyCompletedAt, lastFixturesCompletedAt, lastMatchPollAt) saklar.
//  - Gerçek günlük kaynak istek tavanını gün boyu (UTC günü değişene dek) sürdürür.
//  - Yarım kalan çalışmayı (inProgress.completedSteps) kaydeder; sonraki çalışma kaldığı yerden devam eder.
//  - Otomatik kaynaklı 24sa+ bayat maç kırmızı uyarısının günde en fazla 1 kez verilmesini sağlar (lastStaleAlertDate).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_STATE_PATH = path.join(ROOT, '.bjk-sync-state.json');

export function emptySyncState(nowMs = Date.now()) {
  const today = new Date(nowMs).toISOString().slice(0, 10);
  return {
    schema: 1,
    date: today,
    lastDailyCompletedAt: null,
    lastFixturesCompletedAt: null,
    lastMatchPollAt: null,
    lastStaleAlertDate: null,
    inProgress: null,
    requests: {
      date: today,
      counts: { espn: 0, euroleague: 0, drive: 0, tff: 0, other: 0 },
      retries: { espn: 0, euroleague: 0, drive: 0, tff: 0, other: 0 },
      capped: { espn: 0, euroleague: 0, drive: 0, tff: 0, other: 0 },
    },
  };
}

export function loadSyncState(statePath = DEFAULT_STATE_PATH, nowMs = Date.now()) {
  const today = new Date(nowMs).toISOString().slice(0, 10);
  const base = emptySyncState(nowMs);
  if (!statePath || !fs.existsSync(statePath)) return base;
  try {
    const raw = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    if (!raw || typeof raw !== 'object') return base;
    const state = {
      ...base,
      ...raw,
      date: today,
    };
    // Günlük istek sayacı yalnız UTC günü değiştiğinde sıfırlanır (aynı günde birikir)
    if (raw.requests && raw.requests.date === today) {
      state.requests = {
        date: today,
        counts: { ...base.requests.counts, ...(raw.requests.counts || {}) },
        retries: { ...base.requests.retries, ...(raw.requests.retries || {}) },
        capped: { ...base.requests.capped, ...(raw.requests.capped || {}) },
      };
    } else {
      state.requests = base.requests;
    }
    // 2 saatten eski yarım kalmış oturum bayatlamıştır; temizle
    if (state.inProgress && state.inProgress.startedAt) {
      const ageMs = nowMs - Date.parse(state.inProgress.startedAt);
      if (!Number.isFinite(ageMs) || ageMs > 2 * 3600e3 || ageMs < 0) {
        state.inProgress = null;
      }
    }
    return state;
  } catch {
    return base;
  }
}

export function saveSyncState(state, statePath = DEFAULT_STATE_PATH) {
  if (!statePath || !state) return false;
  try {
    const tmp = `${statePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
    fs.renameSync(tmp, statePath);
    return true;
  } catch {
    return false;
  }
}

export function markRunStart(state, mode, nowIso = new Date().toISOString()) {
  const prev = state.inProgress && state.inProgress.mode === mode ? state.inProgress : null;
  state.inProgress = {
    mode,
    startedAt: (prev && prev.startedAt) || nowIso,
    completedSteps: Array.isArray(prev && prev.completedSteps) ? [...new Set(prev.completedSteps)] : [],
  };
  return state.inProgress;
}

export function markStepDone(state, stepName) {
  if (!state.inProgress) return;
  if (!state.inProgress.completedSteps.includes(stepName)) {
    state.inProgress.completedSteps.push(stepName);
  }
}

export function markRunComplete(state, mode, nowIso = new Date().toISOString()) {
  if (mode === 'daily') {
    state.lastDailyCompletedAt = nowIso;
    state.lastFixturesCompletedAt = nowIso;
  } else if (mode === 'fixtures') {
    state.lastFixturesCompletedAt = nowIso;
  } else if (mode === 'match-poll') {
    state.lastMatchPollAt = nowIso;
  }
  state.inProgress = null;
}
