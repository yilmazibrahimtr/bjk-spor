// Türkiye Kupası (TFF) ayrıştırma ve akış testleri. Sayfa parçaları gerçek alan adlarıyla kurulmuş küçük örneklerdir.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as T from './tff-kupa.mjs';
import { evaluateWork } from './check-work.mjs';
import { mergeMatches, matchSquadPlayer, normCompetition } from './birlestir.mjs';
const FREE = createRequire(import.meta.url)('./free.js');

const satir = (i, { tur = '', tarih, ev, dep, skor = '-', bilgi, ek, id }) => {
  const c = `ctl00_MPane_kupaMaclari_ctl${String(i).padStart(2, '0')}_`;
  return `<tr><td class="alanTurkiyeKupasi" colspan="5"><b>${tur}</b></td></tr><tr><td><b><span id="${c}lblTarih">${tarih}</span></b></td>
  <td><a id="${c}lblTakim1" href="x">${ev}</a></td><td><a id="${c}lblSkor" href="Default.aspx?pageID=29&amp;macId=${id}"><b>${skor}</b></a>${bilgi ? `<span id="${c}lblSkor90SonrasiBilgi">(${bilgi}.</span><span id="${c}lblSkor90Sonrasi">${ek})</span>` : ''}</td>
  <td><a id="${c}lblTakim2" href="x">${dep}</a></td></tr>`;
};
const liste = (skor = '-', ek = {}) => satir(1, { tur: '5.Tur Maçları', tarih: '24 Aralık 2026 20:30', ev: 'BEŞİKTAŞ A.Ş.', dep: 'ESKİŞEHİRSPOR KULÜBÜ', id: 9, skor, ...ek })
  + satir(2, { tarih: '23 Aralık 2026 20:30', ev: 'GALATASARAY A.Ş.', dep: 'MUŞ SPOR KULÜBÜ', id: 8, skor: '7-0' })
  + satir(3, { tur: '4.Tur Maçları', tarih: '2 Aralık 2026 13:30', ev: 'BATMAN PETROL SPOR A.Ş.', dep: 'MALATYA YEŞİLYURT SPOR KULÜBÜ', id: 7, skor: '1-1', bilgi: 'Uzt', ek: '1-2' })
  + satir(4, { tarih: '2 Aralık 2026 13:30', ev: 'SERİK SPOR FUTBOL A.Ş.', dep: 'HAKKARİ ZAP SPOR KULÜBÜ', id: 6, skor: '1-1', bilgi: 'Pen', ek: '6-5' });

const oyuncu = (t, r, i, ad, no) => `<span id="x_grdTakim${t}_${r}_ctl0${i}_formaNo">${no}.</span> <a id="x_grdTakim${t}_${r}_ctl0${i}_lnkOyuncu" href="q">${ad}</a>`;
const mac = ({ eksikGol = false } = {}) => {
  const kadro = (t, l) => `<span id="x_grdTakim${t}_rptKadrolar_ctl00_Label1">İlk 11</span>` + l.map((n, i) => oyuncu(t, 'rptKadrolar', i + 1, n, i + 1)).join('');
  return `<a id="x_dtMacBilgisi_lnkStad" href="q">TÜPRAŞ STADYUMU - İSTANBUL</a><a id="x_dtMacBilgisi_rpt_ctl00_lnkHakem" href="q">ALİ VELİ(Hakem)</a><span id="x_dtMacBilgisi_goz_ctl00_lnkgoz">GİZLİ KİŞİ(Gözlemci)</span>
  ${kadro(1, ['ALEXANDER NÜBEL', 'RIDVAN YILMAZ', 'DUSAN VLAHOVIC', 'ORKUN KÖKÇÜ', 'VACLAV CERNY', 'EMİRHAN TOPÇU', 'WILFRED NDIDI'])}
  ${oyuncu(1, 'rptYedekler', 1, 'SEMİH KILIÇSOY', 9)}
  <a id="x_grdTakim1_rptGoller_ctl01_lblGol" href="q">DUSAN VLAHOVIC,12.dk (P)</a>
  ${eksikGol ? '' : '<a id="x_grdTakim1_rptGoller_ctl02_lblGol" href="q">SEMİH KILIÇSOY,90+4.dk (F)</a>'}
  <span id="x_grdTakim1_rptCikanlar_ctl01_lblCikan">DUSAN VLAHOVIC</span><span id="x_grdTakim1_rptCikanlar_ctl01_oc">60.dk</span>
  <span id="x_grdTakim1_rptGirenler_ctl01_lblGiren">SEMİH KILIÇSOY</span><span id="x_grdTakim1_rptGirenler_ctl01_og">60.dk</span>
  ${kadro(2, ['A BİR', 'B İKİ', 'C ÜÇ', 'D DÖRT', 'E BEŞ', 'F ALTI', 'G YEDİ'])}
  <a id="x_grdTakim2_rptGoller_ctl01_lblGol" href="q">B İKİ,30.dk (K)</a>
  <a id="x_grdTakim2_rptGoller_ctl02_lblGol" href="q">C ÜÇ,40.dk (H)</a>
  <img id="x_grdTakim2_rptKartlar_ctl01_k" title="Kırmızı Kart" src="k.gif"><a id="x_grdTakim2_rptKartlar_ctl01_lblKart" href="q">D DÖRT</a><span id="x_grdTakim2_rptKartlar_ctl01_d">70.dk</span>`;
};
const BAS = Date.parse('2026-12-24T17:30Z');
const calistir = (o = {}) => T.kupaGuncelle({ season: '2026-27', nowMs: BAS + 130 * 60e3, getText: async u => (/598/.test(u) ? liste('3-1') : /macId=9$/.test(u) ? mac() : '<p></p>'), ...o });

test('Liste: tur, tarih (UTC), sade takım adı, uzatma ve penaltı sonucu', () => {
  const l = T.kupaListesi(liste());
  assert.equal(l.length, 4);
  assert.deepEqual(l.map(x => x.round), ['5. Tur', '5. Tur', '4. Tur', '4. Tur']);
  assert.deepEqual([l[0].home, l[0].away, l[0].date, l[0].skor], ['Beşiktaş', 'Eskişehirspor', '2026-12-24T17:30Z', null]);
  const uz = T.macKaydi(l[2], null, BAS), pen = T.macKaydi(l[3], null, BAS);
  assert.deepEqual([uz.status, uz.hs, uz.as, uz.ft90, uz.winner], ['AET', 1, 2, [1, 1], 'away']);
  assert.deepEqual([pen.status, pen.hs, pen.as, pen.pens, pen.winner], ['PEN', 1, 1, [6, 5], 'home']);
});

test('Maç sürerken girilen skor sonuç sayılmaz; beraberlikte uzatma beklenir', () => {
  const x = { id: '1', round: '5. Tur', date: '2026-12-24T17:30Z', home: 'A', away: 'B', skor: [1, 0], ekTur: null, ek: null };
  assert.equal(T.macKaydi(x, null, BAS + 80 * 60e3).status, 'LIVE');
  assert.equal(T.macKaydi(x, null, BAS + 116 * 60e3).status, 'LIVE');
  assert.equal(T.macKaydi(x, null, BAS + 131 * 60e3).status, 'FT');
  assert.equal(T.macKaydi({ ...x, skor: [1, 1] }, null, BAS + 130 * 60e3).status, 'LIVE');
  assert.equal(T.macKaydi({ ...x, skor: [1, 1], round: 'A Grubu' }, null, BAS + 130 * 60e3).status, 'FT');
  assert.equal(T.macKaydi({ ...x, skor: null }, null, BAS + 80 * 3600e3).status, 'NA');
});

test('Maç detayı: kendi kalesine gol karşıya yazılır, süreler hesaplanır, görevli kişisel bilgisi alınmaz', () => {
  const d = T.macDetayi(mac());
  assert.deepEqual(T.golSkoru(d), [3, 1]);
  assert.deepEqual(d.refs, [{ n: 'Ali Veli', r: 'Hakem' }]);
  assert.ok(!JSON.stringify(d).includes('Gizli'));
  const s = T.sureler(d.home, 90);
  assert.deepEqual([s.get('Dusan Vlahovic'), s.get('Semih Kılıçsoy'), s.get('Alexander Nübel')], [60, 30, 90]);
  assert.equal(T.sureler(d.away, 90).get('D Dört'), 70, 'Kırmızı kart süreyi keser');
});

test('Yabancı kupalar Türkiye Kupası sayılmaz', async () => {
  assert.equal(normCompetition('Türkiye Kupası'), 'Türkiye Kupası');
  assert.equal(normCompetition('Turkish Super Cup'), 'Süper Kupa');
  const asil = globalThis.fetch;
  const mk = (id, lig) => ({ id, date: '2026-12-01T18:00Z', league: { name: lig }, competitions: [{ competitors: [{ homeAway: 'home', team: { id: 1895, displayName: 'X' } }, { homeAway: 'away', team: { id: 5, displayName: 'Y' } }] }] });
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ events: [mk(1, 'Scottish League Cup'), mk(2, 'Turkish Super Lig')] }) });
  try {
    const r = await FREE.espnFootball('2026-27', () => { }, null, { skipPlayers: true });
    assert.deepEqual(r.leagues.map(l => l.name), ['Süper Lig']);
  } finally { globalThis.fetch = asil; FREE.resetRequestReport(); }
});

test('Akış: biten Beşiktaş maçı skor ve detayla tek kayda girer', async () => {
  const denendi = {};
  const k = await calistir({ denendi });
  const m = k.matches.find(x => x.id === '9');
  assert.deepEqual([m.status, m.hs, m.as, m.full], ['FT', 3, 1, true]);
  assert.deepEqual(k.stats.scorers.map(o => [o.n, o.g]), [['Semih Kılıçsoy', 1], ['Dusan Vlahovic', 1], ['C Üç', 1]]);
  const oz = T.bjkOzeti(k, 't9');
  assert.deepEqual(oz.goals.map(g => [g.min, g.bjk, g.note]), [[12, true, '(pen)'], [30, true, '(k.k.)'], [40, false, ''], [90, true, '']]);
  assert.equal(matchSquadPlayer(oz.goals[0].scorer, [{ name: 'Dušan Vlahović' }]).name, 'Dušan Vlahović');
  const { unified } = mergeMatches({ sport: 'futbol', season: '2026-27', excelMatches: [], excelFixtures: [], apiFixtures: T.bjkFiksturu(k), bjkTeamId: 1895, apiSource: 'ESPN', nowIso: new Date(BAS + 130 * 60e3).toISOString() });
  assert.deepEqual([unified.length, unified[0].competition, unified[0].rival, unified[0].bjkScore, unified[0].source, unified[0].apiId], [1, 'Türkiye Kupası', 'Eskişehirspor', 3, 'TFF', 't9']);
});

test('Yarım gol listesi yayımlanmaz, sonraki çalışmada tamamlanır; önce Beşiktaş istenir', async () => {
  const denendi = {}, istek = [];
  const g1 = async u => { istek.push(u); return /598/.test(u) ? liste('3-1') : /macId=9$/.test(u) ? mac({ eksikGol: true }) : '<p></p>'; };
  const k1 = await calistir({ getText: g1, denendi, kip: 'match-poll' });
  assert.match(istek[1], /macId=9$/);
  assert.equal(T.bjkOzeti(k1, 't9'), null);
  const k2 = await calistir({ prev: k1, denendi, nowMs: BAS + 146 * 60e3, kip: 'match-poll' });
  assert.ok(T.bjkOzeti(k2, 't9'));
  let sayac = 0;
  await calistir({ prev: k2, denendi, nowMs: BAS + 150 * 60e3, getText: async u => { sayac++; return liste('3-1'); } });
  assert.equal(sayac, 1, 'Tam ve yeni denenmiş maçlar yeniden istenmez');
});

test('Kaynak bozulursa son sağlam veri korunur', async () => {
  const k = await calistir();
  const hata = await calistir({ prev: k, getText: async () => { throw new Error('403'); } });
  assert.deepEqual(hata.matches, k.matches); assert.match(hata.error, /403/);
  const bos = await calistir({ prev: k, getText: async () => '<html></html>' });
  assert.equal(bos.matches.length, 4);
  const geri = await calistir({ prev: k, getText: async u => (/598/.test(u) ? liste('-') : '') });
  assert.equal(geri.matches.find(m => m.id === '9').hs, 3, 'Yayımlanmış skor silinmez');
});

test('Uzatmada atılan gol erken sonuç yapmaz; TFF uzatma skorunu yazınca kesinleşir', () => {
  const x = { id: '1', round: '5. Tur', date: '2026-12-24T17:30Z', home: 'A', away: 'B', skor: [1, 1], ekTur: null, ek: null };
  const a = T.macKaydi(x, null, BAS + 118 * 60e3);
  const b = T.macKaydi({ ...x, skor: [1, 2] }, a, BAS + 140 * 60e3);
  assert.deepEqual([a.status, b.status, b.winner], ['LIVE', 'LIVE', undefined]);
  const c = T.macKaydi({ ...x, ekTur: 'AET', ek: [1, 2] }, b, BAS + 170 * 60e3);
  assert.deepEqual([c.status, c.hs, c.as, c.winner, c.uzadi], ['AET', 1, 2, 'away', undefined]);
});

test('Ertelenen ve kaynağı kapalı maç sonsuza dek beklemez', async () => {
  const once = await calistir({ nowMs: BAS - 3600e3, getText: async u => (/598/.test(u) ? liste('-') : '') });
  const yeniKimlik = await calistir({ prev: once, nowMs: BAS + 5 * 3600e3, getText: async u => (/598/.test(u) ? liste('-').replace('macId=9"', 'macId=99"').replace('24 Aralık', '30 Aralık') : '') });
  assert.deepEqual(yeniKimlik.matches.filter(m => m.home === 'Beşiktaş').map(m => m.id), ['99']);
  const kapali = await calistir({ prev: once, nowMs: BAS + 80 * 3600e3, getText: async () => { throw new Error('503'); } });
  assert.equal(kapali.matches.find(m => m.id === '9').status, 'NA');
  assert.equal(T.bjkFiksturu(kapali).length, 0);
});

test('Penaltıya giden maçta uzatma golleri skora girer', async () => {
  const k = await calistir({ getText: async u => (/598/.test(u) ? liste('1-1', { bilgi: 'Pen', ek: '4-3' }) : /macId=9$/.test(u) ? mac().replace('SEMİH KILIÇSOY,90+4.dk (F)', 'SEMİH KILIÇSOY,1.dk (S)').replace('D DÖRT</a>', 'D DÖRT</a><a id="x_grdTakim2_rptGoller_ctl03_lblGol" href="q">E BEŞ,110.dk (F)</a>') : '') });
  const m = k.matches.find(x => x.id === '9');
  assert.deepEqual([m.status, m.hs, m.as, m.ft90, m.pens, m.winner, m.full], ['PEN', 2, 2, [1, 1], [4, 3], 'home', true]);
});

test('Düzeltilen canlı skor sahte çelişki bırakmaz', () => {
  const eski = { No: 1, date: '2026-12-24', Organizasyon: 'Türkiye Kupası', Rakip: 'Eskişehirspor', Saha: 'İç saha', 'Atılan': 1, Yenilen: 0, sources: ['api'], source: 'TFF', apiId: 't9' };
  const { unified } = mergeMatches({ sport: 'futbol', season: '2026-27', excelMatches: [eski], excelFixtures: [], apiFixtures: [{ id: 't9', date: '2026-12-24T17:30Z', status: 'FT', source: 'TFF', league: { name: 'Türkiye Kupası' }, home: { name: 'Beşiktaş' }, away: { name: 'Eskişehirspor' }, hs: 2, as: 1 }], nowIso: '2026-12-24T20:00:00Z' });
  assert.deepEqual([unified.length, unified[0].bjkScore, unified[0].oppScore, Boolean(unified[0].conflict)], [1, 2, 1, false]);
});

test('Zamanlama: maçtan 100 dk sonra yoklanır, öncesinde ve bitince iş çıkmaz', async () => {
  const taze = (now, kupa) => evaluateWork({ nowMs: now, kupa, apiF: { checked: new Date(now).toISOString(), team: 1895, teamFixtures: [] }, apiB: { checked: new Date(now).toISOString(), teamFixtures: [] }, index: { fullChecked: new Date(now).toISOString() } });
  const once = await calistir({ nowMs: BAS - 3600e3, getText: async u => (/598/.test(u) ? liste('-') : '<p></p>') });
  assert.equal(taze(BAS + 60 * 60e3, once).mode, 'none');
  const r = taze(BAS + 105 * 60e3, once);
  assert.equal(r.mode, 'match-poll'); assert.deepEqual(r.targetMatches.map(t => t.apiId), ['t9']);
  const son = await calistir({ prev: once });
  assert.ok(taze(BAS + 150 * 60e3, son).hasWork, 'Yeni kesinleşen skor teyit edilir');
  assert.equal(T.kupaHedefleri(son, BAS + 150 * 60e3).length, 1);
  assert.equal(T.kupaHedefleri(son, BAS + 215 * 60e3).length, 0, 'Teyit süresi bitince iş çıkmaz');
  const eskiyen = taze(BAS + 30 * 3600e3, once);
  assert.notEqual(eskiyen.mode, 'fixtures', 'Skorsuz kupa maçı ESPN fikstür işini tetiklemez');
});
