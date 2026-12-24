// bjk-spor — TAMGA "Beşiktaş oyuncu" ve "Beşiktaş takım" widget'larının tek veri dosyası (docs/data/widget-odak.json).
// Widget telefonda doğrudan bu dosyayı okur; TAMGA açılmasa da güncel kalır. Kişisel veri içermez.
'use strict';

// Maç maç karşılaştırması: [kaynaktaki ad, widget'taki kısa ad, az olan mı iyi]. Sıra önem sırasıdır.
const FUTBOL_SIRA = [
  ['Topa sahip olma', 'Topla oynama %'], ['Gol beklentisi (xG)', 'xG'], ['Toplam şut', 'Toplam şut'], ['İsabetli şut', 'İsabetli şut'],
  ['Net gol fırsatı', 'Net fırsat'], ['Korner', 'Korner'], ['Pas', 'Toplam pas'], ['İsabetli pas', 'İsabetli pas'],
  ['Rakip ceza sahasında topla buluşma', 'C. sahasında buluşma'], ['İkili mücadele kazanma', 'İkili mücadele %'], ['Top kapma', 'Top çalma'],
  ['Pas arası', 'Pas arası'], ['Kaleci kurtarışı', 'Kurtarış'], ['Faul', 'Faul', 1], ['Sarı kart', 'Sarı kart', 1], ['Kırmızı kart', 'Kırmızı kart', 1],
  ['İsabetsiz şut', 'İsabetsiz şut'], ['Engellenen şut', 'Engellenen şut'], ['Direkten dönen', 'Direkten dönen'], ['Kaçırılan net fırsat', 'Kaçan net fırsat', 1],
  ['İsabetli şut xG (xGOT)', 'xGOT'], ['Ofsayt', 'Ofsayt', 1], ['İsabetli uzun top', 'İsabetli uzun pas'], ['İsabetli orta', 'İsabetli orta'],
  ['Hava topu kazanma', 'Hava topu'], ['Uzaklaştırma', 'Uzaklaştırma'], ['Top kazanma', 'Top kazanma'], ['Koşu mesafesi (km)', 'Koşu (km)'], ['Sprint sayısı', 'Sprint'],
];
const sayi = x => { const n = typeof x === 'number' ? x : typeof x === 'string' && x.trim() ? Number(x.trim().replace('%', '').replace(',', '.')) : NaN; return Number.isFinite(n) ? Math.round(n * 100) / 100 : null; };
const anahtar = s => String(s || '').toLocaleLowerCase('tr').replace(/\s*\(%\)\s*$/, '').replace(/\s+/g, ' ').trim();
const ESAD = { 'topla oynama': 'topa sahip olma', 'net fırsat': 'net gol fırsatı', 'toplam pas': 'pas', 'kurtarış': 'kaleci kurtarışı' };

function futbolKarsilastir(team) {
  if (!Array.isArray(team)) return null;
  const by = new Map();
  for (const r of team) { const k = ESAD[anahtar(r.k)] || anahtar(r.k); if (!by.has(k)) by.set(k, r); }
  const out = [];
  for (const [k, ad, az] of FUTBOL_SIRA) {
    const r = by.get(anahtar(k)); if (!r) continue;
    let b = sayi(r.b), y = sayi(r.r);
    if (b == null || y == null) continue; // tek taraflı satır karşılaştırılmaz
    if (k === 'Topa sahip olma' && b <= 1 && y <= 1 && b + y > 0) { b = Math.round(b * 100); y = Math.round(y * 100); }
    out.push(az ? [ad, b, y, 1] : [ad, b, y]);
  }
  return out.length ? out : null;
}

// Basketbolda rakibin takım kutusu kaynakta yok: çeyrekler ve maç liderleri iki taraflı, kalanı yalnız Beşiktaş.
function basketbolKarsilastir(m) {
  const out = [], q = m.quarters, ev = Boolean(m.bjkHome);
  if (q && Array.isArray(q.home) && Array.isArray(q.away)) q.home.forEach((h, i) => { const a = sayi(q.away[i]), hh = sayi(h); if (hh != null && a != null) out.push([i < 4 ? `${i + 1}. çeyrek` : 'Uzatma', ev ? hh : a, ev ? a : hh]); });
  const lider = l => new Map((Array.isArray(l) ? l : []).map(x => [x.k, x]));
  const biz = lider(ev ? m.leadersHome : m.leadersAway), onlar = lider(ev ? m.leadersAway : m.leadersHome);
  for (const [k, x] of biz) { const y = onlar.get(k), a = sayi(x.v), b = y && sayi(y.v); if (a != null && b != null) out.push([`En çok ${String(k).toLocaleLowerCase('tr') === 'pir' ? 'PIR' : String(k).toLocaleLowerCase('tr')}`, a, b]); }
  const t = m.team || {};
  const oran = (i, d) => { const a = sayi(t[i]), b = sayi(t[d]); return a != null && b > 0 ? Math.round(1000 * a / b) / 10 : null; };
  for (const [ad, v, az] of [['Ribaund', sayi(t.Ribaund)], ['Asist', sayi(t.Asist)], ['2 sayı %', oran('2S isabet', '2S deneme')], ['3 sayı %', oran('3S isabet', '3S deneme')], ['Serbest atış %', oran('SA isabet', 'SA deneme')],
    ['Hücum ribaundu', sayi(t['Hücum rib.'])], ['Top çalma', sayi(t['Top çalma'])], ['Top kaybı', sayi(t['Top kaybı']), 1], ['Blok', sayi(t.Blok)]]) if (v != null) out.push(az ? [ad, v, null, 1] : [ad, v, null]);
  return out.length ? out : null;
}

// Türkiye Kupası: TFF istatistik yayımlamaz; goller, kartlar ve değişiklikler dakikasıyla gösterilir.
function kupaOlaylari(kupa, apiId) {
  const m = ((kupa && kupa.matches) || []).find(x => 't' + x.id === String(apiId || ''));
  if (!m || !m.d) return null;
  const bjk = s => /be[sş]ikta[sş]/i.test(s || '') ? 1 : 0, out = [];
  const dk = x => (x.m == null ? '' : `${x.m}${x.x ? '+' + x.x : ''}'`);
  for (const [taraf, karsi] of [['home', 'away'], ['away', 'home']]) {
    const t = m.d[taraf], biz = bjk(m[taraf]);
    for (const g of t.goals) if (g.t !== 'S') out.push([(g.m || 0) + (g.x || 0) / 100, { d: dk(g), t: 'gol', b: g.t === 'K' ? bjk(m[karsi]) : biz, n: g.n, ...(g.t === 'P' ? { e: 'penaltı' } : g.t === 'K' ? { e: 'kendi kalesine' } : {}) }]);
    for (const c of t.cards) out.push([(c.m || 0) + 0.001, { d: dk(c), t: c.t === 'S' ? 'sari' : 'kirmizi', b: biz, n: c.n }]);
    const giren = new Map();
    for (const x of t.in) { if (!giren.has(x.m)) giren.set(x.m, []); giren.get(x.m).push(x.n); }
    for (const [dkk, l] of giren) out.push([(dkk || 0) + 0.002, { d: dkk == null ? '' : dkk + "'", t: 'degisim', b: biz, n: l.join(', ') }]);
  }
  return out.length ? out.sort((a, b) => a[0] - b[0]).map(x => x[1]) : null;
}
const ek = (kr, olay) => ({ ...(kr ? { kr } : {}), ...(!kr && olay ? { olay } : {}) });

function odakVerisi(f, b, kupa) {
  const say = x => {
    if (typeof x !== 'number' && (typeof x !== 'string' || !x.trim())) return undefined;
    const n = Number(typeof x === 'string' ? x.trim().replace(/%$/, '').replace(',', '.') : x);
    return Number.isFinite(n) ? n : undefined;
  };
  const dakika = x => {
    const m = /^(\d+):(\d{2})$/.exec(String(x ?? ''));
    return m ? Number(m[1]) + Number(m[2]) / 60 : say(x);
  };
  const dar = (o, keys) => Object.fromEntries(Object.entries(keys)
    .map(([k,v]) => [k, v === 'Dakika' ? dakika(o?.[v]) : say(o?.[v])])
    .filter(([,v]) => v !== undefined));
  const fTakim = {
    g: 'Atılan', y: 'Yenilen', su: 'Toplam Şut', si: 'İsabetli Şut',
    pas: 'Toplam pas', pi: 'İsabetli Pas', kor: 'Korner', top: 'Top kazanma',
    xg: 'Gol beklentisi (xG)', net: 'Net fırsat', ku: 'Kaleci kurtarışı', pos: 'Topa sahip olma (%)'
  };
  const fTakimSatirlari = rows => {
    if (!Array.isArray(rows)) return { bjk: dar(rows, fTakim), rival: {} };
    const alan = {
      'toplam şut':'su', 'isabetli şut':'si', 'toplam pas':'pas',
      'pas':'pas', 'isabetli pas':'pi', 'korner':'kor',
      'top kazanma':'top', 'top kapma':'top', 'ikili mücadele kazanma':'duelPct',
      'kazanılan ikili mücadele':'duelWin', 'toplam ikili mücadele':'duel'
    };
    const out = {}, rival = {};
    const extra={'topa sahip olma':'pos','topa sahip olma (%)':'pos','gol beklentisi (xg)':'xg','kaleci kurtarışı':'ku','net gol fırsatı':'net','net fırsat':'net'};
    for(const row of rows) {
      const key=alan[String(row.k||'').toLocaleLowerCase('tr-TR')]||extra[String(row.k||'').toLocaleLowerCase('tr-TR')];
      if(!key)continue;
      const home = say(row.b), away = say(row.r);
      if (home !== undefined) out[key] = key === 'pos' && home > 0 && home < 1 ? home * 100 : home;
      if (away !== undefined) rival[key] = key === 'pos' && away > 0 && away < 1 ? away * 100 : away;
    }
    return {bjk:out,rival};
  };
  // Tamga 2.51: pozisyonun kullandığı gerçek kaynak alanları. Veri bulunmayan alanlar gönderilmez.
  const fOyuncu = {
        "dk": "Dakika",
        "pu": "Maç puanı (kaynağa göre)",
        "km": "Koşu Mesafesi (km)",
        "pip": "Pas isabeti (%)",
        "airPct": "Hava topu kazanma (%)",
        "longOk": "İsabetli uzun pas",
        "longPct": "Uzun pas isabeti (%)",
        "save": "Kurtarış sayısı",
        "saveBox": "Ceza sahası içinden şut kurtarışı",
        "prevent": "Engellenen Gol",
        "xgot": "Karşılaşılan x GOT",
        "g": "Gol",
        "a": "Asist",
        "penSave": "Penaltı kurtarışı",
        "penGoal": "Penaltı golü",
        "concede": "Yenilen gol (kaleci)",
        "clean": "Gol yemeden bitirilen maç",
        "chance": "Yaratılan net fırsat",
        "dribble": "Başarılı dripling",
        "keypass": "Kilit pas",
        "boxTouch": "Ceza sahasında topla buluşma",
        "top": "Top kazanma",
        "tackle": "Top çalma müdahalesi",
        "intercept": "Pas Arası",
        "blocked": "Savunmada engellenen şut",
        "groundPct": "Zemin mücadelesi kazanma (%)",
        "airWin": "Kazanılan hava topu",
        "speed": "Maksimum Hız (km/sa)",
        "xa": "Asist Beklentisi (xA)",
        "sup": "Şut isabeti (%)",
        "crossOk": "İsabetli orta",
        "crossPct": "Orta isabeti (%)",
        "xg": "Gol Beklentisi (xG)",
        "si": "İsabetli Şut",
        "touch": "Topla Buluşma",
        "foul": "Yapılan faul",
        "foulDrawn": "Maruz kalınan faul",
        "pas": "Toplam pas",
        "pi": "İsabetli Pas",
        "su": "Toplam Şut",
        "long": "Uzun pas sayısı",
        "cross": "Orta sayısı",
        "air": "Toplam hava mücadelesi",
        "ground": "Toplam zemin mücadelesi",
        "groundWin": "Kazanılan zemin mücadelesi",
        "duel": "Toplam ikili mücadele",
        "duelWin": "Kazanılan ikili mücadele"
  };
  const fEk = s => {
    const o = dar(s, fOyuncu);
    // Yüzdeler kaynakta yoksa aynı maçın isabet / deneme çiftinden türetilir.
    for (const [target,good,all] of [['pip','pi','pas'],['sup','si','su'],['longPct','longOk','long'],['crossPct','crossOk','cross'],
      ['airPct','airWin','air'],['groundPct','groundWin','ground'],['duelPct','duelWin','duel']]) {
      if(o[target]===undefined && Number.isFinite(o[good]) && Number.isFinite(o[all]) && o[all]>0)
        o[target] = Math.round(1000 * o[good] / o[all]) / 10;
    }
    const yellow = s?.['Sarı kart (dk)'];
    if (yellow !== undefined && yellow !== null && String(yellow).trim() !== '') o.yellow = 1;
    const red = s?.['Kırmızı kart (dk)'];
    if (red !== undefined && red !== null && String(red).trim() !== '') o.red = 1;
    return o;
  };
  const bTakim = {
    g: 'Atılan sayı', y: 'Yenilen sayı', reb: 'Ribaund',
    ast: 'Asist', u: '3S isabet', ud: '3S deneme',
    stl: 'Top çalma', kay: 'Top kaybı', blok: 'Blok', foul: 'Faul',
    oreb: 'Hücum rib.', dreb: 'Savunma rib.',
    two: '2S isabet', twoTry: '2S deneme', ft: 'SA isabet', ftTry: 'SA deneme'
  };
  const bOyuncu = {
    g: 'Sayı', reb: 'Total', oreb: 'O.R.', dreb: 'D.R.', ast: 'AST',
    u: '3P İsabet', ud: '3P Deneme', stl: 'STL',
    kay: 'TO', pir: 'PIR', dk: 'Dakika', blok: 'Blocks F',
    two: '2P İsabet', twoTry: '2P Deneme', ft: 'FT İsabet', ftTry: 'FT Deneme'
  };
  const futbol = { maclar: [], oyuncular: [], sezon: f?.season || '' };
  if (f?.matches?.length) {
    const maclar = f.matches.filter(m => m.date).slice().sort((a,b) => b.date.localeCompare(a.date));
    futbol.maclar = maclar.map(m => {
      const t=fTakimSatirlari(f.details?.[m.date]?.team);
      const skor = /^(\d+)\s*[-–:]\s*(\d+)$/.exec(m.Skor || '');
      const g = say(m['Atılan']) ?? (skor ? +skor[1] : undefined);
      const y = say(m['Yenilen']) ?? (skor ? +skor[2] : undefined);
      return {d:m.date,r:m.Rakip||'',o:m.Organizasyon||'',sc:m.Skor||(g !== undefined && y !== undefined ? g+'-'+y : ''),h:/iç/i.test(m.Saha||''),
        s:{...t.bjk,g,y,xga:t.rival.xg}, vs:{...t.rival,g:y,y:g,xga:t.bjk.xg},
          ...ek(futbolKarsilastir(f.details?.[m.date]?.team), kupaOlaylari(kupa, m.apiId))};
    });
    const ids = new Map(futbol.maclar.map((m,i) => [m.d,i]));
    const adAnahtar = n => String(n || '').toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/[^a-z0-9]/g, '');
    const foto = new Map((f.players || []).map(p => [adAnahtar(p.name),{n:p.name,ph:p.photo || '',pos:p.pos || '',no:p.no ?? ''}]));
    const oyuncular = new Map();
    for (const [date, detail] of Object.entries(f.details || {})) {
      const i = ids.get(date); if (i === undefined) continue;
      for (const p of detail.players || []) {
        if (!(dakika(p.s?.Dakika) > 0)) continue;
        const anahtar = adAnahtar(p.name), kimlik = foto.get(anahtar);
        if (!oyuncular.has(anahtar)) oyuncular.set(anahtar, {n:kimlik?.n || p.name, ph:kimlik?.ph || '', pos:kimlik?.pos || '', no:kimlik?.no ?? '', ms:[]});
        const s = fEk(p.s);
        s.ilk11 = /ilk 11/i.test(String(p.status || '').toLocaleLowerCase('tr')) ? 1 : 0;
        const sourceMatch = maclar[i];
        if (sourceMatch['Maçın oyuncusu']) s.motm = Number(sourceMatch['Maçın oyuncusu'] === p.name);
        const conceded = futbol.maclar[i].s.y;
        if (/^(GK|G|KALEC[İI])$/iu.test(oyuncular.get(anahtar).pos || '') && s.dk >= 90 && Number.isFinite(conceded)) {
          s.concede ??= conceded;
          s.clean ??= Number(conceded === 0);
          if (Number.isFinite(s.save)) s.saveConcede = s.save + conceded;
        }
        oyuncular.get(anahtar).ms.push({i, s});
      }
    }
    futbol.oyuncular = [...oyuncular.values()].sort((a,b) => a.n.localeCompare(b.n, 'tr'));
  }
  const basketbol = {maclar:[],oyuncular:[],sezon:b?.season || ''};
  if (b?.matches?.length) {
    const maclar = b.matches.filter(m => m.date).slice().sort((a,c) => c.date.localeCompare(a.date));
    basketbol.maclar = maclar.map(m => ({
      d:m.date, r:m.rival || '', o:m.org || '',
      sc:m.pts != null && m.opp != null ? String(m.pts)+'-'+String(m.opp) : '',
      h:!!m.bjkHome,
      s:{...dar(m.team,bTakim),g:say(m.pts) ?? say(m.team?.['Atılan sayı']),y:say(m.opp) ?? say(m.team?.['Yenilen sayı'])},
      vs:{g:say(m.opp) ?? say(m.team?.['Yenilen sayı']),y:say(m.pts) ?? say(m.team?.['Atılan sayı'])},
      ...ek(basketbolKarsilastir(m), null),
      leaders:Object.fromEntries((m.leadersAway||[]).map(q=>{
        const key={'Sayı':'g','Ribaund':'reb','Asist':'ast','PIR':'pir'}[q.k];
        const value = say(q.v);
        return key && value !== undefined ? [key,{v:value,n:q.n||''}] : [];
      }).filter(x=>x.length))
    }));
    const ids = new Map(maclar.map((m,i) => [Number(m.no),i]));
    basketbol.oyuncular = (b.players || []).map(p => ({
      n:p.name || '', ph:p.photo || '', pos:p.pos || '', no:p.no ?? '',
      ms:(p.games || []).map(g => ({i:ids.get(Number(g['S.N.'])),s:{...dar(g,bOyuncu), ilk5:g['İLK 5'] === 'Y' ? 1 : 0}}))
        .filter(g => g.i !== undefined && g.s.dk > 0)
    })).filter(p => p.n && p.ms.length).sort((a,c) => a.n.localeCompare(c.n,'tr'));
  }
  return {f:futbol,b:basketbol};
}

module.exports = { odakVerisi, futbolKarsilastir, basketbolKarsilastir, kupaOlaylari };
