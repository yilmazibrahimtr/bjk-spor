// BJK Spor — Pro Analiz birim ve gerçek veri doğrulama testleri (PR #11)
// Sıfır dış paket: yalnızca Node yerleşik node:test, node:assert/strict, node:fs, node:vm.
// Çalıştırma: node --test scripts/pro-analiz.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DOCS = path.join(ROOT, 'docs');
const DATA = path.join(DOCS, 'data');

function loadProAnaliz() {
  const ctx = { console, Math, Date, Number, String, Array, Object, Map, Set, RegExp, JSON, isNaN, isFinite };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(DOCS, 'player-names.js'), 'utf8'), ctx, { filename: 'player-names.js' });
  vm.runInContext(fs.readFileSync(path.join(DOCS, 'pro-analiz.js'), 'utf8'), ctx, { filename: 'pro-analiz.js' });
  return ctx.ProAnaliz;
}

const readJson = (name) => JSON.parse(fs.readFileSync(path.join(DATA, name), 'utf8'));

const PA = loadProAnaliz();
const D = {
  futbol: readJson('futbol-2026-27.json'),
  basketbol: readJson('basketbol-2026-27.json'),
  apiF: readJson('api-futbol.json'),
  apiB: readJson('api-basketbol.json'),
  widget: readJson('widget.json'),
};

test('ProAnaliz modülü yüklendi ve beklenen fonksiyonları dışa aktarıyor', () => {
  for (const fn of [
    'per90', 'per40', 'normalizeVal', 'percentile', 'parseMin',
    'aggregateFootballPlayers', 'aggregateBasketPlayers',
    'computeFootballRadar', 'computeBasketRadar', 'radarSvg',
    'computeWinCorrelation', 'renderCorrelationPanelHtml', 'renderPreMatchBriefingHtml',
  ]) {
    assert.equal(typeof PA[fn], 'function', `ProAnaliz.${fn} fonksiyon olmalı`);
  }
});

test('Per-90 ve Per-40 normalizasyonu sıfıra bölme ve geçersiz değerlere karşı güvenli', () => {
  assert.equal(PA.per90(3, 0), null);
  assert.equal(PA.per90(3, -15), null);
  assert.equal(PA.per90(3, null), null);
  assert.equal(PA.per90(null, 90), null);
  assert.equal(PA.per40(12, 0), null);
  assert.equal(PA.per40(12, -5), null);
  assert.equal(PA.per40(12, undefined), null);
  assert.equal(PA.per40(undefined, 40), null);

  assert.equal(PA.per90(1, 45), 2);
  assert.equal(PA.per40(10, 20), 20);
  assert.equal(PA.normalizeVal(10, 20, 4, 'per40', 'basketbol'), 20);
  assert.equal(PA.normalizeVal(2, 45, 2, 'per90', 'futbol'), 4);
  assert.equal(PA.normalizeVal(10, 20, 4, 'avg', 'futbol'), 2.5);
  assert.equal(PA.normalizeVal(10, 20, 0, 'avg', 'futbol'), null);
  assert.equal(PA.normalizeVal(10, 20, 4, 'total', 'futbol'), 10);

  assert.equal(PA.parseMin('DNP'), 0);
  assert.equal(PA.parseMin(''), 0);
  assert.ok(Math.abs(PA.parseMin('22:30') - 22.5) < 1e-9);
});

test('Futbol 6 eksen yetenek radarı tüm oyuncularda 0–100 sınırında ve NaN/Infinity üretmiyor', () => {
  const players = PA.aggregateFootballPlayers(D);
  assert.ok(players.length >= 10, `Beklenenden az futbolcu: ${players.length}`);

  for (const p of players) {
    const radar = PA.computeFootballRadar(p.name, D);
    assert.ok(radar, `${p.name} için radar dönmedi`);
    assert.equal(radar.axes.length, 6, `${p.name} radar eksen sayısı 6 olmalı`);
    assert.ok(Number.isFinite(radar.avgPct) && radar.avgPct >= 0 && radar.avgPct <= 100);
    for (const ax of radar.axes) {
      assert.ok(Number.isFinite(ax.pct), `${p.name}.${ax.label} sonlu olmalı`);
      assert.ok(ax.pct >= 0 && ax.pct <= 100, `${p.name}.${ax.label} 0–100 dışında: ${ax.pct}`);
    }
  }

  const svgSingle = PA.radarSvg([PA.computeFootballRadar(players[0].name, D)]);
  const svgDual = PA.radarSvg([
    PA.computeFootballRadar(players[0].name, D),
    PA.computeFootballRadar(players[1].name, D),
  ]);
  assert.ok(svgSingle.includes('<svg') && svgSingle.includes('</svg>'));
  assert.ok(!/NaN|Infinity|undefined/.test(svgSingle), 'Tekli futbol SVG içinde NaN/Infinity/undefined var');
  assert.ok(!/NaN|Infinity|undefined/.test(svgDual), 'İkili futbol SVG içinde NaN/Infinity/undefined var');
});

test('Basketbol 6 eksen yetenek radarı tüm oyuncularda 0–100 sınırında ve NaN/Infinity üretmiyor', () => {
  const players = PA.aggregateBasketPlayers(D);
  assert.ok(players.length >= 10, `Beklenenden az basketbolcu: ${players.length}`);

  for (const p of players) {
    const radar = PA.computeBasketRadar(p.name, D);
    assert.ok(radar, `${p.name} için radar dönmedi`);
    assert.equal(radar.axes.length, 6, `${p.name} radar eksen sayısı 6 olmalı`);
    assert.ok(Number.isFinite(radar.avgPct) && radar.avgPct >= 0 && radar.avgPct <= 100);
    for (const ax of radar.axes) {
      assert.ok(Number.isFinite(ax.pct), `${p.name}.${ax.label} sonlu olmalı`);
      assert.ok(ax.pct >= 0 && ax.pct <= 100, `${p.name}.${ax.label} 0–100 dışında: ${ax.pct}`);
    }
  }

  const svgDual = PA.radarSvg([
    PA.computeBasketRadar(players[0].name, D),
    PA.computeBasketRadar(players[1].name, D),
  ]);
  assert.ok(svgDual.includes('<svg') && !/NaN|Infinity|undefined/.test(svgDual));
});

test('Kazanma korelasyonu ve rakip gücü kırılımları gerçek veriden tutarlı hesaplanıyor', () => {
  const corr = PA.computeWinCorrelation(D);
  assert.ok(corr.futbol.rules.length >= 3, 'Futbol korelasyon kuralları eksik');
  assert.ok(corr.basketbol.rules.length >= 3, 'Basketbol korelasyon kuralları eksik');

  for (const sp of ['futbol', 'basketbol']) {
    for (const r of corr[sp].rules) {
      if (r.yesW != null) assert.ok(r.yesW >= 0 && r.yesW <= 100);
      if (r.noW != null) assert.ok(r.noW >= 0 && r.noW <= 100);
    }
    for (const t of corr[sp].tiers) {
      assert.ok(t.n > 0 && Number.isFinite(t.diff));
      assert.equal(t.w + (t.d || 0) + t.l, t.n, `${sp} ${t.label} G+B+M toplamı maç sayısına eşit olmalı`);
    }
  }

  const panelHtml = PA.renderCorrelationPanelHtml(D);
  assert.ok(panelHtml.includes('Kazanma Korelasyonu'));
  assert.ok(!/NaN|Infinity|undefined/.test(panelHtml), 'Korelasyon HTML içinde NaN/Infinity/undefined var');
});

test('Maç öncesi tek ekran brifingi futbol ve basketbol için temiz ve XSS-güvenli HTML üretiyor', () => {
  const nextF = D.widget?.futbol?.next?.[0]?.rival || 'Galatasaray';
  const nextB = D.widget?.basketbol?.next?.[0]?.rival || 'Panathinaikos';

  const brF = PA.renderPreMatchBriefingHtml(D, 'futbol', nextF);
  const brB = PA.renderPreMatchBriefingHtml(D, 'basketbol', nextB);
  for (const html of [brF, brB]) {
    assert.ok(html.includes('Maç Öncesi Tek Ekran Brifingi'));
    assert.ok(html.includes('Bu Sezon Karşılaşmaları'));
    assert.ok(!/NaN|Infinity|undefined/.test(html), 'Brifing HTML içinde NaN/Infinity/undefined var');
  }

  const payloads = [
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    'javascript:alert(1)',
    'Rakip" onclick="alert(1)',
  ];
  for (const p of payloads) {
    const out = PA.renderPreMatchBriefingHtml(D, 'futbol', p);
    assert.ok(!out.includes('<script>'), `Ham <script> sızmamalı: ${p}`);
    assert.ok(!out.includes('<img src=x onerror='), `Ham onerror etiketi sızmamalı: ${p}`);
    assert.ok(!out.includes('Rakip" onclick="alert(1)'), `Ham tırnak kaçırma sızmamalı: ${p}`);
    if (p.includes('" onclick=')) {
      assert.ok(out.includes('data-team-h2h-rival="Rakip&quot; onclick=&quot;alert(1)"'), 'Tırnaklar &quot; olarak escape edilmeli');
    }
    assert.ok(!/href=["']\s*javascript:/i.test(out), `javascript: bağlantısı üretilmemeli: ${p}`);
  }
});

test('Deterministik sentetik veriyle kazanma korelasyonu ve rakip kırılımı birebir doğru', () => {
  const syn = {
    futbol: {
      standings: [{
        name: 'Trendyol Süper Lig',
        rows: Array.from({ length: 18 }, (_, i) => {
          const pos = i + 1;
          const team = pos === 2 ? 'Alfa SK' : pos === 9 ? 'Beta SK' : pos === 16 ? 'Gama SK' : `Takim ${pos}`;
          return { team, pos };
        }),
      }],
      matches: [
        { date: '2026-09-01', Organizasyon: 'Süper Lig', Rakip: 'Alfa SK', Atılan: 2, Yenilen: 1, Sonuç: 'G', 'İlk gol': 'Beşiktaş' },
        { date: '2026-09-08', Organizasyon: 'Süper Lig', Rakip: 'Beta SK', Atılan: 1, Yenilen: 1, Sonuç: 'B', 'İlk gol': 'Beşiktaş' },
        { date: '2026-09-15', Organizasyon: 'Süper Lig', Rakip: 'Gama SK', Atılan: 0, Yenilen: 2, Sonuç: 'M', 'İlk gol': 'Gama SK' },
      ],
      details: {
        '2026-09-01': { players: [{ s: { 'İsabetli Pas': 90, 'Toplam pas': 100, 'Kazanılan zemin mücadelesi': 6, 'Toplam zemin mücadelesi': 10, 'Gol Beklentisi (xG)': 2.1 } }] },
        '2026-09-08': { players: [{ s: { 'İsabetli Pas': 85, 'Toplam pas': 100, 'Kazanılan zemin mücadelesi': 4, 'Toplam zemin mücadelesi': 10, 'Gol Beklentisi (xG)': 1.2 } }] },
        '2026-09-15': { players: [{ s: { 'İsabetli Pas': 70, 'Toplam pas': 100, 'Kazanılan zemin mücadelesi': 3, 'Toplam zemin mücadelesi': 10, 'Gol Beklentisi (xG)': 0.8 } }] },
      },
    },
    basketbol: {
      standings: [{
        name: 'EuroLeague',
        rows: [
          { team: 'Top Club', pos: 3 },
          { team: 'Mid Club', pos: 10 },
        ],
      }],
      matches: [
        { date: '2026-10-01', org: 'EuroLeague', rival: 'Top Club', pts: 90, opp: 80, res: 'G', team: { '2S isabet': 20, '2S deneme': 35, '3S isabet': 12, '3S deneme': 25, 'SA isabet': 14, 'SA deneme': 16, Ribaund: 38, 'Top kaybı': 10 } },
        { date: '2026-10-08', org: 'EuroLeague', rival: 'Mid Club', pts: 70, opp: 78, res: 'M', team: { '2S isabet': 18, '2S deneme': 40, '3S isabet': 6, '3S deneme': 25, 'SA isabet': 16, 'SA deneme': 22, Ribaund: 30, 'Top kaybı': 16 } },
      ],
    },
  };

  const c = PA.computeWinCorrelation(syn);
  const fPass = c.futbol.rules.find(r => r.label.includes('Pas İsabeti'));
  assert.deepEqual({ yesN: fPass.yesN, yesW: fPass.yesW, noN: fPass.noN, noW: fPass.noW }, { yesN: 2, yesW: 50, noN: 1, noW: 0 });
  const fXg = c.futbol.rules.find(r => r.label.includes('xG'));
  assert.deepEqual({ yesN: fXg.yesN, yesW: fXg.yesW, noN: fXg.noN, noW: fXg.noW }, { yesN: 1, yesW: 100, noN: 2, noW: 0 });
  const fFirst = c.futbol.rules.find(r => r.label.includes('İlk Golü'));
  assert.deepEqual({ yesN: fFirst.yesN, yesW: fFirst.yesW, noN: fFirst.noN, noW: fFirst.noW }, { yesN: 2, yesW: 50, noN: 1, noW: 0 });

  assert.equal(c.futbol.tiers.length, 3);
  const ust = c.futbol.tiers.find(x => x.label.startsWith('Üst'));
  assert.deepEqual({ n: ust.n, w: ust.w, d: ust.d, l: ust.l, diff: ust.diff, ppm: ust.ppm }, { n: 1, w: 1, d: 0, l: 0, diff: 1, ppm: 3 });

  const bTo = c.basketbol.rules.find(r => r.label.includes('Top Kaybı'));
  assert.deepEqual({ yesN: bTo.yesN, yesW: bTo.yesW, noN: bTo.noN, noW: bTo.noW }, { yesN: 1, yesW: 100, noN: 1, noW: 0 });
  const bReb = c.basketbol.rules.find(r => r.label.includes('Ribaund'));
  assert.deepEqual({ yesN: bReb.yesN, yesW: bReb.yesW, noN: bReb.noN, noW: bReb.noW }, { yesN: 1, yesW: 100, noN: 1, noW: 0 });
  const bUst = c.basketbol.tiers.find(x => x.label.startsWith('Üst'));
  assert.deepEqual({ n: bUst.n, w: bUst.w, l: bUst.l, winPct: bUst.winPct, diff: bUst.diff }, { n: 1, w: 1, l: 0, winPct: 100, diff: 10 });
});
