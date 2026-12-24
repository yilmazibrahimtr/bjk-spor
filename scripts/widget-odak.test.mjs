import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const O = createRequire(import.meta.url)('./widget-odak.js');
const oku = f => JSON.parse(fs.readFileSync(new URL('../docs/data/' + f, import.meta.url)));

test('Gerçek veri: maçlar, oyuncular, karşılaştırma satırları ve boyut', () => {
  const d = O.odakVerisi(oku('futbol-2026-27.json'), oku('basketbol-2026-27.json'), oku('kupa-futbol.json'));
  assert.ok(d.f.maclar.length >= 28 && d.f.oyuncular.length >= 15 && d.b.maclar.length >= 31 && d.b.oyuncular.length >= 10);
  const m = d.f.maclar.find(x => x.d === '2026-07-23');
  assert.deepEqual(m.kr[0], ['Topla oynama %', 74, 26]);
  assert.deepEqual(m.kr.find(x => x[0] === 'Faul'), ['Faul', 12, 9, 1]);
  assert.ok(m.kr.length >= 25);
  assert.ok(d.f.maclar.every((x, i, a) => !i || a[i - 1].d >= x.d), 'en yeni maç önce');
  assert.ok(JSON.stringify(d).length < 900000);
  const v = d.f.oyuncular.find(p => /Vlahović/.test(p.n));
  assert.ok(v.ms.length >= 19 && v.ph.startsWith('img/'));
});
test('Eksik ve tek taraflı satırlar uydurulmaz', () => {
  assert.equal(O.futbolKarsilastir(null), null);
  assert.deepEqual(O.futbolKarsilastir([{ k: 'Korner', b: 5, r: null }, { k: 'Topa sahip olma (%)', b: 0.6, r: 0.4 }]), [['Topla oynama %', 60, 40]]);
});
test('Basketbol: deplasmanda çeyrek ve lider tarafı doğru; rakip kutusu yoksa null', () => {
  const kr = O.basketbolKarsilastir({ bjkHome: false, quarters: { home: [20, 10, 10, 10], away: [25, 11, 9, 12] }, leadersHome: [{ k: 'Sayı', v: 18 }], leadersAway: [{ k: 'Sayı', v: 22 }], team: { Ribaund: 33, 'Top kaybı': 13, '3S isabet': 6, '3S deneme': 24 } });
  assert.deepEqual(kr[0], ['1. çeyrek', 25, 20]);
  assert.deepEqual(kr.find(x => x[0] === 'En çok sayı'), ['En çok sayı', 22, 18]);
  assert.deepEqual(kr.find(x => x[0] === 'Ribaund'), ['Ribaund', 33, null]);
  assert.deepEqual(kr.find(x => x[0] === '3 sayı %'), ['3 sayı %', 25, null]);
  assert.deepEqual(kr.find(x => x[0] === 'Top kaybı'), ['Top kaybı', 13, null, 1]);
});
test('Kupa maçı: istatistik yoksa olaylar dakika sırasıyla; kendi kalesine gol karşı tarafa', () => {
  const taraf = o => ({ goals: [], cards: [], in: [], out: [], ...o });
  const kupa = { matches: [{ id: '9', home: 'Beşiktaş', away: 'Rakip', d: { home: taraf({ goals: [{ n: 'A', m: 90, x: 2, t: 'F' }, { n: 'B', m: 12, t: 'P' }], in: [{ n: 'C', m: 60 }, { n: 'D', m: 60 }] }), away: taraf({ goals: [{ n: 'E', m: 30, t: 'K' }], cards: [{ n: 'F', m: 40, t: 'S' }] }) } }] };
  const o = O.kupaOlaylari(kupa, 't9');
  assert.deepEqual(o.map(x => [x.d, x.t, x.b, x.n]), [["12'", 'gol', 1, 'B'], ["30'", 'gol', 1, 'E'], ["40'", 'sari', 0, 'F'], ["60'", 'degisim', 1, 'C, D'], ["90+2'", 'gol', 1, 'A']]);
  assert.equal(O.kupaOlaylari(kupa, 'e5'), null);
});
