#!/usr/bin/env node
// bjk-spor veri doğrulama betiği — günlük güncelleme sonrası çalışır.
// Amaç: yeni üretilen JSON'ların geçerli, dolu ve makul olduğunu doğrulamak;
// bir kaynak boş/bozuk döndüyse (ör. API hatası) hiçbir şeyin bozulmadığını teyit etmek.
// Kullanım: node scripts/verify-data.mjs   (hata yoksa çıkış kodu 0)

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'docs', 'data');
const DOCS = path.join(ROOT, 'docs');

// Sezon başına "felaket eşiği" alt sınırları (2026-27: futbol 28 maç, basketbol 30 maç).
// Bir kaynak boş dönerse veya yanlış okunursa bu sınırların altına düşer ve doğrulama durur.
const MIN = {
  futbolMatches: 20,
  basketbolMatches: 20,
  futbolPlayers: 12,
  basketbolPlayers: 10,
  apiFutbolFixtures: 20,
  apiBasketbolFixtures: 15,
  ligFutbolTeams: { sl: 16, uel: 30 },
  ligBasketbolStandings: { el: 16, bsl: 14 },
  widgetResults: 1,
  widgetTables: 1,
};

const errors = [];
const warnings = [];
const info = [];
const fail = msg => errors.push(msg);
const warn = msg => warnings.push(msg);

function loadJSON(name) {
  const p = path.join(DATA, name);
  if (!existsSync(p)) { fail(`eksik dosya: docs/data/${name}`); return null; }
  let raw;
  try { raw = readFileSync(p, 'utf8'); } catch (e) { fail(`${name} okunamadı: ${e.message}`); return null; }
  if (!raw || raw.trim().length < 2) { fail(`${name} boş`); return null; }
  try {
    const j = JSON.parse(raw);
    if (j === null || typeof j !== 'object') { fail(`${name} geçerli bir nesne değil`); return null; }
    return j;
  } catch (e) { fail(`${name} geçersiz JSON: ${e.message}`); return null; }
}

const isNum = v => typeof v === 'number' && Number.isFinite(v);
const isDateStr = v => typeof v === 'string' && !Number.isNaN(Date.parse(v));
const files = {};

// ---------- 1. Sezon dosyaları ----------
const futbol = loadJSON('futbol-2026-27.json'); files['futbol-2026-27.json'] = futbol;
if (futbol) {
  if (futbol.sport !== 'futbol') fail('futbol-2026-27.json: sport "futbol" değil');
  if (futbol.season !== '2026-27') fail(`futbol-2026-27.json: sezon ${futbol.season}`);
  if (!Array.isArray(futbol.matches) || futbol.matches.length < MIN.futbolMatches) fail(`futbol-2026-27.json: maç sayısı çok düşük (${futbol.matches && futbol.matches.length})`);
  else info.push(`futbol maç: ${futbol.matches.length}`);
  if (!Array.isArray(futbol.players) || futbol.players.length < MIN.futbolPlayers) fail(`futbol-2026-27.json: oyuncu sayısı çok düşük (${futbol.players && futbol.players.length})`);
  if (!Array.isArray(futbol.standings) || !futbol.standings.length) fail('futbol-2026-27.json: puan durumu yok');
  if (!isDateStr(futbol.updated)) fail('futbol-2026-27.json: updated tarihi geçersiz');
  for (const m of futbol.matches.slice(0, 100)) {
    if (!m.date || !m.Rakip || m.Atılan == null || m.Yenilen == null) { fail('futbol-2026-27.json: eksik alanlı maç kaydı'); break; }
  }
  if (!futbol.details || Object.keys(futbol.details).length < Math.min(5, futbol.matches.length)) warn('futbol-2026-27.json: maç detayı az');
}

const basketbol = loadJSON('basketbol-2026-27.json'); files['basketbol-2026-27.json'] = basketbol;
if (basketbol) {
  if (basketbol.sport !== 'basketbol') fail('basketbol-2026-27.json: sport "basketbol" değil');
  if (basketbol.season !== '2026-27') fail(`basketbol-2026-27.json: sezon ${basketbol.season}`);
  if (!Array.isArray(basketbol.matches) || basketbol.matches.length < MIN.basketbolMatches) fail(`basketbol-2026-27.json: maç sayısı çok düşük (${basketbol.matches && basketbol.matches.length})`);
  else info.push(`basketbol maç: ${basketbol.matches.length}`);
  if (!Array.isArray(basketbol.players) || basketbol.players.length < MIN.basketbolPlayers) fail(`basketbol-2026-27.json: oyuncu sayısı çok düşük (${basketbol.players && basketbol.players.length})`);
  if (!Array.isArray(basketbol.standings) || !basketbol.standings.length) fail('basketbol-2026-27.json: puan durumu yok');
  if (!isDateStr(basketbol.updated)) fail('basketbol-2026-27.json: updated tarihi geçersiz');
  for (const m of basketbol.matches.slice(0, 100)) {
    if (!m.date || !m.rival || m.pts == null || m.opp == null) { fail('basketbol-2026-27.json: eksik alanlı maç kaydı'); break; }
  }
}

// ---------- 2. Lig dosyaları ----------
const ligF = loadJSON('lig-futbol.json'); files['lig-futbol.json'] = ligF;
if (ligF) {
  for (const k of ['sl', 'uel']) {
    const L = ligF[k];
    if (!L || !Array.isArray(L.teams) || L.teams.length < MIN.ligFutbolTeams[k]) fail(`lig-futbol.json ${k}: takım sayısı çok düşük (${L && L.teams && L.teams.length})`);
    if (!L || !Array.isArray(L.leaders) || !L.leaders.length) fail(`lig-futbol.json ${k}: lider listeleri yok`);
    if (L && Array.isArray(L.teams)) info.push(`lig-futbol ${k}: ${L.teams.length} takım`);
  }
}
const ligB = loadJSON('lig-basketbol.json'); files['lig-basketbol.json'] = ligB;
if (ligB) {
  for (const k of ['el', 'bsl']) {
    const L = ligB[k];
    if (!L || !Array.isArray(L.standings) || L.standings.length < MIN.ligBasketbolStandings[k]) fail(`lig-basketbol.json ${k}: puan durumu çok düşük (${L && L.standings && L.standings.length})`);
    if (!L || !Array.isArray(L.players) || !L.players.length) fail(`lig-basketbol.json ${k}: oyuncu istatistiği yok`);
    if (L && Array.isArray(L.teamStats)) info.push(`lig-basketbol ${k}: ${L.standings ? L.standings.length : 0} takım, ${L.players.length} oyuncu`);
  }
}

// ---------- 3. Canlı API dosyaları ----------
const apiF = loadJSON('api-futbol.json'); files['api-futbol.json'] = apiF;
if (apiF) {
  if (!Array.isArray(apiF.teamFixtures) || apiF.teamFixtures.length < MIN.apiFutbolFixtures) fail(`api-futbol.json: fikstür çok düşük (${apiF.teamFixtures && apiF.teamFixtures.length})`);
  else info.push(`api-futbol fikstür: ${apiF.teamFixtures.length}`);
  if (!isDateStr(apiF.checked)) fail('api-futbol.json: checked tarihi geçersiz');
  if (apiF.error) warn(`api-futbol.json: ${apiF.error}`);
}
const apiB = loadJSON('api-basketbol.json'); files['api-basketbol.json'] = apiB;
if (apiB) {
  if (!Array.isArray(apiB.teamFixtures) || apiB.teamFixtures.length < MIN.apiBasketbolFixtures) fail(`api-basketbol.json: fikstür çok düşük (${apiB.teamFixtures && apiB.teamFixtures.length})`);
  else info.push(`api-basketbol fikstür: ${apiB.teamFixtures.length}`);
  if (!isDateStr(apiB.checked)) fail('api-basketbol.json: checked tarihi geçersiz');
  if (apiB.error) warn(`api-basketbol.json: ${apiB.error}`);
}

// ---------- 3b. Türkiye Kupası (TFF) ----------
if (existsSync(path.join(DATA, 'kupa-futbol.json'))) {
  const kupa = loadJSON('kupa-futbol.json'); files['kupa-futbol.json'] = kupa;
  if (kupa) {
    if (!Array.isArray(kupa.matches) || !kupa.matches.length) fail('kupa-futbol.json: maç listesi boş');
    else {
      const ids = new Set(kupa.matches.map(m => m.id));
      if (ids.size !== kupa.matches.length) fail('kupa-futbol.json: tekrar eden maç kimliği');
      const bozuk = kupa.matches.filter(m => !m.home || !m.away || !isDateStr(m.date) || (/^(FT|AET|PEN)$/.test(m.status) && (!Number.isInteger(m.hs) || !Number.isInteger(m.as))));
      if (bozuk.length) fail(`kupa-futbol.json: ${bozuk.length} bozuk maç kaydı (${bozuk[0].id})`);
      info.push(`Türkiye Kupası: ${kupa.matches.length} maç, ${kupa.matches.filter(m => m.full).length} tam detay`);
    }
    if (kupa.source !== 'TFF') fail('kupa-futbol.json: kaynak belirtilmemiş');
    if (kupa.error) warn(`kupa-futbol.json: ${kupa.error}`);
  }
}

// ---------- 4. Widget ----------
const widget = loadJSON('widget.json'); files['widget.json'] = widget;
if (widget) {
  for (const sp of ['futbol', 'basketbol']) {
    const b = widget[sp];
    if (!b) { fail(`widget.json: ${sp} bloğu yok`); continue; }
    if (!Array.isArray(b.results) || b.results.length < MIN.widgetResults) fail(`widget.json ${sp}: sonuç listesi boş`);
    if (!Array.isArray(b.tables) || b.tables.length < MIN.widgetTables) fail(`widget.json ${sp}: puan tablosu yok`);
    if (!Array.isArray(b.next)) warn(`widget.json ${sp}: sıradaki maç yok`);
  }
  if (!isDateStr(widget.updated)) fail('widget.json: updated geçersiz');
}

// ---------- 4a. EuroLeague rakip takım toplamları ----------
if (existsSync(path.join(DATA, 'el-rakip.json'))) {
  const er = loadJSON('el-rakip.json'); files['el-rakip.json'] = er;
  if (er) {
    const l = Object.entries(er.games || {});
    const bozuk = l.filter(([k, g]) => !/^el\d+$/.test(k) || !['reb', 'ast', 'p2m', 'p2a', 'p3m', 'p3a', 'ftm', 'fta', 'or', 'stl', 'to', 'blk', 'pir'].every(a => Number.isFinite(g && g[a])) || g.p2m > g.p2a || g.p3m > g.p3a || g.ftm > g.fta || g.or > g.reb);
    if (!l.length) fail('el-rakip.json: maç yok');
    if (bozuk.length) fail(`el-rakip.json: ${bozuk.length} bozuk kayıt (${bozuk[0][0]})`);
    info.push(`EuroLeague rakip toplamı: ${l.length} maç`);
  }
}

// ---------- 4b. TAMGA oyuncu/takım widget dosyası ----------
if (existsSync(path.join(DATA, 'widget-odak.json'))) {
  const odak = loadJSON('widget-odak.json'); files['widget-odak.json'] = odak;
  if (odak) {
    for (const k of ['f', 'b']) if (!odak[k] || !Array.isArray(odak[k].maclar) || !Array.isArray(odak[k].oyuncular)) fail(`widget-odak.json: ${k} bloğu eksik`);
    // Sezon başında dallardan biri boş olabilir; ikisi birden boşsa dosya bozuktur.
    if (!['f', 'b'].some(k => odak[k]?.maclar?.length)) fail('widget-odak.json: hiç maç yok');
    if (!isDateStr(odak.updated)) fail('widget-odak.json: updated geçersiz');
    const boyut = JSON.stringify(odak).length;
    if (boyut > 900000) fail(`widget-odak.json çok büyük (${boyut})`);
    info.push(`widget-odak: ${Math.round(boyut / 1024)} KB`);
  }
}

// ---------- 5. Index (senkronizasyon durumu) ----------
const index = loadJSON('index.json'); files['index.json'] = index;
if (index) {
  if (!isDateStr(index.updated)) fail('index.json: updated geçersiz');
  if (!Array.isArray(index.errors)) fail('index.json: errors bir dizi değil');
  else info.push(`index hata: ${index.errors.length}`);
  const sf = (index.seasons && index.seasons.futbol) || [];
  const sb = (index.seasons && index.seasons.basketbol) || [];
  if (!sf.length) fail('index.json: futbol sezonu kaydı yok');
  if (!sb.length) fail('index.json: basketbol sezonu kaydı yok');
  // index'teki maç sayıları dosyalardaki gerçek sayılarla aynı olmalı
  const checkSeason = (list, fileObj, label) => {
    if (!list.length || !fileObj) return;
    const cur = list.find(x => x.season === fileObj.season) || list[0];
    if (cur && fileObj.matches && cur.matches !== fileObj.matches.length) fail(`index.json: ${label} maç sayısı (${cur.matches}) dosyayla (${fileObj.matches.length}) uyuşmuyor`);
  };
  checkSeason(sf, futbol, 'futbol');
  checkSeason(sb, basketbol, 'basketbol');
  if (Array.isArray(index.sources) && index.sources.some(s => /^error/.test(s.status))) warn('index.json: bir kaynak hata verdi, önceki sağlam veri korundu');
  if (Array.isArray(index.leagues) && index.leagues.some(s => /^error/.test(s.status))) warn('index.json: bir lig kaynağı hata verdi, önceki sağlam veri korundu');
  if (index.api) {
    for (const sp of ['futbol', 'basketbol']) {
      const a = index.api[sp];
      if (a && a.error) warn(`index.json api.${sp}: ${a.error}`);
    }
  }
}

// ---------- 6. Yerel görsel referansları ----------
let refCount = 0;
const missing = new Set();
for (const name of readdirSync(DATA)) {
  if (!name.endsWith('.json')) continue;
  const raw = readFileSync(path.join(DATA, name), 'utf8');
  for (const m of raw.matchAll(/img\/[A-Za-z0-9_\/.-]+\.(?:png|webp|jpg|jpeg|svg)/g)) {
    refCount++;
    if (!existsSync(path.join(DOCS, m[0]))) missing.add(`${name} → ${m[0]}`);
  }
}
if (missing.size) fail(`eksik yerel görsel: ${missing.size} (${[...missing].slice(0, 5).join(', ')})`);
else info.push(`yerel görsel referansı: ${refCount} (tümü mevcut)`);

// ---------- 7. Gizlilik taraması (e-posta, anahtar, büyükelçilik verisi) ----------
const PRIVATE = [/\b[\w.+-]+@[\w-]+\.[a-z]{2,}\b/i, /keystore/i, /b[uü]y[uü]kel[cç]ilik/i, /embassy/i, /\bIBAN\b/i];
const scanDirs = ['docs/data', 'scripts', '.'];
const scanned = new Set();
for (const d of scanDirs) {
  const dir = path.join(ROOT, d);
  if (!existsSync(dir)) continue;
  for (const f of readdirSync(dir, { withFileTypes: true })) {
    if (!f.isFile()) continue;
    if (!/\.(json|js|mjs|html|css|md|yml|yaml)$/.test(f.name)) continue;
    const p = path.join(dir, f.name);
    if (scanned.has(p)) continue;
    scanned.add(p);
  }
}
for (const p of scanned) {
  if (path.basename(p) === 'verify-data.mjs') continue; // tarama kalıplarının kendisi burada tanımlı
  const txt = readFileSync(p, 'utf8');
  for (const re of PRIVATE) {
    if (re.test(txt)) fail(`gizlilik taraması: ${path.relative(ROOT, p)} içinde şüpheli içerik (${re})`);
  }
}

// ---------- 8. Matris / oyuncu-maç tutarlılık kontrolleri (uyarı odaklı) ----------
if (futbol && Array.isArray(futbol.matches) && futbol.details && typeof futbol.details === 'object') {
  const mDates = new Set(futbol.matches.map(m => m.date).filter(Boolean));
  const dKeys = new Set(Object.keys(futbol.details));
  const missingDetails = [...mDates].filter(d => !dKeys.has(d));
  if (missingDetails.length) warn(`futbol matris: ${missingDetails.length} maçta details kaydı eksik (${missingDetails.slice(0, 3).join(', ')})`);
  let badRatings = 0;
  for (const d of Object.values(futbol.details)) {
    for (const p of (d && Array.isArray(d.players) ? d.players : [])) {
      const rv = p && p.s ? p.s['Maç puanı (kaynağa göre)'] : null;
      if (rv != null && rv !== '' && (!Number.isFinite(+rv) || +rv < 0 || +rv > 10)) badRatings++;
    }
  }
  if (badRatings) warn(`futbol matris: ${badRatings} anormal oyuncu puanı (0–10 aralığı dışı)`);
  else info.push(`futbol matris: ${dKeys.size}/${mDates.size} maç detayı eşleşti`);
}
if (basketbol && Array.isArray(basketbol.matches) && Array.isArray(basketbol.players)) {
  const mNos = new Set(basketbol.matches.map(m => +m.no));
  let orphanGames = 0;
  let badPir = 0;
  for (const p of basketbol.players) {
    for (const g of (Array.isArray(p.games) ? p.games : [])) {
      if (!mNos.has(+g['S.N.'])) orphanGames++;
      const pir = g['PIR'];
      if (pir != null && pir !== '' && String(pir).toUpperCase() !== 'DNP' && (!Number.isFinite(+pir) || +pir < -30 || +pir > 80)) badPir++;
    }
  }
  if (orphanGames) warn(`basketbol matris: ${orphanGames} oyuncu maç kaydı matches listesiyle eşleşmiyor`);
  if (badPir) warn(`basketbol matris: ${badPir} anormal PIR değeri`);
  if (!orphanGames && !badPir) info.push(`basketbol matris: ${basketbol.players.length} oyuncu × ${mNos.size} maç tutarlı`);
}

// ---------- 9. A5 Bayatlık ve A1/ENGEL 3 kontrol gerekli denetimi (yayını engellemez; kırmızı uyarı check-stale-alert.mjs'de) ----------
if (index && index.stale) {
  const s4 = Array.isArray(index.stale.over4h) ? index.stale.over4h : [];
  const s24 = Array.isArray(index.stale.over24h) ? index.stale.over24h : [];
  if (s4.length) warn(`bayat maç (>4 saat skorsuz): ${s4.map(x => `${x.sport}:${x.rival}(${x.staleHours}sa${x.manual ? ', elle' : ''})`).join(', ')}`);
  if (s24.length) warn(`24+ saat skorsuz otomatik maç (ayrı uyarı adımında raporlanır): ${s24.map(x => `${x.sport}:${x.rival}`).join(', ')}`);
}
for (const [label, doc] of [['futbol', futbol], ['basketbol', basketbol]]) {
  if (!doc || !Array.isArray(doc.matches)) continue;
  const conflicts = doc.matches.filter(m => m && m.needsReview);
  if (conflicts.length) warn(`${label}: ${conflicts.length} maçta kaynak skor çelişkisi ("kontrol gerekli")`);
  if (Array.isArray(doc.reviewItems) && doc.reviewItems.length) {
    warn(`${label}: ${doc.reviewItems.length} eşleşmeyen oyuncu adı ("kontrol gerekli")`);
  }
}

// ---------- Sonuç ----------
if (info.length) console.log('bjk-spor veri özeti: ' + info.join(' · '));
for (const w of warnings) console.log('UYARI: ' + w);
if (errors.length) {
  for (const e of errors) console.error('HATA: ' + e);
  console.error(`\nDoğrulama BAŞARISIZ — ${errors.length} hata, ${warnings.length} uyarı.`);
  process.exit(1);
}
console.log(`Doğrulama OK — ${Object.keys(files).length} JSON dosyası geçerli, 0 hata, ${warnings.length} uyarı.`);

