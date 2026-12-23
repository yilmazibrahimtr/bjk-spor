#!/usr/bin/env node
// BJK Spor — Çok Sekmeli OOXML .xlsx Dışa Aktarım Betiği (PR #12)
// Sıfır ek bağımlılık: mevcut `jszip` paketini kullanır; yalnızca docs/data/*.json okur.
// Kullanım:
//   node scripts/export-xlsx.mjs [--out BJK-Spor-Otomatik.xlsx]

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DOCS = path.join(ROOT, 'docs');
const DATA = path.join(DOCS, 'data');

let JSZip;
try {
  JSZip = require('jszip');
} catch {
  console.error('HATA: jszip paketi bulunamadı. Çalıştırın: npm install --no-save --no-package-lock jszip@3.10.1');
  process.exit(1);
}

// CLI argümanları (--out <path>)
function parseArgs(argv) {
  let outPath = path.join(ROOT, 'BJK-Spor-Otomatik.xlsx');
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--out' && argv[i + 1]) {
      outPath = path.resolve(process.cwd(), argv[++i]);
    } else if (a.startsWith('--out=')) {
      outPath = path.resolve(process.cwd(), a.slice(6));
    }
  }
  return { outPath };
}

const readJson = (name) => {
  const p = path.join(DATA, name);
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, 'utf8'));
};

const safeNum = (v) => {
  if (v == null || v === '' || typeof v === 'boolean') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const xmlEsc = (s) => String(s == null ? '' : s)
  .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&apos;');

const colLetter = (idx) => {
  let n = idx + 1;
  let out = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    out = String.fromCharCode(65 + r) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
};

// Hücre kurucular: style indeksleri styles.xml ile birebir eşleşir.
// 0=normal, 1=header, 2=int, 3=dec2, 4=pct1, 5=sumText, 6=banner, 7=sumInt, 8=sumDec2, 9=sumPct1
const cStr = (v, s = 0) => ({ t: 's', v: v == null ? '' : String(v), s });
const cNum = (v, s = 2) => {
  const n = safeNum(v);
  return n == null ? { t: 's', v: '', s } : { t: 'n', v: n, s };
};
const cPct = (v, s = 4) => {
  const n = safeNum(v);
  return n == null ? { t: 's', v: '', s } : { t: 'n', v: n, s };
};
const cF = (formula, s = 7) => ({ t: 'f', f: String(formula).replace(/^=/, ''), s });

function loadProAnaliz() {
  const ctx = { console, Math, Date, Number, String, Array, Object, Map, Set, RegExp, JSON, isNaN, isFinite };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(DOCS, 'player-names.js'), 'utf8'), ctx, { filename: 'player-names.js' });
  vm.runInContext(fs.readFileSync(path.join(DOCS, 'pro-analiz.js'), 'utf8'), ctx, { filename: 'pro-analiz.js' });
  return ctx.ProAnaliz;
}

// OOXML Sheet XML üretici (freeze panes + otomatik sütun genişliği + güvenli inlineStr + gerçek formül)
function buildSheetXml(rows, opts = {}) {
  const freezeRow = opts.freezeRow ?? 1;
  const maxCols = rows.reduce((m, r) => Math.max(m, r.length), 1);

  // Otomatik sütun genişlikleri
  const widths = Array(maxCols).fill(10);
  for (const row of rows) {
    for (let c = 0; c < row.length; c++) {
      const cell = row[c];
      if (!cell) continue;
      let len = 0;
      if (cell.t === 's') len = String(cell.v).length;
      else if (cell.t === 'n') len = String(Math.round(cell.v * 100) / 100).length + 2;
      else if (cell.t === 'f') len = 10;
      if (len + 3 > widths[c]) widths[c] = Math.min(44, Math.max(10, len + 3));
    }
  }
  const colsXml = `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w.toFixed(1)}" customWidth="1"/>`).join('')}</cols>`;

  const paneXml = freezeRow > 0
    ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${freezeRow}" topLeftCell="A${freezeRow + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
    : `<sheetViews><sheetView workbookViewId="0"/></sheetViews>`;

  const rowsXml = rows.map((row, ri) => {
    const rNum = ri + 1;
    const isHdr = freezeRow > 0 && rNum === freezeRow;
    const ht = isHdr ? ' ht="22" customHeight="1"' : '';
    const cellsXml = row.map((cell, ci) => {
      if (!cell) return '';
      const ref = `${colLetter(ci)}${rNum}`;
      const s = cell.s != null ? ` s="${cell.s}"` : '';
      if (cell.t === 'n') {
        return `<c r="${ref}"${s}><v>${cell.v}</v></c>`;
      }
      if (cell.t === 'f') {
        return `<c r="${ref}"${s}><f>${xmlEsc(cell.f)}</f></c>`;
      }
      return `<c r="${ref}" t="inlineStr"${s}><is><t xml:space="preserve">${xmlEsc(cell.v)}</t></is></c>`;
    }).join('');
    return `<row r="${rNum}"${ht}>${cellsXml}</row>`;
  }).join('');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
${paneXml}
<sheetFormatPr defaultRowHeight="16"/>
${colsXml}
<sheetData>${rowsXml}</sheetData>
</worksheet>`;
}

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="3">
    <numFmt numFmtId="164" formatCode="#,##0"/>
    <numFmt numFmtId="165" formatCode="#,##0.00"/>
    <numFmt numFmtId="166" formatCode="0.0%"/>
  </numFmts>
  <fonts count="4">
    <font><sz val="10"/><color rgb="FF111111"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FFD9BA6A"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FF111111"/><name val="Calibri"/></font>
    <font><b/><sz val="13"/><color rgb="FFD9BA6A"/><name val="Calibri"/></font>
  </fonts>
  <fills count="5">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF17191D"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFEAE4D7"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF0D0E10"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="3">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border><left/><right/><top/><bottom style="medium"><color rgb="FFC4A459"/></bottom><diagonal/></border>
    <border><left/><right/><top style="thin"><color rgb="FF17191D"/></top><bottom style="double"><color rgb="FF17191D"/></bottom><diagonal/></border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="10">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment vertical="center" wrapText="1"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
    <xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
    <xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
    <xf numFmtId="0" fontId="3" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment vertical="center"/></xf>
    <xf numFmtId="164" fontId="2" fillId="3" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
    <xf numFmtId="165" fontId="2" fillId="3" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
    <xf numFmtId="166" fontId="2" fillId="3" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>
  </cellXfs>
</styleSheet>`;

function buildWorkbook() {
  const futbol = readJson('futbol-2026-27.json') || {};
  const basketbol = readJson('basketbol-2026-27.json') || {};
  const apiF = readJson('api-futbol.json') || {};
  const apiB = readJson('api-basketbol.json') || {};
  const widget = readJson('widget.json') || {};
  const PA = loadProAnaliz();
  const D = { futbol, basketbol, apiF, apiB, widget };

  const fMatches = Array.isArray(futbol.matches) ? futbol.matches : [];
  const bMatches = Array.isArray(basketbol.matches) ? basketbol.matches : [];
  const fLast = fMatches.length + 1;
  const bLast = bMatches.length + 1;

  // --- Sekme 2: Futbol_Maclar ---
  const fRows = [[
    cStr('Tarih', 1), cStr('Organizasyon', 1), cStr('Rakip', 1), cStr('Saha', 1),
    cStr('Atılan', 1), cStr('Yenilen', 1), cStr('Averaj', 1), cStr('Sonuç', 1),
    cStr('İlk Gol', 1), cStr('Ort. Puan', 1),
  ]];
  fMatches.forEach((m, i) => {
    const r = i + 2;
    fRows.push([
      cStr(m.date || ''), cStr(m.Organizasyon || ''), cStr(m.Rakip || ''), cStr(m.Saha || ''),
      cNum(m.Atılan, 2), cNum(m.Yenilen, 2), cF(`E${r}-F${r}`, 2), cStr(m.Sonuç || ''),
      cStr(m['İlk gol'] || ''), cNum(m['Takım ort. puanı'], 3),
    ]);
  });
  if (fMatches.length) {
    fRows.push([
      cStr('TOPLAM / ORT.', 5), cStr('', 5), cF(`COUNTA(C2:C${fLast})`, 7), cStr('', 5),
      cF(`SUM(E2:E${fLast})`, 7), cF(`SUM(F2:F${fLast})`, 7), cF(`SUM(G2:G${fLast})`, 7),
      cF(`COUNTIF(H2:H${fLast},"G")`, 7), cStr('', 5), cF(`AVERAGE(J2:J${fLast})`, 8),
    ]);
  }

  // --- Sekme 3: Futbol_39_Metrik ---
  const fPlayers = PA.aggregateFootballPlayers(D).sort((a, b) => b.min - a.min);
  const f39Rows = [[
    cStr('Oyuncu', 1), cStr('Maç', 1), cStr('DK', 1), cStr('Gol', 1), cStr('Asist', 1),
    cStr('Pas %', 1), cStr('Uzun Pas %', 1), cStr('Orta %', 1),
    cStr('Zemin Müc. %', 1), cStr('Hava %', 1),
    cStr('Müdahale', 1), cStr('Pas Arası', 1), cStr('Top Kazanma', 1),
    cStr('xG', 1), cStr('xA', 1), cStr('Koşu Ort. (km)', 1), cStr('Maks Hız (km/sa)', 1),
    cStr('Gol / 90', 1), cStr('xG / 90', 1), cStr('Müd+PA / 90', 1),
  ]];
  fPlayers.forEach((p, i) => {
    const r = i + 2;
    f39Rows.push([
      cStr(p.name), cNum(p.m, 2), cNum(p.min, 2), cNum(p.g, 2), cNum(p.a, 2),
      cPct(p.passPct != null ? p.passPct / 100 : null, 4),
      cPct(p.longPct != null ? p.longPct / 100 : null, 4),
      cPct(p.crossPct != null ? p.crossPct / 100 : null, 4),
      cPct(p.gDuelPct != null ? p.gDuelPct / 100 : null, 4),
      cPct(p.aDuelPct != null ? p.aDuelPct / 100 : null, 4),
      cNum(p.tkl, 2), cNum(p.inter, 2), cNum(p.rec, 2),
      cNum(p.xg, 3), cNum(p.xa, 3), cNum(p.distAvg, 3), cNum(p.spdMax, 3),
      cF(`IF(C${r}>0,(D${r}/C${r})*90,0)`, 3),
      cF(`IF(C${r}>0,(N${r}/C${r})*90,0)`, 3),
      cF(`IF(C${r}>0,((K${r}+L${r})/C${r})*90,0)`, 3),
    ]);
  });

  // --- Sekme 4: Basketbol_Maclar ---
  const bRows = [[
    cStr('Tarih', 1), cStr('Organizasyon', 1), cStr('Rakip', 1),
    cStr('Sayı', 1), cStr('Yenilen', 1), cStr('Fark', 1), cStr('Sonuç', 1),
    cStr('2S İsabet', 1), cStr('2S Deneme', 1), cStr('3S İsabet', 1), cStr('3S Deneme', 1),
    cStr('SA İsabet', 1), cStr('SA Deneme', 1), cStr('Ribaund', 1), cStr('Asist', 1), cStr('Top Kaybı', 1),
  ]];
  bMatches.forEach((m, i) => {
    const r = i + 2;
    const t = m.team || {};
    bRows.push([
      cStr(m.date || ''), cStr(m.org || ''), cStr(m.rival || ''),
      cNum(m.pts, 2), cNum(m.opp, 2), cF(`D${r}-E${r}`, 2), cStr(m.res || ''),
      cNum(t['2S isabet'], 2), cNum(t['2S deneme'], 2), cNum(t['3S isabet'], 2), cNum(t['3S deneme'], 2),
      cNum(t['SA isabet'], 2), cNum(t['SA deneme'], 2), cNum(t['Ribaund'], 2), cNum(t['Asist'], 2), cNum(t['Top kaybı'], 2),
    ]);
  });
  if (bMatches.length) {
    bRows.push([
      cStr('TOPLAM / ORT.', 5), cStr('', 5), cF(`COUNTA(C2:C${bLast})`, 7),
      cF(`AVERAGE(D2:D${bLast})`, 8), cF(`AVERAGE(E2:E${bLast})`, 8), cF(`AVERAGE(F2:F${bLast})`, 8),
      cF(`COUNTIF(G2:G${bLast},"G")`, 7),
      cF(`SUM(H2:H${bLast})`, 7), cF(`SUM(I2:I${bLast})`, 7), cF(`SUM(J2:J${bLast})`, 7), cF(`SUM(K2:K${bLast})`, 7),
      cF(`SUM(L2:L${bLast})`, 7), cF(`SUM(M2:M${bLast})`, 7), cF(`AVERAGE(N2:N${bLast})`, 8),
      cF(`AVERAGE(O2:O${bLast})`, 8), cF(`AVERAGE(P2:P${bLast})`, 8),
    ]);
  }

  // --- Sekme 5: EuroLeague_v3 ---
  const elRows = [[
    cStr('Tip', 1), cStr('Takım', 1), cStr('Oyuncu', 1), cStr('Maç', 1),
    cStr('eFG %', 1), cStr('TS %', 1), cStr('OR %', 1), cStr('DR %', 1),
    cStr('REB %', 1), cStr('AST/TO', 1), cStr('AST %', 1), cStr('TO %', 1),
  ]];
  for (const t of (apiB.teamAdvanced || [])) {
    elRows.push([
      cStr('Takım'), cStr(t.team || ''), cStr(''), cNum(t.m, 2),
      cPct(t.efg != null ? t.efg / 100 : null, 4), cPct(t.ts != null ? t.ts / 100 : null, 4),
      cPct(t.orPct != null ? t.orPct / 100 : null, 4), cPct(t.drPct != null ? t.drPct / 100 : null, 4),
      cPct(t.rebPct != null ? t.rebPct / 100 : null, 4), cNum(t.astTo, 3),
      cPct(t.astRatio != null ? t.astRatio / 100 : null, 4), cPct(t.toRatio != null ? t.toRatio / 100 : null, 4),
    ]);
  }
  for (const p of (apiB.advanced || [])) {
    elRows.push([
      cStr('Oyuncu'), cStr(p.team || ''), cStr(p.name || ''), cNum(p.m, 2),
      cPct(p.efg != null ? p.efg / 100 : null, 4), cPct(p.ts != null ? p.ts / 100 : null, 4),
      cPct(p.orPct != null ? p.orPct / 100 : null, 4), cPct(p.drPct != null ? p.drPct / 100 : null, 4),
      cPct(p.rebPct != null ? p.rebPct / 100 : null, 4), cNum(p.astTo, 3),
      cPct(p.astRatio != null ? p.astRatio / 100 : null, 4), cPct(p.toRatio != null ? p.toRatio / 100 : null, 4),
    ]);
  }

  // --- Sekme 6: Puan_Durumlari ---
  const stRows = [[
    cStr('Branş', 1), cStr('Lig', 1), cStr('Sıra', 1), cStr('Takım', 1),
    cStr('O', 1), cStr('G', 1), cStr('B', 1), cStr('M', 1),
    cStr('Averaj / Fark', 1), cStr('Puan', 1), cStr('Ev G-B-M', 1), cStr('Dep G-B-M', 1), cStr('Son 5', 1),
  ]];
  const splitLookup = (src, team) => {
    const n = String(team || '').toLowerCase();
    return (src || []).find(s => String(s.team || '').toLowerCase().includes(n) || n.includes(String(s.team || '').toLowerCase())) || null;
  };
  for (const tbl of (futbol.standings || [])) {
    const lgKey = /avrupa/i.test(tbl.name || '') ? 'uefa.europa' : 'tur.1';
    const spList = (apiF.splits && apiF.splits[lgKey]) || [];
    for (const r of (tbl.rows || [])) {
      const sp = splitLookup(spList, r.team);
      const ev = sp && sp.home ? `${sp.home.w || 0}-${sp.home.d || 0}-${sp.home.l || 0}` : '';
      const dp = sp && sp.away ? `${sp.away.w || 0}-${sp.away.d || 0}-${sp.away.l || 0}` : '';
      stRows.push([
        cStr('Futbol'), cStr(tbl.name || ''), cNum(r.pos, 2), cStr(r.team || ''),
        cNum(r.p, 2), cNum(r.w, 2), cNum(r.d, 2), cNum(r.l, 2),
        cNum(r.diff != null ? r.diff : r.gd, 2), cNum(r.pts, 2), cStr(ev), cStr(dp), cStr(sp ? sp.form : ''),
      ]);
    }
  }
  for (const tbl of (basketbol.standings || [])) {
    const spList = /euroleague/i.test(tbl.name || '') ? ((apiB.splits && apiB.splits.E) || []) : [];
    for (const r of (tbl.rows || [])) {
      const sp = splitLookup(spList, r.team);
      const ev = sp && sp.home ? `${sp.home.w || 0}-${sp.home.l || 0}` : '';
      const dp = sp && sp.away ? `${sp.away.w || 0}-${sp.away.l || 0}` : '';
      stRows.push([
        cStr('Basketbol'), cStr(tbl.name || ''), cNum(r.pos, 2), cStr(r.team || ''),
        cNum(r.p, 2), cNum(r.w, 2), cStr('—'), cNum(r.l, 2),
        cNum(r.diff, 2), cNum(r.pts, 2), cStr(ev), cStr(dp), cStr(sp ? sp.form : ''),
      ]);
    }
  }

  // --- Sekme 7: Korelasyon ---
  const corr = PA.computeWinCorrelation(D);
  const kRows = [[
    cStr('Branş', 1), cStr('Kategori', 1), cStr('Eşik / Kırılım', 1),
    cStr('Sağlandı (Maç)', 1), cStr('Sağlandı G%', 1), cStr('Sağlanmadı (Maç)', 1), cStr('Sağlanmadı G%', 1),
    cStr('Kayıt (G-B-M)', 1), cStr('Fark / Averaj', 1),
  ]];
  for (const sp of ['futbol', 'basketbol']) {
    const lbl = sp === 'futbol' ? 'Futbol' : 'Basketbol';
    for (const r of (corr[sp].rules || [])) {
      kRows.push([
        cStr(lbl), cStr('Kazanma Eşiği'), cStr(r.label),
        cNum(r.yesN, 2), cPct(r.yesW != null ? r.yesW / 100 : null, 4),
        cNum(r.noN, 2), cPct(r.noW != null ? r.noW / 100 : null, 4),
        cStr(''), cStr(''),
      ]);
    }
    for (const t of (corr[sp].tiers || [])) {
      const rec = sp === 'futbol' ? `${t.w}G-${t.d}B-${t.l}M` : `${t.w}G-${t.l}M`;
      kRows.push([
        cStr(lbl), cStr('Rakip Gücü'), cStr(t.label),
        cNum(t.n, 2), cPct(t.n > 0 ? t.w / t.n : null, 4),
        cStr(''), cStr(''),
        cStr(rec), cNum(t.diff, 2),
      ]);
    }
  }

  // --- Sekme 1: Ozet (dinamik Excel formülleri) ---
  const generatedAt = new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  const oRows = [
    [cStr('BJK Spor — Otomatik Sezon Analiz Raporu (2026–27)', 6), cStr('', 6), cStr('', 6)],
    [cStr('Metrik', 1), cStr('Değer', 1), cStr('Açıklama', 1)],
    [cStr('Üretim Zamanı'), cStr(generatedAt), cStr('docs/data/*.json anlık görüntüsü')],
    [cStr('Futbol Toplam Maç'), cF(`COUNTA(Futbol_Maclar!C2:C${Math.max(2, fLast)})`, 2), cStr('Futbol_Maclar sekmesinden')],
    [cStr('Futbol Galibiyet'), cF(`COUNTIF(Futbol_Maclar!H2:H${Math.max(2, fLast)},"G")`, 2), cStr('Sonuç = G')],
    [cStr('Futbol Galibiyet %'), cF(`IF(B4>0,B5/B4,0)`, 4), cStr('Dinamik oran')],
    [cStr('Futbol Atılan Gol'), cF(`SUM(Futbol_Maclar!E2:E${Math.max(2, fLast)})`, 2), cStr('Toplam atılan')],
    [cStr('Futbol Yenilen Gol'), cF(`SUM(Futbol_Maclar!F2:F${Math.max(2, fLast)})`, 2), cStr('Toplam yenilen')],
    [cStr('Futbol Oyuncu Sayısı (39 Metrik)'), cF(`COUNTA(Futbol_39_Metrik!A2:A${Math.max(2, f39Rows.length)})`, 2), cStr('Futbol_39_Metrik sekmesinden')],
    [cStr('Basketbol Toplam Maç'), cF(`COUNTA(Basketbol_Maclar!C2:C${Math.max(2, bLast)})`, 2), cStr('Basketbol_Maclar sekmesinden')],
    [cStr('Basketbol Galibiyet'), cF(`COUNTIF(Basketbol_Maclar!G2:G${Math.max(2, bLast)},"G")`, 2), cStr('Sonuç = G')],
    [cStr('Basketbol Galibiyet %'), cF(`IF(B10>0,B11/B10,0)`, 4), cStr('Dinamik oran')],
    [cStr('Basketbol Ort. Sayı'), cF(`AVERAGE(Basketbol_Maclar!D2:D${Math.max(2, bLast)})`, 3), cStr('Maç başına atılan')],
    [cStr('Basketbol Ort. Yenilen'), cF(`AVERAGE(Basketbol_Maclar!E2:E${Math.max(2, bLast)})`, 3), cStr('Maç başına yenilen')],
    [cStr('EuroLeague v3 Kayıt'), cF(`COUNTA(EuroLeague_v3!A2:A${Math.max(2, elRows.length)})`, 2), cStr('Takım + oyuncu ileri metrik')],
    [cStr('Korelasyon Satır Sayısı'), cF(`COUNTA(Korelasyon!A2:A${Math.max(2, kRows.length)})`, 2), cStr('Eşik + rakip gücü kırılımı')],
  ];

  return [
    { name: 'Ozet', rows: oRows, freezeRow: 2 },
    { name: 'Futbol_Maclar', rows: fRows, freezeRow: 1 },
    { name: 'Futbol_39_Metrik', rows: f39Rows, freezeRow: 1 },
    { name: 'Basketbol_Maclar', rows: bRows, freezeRow: 1 },
    { name: 'EuroLeague_v3', rows: elRows, freezeRow: 1 },
    { name: 'Puan_Durumlari', rows: stRows, freezeRow: 1 },
    { name: 'Korelasyon', rows: kRows, freezeRow: 1 },
  ];
}

async function main() {
  const { outPath } = parseArgs(process.argv.slice(2));
  const sheets = buildWorkbook();
  const zip = new JSZip();

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('\n  ')}
</Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const wbXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    ${sheets.map((sh, i) => `<sheet name="${xmlEsc(sh.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('\n    ')}
  </sheets>
</workbook>`;

  const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('\n  ')}
  <Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  zip.file('[Content_Types].xml', contentTypes);
  zip.file('_rels/.rels', rootRels);
  zip.file('xl/workbook.xml', wbXml);
  zip.file('xl/_rels/workbook.xml.rels', wbRels);
  zip.file('xl/styles.xml', STYLES_XML);
  sheets.forEach((sh, i) => {
    zip.file(`xl/worksheets/sheet${i + 1}.xml`, buildSheetXml(sh.rows, { freezeRow: sh.freezeRow }));
  });

  const buf = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, buf);

  console.log(`XLSX OK → ${outPath} (${buf.length} bayt, ${sheets.length} sekme)`);
  for (const sh of sheets) {
    console.log(`  - ${sh.name}: ${sh.rows.length} satır × ${sh.rows[0].length} sütun`);
  }
}

main().catch((e) => {
  console.error('HATA:', e);
  process.exit(1);
});
