// bjk-spor — Türkiye Kupası (TFF resmî sitesi): bütün turlar, bütün takımlar.
//  - Liste sayfası (pageID=598): tur, tarih, takımlar, skor, uzatma/penaltı sonucu. Tek istek.
//  - Maç sayfası (pageID=29&macId=…): kadro, teknik sorumlu, hakem, gol, kart, değişiklik.
// Yalnız maç gerçekleri okunur; fotoğraf, metin, gözlemci ve temsilci adı alınmaz. Kaynak her yerde "TFF" diye yazılır.
// Sayfa okunamazsa ya da maç sayısı düşerse önceki sağlam veri korunur.
const TABAN = 'https://www.tff.org/';
export const KUPA_LISTE = TABAN + 'default.aspx?pageID=598';
export const macAdresi = id => `${TABAN}Default.aspx?pageID=29&macId=${id}`;
const DK = 60e3, SAAT = 3600e3;

// ---------- Metin ----------
const VARLIK = { amp: '&', nbsp: ' ', quot: '"', apos: "'", lt: '<', gt: '>' };
export function duz(html) {
  return String(html || '').replace(/<[^>]*>/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);?/gi, (m, n) => VARLIK[n.toLowerCase()] ?? m).replace(/\s+/g, ' ').trim();
}
const katla = s => String(s || '').toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/[^a-z0-9]/g, '');

// TFF adları büyük harfle yazar. "I" harfi Türkçe adda ı, yabancı adda i olur: Türkçe harf taşıyan ya da bilinen adlar ı alır.
const NOKTASIZ = new Set(['YILMAZ', 'YILDIZ', 'YILDIRIM', 'AYDIN', 'KIR', 'ALTIN', 'ALTINTAS', 'SARI', 'SARIKAYA', 'ANIL', 'ARIK', 'BALCI', 'AVCI', 'KAPTAN', 'KARACA', 'CANKIRI', 'TANRIVERDI', 'KAYIKCI', 'YALIN', 'AKIN', 'AYHAN', 'ADIM', 'YAKIN', 'ASLI', 'AKKIN', 'KIRAN', 'DEMIRKIRAN', 'RIDVAN', 'RIZA', 'SITKI', 'HALIT', 'TAYYIP', 'NAZIM', 'KAZIM', 'KAZIMCAN', 'ALTINAY', 'SALTIK', 'YANIK', 'KATI', 'BALTACI', 'ATCI', 'ARSLAN', 'BATI', 'KANDIRA', 'SARIDOGAN']);
export function kisiAdi(ham) {
  const s = duz(ham);
  return s.split(' ').map(k => k.split('-').map(p => {
    const tr = /[ÇĞİÖŞÜ]/.test(p) || NOKTASIZ.has(p);
    const kucuk = tr ? p.toLocaleLowerCase('tr') : p.toLowerCase();
    return kucuk.replace(/^[^a-zçğıöşü]*[a-zçğıöşü]/, h => (tr ? h.toLocaleUpperCase('tr') : h.toUpperCase()));
  }).join('-')).join(' ');
}

const BILINEN = [
  [/BEŞİKTAŞ/, 'Beşiktaş'], [/^GAZİANTEP FUTBOL/, 'Gaziantep FK'], [/BAŞAKŞEHİR/, 'Başakşehir'], [/^AMED/, 'Amedspor'],
  [/ÇORUM FK/, 'Çorum FK'], [/KARAGÜMRÜK/, 'Fatih Karagümrük'], [/KEÇİÖRENGÜCÜ/, 'Ankara Keçiörengücü'], [/1461 TRABZON/, '1461 Trabzon'],
  [/^ERZİNCAN FUTBOL/, 'Erzincanspor'], [/^BANDIRMA SPOR/, 'Bandırmaspor'], [/^MANİSA FUTBOL/, 'Manisa FK'], [/^ADANA 01/, 'Adana 01 FK'],
  [/IĞDIR/, 'Iğdır FK'], [/KAHRAMANMARAŞ İSTİKLAL/, 'Kahramanmaraş İstiklalspor'], [/^MKE/, 'MKE Ankaragücü'], [/^GENÇLERBİRLİĞİ/, 'Gençlerbirliği'],
];
const SPONSOR = /^(TÜMOSAN|EMİNEVİM|CORENDON|EKENLER BETON|METRO HOLDİNG|TURKA|EKİNCİLER|ORFA YAPI|SEZA ÇİMENTO|SMS GRUP|SULTAN SU|KIZILKAYA TARIM|GMG|ISBAŞ|AYOS|AÇIKALIN|EFOR ÇAY|EJDEROĞLU|GÜZİDE|HALİL BAYRAM İNŞAAT|DÜZCE CAM|ARKENT|ARTI DEĞER|ETİ GÜBRE) (?=\S)/;
export function takimAdi(ham) {
  let s = duz(ham);
  for (const [re, ad] of BILINEN) if (re.test(s)) return ad;
  s = s.replace(SPONSOR, '').replace(/ A\.?Ş\.?$/, '').replace(/ (SPORTİF|SPOR) FAALİYETLERİ?$/, ' SPOR').replace(/ SPOR SPOR$/, ' SPOR')
    .replace(/ FUTBOL YATIRIMLARI$/, '').replace(/ SPOR YAT\.$/, ' SPOR').replace(/ (FK )?SPOR KULÜBÜ$/, ' SPOR').replace(/ FUTBOL SPOR$/, '')
    .replace(/ FUTBOL (KULÜBÜ|SK)( SK)?$/, ' FK').replace(/ KULÜBÜ$/, '').replace(/(SPOR) (FUTBOL|FK)$/, '$1');
  return s.split(' ').map(k => (/^(FK|SK|MKE)$|\d/.test(k) ? k : k.toLocaleLowerCase('tr').replace(/(^|[.(])([a-zçğıöşü])/g, (_, a, b) => a + b.toLocaleUpperCase('tr')))).join(' ');
}

// ---------- Ayrıştırma ----------
const AYLAR = ['ocak', 'şubat', 'mart', 'nisan', 'mayıs', 'haziran', 'temmuz', 'ağustos', 'eylül', 'ekim', 'kasım', 'aralık'];
export function tarihUtc(ham) {
  const m = /(\d{1,2})\s+(\S+)\s+(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec(duz(ham));
  const ay = m ? AYLAR.indexOf(m[2].toLocaleLowerCase('tr')) : -1;
  if (ay < 0) return null;
  if (!m[4]) return `${m[3]}-${String(ay + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return new Date(Date.UTC(+m[3], ay, +m[1], +m[4] - 3, +m[5])).toISOString().replace(/:\d\d\.\d+Z$/, 'Z'); // Türkiye UTC+3
}
const skorAyir = s => { const m = /(\d+)\s*-\s*(\d+)/.exec(s || ''); return m ? [+m[1], +m[2]] : null; };

// Liste sayfası: başlık satırı (alanTurkiyeKupasi) turu verir, kupaMaclari_ctlNN_lbl* alanları maçı.
export function kupaListesi(html) {
  const out = [];
  let tur = '', cur = null;
  const bitir = () => { if (cur && cur.id && cur.Takim1 && cur.Takim2) out.push({ id: cur.id, round: cur.tur, date: tarihUtc(cur.Tarih), home: takimAdi(cur.Takim1), away: takimAdi(cur.Takim2), skor: skorAyir(cur.Skor), ekTur: /pen/i.test(cur.Skor90SonrasiBilgi || '') ? 'PEN' : /uz/i.test(cur.Skor90SonrasiBilgi || '') ? 'AET' : null, ek: skorAyir(cur.Skor90Sonrasi) }); cur = null; };
  const re = /<td[^>]*class="alanTurkiyeKupasi"[^>]*>([\s\S]*?)<\/td>|<(span|a)\b([^>]*\bid="[^"]*kupaMaclari_(ctl\d+)_lbl(\w+)"[^>]*)>([\s\S]*?)<\/\2>/gi;
  for (let m; (m = re.exec(String(html || '')));) {
    if (m[4] === undefined) { const b = duz(m[1]); if (b) { bitir(); tur = b.replace(/\s*Maçları$/i, '').replace(/^(\d+)\.\s*Tur$/i, '$1. Tur'); } continue; }
    if (!cur || cur.ctl !== m[4]) { bitir(); cur = { ctl: m[4], tur }; }
    cur[m[5]] = duz(m[6]);
    const id = /macId=(\d+)/i.exec(m[3]);
    if (id) cur.id = id[1];
  }
  bitir();
  return out.filter(x => x.date);
}

const dakika = s => { const m = /(\d+)(?:\s*\+\s*(\d+))?\s*\.?\s*dk/i.exec(s || ''); return m ? { m: +m[1], ...(m[2] ? { x: +m[2] } : {}) } : { m: null }; };
export function macDetayi(html) {
  const al = {};
  for (const m of String(html || '').matchAll(/<(span|a|img)\b([^>]*?\bid="[^"]*?((?:grdTakim[12]_rpt\w+?|dtMacBilgisi(?:_rpt)?)_(?:ctl\d+_)?\w+)"[^>]*)>(?:([\s\S]*?)<\/\1>)?/gi)) {
    if (!(m[3] in al)) al[m[3]] = m[1] === 'img' ? ((/\b(?:alt|title)="([^"]+)"/i.exec(m[2]) || [])[1] || '') + ' ' + ((/src="([^"]+)"/i.exec(m[2]) || [])[1] || '') : duz(m[4]);
  }
  const satirlar = on => { // on: "grdTakim1_rptGoller"
    const g = new Map();
    for (const [k, v] of Object.entries(al)) { const m = new RegExp('^' + on + '_ctl(\\d+)_(\\w+)$').exec(k); if (m && +m[1] > 0) { if (!g.has(m[1])) g.set(m[1], {}); g.get(m[1])[m[2]] = v; } }
    return [...g.entries()].sort((a, b) => a[0] - b[0]).map(x => x[1]);
  };
  const taraf = n => {
    const t = `grdTakim${n}_rpt`;
    const kadro = ad => satirlar(t + ad).filter(x => x.lnkOyuncu).map(x => ({ no: x.formaNo ? parseInt(x.formaNo, 10) || null : null, n: kisiAdi(x.lnkOyuncu) }));
    return {
      xi: kadro('Kadrolar'), sub: kadro('Yedekler'),
      coach: kisiAdi((satirlar(t + 'TeknikKadro').find(x => x.lnkTeknikSorumlu) || {}).lnkTeknikSorumlu),
      goals: satirlar(t + 'Goller').filter(x => x.lblGol).map(x => ({ n: kisiAdi(x.lblGol.replace(/,\s*\d+[^,]*$/, '')), ...dakika(x.lblGol), t: (/\(([FHKPS])\)\s*$/.exec(x.lblGol) || [])[1] || '' })),
      cards: satirlar(t + 'Kartlar').filter(x => x.lblKart).map(x => ({ n: kisiAdi(x.lblKart), ...dakika(x.d), t: /çift|cift|ikinci|2\.?\s*sar/i.test(x.k) ? 'SK' : /k[ıi]rm[ıi]z[ıi]/i.test(x.k) ? 'K' : 'S' })),
      out: satirlar(t + 'Cikanlar').filter(x => x.lblCikan).map(x => ({ n: kisiAdi(x.lblCikan), ...dakika(x.oc) })),
      in: satirlar(t + 'Girenler').filter(x => x.lblGiren).map(x => ({ n: kisiAdi(x.lblGiren), ...dakika(x.og) })),
    };
  };
  const hakemler = Object.entries(al).filter(([k, v]) => /^dtMacBilgisi_rpt_ctl\d+_lnkHakem$/.test(k) && v).map(([, v]) => { const m = /^(.*?)\s*\(([^)]*)\)$/.exec(v); return m ? { n: kisiAdi(m[1]), r: m[2] } : { n: kisiAdi(v), r: '' }; });
  const stat = al.dtMacBilgisi_lnkStad || '';
  return { venue: stat ? takimAdi(stat).replace(/ - /g, ' · ') : '', refs: hakemler, home: taraf(1), away: taraf(2) };
}

// Ev/deplasman hanesine yazılan goller: kendi kalesine (K) karşı tarafa sayılır, seri penaltı (S) skora girmez.
export function golSkoru(d) {
  const say = (t, k) => t.goals.filter(g => (k ? g.t === 'K' : g.t !== 'K' && g.t !== 'S')).length;
  return [say(d.home) + say(d.away, true), say(d.away) + say(d.home, true)];
}
export function detayTam(m) {
  if (!m.d || m.d.home.xi.length < 7 || m.d.away.xi.length < 7 || m.hs == null) return false;
  const [h, a] = golSkoru(m.d);
  return h === m.hs && a === m.as;
}

// ---------- Durum ----------
const KESIN_DK = 130; // başlangıçtan sonra: 90 dk + devre arası + uzatma dakikaları + pay
const TEYIT_DK = 200; // kesinleşen skor bu ana dek yeniden denetlenir
const bitti = m => /^(FT|AET|PEN)$/.test(m.status);
// Penaltıya giden maçta liste 90 dakikanın skorunu verir; uzatmada gol olduysa skor gol listesinden tamamlanır.
function penaltiSkoru(m) {
  if (m.status !== 'PEN' || !m.d) return;
  const [h, a] = golSkoru(m.d);
  if (h === a && h > m.hs) { m.ft90 = [m.hs, m.as]; m.hs = h; m.as = a; }
}
const eleme = tur => !/gru[pb]|lig/i.test(tur || '');
export function macKaydi(x, onceki, nowMs) {
  const bas = Date.parse(x.date), gecen = (nowMs - bas) / DK;
  const m = { id: x.id, round: x.round, date: x.date, home: x.home, away: x.away, hs: null, as: null, status: 'NS' };
  if (x.skor) {
    const son = x.ekTur === 'AET' && x.ek ? x.ek : x.skor;
    [m.hs, m.as] = son;
    if (x.ekTur === 'AET') m.ft90 = x.skor;
    if (x.ekTur === 'PEN' && x.ek) m.pens = x.ek;
    if (x.ekTur) m.status = x.ekTur;
    else {
      // Maç sürerken girilen skor sonuç sayılmaz. Eleme maçında 115. dakikadan sonra beraberlik görüldüyse maç uzamıştır:
      // TFF uzatma/penaltı bilgisini yazana dek (en çok 6 saat) sonuç beklenir.
      const berabere = x.skor[0] === x.skor[1];
      if (eleme(x.round) && ((onceki && onceki.uzadi) || (berabere && gecen >= 115)) && gecen < 360) m.uzadi = true;
      m.status = gecen < KESIN_DK || m.uzadi ? 'LIVE' : 'FT';
    }
  } else if (gecen > 72 * 60) m.status = 'NA'; // skor hiç yayımlanmadı (oynanmamış/hükmen olabilir; uydurulmaz)
  if (bitti(m)) { const [h, a] = m.pens || [m.hs, m.as]; if (h !== a) m.winner = h > a ? 'home' : 'away'; }
  if (onceki && onceki.d) { m.d = onceki.d; penaltiSkoru(m); m.full = detayTam(m); }
  return m;
}

// Kupada iş var mı: skoru beklenen maç (100 dk – 10 sa) ya da yeni kesinleşen skorun teyidi (200. dakikaya dek).
export function kupaHedefleri(kupa, nowMs) {
  return ((kupa && kupa.matches) || []).filter(m => {
    if (!/T/.test(m.date)) return false;
    const gecen = (nowMs - Date.parse(m.date)) / DK;
    return m.status === 'NS' || m.status === 'LIVE' ? gecen >= 100 && gecen <= 600 : m.status === 'FT' && gecen >= 100 && gecen <= TEYIT_DK;
  });
}

const bjk = s => /be[sş]ikta[sş]/i.test(s || '');
const sezonIcinde = (iso, sezon) => { const y = +String(sezon).slice(0, 4); return iso >= `${y}-07-01` && iso < `${y + 1}-07-01`; };

// getText(url) → sayfanın metni. denendi: { macId: ms } (durum dosyasında saklanır; aynı maç üst üste sorulmaz)
export async function kupaGuncelle({ prev = null, season, getText, nowMs = Date.now(), kip = 'daily', enFazla = kip === 'daily' ? 130 : 14, denendi = {}, sureMs = 5 * DK, log = () => { } }) {
  const basladi = Date.now();
  // Üç gündür skoru gelmeyen maç bırakılır; TFF kapalıyken de geçerlidir (sonsuz bekleme olmaz)
  const birak = l => l.map(m => ((m.status === 'NS' || m.status === 'LIVE') && nowMs - Date.parse(m.date) > 72 * SAAT ? { ...m, hs: null, as: null, status: 'NA' } : m));
  const nowIso = new Date(nowMs).toISOString();
  const eski = new Map(((prev && prev.season === season && prev.matches) || []).map(m => [m.id, m]));
  const taban = { kind: 'kupa', season, title: 'Ziraat Türkiye Kupası', source: 'TFF', sourceUrl: KUPA_LISTE };
  let liste;
  try {
    liste = kupaListesi(await getText(KUPA_LISTE)).filter(x => sezonIcinde(x.date, season));
    if (!liste.length || liste.length < eski.size * 0.5) throw new Error(`TFF listesi eksik (${liste.length} maç, önceki ${eski.size})`);
  } catch (e) {
    log('Türkiye Kupası listesi alınamadı, önceki veri korunuyor:', e.message);
    return prev ? { ...prev, matches: birak(prev.matches), checked: nowIso, error: String(e.message).slice(0, 160) } : null;
  }
  // Listeden düşen eski sonuç korunur; oynanmamış kayıt (ör. yeni kimlikle ertelenen maç) silinir
  const kayit = new Map([...eski].filter(([, m]) => bitti(m)));
  for (const x of liste) {
    const o = eski.get(x.id);
    const y = macKaydi(x, o, nowMs);
    if (o && bitti(o) && y.hs == null) continue; // yayımlanmış sonuç boşa dönmez
    kayit.set(x.id, y);
  }
  const matches = birak([...kayit.values()]).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : 1));

  // Detay: önce Beşiktaş, sonra en yeni maçlar. Eksik detay ilk 3 gün 3 saatte bir, sonra 14 güne kadar günde bir denenir.
  const sira = matches.filter(m => {
    if (!bitti(m) || m.full) return false;
    const yas = nowMs - Date.parse(m.date), son = denendi[m.id];
    if (!m.d && !son) return true;
    if (yas > 14 * 24 * SAAT) return false;
    return !son || nowMs - son >= (bjk(m.home + m.away) && yas < 12 * SAAT ? 14 * DK : yas < 72 * SAAT ? 3 * SAAT : 23 * SAAT);
  }).sort((a, b) => bjk(b.home + b.away) - bjk(a.home + a.away) || (a.date < b.date ? 1 : -1));
  let alinan = 0, hata = 0;
  for (const m of sira.slice(0, enFazla)) {
    if (Date.now() - basladi > sureMs) { log('Kupa ayrıntıları için süre doldu, kalanı sonraki çalışmada'); break; }
    try {
      const d = macDetayi(await getText(macAdresi(m.id)));
      denendi[m.id] = nowMs;
      const eskiDolu = m.d ? m.d.home.goals.length + m.d.away.goals.length + m.d.home.xi.length : -1;
      if ((d.home.xi.length || d.venue) && d.home.goals.length + d.away.goals.length + d.home.xi.length >= eskiDolu) { m.d = d; penaltiSkoru(m); m.full = detayTam(m); alinan++; }
    } catch (e) { hata++; if (!/tavan/.test(e.message)) denendi[m.id] = nowMs; log('Kupa maç sayfası alınamadı:', m.id, e.message); if (/tavan/.test(e.message) || hata >= 3) break; }
  }
  for (const id of Object.keys(denendi)) if (!kayit.has(id)) delete denendi[id];
  log(`Türkiye Kupası: ${matches.length} maç, ${matches.filter(bitti).length} sonuç, ${matches.filter(m => m.full).length} tam detay (+${alinan})`);
  return { ...taban, checked: nowIso, error: null, matches, stats: kupaIstatistik(matches) };
}

// ---------- Türetilen istatistikler ----------
export function sureler(t, son) {
  const say = new Map(t.xi.map(p => [p.n, [0, null]]));
  const giris = new Map(t.in.map(x => [x.n, x.m])), cikis = new Map(t.out.map(x => [x.n, x.m]));
  for (const [n, m] of giris) if (!say.has(n)) say.set(n, [m, null]);
  for (const [n, a] of say) {
    const kirmizi = t.cards.find(c => c.n === n && c.t !== 'S');
    const c = cikis.get(n);
    const bit = Math.min(...[son, c != null && c >= a[0] ? c : son, kirmizi && kirmizi.m != null ? kirmizi.m : son]);
    a[1] = a[0] == null ? null : Math.max(1, Math.min(son, bit) - Math.min(a[0], son));
  }
  return new Map([...say].map(([n, a]) => [n, a[1]]));
}
export function kupaIstatistik(matches) {
  const oy = new Map(), tk = new Map();
  const O = (n, t) => { const k = katla(n) + '|' + katla(t); if (!oy.has(k)) oy.set(k, { n, t, m: 0, dk: 0, g: 0, p: 0, s: 0, k: 0 }); return oy.get(k); };
  const T = t => { if (!tk.has(t)) tk.set(t, { t, m: 0, w: 0, gf: 0, ga: 0, cs: 0, s: 0, k: 0 }); return tk.get(t); };
  const roller = [];
  for (const m of matches) {
    if (!bitti(m)) continue;
    for (const [taraf, gf, ga] of [['home', m.hs, m.as], ['away', m.as, m.hs]]) {
      const t = T(m[taraf]); t.m++; t.gf += gf; t.ga += ga; if (m.winner === taraf) t.w++; if (!ga) t.cs++;
      const d = m.d && m.d[taraf]; if (!d) continue;
      for (const [n, dk] of sureler(d, m.status === 'FT' ? 90 : 120)) { const o = O(n, m[taraf]); o.m++; o.dk += dk || 0; }
      const macGol = {};
      for (const g of d.goals) { if (g.t === 'K' || g.t === 'S') continue; const o = O(g.n, m[taraf]); o.g++; if (g.t === 'P') o.p++; macGol[g.n] = (macGol[g.n] || 0) + 1; }
      for (const [n, v] of Object.entries(macGol)) if (v >= 3) roller.push({ n, t: m[taraf], g: v, id: m.id });
      for (const c of d.cards) { const o = O(c.n, m[taraf]); if (c.t === 'S') { o.s++; t.s++; } else { o.k++; t.k++; } }
    }
  }
  const goller = matches.filter(m => bitti(m) && m.d).flatMap(m => ['home', 'away'].flatMap(x => m.d[x].goals.filter(g => g.t !== 'S' && g.m != null).map(g => ({ ...g, team: m[x], id: m.id }))));
  const oyuncular = [...oy.values()];
  const fark = m => Math.abs(m.hs - m.as);
  const sonuc = matches.filter(bitti);
  const enIyi = (l, f) => (l.length ? l.reduce((a, b) => (f(b) > f(a) ? b : a)).id : null);
  const dilim = [0, 0, 0, 0, 0, 0, 0];
  for (const g of goller) dilim[g.m > 90 ? 6 : Math.min(5, Math.floor((g.m - 1) / 15))]++;
  return {
    scorers: oyuncular.filter(o => o.g).sort((a, b) => b.g - a.g || a.dk - b.dk || a.n.localeCompare(b.n, 'tr')).slice(0, 40),
    cards: oyuncular.filter(o => o.s || o.k).sort((a, b) => b.k - a.k || b.s - a.s || a.n.localeCompare(b.n, 'tr')).slice(0, 25),
    teams: [...tk.values()].sort((a, b) => b.w - a.w || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf || a.t.localeCompare(b.t, 'tr')),
    hatTricks: roller.sort((a, b) => b.g - a.g),
    played: sonuc.length, goals: sonuc.reduce((t, m) => t + m.hs + m.as, 0),
    aet: sonuc.filter(m => m.status === 'AET').length, pens: sonuc.filter(m => m.status === 'PEN').length,
    detailed: sonuc.filter(m => m.full).length, slices: dilim,
    biggest: enIyi(sonuc, fark), mostGoals: enIyi(sonuc, m => m.hs + m.as),
    fastest: goller.length ? goller.reduce((a, b) => (b.m < a.m ? b : a)) : null,
  };
}

// ---------- Beşiktaş akışına bağlama ----------
export function bjkFiksturu(kupa) {
  return ((kupa && kupa.matches) || []).filter(m => m.status !== 'NA' && bjk(m.home + m.away)).map(m => ({
    id: 't' + m.id, date: m.date, status: m.status, source: 'TFF', updated: kupa.checked,
    league: { id: 'tff.kupa', name: 'Türkiye Kupası', round: m.round },
    home: { id: null, name: m.home }, away: { id: null, name: m.away }, hs: m.hs, as: m.as, venue: (m.d && m.d.venue) || '',
  }));
}
// free.js parseEspnSummary ile aynı biçim: Beşiktaş maç detayı tek yoldan işlenir. Goller skorla tutmuyorsa null (yarım veri yazılmaz).
export function bjkOzeti(kupa, apiId) {
  const m = ((kupa && kupa.matches) || []).find(x => 't' + x.id === String(apiId));
  if (!m || !m.full) return null;
  const goals = [], cards = [], substitutions = [], lineups = [];
  const dkYazi = x => (x.m == null ? '' : x.x ? `${x.m}+${x.x}'` : `${x.m}'`);
  for (const taraf of ['home', 'away']) {
    const t = m.d[taraf], ad = m[taraf], karsi = m[taraf === 'home' ? 'away' : 'home'];
    for (const g of t.goals) {
      if (g.t === 'S') continue;
      const team = g.t === 'K' ? karsi : ad;
      goals.push({ min: g.m, minText: dkYazi(g), team, bjk: bjk(team), scorer: g.n, assist: null, note: g.t === 'P' ? '(pen)' : g.t === 'K' ? '(k.k.)' : '', isPenalty: g.t === 'P', isOwnGoal: g.t === 'K', source: 'TFF' });
    }
    for (const c of t.cards) cards.push({ min: c.m, minText: dkYazi(c), team: ad, player: c.n, card: c.t === 'S' ? 'Sarı' : 'Kırmızı' });
    const cikan = t.out.slice();
    for (const g of t.in) { const i = cikan.findIndex(c => c.m === g.m); const c = i >= 0 ? cikan.splice(i, 1)[0] : null; substitutions.push({ min: g.m, minText: dkYazi(g), team: ad, inPlayer: g.n, outPlayer: '', ...(c ? { outSameMinute: c.n } : {}) }); }
    const dk = sureler(t, m.status === 'FT' ? 90 : 120);
    lineups.push({ team: ad, homeAway: taraf, formation: '', players: [...t.xi, ...t.sub].map(p => ({
      name: p.n, jersey: p.no == null ? '' : String(p.no), pos: '', starter: t.xi.includes(p), subbedIn: t.in.some(x => x.n === p.n), subbedOut: t.out.some(x => x.n === p.n),
      stats: { minutes: dk.get(p.n) ?? null, totalGoals: t.goals.filter(g => g.n === p.n && g.t !== 'K' && g.t !== 'S').length, yellowCards: t.cards.filter(c => c.n === p.n && c.t === 'S').length, redCards: t.cards.filter(c => c.n === p.n && c.t !== 'S').length },
    })) });
  }
  goals.sort((a, b) => (a.min || 0) - (b.min || 0));
  return { id: String(apiId), source: 'TFF', venue: m.d.venue, completed: true, home: m.home, away: m.away, hs: m.hs, as: m.as, stats: [], events: [], goals, cards, substitutions, lineups };
}
