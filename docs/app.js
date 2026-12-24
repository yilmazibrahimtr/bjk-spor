/* BJK Spor — Beşiktaş futbol & basketbol günlük veri panosu · v2.0
   TAMGA Obsidyen–Altın–Turkuaz paleti; tüm grafikler saf SVG, dış CDN yok.
   Veriler yalnızca göreli ./data/*.json dosyalarından okunur (GitHub Pages ve yerel sunucuda aynı çalışır).
   Basketbol oyuncu adları player-names.js ile "Adı Soyadı" biçimine getirilir ve kopyalar birleştirilir. */
(() => {
  'use strict';

  const PN = window.PlayerNames || {
    toFirstLast: s => String(s == null ? '' : s),
    normalizeLeaguePlayers: a => a || [],
    formatNames: a => a || [],
    normalizeApiPlayers: a => a || [],
  };
  const BJK = 'Beşiktaş';
  const TZ = 'Asia/Seoul';
  const FILES = {
    'index.json': 'index',
    'widget.json': 'widget',
    'futbol-2026-27.json': 'futbol',
    'basketbol-2026-27.json': 'basketbol',
    'lig-futbol.json': 'ligf',
    'lig-basketbol.json': 'ligb',
    'api-futbol.json': 'apiF',
    'api-basketbol.json': 'apiB',
    'kupa-futbol.json': 'kupa',
  };
  const TABS = ['genel', 'futbol', 'basketbol', 'futbol-ligleri', 'basketbol-ligleri', 'canli'];

  const D = {};
  const REFS = { fPlayers: [], ligB: {}, bm: new Map() };
  const loadErrors = [];
  const state = {
    tab: 'genel',
    fSubTab: 'overview',
    bSubTab: 'overview',
    hmF: { comp: 'all', pos: 'all', sort: 'avg', scope: 'squad', metric: 'rating', q: '' },
    mcfTab: 'ozet',
    mcfSort: { key: 'rating', dir: -1 },
    hmB: { comp: 'all', pos: 'all', sort: 'avg', metric: 'pts', q: '' },
    cacheUsed: [],
    ligF: 'sl', ligB: 'el',
    filterF: 'all', filterB: 'all',
    fTrend: 'both',
    fSquadSort: { key: 'ort', dir: -1 },
    bSquadSort: { key: 'pts', dir: -1 },
    bSquadMode: 'avg',
    bFixFilter: 'all',
    fMetric: 'xG', fMetricMode: 'total', fLeader: 0,
    fScatter: { sl: { x: 'xG', y: 'Atılan' }, uel: { x: 'xG', y: 'Atılan' } },
    bMetric: 'pts', bTeamMetric: 'Attığı / maç', blMetric: 'pts',
    leaderF: 0, leaderB: 0,
    apiFLeague: 'all', apiFFixtureFilter: 'all', apiBFixtureFilter: 'all', apiFPlayerSort: { key: 'g', dir: -1 },
    apiBPlayerSort: { key: 'pts', dir: -1 }, apiBTeamMetric: 'pts',
    apiFLimit: 100, apiBLimit: 100, blPlayersLimit: 120,
    searches: {},
    drawer: null,
    drawerHistory: [],
    sTrendSport: 'futbol',
    h2h: null,
    cmdkOpen: false,
    cmdkQ: '',
    cmdkIdx: 0,
    refreshedAt: null,
    standSplitF: 'all',
    standSplitB: 'all',
    flLeaderTeam: 'all',
    flLeaderMetric: 'g',
    flLeaderQ: '',
    blLeaderTeam: 'all',
    fTeamTableSort: { key: 'Puan', dir: -1 },
    fTeamTableQ: '',
    bTeamTableSort: { key: 'Attığı / maç', dir: -1 },
    bTeamTableQ: '',
    teamH2H: null,
    mcSort: { key: 'pts', dir: -1 },
    mcLive: {},
  };

  // ---------- yardımcılar ----------
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = u => {
    const s = String(u == null ? '' : u).trim();
    if (!s) return '';
    if (/^(javascript|vbscript|data:(?!image\/))/i.test(s)) return '';
    if (/^(https?:|\/|\.\/|img\/|data:image\/)/i.test(s)) return s;
    return /^[a-z0-9_.-]+\//i.test(s) ? s : '';
  };
  const norm = s => String(s == null ? '' : s).toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/[^a-z0-9]/g, '');
  const nf = (v, d = 1) => (v == null || Number.isNaN(+v)) ? '—' : (+v).toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const int = v => (v == null || Number.isNaN(+v)) ? '—' : Math.round(+v).toLocaleString('tr-TR');
  const pctOf = (v, d = 1) => (v == null || Number.isNaN(+v)) ? '—' : nf(+v * 100, d) + '%';
  const pct100 = (v, d = 1) => (v == null || Number.isNaN(+v)) ? '—' : nf(+v, d) + '%';
  const isBJK = s => /be[sş]ikta[sş]/i.test(String(s || ''));
  const resClass = r => ({ G: 'g', B: 'b', M: 'm' }[String(r || '').toUpperCase()] || 'b');
  const resWord = r => ({ G: 'Galibiyet', B: 'Beraberlik', M: 'Mağlubiyet' }[String(r || '').toUpperCase()] || '—');
  const sq = key => state.searches[key] || '';
  const numOr = (v, d = 1) => (typeof v === 'number' && Number.isFinite(v)) ? nf(v, d) : (v == null || v === '' ? '—' : esc(v));

  const fDay = new Intl.DateTimeFormat('tr-TR', { timeZone: TZ, day: 'numeric', month: 'short' });
  const fDayYear = new Intl.DateTimeFormat('tr-TR', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' });
  const fTime = new Intl.DateTimeFormat('tr-TR', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false });

  function toDate(s) {
    if (!s) return null;
    let str = String(s);
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) str += 'T00:00:00+09:00';
    else if (!/(Z|[+-]\d{2}:?\d{2})$/i.test(str)) str += 'Z';
    const d = new Date(str);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const isDateOnly = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
  function dayLabel(s, withYear = true) { const d = toDate(s); if (!d) return '—'; return (withYear ? fDayYear : fDay).format(d); }
  function dayTimeLabel(s) { if (isDateOnly(s)) return dayLabel(s); const d = toDate(s); if (!d) return '—'; return `${fDayYear.format(d)} · ${fTime.format(d)} KST`; }
  function timeOnly(s) { if (isDateOnly(s)) return ''; const d = toDate(s); if (!d) return ''; return fTime.format(d); }
  function dateObj(s) { return toDate(s) || new Date(); }

  function parseMin(v) {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    const m = /^(\d+):(\d+)$/.exec(String(v || '').trim());
    return m ? +m[1] + +m[2] / 60 : 0;
  }
  function ageFromDate(d) {
    if (!d || Number.isNaN(d.getTime())) return null;
    const now = new Date();
    let a = now.getFullYear() - d.getFullYear();
    const m = now.getMonth() - d.getMonth();
    if (m < 0 || (m === 0 && now.getDate() < d.getDate())) a--;
    return a;
  }
  function ageOfBorn(born) {
    const str = String(born || '');
    const m = str.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) return ageFromDate(new Date(+m[3], +m[2] - 1, +m[1]));
    const iso = str.match(/(\d{4})-(\d{2})-(\d{2})/);
    if (iso) return ageFromDate(new Date(+iso[1], +iso[2] - 1, +iso[3]));
    return null;
  }
  function bornLabel(born) {
    const str = String(born || '').trim();
    if (!str) return '—';
    const fm = str.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s*\((\d+)\))?/);
    if (fm) { const d = new Date(+fm[3], +fm[2] - 1, +fm[1]); return `${fDayYear.format(d)}${fm[4] ? ' · ' + fm[4] + ' yaş' : ''}`; }
    const iso = str.match(/(\d{4})-(\d{2})-(\d{2})/);
    if (iso) {
      const d = new Date(+iso[1], +iso[2] - 1, +iso[3]);
      const age = ageFromDate(d);
      return `${fDayYear.format(d)}${age != null ? ' · ' + age + ' yaş' : ''}`;
    }
    return str;
  }
  function bornPlace(born) {
    const str = String(born || '');
    const iso = str.match(/^\d{4}-\d{2}-\d{2},?\s*(.*)$/);
    if (iso && iso[1]) return iso[1].trim();
    const fm = str.match(/\d{1,2}\/\d{1,2}\/\d{4}/);
    if (fm) { const bioPlace = ''; return bioPlace; }
    return '';
  }

  function money(v) {
    if (v == null || v === '' || Number.isNaN(+v)) return '—';
    const n = +v; const s = n < 0 ? '-' : ''; const a = Math.abs(n);
    if (a >= 1e9) return s + '€' + nf(a / 1e9, 2) + 'Mr';
    if (a >= 1e6) return s + '€' + nf(a / 1e6, a >= 1e7 ? 1 : 2) + 'M';
    if (a >= 1e3) return s + '€' + int(a / 1e3) + 'K';
    return s + '€' + int(a);
  }
  function feNum(v) {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (v == null) return null;
    const s = String(v);
    const m = s.match(/(\d[\d.,]*)\s*€/);
    if (m) { const n = +m[1].replace(/\./g, '').replace(',', '.'); return Number.isFinite(n) ? n : null; }
    const n = +s.replace(',', '.');
    return Number.isFinite(n) && s.trim() !== '' ? n : null;
  }
  function feeText(v) {
    if (v == null || v === '') return '—';
    if (typeof v === 'number') return money(v);
    const raw = String(v).replace(/\s+/g, ' ').trim();
    const n = feNum(raw);
    let out = n != null ? money(n) : raw;
    if (n != null && /kiral/i.test(raw)) out += ' · Kiralık';
    return out;
  }

  // Name → logo eşleştirme (widget/logos haritaları normalize adlarla üretilir)
  const LOGO_ALIAS = {
    spartaprag: 'acspartapraha', spartaprague: 'acspartapraha', celje: 'nkcelje', olympiakos: 'olympiacos',
    levskisofya: 'levskisofia', salzburg: 'rbsalzburg', ofigirit: 'oficrete', marsilya: 'marseille',
    lillestrm: 'lillestrom', lillestroem: 'lillestrom', midtjylland: 'midtjylland',
  };
  function findLogo(name, map) {
    if (!map || !name) return '';
    const k = norm(name);
    if (!k) return '';
    if (map[k]) return map[k];
    if (LOGO_ALIAS[k] && map[LOGO_ALIAS[k]]) return map[LOGO_ALIAS[k]];
    const keys = Object.keys(map);
    let hit = keys.find(x => Math.min(x.length, k.length) >= 4 && (x.startsWith(k) || k.startsWith(x)));
    if (hit) return map[hit];
    const toks = String(name).toLowerCase().replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ø/g, 'o').split(/[^a-z0-9]+/).filter(t => t.length >= 4);
    for (const t of toks) {
      hit = keys.find(x => x === t) || keys.find(x => x.includes(t) || t.includes(x));
      if (hit) return map[hit];
    }
    return '';
  }
  function crest(name, map, cls = '') {
    const url = safeUrl(findLogo(name, map));
    const letter = esc(String(name || '?').trim().charAt(0).toLocaleUpperCase('tr'));
    if (!url) return `<span class="crest ${cls}" aria-hidden="true"><span class="crest-txt">${letter}</span></span>`;
    return `<span class="crest ${cls}" aria-hidden="true"><img loading="lazy" alt="" src="${esc(url)}" onerror="this.remove()"><span class="crest-txt">${letter}</span></span>`;
  }
  function initialsOf(name) {
    const w = String(name || '?').trim().split(/\s+/).filter(Boolean);
    return (w.length > 1 ? w[0][0] + w[w.length - 1][0] : (w[0] || '?').slice(0, 2)).toLocaleUpperCase('tr');
  }
  function avatar(name, photo, cls = '') {
    const okPhoto = typeof photo === 'string' && /^img\//.test(safeUrl(photo));
    const img = okPhoto ? `<img loading="lazy" alt="" src="${esc(photo)}" onerror="this.remove()">` : '';
    return `<span class="avatar ${cls}">${img}<span class="avatar-txt">${esc(initialsOf(name))}</span></span>`;
  }

  function tourLogoPath(name) {
    const raw = String(name || '').toLocaleLowerCase('tr');
    const s = norm(name);
    if (!s) return '';
    if (/superlig|trendyol|tsl/.test(s) && !/basketbol/.test(s)) return 'img/turnuva/super-lig.svg';
    if (/avrupa|europa|uel/.test(s)) return 'img/turnuva/avrupa-ligi.svg';
    if (/basketbolsuper|turkiyesigorta|bsl/.test(s)) return 'img/turnuva/bsl.png';
    if (/euroleague|\bel\b/.test(raw) || /euroleague/.test(s)) return 'img/turnuva/euroleague.svg';
    if (/turkiyekupa|ziraat/.test(s) || /\btk\b/.test(raw)) return 'img/turnuva/turkiye-kupasi.png';
    if (/konferans|conference|uecl/.test(s)) return 'img/turnuva/konferans-ligi.svg';
    if (/sampiyonlar|champions|ucl/.test(s)) return 'img/turnuva/sampiyonlar-ligi.png';
    return '';
  }
  function tourLogo(name, cls = 'sm') {
    const path = tourLogoPath(name);
    if (!path) return '';
    return `<img class="tour-logo ${cls}" src="${esc(path)}" alt="${esc(name || '')}" title="${esc(name || '')}" loading="lazy">`;
  }
  function teamKeyAttr(sport, name) {
    if (!name) return '';
    return `data-team-key="${esc((sport || 'futbol') + ':' + String(name))}" role="button" tabindex="0"`;
  }
  function playerKeyAttr(sport, name) {
    if (!name) return '';
    return `data-player-key="${esc((sport || 'futbol') + ':' + String(name))}" role="button" tabindex="0"`;
  }

  const sportLabel = s => s === 'futbol' ? 'Futbol' : s === 'basketbol' ? 'Basketbol' : (s || '');
  const ligLabel = k => ({ sl: 'Süper Lig', uel: 'UEFA Avrupa Ligi', el: 'EuroLeague', bsl: 'Basketbol Süper Ligi' }[k] || k || '');

  // ---------- ortak bileşenler ----------
  function sectionTitle(title, hint = '') {
    return `<div class="section-title"><h2>${title}</h2>${hint ? `<span class="hint">${hint}</span>` : ''}</div>`;
  }
  function badge(res, cls = '') {
    return `<span class="badge ${resClass(res)} ${cls}">${esc(res || '–')}</span>`;
  }
  function formPills(seq, max = 6) {
    const arr = (seq || []).slice(-max);
    if (!arr.length) return '<span class="dim small">—</span>';
    return `<span class="form-pills" aria-label="Son ${arr.length} maç formu">${arr.map(r => `<span class="fpill ${resClass(r)}" title="${resWord(r)}">${esc(String(r).toUpperCase())}</span>`).join('')}</span>`;
  }
  function donut(percent100, label, color = 'gold', centerSub = '') {
    const p = Math.max(0, Math.min(100, +percent100 || 0));
    const r = 44, c = 2 * Math.PI * r;
    const dash = (c * p / 100).toFixed(1);
    return `<div class="donut ${color}" aria-label="${esc(label)} ${nf(p, 0)}%">
      <svg viewBox="0 0 108 108" aria-hidden="true">
        <circle cx="54" cy="54" r="${r}" class="donut-track"/>
        <circle cx="54" cy="54" r="${r}" class="donut-val" stroke-dasharray="${dash} ${c.toFixed(1)}" transform="rotate(-90 54 54)"/>
        <text x="54" y="${centerSub ? '50' : '54'}" text-anchor="middle" class="donut-num">${nf(p, 0)}%</text>
        <text x="54" y="${centerSub ? '66' : '70'}" text-anchor="middle" class="donut-lbl">${esc(label)}</text>
      </svg>${centerSub ? `<div class="donut-sub">${centerSub}</div>` : ''}</div>`;
  }
  const SEARCH_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.6-3.6"/></svg>';
  function searchBox(key, placeholder, aria = '') {
    const val = sq(key);
    return `<label class="search-box"><span class="search-ico">${SEARCH_ICON}</span><input type="search" data-search="${esc(key)}" value="${esc(val)}" placeholder="${esc(placeholder)}" aria-label="${esc(aria || placeholder)}" autocomplete="off" spellcheck="false"><button type="button" class="search-clear" data-clear-search="${esc(key)}" aria-label="Aramayı temizle" ${val ? '' : 'hidden'}>×</button></label>`;
  }
  function shootBars(pcts, opts = {}) {
    // pcts: { two, three, ft } 0..1 (null → —)
    const items = [
      ['two', '2S %', pcts.two, 'gold'],
      ['three', '3S %', pcts.three, 'teal'],
      ['ft', 'SA %', pcts.ft, 'gold-hi'],
    ];
    const compact = opts.compact ? ' compact' : '';
    return `<div class="shoot-bars${compact}">${items.map(([k, label, v, cls]) => {
      const p = v == null ? 0 : Math.max(0, Math.min(100, v * 100));
      return `<div class="shoot-row"><span class="shoot-k">${label}</span><span class="shoot-track"><span class="shoot-fill ${cls}" style="width:${p.toFixed(1)}%"></span></span><span class="shoot-v">${v == null ? '—' : pctOf(v, 1)}</span></div>`;
    }).join('')}</div>`;
  }
  function shootMini(pct) {
    if (pct == null || Number.isNaN(+pct)) return '<span class="dim">—</span>';
    const p = Math.max(0, Math.min(100, pct * 100));
    return `<span class="mini-bar" title="${nf(p, 1)}%"><span class="mini-bar-track"><span class="mini-bar-fill" style="width:${p.toFixed(1)}%"></span></span><span class="mini-bar-v">${nf(p, 1)}%</span></span>`;
  }
  function kpi(k, v, s = '', cls = '') {
    return `<div class="stat ${cls}"><div class="k">${esc(k)}</div><div class="v">${v}</div>${s ? `<div class="s">${s}</div>` : ''}</div>`;
  }
  function missingCard(file) {
    return `<div class="card error-card" role="alert"><h3>⚠ Veri yüklenemedi</h3><p class="small muted"><code>${esc(file)}</code> şu an okunamıyor veya bozuk döndü. Diğer bölümler çalışmaya devam eder.</p><div class="err-actions"><button type="button" class="btn-retry" data-action="refresh">↻ Yeniden Dene</button><span class="small dim">İnternet bağlantısını kontrol edip tekrar deneyebilirsiniz.</span></div></div>`;
  }
  function warningsList() {
    const w = [...loadErrors];
    const idx = D.index || {};
    (idx.errors || []).forEach(e => w.push('Drive: ' + (e && e.error ? e.error : String(e))));
    (idx.sources || []).forEach(s => { if (/^error/.test(s.status)) w.push(`${sportLabel(s.sport)} ${s.season || ''}: ${s.error || s.status}`); });
    (idx.leagues || []).forEach(l => { if (/^error/.test(l.status)) w.push(`Lig (${String(l.key || '').toUpperCase()}): ${l.error || l.status}`); });
    if (idx.api && idx.api.futbol && idx.api.futbol.error) w.push('ESPN: ' + idx.api.futbol.error);
    if (idx.api && idx.api.basketbol && idx.api.basketbol.error) w.push('EuroLeague: ' + idx.api.basketbol.error);
    return w;
  }

  // ---------- basketbol oyuncu istatistikleri ----------
  function basketbolPlayerStats(p) {
    const s = { m: 0, gs: 0, min: 0, pts: 0, reb: 0, ast: 0, stl: 0, to: 0, blk: 0, pir: 0, p2m: 0, p2a: 0, p3m: 0, p3a: 0, ftm: 0, fta: 0 };
    const num = v => (typeof v === 'number' ? v : (+v || 0));
    for (const g of p.games || []) {
      const min = parseMin(g['Dakika']);
      if (!(min > 0)) continue;
      s.m++; if (String(g['İLK 5']).toUpperCase() === 'Y') s.gs++;
      s.min += min; s.pts += num(g['Sayı']); s.reb += num(g['Total']); s.ast += num(g['AST']);
      s.stl += num(g['STL']); s.blk += num(g['Blocks F']); s.to += num(g['TO']); s.pir += num(g['PIR']);
      s.p2m += num(g['2P İsabet']); s.p2a += num(g['2P Deneme']); s.p3m += num(g['3P İsabet']); s.p3a += num(g['3P Deneme']);
      s.ftm += num(g['FT İsabet']); s.fta += num(g['FT Deneme']);
    }
    const div = k => (s.m ? s[k] / s.m : null);
    return {
      ...s, avgMin: div('min'), avgPts: div('pts'), avgReb: div('reb'), avgAst: div('ast'), avgStl: div('stl'),
      avgBlk: div('blk'), avgTo: div('to'), avgPir: div('pir'),
      p2p: s.p2a ? s.p2m / s.p2a : null, p3p: s.p3a ? s.p3m / s.p3a : null, ftp: s.fta ? s.ftm / s.fta : null,
    };
  }

  // ---------- veri türetimi (yükleme/refresh sonrası) ----------
  function buildDerived() {
    REFS.fPlayers = [];
    REFS.ligB = {};
    REFS.bm = new Map();
    if (D.futbol && Array.isArray(D.futbol.players)) {
      REFS.fPlayers = D.futbol.players.map((p, i) => ({
        ...p, _i: i, age: ageOfBorn(p.born), feeNum: feNum(p.fee), feeLabel: feeText(p.fee),
      }));
    }
    if (D.basketbol) {
      (D.basketbol.players || []).forEach((p, i) => { p._i = i; p.name = PN.toFirstLast(p.name); p._stats = basketbolPlayerStats(p); });
      REFS.bPlayers = D.basketbol.players || [];
      for (const p of D.basketbol.players || []) {
        for (const g of p.games || []) {
          const no = +g['S.N.'];
          if (!REFS.bm.has(no)) REFS.bm.set(no, []);
          REFS.bm.get(no).push({ p, g });
        }
      }
      for (const arr of REFS.bm.values()) {
        arr.sort((a, b) => (parseMin(b.g['Dakika']) > 0 ? 1 : 0) - (parseMin(a.g['Dakika']) > 0 ? 1 : 0) || (+b.g['PIR'] || 0) - (+a.g['PIR'] || 0));
      }
      if (D.basketbol.leaders) {
        for (const key of Object.keys(D.basketbol.leaders)) {
          const rows = D.basketbol.leaders[key];
          if (Array.isArray(rows)) rows.forEach(r => { r.name = PN.toFirstLast(r.name); });
        }
      }
      for (const m of D.basketbol.matches || []) {
        for (const arr of [m.leadersHome, m.leadersAway]) (arr || []).forEach(l => { l.n = PN.toFirstLast(l.n); });
      }
    }
    if (D.widget && D.widget.basketbol && D.widget.basketbol.leaders) {
      for (const g of Object.values(D.widget.basketbol.leaders)) (g.rows || []).forEach(r => { r.name = PN.toFirstLast(r.name); });
    }
    if (D.ligb) {
      for (const k of ['el', 'bsl']) {
        const L = D.ligb[k];
        if (L) L._players = PN.normalizeLeaguePlayers(L.players || []);
      }
    }
    if (D.apiB && Array.isArray(D.apiB.players)) D.apiB.players = PN.normalizeApiPlayers(D.apiB.players);
  }

  const CACHE_PREFIX = 'bjk_spor_cache_v1:';
  function validatePayload(key, data) {
    if (!data || typeof data !== 'object') return false;
    if (key === 'futbol') return Array.isArray(data.matches) && Array.isArray(data.players);
    if (key === 'basketbol') return Array.isArray(data.matches) && Array.isArray(data.players);
    if (key === 'widget') return !!(data.futbol || data.basketbol);
    if (key === 'index') return typeof data.updated === 'string' || Array.isArray(data.sources);
    if (key === 'ligf') return !!(data.sl || data.uel);
    if (key === 'ligb') return !!(data.el || data.bsl);
    if (key === 'apiF' || key === 'apiB') return Array.isArray(data.teamFixtures) || Array.isArray(data.leagues);
    if (key === 'kupa') return Array.isArray(data.matches);
    return true;
  }
  function cacheRead(file) {
    try {
      const raw = localStorage.getItem(CACHE_PREFIX + file);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed.data : null;
    } catch (e) { return null; }
  }
  function cacheWrite(file, data) {
    try {
      localStorage.setItem(CACHE_PREFIX + file, JSON.stringify({ savedAt: Date.now(), data }));
    } catch (e) { /* kota doluysa sessiz geç */ }
  }
  async function fetchJsonWithRetry(url, timeoutMs = 12000, retries = 1) {
    let lastErr;
    for (let attempt = 0; attempt <= retries; attempt++) {
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
      try {
        const res = await fetch(url, { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined });
        if (timer) clearTimeout(timer);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const text = await res.text();
        if (!text || text.trim().length < 2) throw new Error('Boş yanıt');
        return JSON.parse(text);
      } catch (err) {
        if (timer) clearTimeout(timer);
        lastErr = err && err.name === 'AbortError' ? new Error('Zaman aşımı') : err;
        if (attempt < retries) await new Promise(r => setTimeout(r, 450 * (attempt + 1)));
      }
    }
    throw lastErr || new Error('Bilinmeyen ağ hatası');
  }
  function dataFreshness() {
    const idx = D.index;
    if (!idx || !idx.updated) return { cls: 'err', label: 'Tarih bilinmiyor', ageH: null };
    const dt = toDate(idx.updated);
    if (!dt) return { cls: 'err', label: 'Geçersiz tarih', ageH: null };
    const ageH = (Date.now() - dt.getTime()) / 3600000;
    if (ageH > 24) return { cls: 'stale', label: 'Güncelleme gecikmeli', ageH };
    return { cls: 'ok', label: 'Güncel', ageH };
  }

  async function loadAll(bust = false) {
    loadErrors.length = 0;
    state.cacheUsed = [];
    const entries = Object.entries(FILES);
    await Promise.allSettled(entries.map(async ([file, key]) => {
      try {
        const url = './data/' + file + (bust ? '?t=' + Date.now() : '');
        const json = await fetchJsonWithRetry(url, 12000, 1);
        if (!validatePayload(key, json)) throw new Error('Beklenmeyen veri şeması');
        D[key] = json;
        cacheWrite(file, json);
      } catch (e) {
        const stale = cacheRead(file);
        if (stale && validatePayload(key, stale)) {
          D[key] = stale;
          state.cacheUsed.push(file);
          loadErrors.push(`${file} yenilenemedi (${e.message}) — önbellek kullanılıyor`);
        } else {
          D[key] = null;
          loadErrors.push(`${file} yüklenemedi (${e.message})`);
        }
      }
    }));
    buildDerived();
  }

  // ---------- geri sayım ----------
  function countdownInner(iso) {
    const target = toDate(iso);
    if (!target) return '<span class="cd-done">Tarih yok</span>';
    const diff = target.getTime() - Date.now();
    if (diff <= 0) return '<span class="cd-live"><i class="live-dot"></i>Başladı</span>';
    const d = Math.floor(diff / 86400000);
    const h = Math.floor((diff % 86400000) / 3600000);
    const m = Math.floor((diff % 3600000) / 60000);
    const s = Math.floor((diff % 60000) / 1000);
    const box = (v, l) => `<span class="cd-box"><b class="cd-num">${String(v).padStart(2, '0')}</b><span class="cd-lbl">${l}</span></span>`;
    return (d > 0 ? box(d, 'gün') : '') + box(h, 'sa') + box(m, 'dk') + box(s, 'sn');
  }
  function countdownBlock(iso) {
    return `<div class="countdown-wrap"><span class="eyebrow">Başlamasına kalan</span><div class="countdown" data-deadline="${esc(iso || '')}">${countdownInner(iso)}</div></div>`;
  }
  function updateCountdowns() {
    document.querySelectorAll('.countdown[data-deadline]').forEach(el => {
      if (!el.dataset.deadline) return;
      const next = countdownInner(el.dataset.deadline);
      if (el._last !== next) { el.innerHTML = next; el._last = next; }
    });
  }

  // ---------- SVG GRAFİKLER (dış kütüphane yok) ----------
  const CHARTS = { trendf: null, basket: null, scatter: null };

  function trendTipHtml(p) {
    const score = p.home ? `${p.gf}–${p.ga}` : `${p.ga}–${p.gf}`;
    return `<b>#${p.no} · ${dayLabel(p.date, false)}</b><span class="tip-opp">${p.home ? 'Ev' : 'Dep'} · ${esc(p.opp)} · <b class="tip-score">${score}</b> ${esc(p.res)}</span><span class="tip-side">Puan <b>${p.cumP}</b></span><span class="tip-side">Gol farkı <b>${p.cumGD > 0 ? '+' : ''}${p.cumGD}</b></span>`;
  }

  function trendFChart(F) {
    const ms = (F.matches || []).slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.No || 0) - (b.No || 0)));
    let cumP = 0, cumGD = 0;
    const pts = ms.map((m, i) => {
      cumP += +m.Puan || 0; cumGD += (+m.Atılan || 0) - (+m.Yenilen || 0);
      return {
        i, date: m.date, no: m.No || i + 1, opp: m.Rakip, org: m.Organizasyon,
        home: norm(m.Saha).startsWith('ic'), gf: +m.Atılan || 0, ga: +m.Yenilen || 0, res: m.Sonuç,
        cumP, cumGD,
      };
    });
    const n = pts.length;
    if (!n) return '<div class="card"><p class="dim small">Maç verisi yok.</p></div>';
    const W = 840, H = 286, padL = 46, padR = 52, padT = 22, padB = 42;
    const pw = W - padL - padR, ph = H - padT - padB;
    const maxP = Math.max(10, Math.ceil(Math.max(...pts.map(p => p.cumP)) / 10) * 10);
    const gdMinRaw = Math.min(0, ...pts.map(p => p.cumGD));
    const gdMaxRaw = Math.max(10, ...pts.map(p => p.cumGD));
    const gdMin = Math.floor(gdMinRaw / 10) * 10;
    const gdMax = Math.ceil(gdMaxRaw / 10) * 10 || 10;
    const x = i => padL + (n > 1 ? (i / (n - 1)) * pw : pw / 2);
    const yP = v => padT + (1 - (v / (maxP || 1))) * ph;
    const yG = v => padT + (1 - ((v - gdMin) / ((gdMax - gdMin) || 1))) * ph;
    const line = (arr, yFn) => arr.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${yFn(p).toFixed(1)}`).join(' ');
    const area = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${yP(p.cumP).toFixed(1)}`).join(' ') + ` L${x(n - 1).toFixed(1)},${(padT + ph).toFixed(1)} L${x(0).toFixed(1)},${(padT + ph).toFixed(1)} Z`;
    const grid = [0, 0.25, 0.5, 0.75, 1].map(f => {
      const gy = padT + f * ph;
      const pLab = Math.round((1 - f) * maxP);
      const gLab = Math.round(gdMax - f * (gdMax - gdMin));
      return `<line x1="${padL}" y1="${gy.toFixed(1)}" x2="${W - padR}" y2="${gy.toFixed(1)}" class="chart-grid"/>
        <text x="${padL - 8}" y="${(gy + 3.5).toFixed(1)}" text-anchor="end" class="chart-axis lbl-pts">${pLab}</text>
        <text x="${W - padR + 8}" y="${(gy + 3.5).toFixed(1)}" text-anchor="start" class="chart-axis lbl-gd">${gLab > 0 ? '+' : ''}${gLab}</text>`;
    }).join('');
    const step = Math.max(1, Math.ceil(n / 7));
    const xlabs = pts.map((p, i) => (i % step === 0 || i === n - 1) ? `<text x="${x(i).toFixed(1)}" y="${H - 14}" text-anchor="middle" class="chart-axis">${fDay.format(toDate(p.date))}</text>` : '').join('');
    const hitW = n > 1 ? pw / (n - 1) : pw;
    const hits = pts.map((p, i) => `<rect class="chart-hit" data-chart="trendf" data-i="${i}" x="${Math.max(padL, x(i) - hitW / 2).toFixed(1)}" y="${padT}" width="${hitW.toFixed(1)}" height="${ph}" fill="transparent"/>`).join('');
    const dotsP = pts.map((p, i) => `<circle class="pt-dot pts" data-series="pts" cx="${x(i).toFixed(1)}" cy="${yP(p.cumP).toFixed(1)}" r="3.1"/>`).join('');
    const dotsG = pts.map((p, i) => `<circle class="pt-dot gd" data-series="gd" cx="${x(i).toFixed(1)}" cy="${yG(p.cumGD).toFixed(1)}" r="3.1"/>`).join('');
    const last = pts[n - 1];
    CHARTS.trendf = { pts, x, yP, yG };
    return `<div class="trend-wrap t-${esc(state.fTrend)}">
      <div class="chart-toolbar">
        <div class="chart-legend">
          <span class="lg-item pts"><i></i>Kümülatif puan <small>(sol eksen)</small></span>
          <span class="lg-item gd"><i></i>Kümülatif gol farkı <small>(sağ eksen)</small></span>
        </div>
        <div class="chip-row">
          <button type="button" class="chip small ${state.fTrend === 'both' ? 'active' : ''}" data-ftrend="both">İkisi</button>
          <button type="button" class="chip small ${state.fTrend === 'pts' ? 'active' : ''}" data-ftrend="pts">Puan</button>
          <button type="button" class="chip small ${state.fTrend === 'gd' ? 'active' : ''}" data-ftrend="gd">Gol farkı</button>
        </div>
      </div>
      <div class="chart-readout" id="trendf-readout">${trendTipHtml(last)}</div>
      <div class="chart-scroll"><svg class="chart-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="28 maçlık kümülatif puan ve gol farkı grafiği">
        <defs>
          <linearGradient id="gradPts" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#D9BA6A" stop-opacity=".26"/>
            <stop offset="100%" stop-color="#D9BA6A" stop-opacity="0"/>
          </linearGradient>
        </defs>
        ${grid}
        <text x="${padL - 8}" y="${padT - 7}" text-anchor="end" class="chart-axis-title lbl-pts">Puan</text>
        <text x="${W - padR + 8}" y="${padT - 7}" text-anchor="start" class="chart-axis-title lbl-gd">Fark</text>
        <path d="${area}" fill="url(#gradPts)" class="area-pts" data-series="pts"/>
        <path d="${line(pts, p => yP(p.cumP))}" class="chart-line pts" data-series="pts"/>
        <path d="${line(pts, p => yG(p.cumGD))}" class="chart-line gd" data-series="gd"/>
        ${dotsP}${dotsG}
        <circle id="trendf-marker-pts" class="pt-marker pts" data-series="pts" r="5.5" cx="${x(n - 1).toFixed(1)}" cy="${yP(last.cumP).toFixed(1)}"/>
        <circle id="trendf-marker-gd" class="pt-marker gd" data-series="gd" r="5.5" cx="${x(n - 1).toFixed(1)}" cy="${yG(last.cumGD).toFixed(1)}"/>
        ${hits}${xlabs}
      </svg></div>
      <p class="chart-note">Bir maçın üzerine gelin/dokunun: rakip, skor, kümülatif puan ve gol farkı okunur. Noktalar kronolojik 28 maçı gösterir.</p>
    </div>`;
  }

  function basketTipHtml(p) {
    return `<b>#${p.no} · ${dayLabel(p.date, false)}</b><span class="tip-opp">${p.home ? 'Ev' : 'Dep'} · ${esc(p.opp)} · <b class="tip-score">${p.home ? `${p.pts}–${p.opp2}` : `${p.opp2}–${p.pts}`}</b> ${esc(p.res)}</span><span class="tip-side">Atılan <b>${p.pts}</b></span><span class="tip-side">Yenilen <b>${p.opp2}</b></span><span class="tip-side">Fark <b>${p.margin > 0 ? '+' : ''}${p.margin}</b></span>`;
  }

  function basketbolChart(B) {
    const ms = (B.matches || []).slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.no || 0) - (b.no || 0)));
    const pts = ms.map((m, i) => ({
      i, no: m.no || i + 1, date: m.date, opp: m.rival, pts: +m.pts || 0, opp2: +m.opp || 0,
      margin: (+m.pts || 0) - (+m.opp || 0), res: m.res, home: !!m.bjkHome,
    }));
    const n = pts.length;
    if (!n) return '<div class="card"><p class="dim small">Maç verisi yok.</p></div>';
    const W = 840, H = 312, padL = 44, padR = 18, padT = 18, padB = 36, gap = 22;
    const pw = W - padL - padR;
    const lineH = 166, barH = 58;
    const lineTop = padT, barTop = padT + lineH + gap, barMid = barTop + barH / 2;
    const allVals = pts.flatMap(p => [p.pts, p.opp2]);
    const vMin = Math.max(0, Math.floor((Math.min(...allVals) - 6) / 10) * 10);
    const vMax = Math.ceil((Math.max(...allVals) + 6) / 10) * 10;
    const maxAbs = Math.max(10, Math.ceil(Math.max(...pts.map(p => Math.abs(p.margin))) / 10) * 10);
    const x = i => padL + (n > 1 ? (i / (n - 1)) * pw : pw / 2);
    const yV = v => lineTop + (1 - ((v - vMin) / ((vMax - vMin) || 1))) * lineH;
    const yM = m => barMid - (m / maxAbs) * (barH / 2);
    const line = key => pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${yV(p[key]).toFixed(1)}`).join(' ');
    const grid = [0, 0.5, 1].map(f => {
      const gy = lineTop + f * lineH; const lab = Math.round(vMax - f * (vMax - vMin));
      return `<line x1="${padL}" y1="${gy.toFixed(1)}" x2="${W - padR}" y2="${gy.toFixed(1)}" class="chart-grid"/><text x="${padL - 8}" y="${(gy + 3.5).toFixed(1)}" text-anchor="end" class="chart-axis">${lab}</text>`;
    }).join('');
    const zeroLine = `<line x1="${padL}" y1="${barMid.toFixed(1)}" x2="${W - padR}" y2="${barMid.toFixed(1)}" class="chart-zero"/>`;
    const step = Math.max(1, Math.ceil(n / 8));
    const xlabs = pts.map((p, i) => (i % step === 0 || i === n - 1) ? `<text x="${x(i).toFixed(1)}" y="${H - 12}" text-anchor="middle" class="chart-axis">${fDay.format(toDate(p.date))}</text>` : '').join('');
    const bw = Math.max(4, Math.min(14, pw / Math.max(1, n) * 0.55));
    const bars = pts.map((p, i) => {
      const y = p.margin >= 0 ? yM(p.margin) : barMid;
      const h = Math.abs(yM(p.margin) - barMid);
      return `<rect class="margin-bar ${p.margin >= 0 ? 'pos' : 'neg'}" x="${(x(i) - bw / 2).toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, h).toFixed(1)}" rx="2"/>`;
    }).join('');
    const dotsPts = pts.map((p, i) => `<circle class="pt-dot pts" cx="${x(i).toFixed(1)}" cy="${yV(p.pts).toFixed(1)}" r="2.8"/>`).join('');
    const dotsOpp = pts.map((p, i) => `<circle class="pt-dot gd" cx="${x(i).toFixed(1)}" cy="${yV(p.opp2).toFixed(1)}" r="2.8"/>`).join('');
    const hitW = n > 1 ? pw / (n - 1) : pw;
    const hits = pts.map((p, i) => `<rect class="chart-hit" data-chart="basket" data-i="${i}" x="${Math.max(padL, x(i) - hitW / 2).toFixed(1)}" y="${lineTop}" width="${hitW.toFixed(1)}" height="${(barTop + barH - lineTop).toFixed(1)}" fill="transparent"/>`).join('');
    const last = pts[n - 1];
    CHARTS.basket = { pts, x, yV, yM, barMid, lineTop, bottom: barTop + barH };
    return `<div class="chart-toolbar">
        <div class="chart-legend">
          <span class="lg-item pts"><i></i>Atılan sayı</span>
          <span class="lg-item gd"><i></i>Yenilen sayı</span>
          <span class="lg-item bar"><i></i>Fark (alt eksen; yeşil kazandı, kırmızı kaybetti)</span>
        </div>
      </div>
      <div class="chart-readout" id="basketbol-readout">${basketTipHtml(last)}</div>
      <div class="chart-scroll"><svg class="chart-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="30 maçta atılan-yenilen sayı ve sayı farkı grafiği">
        ${grid}${zeroLine}
        <line id="bchart-cross" class="chart-cross" x1="${x(n - 1).toFixed(1)}" y1="${lineTop}" x2="${x(n - 1).toFixed(1)}" y2="${(barTop + barH).toFixed(1)}"/>
        <path d="${line('pts')}" class="chart-line pts"/>
        <path d="${line('opp2')}" class="chart-line gd"/>
        ${dotsPts}${dotsOpp}${bars}
        ${hits}${xlabs}
      </svg></div>
      <p class="chart-note">Üstte atılan/yenilen sayı çizgileri, altta maç başına sayı farkı çubukları. Bir maça gelin/dokunun.</p>`;
  }

  function scatterTipHtml(d, xLabel, yLabel, rankX, rankY) {
    return `<b>${esc(d.team)}</b><span class="tip-side">${esc(xLabel)} <b>${numOr(d.x, 1)}</b>${rankX ? ` <small>(${rankX}. sıra)</small>` : ''}</span><span class="tip-side">${esc(yLabel)} <b>${numOr(d.y, 1)}</b>${rankY ? ` <small>(${rankY}. sıra)</small>` : ''}</span>`;
  }

  function scatterLig(L, key, map) {
    const cols = (L.cols || []).filter(c => c !== 'Arma' && c !== 'Rakip arması' && (L.teams || []).some(t => typeof (t.sum || {})[c] === 'number'));
    if (!cols.length) return '<p class="dim small">Sayısal metrik yok.</p>';
    let sc = state.fScatter[key];
    if (!sc || !cols.includes(sc.x) || !cols.includes(sc.y)) { sc = { x: cols.includes('xG') ? 'xG' : cols[0], y: cols.includes('Atılan') ? 'Atılan' : cols[1] || cols[0] }; state.fScatter[key] = sc; }
    const all = (L.teams || []).map(t => ({ team: t.team, x: (t.sum || {})[sc.x], y: (t.sum || {})[sc.y], m: t.m })).filter(d => typeof d.x === 'number' && typeof d.y === 'number');
    const n = all.length;
    if (!n) return '<p class="dim small">Bu metrikler için veri yok.</p>';
    const W = 660, H = 388, padL = 58, padR = 22, padT = 24, padB = 54;
    const pw = W - padL - padR, ph = H - padT - padB;
    const xs = all.map(d => d.x), ys = all.map(d => d.y);
    let xMin = Math.min(...xs), xMax = Math.max(...xs), yMin = Math.min(...ys), yMax = Math.max(...ys);
    const xPad = (xMax - xMin) * 0.12 || Math.abs(xMax) * 0.2 || 1;
    const yPad = (yMax - yMin) * 0.14 || Math.abs(yMax) * 0.2 || 1;
    xMin -= xPad; xMax += xPad; yMin -= yPad; yMax += yPad;
    const X = v => padL + ((v - xMin) / ((xMax - xMin) || 1)) * pw;
    const Y = v => padT + (1 - ((v - yMin) / ((yMax - yMin) || 1))) * ph;
    const tickFmt = v => Math.abs(v) >= 100 ? int(v) : (Math.abs(v) >= 10 ? nf(v, 1) : nf(v, 2));
    const gridX = [0, 0.25, 0.5, 0.75, 1].map(f => {
      const gx = padL + f * pw; const v = xMin + f * (xMax - xMin);
      return `<line x1="${gx.toFixed(1)}" y1="${padT}" x2="${gx.toFixed(1)}" y2="${H - padB}" class="chart-grid"/><text x="${gx.toFixed(1)}" y="${H - padB + 18}" text-anchor="middle" class="chart-axis">${tickFmt(v)}</text>`;
    }).join('');
    const gridY = [0, 0.25, 0.5, 0.75, 1].map(f => {
      const gy = padT + f * ph; const v = yMax - f * (yMax - yMin);
      return `<line x1="${padL}" y1="${gy.toFixed(1)}" x2="${W - padR}" y2="${gy.toFixed(1)}" class="chart-grid"/><text x="${padL - 8}" y="${(gy + 3.5).toFixed(1)}" text-anchor="end" class="chart-axis">${tickFmt(v)}</text>`;
    }).join('');
    const rankOf = (metric, val) => 1 + all.filter(d => (metric === 'x' ? d.x : d.y) > val).length;
    const data = all.map(d => ({ ...d, rankX: rankOf('x', d.x), rankY: rankOf('y', d.y) }));
    data.sort((a, b) => (isBJK(a.team) ? 1 : 0) - (isBJK(b.team) ? 1 : 0));
    const labelSet = new Set(data.filter((d, i) => isBJK(d.team) || i < 3 || d.rankY === 1 || d.rankX === 1).map(d => d.team));
    // data-i'yi all sırasına göre tutarlı yap
    const indexed = all.map((d, i) => ({ ...d, i, rankX: rankOf('x', d.x), rankY: rankOf('y', d.y) }));
    CHARTS.scatter = { data: indexed, sc };
    const bjkD = indexed.find(d => isBJK(d.team)) || indexed[0];
    const hitMap = new Map(indexed.map(d => [d.team, d]));
    const dots = indexed.slice().sort((a, b) => (isBJK(a.team) ? 1 : 0) - (isBJK(b.team) ? 1 : 0)).map(d => {
      const bjk = isBJK(d.team); const cx = X(d.x).toFixed(1), cy = Y(d.y).toFixed(1);
      const lbl = labelSet.has(d.team) ? `<text x="${(+cx + (bjk ? 9 : 7)).toFixed(1)}" y="${(+cy - 7).toFixed(1)}" class="scatter-lbl ${bjk ? 'bjk' : ''}">${esc(d.team)}</text>` : '';
      return `<g class="scatter-g ${bjk ? 'bjk' : ''}"><circle class="scatter-dot ${bjk ? 'bjk' : ''}" cx="${cx}" cy="${cy}" r="${bjk ? 7 : 5}"/><circle class="scatter-hit" data-chart="scatter" data-i="${d.i}" cx="${cx}" cy="${cy}" r="13" fill="transparent"/>${lbl}</g>`;
    }).join('');
    return `<div class="chart-toolbar">
        <div class="scatter-selects">
          <label>X ekseni <select data-set="fScatterX">${cols.map(c => `<option value="${esc(c)}" ${c === sc.x ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
          <label>Y ekseni <select data-set="fScatterY">${cols.map(c => `<option value="${esc(c)}" ${c === sc.y ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
        </div>
      </div>
      <div class="chart-readout" id="scatter-readout">${scatterTipHtml(bjkD, sc.x, sc.y, bjkD.rankX, bjkD.rankY)}</div>
      <div class="chart-scroll"><svg class="chart-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${esc(sc.y)} ile ${esc(sc.x)} saçılım grafiği">
        ${gridX}${gridY}
        <text x="${W / 2}" y="${H - 10}" text-anchor="middle" class="chart-axis-title">${esc(sc.x)} →</text>
        <text x="14" y="${padT + ph / 2}" text-anchor="middle" transform="rotate(-90 14 ${padT + ph / 2})" class="chart-axis-title">${esc(sc.y)} →</text>
        ${dots}
      </svg></div>
      <p class="chart-note">Her nokta bir takım; altın nokta Beşiktaş. Eksen metriklerini değiştirip tüm takımları karşılaştırın.</p>`;
  }

  function showTrendTip(i) {
    const C = CHARTS.trendf; if (!C || !C.pts[i]) return;
    const p = C.pts[i];
    const ro = $('#trendf-readout'); if (ro) ro.innerHTML = trendTipHtml(p);
    const mp = $('#trendf-marker-pts'), mg = $('#trendf-marker-gd');
    if (mp) { mp.setAttribute('cx', C.x(i).toFixed(1)); mp.setAttribute('cy', C.yP(p.cumP).toFixed(1)); }
    if (mg) { mg.setAttribute('cx', C.x(i).toFixed(1)); mg.setAttribute('cy', C.yG(p.cumGD).toFixed(1)); }
  }
  function showBasketTip(i) {
    const C = CHARTS.basket; if (!C || !C.pts[i]) return;
    const p = C.pts[i];
    const ro = $('#basketbol-readout'); if (ro) ro.innerHTML = basketTipHtml(p);
    const cr = $('#bchart-cross'); if (cr) { cr.setAttribute('x1', C.x(i).toFixed(1)); cr.setAttribute('x2', C.x(i).toFixed(1)); }
  }
  function showScatterTip(i) {
    const C = CHARTS.scatter; if (!C || !C.data[i]) return;
    const d = C.data[i];
    const ro = $('#scatter-readout'); if (ro) ro.innerHTML = scatterTipHtml(d, C.sc.x, C.sc.y, d.rankX, d.rankY);
  }

  // ---------- GENEL BAKIŞ ----------
  function posChips(w) {
    const out = [];
    for (const t of (w.tables || [])) {
      const r = (t.rows || []).find(x => isBJK(x.team));
      if (!r) continue;
      const detail = r.pts != null ? `${r.pts} puan · ${r.w ?? '—'}G ${r.d ?? 0}B ${r.l ?? '—'}M` : `${r.w ?? '—'}G ${r.l ?? '—'}M`;
      out.push(`<span class="pos-chip"><b>${r.pos}.</b> ${esc(t.name)} <small>${detail}</small></span>`);
    }
    return out.length ? `<div class="pos-chips">${out.join('')}</div>` : '';
  }

  function currentWinStreak(seq) {
    if (!seq.length) return 0;
    const last = seq[seq.length - 1]; let c = 0;
    for (let i = seq.length - 1; i >= 0 && seq[i] === last; i--) c++;
    return last === 'G' ? c : 0;
  }
  function currentUnbeaten(seq) {
    let c = 0;
    for (let i = seq.length - 1; i >= 0 && seq[i] !== 'M'; i--) c++;
    return c;
  }

  function heroSideData(sport, w) {
    if (sport === 'futbol' && D.futbol) {
      const M = (D.futbol.matches || []).slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.No || 0) - (b.No || 0)));
      const seq = M.map(m => m.Sonuç);
      const g = seq.filter(x => x === 'G').length, d = seq.filter(x => x === 'B').length, l = seq.filter(x => x === 'M').length;
      const n = M.length;
      const pts = M.reduce((a, m) => a + (+m.Puan || 0), 0);
      const gf = M.reduce((a, m) => a + (+m.Atılan || 0), 0), ga = M.reduce((a, m) => a + (+m.Yenilen || 0), 0);
      const lastM = M[n - 1] || {};
      const scorer = (((w.leaders || {}).gol || {}).rows || [])[0];
      return {
        n, seq, g, d, l, winRate: n ? g / n * 100 : 0,
        tiles: [
          ['Puan / maç', nf(n ? pts / n : 0, 2)],
          ['Gol / maç', nf(n ? gf / n : 0, 2)],
          ['Gol farkı', (gf - ga > 0 ? '+' : '') + (gf - ga)],
          ['Yenilmezlik', (lastM['Yenilmezlik serisi'] != null ? lastM['Yenilmezlik serisi'] : currentUnbeaten(seq)) + ' maç'],
        ],
        star: scorer ? { label: 'Gol kralı', name: scorer.name, val: int(scorer.v) + ' gol' } : null,
        record: `${g}G ${d}B ${l}M · ${M.length} maç`,
      };
    }
    if (sport === 'basketbol' && D.basketbol) {
      const M = (D.basketbol.matches || []).slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.no || 0) - (b.no || 0)));
      const seq = M.map(m => m.res);
      const g = seq.filter(x => x === 'G').length, l = seq.filter(x => x === 'M').length, d = seq.length - g - l;
      const n = M.length;
      const pf = M.reduce((a, m) => a + (+m.pts || 0), 0), pa = M.reduce((a, m) => a + (+m.opp || 0), 0);
      const scorer = (((w.leaders || {}).sayi || {}).rows || [])[0];
      return {
        n, seq, g, d, l, winRate: n ? g / n * 100 : 0,
        tiles: [
          ['Sayı ort.', nf(n ? pf / n : 0, 1)],
          ['Yenilen ort.', nf(n ? pa / n : 0, 1)],
          ['Sayı farkı', ((pf - pa) > 0 ? '+' : '') + nf((pf - pa) / (n || 1), 1)],
          ['Galibiyet serisi', currentWinStreak(seq) + ' maç'],
        ],
        star: scorer ? { label: 'Sayı kralı', name: scorer.name, val: int(scorer.v) + ' sayı · ' + nf(scorer.avg, 1) + ' ort.' } : null,
        record: `${g}G ${l}M · ${M.length} maç`,
      };
    }
    return { n: 0, seq: [], g: 0, d: 0, l: 0, winRate: 0, tiles: [], star: null, record: '' };
  }

  function prettyTeam(n) {
    const map = { 'Goztepe': 'Göztepe', 'Fenerbahce Tarfin Istanbul': 'Fenerbahçe Tarfin İstanbul', 'FC Bayern Munich': 'Bayern Münih' };
    return map[n] || String(n || '');
  }

  // Uzun resmî kulüp unvanlarını çekmecede sadeleştir (parantezli dernek/şirket ekleri ve kuyruklar).
  function cleanClubName(name, team) {
    let s = String(name || team || '').replace(/\s+/g, ' ').trim();
    s = s.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
    s = s.replace(/\s+(Spor Kulübü|Futbol Kulübü|Basketbol Kulübü|Kulübü|A\.Ş\.|S\.A\.D\.|S\.p\.A\.|e\.V\.|a\.s\.)$/i, '').trim();
    if (team && s.length > String(team).length + 18) return String(team);
    return s || String(team || '');
  }

  // Genel Bakış hero: yerel SVG TAMGA geometrik deseni (altın futbol / turkuaz basketbol, dış CDN yok).
  function heroPattern(sport) {
    const c = sport === 'futbol' ? '#C4A459' : '#267B7B';
    return `<svg class="hero-pattern" aria-hidden="true" viewBox="0 0 640 360" preserveAspectRatio="xMaxYMid slice">
      <defs><pattern id="tamga-${sport}" width="72" height="72" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <path d="M36 6 L66 36 L36 66 L6 36 Z" fill="none" stroke="${c}" stroke-opacity=".16"/>
        <path d="M36 20 L52 36 L36 52 L20 36 Z" fill="none" stroke="${c}" stroke-opacity=".10"/>
        <circle cx="36" cy="36" r="2.4" fill="${c}" fill-opacity=".22"/>
      </pattern></defs>
      <rect width="640" height="360" fill="url(#tamga-${sport})"/>
      <path d="M470 300 L560 210 L650 300 L560 390 Z" fill="none" stroke="${c}" stroke-opacity=".20" stroke-width="1.4"/>
      <path d="M505 300 L560 245 L615 300 L560 355 Z" fill="none" stroke="${c}" stroke-opacity=".13"/>
    </svg>`;
  }

  // Futbol hero dikey denge: son 5 maç gol trendi (mini çubuklar).
  function goalTrendHtml() {
    const M = ((D.futbol && D.futbol.matches) || []).slice(-5);
    if (!M.length) return '';
    const max = Math.max(3, ...M.map(m => Math.max(+m.Atılan || 0, +m.Yenilen || 0)));
    const bars = M.map(m => {
      const gf = +m.Atılan || 0, ga = +m.Yenilen || 0;
      return `<span class="gt-col" title="${esc(m.Rakip || '')} ${gf}–${ga}"><span class="gt-bars"><i class="gt-gf" style="height:${Math.round(gf / max * 100)}%"></i><i class="gt-ga" style="height:${Math.round(ga / max * 100)}%"></i></span><small>${gf}–${ga}</small></span>`;
    }).join('');
    return `<div class="goal-trend"><span class="eyebrow">Son 5 maç · gol trendi</span><div class="gt-row">${bars}</div><div class="gt-legend"><span><i class="gt-dot gf"></i>Atılan</span><span><i class="gt-dot ga"></i>Yenilen</span></div></div>`;
  }

  function heroScoreboard(sport) {
    const w = D.widget && D.widget[sport];
    if (!w) return '';
    const isF = sport === 'futbol';
    const map = (D.widget && (isF ? D.widget.logos : D.widget.logosB)) || {};
    const nexts = (w.next || []).slice().sort((a, b) => (a.date < b.date ? -1 : 1));
    const now = Date.now();
    const next = nexts.find(x => { const d = toDate(x.date); return d && d.getTime() > now - 3 * 3600e3; }) || nexts[nexts.length - 1];
    const pendingLatest = w.pendingLatest || (D[sport] && D[sport].pendingLatest) || null;
    const last = (w.results || [])[0];
    const side = heroSideData(sport, w);
    const color = isF ? 'gold' : 'teal';
    const bjkName = isF ? 'Beşiktaş' : 'Beşiktaş Fuzul İstanbul';
    const vs = next ? (next.home
      ? `<span class="mu-team"><span class="mu-crest">${crest(BJK, map, 'lg')}</span><b>Beşiktaş</b></span><span class="mu-vs">vs</span><span class="mu-team"><b>${esc(prettyTeam(next.rival))}</b><span class="mu-crest">${crest(next.rival, map, 'lg')}</span></span>`
      : `<span class="mu-team"><span class="mu-crest">${crest(next.rival, map, 'lg')}</span><b>${esc(prettyTeam(next.rival))}</b></span><span class="mu-vs">vs</span><span class="mu-team"><b>Beşiktaş</b><span class="mu-crest">${crest(BJK, map, 'lg')}</span></span>`) : '';
    const nextHtml = next ? `<div class="next-panel">
        <div class="panel-head"><span class="eyebrow">Sıradaki maç</span><span class="mini-badges">${next.league ? `<span class="badge ghost sm">${esc(next.league)}</span>` : ''}${next.round ? `<span class="badge ghost sm">${esc(next.round)}</span>` : ''}</span></div>
        <div class="matchup">${vs}</div>
        <div class="meta-row">
          <span>🗓 ${next.hasTime === false ? dayLabel(next.date, true) + ' · saat yok' : dayTimeLabel(next.date)}</span>
          <span>${next.home ? '🏠 Ev sahibi' : '✈️ Deplasman'}</span>
          ${next.venue ? `<span>📍 ${esc(next.venue)}</span>` : ''}
        </div>
        ${next.hasTime === false ? '' : countdownBlock(next.date)}
      </div>` : '<div class="next-panel"><span class="eyebrow">Sıradaki maç</span><p class="muted small" style="margin-top:6px">Sıradaki maç bilgisi yok.</p></div>';
    const scoreTxt = String(last && last.score || '').replace('-', '–');
    const lastHtml = pendingLatest ? `<div class="last-panel">
        <div class="panel-head"><span class="eyebrow">Son maç</span><span class="badge warn sm">${esc(pendingLatest.statusNote || 'Sonuç bekleniyor')}</span></div>
        <div class="last-match">
          <span class="last-team">${crest(BJK, map)}<b>Beşiktaş</b></span>
          <span class="last-score">—</span>
          <span class="last-team"><b>${esc(prettyTeam(pendingLatest.rival))}</b>${crest(pendingLatest.rival, map)}</span>
        </div>
        <div class="meta-row"><span>${dayTimeLabel(pendingLatest.dateTime || pendingLatest.date)}</span>${pendingLatest.competition ? `<span>${esc(pendingLatest.competition)}</span>` : ''}<span>${pendingLatest.home === false ? 'Deplasman' : 'Ev sahibi'}</span></div>
      </div>` : (last ? `<div class="last-panel">
        <div class="panel-head"><span class="eyebrow">Son maç</span>${badge(last.res)}</div>
        <div class="last-match">
          <span class="last-team">${crest(BJK, map)}<b>Beşiktaş</b></span>
          <span class="last-score">${esc(scoreTxt)}</span>
          <span class="last-team"><b>${esc(prettyTeam(last.rival))}</b>${crest(last.rival, map)}</span>
        </div>
        <div class="meta-row"><span>${dayLabel(last.date)}</span>${last.org ? `<span>${esc(last.org)}${last.round ? ' · ' + esc(last.round) : ''}</span>` : ''}<span>${last.home === false ? 'Deplasman' : 'Ev sahibi'}</span></div>
      </div>` : '');
    const starHtml = side.star ? `<div class="hero-star"><span class="eyebrow">${esc(side.star.label)}</span><b>${esc(PN.toFirstLast(side.star.name))}</b><small>${esc(side.star.val)}</small></div>` : '';
    return `<article class="hero-card ${sport}">
      ${heroPattern(sport)}
      <div class="hero-glow" aria-hidden="true"></div>
      <div class="hero-head">
        <span class="sport-emblem" aria-hidden="true">${isF ? '⚽' : '🏀'}</span>
        <div class="hero-title">
          <h2>${isF ? 'Futbol' : 'Basketbol'}</h2>
          <p class="sub">${isF ? 'Süper Lig &amp; UEFA Avrupa Ligi' : 'EuroLeague &amp; Basketbol Süper Ligi'} · ${esc(w.season || '2026–27')}</p>
        </div>
        ${posChips(w)}
      </div>
      <div class="hero-body">
        <div class="hero-main">
          ${nextHtml}
          ${lastHtml}
          ${isF ? goalTrendHtml() : ''}
        </div>
        <aside class="hero-side">
          <div class="hero-ring">${donut(side.winRate, 'Galibiyet', color)}</div>
          <div class="hero-record">${esc(side.record)}</div>
          <div class="form-row"><span class="eyebrow">Form</span>${formPills(side.seq, 6)}</div>
          <div class="hero-tiles">${side.tiles.map(([k, v]) => `<div class="mini-stat"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}</div>
          ${starHtml}
        </aside>
      </div>
    </article>`;
  }

  function recentList(block, map) {
    const results = (block && block.results) || [];
    if (!results.length) return '<p class="dim small">Sonuç kaydı yok.</p>';
    return `<div class="recent-list">${results.slice(0, 5).map(r => {
      const sp = /euroleague|bsl|basket/i.test(String(r.org || '')) ? 'basketbol' : 'futbol';
      return `<div class="recent-item">
        <span class="recent-date">${dayLabel(r.date, false)}</span>
        <span class="entity-link" ${teamKeyAttr(sp, r.rival)} title="${esc(r.rival)} künyesi">${crest(r.rival, map, 'sm')}</span>
        <span class="recent-main"><span class="recent-teams"><b class="entity-link" ${teamKeyAttr(sp, BJK)}>Beşiktaş</b> <span class="recent-score">${esc(String(r.score || '').replace('-', '–'))}</span> <b class="entity-link" ${teamKeyAttr(sp, r.rival)}>${esc(r.rival)}</b></span><small>${tourLogo(r.org, 'sm')} ${esc(r.org || '')}${r.round ? ' · ' + esc(r.round) : ''}${r.home === false ? ' · Deplasman' : ''}</small></span>
        ${badge(r.res, 'sm')}
      </div>`;
    }).join('')}</div>`;
  }

  function syncRow(status, title, mid, when, extra) {
    const cls = /^error/.test(status) ? 'err' : (status === 'kept-previous' || status === 'stale' || status === 'manual-stale' || !status) ? 'warn' : '';
    const text = { updated: 'güncellendi', unchanged: 'değişmedi', 'kept-previous': 'önceki sürüm korundu', 'error-kept-previous': 'hata · önceki sürüm korundu', 'skipped-fast-mode': 'hızlı kip (değişmedi)', stale: 'sonuç bekleniyor', 'manual-stale': 'sonuç bekleniyor · elle güncellenir', error: 'hata', ok: 'hazır' }[status] || status || '—';
    return `<div class="sync-row ${cls}"><span class="st-dot" aria-hidden="true"></span><b>${esc(title)}</b><span class="dim st-tag">${esc(text)}</span>${mid ? `<span class="small muted">${esc(mid)}</span>` : ''}${extra ? `<span class="small dim">${esc(extra)}</span>` : ''}${when ? `<span class="dim st-when">${esc(when)}</span>` : ''}</div>`;
  }

  function syncStatusCard(opts = {}) {
    const idx = D.index;
    if (!idx) return '';
    const rows = [];
    const staleList = (idx.stale && Array.isArray(idx.stale.over4h)) ? idx.stale.over4h : [];
    staleList.forEach(s => {
      const isManual = s.manual === true || s.autoSource === false;
      rows.push(syncRow(isManual ? 'manual-stale' : (s.staleHours >= 24 ? 'error' : 'stale'), `${isManual ? 'Elle güncellenir' : 'Sonuç bekleniyor'} · ${sportLabel(s.sport)} (${s.rival})`, `${s.staleHours} saattir skor yok`, s.dateTime ? dayTimeLabel(s.dateTime) : '', isManual ? 'otomatik kaynak yok' : 'A5 bayatlık uyarısı'));
    });
    const reviewItems = Array.isArray(idx.reviewItems) ? idx.reviewItems : [];
    reviewItems.forEach(r => rows.push(syncRow('kept-previous', `Kontrol gerekli · eşleşmeyen ad (${r.rawName})`, `${r.field || ''} · ${r.matchDate || ''}`, '', r.source || 'ESPN')));
    (idx.sources || []).forEach(s => rows.push(syncRow(s.status, `${sportLabel(s.sport)} ${s.season || ''} (Drive Excel)`, s.matches != null ? `${s.matches} maç · ${s.players ?? '—'} oyuncu` : '', s.updated ? dayLabel(s.updated) : '', s.error || s.note || '')));
    (idx.leagues || []).forEach(l => rows.push(syncRow(l.status, `Lig: ${ligLabel(l.key)}`, '', l.modified ? dayLabel(l.modified) : '', l.error || l.note || '')));
    ['futbol', 'basketbol'].forEach(sp => {
      const a = idx.api && idx.api[sp];
      if (!a) return;
      rows.push(syncRow(a.status || (a.error ? 'error' : 'ok'), `Canlı API · ${sportLabel(sp)} (${a.source || (sp === 'futbol' ? 'ESPN' : 'EuroLeague')})`, a.fixtures != null ? `${a.fixtures} fikstür` : '', a.checked ? dayTimeLabel(a.checked) : '', a.error || ''));
    });
    const bslMod = (D.ligb && D.ligb.bsl && D.ligb.bsl.modified) || (D.widget && D.widget.bslUpdated);
    if (bslMod) rows.push(syncRow('kept-previous', 'BSL (manuel / Drive)', 'otomatik ücretsiz kaynak yok', `son güncelleme: ${dayLabel(bslMod)}`, ''));
    return `<div class="section-title"><h2>Veri Durumu</h2><span class="hint">son güncelleme: ${esc(dayTimeLabel(idx.updated))}${idx.checked ? ' · denetim: ' + esc(dayTimeLabel(idx.checked)) : ''}${opts.liveLink ? '' : ' · <button type="button" class="link-btn" data-goto="canli">Canlı &amp; API →</button>'}</span></div>
      <div class="card sync-card"><div class="sync-list">${rows.join('') || '<p class="dim small">Kayıt yok.</p>'}</div></div>`;
  }

  function leaderTabsCard(sport, leaders, map) {
    if (!leaders) return '';
    const keys = Object.keys(leaders).filter(k => leaders[k] && Array.isArray(leaders[k].rows) && leaders[k].rows.length);
    if (!keys.length) return '';
    const idx = Math.min(sport === 'futbol' ? state.leaderF : state.leaderB, keys.length - 1);
    if (sport === 'futbol') state.leaderF = idx; else state.leaderB = idx;
    const actKey = keys[idx];
    const act = leaders[actKey];
    const rows = act.rows.slice(0, 6).map((r, i) => {
      const nm = sport === 'basketbol' ? PN.toFirstLast(r.name) : r.name;
      return `<div class="leader-item entity-link" ${playerKeyAttr(sport, nm)} title="${esc(nm)} künyesi">
        <span class="rk">${i + 1}</span>${avatar(nm, r.photo)}
        <span class="nm">${esc(nm)}${r.n != null ? `<small>${r.n} maç</small>` : ''}</span>
        <span class="val">${Number.isInteger(r.v) ? int(r.v) : nf(r.v, 2)}${r.avg != null ? `<small> · ${nf(r.avg, 2)} ort.</small>` : ''}</span>
      </div>`;
    }).join('');
    return `<article class="card leader-card">
      <div class="card-head"><h3>${sport === 'futbol' ? '⚽ Futbol' : '🏀 Basketbol'} Liderleri</h3><span class="sub">${esc(act.label || '')}</span></div>
      <div class="chip-row leader-chips">${keys.map((k, i) => `<button type="button" class="chip sm ${i === idx ? 'active' : ''}" data-leader-tab="${sport}" data-i="${i}">${esc(leaders[k].label || k)}</button>`).join('')}</div>
      <div class="leader-list">${rows}</div>
    </article>`;
  }

  function shortOpp(name, max = 3) {
    const cleaned = String(name || '').replace(/Beşiktaş|Fuzul|İstanbul|Istanbul|FK|SK|AS|JK|AC|FC|BC|SC|KK|Tarfin|Meridianbet|AKTOR|Mozzart|Bet|Kosner|IBI/gi, ' ').trim();
    const parts = cleaned.split(/\s+/).filter(Boolean);
    const word = (parts[0] || name || '—').replace(/[^A-Za-zÇĞİÖŞÜçğıöşü]/g, '');
    return (word || String(name || '—')).slice(0, max).toLocaleUpperCase('tr');
  }

  function cmdMetricsFutbol() {
    const M = (D.futbol && D.futbol.matches) || [];
    if (!M.length) return null;
    const n = M.length;
    const wins = M.filter(m => m.Sonuç === 'G').length;
    const kg = M.filter(m => { const v = m['KG var']; return v === true || v === 'Evet' || v === 1 || (Number(m.Atılan) > 0 && Number(m.Yenilen) > 0); }).length;
    const over25 = M.filter(m => { const v = m['2.5 üst']; return v === true || v === 'Evet' || v === 1 || (Number(m.Atılan) + Number(m.Yenilen) >= 3); }).length;
    const gf = M.reduce((a, m) => a + (+m.Atılan || 0), 0);
    const ga = M.reduce((a, m) => a + (+m.Yenilen || 0), 0);
    return {
      n,
      winPct: (wins / n) * 100,
      kgPct: (kg / n) * 100,
      overPct: (over25 / n) * 100,
      avgGf: gf / n,
      avgGa: ga / n,
      diff: gf - ga,
    };
  }

  function cmdMetricsBasketbol() {
    const M = (D.basketbol && D.basketbol.matches) || [];
    if (!M.length) return null;
    const n = M.length;
    const wins = M.filter(m => m.res === 'G').length;
    const pts = M.reduce((a, m) => a + (+m.pts || 0), 0);
    const opp = M.reduce((a, m) => a + (+m.opp || 0), 0);
    const pirs = M.map(m => m.team && +m.team.PIR).filter(v => Number.isFinite(v));
    const avgPir = pirs.length ? pirs.reduce((a, b) => a + b, 0) / pirs.length : null;
    return {
      n,
      winPct: (wins / n) * 100,
      avgPts: pts / n,
      avgOpp: opp / n,
      avgDiff: (pts - opp) / n,
      avgPir,
    };
  }

  function formStrip5(results) {
    const list = (results || []).slice(0, 5);
    if (!list.length) return '<p class="dim small">Sonuç kaydı yok.</p>';
    return `<div class="form-strip-5">${list.map(r => {
      const rc = resClass(r.res);
      const sp = /euroleague|bsl|basket/i.test(String(r.org || '')) ? 'basketbol' : 'futbol';
      return `<div class="form-tile ${rc} entity-link" ${teamKeyAttr(sp, r.rival)} title="${esc((r.rival || '') + ' · ' + dayLabel(r.date, false))} — takım künyesi">
        <span class="ft-res">${esc(r.res || '—')}</span>
        <span class="ft-score">${esc(String(r.score || '—').replace('-', '–'))}</span>
        <span class="ft-opp">${esc(shortOpp(r.rival, 5))}</span>
      </div>`;
    }).join('')}</div>`;
  }

  function renderOverview() {
    const w = D.widget;
    const errs = warningsList();
    const fresh = dataFreshness();
    const html = [];
    if (errs.length) html.push(`<div class="card warn-card" style="margin-bottom:16px"><div class="card-head"><h3>⚠ Veri uyarıları</h3><span class="sub">önceki sağlam veri korunmuş olabilir</span></div><ul class="errors-list">${errs.map(e => `<li>${esc(e)}</li>`).join('')}</ul></div>`);
    if (!w) {
      html.push(missingCard('widget.json'));
      html.push(syncStatusCard());
      return html.join('');
    }

    const fs = heroSideData('futbol', w.futbol);
    const bs = heroSideData('basketbol', w.basketbol);
    const nextF = w.futbol && w.futbol.next && w.futbol.next[0];
    const nextB = w.basketbol && w.basketbol.next && w.basketbol.next[0];
    const mf = cmdMetricsFutbol();
    const mb = cmdMetricsBasketbol();

    // 1. Üst Komuta Şeridi
    html.push(`<section class="cmd-strip" aria-label="Anasayfa durum şeridi">
      <div class="cmd-status-group">
        <span class="cmd-sport-pill futbol"><i class="sp-dot" aria-hidden="true"></i><b>Futbol</b><span>${esc(fs.record)}</span><span class="dim">· ${nf(fs.winRate, 0)}% G</span></span>
        <span class="cmd-sport-pill basketbol"><i class="sp-dot" aria-hidden="true"></i><b>Basketbol</b><span>${esc(bs.record)}</span><span class="dim">· ${nf(bs.winRate, 0)}% G</span></span>
      </div>
      <div class="cmd-countdowns">
        ${nextF ? `<div class="cmd-cd"><div class="cd-meta"><span class="eyebrow">⚽ Sıradaki</span><strong>${esc(shortOpp(nextF.rival, 10))}</strong></div><div class="countdown" data-deadline="${esc(nextF.date || '')}">${countdownInner(nextF.date)}</div></div>` : ''}
        ${nextB ? `<div class="cmd-cd"><div class="cd-meta"><span class="eyebrow">🏀 Sıradaki</span><strong>${esc(shortOpp(nextB.rival, 10))}</strong></div><div class="countdown" data-deadline="${esc(nextB.date || '')}">${countdownInner(nextB.date)}</div></div>` : ''}
      </div>
      <div class="cmd-meta-right">
        <span class="fresh-badge ${fresh.cls}"><i aria-hidden="true"></i>${esc(fresh.label)}</span>
        <span class="cmd-updated">${D.index && D.index.updated ? esc(dayTimeLabel(D.index.updated)) : '—'}</span>
      </div>
    </section>`);

    // 1b. Maç Günü Hero Kartı
    html.push(matchDayHeroCard());

    // 2. Hızlı Erişim Pill'leri
    html.push(`<nav class="quick-pills" aria-label="Hızlı erişim">
      <button type="button" class="q-pill" data-quick="f-matrix"><span class="qp-ico" aria-hidden="true">▦</span>Puan Matrisi<span class="qp-arr" aria-hidden="true">→</span></button>
      <button type="button" class="q-pill" data-quick="f-economy"><span class="qp-ico" aria-hidden="true">€</span>Ekonomi &amp; Sözleşmeler<span class="qp-arr" aria-hidden="true">→</span></button>
      <button type="button" class="q-pill teal" data-quick="b-upcoming"><span class="qp-ico" aria-hidden="true">🏀</span>Yaklaşan BSL<span class="qp-arr" aria-hidden="true">→</span></button>
      <button type="button" class="q-pill teal" data-quick="lig-compare"><span class="qp-ico" aria-hidden="true">⇄</span>Lig Karşılaştırma<span class="qp-arr" aria-hidden="true">→</span></button>
      <button type="button" class="q-pill" data-h2h-open="futbol"><span class="qp-ico" aria-hidden="true">⚔</span>Oyuncu Karşılaştır<span class="qp-arr" aria-hidden="true">→</span></button>
    </nav>`);

    // 3. Kilit Metrikler & Son 5 Form Şeridi (Kompakt 3'lü özet)
    html.push(`<div class="cmd-grid-3">
      <article class="card cmd-kpi-card">
        <div class="card-head"><h3 class="table-head-tour">${tourLogo('Süper Lig', 'sm')}${tourLogo('Avrupa Ligi', 'sm')}<span>Futbol Kilit Metrikler</span></h3><span class="sub">${mf ? mf.n + ' maç' : '—'}</span></div>
        ${mf ? `<div class="cmd-kpi-rows">
          <div class="cmd-mini-kpi accent"><span>Galibiyet %</span><b>${nf(mf.winPct, 1)}%</b></div>
          <div class="cmd-mini-kpi"><span>Averaj</span><b>${mf.diff > 0 ? '+' : ''}${int(mf.diff)}</b></div>
          <div class="cmd-mini-kpi teal"><span>KG var %</span><b>${nf(mf.kgPct, 1)}%</b></div>
          <div class="cmd-mini-kpi"><span>2.5 üst %</span><b>${nf(mf.overPct, 1)}%</b></div>
          <div class="cmd-mini-kpi"><span>Atılan / maç</span><b>${nf(mf.avgGf, 2)}</b></div>
          <div class="cmd-mini-kpi loss"><span>Yenilen / maç</span><b>${nf(mf.avgGa, 2)}</b></div>
        </div>` : '<p class="dim small">Veri yok.</p>'}
      </article>
      <article class="card cmd-kpi-card">
        <div class="card-head"><h3 class="table-head-tour">${tourLogo('EuroLeague', 'sm')}${tourLogo('BSL', 'sm')}<span>Basketbol Kilit Metrikler</span></h3><span class="sub">${mb ? mb.n + ' maç' : '—'}</span></div>
        ${mb ? `<div class="cmd-kpi-rows">
          <div class="cmd-mini-kpi teal"><span>Galibiyet %</span><b>${nf(mb.winPct, 1)}%</b></div>
          <div class="cmd-mini-kpi accent"><span>Sayı farkı</span><b>${mb.avgDiff > 0 ? '+' : ''}${nf(mb.avgDiff, 1)}</b></div>
          <div class="cmd-mini-kpi"><span>Sayı ort.</span><b>${nf(mb.avgPts, 1)}</b></div>
          <div class="cmd-mini-kpi loss"><span>Yenilen ort.</span><b>${nf(mb.avgOpp, 1)}</b></div>
          <div class="cmd-mini-kpi"><span>Takım PIR ort.</span><b>${mb.avgPir != null ? nf(mb.avgPir, 1) : '—'}</b></div>
          <div class="cmd-mini-kpi"><span>Toplam maç</span><b>${int(mb.n)}</b></div>
        </div>` : '<p class="dim small">Veri yok.</p>'}
      </article>
      <article class="card cmd-kpi-card">
        <div class="card-head"><h3>Son 5 Maç Formu</h3><span class="sub">G / B / M + skor</span></div>
        <p class="eyebrow">⚽ Futbol</p>
        ${formStrip5(w.futbol && w.futbol.results)}
        <p class="eyebrow" style="margin-top:6px">🏀 Basketbol</p>
        ${formStrip5(w.basketbol && w.basketbol.results)}
      </article>
    </div>`);

    // 3b. Otomatik İçgörüler Şeridi & Etkileşimli Sezon Trend Grafiği
    html.push(autoInsightsStrip());
    html.push(seasonTrendCard());
    if (window.ProAnaliz) html.push(window.ProAnaliz.renderCorrelationPanelHtml(D));

    // 4. Skorboard Hero Kartları
    html.push(`<div class="section-title"><h2>Sezon Panosu</h2><span class="hint">2026–27 · canlı geri sayım · form ve kümülatif karneler</span></div>`);
    html.push(`<div class="scoreboard">${heroScoreboard('futbol')}${heroScoreboard('basketbol')}</div>`);

    // 5. Puan Durumu (ilk 5 + Beşiktaş)
    html.push(sectionTitle('Puan Durumu', 'ilk 5 + Beşiktaş'));
    html.push(`<div class="grid grid-2">
        <div class="card">${((w.futbol && w.futbol.tables) || []).map(t => miniTableCard(t, w.logos, true)).join('')}</div>
        <div class="card">${((w.basketbol && w.basketbol.tables) || []).map(t => miniTableCard(t, w.logosB, false)).join('')}</div>
      </div>`);

    // 6. Liderler (Gol / Asist / Sayı / PIR)
    html.push(sectionTitle('Sezon Liderleri', 'kategoriye dokunarak geçin'));
    html.push(`<div class="grid grid-2">${leaderTabsCard('futbol', w.futbol && w.futbol.leaders, w.logos)}${leaderTabsCard('basketbol', w.basketbol && w.basketbol.leaders, w.logosB)}</div>`);

    // 7. Son Maçlar Detay Listesi
    html.push(sectionTitle('Son Maç Detayları', 'son 5 karşılaşma'));
    html.push(`<div class="grid grid-2">
        <div class="card"><div class="card-head"><h3>⚽ Futbol</h3><span class="sub">Süper Lig · Avrupa</span></div>${recentList(w.futbol, w.logos)}</div>
        <div class="card"><div class="card-head"><h3>🏀 Basketbol</h3><span class="sub">EuroLeague · BSL</span></div>${recentList(w.basketbol, w.logosB)}</div>
      </div>`);

    html.push(syncStatusCard());
    return html.join('');
  }

  function miniTableCard(table, map, withPts) {
    const rows = table.rows || [];
    const bi = rows.findIndex(r => isBJK(r.team));
    const show = rows.slice(0, 5);
    const extra = bi >= 5 ? rows[bi] : null;
    const sp = withPts ? 'futbol' : 'basketbol';
    const rowHtml = r => `<tr class="${isBJK(r.team) ? 'bjk' : ''}"><td>${r.pos}</td><td><span class="team-cell entity-link" ${teamKeyAttr(sp, r.team)} title="${esc(r.team)} künyesi">${crest(r.team, map, 'sm')}<span class="nm">${esc(r.team)}</span></span></td><td>${r.p ?? '—'}</td><td>${r.w ?? '—'}</td>${withPts ? `<td>${r.d ?? '—'}</td>` : ''}<td>${r.l ?? '—'}</td>${withPts ? `<td><b>${r.pts ?? '—'}</b></td>` : ''}</tr>`;
    const head = `<tr><th>#</th><th>Takım</th><th>O</th><th>G</th>${withPts ? '<th>B</th>' : ''}<th>M</th>${withPts ? '<th>P</th>' : ''}</tr>`;
    return `<div class="mini-table-block"><p class="eyebrow table-head-tour">${tourLogo(table.name, 'sm')}<span>${esc(table.name || '')}</span></p>
      <div class="table-wrap"><table class="mini-table standings-tbl"><thead>${head}</thead><tbody>${show.map(rowHtml).join('')}${extra ? `<tr><td colspan="${withPts ? 7 : 6}" class="c dim">⋯</td></tr>${rowHtml(extra)}` : ''}</tbody></table></div></div>`;
  }

  // ---------- ortak puan durumu tablosu ----------
  function standingsTable(table, map, opts = {}) {
    const rows = table.rows || [];
    const withPts = !!opts.withPts;
    const head = withPts
      ? '<tr><th>#</th><th>Takım</th><th>O</th><th>G</th><th>B</th><th>M</th><th>A</th><th>Y</th><th>AV</th><th>P</th></tr>'
      : '<tr><th>#</th><th>Takım</th><th>O</th><th>G</th><th>M</th><th>A</th><th>Y</th><th>AV</th></tr>';
    const body = rows.map(r => {
      const av = (+r.f || 0) - (+r.a || 0);
      const avStr = av > 0 ? '+' + av : String(av);
      const mid = withPts
        ? `<td>${r.p ?? '—'}</td><td>${r.w ?? '—'}</td><td>${r.d ?? '—'}</td><td>${r.l ?? '—'}</td><td>${r.f ?? '—'}</td><td>${r.a ?? '—'}</td><td>${avStr}</td><td><b>${r.pts ?? '—'}</b></td>`
        : `<td>${r.p ?? '—'}</td><td>${r.w ?? '—'}</td><td>${r.l ?? '—'}</td><td>${r.f ?? '—'}</td><td>${r.a ?? '—'}</td><td>${avStr}</td>`;
      return `<tr class="${isBJK(r.team) ? 'bjk' : ''}"><td>${r.pos ?? '—'}</td><td><span class="team-cell entity-link" ${teamKeyAttr(withPts ? 'futbol' : 'basketbol', r.team)} title="${esc(r.team)} künyesi">${crest(r.team, map, 'sm')}<span class="nm">${esc(r.team)}</span></span></td>${mid}</tr>`;
    }).join('');
    return `<div class="table-wrap"><table class="mini-table standings-tbl"><thead>${head}</thead><tbody>${body}</tbody></table></div>`;
  }

  // ---------- FUTBOL ----------
  function compGroupF(org) { return /süper lig/i.test(String(org || '')) ? 'SL' : 'AVR'; }
  function contractLabel(s) {
    if (!s) return '—';
    const d = toDate(s.length === 10 ? s : s.slice(0, 10));
    if (!d) return String(s);
    return new Intl.DateTimeFormat('tr-TR', { timeZone: 'UTC', month: 'short', year: 'numeric' }).format(d);
  }
  function ratingOf(p) { return +((p.comp && p.comp.all && p.comp.all.ort) || 0); }

  function fAnalytics(M, map) {
    const n = M.length || 1;
    const sorted = M.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.No || 0) - (b.No || 0)));
    const cnt = res => sorted.filter(m => m.Sonuç === res).length;
    const w = cnt('G'), d = cnt('B'), l = cnt('M');
    const isHome = m => norm(m.Saha).startsWith('ic');
    const split = arr => {
      const g = arr.filter(m => m.Sonuç === 'G').length, b = arr.filter(m => m.Sonuç === 'B').length, k = arr.filter(m => m.Sonuç === 'M').length;
      const gf = arr.reduce((a, m) => a + (+m.Atılan || 0), 0), ga = arr.reduce((a, m) => a + (+m.Yenilen || 0), 0);
      const pts = arr.reduce((a, m) => a + (+m.Puan || 0), 0);
      return { n: arr.length, g, b, k, gf, ga, ppg: arr.length ? pts / arr.length : 0, wr: arr.length ? g / arr.length * 100 : 0 };
    };
    const H = split(sorted.filter(isHome)), A = split(sorted.filter(m => !isHome(m)));
    const gf = sorted.reduce((a, m) => a + (+m.Atılan || 0), 0), ga = sorted.reduce((a, m) => a + (+m.Yenilen || 0), 0);
    const pts = sorted.reduce((a, m) => a + (+m.Puan || 0), 0);
    const cleanSheets = sorted.filter(m => (+m.Yenilen || 0) === 0).length;
    const failed = sorted.filter(m => (+m.Atılan || 0) === 0).length;
    const btts = sorted.filter(m => +m['KG var'] === 1).length;
    const over25 = sorted.filter(m => +m['2.5 üst'] === 1).length;
    const comebacks = sorted.filter(m => m['Geriden gelip kazandı'] === 'Evet').length;
    const ht = { G: sorted.filter(m => m['İY sonuç'] === 'G').length, B: sorted.filter(m => m['İY sonuç'] === 'B').length, M: sorted.filter(m => m['İY sonuç'] === 'M').length };
    const htGF = sorted.reduce((a, m) => a + (+m['İY atılan'] || 0), 0), htGA = sorted.reduce((a, m) => a + (+m['İY yenilen'] || 0), 0);
    const firstBjk = sorted.filter(m => m['İlk gol'] === 'Beşiktaş').length, firstRiv = sorted.filter(m => m['İlk gol'] === 'Rakip').length;
    const bestWin = Math.max(0, ...sorted.map(m => +m['Galibiyet serisi'] || 0));
    const bestUnb = Math.max(0, ...sorted.map(m => +m['Yenilmezlik serisi'] || 0));
    const lastM = sorted[sorted.length - 1] || {};
    const ratingVals = sorted.map(m => +m['Takım ort. puanı']).filter(v => v > 0);
    const avgRating = ratingVals.length ? ratingVals.reduce((a, b) => a + b, 0) / ratingVals.length : null;
    const pens = sorted.reduce((a, m) => a + (+m['Penaltı golü'] || 0), 0);
    const own = sorted.reduce((a, m) => a + (+m['Rakip kk golü'] || 0), 0);
    const att = sorted.filter(m => +m.Seyirci > 0);
    const attSum = att.reduce((a, m) => a + (+m.Seyirci || 0), 0);
    const attMax = att.slice().sort((a, b) => (+b.Seyirci || 0) - (+a.Seyirci || 0))[0];
    const wins = sorted.filter(m => m.Sonuç === 'G').slice().sort((a, b) => ((+b.Atılan || 0) - (+b.Yenilen || 0)) - ((+a.Atılan || 0) - (+a.Yenilen || 0)));
    const losses = sorted.filter(m => m.Sonuç === 'M').slice().sort((a, b) => ((+a.Atılan || 0) - (+a.Yenilen || 0)) - ((+b.Atılan || 0) - (+b.Yenilen || 0)));
    const bigWin = wins[0], badLoss = losses[0];
    const br = (val, total) => total ? (val / total * 100) : 0;
    const splitCard = (title, s, cls) => `<div class="venue-col ${cls}">
        <div class="venue-head"><span class="eyebrow">${title}</span><b>${s.n} maç</b></div>
        <div class="venue-rec"><span>${s.g}G ${s.b}B ${s.k}M</span><b>${nf(s.ppg, 2)} <small>puan/maç</small></b></div>
        <div class="venue-bar"><span style="width:${br(s.g, s.n).toFixed(1)}%" class="g"></span><span style="width:${br(s.b, s.n).toFixed(1)}%" class="b"></span><span style="width:${br(s.k, s.n).toFixed(1)}%" class="m"></span></div>
        <div class="venue-foot"><span>${s.gf} atılan · ${s.ga} yenilen</span><span>%${nf(s.wr, 0)} galibiyet</span></div>
      </div>`;
    return `<div class="analytics-grid">
      <article class="card accent-gold">
        <div class="card-head"><h3>Sezon Karnesi</h3><span class="sub">${n} maç · ${int(pts)} puan</span></div>
        <div class="karne-grid">
          <div class="karne-donut">${donut(n ? w / n * 100 : 0, 'Galibiyet', 'gold')}</div>
          <div class="split-bars">
            <div class="sb-row"><span class="sb-k">Galibiyet</span><span class="sb-track"><span class="sb-fill g" style="width:${br(w, n).toFixed(1)}%"></span></span><b>${w}</b><small>%${nf(br(w, n), 0)}</small></div>
            <div class="sb-row"><span class="sb-k">Beraberlik</span><span class="sb-track"><span class="sb-fill b" style="width:${br(d, n).toFixed(1)}%"></span></span><b>${d}</b><small>%${nf(br(d, n), 0)}</small></div>
            <div class="sb-row"><span class="sb-k">Mağlubiyet</span><span class="sb-track"><span class="sb-fill m" style="width:${br(l, n).toFixed(1)}%"></span></span><b>${l}</b><small>%${nf(br(l, n), 0)}</small></div>
            <div class="sb-meta"><span>Gol <b>${gf}:${ga}</b></span><span>Fark <b>${gf - ga > 0 ? '+' : ''}${gf - ga}</b></span><span>Puan/maç <b>${nf(n ? pts / n : 0, 2)}</b></span></div>
          </div>
        </div>
      </article>
      <article class="card accent-teal">
        <div class="card-head"><h3>İç Saha / Deplasman</h3><span class="sub">puan ortalaması ve galibiyet oranı</span></div>
        <div class="venue-split">${splitCard('İç Saha', H, 'home')}${splitCard('Deplasman', A, 'away')}</div>
      </article>
      <article class="card">
        <div class="card-head"><h3>Gol ve Sonuç Kalıpları</h3><span class="sub">34 maç sütunundan</span></div>
        <div class="kpi-grid">
          ${kpi('Gol yemedi', cleanSheets, '%' + nf(br(cleanSheets, n), 0) + ' · ' + cleanSheets + '/' + n)}
          ${kpi('Gol atamadı', failed, '%' + nf(br(failed, n), 0) + ' · ' + failed + '/' + n)}
          ${kpi('KG var', '%' + nf(br(btts, n), 0), btts + ' maçta iki takım da attı')}
          ${kpi('2.5 üst', '%' + nf(br(over25, n), 0), over25 + ' maçta 3+ gol')}
          ${kpi('Geriden gelip kazandı', comebacks, comebacks ? 'geri dönüş zaferi' : 'bu sezon yok')}
          ${kpi('Penaltı golü', pens, 'rakip kk: ' + own)}
          ${kpi('Ort. takım puanı', avgRating != null ? nf(avgRating, 2) : '—', 'maç başına 11 oyuncu')}
          ${kpi('En farklı galibiyet', bigWin ? `${bigWin.Atılan}–${bigWin.Yenilen}` : '—', bigWin ? esc(bigWin.Rakip) : '')}
        </div>
      </article>
      <article class="card">
        <div class="card-head"><h3>İlk Yarı, Seriler & Seyirci</h3><span class="sub">ilk gol, seri ve tribün</span></div>
        <div class="ht-block">
          <div class="ht-head"><span class="eyebrow">İlk yarı sonucu</span><span class="small dim">İY golleri ${htGF}:${htGA}</span></div>
          <div class="ht-bar"><span class="g" style="width:${br(ht.G, n).toFixed(1)}%"></span><span class="b" style="width:${br(ht.B, n).toFixed(1)}%"></span><span class="m" style="width:${br(ht.M, n).toFixed(1)}%"></span></div>
          <div class="ht-legend"><span><b>${ht.G}</b> önde</span><span><b>${ht.B}</b> berabere</span><span><b>${ht.M}</b> geride</span></div>
        </div>
        <div class="mini-kpi-row">
          <div class="mini-stat"><span>İlk golü atan</span><b>Beşiktaş ${firstBjk} · Rakip ${firstRiv}</b></div>
          <div class="mini-stat"><span>En iyi galibiyet serisi</span><b>${bestWin} maç</b></div>
          <div class="mini-stat"><span>En iyi yenilmezlik serisi</span><b>${bestUnb} maç</b></div>
          <div class="mini-stat"><span>Mevcut seri</span><b>${(lastM['Galibiyet serisi'] != null ? lastM['Galibiyet serisi'] : currentWinStreak(sorted.map(m => m.Sonuç)))} galibiyet · ${(lastM['Yenilmezlik serisi'] != null ? lastM['Yenilmezlik serisi'] : currentUnbeaten(sorted.map(m => m.Sonuç)))} yenilmez</b></div>
          <div class="mini-stat"><span>Toplam seyirci</span><b>${int(attSum)}</b><small>${att.length} maçta · ort. ${int(att.length ? attSum / att.length : 0)}</small></div>
          <div class="mini-stat"><span>En kalabalık maç</span><b>${int(attMax ? attMax.Seyirci : 0)}</b><small>${attMax ? esc(attMax.Rakip) + ' · ' + dayLabel(attMax.date, false) : '—'}</small></div>
        </div>
        ${badLoss ? `<p class="small dim tight">En ağır yenilgi: ${esc(badLoss.Rakip)} ${badLoss.Yenilen}–${badLoss.Atılan} (${dayLabel(badLoss.date, false)})</p>` : ''}
      </article>
    </div>`;
  }

  function statValLabel(k, v) {
    if (typeof v !== 'number' || !Number.isFinite(v)) return esc(v == null ? '—' : v);
    if (/%/.test(k)) return (v <= 1 ? pctOf(v, 0) : nf(v, 0) + '%');
    if (/sahip/i.test(k) && !/%/.test(k)) return nf(v, 0) + '%';
    if (Number.isInteger(v)) return int(v);
    return nf(v, 2);
  }
  function teamStatsHtml(team, rivalName) {
    if (!team || !team.length) return '<p class="dim small">Bu maç için takım karşılaştırma istatistikleri kaynakta yok.</p>';
    const secs = [];
    const by = new Map();
    for (const t of team) { if (!by.has(t.sec)) { by.set(t.sec, []); secs.push(t.sec); } by.get(t.sec).push(t); }
    const body = secs.map(sec => `<div class="ts-sec"><p class="eyebrow">${esc(sec || 'İSTATİSTİK')}</p>${by.get(sec).map(t => {
      const b = typeof t.b === 'number' ? t.b : null, r = typeof t.r === 'number' ? t.r : null;
      const mx = Math.max(b || 0, r || 0) || 1;
      return `<div class="ts-row"><span class="ts-val b">${statValLabel(t.k, t.b)}</span><span class="ts-track b"><i style="width:${b != null ? Math.max(2, (b / mx) * 100).toFixed(1) : 0}%"></i></span><span class="ts-k">${esc(t.k)}</span><span class="ts-track r"><i style="width:${r != null ? Math.max(2, (r / mx) * 100).toFixed(1) : 0}%"></i></span><span class="ts-val r">${statValLabel(t.k, t.r)}</span></div>`;
    }).join('')}</div>`).join('');
    return `<div class="ts-wrap"><div class="ts-head"><span class="eyebrow">Takım istatistikleri</span><span class="ts-legend"><i class="dot b"></i>Beşiktaş <i class="dot r"></i>${esc(rivalName || 'Rakip')}</span></div><div class="ts-grid">${body}</div></div>`;
  }

  const BOX_PREF = [
    ['Maç puanı (kaynağa göre)', 'Puan'], ['Dakika', 'Dk'], ['Gol', 'G'], ['Asist', 'A'], ['Toplam Şut', 'Şut'], ['İsabetli Şut', 'İs.Şut'], ['Gol Beklentisi (xG)', 'xG'], ['Asist Beklentisi (xA)', 'xA'],
    ['Topla Buluşma', 'T.Buluşma'], ['Toplam pas', 'Pas'], ['İsabetli Pas', 'İs.Pas'], ['Pas isabeti (%)', 'Pas %'], ['Kurtarış sayısı', 'Kurtarış'], ['Karşılaşılan x GOT', 'xGOT'],
    ['Top çalma müdahalesi', 'Top çalma'], ['Pas Arası', 'Pas arası'], ['Top kazanma', 'Top kazanma'], ['Yapılan faul', 'Faul'], ['Orta sayısı', 'Orta'], ['İsabetli orta', 'İs.Orta'],
    ['Toplam zemin mücadelesi', 'Zemin'], ['Kazanılan zemin mücadelesi', 'Kz.Zemin'], ['Toplam hava mücadelesi', 'Hava'], ['Kazanılan hava topu', 'Kz.Hava'], ['Savunmada engellenen şut', 'Eng.Şut'],
    ['Koşu Mesafesi (km)', 'Koşu km'], ['Maksimum Hız (km/sa)', 'Maks hız'], ['Sarı kart (dk)', 'Sarı'], ['Kırmızı kart (dk)', 'Kırmızı'], ['Maruz kalınan faul', 'Faul (maruz)'], ['Engellenen Gol', 'Eng.Gol'],
  ];
  function boxVal(k, v) {
    if (v == null) return '—';
    if (typeof v !== 'number') return esc(v);
    if (/%\)$/.test(k)) return pctOf(v, 0);
    if (Number.isInteger(v)) return int(v);
    return nf(v, 2);
  }
  function playerBoxHtml(players) {
    if (!players || !players.length) return '';
    const present = new Set();
    for (const p of players) for (const k of Object.keys(p.s || {})) present.add(k);
    const cols = [];
    for (const [k, lab] of BOX_PREF) if (present.has(k)) { cols.push([k, lab]); present.delete(k); }
    for (const k of present) cols.push([k, k]);
    const rank = st => st === 'İlk 11' ? 0 : /Yedek/i.test(st) ? 1 : /almadı/i.test(st) ? 3 : 2;
    const sorted = players.slice().sort((a, b) => rank(a.status) - rank(b.status) || (+(b.s['Maç puanı (kaynağa göre)'] || 0)) - (+(a.s['Maç puanı (kaynağa göre)'] || 0)));
    const head = `<tr><th class="sticky-col">Oyuncu</th><th>Durum</th>${cols.map(([, l]) => `<th>${esc(l)}</th>`).join('')}</tr>`;
    const body = sorted.map(p => `<tr class="${p.status === 'İlk 11' ? 'starter' : ''}"><td class="sticky-col"><b>${esc(p.name)}</b></td><td class="dim small">${esc(p.status || '—')}</td>${cols.map(([k]) => { const v = p.s ? p.s[k] : null; return `<td>${boxVal(k, v)}</td>`; }).join('')}</tr>`).join('');
    return `<details class="subdetails" open><summary>Tam kutu skoru · ${players.length} oyuncu · ${cols.length} istatistik</summary><div class="table-wrap box-scroll"><table class="box-table"><thead>${head}</thead><tbody>${body}</tbody></table></div></details>`;
  }

  function futbolMatchBody(m, F) {
    const det = F.details && F.details[m.date];
    const goals = (F.goals || []).filter(g => g.match === m.No).slice().sort((a, b) => (+a.min || 0) - (+b.min || 0));
    const home = norm(m.Saha).startsWith('ic');
    const meta = [];
    if (m.Organizasyon) meta.push(`<span class="badge ghost">${esc(m.Organizasyon)}</span>`);
    if (m.Tur) meta.push(`<span class="badge ghost">${esc(m.Tur)}</span>`);
    if (m['Avrupa aşaması']) meta.push(`<span class="badge ghost">${esc(m['Avrupa aşaması'])}</span>`);
    meta.push(`<span class="badge ghost">${home ? 'İç saha' : 'Deplasman'}</span>`);
    if (m.Stadyum) meta.push(`<span class="badge ghost">📍 ${esc(m.Stadyum)}</span>`);
    if (+m.Seyirci > 0) meta.push(`<span class="badge ghost">👥 ${int(m.Seyirci)} seyirci</span>`);
    const flags = [];
    if (+m['KG var'] === 1) flags.push('KG var');
    if (+m['2.5 üst'] === 1) flags.push('2.5 üst');
    if ((+m.Yenilen || 0) === 0) flags.push('Gol yemedi');
    if ((+m.Atılan || 0) === 0) flags.push('Gol atamadı');
    if (m['Geriden gelip kazandı'] === 'Evet') flags.push('Geriden gelip kazandı');
    if (+m['Penaltı golü'] > 0) flags.push(`${m['Penaltı golü']} penaltı golü`);
    if (+m['Rakip kk golü'] > 0) flags.push(`${m['Rakip kk golü']} rakip kk golü`);
    const rated = det && Array.isArray(det.players) ? det.players.map(p => ({ name: p.name, min: p.s && p.s['Dakika'], r: +(p.s && p.s['Maç puanı (kaynağa göre)'] || 0) })).filter(p => p.r > 0).sort((a, b) => b.r - a.r).slice(0, 8) : [];
    const facts = [];
    if (m['İlk yarı']) facts.push(['İlk yarı', `${m['İlk yarı']} (${m['İY sonuç'] || '—'})`]);
    if (m['İlk gol']) facts.push(['İlk gol', m['İlk gol']]);
    if (m['Maçın oyuncusu']) facts.push(['Maçın oyuncusu', `${m['Maçın oyuncusu']}${m['En yüksek puan'] ? ' · ' + nf(m['En yüksek puan'], 1) : ''}`]);
    if (m['Takım ort. puanı']) facts.push(['Takım ort. puanı', nf(m['Takım ort. puanı'], 2)]);
    if (m['Toplam gol'] != null) facts.push(['Toplam gol', String(m['Toplam gol'])]);
    return `<div class="match-meta">${meta.join('')}</div>
      <div class="flag-row">${flags.map(f => `<span class="flag">${esc(f)}</span>`).join('')}</div>
      ${facts.length ? `<div class="match-facts">${facts.map(([k, v]) => `<div class="fact"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}</div>` : ''}
      ${goals.length ? `<div><span class="eyebrow">Goller</span><div class="goals">${goals.map(g => `<div class="goal ${g.bjk ? '' : 'rival'}"><b>${esc(g.min)}'</b><span>${esc(g.scorer)} <small>${esc(g.note || '')}</small></span></div>`).join('')}</div></div>` : ''}
      ${rated.length ? `<div><span class="eyebrow">En yüksek maç puanı${det && det.source ? ' · ' + esc(det.source) : ''}</span><div class="rated-grid">${rated.map(p => `<div class="rated-item"><span>${esc(p.name)}${p.min ? ` <small>${esc(p.min)}'</small>` : ''}</span><b>${nf(p.r, 2)}</b></div>`).join('')}</div></div>` : ''}
      ${det ? teamStatsHtml(det.team, m.Rakip) : '<p class="dim small">Bu maç için ayrıntılı rapor yok.</p>'}
      ${det && det.players && det.players.length ? playerBoxHtml(det.players) : ''}`;
  }

  function futbolMatchItem(m, map, F) {
    const home = norm(m.Saha).startsWith('ic');
    const score = home ? `${m.Atılan}–${m.Yenilen}` : `${m.Yenilen}–${m.Atılan}`;
    const teams = home
      ? `${crest(BJK, map)}<span class="nm">Beşiktaş</span><span class="m-score">${esc(score)}</span><span class="nm">${esc(m.Rakip)}</span>${crest(m.Rakip, map)}`
      : `${crest(m.Rakip, map)}<span class="nm">${esc(m.Rakip)}</span><span class="m-score">${esc(score)}</span><span class="nm">Beşiktaş</span>${crest(BJK, map)}`;
    const hasDet = !!(F.details && F.details[m.date]);
    return `<details class="match" data-match-type="f" data-date="${esc(m.date)}">
      <summary>
        <span class="m-when"><b>${dayLabel(m.date, false)}</b><span>${esc(m.Tur || m.Organizasyon || '')}</span></span>
        <span class="m-main">
          <span class="m-teams">${teams}</span>
          <span class="m-sub">${esc(m.Organizasyon || '')}${m.Stadyum ? ' · ' + esc(m.Stadyum) : ''}${m['Maçın oyuncusu'] ? ' · ⭐ ' + esc(m['Maçın oyuncusu']) : ''}</span>
        </span>
        <span class="m-end">${badge(m.Sonuç)}<span class="chev" aria-hidden="true"></span></span>
      </summary>
      <div class="m-body" data-lazy="f" data-date="${esc(m.date)}">${hasDet ? '' : '<p class="dim small">Bu maç için ayrıntılı rapor yok.</p>'}</div>
    </details>`;
  }

  // ---------- Futbol kadro & ekonomi ----------
  const F_SQUAD_COLS = [
    ['no', '#', p => +p.no || 0, p => esc(p.no || '—'), 'c'],
    ['name', 'Oyuncu', p => p.name, p => `<span class="team-cell">${avatar(p.name, p.photo)}<span class="nm strong">${esc(p.name)}</span></span>`, ''],
    ['pos', 'Mevki', p => (p.bio && p.bio.posLong) || p.pos || '', p => esc((p.bio && p.bio.posLong) || p.pos || '—'), 'c'],
    ['country', 'Ülke', p => p.country || '', p => esc(p.country || '—'), ''],
    ['age', 'Yaş', p => p.age != null ? p.age : -1, p => p.age != null ? p.age : '—', 'c'],
    ['contract', 'Sözleşme', p => p.contract || '', p => esc(contractLabel(p.contract)), ''],
    ['prevTeam', 'Önceki takım', p => p.prevTeam || '', p => esc(p.prevTeam || '—'), 'hide-md'],
    ['fee', 'Bonservis', p => p.feeNum != null ? p.feeNum : -1, p => esc(p.feeLabel), ''],
    ['value', 'Piyasa değeri', p => +p.value || -1, p => money(p.value), ''],
    ['wage', 'Maaş', p => +p.wage || -1, p => money(p.wage), ''],
    ['m', 'Maç', p => +((p.comp && p.comp.all && p.comp.all.m) || 0), p => p.comp && p.comp.all ? p.comp.all.m : '—', 'c'],
    ['g', 'Gol', p => +((p.comp && p.comp.all && p.comp.all.g) || 0), p => p.comp && p.comp.all ? p.comp.all.g : '—', 'c'],
    ['a', 'Asist', p => +((p.comp && p.comp.all && p.comp.all.a) || 0), p => p.comp && p.comp.all ? p.comp.all.a : '—', 'c'],
    ['dk', 'Dakika', p => +((p.comp && p.comp.all && p.comp.all.dk) || 0), p => p.comp && p.comp.all ? int(p.comp.all.dk) : '—', 'c'],
    ['ort', 'Ort. puan', p => ratingOf(p), p => ratingOf(p) ? nf(ratingOf(p), 2) : '—', 'c'],
  ];

  function fsquadRegion() {
    const q = norm(sq('fSquad'));
    const total = REFS.fPlayers.length;
    const arr = REFS.fPlayers.filter(p => {
      if (!q) return true;
      return norm([p.name, p.country, (p.bio && p.bio.posLong) || p.pos, p.prevTeam, p.bio && p.bio.place].join(' ')).includes(q);
    });
    const { key, dir } = state.fSquadSort;
    const col = F_SQUAD_COLS.find(c => c[0] === key) || F_SQUAD_COLS[F_SQUAD_COLS.length - 1];
    arr.sort((a, b) => {
      const va = col[2](a), vb = col[2](b);
      let d;
      if (typeof va === 'number' && typeof vb === 'number') d = va - vb;
      else d = String(va).localeCompare(String(vb), 'tr');
      return d * dir || String(a.name).localeCompare(String(b.name), 'tr');
    });
    const head = `<tr>${F_SQUAD_COLS.map(c => `<th class="sortable ${c[5] || ''} ${key === c[0] ? 'active' : ''}" data-sort-fs="${c[0]}" tabindex="0" role="button">${esc(c[1])}</th>`).join('')}</tr>`;
    const body = arr.map(p => `<tr class="clickable" data-open-fplayer="${p._i}" tabindex="0">${F_SQUAD_COLS.map(c => `<td class="${c[4]}">${c[3](p)}</td>`).join('')}</tr>`).join('');
    return `<p class="result-count small dim">${arr.length}${q ? ' / ' + total : ''} oyuncu · satıra dokununca oyuncu detayı açılır · sütun başlığı sıralar</p>
      ${arr.length ? `<div class="table-wrap"><table class="squad-table"><thead>${head}</thead><tbody>${body}</tbody></table></div>` : '<p class="dim small empty-msg">Aramanızla eşleşen oyuncu yok.</p>'}`;
  }

  function fPlayerDrawerHtml(i) {
    const p = REFS.fPlayers[i];
    if (!p) return '<div class="drawer-empty">Oyuncu bulunamadı.</div>';
    const bio = p.bio || {};
    const comps = [['Tümü', 'all'], ['Süper Lig', 'sl'], ['Avrupa Ligi', 'uel'], ['Türkiye Kupası', 'tk']];
    const compCards = comps.map(([label, key]) => {
      const c = p.comp && p.comp[key];
      if (!c) return '';
      const ort = typeof c.ort === 'number' ? c.ort : null;
      return `<div class="comp-card ${key === 'all' ? 'all' : ''}">
        <span class="eyebrow">${label}</span>
        <div class="comp-grid">
          <div><b>${c.m ?? 0}</b><small>maç</small></div>
          <div><b>${c.g ?? 0}</b><small>gol</small></div>
          <div><b>${c.a ?? 0}</b><small>asist</small></div>
          <div><b>${c.dk != null ? int(c.dk) : '—'}</b><small>dakika</small></div>
          <div><b>${ort != null ? nf(ort, 2) : '—'}</b><small>ort. puan</small></div>
        </div>
        ${ort != null ? `<div class="rating-bar"><span style="width:${Math.max(2, Math.min(100, ort * 10)).toFixed(0)}%"></span></div>` : ''}
      </div>`;
    }).join('');
    const bioRows = [
      ['Yaş', p.age != null ? p.age + ' yaş' : '—'],
      ['Doğum', bornLabel(p.born)],
      ['Ülke', p.country || '—'],
      ['Doğum yeri', bio.place || '—'],
      ['Boy', bio.height || '—'],
      ['Ayak', bio.foot || '—'],
      ['Milli maç', bio.caps || '—'],
      ['Mevki', bio.posLong || p.pos || '—'],
    ].filter(([, v]) => v && v !== '—' && v !== 'N/A');
    return `<div class="drawer-top">
        <div class="drawer-photo">${avatar(p.name, p.photo, 'xl')}</div>
        <div class="drawer-title"><span class="eyebrow">Futbol · ${esc((bio.posLong) || p.pos || 'Oyuncu')}</span><h2>${esc(p.name)}</h2><p class="drawer-sub">${p.no ? '#' + esc(p.no) + ' · ' : ''}${esc(p.country || '')}${p.age != null ? ' · ' + p.age + ' yaş' : ''}</p></div>
        <button type="button" class="drawer-close" data-close-drawer aria-label="Kapat">×</button>
      </div>
      <div class="drawer-section">
        <span class="eyebrow">Sözleşme & Ekonomi</span>
        <div class="bio-grid">
          <div><span>Piyasa değeri</span><b class="gold">${money(p.value)}</b></div>
          <div><span>Bonservis</span><b>${esc(p.feeLabel)}</b></div>
          <div><span>Yıllık maaş</span><b>${money(p.wage)}</b></div>
          <div><span>Sözleşme bitişi</span><b>${esc(contractLabel(p.contract))}</b></div>
          <div><span>Sözleşme başlangıcı</span><b>${esc(contractLabel(bio.since))}</b></div>
          <div><span>Önceki takım</span><b>${esc(p.prevTeam || '—')}</b></div>
        </div>
      </div>
      <div class="drawer-section">
        <span class="eyebrow">Sezon İstatistikleri</span>
        <div class="comp-grid-wrap">${compCards}</div>
      </div>
      ${bioRows.length ? `<div class="drawer-section"><span class="eyebrow">Biyografi</span><div class="bio-grid">${bioRows.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}</div></div>` : ''}
      ${p.sheet ? `<p class="drawer-foot small dim">Kaynak sayfa: ${esc(p.sheet)}</p>` : ''}`;
  }

  function renderFutbol() {
    const F = D.futbol;
    if (!F) return missingCard('futbol-2026-27.json');
    const map = (D.widget && D.widget.logos) || F.logos || {};
    const M = F.matches || [];
    const filter = state.filterF;
    const counts = { all: M.length, SL: M.filter(m => compGroupF(m.Organizasyon) === 'SL').length, AVR: M.filter(m => compGroupF(m.Organizasyon) === 'AVR').length };
    const list = M.filter(m => filter === 'all' || compGroupF(m.Organizasyon) === filter).slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.No - a.No)));
    const chip = (k, label) => `<button type="button" class="chip ${filter === k ? 'active' : ''}" data-filter-f="${k}">${label} <span class="dim">(${counts[k]})</span></button>`;
    const P = REFS.fPlayers;
    const totalVal = P.reduce((a, p) => a + (+p.value || 0), 0);
    const totalWage = P.reduce((a, p) => a + (+p.wage || 0), 0);
    const totalFee = P.reduce((a, p) => a + (p.feeNum != null ? p.feeNum : 0), 0);
    const ages = P.map(p => p.age).filter(v => v != null);
    const avgAge = ages.length ? ages.reduce((a, b) => a + b, 0) / ages.length : null;
    const leaders = F.leaders || {};
    const leaderList = (arr, unit) => `<div class="leader-list">${(arr || []).map((r, i) => `<div class="leader-item"><span class="rk">${i + 1}</span><span class="nm">${esc(r.name)}</span><span class="val">${Number.isInteger(r.v) ? int(r.v) : nf(r.v, 2)} <small>${unit}</small></span></div>`).join('') || '<p class="dim small">Veri yok.</p>'}</div>`;
    const subTabs = `<div class="sub-tabs" role="tablist" aria-label="Futbol görünümü">
      <button type="button" role="tab" aria-selected="${state.fSubTab === 'overview'}" class="sub-tab ${state.fSubTab === 'overview' ? 'active' : ''}" data-f-subtab="overview">Genel Görünüm</button>
      <button type="button" role="tab" aria-selected="${state.fSubTab === 'matrix'}" class="sub-tab ${state.fSubTab === 'matrix' ? 'active' : ''}" data-f-subtab="matrix">▦ Maç Maç Puan Matrisi</button>
    </div>`;
    if (state.fSubTab === 'matrix') {
      return `
        <div class="section-title"><h2>Beşiktaş Futbol · Maç Maç Puan Matrisi</h2><span class="hint">${M.length} maç · ${P.length} kadro oyuncusu · hücreye tıklayarak profili açın</span></div>
        ${subTabs}
        ${renderMatrixShell('futbol')}`;
    }
    return `
      <div class="section-title"><h2>Beşiktaş Futbol · ${esc(F.season || '2026-27')}</h2><span class="hint">sezon dosyası: ${esc(dayTimeLabel(F.updated))}</span></div>
      ${subTabs}
      ${fAnalytics(M, map)}
      ${sectionTitle('Performans Grafiği', 'kümülatif puan & gol farkı · 28 maç')}
      <div class="card chart-card">${trendFChart(F)}</div>
      ${sectionTitle('Fikstür ve Sonuçlar', 'maça dokunarak gol, kutu skoru ve takım istatistiklerini açın')}
      <div class="sticky-filter"><div class="chips">${chip('all', 'Tümü')}${chip('SL', 'Süper Lig')}${chip('AVR', 'Avrupa')}</div><span class="small dim filter-count">${list.length} maç</span></div>
      <div class="match-list" id="fmatch-list">${list.map(m => futbolMatchItem(m, map, F)).join('') || '<div class="card"><p class="dim">Bu filtrede maç yok.</p></div>'}</div>
      <div id="f-economy"></div>
      ${sectionTitle('Kadro ve Ekonomi', `${P.length} oyuncu · piyasa değeri, bonservis, maaş ve performans`)}
      <div class="stat-strip">
        ${kpi('Kadro piyasa değeri', money(totalVal), P.length + ' oyuncu')}
        ${kpi('Toplam yıllık maaş', money(totalWage), 'sözleşmeli kadro')}
        ${kpi('Toplam bonservis', money(totalFee), 'bedelsiz/kiralık hariç')}
        ${kpi('Ortalama yaş', avgAge != null ? nf(avgAge, 1) : '—', 'kadro ortalaması')}
      </div>
      <div class="card squad-card">
        <div class="toolbar">${searchBox('fSquad', 'Oyuncu, ülke, mevki veya önceki takım ara…')}<span class="toolbar-hint small dim">25 oyuncu · ekonomik & performans verileri</span></div>
        <div data-search-out="fSquad">${fsquadRegion()}</div>
      </div>
      ${sectionTitle('Puan Durumu', 'Süper Lig & UEFA Avrupa Ligi lig aşaması')}
      <div class="grid grid-2">${(F.standings || []).map(t => `<div class="card"><div class="card-head"><h3 class="table-head-tour">${tourLogo(t.name, 'md')}<span>${esc(t.name)}</span></h3><span class="sub">${t.rows ? t.rows.length : 0} takım</span></div>${standingsTable(t, map, { withPts: true })}</div>`).join('')}</div>
      ${sectionTitle('Sezon Liderleri', 'Beşiktaş futbol kadrosu')}
      <div class="grid grid-2">
        <div class="card"><div class="card-head"><h3>⚽ Gol Krallığı</h3><span class="sub">sezon toplamı</span></div>${leaderList(leaders.gol, 'gol')}</div>
        <div class="card"><div class="card-head"><h3>🅰 Asist Krallığı</h3><span class="sub">sezon toplamı</span></div>${leaderList(leaders.asist, 'asist')}</div>
      </div>`;
  }


  // ---------- MAÇ MAÇ OYUNCU PUAN MATRİSİ (HEATMAP — DocumentFragment) ----------
  function hmPosGroupF(pos) {
    const p = String(pos || '').toUpperCase();
    if (/GK|KALEC/.test(p)) return 'GK';
    if (/CB|LB|RB|WB|DF|DEF|BEK|STOPER/.test(p)) return 'DEF';
    if (/CM|DM|AM|LM|RM|MF|ORTA/.test(p)) return 'MID';
    if (/ST|CF|LW|RW|FW|FORV|KANAT/.test(p)) return 'FWD';
    return 'OTHER';
  }
  function hmPosGroupB(pos) {
    const p = String(pos || '').toUpperCase();
    if (/GUARD|PG|SG|\(1\)|\(2\)/.test(p)) return 'G';
    if (/FORWARD|SF|PF|\(3\)|\(4\)/.test(p)) return 'F';
    if (/CENTER|C\b|PIVOT|\(5\)/.test(p)) return 'C';
    return 'OTHER';
  }
  // ---------- PR #7: Futbol 39 Metrik Tanımları ----------
  const HMF_METRICS = [
    { id: 'rating', label: 'Puan', key: 'Maç puanı (kaynağa göre)', kind: 'rating', dec: 1, agg: 'avg', sumLabel: 'Ort.', leg: ['8.0+', '7.0–7.9', '6.5–6.9', '<6.5'], min: 5.5, max: 9.0 },
    { id: 'passPct', label: 'Pas %', key: 'Pas isabeti (%)', numKey: 'İsabetli Pas', denKey: 'Toplam pas', kind: 'pct', dec: 0, agg: 'avg', sumLabel: 'Ort.', leg: ['80%+', '60–79%', '40–59%', '<40%'], min: 0, max: 100 },
    { id: 'longPct', label: 'Uzun Pas %', key: 'Uzun pas isabeti (%)', numKey: 'İsabetli uzun pas', denKey: 'Uzun pas sayısı', kind: 'pct', dec: 0, agg: 'avg', sumLabel: 'Ort.', leg: ['80%+', '60–79%', '40–59%', '<40%'], min: 0, max: 100 },
    { id: 'crossPct', label: 'Orta %', key: 'Orta isabeti (%)', numKey: 'İsabetli orta', denKey: 'Orta sayısı', kind: 'pct', dec: 0, agg: 'avg', sumLabel: 'Ort.', leg: ['80%+', '60–79%', '40–59%', '<40%'], min: 0, max: 100 },
    { id: 'groundPct', label: 'Zemin Müc. %', key: 'Zemin mücadelesi kazanma (%)', numKey: 'Kazanılan zemin mücadelesi', denKey: 'Toplam zemin mücadelesi', kind: 'pct', dec: 0, agg: 'avg', sumLabel: 'Ort.', leg: ['80%+', '60–79%', '40–59%', '<40%'], min: 0, max: 100 },
    { id: 'airPct', label: 'Hava %', key: 'Hava topu kazanma (%)', numKey: 'Kazanılan hava topu', denKey: 'Toplam hava mücadelesi', kind: 'pct', dec: 0, agg: 'avg', sumLabel: 'Ort.', leg: ['80%+', '60–79%', '40–59%', '<40%'], min: 0, max: 100 },
    { id: 'tackle', label: 'Müdahale', key: 'Top çalma müdahalesi', kind: 'num', dec: 0, agg: 'sum', sumLabel: 'Top.', leg: ['4+', '2–3', '1', '0'], min: 0, max: 6, thr: [4, 2, 1] },
    { id: 'inter', label: 'Pas Arası', key: 'Pas Arası', kind: 'num', dec: 0, agg: 'sum', sumLabel: 'Top.', leg: ['4+', '2–3', '1', '0'], min: 0, max: 5, thr: [4, 2, 1] },
    { id: 'recov', label: 'Top Kazanma', key: 'Top kazanma', kind: 'num', dec: 0, agg: 'sum', sumLabel: 'Top.', leg: ['8+', '5–7', '2–4', '0–1'], min: 0, max: 12, thr: [8, 5, 2] },
    { id: 'xg', label: 'xG', key: 'Gol Beklentisi (xG)', kind: 'dec', dec: 2, agg: 'sum', sumLabel: 'Top.', leg: ['0.60+', '0.30–0.59', '0.10–0.29', '<0.10'], min: 0, max: 1.0, thr: [0.6, 0.3, 0.1] },
    { id: 'xa', label: 'xA', key: 'Asist Beklentisi (xA)', kind: 'dec', dec: 2, agg: 'sum', sumLabel: 'Top.', leg: ['0.40+', '0.20–0.39', '0.05–0.19', '<0.05'], min: 0, max: 0.7, thr: [0.4, 0.2, 0.05] },
    { id: 'dist', label: 'Koşu km', key: 'Koşu Mesafesi (km)', kind: 'dec', dec: 1, agg: 'avg', sumLabel: 'Ort.', leg: ['11.0+', '9.0–10.9', '6.0–8.9', '<6.0'], min: 0, max: 13, thr: [11, 9, 6] },
    { id: 'spd', label: 'Maks Hız', key: 'Maksimum Hız (km/sa)', kind: 'dec', dec: 1, agg: 'max', sumLabel: 'Rekor', leg: ['33.0+', '31.0–32.9', '28.0–30.9', '<28.0'], min: 22, max: 36, thr: [33, 31, 28] },
  ];
  function hmfMeta(id) {
    return HMF_METRICS.find(m => m.id === id) || HMF_METRICS[0];
  }
  function hmfValOf(s, meta) {
    if (!s || !meta) return null;
    if (meta.kind === 'pct') {
      const den = s[meta.denKey];
      const num = s[meta.numKey];
      if (den != null && Number.isFinite(+den) && +den > 0 && num != null && Number.isFinite(+num)) {
        return (+num / +den) * 100;
      }
      const raw = s[meta.key];
      if (raw != null && raw !== '' && Number.isFinite(+raw)) {
        return +raw <= 1 ? +raw * 100 : +raw;
      }
      return null;
    }
    const raw = s[meta.key];
    return raw != null && raw !== '' && Number.isFinite(+raw) ? +raw : null;
  }
  function hmfFmt(val, meta) {
    if (val == null || !Number.isFinite(val)) return '—';
    if (meta.kind === 'pct') return Math.round(val) + '%';
    if (meta.kind === 'num') return int(val);
    return nf(val, meta.dec ?? 1);
  }
  function hmColorClass(val, sport, metric) {
    if (val == null || !Number.isFinite(val)) return 'hm-c-dnp';
    if (sport === 'futbol') {
      const meta = hmfMeta(metric);
      if (meta.kind === 'pct') {
        if (val >= 80) return 'hm-c-elite';
        if (val >= 60) return 'hm-c-good';
        if (val >= 40) return 'hm-c-mid';
        return 'hm-c-low';
      }
      if (meta.thr) {
        if (val >= meta.thr[0]) return 'hm-c-elite';
        if (val >= meta.thr[1]) return 'hm-c-good';
        if (val >= meta.thr[2]) return 'hm-c-mid';
        return 'hm-c-low';
      }
      if (val >= 8.0) return 'hm-c-elite';
      if (val >= 7.0) return 'hm-c-good';
      if (val >= 6.5) return 'hm-c-mid';
      return 'hm-c-low';
    }
    if (metric === 'pir') {
      if (val >= 20) return 'hm-c-elite';
      if (val >= 12) return 'hm-c-good';
      if (val >= 5) return 'hm-c-mid';
      return 'hm-c-low';
    }
    if (val >= 20) return 'hm-c-elite';
    if (val >= 12) return 'hm-c-good';
    if (val >= 6) return 'hm-c-mid';
    return 'hm-c-low';
  }
  function hmSparklineSvg(values, minV, maxV, sport) {
    const pts = values.filter(v => v != null && Number.isFinite(v));
    if (pts.length < 2) return '<span class="dim">—</span>';
    const W = 68, H = 22, pad = 2.5;
    const lo = Math.min(minV, ...pts), hi = Math.max(maxV, ...pts);
    const span = hi - lo || 1;
    const coords = pts.map((v, i) => {
      const x = pad + (i / (pts.length - 1)) * (W - pad * 2);
      const y = H - pad - ((v - lo) / span) * (H - pad * 2);
      return [x, y];
    });
    const d = coords.map((c, i) => (i === 0 ? 'M' : 'L') + c[0].toFixed(1) + ',' + c[1].toFixed(1)).join(' ');
    const last = coords[coords.length - 1];
    const stroke = sport === 'basketbol' ? '#3A9D9D' : '#D9BA6A';
    return `<svg class="hm-spark" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true"><path d="${d}" fill="none" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" opacity=".88"/><circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="2.2" fill="${stroke}"/></svg>`;
  }

  function buildFutbolMatrixData() {
    const F = D.futbol;
    if (!F) return { matches: [], rows: [] };
    const cfg = state.hmF;
    const matches = (F.matches || [])
      .filter(m => cfg.comp === 'all' || compGroupF(m.Organizasyon) === cfg.comp)
      .slice()
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.No - b.No)));

    const playerMap = new Map();
    REFS.fPlayers.forEach(p => {
      const k = norm(p.name);
      playerMap.set(k, {
        key: k,
        name: p.name,
        no: p.no != null && p.no !== '' ? String(p.no) : '—',
        pos: p.pos || '—',
        posGroup: hmPosGroupF(p.pos),
        photo: p.photo || '',
        squadIndex: p._i,
        inSquad: true,
        cells: new Map(),
      });
    });

    for (const m of matches) {
      const det = F.details && F.details[m.date];
      if (!det || !Array.isArray(det.players)) continue;
      for (const dp of det.players) {
        const k = norm(dp.name);
        if (!playerMap.has(k)) {
          if (cfg.scope === 'squad') continue;
          playerMap.set(k, {
            key: k,
            name: dp.name,
            no: '—',
            pos: '—',
            posGroup: 'OTHER',
            photo: '',
            squadIndex: -1,
            inSquad: false,
            cells: new Map(),
          });
        }
        const s = dp.s || {};
        const meta = hmfMeta(cfg.metric);
        const val = hmfValOf(s, meta);
        const numV = (meta.numKey && s[meta.numKey] != null && Number.isFinite(+s[meta.numKey])) ? +s[meta.numKey] : null;
        const denV = (meta.denKey && s[meta.denKey] != null && Number.isFinite(+s[meta.denKey])) ? +s[meta.denKey] : null;
        const rawRating = s['Maç puanı (kaynağa göre)'];
        const rating = rawRating != null && rawRating !== '' && Number.isFinite(+rawRating) ? +rawRating : null;
        const mins = s['Dakika'] != null && s['Dakika'] !== '' && Number.isFinite(+s['Dakika']) ? +s['Dakika'] : null;
        const nv = key => (s[key] != null && s[key] !== '' && Number.isFinite(+s[key]) ? +s[key] : null);
        playerMap.get(k).cells.set(m.date, {
          val,
          ratio: (numV != null && denV != null && denV > 0) ? `${numV}/${denV}` : '',
          rating,
          min: mins,
          g: nv('Gol') ?? 0,
          a: nv('Asist') ?? 0,
          sh: nv('Toplam Şut'),
          sot: nv('İsabetli Şut'),
          pas: nv('İsabetli Pas'),
          pasTot: nv('Toplam pas'),
          cross: nv('İsabetli orta'),
          crossTot: nv('Orta sayısı'),
          grd: nv('Kazanılan zemin mücadelesi'),
          grdTot: nv('Toplam zemin mücadelesi'),
          air: nv('Kazanılan hava topu'),
          airTot: nv('Toplam hava mücadelesi'),
          tkl: nv('Top çalma müdahalesi'),
          xg: nv('Gol Beklentisi (xG)'),
          xa: nv('Asist Beklentisi (xA)'),
        });
      }
    }

    const q = norm(cfg.q);
    const rows = [];
    for (const r of playerMap.values()) {
      if (cfg.scope === 'squad' && !r.inSquad) continue;
      if (cfg.pos !== 'all' && r.posGroup !== cfg.pos) continue;
      if (q && !norm(r.name + ' ' + r.pos + ' ' + r.no).includes(q)) continue;
      const vals = [];
      for (const m of matches) {
        const c = r.cells.get(m.date);
        if (c && c.val != null) vals.push(c.val);
      }
      const meta = hmfMeta(cfg.metric);
      r.mp = vals.length;
      if (meta.agg === 'sum') {
        r.avg = vals.length ? vals.reduce((a, b) => a + b, 0) : null;
      } else if (meta.agg === 'max') {
        r.avg = vals.length ? Math.max(...vals) : null;
      } else {
        r.avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
      }
      r.hi = vals.length ? Math.max(...vals) : null;
      r.lo = vals.length ? Math.min(...vals) : null;
      r.vals = matches.map(m => { const c = r.cells.get(m.date); return c ? c.val : null; });
      rows.push(r);
    }

    rows.sort((a, b) => {
      if (cfg.sort === 'no') {
        const na = parseInt(a.no, 10), nb = parseInt(b.no, 10);
        return (Number.isFinite(na) ? na : 999) - (Number.isFinite(nb) ? nb : 999);
      }
      if (cfg.sort === 'mp') return (b.mp - a.mp) || ((b.avg || 0) - (a.avg || 0));
      if (cfg.sort === 'hi') return ((b.hi || 0) - (a.hi || 0)) || ((b.avg || 0) - (a.avg || 0));
      return ((b.avg || -1) - (a.avg || -1)) || (b.mp - a.mp);
    });
    return { matches, rows };
  }

  function buildBasketbolMatrixData() {
    const B = D.basketbol;
    if (!B) return { matches: [], rows: [] };
    const cfg = state.hmB;
    const matches = (B.matches || [])
      .filter(m => cfg.comp === 'all' || m.org === cfg.comp)
      .slice()
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.no - b.no)));

    const q = norm(cfg.q);
    const rows = [];
    for (const p of REFS.bPlayers || []) {
      const displayName = PN.toFirstLast(p.name);
      const posGroup = hmPosGroupB(p.pos);
      if (cfg.pos !== 'all' && posGroup !== cfg.pos) continue;
      if (q && !norm(displayName + ' ' + (p.pos || '') + ' ' + (p.no || '')).includes(q)) continue;
      const cells = new Map();
      for (const g of p.games || []) {
        const no = +g['S.N.'];
        const isDnp = String(g['Dakika'] || '').toUpperCase() === 'DNP' || String(g['Sayı'] || '').toUpperCase() === 'DNP';
        if (isDnp) continue;
        const pts = Number.isFinite(+g['Sayı']) ? +g['Sayı'] : null;
        const pir = Number.isFinite(+g['PIR']) ? +g['PIR'] : null;
        cells.set(no, {
          val: cfg.metric === 'pir' ? pir : pts,
          pts,
          pir,
          min: g['Dakika'] || '—',
          reb: Number.isFinite(+g['Total']) ? +g['Total'] : 0,
          ast: Number.isFinite(+g['AST']) ? +g['AST'] : 0,
          stl: Number.isFinite(+g['STL']) ? +g['STL'] : 0,
          to: Number.isFinite(+g['TO']) ? +g['TO'] : 0,
          p2: `${g['2P İsabet'] ?? 0}/${g['2P Deneme'] ?? 0}`,
          p3: `${g['3P İsabet'] ?? 0}/${g['3P Deneme'] ?? 0}`,
          ft: `${g['FT İsabet'] ?? 0}/${g['FT Deneme'] ?? 0}`,
        });
      }
      const vals = [];
      for (const m of matches) {
        const c = cells.get(+m.no);
        if (c && c.val != null) vals.push(c.val);
      }
      rows.push({
        key: norm(displayName),
        name: displayName,
        no: p.no != null && p.no !== '' ? String(p.no) : '—',
        pos: String(p.pos || '—').replace(/\s*\(\d\)\s*/, ''),
        posGroup,
        photo: p.photo || '',
        squadIndex: p._i,
        cells,
        mp: vals.length,
        avg: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null,
        hi: vals.length ? Math.max(...vals) : null,
        lo: vals.length ? Math.min(...vals) : null,
        vals: matches.map(m => { const c = cells.get(+m.no); return c ? c.val : null; }),
      });
    }

    rows.sort((a, b) => {
      if (cfg.sort === 'no') {
        const na = parseInt(a.no, 10), nb = parseInt(b.no, 10);
        return (Number.isFinite(na) ? na : 999) - (Number.isFinite(nb) ? nb : 999);
      }
      if (cfg.sort === 'mp') return (b.mp - a.mp) || ((b.avg || 0) - (a.avg || 0));
      if (cfg.sort === 'hi') return ((b.hi || -99) - (a.hi || -99)) || ((b.avg || -99) - (a.avg || -99));
      return ((b.avg || -99) - (a.avg || -99)) || (b.mp - a.mp);
    });
    return { matches, rows };
  }

  function renderMatrixShell(sport) {
    if (sport === 'futbol') {
      const cfg = state.hmF;
      const chip = (k, label) => `<button type="button" class="chip sm ${cfg.comp === k ? 'active' : ''}" data-hmf-comp="${k}">${label}</button>`;
      return `<section class="hm-panel" aria-label="Futbol maç maç oyuncu puan matrisi">
        <div class="hm-toolbar">
          <div class="hm-toolbar-row">
            <div class="hm-controls-left">
              <div class="chips">${chip('all', 'Tümü')}${chip('SL', 'Süper Lig')}${chip('AVR', 'Avrupa')}</div>
              <select class="hm-select" data-hmf-pos aria-label="Mevki filtresi">
                <option value="all"${cfg.pos === 'all' ? ' selected' : ''}>Tüm mevkiler</option>
                <option value="GK"${cfg.pos === 'GK' ? ' selected' : ''}>Kaleci (GK)</option>
                <option value="DEF"${cfg.pos === 'DEF' ? ' selected' : ''}>Defans</option>
                <option value="MID"${cfg.pos === 'MID' ? ' selected' : ''}>Orta Saha</option>
                <option value="FWD"${cfg.pos === 'FWD' ? ' selected' : ''}>Forvet</option>
              </select>
              <select class="hm-select" data-hmf-scope aria-label="Oyuncu kapsamı">
                <option value="squad"${cfg.scope === 'squad' ? ' selected' : ''}>Güncel kadro (${REFS.fPlayers.length})</option>
                <option value="all"${cfg.scope === 'all' ? ' selected' : ''}>Maçta oynayan tümü</option>
              </select>
            </div>
            <div class="hm-controls-right">
              <input type="search" class="search-input hm-search" data-hmf-q value="${esc(cfg.q)}" placeholder="Oyuncu veya no ara…" aria-label="Futbol matrisinde oyuncu ara">
              <select class="hm-select" data-hmf-sort aria-label="Sıralama">
                <option value="avg"${cfg.sort === 'avg' ? ' selected' : ''}>Ort. puana göre</option>
                <option value="no"${cfg.sort === 'no' ? ' selected' : ''}>Forma no'ya göre</option>
                <option value="mp"${cfg.sort === 'mp' ? ' selected' : ''}>Oynanan maça göre</option>
                <option value="hi"${cfg.sort === 'hi' ? ' selected' : ''}>En yüksek puana göre</option>
              </select>
              <button type="button" class="hm-export-btn" data-hm-export="futbol" title="CSV olarak indir">⬇ CSV</button>
            </div>
          </div>
          <div class="hm-metric-pills" role="group" aria-label="Futbol matris metriği">
            ${HMF_METRICS.map(m => `<button type="button" class="chip sm ${(cfg.metric || 'rating') === m.id ? 'active' : ''}" data-hmf-metric="${m.id}">${esc(m.label)}</button>`).join('')}
          </div>
          <div class="hm-legend-bar">
            <div class="hm-legend-items" id="hmf-legend">
              ${(() => { const mm = hmfMeta(cfg.metric); return `<span class="hm-leg"><i class="hm-swatch elite"></i>${esc(mm.leg[0])}</span><span class="hm-leg"><i class="hm-swatch good"></i>${esc(mm.leg[1])}</span><span class="hm-leg"><i class="hm-swatch mid"></i>${esc(mm.leg[2])}</span><span class="hm-leg"><i class="hm-swatch low"></i>${esc(mm.leg[3])}</span><span class="hm-leg"><i class="hm-swatch dnp"></i>Veri yok</span>`; })()}
            </div>
            <span class="small dim" id="hmf-count"></span>
          </div>
        </div>
        <div class="hm-scroll" id="hmf-mount"></div>
      </section>`;
    }

    const cfg = state.hmB;
    const chip = (k, label) => `<button type="button" class="chip teal sm ${cfg.comp === k ? 'active' : ''}" data-hmb-comp="${k}">${label}</button>`;
    const mChip = (k, label) => `<button type="button" class="chip sm ${cfg.metric === k ? 'active' : ''}" data-hmb-metric="${k}">${label}</button>`;
    return `<section class="hm-panel" aria-label="Basketbol maç maç oyuncu matrisi">
      <div class="hm-toolbar">
        <div class="hm-toolbar-row">
          <div class="hm-controls-left">
            <div class="chips">${chip('all', 'Tümü')}${chip('EuroLeague', 'EuroLeague')}${chip('BSL', 'BSL')}</div>
            <div class="toggle-group" role="group" aria-label="Basketbol metrik seçimi">${mChip('pts', 'Sayı')}${mChip('pir', 'PIR')}</div>
            <select class="hm-select" data-hmb-pos aria-label="Mevki filtresi">
              <option value="all"${cfg.pos === 'all' ? ' selected' : ''}>Tüm mevkiler</option>
              <option value="G"${cfg.pos === 'G' ? ' selected' : ''}>Guard</option>
              <option value="F"${cfg.pos === 'F' ? ' selected' : ''}>Forvet</option>
              <option value="C"${cfg.pos === 'C' ? ' selected' : ''}>Pivot</option>
            </select>
          </div>
          <div class="hm-controls-right">
            <input type="search" class="search-input hm-search" data-hmb-q value="${esc(cfg.q)}" placeholder="Oyuncu veya no ara…" aria-label="Basketbol matrisinde oyuncu ara">
            <select class="hm-select" data-hmb-sort aria-label="Sıralama">
              <option value="avg"${cfg.sort === 'avg' ? ' selected' : ''}>Ort. değere göre</option>
              <option value="no"${cfg.sort === 'no' ? ' selected' : ''}>Forma no'ya göre</option>
              <option value="mp"${cfg.sort === 'mp' ? ' selected' : ''}>Oynanan maça göre</option>
              <option value="hi"${cfg.sort === 'hi' ? ' selected' : ''}>En yüksek değere göre</option>
            </select>
            <button type="button" class="hm-export-btn" data-hm-export="basketbol" title="CSV olarak indir">⬇ CSV</button>
          </div>
        </div>
        <div class="hm-legend-bar">
          <div class="hm-legend-items">
            <span class="hm-leg"><i class="hm-swatch elite"></i>20+</span>
            <span class="hm-leg"><i class="hm-swatch good"></i>12–19</span>
            <span class="hm-leg"><i class="hm-swatch mid"></i>${cfg.metric === 'pir' ? '5–11' : '6–11'}</span>
            <span class="hm-leg"><i class="hm-swatch low"></i>${cfg.metric === 'pir' ? '&lt;5' : '&lt;6'}</span>
            <span class="hm-leg"><i class="hm-swatch dnp"></i>DNP</span>
          </div>
          <span class="small dim" id="hmb-count"></span>
        </div>
      </div>
      <div class="hm-scroll" id="hmb-mount"></div>
    </section>`;
  }

  function mountMatrixTable(sport) {
    const isF = sport === 'futbol';
    const mount = $(isF ? '#hmf-mount' : '#hmb-mount');
    const countEl = $(isF ? '#hmf-count' : '#hmb-count');
    if (!mount) return;
    const data = isF ? buildFutbolMatrixData() : buildBasketbolMatrixData();
    const { matches, rows } = data;
    const metric = isF ? (state.hmF.metric || 'rating') : state.hmB.metric;
    const fMeta = isF ? hmfMeta(metric) : null;
    if (isF) {
      const legEl = $('#hmf-legend');
      if (legEl) legEl.innerHTML = `<span class="hm-leg"><i class="hm-swatch elite"></i>${esc(fMeta.leg[0])}</span><span class="hm-leg"><i class="hm-swatch good"></i>${esc(fMeta.leg[1])}</span><span class="hm-leg"><i class="hm-swatch mid"></i>${esc(fMeta.leg[2])}</span><span class="hm-leg"><i class="hm-swatch low"></i>${esc(fMeta.leg[3])}</span><span class="hm-leg"><i class="hm-swatch dnp"></i>Veri yok</span>`;
    }
    if (countEl) countEl.textContent = `${rows.length} oyuncu · ${matches.length} maç${isF ? ' · ' + fMeta.label : ''}`;

    mount.innerHTML = '';
    if (!rows.length || !matches.length) {
      mount.innerHTML = `<div class="hm-empty"><b>Filtreyle eşleşen kayıt bulunamadı</b><span>Arama veya filtre koşullarını sıfırlayıp tekrar deneyin.</span><button type="button" class="btn-retry" data-hm-reset="${sport}">Filtreleri Temizle</button></div>`;
      return;
    }

    const frag = document.createDocumentFragment();
    const table = document.createElement('table');
    table.className = 'hm-table';
    table.dataset.hmSport = sport;

    const thead = document.createElement('thead');
    const htr = document.createElement('tr');
    const thP = document.createElement('th');
    thP.className = 'hm-col-player';
    thP.textContent = 'Oyuncu';
    htr.appendChild(thP);

    matches.forEach((m, ci) => {
      const th = document.createElement('th');
      th.className = 'hm-col-match';
      th.dataset.col = String(ci);
      const opp = isF ? m.Rakip : m.rival;
      const res = isF ? m.Sonuç : m.res;
      const sc = isF ? `${m.Atılan}-${m.Yenilen}` : `${m.pts}-${m.opp}`;
      const mKey = isF ? m.date : String(m.no);
      th.dataset.matchJump = mKey;
      th.title = `${dayLabel(m.date, true)} · ${opp} (${sc}) — maç detayına git`;
      th.innerHTML = `<div class="hm-m-head"><span class="hm-m-date">${esc(dayLabel(m.date, false))}</span><span class="hm-m-opp">${esc(shortOpp(opp, 3))}</span><span class="hm-m-score ${resClass(res)}">${esc(sc)}</span></div>`;
      htr.appendChild(th);
    });

    [['O', 'hm-sum hm-sum-mp'], [isF ? fMeta.sumLabel : (metric === 'pir' ? 'PIR' : 'Sayı'), 'hm-sum hm-sum-avg'], ['Mak/Min', 'hm-sum hm-sum-hl'], ['Trend', 'hm-sum hm-sum-spk']].forEach(([lbl, cls]) => {
      const th = document.createElement('th');
      th.className = cls;
      th.textContent = lbl;
      htr.appendChild(th);
    });
    thead.appendChild(htr);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    rows.forEach((r, ri) => {
      const tr = document.createElement('tr');
      tr.dataset.row = String(ri);

      const tdP = document.createElement('td');
      tdP.className = 'hm-col-player';
      tdP.innerHTML = `<button type="button" class="hm-p-cell" data-player-key="${esc(sport + ':' + r.name)}" title="${esc(r.name)} künyesi">
        ${avatar(r.name, r.photo)}
        <span class="hm-p-meta"><span class="hm-p-name">${esc(r.name)}</span><span class="hm-p-sub"><span class="hm-no">#${esc(r.no)}</span><span class="hm-pos">${esc(r.pos)}</span></span></span>
      </button>`;
      tr.appendChild(tdP);

      matches.forEach((m, ci) => {
        const td = document.createElement('td');
        td.dataset.col = String(ci);
        td.dataset.row = String(ri);
        const key = isF ? m.date : +m.no;
        const cell = r.cells.get(key);
        const val = cell ? cell.val : null;
        td.className = 'hm-cell ' + hmColorClass(val, sport, metric);
        if (val != null) {
          td.textContent = isF ? hmfFmt(val, fMeta) : int(val);
          td.tabIndex = 0;
          td._hmInfo = { sport, metric, fMeta, player: r, match: m, cell };
        } else {
          td.textContent = '—';
        }
        tr.appendChild(td);
      });

      const tdMp = document.createElement('td');
      tdMp.className = 'hm-sum hm-sum-mp';
      tdMp.textContent = r.mp ? String(r.mp) : '0';
      tr.appendChild(tdMp);

      const tdAvg = document.createElement('td');
      tdAvg.className = 'hm-sum hm-sum-avg';
      tdAvg.textContent = r.avg != null ? (isF ? hmfFmt(r.avg, fMeta) : nf(r.avg, 1)) : '—';
      tr.appendChild(tdAvg);

      const tdHL = document.createElement('td');
      tdHL.className = 'hm-sum hm-sum-hl';
      tdHL.innerHTML = r.hi != null ? `<span class="hi">${isF ? hmfFmt(r.hi, fMeta) : int(r.hi)}</span> <span class="dim">/</span> <span class="lo">${isF ? hmfFmt(r.lo, fMeta) : int(r.lo)}</span>` : '<span class="dim">—</span>';
      tr.appendChild(tdHL);

      const tdSpk = document.createElement('td');
      tdSpk.className = 'hm-sum hm-sum-spk';
      tdSpk.innerHTML = hmSparklineSvg(r.vals, isF ? fMeta.min : 0, isF ? fMeta.max : 26, sport);
      tr.appendChild(tdSpk);

      tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    frag.appendChild(table);
    mount.appendChild(frag);
  }

  let hmActiveCol = null;
  let hmActiveRow = null;
  let hmFocusedCell = null;
  function clearHmHighlight(table) {
    if (!table) return;
    if (hmActiveRow) { hmActiveRow.classList.remove('hm-row-hl'); hmActiveRow = null; }
    if (hmActiveCol != null) {
      table.querySelectorAll('.hm-col-hl').forEach(el => el.classList.remove('hm-col-hl'));
      hmActiveCol = null;
    }
  }
  function showHmTooltip(td, ev) {
    const tip = $('#hm-tooltip');
    if (!tip || !td || !td._hmInfo) return;
    const { sport, metric, player, match, cell } = td._hmInfo;
    const isF = sport === 'futbol';
    const val = cell.val;
    const valCls = hmColorClass(val, sport, metric).includes('low') ? 'low' : hmColorClass(val, sport, metric).includes('mid') ? 'mid' : '';
    const opp = isF ? match.Rakip : match.rival;
    const sc = isF ? `${match.Atılan}–${match.Yenilen}` : `${match.pts}–${match.opp}`;
    let gridHtml = '';
    if (isF) {
      gridHtml = `<span>Dakika: <b>${cell.min != null ? cell.min + "'" : '—'}</b></span>
        <span>Puan: <b>${cell.rating != null ? nf(cell.rating, 2) : '—'}</b></span>
        <span>Gol / Asist: <b>${cell.g} / ${cell.a}</b></span>
        <span>Pas: <b>${cell.pas != null ? cell.pas : '—'}${cell.pasTot != null ? '/' + cell.pasTot : ''}</b></span>
        ${cell.crossTot != null ? `<span>Orta: <b>${cell.cross ?? 0}/${cell.crossTot}</b></span>` : ''}
        ${cell.grdTot != null ? `<span>Zemin: <b>${cell.grd ?? 0}/${cell.grdTot}</b></span>` : ''}
        ${cell.airTot != null ? `<span>Hava: <b>${cell.air ?? 0}/${cell.airTot}</b></span>` : ''}
        ${cell.tkl != null ? `<span>Müdahale: <b>${cell.tkl}</b></span>` : ''}
        ${cell.xg != null ? `<span>xG: <b>${nf(cell.xg, 2)}</b></span>` : ''}`;
    } else {
      gridHtml = `<span>Dakika: <b>${esc(cell.min)}</b></span>
        <span>Sayı / PIR: <b>${cell.pts ?? '—'} / ${cell.pir ?? '—'}</b></span>
        <span>Rib / Ast: <b>${cell.reb} / ${cell.ast}</b></span>
        <span>TÇ / TK: <b>${cell.stl} / ${cell.to}</b></span>
        <span>2S / 3S: <b>${esc(cell.p2)} · ${esc(cell.p3)}</b></span>
        <span>SA: <b>${esc(cell.ft)}</b></span>`;
    }
    const tipVal = isF ? (hmfFmt(val, hmfMeta(metric)) + (cell.ratio ? ' (' + cell.ratio + ')' : '')) : int(val);
    tip.innerHTML = `<div class="ht-head"><span class="ht-name">${esc(player.name)}</span><span class="ht-val ${valCls}">${esc(tipVal)}</span></div>
      <div class="ht-match">${esc(dayLabel(match.date, true))} · ${esc(opp)} (${esc(sc)})</div>
      <div class="ht-grid">${gridHtml}</div>`;
    tip.hidden = false;
    const pad = 12;
    const rect = td.getBoundingClientRect();
    let x = ev && ev.clientX ? ev.clientX + 14 : rect.left + rect.width / 2;
    let y = ev && ev.clientY ? ev.clientY + 14 : rect.bottom + 8;
    const tw = tip.offsetWidth || 230, th = tip.offsetHeight || 120;
    if (x + tw + pad > window.innerWidth) x = Math.max(pad, window.innerWidth - tw - pad);
    if (y + th + pad > window.innerHeight) y = Math.max(pad, (ev && ev.clientY ? ev.clientY : rect.top) - th - 12);
    tip.style.left = x + 'px';
    tip.style.top = y + 'px';
  }
  function hideHmTooltip() {
    const tip = $('#hm-tooltip');
    if (tip) tip.hidden = true;
  }
  function exportMatrixCsv(sport) {
    const isF = sport === 'futbol';
    const data = isF ? buildFutbolMatrixData() : buildBasketbolMatrixData();
    const csvCell = v => {
      const s = String(v == null ? '' : v).replace(/"/g, '""');
      return /[",;\n\r]/.test(s) ? `"${s}"` : s;
    };
    const fMeta = isF ? hmfMeta(state.hmF.metric) : null;
    const metricLabel = isF ? fMeta.id : state.hmB.metric;
    const sumHead = isF ? fMeta.sumLabel : 'Ortalama';
    const head = ['Oyuncu', 'No', 'Mevki', ...data.matches.map(m => `${m.date} ${isF ? m.Rakip : m.rival}`), 'Oynanan', sumHead, 'En Yüksek', 'En Düşük'];
    const lines = [head.map(csvCell).join(',')];
    for (const r of data.rows) {
      const cells = data.matches.map(m => {
        const c = r.cells.get(isF ? m.date : +m.no);
        return c && c.val != null ? (isF ? Number(c.val).toFixed(fMeta.dec ?? 1) : c.val) : '';
      });
      lines.push([r.name, r.no, r.pos, ...cells, r.mp, r.avg != null ? Number(r.avg).toFixed(isF ? (fMeta.dec ?? 1) : 2) : '', r.hi != null ? Number(r.hi).toFixed(isF ? (fMeta.dec ?? 1) : 0) : '', r.lo != null ? Number(r.lo).toFixed(isF ? (fMeta.dec ?? 1) : 0) : ''].map(csvCell).join(','));
    }
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bjk-${sport}-matris-${metricLabel}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ---------- BASKETBOL ----------
  function basTeamName(n) { return String(n || '').replace(/Beşiktaş Fuzul İstanbul/i, 'Beşiktaş').replace(/Besiktas Fuzul Istanbul/i, 'Beşiktaş'); }

  function bAnalytics(M, map) {
    const sorted = M.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.no || 0) - (b.no || 0)));
    const n = sorted.length || 1;
    const seq = sorted.map(m => m.res);
    const g = seq.filter(x => x === 'G').length, l = seq.filter(x => x === 'M').length, d = seq.length - g - l;
    const split = arr => {
      const gg = arr.filter(m => m.res === 'G').length, ll = arr.filter(m => m.res === 'M').length;
      const pf = arr.reduce((a, m) => a + (+m.pts || 0), 0), pa = arr.reduce((a, m) => a + (+m.opp || 0), 0);
      return { n: arr.length, g: gg, l: ll, d: arr.length - gg - ll, pf, pa, avgPts: arr.length ? pf / arr.length : 0, avgOpp: arr.length ? pa / arr.length : 0, margin: arr.length ? (pf - pa) / arr.length : 0, wr: arr.length ? gg / arr.length * 100 : 0 };
    };
    const all = split(sorted);
    const el = split(sorted.filter(m => m.org === 'EuroLeague')), bsl = split(sorted.filter(m => m.org === 'BSL'));
    const home = split(sorted.filter(m => m.bjkHome)), away = split(sorted.filter(m => !m.bjkHome));
    const pf = all.pf, pa = all.pa, marginTotal = pf - pa;
    const wins = sorted.filter(m => m.res === 'G').slice().sort((a, b) => ((+b.pts || 0) - (+b.opp || 0)) - ((+a.pts || 0) - (+a.opp || 0)));
    const losses = sorted.filter(m => m.res === 'M').slice().sort((a, b) => ((+a.pts || 0) - (+a.opp || 0)) - ((+b.pts || 0) - (+b.opp || 0)));
    const bigWin = wins[0], badLoss = losses[0];
    let curW = 0, curL = 0; for (let i = seq.length - 1; i >= 0 && seq[i] === seq[seq.length - 1]; i--) { if (seq[i] === 'G') curW++; else curL++; }
    let bestW = 0, wRun = 0; for (const r of seq) { if (r === 'G') { wRun++; bestW = Math.max(bestW, wRun); } else wRun = 0; }
    const sums = { p2m: 0, p2a: 0, p3m: 0, p3a: 0, ftm: 0, fta: 0, pir: 0, stl: 0, blk: 0 };
    for (const m of sorted) { const t = m.team || {}; sums.p2m += +t['2S isabet'] || 0; sums.p2a += +t['2S deneme'] || 0; sums.p3m += +t['3S isabet'] || 0; sums.p3a += +t['3S deneme'] || 0; sums.ftm += +t['SA isabet'] || 0; sums.fta += +t['SA deneme'] || 0; sums.pir += +t['PIR'] || 0; sums.stl += +t['Top çalma'] || 0; sums.blk += +t['Blok'] || 0; }
    const p2p = sums.p2a ? sums.p2m / sums.p2a : null, p3p = sums.p3a ? sums.p3m / sums.p3a : null, ftp = sums.fta ? sums.ftm / sums.fta : null;
    const leagueCard = (title, s, cls) => `<div class="lg-split ${cls}"><div class="venue-head"><span class="eyebrow">${title}</span><b>${s.n} maç</b></div><div class="lg-rec"><b>${s.g}G ${s.l}M</b><span>%${nf(s.wr, 0)} galibiyet</span></div><div class="lg-nums"><span>${nf(s.avgPts, 1)} <small>atılan</small></span><span>${nf(s.avgOpp, 1)} <small>yenilen</small></span><span class="${s.margin >= 0 ? 'pos' : 'neg'}">${s.margin > 0 ? '+' : ''}${nf(s.margin, 1)} <small>fark</small></span></div><div class="venue-bar"><span class="g" style="width:${s.n ? (s.g / s.n * 100).toFixed(1) : 0}%"></span><span class="m" style="width:${s.n ? (s.l / s.n * 100).toFixed(1) : 0}%"></span></div></div>`;
    const venueTile = (title, s, cls) => `<div class="venue-tile ${cls}"><span class="eyebrow">${title}</span><b>${s.g}G ${s.l}M</b><small>${nf(s.avgPts, 1)} atılan · ${nf(s.avgOpp, 1)} yenilen · fark ${s.margin > 0 ? '+' : ''}${nf(s.margin, 1)}</small></div>`;
    return `<div class="analytics-grid">
      <article class="card accent-teal">
        <div class="card-head"><h3>Sezon Karnesi</h3><span class="sub">${n} maç · ${M.filter(m => m.org === 'EuroLeague').length} EL · ${M.filter(m => m.org === 'BSL').length} BSL</span></div>
        <div class="karne-grid">
          <div class="karne-donut">${donut(n ? g / n * 100 : 0, 'Galibiyet', 'teal')}</div>
          <div class="split-bars">
            <div class="sb-row"><span class="sb-k">Galibiyet</span><span class="sb-track"><span class="sb-fill g" style="width:${n ? (g / n * 100).toFixed(1) : 0}%"></span></span><b>${g}</b><small>%${nf(n ? g / n * 100 : 0, 0)}</small></div>
            <div class="sb-row"><span class="sb-k">Mağlubiyet</span><span class="sb-track"><span class="sb-fill m" style="width:${n ? (l / n * 100).toFixed(1) : 0}%"></span></span><b>${l}</b><small>%${nf(n ? l / n * 100 : 0, 0)}</small></div>
            ${d ? `<div class="sb-row"><span class="sb-k">Beraberlik</span><span class="sb-track"><span class="sb-fill b" style="width:${(d / n * 100).toFixed(1)}%"></span></span><b>${d}</b></div>` : ''}
            <div class="sb-meta"><span>Sayı <b>${int(pf)}:${int(pa)}</b></span><span>Maç ort. <b>${nf(all.avgPts, 1)}:${nf(all.avgOpp, 1)}</b></span><span>Fark <b>${marginTotal > 0 ? '+' : ''}${nf(all.margin, 1)}</b></span></div>
            <div class="form-row"><span class="eyebrow">Form</span>${formPills(seq, 8)}</div>
          </div>
        </div>
      </article>
      <article class="card accent-gold">
        <div class="card-head"><h3>Lig Dağılımı</h3><span class="sub">EuroLeague &amp; Basketbol Süper Ligi</span></div>
        <div class="lg-splits">${leagueCard('EuroLeague', el, 'el')}${leagueCard('Basketbol Süper Ligi', bsl, 'bsl')}</div>
      </article>
      <article class="card">
        <div class="card-head"><h3>Ev / Deplasman &amp; Öne Çıkanlar</h3><span class="sub">iç saha avantajı · seriler</span></div>
        <div class="venue-pair">${venueTile('İç Saha', home, 'home')}${venueTile('Deplasman', away, 'away')}</div>
        <div class="kpi-grid">
          ${kpi('Ortalama sayı', nf(all.avgPts, 1), 'attığı: ' + int(pf) + ' toplam')}
          ${kpi('Ortalama yenilen', nf(all.avgOpp, 1), 'yedikleri toplam ' + int(pa))}
          ${kpi('Ortalama fark', (all.margin > 0 ? '+' : '') + nf(all.margin, 1), 'maç başına')}
          ${kpi('En farklı galibiyet', bigWin ? `+${(+bigWin.pts - +bigWin.opp)}` : '—', bigWin ? `${esc(basTeamName(bigWin.rival))} · ${bigWin.pts}–${bigWin.opp}` : '')}
          ${kpi('En ağır yenilgi', badLoss ? `${(+badLoss.pts - +badLoss.opp)}` : '—', badLoss ? `${esc(basTeamName(badLoss.rival))} · ${badLoss.pts}–${badLoss.opp}` : '')}
          ${kpi('En uzun galibiyet serisi', bestW + ' maç', 'sezon boyunca')}
          ${kpi('Güncel seri', (curW ? curW + ' galibiyet' : curL ? curL + ' mağlubiyet' : '—'), 'son ' + (curW || curL) + ' maç')}
          ${kpi('Ortalama PIR', nf(sums.pir / n, 1), 'top çalma ' + nf(sums.stl / n, 1) + ' · blok ' + nf(sums.blk / n, 1))}
        </div>
      </article>
      <article class="card">
        <div class="card-head"><h3>Şut İsabeti</h3><span class="sub">sezon toplamı · tüm maçlar</span></div>
        <div class="shoot-big">${shootBars({ two: p2p, three: p3p, ft: ftp })}</div>
        <div class="shoot-sums">
          <div><span class="eyebrow">2 Sayı</span><b>${int(sums.p2m)} / ${int(sums.p2a)}</b></div>
          <div><span class="eyebrow">3 Sayı</span><b>${int(sums.p3m)} / ${int(sums.p3a)}</b></div>
          <div><span class="eyebrow">Serbest atış</span><b>${int(sums.ftm)} / ${int(sums.fta)}</b></div>
        </div>
        <p class="small dim tight">${sorted.length} maçın takım istatistiklerinden toplandı.</p>
      </article>
    </div>`;
  }

  function bMatchBody(m) {
    const t = m.team || {};
    const pairs = [
      ['Sayı', `${m.pts ?? t['Atılan sayı'] ?? '—'}:${m.opp ?? t['Yenilen sayı'] ?? '—'}`],
      ['2 Sayı', `${t['2S isabet'] ?? '—'}/${t['2S deneme'] ?? '—'}`],
      ['3 Sayı', `${t['3S isabet'] ?? '—'}/${t['3S deneme'] ?? '—'}`],
      ['Serbest atış', `${t['SA isabet'] ?? '—'}/${t['SA deneme'] ?? '—'}`],
      ['Ribaund', `${t['Ribaund'] ?? '—'} (${t['Hücum rib.'] ?? '—'} hüc. + ${t['Savunma rib.'] ?? '—'} sav.)`],
      ['Asist', t['Asist'] ?? '—'], ['Top çalma', t['Top çalma'] ?? '—'], ['Top kaybı', t['Top kaybı'] ?? '—'],
      ['Blok', t['Blok'] ?? '—'], ['PIR', t['PIR'] ?? '—'],
    ];
    const p2p = (+t['2S deneme'] > 0) ? (+t['2S isabet'] || 0) / (+t['2S deneme']) : null;
    const p3p = (+t['3S deneme'] > 0) ? (+t['3S isabet'] || 0) / (+t['3S deneme']) : null;
    const ftp = (+t['SA deneme'] > 0) ? (+t['SA isabet'] || 0) / (+t['SA deneme']) : null;
    const bjkLeaders = m.bjkHome ? m.leadersHome : m.leadersAway;
    const rivLeaders = m.bjkHome ? m.leadersAway : m.leadersHome;
    const lead = (title, arr) => `<div><p class="eyebrow">${esc(title)}</p><div class="leader-list">${(arr || []).map(l => `<div class="leader-item"><span class="nm">${esc(PN.toFirstLast(l.n))}</span><span class="val">${esc(l.v)} <small>${esc(l.k)}</small></span></div>`).join('') || '<span class="dim small">—</span>'}</div></div>`;
    const entries = REFS.bm.get(+m.no) || [];
    const played = entries.filter(e => parseMin(e.g['Dakika']) > 0);
    const dnp = entries.filter(e => !(parseMin(e.g['Dakika']) > 0));
    const boxRows = played.map(({ p, g }) => `<tr>
        <td class="sticky-col"><span class="team-cell">${avatar(p.name, p.photo, 'sm')}<span class="nm">${esc(p.name)}</span></span></td>
        <td>${esc(g['Dakika'])}</td><td class="c">${g['İLK 5'] === 'Y' ? '★' : ''}</td>
        <td><b>${esc(g['Sayı'])}</b></td>
        <td>${g['2P İsabet']}/${g['2P Deneme']}</td><td>${g['3P İsabet']}/${g['3P Deneme']}</td><td>${g['FT İsabet']}/${g['FT Deneme']}</td>
        <td>${g['O.R.']}</td><td>${g['D.R.']}</td><td>${g['Total']}</td><td>${g['AST']}</td><td>${g['STL']}</td><td>${g['TO']}</td><td>${g['Blocks F']}</td><td>${g['PIR']}</td>
      </tr>`).join('');
    const boxHtml = played.length ? `<details class="subdetails" open><summary>Beşiktaş oyuncu kutu skoru · ${played.length} oyuncu</summary>
        <div class="table-wrap box-scroll"><table class="box-table"><thead><tr><th class="sticky-col">Oyuncu</th><th>Dk</th><th>İ5</th><th>Sayı</th><th>2P</th><th>3P</th><th>FT</th><th>OR</th><th>DR</th><th>TR</th><th>AST</th><th>STL</th><th>TO</th><th>BLK</th><th>PIR</th></tr></thead><tbody>${boxRows}</tbody></table></div>
        ${dnp.length ? `<p class="small dim tight">Süre almayanlar (DNP): ${dnp.map(e => esc(e.p.name)).join(', ')}</p>` : ''}</details>` : '<p class="dim small">Bu maç için oyuncu kutu skoru bulunamadı.</p>';
    const meta = [];
    if (m.org) meta.push(`<span class="badge ghost">${esc(m.org)}</span>`);
    if (m.phase) meta.push(`<span class="badge ghost">${esc(m.phase)}</span>`);
    if (m.roundLabel) meta.push(`<span class="badge ghost">${esc(m.roundLabel)}</span>`);
    if (m.venue) meta.push(`<span class="badge ghost">📍 ${esc(m.venue)}</span>`);
    return `<div class="match-meta">${meta.join('')}</div>
      <div><span class="eyebrow">Beşiktaş maç istatistikleri &amp; şut dağılımı</span><div class="box-grid" style="margin-top:6px">${pairs.map(([k, v]) => `<div class="box-item"><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div></div>`).join('')}</div>
      <div class="match-shoot">${shootBars({ two: p2p, three: p3p, ft: ftp })}</div></div>
      <div class="leaders-two">${lead('Beşiktaş', bjkLeaders)}${lead(basTeamName(m.rival), rivLeaders)}</div>
      ${boxHtml}`;
  }

  function basketbolMatchItem(m, map) {
    const home = basTeamName(m.home), away = basTeamName(m.away);
    const score = `${m.hs ?? '—'}–${m.as ?? '—'}`;
    return `<details class="match" data-match-type="b" data-no="${esc(m.no)}">
      <summary>
        <span class="m-when"><b>${dayLabel(m.date, false)}</b><span>${esc(m.roundLabel || m.org || '')}</span></span>
        <span class="m-main">
          <span class="m-teams">${crest(m.home, map)}<span class="nm">${esc(home)}</span><span class="m-score">${esc(score)}</span><span class="nm">${esc(away)}</span>${crest(m.away, map)}</span>
          <span class="m-sub">${esc(m.org || '')}${m.roundLabel ? ' · ' + esc(m.roundLabel) : ''}${m.venue ? ' · ' + esc(m.venue) : ''}</span>
        </span>
        <span class="m-end">${badge(m.res)}<span class="chev" aria-hidden="true"></span></span>
      </summary>
      <div class="m-body" data-lazy="b" data-no="${esc(m.no)}"></div>
    </details>`;
  }

  // ---------- Basketbol fikstür ----------
  function bFixRegion() {
    const B = D.basketbol;
    const map = (D.widget && D.widget.logosB) || (B && B.logos) || {};
    const all = (B.fixtures || []).slice().sort((a, b) => { const da = dateObj(a.date), db = dateObj(b.date); return da - db; });
    const now = Date.now();
    const isPlayed = f => /Oynandı/i.test(String(f.note || ''));
    const isUpcoming = f => !isPlayed(f) && (dateObj(f.date).getTime() >= now - 3 * 3600e3);
    const filter = state.bFixFilter;
    const counts = { all: all.length, upcoming: all.filter(isUpcoming).length, played: all.filter(isPlayed).length, EuroLeague: all.filter(f => f.org === 'EuroLeague').length, BSL: all.filter(f => f.org === 'BSL').length };
    const q = norm(sq('bFix'));
    const arr = all.filter(f => {
      if (filter === 'upcoming' && !isUpcoming(f)) return false;
      if (filter === 'played' && !isPlayed(f)) return false;
      if (filter === 'EuroLeague' && f.org !== 'EuroLeague') return false;
      if (filter === 'BSL' && f.org !== 'BSL') return false;
      if (q && !norm([f.opp, f.venue, f.round, f.org, f.note, f.tv].join(' ')).includes(q)) return false;
      return true;
    });
    const chip = (k, label) => `<button type="button" class="chip ${filter === k ? 'active' : ''}" data-bfix-filter="${k}">${label} <span class="dim">(${counts[k] || 0})</span></button>`;
    const rows = arr.map(f => {
      const played = isPlayed(f), up = isUpcoming(f);
      const tm = timeOnly(f.date);
      return `<div class="fixture-item ${up ? 'upcoming' : ''} ${played ? 'played' : ''}">
        <div class="fx-date"><b>${dayLabel(f.date, false)}</b><span>${tm ? tm + ' KST' : 'saat yok'}</span></div>
        <div class="fx-main">
          <div class="fx-top"><span class="badge ${f.org === 'EuroLeague' ? 'teal-b' : 'ghost'} sm">${esc(f.org)}</span><span class="fx-round">${esc(f.round || '')}</span><span class="fx-ha">${f.home ? '🏠 Ev' : '✈️ Deplasman'}</span></div>
          <div class="fx-opp">${crest(f.opp, map, 'sm')}<b>${esc(f.opp)}</b><span class="dim small">Beşiktaş ${f.home ? 'ev sahibi' : 'deplasman'}</span></div>
          <div class="fx-meta">${f.venue ? `<span>📍 ${esc(f.venue)}</span>` : ''}${f.tv ? `<span>📺 ${esc(f.tv)}</span>` : ''}${f.note ? `<span class="${played ? 'fx-note played' : 'fx-note'}">${esc(f.note)}</span>` : ''}</div>
        </div>
      </div>`;
    }).join('');
    return `<p class="result-count small dim">${arr.length}${arr.length !== all.length ? ' / ' + all.length : ''} fikstür · ${counts.upcoming} yaklaşan</p>
      <div class="fixture-list">${rows || '<p class="dim small empty-msg">Bu filtrede fikstür yok.</p>'}</div>`;
  }

  // ---------- Basketbol kadro ----------
  const B_STAT_KEYS_AVG = ['min', 'pts', 'reb', 'ast', 'stl', 'blk', 'pir'];
  function bSquadValue(s, key, mode) {
    if (key === 'm') return s.m;
    if (B_STAT_KEYS_AVG.includes(key)) {
      if (mode === 'total') return s[key];
      return s['avg' + key.charAt(0).toUpperCase() + key.slice(1)];
    }
    if (key === 'p2p') return s.p2p != null ? s.p2p : -1;
    if (key === 'p3p') return s.p3p != null ? s.p3p : -1;
    if (key === 'ftp') return s.ftp != null ? s.ftp : -1;
    return s[key] ?? -1;
  }
  function bSquadRegion() {
    const mode = state.bSquadMode;
    const q = norm(sq('bSquad'));
    const total = REFS.bPlayers.length;
    const arr = REFS.bPlayers.filter(p => {
      if (!q) return true;
      return norm([p.name, p.pos, p.country].join(' ')).includes(q);
    });
    const { key, dir } = state.bSquadSort;
    const sortVal = p => {
      if (key === 'name') return p.name || '';
      if (key === 'pos') return p.pos || '';
      if (key === 'country') return p.country || '';
      if (key === 'height') return parseInt(p.height, 10) || 0;
      if (key === 'age') return ageOfBorn(p.born) ?? -1;
      const v = bSquadValue(p._stats, key, mode);
      return v == null ? -999 : v;
    };
    arr.sort((a, b) => {
      const va = sortVal(a), vb = sortVal(b);
      if (typeof va === 'string' || typeof vb === 'string') return String(va).localeCompare(String(vb), 'tr') * dir || String(a.name).localeCompare(String(b.name), 'tr');
      return ((va - vb) * dir) || String(a.name).localeCompare(String(b.name), 'tr');
    });
    const th = (k, label, cls = '') => `<th class="sortable ${cls} ${key === k ? 'active' : ''}" data-sort-bs="${k}" tabindex="0" role="button">${label}</th>`;
    const avg = mode === 'avg';
    const valCell = (p, k, d = 1) => { const v = bSquadValue(p._stats, k, mode); return v == null || v < 0 ? '—' : nf(v, d); };
    const rows = arr.map(p => `<tr class="clickable" data-open-bplayer="${p._i}" tabindex="0">
        <td class="c">${esc(p.no || '—')}</td>
        <td><span class="team-cell">${avatar(p.name, p.photo)}<span class="nm strong">${esc(p.name)}</span></span></td>
        <td class="c hide-md">${esc(String(p.pos || '').replace(/\s*\(\d\)\s*$/, ''))}</td>
        <td class="c hide-md">${esc(p.country || '—')}</td>
        <td class="c hide-md">${esc(p.height || '—')}</td>
        <td class="c">${ageOfBorn(p.born) ?? '—'}</td>
        <td class="c">${p._stats.m}</td>
        <td class="c">${avg ? (p._stats.avgMin != null ? nf(p._stats.avgMin, 1) : '—') : int(p._stats.min)}</td>
        <td class="c"><b>${avg ? (p._stats.avgPts != null ? nf(p._stats.avgPts, 1) : '—') : int(p._stats.pts)}</b></td>
        <td class="c">${avg ? (p._stats.avgReb != null ? nf(p._stats.avgReb, 1) : '—') : int(p._stats.reb)}</td>
        <td class="c">${avg ? (p._stats.avgAst != null ? nf(p._stats.avgAst, 1) : '—') : int(p._stats.ast)}</td>
        <td class="c">${avg ? (p._stats.avgStl != null ? nf(p._stats.avgStl, 1) : '—') : int(p._stats.stl)}</td>
        <td class="c">${avg ? (p._stats.avgBlk != null ? nf(p._stats.avgBlk, 1) : '—') : int(p._stats.blk)}</td>
        <td class="c"><b>${avg ? (p._stats.avgPir != null ? nf(p._stats.avgPir, 1) : '—') : int(p._stats.pir)}</b></td>
        <td class="c">${shootMini(p._stats.p2p)}</td>
        <td class="c">${shootMini(p._stats.p3p)}</td>
        <td class="c">${shootMini(p._stats.ftp)}</td>
      </tr>`).join('');
    return `<p class="result-count small dim">${arr.length}${q ? ' / ' + total : ''} oyuncu · satıra dokununca oyuncu detayı (maç maç kayıt + şut grafikleri) açılır</p>
      <div class="table-wrap"><table class="squad-table"><thead><tr><th class="c">#</th>${th('name', 'Oyuncu')}${th('pos', 'Pozisyon', 'c hide-md')}${th('country', 'Ülke', 'c hide-md')}${th('height', 'Boy', 'c hide-md')}${th('age', 'Yaş', 'c')}${th('m', 'Maç', 'c')}${th('min', avg ? 'Dk ort.' : 'Dk top.', 'c')}${th('pts', avg ? 'Sayı ort.' : 'Sayı top.', 'c')}${th('reb', avg ? 'Rib. ort.' : 'Rib. top.', 'c')}${th('ast', avg ? 'Asist ort.' : 'Asist top.', 'c')}${th('stl', avg ? 'Çalma ort.' : 'Çalma top.', 'c')}${th('blk', avg ? 'Blok ort.' : 'Blok top.', 'c')}${th('pir', avg ? 'PIR ort.' : 'PIR top.', 'c')}${th('p2p', '2S %', 'c')}${th('p3p', '3S %', 'c')}${th('ftp', 'SA %', 'c')}</tr></thead><tbody>${rows}</tbody></table></div>
      ${!arr.length ? '<p class="dim small empty-msg">Aramanızla eşleşen oyuncu yok.</p>' : ''}`;
  }

  function bPlayerDrawerHtml(i) {
    const p = REFS.bPlayers[i];
    if (!p) return '<div class="drawer-empty">Oyuncu bulunamadı.</div>';
    const s = p._stats;
    const bornPlaceTxt = bornPlace(p.born);
    const age = ageOfBorn(p.born);
    const matchByNo = new Map((D.basketbol.matches || []).map(m => [+m.no, m]));
    const games = (p.games || []).slice().sort((a, b) => (+a['S.N.'] || 0) - (+b['S.N.'] || 0));
    const gameRows = games.map(g => {
      const dnp = !(parseMin(g['Dakika']) > 0);
      const mm = matchByNo.get(+g['S.N.']);
      const res = mm ? mm.res : null;
      if (dnp) {
        const turn = String(g.TURNUVA || '').replace(/Regular Season\s*/i, '');
        return `<tr class="dnp-row" title="DNP · süre almadı"><td>${g['S.N.']}</td><td>${mm ? dayLabel(mm.date, false) : '—'}</td><td class="small">${esc(turn)}</td><td><span class="team-cell sm-cell">${res ? badge(res, 'sm') : ''}${esc(g['RAKİP'] || '')}</span></td><td class="c"></td><td class="c">DNP</td>${'<td class="c">—</td>'.repeat(9)}</tr>`;
      }
      return `<tr><td>${g['S.N.']}</td><td>${mm ? dayLabel(mm.date, false) : '—'}</td><td class="small">${esc(String(g.TURNUVA || '').replace(/Regular Season\s*/i, ''))}</td><td><span class="team-cell sm-cell">${res ? badge(res, 'sm') : ''}${esc(g['RAKİP'] || '')}</span></td><td class="c">${g['İLK 5'] === 'Y' ? '★' : ''}</td><td class="c">${esc(g['Dakika'])}</td><td class="c"><b>${esc(g['Sayı'])}</b></td><td class="c">${g['2P İsabet']}/${g['2P Deneme']}</td><td class="c">${g['3P İsabet']}/${g['3P Deneme']}</td><td class="c">${g['FT İsabet']}/${g['FT Deneme']}</td><td class="c">${g['Total']}</td><td class="c">${g['AST']}</td><td class="c">${g['STL']}</td><td class="c">${g['Blocks F']}</td><td class="c"><b>${g['PIR']}</b></td></tr>`;
    }).join('');
    const career = (p.career || []).slice().reverse().map(c => `<tr><td>${esc(c.season)}</td><td>${esc(c.team)}</td><td class="c">${c.pts != null ? nf(c.pts, 1) : '—'}</td><td class="c">${c.reb != null ? nf(c.reb, 1) : '—'}</td><td class="c">${c.ast != null ? nf(c.ast, 1) : '—'}</td></tr>`).join('');
    return `<div class="drawer-top">
        <div class="drawer-photo">${avatar(p.name, p.photo, 'xl')}</div>
        <div class="drawer-title"><span class="eyebrow">Basketbol · ${esc(String(p.pos || 'Oyuncu').replace(/\s*\(\d\)\s*$/, ''))}</span><h2>${esc(p.name)}</h2><p class="drawer-sub">${p.no ? '#' + esc(p.no) + ' · ' : ''}${esc(p.country || '')}${p.height ? ' · ' + esc(p.height) : ''}${age != null ? ' · ' + age + ' yaş' : ''}</p></div>
        <button type="button" class="drawer-close" data-close-drawer aria-label="Kapat">×</button>
      </div>
      <div class="drawer-section">
        <div class="drawer-head-row"><span class="eyebrow">Şut Dağılımı (sezon %)</span><span class="small dim">${s.m} oynanan maç</span></div>
        <div class="shoot-big">${shootBars({ two: s.p2p, three: s.p3p, ft: s.ftp })}</div>
      </div>
      <div class="drawer-section">
        <span class="eyebrow">Sezon İstatistikleri · maç başına / toplam</span>
        <div class="bio-grid stats-drawer">
          <div><span>Maç</span><b>${s.m}</b><small>ilk 5: ${s.gs}</small></div>
          <div><span>Dakika</span><b>${s.avgMin != null ? nf(s.avgMin, 1) : '—'}</b><small>toplam ${int(s.min)}</small></div>
          <div><span>Sayı</span><b class="gold">${s.avgPts != null ? nf(s.avgPts, 1) : '—'}</b><small>toplam ${int(s.pts)}</small></div>
          <div><span>Ribaund</span><b>${s.avgReb != null ? nf(s.avgReb, 1) : '—'}</b><small>toplam ${int(s.reb)}</small></div>
          <div><span>Asist</span><b>${s.avgAst != null ? nf(s.avgAst, 1) : '—'}</b><small>toplam ${int(s.ast)}</small></div>
          <div><span>Top çalma</span><b>${s.avgStl != null ? nf(s.avgStl, 1) : '—'}</b><small>toplam ${int(s.stl)}</small></div>
          <div><span>Blok</span><b>${s.avgBlk != null ? nf(s.avgBlk, 1) : '—'}</b><small>toplam ${int(s.blk)}</small></div>
          <div><span>PIR</span><b class="gold">${s.avgPir != null ? nf(s.avgPir, 1) : '—'}</b><small>toplam ${int(s.pir)}</small></div>
        </div>
      </div>
      ${(p.born || bornPlaceTxt) ? `<div class="drawer-section"><span class="eyebrow">Biyografi</span><div class="bio-grid"><div><span>Doğum</span><b>${esc(bornLabel(p.born))}</b></div>${bornPlaceTxt ? `<div><span>Doğum yeri</span><b>${esc(bornPlaceTxt)}</b></div>` : ''}<div><span>Boy</span><b>${esc(p.height || '—')}</b></div><div><span>Pozisyon</span><b>${esc(p.pos || '—')}</b></div><div><span>Ülke</span><b>${esc(p.country || '—')}</b></div></div></div>` : ''}
      ${career ? `<div class="drawer-section"><span class="eyebrow">Kariyer · sezon ortalamaları</span><div class="table-wrap"><table class="mini-table"><thead><tr><th>Sezon</th><th>Takım</th><th>Sayı</th><th>Rib.</th><th>Asist</th></tr></thead><tbody>${career}</tbody></table></div></div>` : ''}
      <div class="drawer-section">
        <div class="drawer-head-row"><span class="eyebrow">Maç Maç Kayıt · ${games.length} maç</span><span class="small dim">★ ilk 5 · DNP süre almadı</span></div>
        <div class="table-wrap box-scroll"><table class="box-table game-log"><thead><tr><th>#</th><th>Tarih</th><th>Turnuva</th><th>Rakip</th><th>İ5</th><th>Dk</th><th>Sayı</th><th>2P</th><th>3P</th><th>FT</th><th>TR</th><th>AST</th><th>STL</th><th>BLK</th><th>PIR</th></tr></thead><tbody>${gameRows}</tbody></table></div>
      </div>`;
  }

  function renderBasketbol() {
    const B = D.basketbol;
    if (!B) return missingCard('basketbol-2026-27.json');
    const map = (D.widget && D.widget.logosB) || B.logos || {};
    const M = B.matches || [];
    const filter = state.filterB;
    const counts = { all: M.length, EuroLeague: M.filter(m => m.org === 'EuroLeague').length, BSL: M.filter(m => m.org === 'BSL').length };
    const list = M.filter(m => filter === 'all' || m.org === filter).slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.no - a.no)));
    const chip = (k, label) => `<button type="button" class="chip teal ${filter === k ? 'active' : ''}" data-filter-b="${k}">${label} <span class="dim">(${counts[k] || 0})</span></button>`;
    const leaders = B.leaders || {};
    const leaderCard = (title, key, unit) => {
      const rows = leaders[key] || [];
      return `<div class="card"><div class="card-head"><h3>${title}</h3><span class="sub">toplam · maç başına ort.</span></div><div class="leader-list">${rows.map((r, i) => `<div class="leader-item"><span class="rk">${i + 1}</span>${avatar(r.name, r.photo)}<span class="nm">${esc(PN.toFirstLast(r.name))}<small>${r.n} maç</small></span><span class="val">${int(r.v)} <small>${unit} · ${nf(r.avg, 1)} ort.</small></span></div>`).join('') || '<p class="dim small">Veri yok.</p>'}</div></div>`;
    };
    const P = REFS.bPlayers;
    const ages = P.map(p => ageOfBorn(p.born)).filter(v => v != null);
    const avgAge = ages.length ? ages.reduce((a, b) => a + b, 0) / ages.length : null;
    const topPts = P.slice().sort((a, b) => (b._stats.avgPts || 0) - (a._stats.avgPts || 0))[0];
    const topPir = P.slice().sort((a, b) => (b._stats.avgPir || 0) - (a._stats.avgPir || 0))[0];
    const fixChip = (k, label) => `<button type="button" class="chip teal ${state.bFixFilter === k ? 'active' : ''}" data-bfix-filter="${k}">${label}</button>`;
    const subTabs = `<div class="sub-tabs" role="tablist" aria-label="Basketbol görünümü">
      <button type="button" role="tab" aria-selected="${state.bSubTab === 'overview'}" class="sub-tab teal ${state.bSubTab === 'overview' ? 'active' : ''}" data-b-subtab="overview">Genel Görünüm</button>
      <button type="button" role="tab" aria-selected="${state.bSubTab === 'matrix'}" class="sub-tab teal ${state.bSubTab === 'matrix' ? 'active' : ''}" data-b-subtab="matrix">▦ Maç Maç Oyuncu Matrisi</button>
    </div>`;
    if (state.bSubTab === 'matrix') {
      return `
        <div class="section-title"><h2>Beşiktaş Basketbol · Maç Maç Oyuncu Matrisi</h2><span class="hint">${M.length} maç · ${P.length} oyuncu · Sayı / PIR ısı haritası</span></div>
        ${subTabs}
        ${renderMatrixShell('basketbol')}`;
    }
    return `
      <div class="section-title"><h2>Beşiktaş Basketbol · ${esc(B.season || '2026-27')}</h2><span class="hint">sezon dosyası: ${esc(dayTimeLabel(B.updated))}</span></div>
      ${subTabs}
      ${bAnalytics(M, map)}
      ${sectionTitle('Sayı Grafiği', 'atılan vs yenilen sayı & maç başına sayı farkı · 30 maç')}
      <div class="card chart-card">${basketbolChart(B)}</div>
      ${sectionTitle('Fikstür ve Sonuçlar', 'maça dokunarak kutu skoru, şut dağılımı ve liderleri açın')}
      <div class="sticky-filter"><div class="chips">${chip('all', 'Tümü')}${chip('EuroLeague', 'EuroLeague')}${chip('BSL', 'BSL')}</div><span class="small dim filter-count">${list.length} maç</span></div>
      <div class="match-list">${list.map(m => basketbolMatchItem(m, map)).join('') || '<div class="card"><p class="dim">Bu filtrede maç yok.</p></div>'}</div>

      <div id="bsl-upcoming"></div>
      ${bslUpcomingStrip()}

      ${sectionTitle('Yaklaşan Maçlar & Tüm Fikstür', 'Drive Excel fikstür sayfası · 45 kayıt · EuroLeague &amp; BSL')}
      <div class="card">
        <div class="sticky-filter inner"><div class="chips">${fixChip('all', 'Tümü')}${fixChip('upcoming', 'Yaklaşan')}${fixChip('played', 'Oynanan')}${fixChip('EuroLeague', 'EuroLeague')}${fixChip('BSL', 'BSL')}</div></div>
        <div class="toolbar">${searchBox('bFix', 'Rakip, salon, tur veya yayıncı ara…')}</div>
        <div data-search-out="bFix">${bFixRegion()}</div>
      </div>

      ${sectionTitle('Kadro ve Profiller', `${P.length} oyuncu · fotoğraf, kariyer, maç başına/toplam istatistikler`)}
      <div class="stat-strip">
        ${kpi('Kadro', P.length, 'oyuncu')}
        ${kpi('Ortalama yaş', avgAge != null ? nf(avgAge, 1) : '—', 'kadro ortalaması')}
        ${kpi('En skorer (ort.)', topPts ? esc(topPts.name) : '—', topPts ? nf(topPts._stats.avgPts, 1) + ' sayı/maç' : '', 'wide')}
        ${kpi('En verimli (PIR)', topPir ? esc(topPir.name) : '—', topPir ? nf(topPir._stats.avgPir, 1) + ' PIR/maç' : '', 'wide')}
      </div>
      <div class="card squad-card">
        <div class="toolbar toolbar-split">${searchBox('bSquad', 'Oyuncu, pozisyon veya ülke ara…')}
          <div class="toggle-group" role="group" aria-label="İstatistik görünümü"><button type="button" class="chip ${state.bSquadMode === 'avg' ? 'active' : ''}" data-bmode="avg">Maç Başı</button><button type="button" class="chip ${state.bSquadMode === 'total' ? 'active' : ''}" data-bmode="total">Toplam</button></div>
        </div>
        <div data-search-out="bSquad">${bSquadRegion()}</div>
      </div>

      ${sectionTitle('Puan Durumu', 'EuroLeague & Basketbol Süper Ligi')}
      <div class="grid grid-2">${(B.standings || []).map(t => `<div class="card"><div class="card-head"><h3 class="table-head-tour">${tourLogo(t.name, 'md')}<span>${esc(t.name)}</span></h3><span class="sub">${t.rows ? t.rows.length : 0} takım</span></div>${standingsTable(t, map, { withPts: false })}</div>`).join('')}</div>

      ${sectionTitle('Sezon Liderleri', 'Beşiktaş basketbol kadrosu')}
      <div class="grid grid-3">
        ${leaderCard('🏀 Sayı Kralı', 'sayi', 'sayı')}
        ${leaderCard('🧱 Ribaund Kralı', 'ribaund', 'rib.')}
        ${leaderCard('🅰 Asist Kralı', 'asist', 'asist')}
      </div>`;
  }

  // ---------- KULÜP ÇEKMECESİ & KADRO ARAMASI (futbol + basketbol ligleri) ----------
  function clubRosterRegion() {
    const dr = state.drawer;
    if (!dr || (dr.type !== 'fclub' && dr.type !== 'bclub')) return '';
    const L = dr.type === 'fclub' ? (D.ligf && D.ligf[dr.key]) : (D.ligb && D.ligb[dr.key]);
    if (!L) return '';
    const list = (L.roster || []).filter(r => r.team === dr.team);
    const isB = dr.type === 'bclub';
    const nmOf = r => (isB && r.staff !== 1) ? PN.toFirstLast(r.name) : r.name;
    const q = norm(sq('clubRoster'));
    const arr = list.filter(r => !q || norm([nmOf(r), r.name, r.role, r.c].join(' ')).includes(q));
    const staff = arr.filter(r => r.staff === 1), squad = arr.filter(r => r.staff !== 1);
    const row = r => `<div class="roster-row"><span class="roster-name">${esc(nmOf(r))}${r.no ? ` <small>#${esc(r.no)}</small>` : ''}</span><span class="roster-role">${esc(r.role || '')}${r.c ? ' · ' + esc(r.c) : ''}${r.age != null ? ' · ' + esc(r.age) + ' yaş' : ''}${r.h != null ? ' · ' + esc(r.h) + ' cm' : ''}</span></div>`;
    return `<p class="result-count small dim">${arr.length}${q ? ' / ' + list.length : ''} kişi · ${staff.length} teknik/idari · ${squad.length} oyuncu</p>
      ${staff.length ? `<p class="eyebrow" style="margin:8px 0 4px">Teknik Heyet &amp; İdari</p><div class="roster-box">${staff.map(row).join('')}</div>` : ''}
      ${squad.length ? `<p class="eyebrow" style="margin:10px 0 4px">Oyuncular</p><div class="roster-box">${squad.map(row).join('')}</div>` : ''}
      ${!arr.length ? '<p class="dim small empty-msg">Bu aramayla eşleşen kişi yok.</p>' : ''}`;
  }

  function clubDrawerHtml(type, key, team) {
    const isF = type === 'fclub';
    const L = isF ? (D.ligf && D.ligf[key]) : (D.ligb && D.ligb[key]);
    if (!L) return '<div class="drawer-empty">Lig verisi bulunamadı.</div>';
    const map = (D.widget && (isF ? D.widget.logos : D.widget.logosB)) || {};
    const c = (L.clubs || []).find(x => x.team === team) || { team };
    const rosterCount = (L.roster || []).filter(r => r.team === team).length;
    let extra = '';
    if (isF) {
      const sorted = leagueFTeamsSorted(L);
      const idx = sorted.findIndex(t => t.team === team);
      const t = (L.teams || []).find(x => x.team === team);
      if (t) {
        const s = t.sum || {};
        const gf = +s.Atılan || 0, ga = +s.Yenilen || 0;
        extra = `<div class="bio-grid club-season">
          <div><span>Sıra</span><b class="gold">${idx >= 0 ? idx + 1 : '—'}</b><small>${esc(ligLabel(key))}</small></div>
          <div><span>Maç</span><b>${t.m ?? '—'}</b><small>${t.w ?? 0}G ${t.d ?? 0}B ${t.l ?? 0}M</small></div>
          <div><span>Gol</span><b>${gf}:${ga}</b><small>fark ${gf - ga > 0 ? '+' : ''}${gf - ga}</small></div>
          <div><span>xG / xGA</span><b>${nf(s.xG, 1)} : ${nf(s.xGA, 1)}</b><small>xGOT ${nf(s.xGOT, 1)}</small></div>
          <div><span>Puan</span><b>${s.Puan ?? '—'}</b><small>xPuan ${nf(s.xPuan, 1)}</small></div>
          <div><span>Form</span><b>${formPills(String(t.form || '').split(''), 5)}</b></div>
        </div>`;
      }
    } else {
      const st = (L.standings || []).find(s => s['Takım'] === team);
      const ts = (L.teamStats || []).find(s => s['Takım'] === team);
      if (st) {
        extra = `<div class="bio-grid club-season">
          <div><span>Sıra</span><b class="gold">${st['Sıra'] ?? '—'}</b><small>${esc(ligLabel(key))}</small></div>
          <div><span>Maç</span><b>${st['Maç'] ?? '—'}</b><small>${st['G'] ?? 0}G ${st['M'] ?? 0}M</small></div>
          <div><span>Galibiyet %</span><b>${st['G %'] != null ? pctOf(st['G %'], 0) : '—'}</b><small>${st['Puan'] != null ? st['Puan'] + ' puan' : ''}</small></div>
          <div><span>Attığı / Yediği</span><b>${st['Attığı'] ?? '—'} : ${st['Yediği'] ?? '—'}</b><small>averaj ${st['Averaj'] ?? '—'}</small></div>
          ${ts ? `<div><span>Maç başı sayı</span><b>${nf(ts['Attığı / maç'], 1)}</b><small>yediği ${nf(ts['Yediği / maç'], 1)}</small></div>
          <div><span>Şut %</span><b>${pctOf(ts['2S %'], 0)} · ${pctOf(ts['3S %'], 0)} · ${pctOf(ts['SA %'], 0)}</b><small>2S · 3S · SA</small></div>` : ''}
        </div>`;
      }
    }
    const players = !isF ? (L._players || []).filter(p => (p.teams || [p.team]).includes(team)) : [];
    const playerStatTable = players.length ? `<div class="drawer-section"><span class="eyebrow">Sezon Oyuncu İstatistikleri · ${players.length} oyuncu</span>
        <div class="table-wrap box-scroll"><table class="box-table"><thead><tr><th class="sticky-col">Oyuncu</th><th>Maç</th><th>İlk 5</th><th>Dk</th><th>Sayı</th><th>Rib</th><th>Asist</th><th>Top Çalma</th><th>Blok</th><th>PIR</th><th>2S%</th><th>3S%</th><th>SA%</th></tr></thead><tbody>${players.slice().sort((a, b) => (b.pts || 0) - (a.pts || 0)).map(p => `<tr><td class="sticky-col"><b>${esc(PN.toFirstLast(p.name))}</b></td><td>${p.m}</td><td>${p.gs}</td><td>${nf(p.min, 1)}</td><td><b>${nf(p.pts, 1)}</b></td><td>${nf(p.reb, 1)}</td><td>${nf(p.ast, 1)}</td><td>${nf(p.stl, 1)}</td><td>${nf(p.blk, 1)}</td><td><b>${nf(p.pir, 1)}</b></td><td>${p.p2a ? pctOf(p.p2m / p.p2a, 1) : '—'}</td><td>${p.p3a ? pctOf(p.p3m / p.p3a, 1) : '—'}</td><td>${p.fta ? pctOf(p.ftm / p.fta, 1) : '—'}</td></tr>`).join('')}</tbody></table></div></div>` : '';
    const facts = [
      ['Kulüp', cleanClubName(c.full, c.team || team)], ['Şehir', c.city], ['Lig', c.league], ['Kuruluş', c.founded],
      [isF ? 'Stadyum' : 'Salon', c.venue], [isF ? 'Teknik direktör' : 'Başantrenör', c.coach],
    ].filter(([, v]) => v);
    return `<div class="drawer-top">
        <div class="drawer-photo">${crest(team, map, 'xl')}</div>
        <div class="drawer-title"><span class="eyebrow">${isF ? 'Futbol Kulübü' : 'Basketbol Kulübü'} · ${esc(ligLabel(key))}</span><h2>${esc(cleanClubName(c.full, c.team || team))}</h2><p class="drawer-sub">${esc(c.city || '')}${c.founded ? ' · ' + esc(c.founded) + ' kuruluş' : ''}</p></div>
        <button type="button" class="drawer-close" data-close-drawer aria-label="Kapat">×</button>
      </div>
      ${facts.length ? `<div class="drawer-section"><span class="eyebrow">Kulüp Künyesi</span><div class="bio-grid">${facts.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}</div></div>` : ''}
      ${c.history ? `<div class="drawer-section"><span class="eyebrow">Tarihçe</span><p class="club-text">${esc(c.history)}</p></div>` : ''}
      ${c.honours ? `<div class="drawer-section"><span class="eyebrow">Öne Çıkan Başarılar</span><p class="club-text">${esc(c.honours)}</p></div>` : ''}
      ${extra ? `<div class="drawer-section"><span class="eyebrow">Sezon Özeti</span>${extra}</div>` : ''}
      ${playerStatTable}
      <div class="drawer-section">
        <div class="drawer-head-row"><span class="eyebrow">Kadro ve Teknik Heyet · ${rosterCount} kişi</span></div>
        <div class="toolbar">${searchBox('clubRoster', 'Kadroda isim, görev veya ülke ara…')}</div>
        <div data-search-out="clubRoster">${clubRosterRegion()}</div>
      </div>`;
  }

  // ---------- FUTBOL LİGLERİ ----------
  function leagueFTeamsSorted(L) {
    return [...(L.teams || [])].sort((a, b) => ((b.sum && b.sum.Puan) || 0) - ((a.sum && a.sum.Puan) || 0) || (((b.sum && b.sum.Atılan) - (b.sum && b.sum.Yenilen)) || 0) - (((a.sum && a.sum.Atılan) - (a.sum && a.sum.Yenilen)) || 0) || ((b.sum && b.sum.Atılan) || 0) - ((a.sum && a.sum.Atılan) || 0));
  }
  function fMetricNum(L, t, col, mode) {
    const raw = t.sum ? t.sum[col] : null;
    if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
    return mode === 'perMatch' ? raw / (t.m || 1) : raw;
  }
  function fMetricText(L, col, v, mode) {
    if (v == null) return '—';
    if ((L.pct || []).includes(col)) return mode === 'perMatch' ? nf(v, 1) + '%' : int(v);
    if (Number.isInteger(v)) return int(v);
    return nf(v, Math.abs(v) < 10 ? 2 : 1);
  }

  function ligFSearchRegion() {
    const LF = D.ligf; if (!LF) return '';
    const q = norm(sq('flig'));
    if (!q) return '';
    const key = state.ligF; const L = LF[key]; if (!L) return '';
    const map = (D.widget && D.widget.logos) || {};
    const clubs = (L.clubs || []).filter(c => norm([c.team, c.full, c.city, c.coach, c.league].join(' ')).includes(q));
    const people = (L.roster || []).filter(r => norm([r.name, r.team, r.role, r.c].join(' ')).includes(q));
    const clubCards = clubs.slice(0, 12).map(c => `<button type="button" class="club-card sm" data-open-fclub="${esc(c.team)}">${crest(c.team, map)}<span class="cc-main"><b>${esc(c.team)}</b><small>${esc(c.city || '')}${c.coach ? ' · ' + esc(c.coach) : ''}</small></span></button>`).join('');
    const peopleRows = people.slice(0, 60).map(r => `<div class="roster-row"><span class="roster-name">${esc(r.name)}</span><span class="roster-role">${r.team ? esc(r.team) + ' · ' : ''}${esc(r.role || '')}${r.c ? ' · ' + esc(r.c) : ''}</span></div>`).join('');
    return `<div class="card search-results-card">
      <div class="card-head"><h3>Arama Sonuçları</h3><span class="sub">“${esc(sq('flig'))}” · ${clubs.length} kulüp · ${people.length} kişi</span></div>
      ${clubCards ? `<p class="eyebrow">Kulüpler</p><div class="club-grid compact">${clubCards}</div>` : ''}
      ${people.length ? `<p class="eyebrow" style="margin-top:12px">Oyuncular &amp; teknik heyet</p><div class="roster-box tall">${peopleRows}</div>${people.length > 60 ? `<p class="small dim">İlk 60 / ${people.length} kişi gösteriliyor — aramayı daraltın.</p>` : ''}` : ''}
      ${!clubs.length && !people.length ? '<p class="dim small empty-msg">Bu aramayla eşleşen kulüp veya kişi yok.</p>' : ''}
    </div>`;
  }


  // ---------- PR #4: TÜM LİG VERİLERİ & ÜCRETSİZ API YARDIMCILARI ----------
  function findSplitRow(sport, leagueId, teamName) {
    const key = norm(teamName);
    const matchTeam = r => r && (norm(r.team) === key || (isBJK(teamName) && isBJK(r.team)) || (key.length >= 5 && (norm(r.team).includes(key) || key.includes(norm(r.team)))));
    if (sport === 'basketbol') {
      const arr = D.apiB && D.apiB.splits && (D.apiB.splits[leagueId || 'E'] || D.apiB.splits.E);
      if (Array.isArray(arr)) return arr.find(matchTeam) || null;
      return null;
    }
    const sp = D.apiF && D.apiF.splits;
    if (!sp) return null;
    if (leagueId && Array.isArray(sp[leagueId])) {
      const hit = sp[leagueId].find(matchTeam);
      if (hit) return hit;
    }
    const orderedKeys = ['tur.1', 'uefa.europa', ...Object.keys(sp).filter(k => k !== 'tur.1' && k !== 'uefa.europa')];
    for (const k of orderedKeys) {
      if (Array.isArray(sp[k])) {
        const hit = sp[k].find(matchTeam);
        if (hit) return hit;
      }
    }
    return null;
  }
  function findBasketTeamAdv(teamName) {
    const arr = D.apiB && D.apiB.teamAdvanced;
    if (!Array.isArray(arr)) return null;
    const key = norm(teamName);
    return arr.find(r => norm(r.team) === key || (isBJK(teamName) && isBJK(r.team)) || (key.length >= 5 && (norm(r.team).includes(key) || key.includes(norm(r.team))))) || null;
  }
  function findBasketPlayerAdv(rawName, teamHint) {
    const arr = D.apiB && D.apiB.advanced;
    if (!Array.isArray(arr)) return null;
    const nk = norm(PN.toFirstLast(rawName));
    const tk = norm(teamHint || '');
    return arr.find(r => norm(PN.toFirstLast(r.name)) === nk && (!tk || norm(r.team).includes(tk) || tk.includes(norm(r.team))))
      || arr.find(r => norm(PN.toFirstLast(r.name)) === nk) || null;
  }
  function findRivalPlayer(sport, rawName, hintTeam) {
    const isB = sport === 'basketbol';
    const nm = isB ? PN.toFirstLast(rawName) : String(rawName || '');
    const nk = norm(nm);
    const tk = norm(hintTeam || '');
    const matchT = t => !tk || norm(t) === tk || norm(t).includes(tk) || tk.includes(norm(t));
    if (!isB) {
      const af = (D.apiF && D.apiF.players) || [];
      const hit = af.find(p => norm(p.name) === nk && matchT(p.team)) || af.find(p => norm(p.name) === nk);
      if (hit) return { source: 'ESPN', p: hit, lg: hit.lg || 'Süper Lig', team: hit.team || '' };
      if (D.ligf) {
        for (const k of ['sl', 'uel']) {
          const L = D.ligf[k];
          if (!L) continue;
          const ros = (L.roster || []).find(r => norm(r.name) === nk && matchT(r.team));
          if (ros) return { source: 'Excel', p: ros, lg: k === 'sl' ? 'Süper Lig' : 'UEFA Avrupa Ligi', team: ros.team || '', isRoster: true };
        }
      }
      return null;
    }
    const lb = D.ligb;
    if (lb) {
      for (const k of ['el', 'bsl']) {
        const L = lb[k];
        if (!L) continue;
        const hit = (L._players || []).find(p => norm(PN.toFirstLast(p.name)) === nk && matchT(p.team));
        if (hit) return { source: k === 'el' ? 'EuroLeague' : 'BSL', p: hit, lg: k === 'el' ? 'EuroLeague' : 'BSL', team: hit.team || '', adv: findBasketPlayerAdv(nm, hit.team) };
      }
      for (const k of ['el', 'bsl']) {
        const L = lb[k];
        if (!L) continue;
        const hit = (L._players || []).find(p => norm(PN.toFirstLast(p.name)) === nk);
        if (hit) return { source: k === 'el' ? 'EuroLeague' : 'BSL', p: hit, lg: k === 'el' ? 'EuroLeague' : 'BSL', team: hit.team || '', adv: findBasketPlayerAdv(nm, hit.team) };
      }
    }
    const ab = (D.apiB && D.apiB.players) || [];
    const ahit = ab.find(p => norm(PN.toFirstLast(p.name)) === nk && matchT(p.team)) || ab.find(p => norm(PN.toFirstLast(p.name)) === nk);
    if (ahit) return { source: 'EuroLeague', p: ahit, lg: 'EuroLeague', team: ahit.team || '', adv: findBasketPlayerAdv(nm, ahit.team) };
    return null;
  }
  function dataCoverageCard(sport, leagueKey) {
    const isB = sport === 'basketbol';
    const items = isB ? [
      { k: 'EuroLeague Fikstür & Kadro', v: 'Ücretsiz Açık API', cls: 'ok', d: 'api-live.euroleague.net (v2/v3 traditional + advanced)' },
      { k: 'EuroLeague Gelişmiş (eFG%, TS%)', v: (D.apiB && D.apiB.teamAdvanced && D.apiB.teamAdvanced.length) ? 'Aktif (Canlı)' : 'Bekleniyor', cls: (D.apiB && D.apiB.teamAdvanced && D.apiB.teamAdvanced.length) ? 'ok' : 'warn', d: 'Anahtarsız · v3/statistics/*/advanced' },
      { k: 'BSL Oyuncu & Takım İstatistikleri', v: 'Drive Excel', cls: 'teal', d: 'TBF Cloudflare korumalı; BSL fikstür API-Sports (2–3 istek/gün)' },
      { k: 'Ev / Deplasman & Son 5 Form', v: (D.apiB && D.apiB.splits && D.apiB.splits.E) ? 'Otomatik (0 Ek İstek)' : 'Standart', cls: 'ok', d: 'Mevcut fikstür verisinden hesaplanır' },
    ] : [
      { k: 'Süper Lig & UEL Fikstür + Oyuncu', v: 'Ücretsiz Açık API', cls: 'ok', d: 'site.api.espn.com (1.256 oyuncu · şut, gol, asist, kart, kurtarış)' },
      { k: 'xG, xGA, xPuan, Koşu & Pas', v: 'Drive Excel', cls: 'teal', d: 'ESPN ücretsiz uçlarında xG yok; Excel sezon dosyasından gelir' },
      { k: 'Ev / Deplasman & Son 5 Form', v: (D.apiF && D.apiF.splits) ? 'Otomatik (0 Ek İstek)' : 'Standart', cls: 'ok', d: 'Mevcut ESPN rakip maçlarından hesaplanır' },
      { k: 'Kulüp Künyeleri & Kadrolar', v: 'Drive + ESPN', cls: 'teal', d: 'Tüm kulüp bilgileri, teknik heyet ve oyuncu istatistikleri birleşik' },
    ];
    return `<div class="card coverage-card" style="margin-top:16px">
      <div class="card-head"><h3>Veri Kapsamı &amp; Kaynak Şeffaflığı</h3><span class="sub">${esc(leagueKey ? ligLabel(leagueKey) : '')} · sıfır uydurma veri</span></div>
      <div class="coverage-grid">${items.map(it => `<div class="cov-item"><div class="cov-top"><b>${esc(it.k)}</b><span class="cov-badge ${it.cls}">${esc(it.v)}</span></div><span class="small dim">${esc(it.d)}</span></div>`).join('')}</div>
    </div>`;
  }
  const F_API_METRICS = [
    ['g', 'Gol'], ['a', 'Asist'], ['sh', 'Şut'], ['sot', 'İsabetli Şut'],
    ['yc', 'Sarı Kart'], ['rc', 'Kırmızı Kart'], ['fc', 'Faul Yaptı'], ['fs', 'Faul Aldı'],
    ['sv', 'Kurtarış'], ['ga', 'Yenilen Gol'], ['m', 'Maç'],
  ];
  function fLeaguePlayersRegion() {
    const AF = D.apiF;
    if (!AF || !Array.isArray(AF.players) || !AF.players.length) return '<p class="dim small">ESPN oyuncu istatistiği bulunamadı.</p>';
    const lgName = state.ligF === 'uel' ? 'UEFA Avrupa Ligi' : 'Süper Lig';
    const map = (D.widget && D.widget.logos) || {};
    const allLg = AF.players.filter(p => p.lg === lgName);
    const teams = [...new Set(allLg.map(p => p.team).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'));
    const tf = state.flLeaderTeam && state.flLeaderTeam !== 'all' ? state.flLeaderTeam : 'all';
    const metric = F_API_METRICS.some(m => m[0] === state.flLeaderMetric) ? state.flLeaderMetric : 'g';
    const q = norm(state.flLeaderQ);
    const rows = allLg
      .filter(p => (tf === 'all' || p.team === tf) && (!q || norm([p.name, p.team, p.pos].join(' ')).includes(q)))
      .slice()
      .sort((a, b) => (+b[metric] || 0) - (+a[metric] || 0) || (+b.g || 0) - (+a.g || 0))
      .slice(0, 24);
    const mLabel = (F_API_METRICS.find(m => m[0] === metric) || [metric, metric])[1];
    return `<div class="toolbar toolbar-split" style="margin-bottom:10px">
      <div class="select-row tight"><label for="fl-api-metric">Metrik</label><select id="fl-api-metric" data-set="flLeaderMetric">${F_API_METRICS.map(([k, l]) => `<option value="${k}" ${k === metric ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
      <div class="select-row tight"><label for="fl-api-team">Takım</label><select id="fl-api-team" data-set="flLeaderTeam"><option value="all" ${tf === 'all' ? 'selected' : ''}>Tüm Takımlar (${teams.length})</option>${teams.map(t => `<option value="${esc(t)}" ${t === tf ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></div>
      <input type="search" class="inline-search" data-fl-leader-q value="${esc(state.flLeaderQ || '')}" placeholder="Oyuncu ara…">
    </div>
    <p class="small dim" style="margin:0 0 8px">${allLg.length} oyuncu · ${esc(mLabel)} sıralaması (ilk ${rows.length}) · oyuncuya veya takıma tıklayın</p>
    <div class="leader-grid">${rows.map((p, i) => `<div class="leader-item"><span class="rk">${i + 1}</span><span class="nm"><span class="entity-link" ${playerKeyAttr('futbol', p.name)} data-player-team="${esc(p.team || '')}">${esc(p.name)}</span> <small><span class="entity-link" ${teamKeyAttr('futbol', p.team)}>${esc(p.team || '')}</span>${p.pos ? ' · ' + esc(p.pos) : ''} · ${p.m || 0} maç</small></span><span class="val">${int(+p[metric] || 0)}</span></div>`).join('') || '<p class="dim small">Filtreye uyan oyuncu yok.</p>'}</div>`;
  }
  function fTeamStatsTableRegion() {
    const LF = D.ligf; if (!LF) return '';
    const key = LF[state.ligF] ? state.ligF : (LF.sl ? 'sl' : Object.keys(LF)[0]);
    const L = LF[key]; if (!L || !Array.isArray(L.teams)) return '';
    const map = (D.widget && D.widget.logos) || {};
    const cols = ['Puan', 'Atılan', 'Yenilen', 'xG', 'xGA', 'xPuan', 'Şut', 'İsabetli şut', 'Net fırsat', 'Topa sahip %', 'Pas', 'Koşu (km)', 'Sarı kart']
      .filter(c => L.teams.some(t => typeof (t.sum || {})[c] === 'number'));
    const st = state.fTeamTableSort || { key: 'Puan', dir: -1 };
    const q = norm(state.fTeamTableQ);
    const valOf = (t, c) => {
      const v = (t.sum || {})[c];
      if (typeof v !== 'number') return -999999;
      return /%/.test(c) && t.m ? v / t.m : v;
    };
    const arr = L.teams.filter(t => !q || norm(t.team).includes(q)).slice().sort((a, b) => {
      if (st.key === 'team') return String(a.team).localeCompare(String(b.team), 'tr') * st.dir;
      return (valOf(b, st.key) - valOf(a, st.key)) * -st.dir;
    });
    const th = (k, lbl) => `<th class="sortable ${st.key === k ? 'active' : ''}" data-sort-ftt="${esc(k)}" tabindex="0" role="button">${esc(lbl)}</th>`;
    const body = arr.map((t, i) => `<tr class="${isBJK(t.team) ? 'bjk' : ''}"><td class="c">${i + 1}</td><td><span class="team-cell entity-link" ${teamKeyAttr('futbol', t.team)}>${crest(t.team, map, 'sm')}<span class="nm">${esc(t.team)}</span></span></td><td class="c">${t.m}</td>${cols.map(c => {
      const raw = (t.sum || {})[c];
      if (typeof raw !== 'number') return '<td class="c">—</td>';
      if (/%/.test(c)) return `<td class="c">${t.m ? nf(raw / t.m, 1) + '%' : '—'}</td>`;
      return `<td class="c">${Number.isInteger(raw) ? int(raw) : nf(raw, 1)}</td>`;
    }).join('')}</tr>`).join('');
    return `<div class="toolbar"><input type="search" class="inline-search" data-ftt-q value="${esc(state.fTeamTableQ || '')}" placeholder="Takım ara…"><span class="toolbar-hint small dim">${arr.length} takım · sütun başlığı sıralar</span></div>
      <div class="table-wrap"><table class="mini-table sortable-tbl"><thead><tr><th class="c">#</th>${th('team', 'Takım')}<th class="c">O</th>${cols.map(c => th(c, c)).join('')}</tr></thead><tbody>${body}</tbody></table></div>`;
  }

  // ---------- TÜRKİYE KUPASI (kaynak: TFF · data/kupa-futbol.json) ----------
  const kupaBitti = m => /^(FT|AET|PEN)$/.test(m.status);
  const kupaDk = g => (g.m == null ? '' : `${g.m}${g.x ? '+' + g.x : ''}'`);
  const kupaTurlari = K => [...new Set(K.matches.map(m => m.round))].reverse();
  function kupaMacSatiri(m) {
    const map = (D.widget && D.widget.logos) || {};
    const ek = m.status === 'PEN' ? `Pen. ${m.pens ? m.pens.join('-') : ''}` : m.status === 'AET' ? 'Uzatma' : m.status === 'LIVE' ? 'Oynanıyor' : m.status === 'NA' ? 'Skor yayımlanmadı' : '';
    const orta = m.hs != null ? `${m.hs}-${m.as}` : m.status === 'NS' ? fTime.format(toDate(m.date)) : '—';
    const t = (ad, taraf) => `<span class="kp-takim${m.winner && m.winner !== taraf ? ' elendi' : ''}">${crest(ad, map, 'sm')}<span>${esc(ad)}</span></span>`;
    return `<button type="button" class="kp-mac${isBJK(m.home + ' ' + m.away) ? ' bjk' : ''}" data-open-kupa="${esc(m.id)}">
      <span class="kp-takimlar">${t(m.home, 'home')}${t(m.away, 'away')}</span>
      <span class="kp-skor"><b>${orta}</b>${ek ? `<small>${esc(ek)}</small>` : ''}<small>${esc(dayLabel(m.date, false))}</small></span>
    </button>`;
  }
  function kupaMaclarRegion() {
    const K = D.kupa; if (!K) return '';
    const q = norm(sq('kupa'));
    if (q) {
      const l = K.matches.filter(m => norm(m.home).includes(q) || norm(m.away).includes(q) || (m.d && [...m.d.home.xi, ...m.d.home.sub, ...m.d.away.xi, ...m.d.away.sub].some(p => norm(p.n).includes(q)))).slice().reverse();
      return l.length ? `<p class="small dim">${l.length} maç</p><div class="kp-liste">${l.slice(0, 40).map(kupaMacSatiri).join('')}</div>` : '<p class="dim small empty-msg">Bu aramayla eşleşen maç yok.</p>';
    }
    const turlar = kupaTurlari(K);
    const tur = turlar.includes(state.kupaTur) ? state.kupaTur : turlar[0];
    const l = K.matches.filter(m => m.round === tur);
    return `<div class="chips" role="tablist" aria-label="Kupa turları">${turlar.map(t => `<button type="button" class="chip sm ${t === tur ? 'active' : ''}" data-kupa-tur="${esc(t)}">${esc(t)}</button>`).join('')}</div>
      <div class="kp-liste">${l.map(kupaMacSatiri).join('')}</div>`;
  }
  function renderKupa(altSekme) {
    const K = D.kupa;
    if (!K || !Array.isArray(K.matches)) return altSekme + missingCard('kupa-futbol.json');
    const S = K.stats || {};
    const map = (D.widget && D.widget.logos) || {};
    const bul = id => K.matches.find(m => m.id === id);
    const benim = K.matches.filter(m => isBJK(m.home) || isBJK(m.away));
    const golcu = (S.scorers || []).slice(0, 20);
    const ozel = [['Farklı skor', bul(S.biggest)], ['En gollü maç', bul(S.mostGoals)], ['En erken gol', S.fastest && bul(S.fastest.id), S.fastest && `${S.fastest.n} · ${kupaDk(S.fastest)}`], ...(S.hatTricks || []).slice(0, 3).map(h => [`${h.g} gollü oyuncu`, bul(h.id), `${h.n} (${h.t})`])].filter(x => x[1]);
    const dilimAd = ['1-15', '16-30', '31-45', '46-60', '61-75', '76-90+', 'Uzatma'];
    const enDilim = Math.max(1, ...(S.slices || [0]));
    const golVar = (S.slices || []).some(Boolean);
    const kpi = (v, l) => `<div class="kp-kpi"><b>${v}</b><span>${l}</span></div>`;
    return `${altSekme}
      <div class="section-title"><h2>${esc(K.title || 'Türkiye Kupası')}</h2><span class="hint">Kaynak: TFF${K.checked ? ' · son denetim: ' + dayTimeLabel(K.checked) : ''}</span></div>
      <div class="card"><div class="kp-ozet">${kpi(S.played || 0, 'oynanan maç')}${kpi(S.goals || 0, 'gol')}${kpi(S.played ? nf(S.goals / S.played, 2) : '—', 'gol / maç')}${kpi((S.aet || 0) + (S.pens || 0), 'uzayan maç')}${kpi(S.pens || 0, 'penaltıyla biten')}</div></div>
      ${benim.length ? `<div class="section-title"><h2>Beşiktaş’ın kupa yolu</h2></div><div class="card"><div class="kp-liste">${benim.map(kupaMacSatiri).join('')}</div></div>` : ''}
      <div class="section-title"><h2>Bütün maçlar</h2><span class="hint">maça dokununca kadrolar ve olaylar açılır</span></div>
      <div class="sticky-search">${searchBox('kupa', 'Takım veya oyuncu ara…')}</div>
      <div class="card" data-search-out="kupa">${kupaMaclarRegion()}</div>
      ${golcu.length ? `<div class="section-title"><h2>Kupa gol krallığı</h2><span class="hint">${S.detailed || 0} / ${S.played || 0} maçın gol ayrıntısı işlendi</span></div>
      <div class="card"><div class="leader-grid">${golcu.map((o, i) => `<div class="leader-item"><span class="rk">${i + 1}</span><span class="nm">${esc(o.n)} <small>${esc(o.t)}</small></span><span class="val">${o.g} <small>gol${o.p ? ` (${o.p} pen)` : ''} · ${o.m} maç</small></span></div>`).join('')}</div></div>` : ''}
      <div class="grid grid-2" style="margin-top:16px; align-items:start">
        ${golVar ? `<div class="card"><div class="card-head"><h3>Goller ne zaman geliyor?</h3><span class="sub">dakika aralığı</span></div>${S.slices.map((v, i) => `<div class="kp-dilim"><span>${dilimAd[i]}</span><i><em style="width:${Math.round(v / enDilim * 100)}%"></em></i><b>${v}</b></div>`).join('')}</div>` : ''}
        ${ozel.length ? `<div class="card"><div class="card-head"><h3>Kupanın öne çıkanları</h3></div>${ozel.map(([b, m, ek]) => `<button type="button" class="kp-ozel" data-open-kupa="${esc(m.id)}"><small>${esc(b)}</small><b>${esc(ek || `${m.home} ${m.hs}-${m.as} ${m.away}`)}</b>${ek ? `<span class="small dim">${esc(`${m.home} ${m.hs}-${m.as} ${m.away}`)}</span>` : ''}</button>`).join('')}</div>` : ''}
        ${(S.cards || []).length ? `<div class="card"><div class="card-head"><h3>En çok kart görenler</h3></div>${S.cards.slice(0, 10).map((o, i) => `<div class="leader-item"><span class="rk">${i + 1}</span><span class="nm">${esc(o.n)} <small>${esc(o.t)}</small></span><span class="val">${o.s ? `${o.s} sarı` : ''}${o.s && o.k ? ' · ' : ''}${o.k ? `${o.k} kırmızı` : ''}</span></div>`).join('')}</div>` : ''}
        ${(S.teams || []).length ? `<div class="card"><div class="card-head"><h3>Takımların kupa karnesi</h3><span class="sub">ilk 16</span></div><div class="table-wrap"><table class="mini-table"><thead><tr><th>Takım</th><th class="c">O</th><th class="c">Tur</th><th class="c">A</th><th class="c">Y</th></tr></thead><tbody>${S.teams.slice(0, 16).map(t => `<tr class="${isBJK(t.t) ? 'bjk' : ''}"><td><span class="team-cell">${crest(t.t, map, 'sm')}<span class="nm">${esc(t.t)}</span></span></td><td class="c">${t.m}</td><td class="c">${t.w}</td><td class="c">${t.gf}</td><td class="c">${t.ga}</td></tr>`).join('')}</tbody></table></div><p class="small dim tight">Tur: kazanılan kupa maçı. Penaltı atışları gol sayılmaz.</p></div>` : ''}
      </div>
      <p class="small dim">Veriler TFF’nin resmî maç sayfalarından otomatik alınır. TFF asist, şut ve topla oynama yayımlamaz.</p>`;
  }
  function kupaDrawerHtml(id) {
    const m = D.kupa && D.kupa.matches.find(x => x.id === String(id));
    const kapat = '<button type="button" class="drawer-close" data-close-drawer aria-label="Kapat">×</button>';
    if (!m) return `<div class="drawer-top"><div class="drawer-title"><h2>Kupa maçı</h2></div>${kapat}</div><div class="drawer-section"><p class="dim small">Bu maçın kaydı bulunamadı.</p></div>`;
    const map = (D.widget && D.widget.logos) || {};
    const d = m.d;
    const durum = { FT: 'Maç Sonucu', AET: 'Uzatma Sonucu', PEN: 'Penaltılarla Bitti', LIVE: 'Oynanıyor', NA: 'Skor Yayımlanmadı', NS: 'Yaklaşan Maç' }[m.status] || '';
    const notlar = [m.ft90 ? `90 dk: ${m.ft90.join('-')}` : '', m.pens ? `Penaltılar: ${m.pens.join('-')}` : '', m.winner ? `Turu geçen: ${m[m.winner]}` : ''].filter(Boolean).join(' · ');
    const olay = [];
    if (d) for (const taraf of ['home', 'away']) {
      const t = d[taraf];
      t.goals.forEach(g => { if (g.t !== 'S') olay.push([g, taraf, `⚽ <b>${esc(g.n)}</b>${{ P: ' (penaltı)', K: ' (kendi kalesine)', H: ' (kafa)' }[g.t] || ''}`]); });
      t.cards.forEach(c => olay.push([c, taraf, `${c.t === 'S' ? '🟨' : '🟥'} ${esc(c.n)}`]));
      const dk = [...new Set(t.in.concat(t.out).map(x => x.m))];
      dk.forEach(k => { const g = t.in.filter(x => x.m === k), c = t.out.filter(x => x.m === k); olay.push([(g[0] || c[0]), taraf, `🔁 ${g.map(x => esc(x.n)).join(', ')}${c.length ? ` <span class="dim">çıkan: ${c.map(x => esc(x.n)).join(', ')}</span>` : ''}`]); });
    }
    olay.sort((a, b) => (a[0].m || 0) - (b[0].m || 0) || (a[0].x || 0) - (b[0].x || 0));
    const kadro = taraf => { const t = d[taraf]; const s = l => l.map(p => `<li><span>${p.no ?? ''}</span>${esc(p.n)}</li>`).join(''); return `<div><h4>${esc(m[taraf])}</h4>${t.coach ? `<p class="small dim">Teknik sorumlu: ${esc(t.coach)}</p>` : ''}<ul class="kp-kadro">${s(t.xi)}</ul><p class="eyebrow">Yedekler</p><ul class="kp-kadro yedek">${s(t.sub)}</ul></div>`; };
    return `<div class="drawer-top"><div class="drawer-title"><h2>Maç Merkezi</h2></div>${kapat}</div>
      <div class="mc-hero"><div class="mc-side">${crest(m.home, map, 'lg')}<b>${esc(m.home)}</b></div>
        <div class="mc-center"><span class="tour-pill">${tourLogo('Türkiye Kupası', 'sm')}Türkiye Kupası · ${esc(m.round)}</span>
          <div class="mc-score">${m.hs != null ? `<span>${m.hs}</span><span class="dash">–</span><span>${m.as}</span>` : '<span class="vs">VS</span>'}</div>
          <span class="mc-status ${kupaBitti(m) ? 'done' : 'up'}">${durum}</span>
          <div class="small dim">${esc(dayTimeLabel(m.date))}${d && d.venue ? ' · ' + esc(d.venue) : ''}</div>${notlar ? `<div class="small dim">${esc(notlar)}</div>` : ''}</div>
        <div class="mc-side">${crest(m.away, map, 'lg')}<b>${esc(m.away)}</b></div></div>
      ${olay.length ? `<div class="drawer-section"><p class="eyebrow">Maçın akışı</p><div class="mc-timeline">${olay.map(([x, taraf, h]) => `<div class="mc-tl-row kp-olay ${isBJK(m[taraf]) || (!isBJK(m.home + m.away) && taraf === 'home') ? 'bjk' : 'opp'}"><span class="mc-min">${kupaDk(x)}</span><span class="mc-ev-txt">${h} <small class="dim">${esc(m[taraf])}</small></span></div>`).join('')}</div></div>` : ''}
      ${d && (d.home.xi.length || d.away.xi.length) ? `<div class="drawer-section"><p class="eyebrow">Kadrolar</p><div class="kp-kadrolar">${kadro('home')}${kadro('away')}</div></div>` : ''}
      ${d && d.refs.length ? `<div class="drawer-section"><p class="eyebrow">Hakemler</p><p class="small">${d.refs.map(r => `${esc(r.n)} <span class="dim">(${esc(r.r)})</span>`).join(' · ')}</p></div>` : ''}
      ${kupaBitti(m) && !m.full ? '<div class="drawer-section"><p class="small dim">Maç ayrıntısı TFF’de henüz tamamlanmamış; yayımlandıkça kendiliğinden eklenir.</p></div>' : ''}
      <div class="drawer-section"><p class="small dim">Kaynak: <a href="https://www.tff.org/Default.aspx?pageID=29&amp;macId=${esc(m.id)}" target="_blank" rel="noopener">TFF maç sayfası</a></p></div>`;
  }

  function renderFutbolLigi() {
    const altSekme = k => `<div class="subtabs kp-sekme" role="tablist" aria-label="Futbol ligleri">
        <button type="button" class="subtab ${k === 'sl' ? 'active' : ''}" data-lig-f="sl">Süper Lig</button>
        <button type="button" class="subtab ${k === 'uel' ? 'active' : ''}" data-lig-f="uel">UEFA Avrupa Ligi</button>
        <button type="button" class="subtab ${k === 'tk' ? 'active' : ''}" data-lig-f="tk">Türkiye Kupası</button>
        ${k === 'tk' ? '' : '<button type="button" class="subtab" data-team-h2h-open="futbol" style="margin-left:auto">⚔ Takım Karşılaştır</button>'}
      </div>`;
    if (state.ligF === 'tk') return renderKupa(altSekme('tk'));
    const LF = D.ligf;
    if (!LF) return missingCard('lig-futbol.json');
    const key = LF[state.ligF] ? state.ligF : (LF.sl ? 'sl' : Object.keys(LF)[0]);
    const L = LF[key];
    const map = (D.widget && D.widget.logos) || {};
    const teams = leagueFTeamsSorted(L);
    const cols = (L.cols || []).filter(c => c !== 'Arma' && c !== 'Rakip arması' && (L.teams || []).some(t => typeof (t.sum || {})[c] === 'number'));
    if (!cols.includes(state.fMetric)) state.fMetric = cols.includes('xG') ? 'xG' : (cols[0] || '');
    const mode = state.fMetricMode === 'perMatch' ? 'perMatch' : 'total';
    const barRows = teams.map((t, idx) => ({ team: t.team, v: fMetricNum(L, t, state.fMetric, mode), pos: idx + 1, m: t.m })).filter(x => x.v != null).sort((a, b) => b.v - a.v);
    const maxV = barRows.reduce((m, x) => Math.max(m, Math.abs(x.v)), 0) || 1;
    const leaders = L.leaders || [];
    const li = Math.min(state.fLeader, Math.max(0, leaders.length - 1));
    const leader = leaders[li];
    const clubs = (L.clubs || []).slice().sort((a, b) => String(a.team).localeCompare(String(b.team), 'tr'));
    const posByTeam = new Map(teams.map((t, i) => [t.team, i + 1]));
    const formHtml = f => formPills(String(f || '').split(''), 5);
    const fSplit = state.standSplitF || 'all';
    const espnLgId = key === 'uel' ? 'uefa.europa' : 'tur.1';
    const splitRows = (fSplit !== 'all' && D.apiF && D.apiF.splits && Array.isArray(D.apiF.splits[espnLgId])) ? D.apiF.splits[espnLgId] : null;
    const standingRowsData = splitRows
      ? splitRows.map(sp => {
          const b = sp[fSplit] || sp.all || {};
          return { team: sp.team, m: b.m || 0, w: b.w || 0, d: b.d || 0, l: b.l || 0, gf: b.gf || 0, ga: b.ga || 0, pts: b.pts || 0, form: sp.form || '' };
        }).filter(x => x.m > 0).sort((a, b) => b.pts - a.pts || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf)
      : teams.map(t => { const s = t.sum || {}; return { team: t.team, m: t.m ?? 0, w: t.w ?? 0, d: t.d ?? 0, l: t.l ?? 0, gf: s.Atılan ?? 0, ga: s.Yenilen ?? 0, pts: s.Puan ?? 0, form: t.form || '' }; });
    const standingBody = standingRowsData.map((t, i) => {
      const av = (+t.gf || 0) - (+t.ga || 0);
      return `<tr class="${isBJK(t.team) ? 'bjk' : ''}">
        <td>${i + 1}</td><td><span class="team-cell entity-link" ${teamKeyAttr('futbol', t.team)}>${crest(t.team, map)}<span class="nm">${esc(t.team)}</span></span></td>
        <td>${t.m}</td><td>${t.w}</td><td>${t.d}</td><td>${t.l}</td>
        <td>${t.gf}</td><td>${t.ga}</td><td>${av > 0 ? '+' + av : av}</td><td><b>${t.pts}</b></td><td class="c">${formHtml(t.form)}</td>
      </tr>`;
    }).join('');
    const clubCards = clubs.map(c => `<button type="button" class="club-card ${isBJK(c.team) ? 'bjk' : ''}" data-open-fclub="${esc(c.team)}">
        ${crest(c.team, map)}
        <span class="cc-main"><b>${esc(c.team)}</b><small>${esc(c.city || '')}${c.coach ? ' · ' + esc(c.coach) : ''}</small></span>
        <span class="cc-pos">${posByTeam.get(c.team) ? posByTeam.get(c.team) + '.' : ''}</span>
      </button>`).join('');
    const searching = !!norm(sq('flig'));
    return `
      ${altSekme(key)}
      <div class="section-title"><h2>${esc(L.title || ligLabel(key))}</h2><span class="hint">${esc(L.note || '')}${L.modified ? ' · güncelleme: ' + dayLabel(L.modified) : ''}</span></div>
      <div class="sticky-search">${searchBox('flig', 'Kulüp, oyuncu, teknik adam veya şehir ara…')}</div>
      <div data-search-out="flig">${ligFSearchRegion()}</div>
      <div id="flig-rest" ${searching ? 'hidden' : ''}>
        <div class="card"><div class="card-head"><h3>Puan Durumu</h3><div class="toggle-group" role="tablist" aria-label="Puan durumu görünümü"><button type="button" class="chip sm ${fSplit === 'all' ? 'active' : ''}" data-stand-split-f="all">Genel</button><button type="button" class="chip sm ${fSplit === 'home' ? 'active' : ''}" data-stand-split-f="home">İç Saha</button><button type="button" class="chip sm ${fSplit === 'away' ? 'active' : ''}" data-stand-split-f="away">Deplasman</button></div><span class="sub">${standingRowsData.length} takım · ${fSplit === 'all' ? 'Excel' : 'ESPN fikstür'}</span></div>
          <div class="table-wrap"><table class="standings-tbl"><thead><tr><th>#</th><th>Takım</th><th>O</th><th>G</th><th>B</th><th>M</th><th>A</th><th>Y</th><th>AV</th><th>P</th><th class="c">Form</th></tr></thead><tbody>${standingBody}</tbody></table></div>
        </div>

        <div class="grid grid-2" style="margin-top:16px; align-items:start">
          <div class="card"><div class="card-head"><h3>${esc(state.fScatter[key].y || 'Atılan')} — ${esc(state.fScatter[key].x || 'xG')} Karşılaştırması</h3><span class="sub">${teams.length} takım · saçılım</span></div>${scatterLig(L, key, map)}</div>
          <div class="card">
            <div class="card-head"><h3>Takım İstatistiği Sıralaması</h3><span class="sub">${teams.length} takım · ${cols.length} metrik</span></div>
            <div class="select-row"><label for="f-metric">İstatistik</label>
              <select id="f-metric" data-set="fMetric">${cols.map(c => `<option value="${esc(c)}" ${c === state.fMetric ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
              <div class="toggle-group"><button type="button" class="chip sm ${mode === 'total' ? 'active' : ''}" data-fmetric-mode="total">Toplam</button><button type="button" class="chip sm ${mode === 'perMatch' ? 'active' : ''}" data-fmetric-mode="perMatch">Maç Başı</button></div>
            </div>
            <div class="bar-list full">${barRows.map((x, i) => `<div class="bar-row ${isBJK(x.team) ? 'bjk' : ''}"><span class="bar-rank">${i + 1}</span><span class="nm">${crest(x.team, map, 'sm')}<span class="bar-name">${esc(x.team)}</span></span><span class="bar-track"><span class="bar-fill" style="width:${Math.max(2, Math.round(Math.abs(x.v) / maxV * 100))}%"></span></span><span class="val">${esc(fMetricText(L, state.fMetric, x.v, mode))}</span></div>`).join('') || '<p class="dim small">Bu istatistik için veri yok.</p>'}</div>
            <p class="small dim tight">${mode === 'perMatch' ? 'Değerler oynanan maç sayısına bölünmüştür; % metrikleri maç başına yüzdedir.' : 'Değerler sezon toplamıdır (Excel toplamları).'}</p>
          </div>
        </div>

        <div class="section-title"><h2>Oyuncu Liderleri</h2><span class="hint">${leaders.length} kategori · ilk 10</span></div>
        <div class="card">
          <div class="select-row"><label for="f-leader">Kategori</label>
            <select id="f-leader" data-set="fLeader">${leaders.map((l, i) => `<option value="${i}" ${i === li ? 'selected' : ''}>${esc(l.k)}</option>`).join('')}</select>
            <span class="small dim">${esc(leader ? leader.k : '')} · sezon toplamı</span>
          </div>
          <div class="leader-grid">${leader ? leader.list.slice(0, 10).map((r, i) => `<div class="leader-item"><span class="rk">${r.r ?? i + 1}</span><span class="nm"><span class="entity-link" ${playerKeyAttr('futbol', r.name)} data-player-team="${esc(r.team || '')}">${esc(r.name)}</span> <small><span class="entity-link" ${teamKeyAttr('futbol', r.team)}>${esc(r.team || '')}</span></small></span><span class="val">${Number.isInteger(r.v) ? int(r.v) : nf(r.v, 1)}</span></div>`).join('') : '<p class="dim small">Lider listesi yok.</p>'}</div>
        </div>

        <div class="section-title"><h2>Lig Geneli Takım İstatistik Tablosu</h2><span class="hint">xG, xGA, xPuan, şut, topa sahip olma, pas, koşu</span></div>
        <div class="card" id="ftt-region">${fTeamStatsTableRegion()}</div>

        <div class="section-title"><h2>Lig Geneli Oyuncu Liderleri (ESPN Canlı)</h2><span class="hint">arama, takım filtresi ve metrik seçimi · tüm oyuncular tıklanabilir</span></div>
        <div class="card" id="fl-api-leaders">${fLeaguePlayersRegion()}</div>

        <div class="section-title"><h2>Kulüp Künyeleri ve Kadrolar</h2><span class="hint">${clubs.length} kulüp · karta dokununca tam künye + kadro açılır</span></div>
        <div class="club-grid">${clubCards || '<p class="dim small">Kulüp bilgisi yok.</p>'}</div>
        ${dataCoverageCard('futbol', key)}
      </div>`;
  }

  // ---------- BASKETBOL LİGLERİ ----------
  const B_TEAM_METRICS = [
    ['Attığı / maç', 'Atılan sayı / maç'], ['Yediği / maç', 'Yenilen sayı / maç'], ['Fark / maç', 'Sayı farkı / maç'], ['PIR', 'PIR / maç'],
    ['Ribaund', 'Ribaund'], ['Asist', 'Asist'], ['Top çalma', 'Top çalma'], ['Top kaybı', 'Top kaybı'], ['Blok', 'Blok'],
    ['2S %', '2 sayı %'], ['3S %', '3 sayı %'], ['SA %', 'Serbest atış %'],
  ];
  const B_PLAYER_METRICS = [
    ['pts', 'Sayı ort.'], ['reb', 'Ribaund ort.'], ['ast', 'Asist ort.'], ['pir', 'PIR ort.'], ['stl', 'Top çalma ort.'],
    ['blk', 'Blok ort.'], ['min', 'Dakika ort.'], ['to', 'Top kaybı ort.'], ['p3m', 'Üçlük isabet ort.'], ['ftm', 'Serbest atış ort.'],
    ['p2p', '2 sayı %'], ['p3p', '3 sayı %'], ['ftp', 'Serbest atış %'],
    ['efg', 'eFG % (EuroLeague)'], ['ts', 'TS % (EuroLeague)'],
  ];
  function bPlayerPct(p, k) {
    if (k === 'p2p') return +p.p2a > 0 ? p.p2m / p.p2a : null;
    if (k === 'p3p') return +p.p3a > 0 ? p.p3m / p.p3a : null;
    if (k === 'ftp') return +p.fta > 0 ? p.ftm / p.fta : null;
    return null;
  }
  function bPlayerMetricVal(p, k) {
    if (['p2p', 'p3p', 'ftp'].includes(k)) return bPlayerPct(p, k);
    if (k === 'efg' || k === 'ts') {
      const adv = findBasketPlayerAdv(p.name, p.team);
      return adv && typeof adv[k] === 'number' ? adv[k] / 100 : null;
    }
    const v = p[k];
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
  }
  function ligBSearchRegion() {
    const LB = D.ligb; if (!LB) return '';
    const q = norm(sq('blig'));
    if (!q) return '';
    const key = state.ligB; const L = LB[key]; if (!L) return '';
    const map = (D.widget && D.widget.logosB) || {};
    const clubs = (L.clubs || []).filter(c => norm([c.team, c.full, c.city, c.coach, c.league].join(' ')).includes(q));
    const nmOf = r => r.staff !== 1 ? PN.toFirstLast(r.name) : r.name;
    const people = (L.roster || []).filter(r => norm([nmOf(r), r.name, r.team, r.role, r.c].join(' ')).includes(q));
    const players = (L._players || []).filter(p => norm([p.name, p.team].join(' ')).includes(q)).slice().sort((a, b) => (b.pts || 0) - (a.pts || 0));
    const clubCards = clubs.slice(0, 12).map(c => `<button type="button" class="club-card sm" data-open-bclub="${esc(c.team)}">${crest(c.team, map)}<span class="cc-main"><b>${esc(c.team)}</b><small>${esc(c.city || '')}${c.coach ? ' · ' + esc(c.coach) : ''}</small></span></button>`).join('');
    const playerRows = players.slice(0, 30).map(p => `<div class="roster-row"><span class="roster-name">${esc(PN.toFirstLast(p.name))}</span><span class="roster-role">${esc(p.team)} · ${p.m} maç · ${nf(p.pts, 1)} sayı · ${nf(p.reb, 1)} rib · ${nf(p.ast, 1)} asist</span></div>`).join('');
    const peopleRows = people.slice(0, 40).map(r => `<div class="roster-row"><span class="roster-name">${esc(nmOf(r))}</span><span class="roster-role">${r.team ? esc(r.team) + ' · ' : ''}${esc(r.role || '')}${r.c ? ' · ' + esc(r.c) : ''}</span></div>`).join('');
    return `<div class="card search-results-card">
      <div class="card-head"><h3>Arama Sonuçları</h3><span class="sub">“${esc(sq('blig'))}” · ${clubs.length} kulüp · ${players.length} oyuncu · ${people.length} kadro kişisi</span></div>
      ${clubCards ? `<p class="eyebrow">Kulüpler</p><div class="club-grid compact">${clubCards}</div>` : ''}
      ${players.length ? `<p class="eyebrow" style="margin-top:12px">Oyuncu İstatistikleri (${players.length})</p><div class="roster-box tall">${playerRows}</div>${players.length > 30 ? `<p class="small dim">İlk 30 / ${players.length} oyuncu gösteriliyor — aramayı daraltın.</p>` : ''}` : ''}
      ${people.length ? `<p class="eyebrow" style="margin-top:12px">Kadro &amp; Teknik Heyet</p><div class="roster-box tall">${peopleRows}</div>${people.length > 40 ? `<p class="small dim">İlk 40 / ${people.length} kişi gösteriliyor.</p>` : ''}` : ''}
      ${!clubs.length && !players.length && !people.length ? '<p class="dim small empty-msg">Bu aramayla eşleşen kulüp veya kişi yok.</p>' : ''}
    </div>`;
  }

  function blPlayersRegion() {
    const LB = D.ligb; if (!LB) return '';
    const key = state.ligB; const L = LB[key]; if (!L) return '';
    state.blSort = state.blSort || { key: 'pts', dir: -1 };
    const q = norm(sq('blPlayers'));
    const all = L._players || [];
    const arr = all.filter(p => !q || norm([p.name, p.team].join(' ')).includes(q));
    const { key: sk, dir } = state.blSort;
    const valOf = p => { const v = bPlayerMetricVal(p, sk); return v == null ? -999999 : v; };
    arr.sort((a, b) => {
      if (sk === 'name') return String(a.name).localeCompare(String(b.name), 'tr') * dir;
      if (sk === 'team') return String(a.team).localeCompare(String(b.team), 'tr') * dir;
      return (valOf(b) - valOf(a)) * -dir || (b.pts || 0) - (a.pts || 0);
    });
    const limit = state.blPlayersLimit || 120;
    const shown = arr.slice(0, limit);
    const th = (k, label) => `<th class="sortable ${sk === k ? 'active' : ''}" data-sort-bl="${k}" tabindex="0" role="button">${label}</th>`;
    const rows = shown.map((p, i) => `<tr>
        <td class="c">${i + 1}</td>
        <td><span class="team-cell entity-link" ${playerKeyAttr('basketbol', PN.toFirstLast(p.name))} data-player-team="${esc(p.team || '')}">${avatar(p.name, null, 'sm')}<span class="nm strong">${esc(PN.toFirstLast(p.name))}</span></span></td>
        <td><span class="entity-link" ${teamKeyAttr('basketbol', p.team)}>${esc(p.team)}</span></td>
        <td class="c">${p.m}</td><td class="c">${p.gs}</td>
        <td class="c">${nf(p.min, 1)}</td><td class="c"><b>${nf(p.pts, 1)}</b></td><td class="c">${nf(p.reb, 1)}</td><td class="c">${nf(p.ast, 1)}</td>
        <td class="c">${nf(p.stl, 1)}</td><td class="c">${nf(p.to, 1)}</td><td class="c">${nf(p.blk, 1)}</td><td class="c"><b>${nf(p.pir, 1)}</b></td>
        <td class="c">${p.p2a ? pctOf(p.p2m / p.p2a, 1) : '—'}</td><td class="c">${p.p3a ? pctOf(p.p3m / p.p3a, 1) : '—'}</td><td class="c">${p.fta ? pctOf(p.ftm / p.fta, 1) : '—'}</td>
      </tr>`).join('');
    return `<p class="result-count small dim">${arr.length}${q ? ' / ' + all.length : ''} oyuncu${arr.length > shown.length ? ` · ilk ${shown.length} gösteriliyor` : ''} · sütun başlığı sıralar</p>
      <div class="table-wrap"><table class="squad-table"><thead><tr><th class="c">#</th>${th('name', 'Oyuncu')}${th('team', 'Takım')}${th('m', 'Maç')}${th('gs', 'İlk 5')}${th('min', 'Dakika')}${th('pts', 'Sayı')}${th('reb', 'Ribaund')}${th('ast', 'Asist')}${th('stl', 'Top Çalma')}${th('to', 'Top Kaybı')}${th('blk', 'Blok')}${th('pir', 'PIR')}${th('p2p', '2S %')}${th('p3p', '3S %')}${th('ftp', 'SA %')}</tr></thead><tbody>${rows}</tbody></table></div>
      ${arr.length > shown.length ? `<div class="center"><button type="button" class="btn ghost" data-more="blPlayers">Daha fazla göster (+120 · ${arr.length - shown.length} kaldı)</button></div>` : ''}
      ${!arr.length ? '<p class="dim small empty-msg">Aramanızla eşleşen oyuncu yok.</p>' : ''}`;
  }

  // Yaklaşan BSL maçları (lig-basketbol.json → bsl.upcoming; TBF yerel araç veya API-Sports senkronu)
  function upcomingFixtureItem(u, map) {
    const homeB = isBJK(u.home), bjk = homeB || isBJK(u.away);
    const d = u.date ? toDate(u.date) : null;
    const tm = d && !isDateOnly(u.date) ? timeOnly(u.date) : '';
    const statusTxt = u.statusText || (u.status === 19 ? 'Tarih bekliyor' : 'Oynanmadı');
    return `<div class="fixture-item upcoming">
      <div class="fx-date"><b>${d ? dayLabel(u.date, false) : '—'}</b><span>${d ? (tm ? tm + ' KST' : 'saat yok') : 'tarih yok'}</span></div>
      <div class="fx-main">
        <div class="fx-top"><span class="badge teal-b sm">${esc(statusTxt)}</span><span class="fx-round">${esc(u.week || '')}</span>${bjk ? `<span class="fx-ha">${homeB ? '🏠 Ev' : '✈️ Deplasman'}</span>` : ''}</div>
        <div class="fx-opp">${crest(u.home, map, 'sm')}<b>${esc(u.home)} <span class="dim">vs</span> ${esc(u.away)}</b></div>
        ${(u.venue || u.city) ? `<div class="fx-meta">${u.venue ? `<span>📍 ${esc(u.venue)}</span>` : ''}${u.city ? `<span>${esc(u.city)}</span>` : ''}</div>` : ''}
      </div>
    </div>`;
  }
  function bslSyncBadge(L) {
    const s = L && L.sync;
    const modDate = (L && L.modified) || (D.widget && D.widget.bslUpdated) || (s && s.checked) || '';
    const modLabel = modDate ? `son güncelleme: ${dayLabel(modDate)}` : 'son güncelleme: bilinmiyor';
    if (!s || !s.source) return `<span class="bsl-badge warn">BSL · ${esc(modLabel)}</span>`;
    if (s.lastStatus === 'error-fallback' || s.lastStatus === 'error-kept-previous' || s.upcomingSource === 'drive-excel' || s.upcomingSource === 'bsl-excel') {
      return `<span class="bsl-badge warn">BSL · ${esc(modLabel)}</span>`;
    }
    const src = s.source === 'api-sports' ? 'API-Sports' : (s.source === 'tbf-local' ? 'TBF yerel' : String(s.source));
    return `<span class="bsl-badge ok">${esc(src)} · ${esc(modLabel)}</span>`;
  }
  function bslUpcomingCard(L, map) {
    const up = Array.isArray(L && L.upcoming) ? L.upcoming.filter(u => u && u.home && u.away) : [];
    const s = L && L.sync;
    const failed = s && s.lastStatus === 'error-kept-previous';
    if (!up.length && !failed) return '';
    const shown = up.slice(0, 24);
    const failNote = failed && !up.length
      ? `<p class="dim small tight">Yaklaşan BSL maçı verisi alınamadı: ${esc(String(s.lastError || 'kaynak hatası').slice(0, 220))}</p>` : '';
    const srcNote = (s && s.upcomingSource === 'drive-excel')
      ? '<p class="small dim tight">Kaynak: Drive sezon dosyası fikstürü (yalnızca Beşiktaş maçları). API-Sports ücretsiz planı 2026-27 sezonuna erişemiyor; yaklaşan maçlar yerel TBF aracı ya da tam lig fikstürüyle dolar.</p>' : '';
    return `<div class="card bsl-card" style="margin-top:16px">
      <div class="card-head"><h3>Yaklaşan BSL Maçları</h3><span class="sub">${up.length ? up.length + ' maç · saatler KST' : 'henüz veri yok'}</span>${bslSyncBadge(L)}</div>
      ${shown.length ? `<div class="fixture-list">${shown.map(u => upcomingFixtureItem(u, map)).join('')}</div>` : failNote}${srcNote}
      ${up.length > shown.length ? `<p class="small dim tight">İlk ${shown.length} maç gösteriliyor · toplam ${up.length}</p>` : ''}
    </div>`;
  }
  function bslUpcomingStrip() {
    const L = D.ligb && D.ligb.bsl;
    const up = (L && Array.isArray(L.upcoming) ? L.upcoming : []).filter(u => u && u.home && u.away);
    if (!up.length) return '';
    const now = Date.now();
    const next = up.filter(u => !u.date || dateObj(u.date).getTime() >= now - 3 * 3600e3).slice(0, 4);
    if (!next.length) return '';
    const map = (D.widget && D.widget.logosB) || {};
    return `${sectionTitle('Yaklaşan BSL Maçları', `fikstür · ${up.length} maç · saatler KST`)}
      <div class="card"><div class="fixture-list">${next.map(u => upcomingFixtureItem(u, map)).join('')}</div></div>`;
  }

  function renderBasketbolLigi() {
    const LB = D.ligb;
    if (!LB) return missingCard('lig-basketbol.json');
    const key = LB[state.ligB] ? state.ligB : (LB.el ? 'el' : Object.keys(LB)[0]);
    const L = LB[key];
    const map = (D.widget && D.widget.logosB) || {};
    const players = L._players || [];
    const bSplit = key === 'el' ? (state.standSplitB || 'all') : 'all';
    const bSplitRows = (bSplit !== 'all' && D.apiB && D.apiB.splits && Array.isArray(D.apiB.splits.E)) ? D.apiB.splits.E : null;
    const standings = bSplitRows
      ? bSplitRows.map(sp => {
          const b = sp[bSplit] || sp.all || {};
          return { 'Takım': sp.team, 'Maç': b.m || 0, 'G': b.w || 0, 'M': b.l || 0, 'G %': b.m ? b.w / b.m : 0, 'Attığı': b.pf || 0, 'Yediği': b.pa || 0, 'Averaj': b.diff || 0, form: sp.form || '' };
        }).filter(x => x['Maç'] > 0).sort((a, b) => b['G %'] - a['G %'] || b['Averaj'] - a['Averaj']).map((r, i) => ({ ...r, 'Sıra': i + 1 }))
      : [...(L.standings || [])].sort((a, b) => (+a['Sıra'] || 0) - (+b['Sıra'] || 0));
    const stBody = standings.map(s => {
      const bjk = isBJK(s['Takım']);
      return `<tr class="${bjk ? 'bjk' : ''}">
        <td>${s['Sıra'] ?? '—'}</td><td><span class="team-cell entity-link" ${teamKeyAttr('basketbol', s['Takım'])}>${crest(s['Takım'], map)}<span class="nm">${esc(s['Takım'])}</span></span></td>
        <td>${s['Maç'] ?? '—'}</td><td>${s['G'] ?? '—'}</td><td>${s['M'] ?? '—'}</td>
        <td>${s['G %'] != null ? pctOf(s['G %'], 0) : '—'}</td>
        <td>${s['Attığı'] ?? '—'}</td><td>${s['Yediği'] ?? '—'}</td><td>${s['Averaj'] ?? '—'}</td>${s['Puan'] != null ? `<td><b>${s['Puan']}</b></td>` : ''}
      </tr>`;
    }).join('');
    const tsCols = (L.teamStats && L.teamStats[0]) ? Object.keys(L.teamStats[0]).filter(k => k !== 'Arma') : [];
    const tsBody = (L.teamStats || []).map(r => `<tr class="${isBJK(r['Takım']) ? 'bjk' : ''}"><td><span class="team-cell">${crest(r['Takım'], map, 'sm')}<span class="nm">${esc(r['Takım'])}</span></span></td>${tsCols.filter(c => c !== 'Takım').map(c => {
      const v = r[c];
      if (typeof v !== 'number') return `<td>${esc(v ?? '—')}</td>`;
      return `<td>${/%/.test(c) ? pctOf(v, 1) : (Number.isInteger(v) ? int(v) : nf(v, 1))}</td>`;
    }).join('')}</tr>`).join('');
    const tm = B_TEAM_METRICS.some(m => m[0] === state.bTeamMetric) ? state.bTeamMetric : 'Attığı / maç';
    state.bTeamMetric = tm;
    const tRows = (L.teamStats || []).map(r => ({ team: r['Takım'], v: r[tm] })).filter(x => typeof x.v === 'number').sort((a, b) => b.v - a.v);
    const tMax = tRows.reduce((m, x) => Math.max(m, Math.abs(x.v)), 0) || 1;
    const tmLabel = (B_TEAM_METRICS.find(m => m[0] === tm) || [tm, tm])[1];
    const bm = B_PLAYER_METRICS.some(m => m[0] === state.blMetric) ? state.blMetric : 'pts';
    state.blMetric = bm;
    const isPctM = ['p2p', 'p3p', 'ftp', 'efg', 'ts'].includes(bm);
    const blTeamList = [...new Set(players.map(p => p.team).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'));
    const blTf = state.blLeaderTeam && blTeamList.includes(state.blLeaderTeam) ? state.blLeaderTeam : 'all';
    const pRows = players.filter(p => (blTf === 'all' || p.team === blTf) && (p.m || 0) >= (isPctM ? 3 : 1)).map(p => ({ p, v: bPlayerMetricVal(p, bm) })).filter(x => x.v != null).sort((a, b) => b.v - a.v).slice(0, 15);
    const pLabel = (B_PLAYER_METRICS.find(m => m[0] === bm) || [bm, bm])[1];
    const shootTop = (k, label) => {
      const aKey = k === 'p2p' ? 'p2a' : k === 'p3p' ? 'p3a' : 'fta';
      const rows = players.filter(p => (p.m || 0) >= 3 && +p[aKey] >= 2).map(p => ({ p, v: bPlayerPct(p, k) })).filter(x => x.v != null).sort((a, b) => b.v - a.v).slice(0, 5);
      return `<div class="shoot-top"><p class="eyebrow">${label}</p>${rows.map(({ p, v }, i) => `<div class="leader-item"><span class="rk">${i + 1}</span><span class="nm"><span class="entity-link" ${playerKeyAttr('basketbol', PN.toFirstLast(p.name))} data-player-team="${esc(p.team || '')}">${esc(PN.toFirstLast(p.name))}</span> <small><span class="entity-link" ${teamKeyAttr('basketbol', p.team)}>${esc(p.team)}</span> · ${p.m} maç</small></span><span class="val">${pctOf(v, 1)}</span></div>`).join('') || '<p class="dim small">—</p>'}</div>`;
    };
    const clubs = (L.clubs || []).slice().sort((a, b) => String(a.team).localeCompare(String(b.team), 'tr'));
    const posByTeam = new Map(standings.map(s => [s['Takım'], s['Sıra']]));
    const clubCards = clubs.map(c => `<button type="button" class="club-card ${isBJK(c.team) ? 'bjk' : ''}" data-open-bclub="${esc(c.team)}">${crest(c.team, map)}<span class="cc-main"><b>${esc(c.team)}</b><small>${esc(c.city || '')}${c.coach ? ' · ' + esc(c.coach) : ''}</small></span><span class="cc-pos">${posByTeam.get(c.team) ? posByTeam.get(c.team) + '.' : ''}</span></button>`).join('');
    const searching = !!norm(sq('blig'));
    return `
      <div class="subtabs" role="tablist" aria-label="Basketbol ligleri">
        <button type="button" class="subtab ${key === 'el' ? 'active' : ''}" data-lig-b="el">EuroLeague</button>
        <button type="button" class="subtab ${key === 'bsl' ? 'active' : ''}" data-lig-b="bsl">Basketbol Süper Ligi</button>
        <button type="button" class="subtab" data-team-h2h-open="basketbol" style="margin-left:auto">⚔ Takım Karşılaştır</button>
      </div>
      <div class="section-title"><h2>${esc(L.title || ligLabel(key))}</h2><span class="hint">${esc(L.note || '')}${L.modified ? ' · güncelleme: ' + dayLabel(L.modified) : ''} · ${players.length} tekil oyuncu</span></div>
      <div class="sticky-search">${searchBox('blig', 'Kulüp, oyuncu, başantrenör veya şehir ara…')}</div>
      <div data-search-out="blig">${ligBSearchRegion()}</div>
      <div id="blig-rest" ${searching ? 'hidden' : ''}>
        <div class="card"><div class="card-head"><h3>Puan Durumu</h3>${key === 'el' && D.apiB && D.apiB.splits && D.apiB.splits.E ? `<div class="toggle-group" role="tablist" aria-label="Puan durumu görünümü"><button type="button" class="chip teal sm ${bSplit === 'all' ? 'active' : ''}" data-stand-split-b="all">Genel</button><button type="button" class="chip teal sm ${bSplit === 'home' ? 'active' : ''}" data-stand-split-b="home">İç Saha</button><button type="button" class="chip teal sm ${bSplit === 'away' ? 'active' : ''}" data-stand-split-b="away">Deplasman</button></div>` : ''}<span class="sub">${standings.length} takım · ${bSplit === 'all' ? (L.games != null ? L.games + ' tamamlanan maç' : '') : 'EuroLeague API'}</span></div>
          <div class="table-wrap"><table class="standings-tbl"><thead><tr><th>#</th><th>Takım</th><th>O</th><th>G</th><th>M</th><th>G %</th><th>Attığı</th><th>Yediği</th><th>Averaj</th>${standings[0] && standings[0]['Puan'] != null ? '<th>P</th>' : ''}</tr></thead><tbody>${stBody}</tbody></table></div>
        </div>

        ${key === 'bsl' ? bslUpcomingCard(L, map) : ''}

        <div class="grid grid-2" style="margin-top:16px; align-items:start">
          <div class="card">
            <div class="card-head"><h3>Takım Metrik Karşılaştırması</h3><span class="sub">${tRows.length} takım</span></div>
            <div class="select-row"><label for="b-team-metric">Metrik</label>
              <select id="b-team-metric" data-set="bTeamMetric">${B_TEAM_METRICS.map(([k, l]) => `<option value="${esc(k)}" ${k === tm ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
              <span class="small dim">${esc(tmLabel)}</span>
            </div>
            <div class="bar-list full">${tRows.map((x, i) => `<div class="bar-row ${isBJK(x.team) ? 'bjk' : ''}"><span class="bar-rank">${i + 1}</span><span class="nm">${crest(x.team, map, 'sm')}<span class="bar-name">${esc(x.team)}</span></span><span class="bar-track"><span class="bar-fill" style="width:${Math.max(2, Math.round(Math.abs(x.v) / tMax * 100))}%"></span></span><span class="val">${/%/.test(tm) ? pctOf(x.v, 1) : nf(x.v, 1)}</span></div>`).join('') || '<p class="dim small">Veri yok.</p>'}</div>
          </div>
          <div class="card">
            <div class="card-head"><h3>Takım İstatistik Tablosu</h3><span class="sub">maç başına ortalamalar · şut %</span></div>
            <div class="table-wrap"><table class="mini-table"><thead><tr>${tsCols.map(c => `<th>${esc(c === 'Takım' ? 'Takım' : c)}</th>`).join('')}</tr></thead><tbody>${tsBody}</tbody></table></div>
          </div>
        </div>

        <div class="section-title"><h2>Oyuncu Liderleri &amp; Şut Ustaları</h2><span class="hint">${players.length} tekil oyuncu · adlar Adı Soyadı biçiminde</span></div>
        <div class="grid grid-2" style="align-items:start">
          <div class="card">
            <div class="card-head"><h3>${esc(pLabel)} Sıralaması</h3><span class="sub">ilk 15 · asgari maç</span></div>
            <div class="select-row"><label for="b-metric">İstatistik</label>
              <select id="b-metric" data-set="blMetric">${B_PLAYER_METRICS.map(([k, l]) => `<option value="${k}" ${k === bm ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
              <select id="b-leader-team" data-set="blLeaderTeam" aria-label="Takım filtresi"><option value="all" ${blTf === 'all' ? 'selected' : ''}>Tüm Takımlar</option>${blTeamList.map(t => `<option value="${esc(t)}" ${t === blTf ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
            </div>
            <div class="leader-list">${pRows.map(({ p, v }, i) => `<div class="leader-item"><span class="rk">${i + 1}</span><span class="nm"><span class="entity-link" ${playerKeyAttr('basketbol', PN.toFirstLast(p.name))} data-player-team="${esc(p.team || '')}">${esc(PN.toFirstLast(p.name))}</span> <small><span class="entity-link" ${teamKeyAttr('basketbol', p.team)}>${esc(p.team)}</span> · ${p.m} maç</small></span><span class="val">${isPctM ? pctOf(v, 1) : nf(v, 2)}</span></div>`).join('') || '<p class="dim small">Oyuncu verisi yok.</p>'}</div>
          </div>
          <div class="card">
            <div class="card-head"><h3>Şut İsabeti Liderleri</h3><span class="sub">2 sayı · 3 sayı · serbest atış (en az 3 maç, 2 deneme)</span></div>
            <div class="shoot-top-wrap">${shootTop('p2p', '2 Sayı %')}${shootTop('p3p', '3 Sayı %')}${shootTop('ftp', 'Serbest Atış %')}</div>
          </div>
        </div>

        <div class="section-title"><h2>Tüm Oyuncu İstatistikleri</h2><span class="hint">${players.length} tekil oyuncu · maç başına ortalamalar · arama + sıralama</span></div>
        <div class="card squad-card">
          <div class="toolbar">${searchBox('blPlayers', 'Oyuncu veya takım ara…')}<span class="toolbar-hint small dim">Adı Soyadı · kopya ad satırları birleştirilmiştir</span></div>
          <div data-search-out="blPlayers">${blPlayersRegion()}</div>
        </div>

        <div class="section-title"><h2>Kulüp Künyeleri ve Kadrolar</h2><span class="hint">${clubs.length} kulüp · karta dokununca tam künye + kadro + oyuncu istatistikleri açılır</span></div>
        <div class="club-grid">${clubCards || '<p class="dim small">Kulüp bilgisi yok.</p>'}</div>
        ${key === 'el' && D.apiB && Array.isArray(D.apiB.teamAdvanced) && D.apiB.teamAdvanced.length ? `<div class="section-title"><h2>EuroLeague Gelişmiş Takım Verimliliği (Canlı API)</h2><span class="hint">eFG%, TS%, OR%, DR%, REB%, AST/TO, şut dağılımı</span></div><div class="card"><div class="table-wrap"><table class="mini-table"><thead><tr><th>Takım</th><th class="c">O</th><th class="c">eFG%</th><th class="c">TS%</th><th class="c">OR%</th><th class="c">DR%</th><th class="c">REB%</th><th class="c">AST/TO</th><th class="c">AST%</th><th class="c">TO%</th><th class="c">2S Oranı</th><th class="c">3S Oranı</th></tr></thead><tbody>${D.apiB.teamAdvanced.slice().sort((a, b) => (b.ts || 0) - (a.ts || 0)).map(r => `<tr class="${isBJK(r.team) ? 'bjk' : ''}"><td><span class="team-cell entity-link" ${teamKeyAttr('basketbol', r.team)}>${crest(r.team, map, 'sm')}<span class="nm">${esc(r.team)}</span></span></td><td class="c">${r.m ?? '—'}</td><td class="c"><b>${r.efg != null ? nf(r.efg, 1) + '%' : '—'}</b></td><td class="c"><b>${r.ts != null ? nf(r.ts, 1) + '%' : '—'}</b></td><td class="c">${r.orPct != null ? nf(r.orPct, 1) + '%' : '—'}</td><td class="c">${r.drPct != null ? nf(r.drPct, 1) + '%' : '—'}</td><td class="c">${r.rebPct != null ? nf(r.rebPct, 1) + '%' : '—'}</td><td class="c">${r.astTo != null ? nf(r.astTo, 2) : '—'}</td><td class="c">${r.astRatio != null ? nf(r.astRatio, 1) + '%' : '—'}</td><td class="c">${r.toRatio != null ? nf(r.toRatio, 1) + '%' : '—'}</td><td class="c">${r.p2Rate != null ? nf(r.p2Rate, 1) + '%' : '—'}</td><td class="c">${r.p3Rate != null ? nf(r.p3Rate, 1) + '%' : '—'}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
        ${dataCoverageCard('basketbol', key)}
      </div>`;
  }

  // ---------- CANLI & API ----------
  function toggleSort(cur, key, numeric = true) {
    if (cur.key === key) cur.dir = -cur.dir;
    else { cur.key = key; cur.dir = numeric ? -1 : 1; }
    return cur;
  }
  function hoursAgo(iso) {
    const d = toDate(iso); if (!d) return '—';
    const m = Math.max(0, Math.round((Date.now() - d.getTime()) / 60000));
    if (m < 60) return m + ' dk önce';
    const h = Math.round(m / 60);
    if (h < 48) return h + ' sa önce';
    return Math.round(h / 24) + ' gün önce';
  }
  function apiFFixtureRegion() {
    const A = D.apiF; if (!A) return '';
    const map = (D.widget && D.widget.logos) || {};
    const q = norm(sq('apiFFixture'));
    const filter = state.apiFFixtureFilter;
    const all = (A.teamFixtures || []).slice().sort((a, b) => (a.date < b.date ? -1 : 1));
    const counts = { all: all.length, FT: all.filter(f => f.status === 'FT').length, NS: all.filter(f => f.status === 'NS').length };
    const arr = all.filter(f => (filter === 'all' || f.status === filter) && (!q || norm([f.home.name, f.away.name, f.league && f.league.name, f.league && f.league.round, f.venue].join(' ')).includes(q)));
    const chip = (k, l) => `<button type="button" class="chip ${filter === k ? 'active' : ''}" data-apif-fx-filter="${k}">${l} <span class="dim">(${counts[k]})</span></button>`;
    const rows = arr.map(f => {
      const homeB = /besiktas/i.test(f.home.name);
      const riv = homeB ? f.away.name : f.home.name;
      const score = f.status === 'FT' ? `${f.hs ?? '—'}–${f.as ?? '—'}` : null;
      return `<div class="fixture-item ${f.status === 'NS' ? 'upcoming' : 'played'}">
        <div class="fx-date"><b>${dayLabel(f.date, false)}</b><span>${timeOnly(f.date) ? timeOnly(f.date) + ' KST' : '—'}</span></div>
        <div class="fx-main">
          <div class="fx-top"><span class="badge ${f.status === 'FT' ? 'ghost' : 'teal-b'} sm">${esc(f.status || '—')}</span><span class="fx-round">${esc((f.league && f.league.round) || '')}</span><span class="fx-ha">${homeB ? '🏠 Ev' : '✈️ Deplasman'}</span></div>
          <div class="fx-opp">${crest(riv, map, 'sm')}<b>${esc(f.home.name)} ${score ? `<span class="fx-score">${esc(score)}</span>` : '<span class="dim">vs</span>'} ${esc(f.away.name)}</b></div>
          <div class="fx-meta"><span>${esc((f.league && f.league.name) || '')}</span>${f.venue ? `<span>📍 ${esc(f.venue)}</span>` : ''}</div>
        </div>
      </div>`;
    }).join('');
    return `<p class="result-count small dim">${arr.length}${arr.length !== all.length ? ' / ' + all.length : ''} fikstür · ESPN takım takvimi</p>
      <div class="fixture-list">${rows || '<p class="dim small empty-msg">Bu filtrede fikstür yok.</p>'}</div>`;
  }

  function apiFPlayersRegion() {
    const A = D.apiF; if (!A) return '';
    const q = norm(sq('apiFPlayer'));
    const all = A.players || [];
    const lg = state.apiFLeague;
    const arr = all.filter(p => (lg === 'all' || p.lg === lg) && (!q || norm([p.name, p.team, p.pos].join(' ')).includes(q)));
    const sort = state.apiFPlayerSort;
    const valOf = p => { const v = p[sort.key]; return typeof v === 'number' ? v : -1; };
    arr.sort((a, b) => {
      if (sort.key === 'name') return String(a.name).localeCompare(String(b.name), 'tr') * sort.dir;
      if (sort.key === 'team') return String(a.team).localeCompare(String(b.team), 'tr') * sort.dir;
      if (sort.key === 'lg') return String(a.lg || '').localeCompare(String(b.lg || ''), 'tr') * sort.dir || String(a.name).localeCompare(String(b.name), 'tr');
      if (sort.key === 'pos') return String(a.pos || '').localeCompare(String(b.pos || '')) * sort.dir || String(a.name).localeCompare(String(b.name), 'tr');
      return (valOf(a) - valOf(b)) * sort.dir || String(a.name).localeCompare(String(b.name), 'tr');
    });
    const limit = state.apiFLimit || 100;
    const shown = arr.slice(0, limit);
    const th = (k, l) => `<th class="sortable ${sort.key === k ? 'active' : ''}" data-sort-apif="${k}" tabindex="0" role="button">${l}</th>`;
    const rows = shown.map((p, i) => `<tr>
        <td class="c">${i + 1}</td><td><b>${esc(p.name)}</b></td><td>${esc(p.team)}</td><td class="small">${esc(p.lg || '')}</td><td class="c">${esc(p.pos || '')}${p.no ? ' #' + esc(p.no) : ''}</td>
        <td class="c">${p.m ?? '—'}</td><td class="c">${p.fs ?? '—'}</td><td class="c"><b>${p.g ?? 0}</b></td><td class="c">${p.a ?? 0}</td><td class="c">${p.sh ?? 0}</td><td class="c">${p.sot ?? 0}</td>
        <td class="c">${p.yc ?? 0}</td><td class="c">${p.rc ?? 0}</td><td class="c">${p.fc ?? 0}</td><td class="c">${p.off ?? 0}</td><td class="c">${p.sv ?? 0}</td><td class="c">${p.ga ?? 0}</td>
      </tr>`).join('');
    return `<p class="result-count small dim">${arr.length}${arr.length !== all.length ? ' / ' + all.length : ''} oyuncu${arr.length > shown.length ? ` · ilk ${shown.length} gösteriliyor` : ''} · sütun başlığı sıralar</p>
      <div class="table-wrap"><table class="squad-table apif-table"><thead><tr><th class="c">#</th>${th('name', 'Oyuncu')}${th('team', 'Takım')}${th('lg', 'Lig')}${th('pos', 'Poz/No')}${th('m', 'Maç')}${th('fs', 'İlk 11')}${th('g', 'Gol')}${th('a', 'Asist')}${th('sh', 'Şut')}${th('sot', 'İsabetli')}${th('yc', 'Sarı')}${th('rc', 'Kırmızı')}${th('fc', 'Faul')}${th('off', 'Ofsayt')}${th('sv', 'Kurtarış')}${th('ga', 'Yenen')}</tr></thead><tbody>${rows}</tbody></table></div>
      ${arr.length > shown.length ? `<div class="center"><button type="button" class="btn ghost" data-more="apiFPlayers">Daha fazla göster (+200 · ${arr.length - shown.length} kaldı)</button></div>` : ''}
      ${!arr.length ? '<p class="dim small empty-msg">Aramanızla eşleşen oyuncu yok.</p>' : ''}`;
  }

  function apiBFixtureRegion() {
    const A = D.apiB; if (!A) return '';
    const map = (D.widget && D.widget.logosB) || {};
    const q = norm(sq('apiBFixture'));
    const filter = state.apiBFixtureFilter;
    const all = (A.teamFixtures || []).slice().sort((a, b) => (a.date < b.date ? -1 : 1));
    const counts = { all: all.length, FT: all.filter(f => f.status === 'FT').length, NS: all.filter(f => f.status === 'NS').length };
    const arr = all.filter(f => (filter === 'all' || f.status === filter) && (!q || norm([f.home.name, f.away.name, f.league && f.league.name, f.league && f.league.round, f.venue].join(' ')).includes(q)));
    const chip = (k, l) => `<button type="button" class="chip teal ${filter === k ? 'active' : ''}" data-apib-fx-filter="${k}">${l} <span class="dim">(${counts[k]})</span></button>`;
    const rows = arr.map(f => {
      const homeB = /besiktas/i.test(f.home.name);
      const riv = homeB ? f.away.name : f.home.name;
      const score = f.status === 'FT' ? `${f.hs ?? '—'}–${f.as ?? '—'}` : null;
      return `<div class="fixture-item ${f.status === 'NS' ? 'upcoming' : 'played'}">
        <div class="fx-date"><b>${dayLabel(f.date, false)}</b><span>${timeOnly(f.date) ? timeOnly(f.date) + ' KST' : '—'}</span></div>
        <div class="fx-main">
          <div class="fx-top"><span class="badge ${f.status === 'FT' ? 'ghost' : 'teal-b'} sm">${esc(f.status || '—')}</span><span class="fx-round">${esc((f.league && f.league.round) || '')}</span><span class="fx-ha">${homeB ? '🏠 Ev' : '✈️ Deplasman'}</span></div>
          <div class="fx-opp">${crest(riv, map, 'sm')}<b>${esc(homeB ? 'Beşiktaş' : f.home.name)} ${score ? `<span class="fx-score">${esc(score)}</span>` : '<span class="dim">vs</span>'} ${esc(homeB ? f.away.name : 'Beşiktaş')}</b></div>
          <div class="fx-meta"><span>${esc((f.league && f.league.name) || '')}</span>${f.venue ? `<span>📍 ${esc(f.venue)}</span>` : ''}</div>
        </div>
      </div>`;
    }).join('');
    return `<p class="result-count small dim">${arr.length}${arr.length !== all.length ? ' / ' + all.length : ''} fikstür · EuroLeague takım takvimi</p>
      <div class="fixture-list">${rows || '<p class="dim small empty-msg">Bu filtrede fikstür yok.</p>'}</div>`;
  }

  const API_B_TEAM_LABELS = [
    ['pts', 'Sayı ort.'], ['p2m', '2 sayı isabet'], ['p2a', '2 sayı deneme'], ['p3m', '3 sayı isabet'], ['p3a', '3 sayı deneme'],
    ['ftm', 'Serbest atış isabet'], ['fta', 'Serbest atış deneme'], ['reb', 'Ribaund'], ['or', 'Hücum ribaund'], ['dr', 'Savunma ribaund'],
    ['ast', 'Asist'], ['stl', 'Top çalma'], ['to', 'Top kaybı'], ['blk', 'Blok'], ['pf', 'Faul'], ['fd', 'Kazanılan faul'], ['pir', 'PIR'],
  ];
  function apiBTeamBarsHtml() {
    const A = D.apiB; if (!A) return '';
    const k = API_B_TEAM_LABELS.some(x => x[0] === state.apiBTeamMetric) ? state.apiBTeamMetric : 'pts';
    state.apiBTeamMetric = k;
    const rows = (A.teamStats || []).map(t => ({ team: t.team, code: t.code, v: t[k], m: t.m })).filter(x => typeof x.v === 'number').sort((a, b) => b.v - a.v);
    const max = rows.reduce((m, x) => Math.max(m, Math.abs(x.v)), 0) || 1;
    return `<div class="bar-list full">${rows.map((x, i) => `<div class="bar-row ${/besiktas/i.test(x.team) ? 'bjk' : ''}"><span class="bar-rank">${i + 1}</span><span class="nm"><span class="bar-name">${esc(x.team)} <small class="dim">${esc(x.code || '')}</small></span></span><span class="bar-track"><span class="bar-fill" style="width:${Math.max(2, Math.round(Math.abs(x.v) / max * 100))}%"></span></span><span class="val">${Number.isInteger(x.v) ? int(x.v) : nf(x.v, 1)}</span></div>`).join('')}</div>`;
  }

  function apiBPlayersRegion() {
    const A = D.apiB; if (!A) return '';
    const q = norm(sq('apiBPlayer'));
    const all = A.players || [];
    const arr = all.filter(p => !q || norm([p.name, p.team].join(' ')).includes(q));
    const sort = state.apiBPlayerSort;
    const valOf = p => { if (sort.key === 'p2p') return p.p2a ? p.p2m / p.p2a : -1; if (sort.key === 'p3p') return p.p3a ? p.p3m / p.p3a : -1; if (sort.key === 'ftp') return p.fta ? p.ftm / p.fta : -1; const v = p[sort.key]; return typeof v === 'number' ? v : -1; };
    arr.sort((a, b) => {
      if (sort.key === 'name') return String(a.name).localeCompare(String(b.name), 'tr') * sort.dir;
      if (sort.key === 'team') return String(a.team).localeCompare(String(b.team), 'tr') * sort.dir;
      return (valOf(a) - valOf(b)) * sort.dir || String(a.name).localeCompare(String(b.name), 'tr');
    });
    const limit = state.apiBLimit || 100;
    const shown = arr.slice(0, limit);
    const th = (k, l) => `<th class="sortable ${sort.key === k ? 'active' : ''}" data-sort-apib="${k}" tabindex="0" role="button">${l}</th>`;
    const rows = shown.map((p, i) => `<tr>
        <td class="c">${i + 1}</td><td><b>${esc(PN.toFirstLast(p.name))}</b></td><td>${esc(p.team)}</td>
        <td class="c">${p.m ?? '—'}</td><td class="c">${p.gs ?? '—'}</td><td class="c">${nf(p.min, 1)}</td><td class="c"><b>${nf(p.pts, 1)}</b></td><td class="c">${nf(p.reb, 1)}</td><td class="c">${nf(p.ast, 1)}</td>
        <td class="c">${nf(p.stl, 1)}</td><td class="c">${nf(p.blk, 1)}</td><td class="c">${nf(p.to, 1)}</td><td class="c"><b>${nf(p.pir, 1)}</b></td>
        <td class="c">${p.p2a ? pctOf(p.p2m / p.p2a, 1) : '—'}</td><td class="c">${p.p3a ? pctOf(p.p3m / p.p3a, 1) : '—'}</td><td class="c">${p.fta ? pctOf(p.ftm / p.fta, 1) : '—'}</td>
      </tr>`).join('');
    return `<p class="result-count small dim">${arr.length}${arr.length !== all.length ? ' / ' + all.length : ''} oyuncu${arr.length > shown.length ? ` · ilk ${shown.length} gösteriliyor` : ''} · sütun başlığı sıralar</p>
      <div class="table-wrap"><table class="squad-table"><thead><tr><th class="c">#</th>${th('name', 'Oyuncu')}${th('team', 'Takım')}${th('m', 'Maç')}${th('gs', 'İlk 5')}${th('min', 'Dakika')}${th('pts', 'Sayı')}${th('reb', 'Ribaund')}${th('ast', 'Asist')}${th('stl', 'Top Çalma')}${th('blk', 'Blok')}${th('to', 'Top Kaybı')}${th('pir', 'PIR')}${th('p2p', '2S %')}${th('p3p', '3S %')}${th('ftp', 'SA %')}</tr></thead><tbody>${rows}</tbody></table></div>
      ${arr.length > shown.length ? `<div class="center"><button type="button" class="btn ghost" data-more="apiBPlayers">Daha fazla göster (+200 · ${arr.length - shown.length} kaldı)</button></div>` : ''}
      ${!arr.length ? '<p class="dim small empty-msg">Aramanızla eşleşen oyuncu yok.</p>' : ''}`;
  }

  function renderCanli() {
    const A = D.apiF, AB = D.apiB, idx = D.index;
    const parts = [];
    parts.push(`<div class="section-title"><h2>Canlı &amp; API</h2><span class="hint">ESPN futbol &amp; EuroLeague basketbol açık verileri · index: ${esc(dayTimeLabel(idx && idx.updated))}</span></div>`);
    parts.push(`<div class="card refresh-bar">
        <div class="refresh-info"><span class="eyebrow">Veri tazeliği</span><p class="small muted">Sunucudaki JSON dosyaları GitHub Actions ile düzenli tazelenir. <b>Canlı Yenile</b>, yayındaki en güncel dosyaları tarayıcı önbelleğini atlayarak yeniden okur.</p>
          <p class="small dim" id="refresh-info">${state.refreshedAt ? 'Bu sayfa son yenileme: ' + dayTimeLabel(new Date(state.refreshedAt).toISOString()) : 'Bu oturumda henüz elle yenilenmedi.'}</p></div>
        <button type="button" class="btn gold" data-action="refresh"><span aria-hidden="true">↻</span> Canlı Yenile</button>
      </div>`);
    const fixtureCountsF = (A && A.leagues ? A.leagues.map(l => `${l.name} (${(l.fixtures || []).length})`).join(' · ') : '—');
    const fixtureCountsB = (AB && AB.leagues ? AB.leagues.map(l => `${l.name} (${(l.fixtures || []).length})`).join(' · ') : '—');
    parts.push(`<div class="fresh-grid">
      <article class="card fresh-card gold">
        <div class="fresh-head"><span class="sport-emblem sm" aria-hidden="true">⚽</span><div><h3>ESPN · Futbol</h3><span class="sub">kaynak: ${esc((A && A.source) || 'ESPN')}</span></div><span class="fresh-dot ${A && !A.error ? 'ok' : 'err'}" title="durum"></span></div>
        <div class="fresh-stats">
          <div><b>${A ? (A.teamFixtures || []).length : '—'}</b><span>takım fikstürü</span></div>
          <div><b>${A ? (A.players || []).length.toLocaleString('tr-TR') : '—'}</b><span>oyuncu istatistiği</span></div>
          <div><b>${A ? (A.leagues || []).length : '—'}</b><span>lig fikstürü</span></div>
        </div>
        <p class="small dim">Son kontrol: ${A ? esc(dayTimeLabel(A.checked)) + ' · ' + hoursAgo(A.checked) : '—'}</p>
        <p class="small dim tight">${esc(fixtureCountsF)}</p>
      </article>
      <article class="card fresh-card teal">
        <div class="fresh-head"><span class="sport-emblem sm" aria-hidden="true">🏀</span><div><h3>EuroLeague · Basketbol</h3><span class="sub">kaynak: ${esc((AB && AB.source) || 'EuroLeague')}</span></div><span class="fresh-dot ${AB && !AB.error ? 'ok' : 'err'}" title="durum"></span></div>
        <div class="fresh-stats">
          <div><b>${AB ? (AB.teamFixtures || []).length : '—'}</b><span>takım fikstürü</span></div>
          <div><b>${AB ? (AB.players || []).length : '—'}</b><span>oyuncu istatistiği</span></div>
          <div><b>${AB ? (AB.teamStats || []).length : '—'}</b><span>takım istatistiği</span></div>
        </div>
        <p class="small dim">Son kontrol: ${AB ? esc(dayTimeLabel(AB.checked)) + ' · ' + hoursAgo(AB.checked) : '—'}</p>
        <p class="small dim tight">${esc(fixtureCountsB)}</p>
      </article>
      <article class="card fresh-card">
        <div class="fresh-head"><span class="sport-emblem sm" aria-hidden="true">◈</span><div><h3>Senkronizasyon</h3><span class="sub">index.json</span></div><span class="fresh-dot ${idx && !(idx.errors || []).length ? 'ok' : 'warn'}"></span></div>
        <div class="fresh-stats">
          <div><b>${idx ? (idx.sources || []).length + (idx.leagues || []).length : '—'}</b><span>Excel kaynağı</span></div>
          <div><b>${idx ? (idx.errors || []).length : '—'}</b><span>hata kaydı</span></div>
          <div><b>${idx && idx.api && idx.api.keySet ? 'Açık' : 'Ücretsiz'}</b><span>API modu</span></div>
        </div>
        <p class="small dim">Son yazma: ${idx ? esc(dayTimeLabel(idx.updated)) : '—'} · ${hoursAgo(idx && idx.updated)}</p>
        <p class="small dim tight">${idx && idx.errors && idx.errors.length ? esc(idx.errors.map(e => e.error || String(e)).join(' · ')) : 'Tüm kaynaklar sağlıklı görünüyor.'}</p>
      </article>
    </div>`);
    parts.push(`<div class="card note-card"><div class="note-ico" aria-hidden="true">ⓘ</div><div><b>Bilinen sınırlama · TBF Cloudflare koruması</b><p class="small muted">Türkiye Basketbol Federasyonu (TBF) sitesindeki Cloudflare koruması nedeniyle Beşiktaş dışındaki BSL maçlarının kutu skorları otomatik çekilemiyor. Beşiktaş'ın BSL maç kutu skorları Drive Excel sezon dosyasından gelir; bu sekmedeki EuroLeague kutu skorları ise resmî açık EuroLeague servisinden beslenir.</p></div></div>`);

    // ESPN fikstür
    parts.push(sectionTitle('ESPN · Beşiktaş Takım Fikstürü', `${A ? (A.teamFixtures || []).length : 0} kayıt · tüm sezon`));
    parts.push(`<div class="card">
      <div class="toolbar toolbar-split"><div class="chips"><button type="button" class="chip ${state.apiFFixtureFilter === 'all' ? 'active' : ''}" data-apif-fx-filter="all">Tümü</button><button type="button" class="chip ${state.apiFFixtureFilter === 'FT' ? 'active' : ''}" data-apif-fx-filter="FT">Oynanan</button><button type="button" class="chip ${state.apiFFixtureFilter === 'NS' ? 'active' : ''}" data-apif-fx-filter="NS">Yaklaşan</button></div>${searchBox('apiFFixture', 'Rakip, lig veya stadyum ara…')}</div>
      <div data-search-out="apiFFixture">${apiFFixtureRegion()}</div></div>`);

    // ESPN oyuncular
    parts.push(sectionTitle('ESPN · Oyuncu İstatistikleri', `${A ? (A.players || []).length.toLocaleString('tr-TR') : 0} oyuncu · Süper Lig &amp; UEFA Avrupa Ligi`));
    parts.push(`<div class="card">
      <div class="toolbar toolbar-split">${searchBox('apiFPlayer', 'Oyuncu veya takım ara…')}<div class="select-row tight"><label for="apif-league">Lig</label><select id="apif-league" data-set="apiFLeague"><option value="all" ${state.apiFLeague === 'all' ? 'selected' : ''}>Tümü</option>${[...new Set((A && A.players ? A.players.map(p => p.lg) : []).filter(Boolean))].map(l => `<option value="${esc(l)}" ${state.apiFLeague === l ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div></div>
      <div data-search-out="apiFPlayer">${apiFPlayersRegion()}</div></div>`);

    // EuroLeague fikstür
    parts.push(sectionTitle('EuroLeague · Beşiktaş Takım Fikstürü', `${AB ? (AB.teamFixtures || []).length : 0} kayıt`));
    parts.push(`<div class="card">
      <div class="toolbar toolbar-split"><div class="chips"><button type="button" class="chip teal ${state.apiBFixtureFilter === 'all' ? 'active' : ''}" data-apib-fx-filter="all">Tümü</button><button type="button" class="chip teal ${state.apiBFixtureFilter === 'FT' ? 'active' : ''}" data-apib-fx-filter="FT">Oynanan</button><button type="button" class="chip teal ${state.apiBFixtureFilter === 'NS' ? 'active' : ''}" data-apib-fx-filter="NS">Yaklaşan</button></div>${searchBox('apiBFixture', 'Rakip, tur veya salon ara…')}</div>
      <div data-search-out="apiBFixture">${apiBFixtureRegion()}</div></div>`);

    // EuroLeague takım istatistikleri
    parts.push(sectionTitle('EuroLeague · Takım İstatistikleri', `${AB ? (AB.teamStats || []).length : 0} takım · maç başına ortalamalar`));
    parts.push(`<div class="card">
      <div class="select-row"><label for="apib-team-metric">Metrik</label><select id="apib-team-metric" data-set="apiBTeamMetric">${API_B_TEAM_LABELS.map(([k, l]) => `<option value="${k}" ${k === state.apiBTeamMetric ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select><span class="small dim">tüm takımlar sıralı</span></div>
      <div id="apib-team-bars">${apiBTeamBarsHtml()}</div></div>`);

    // EuroLeague oyuncular
    parts.push(sectionTitle('EuroLeague · Oyuncu İstatistikleri', `${AB ? (AB.players || []).length : 0} oyuncu · maç başına ortalamalar`));
    parts.push(`<div class="card">
      <div class="toolbar">${searchBox('apiBPlayer', 'Oyuncu veya takım ara…')}<span class="toolbar-hint small dim">Adlar Adı Soyadı · kaynak EuroLeague</span></div>
      <div data-search-out="apiBPlayer">${apiBPlayersRegion()}</div></div>`);

    parts.push(syncStatusCard({ liveLink: true }));
    return parts.join('');
  }



  // ---------- PRO ÖZELLİKLER (v2.4): Maç Günü Hero · Otomatik İçgörüler · Sezon Trend · H2H · Ctrl+K ----------
  function matchDayHeroCard() {
    const w = D.widget;
    if (!w) return '';
    const cands = [];
    const now = Date.now() - 2 * 3600e3;
    for (const sp of ['futbol', 'basketbol']) {
      for (const nx of ((w[sp] && w[sp].next) || [])) {
        const dt = toDate(nx.date);
        if (!dt) continue;
        cands.push({ sp, nx, ts: dt.getTime() });
      }
    }
    const upcoming = cands.filter(c => c.ts >= now).sort((a, b) => a.ts - b.ts);
    const pick = upcoming[0] || cands.sort((a, b) => b.ts - a.ts)[0];
    if (!pick) return '';
    const { sp, nx } = pick;
    const isB = sp === 'basketbol';
    const bjkUrl = findLogoAny(sp, BJK);
    const oppUrl = findLogoAny(sp, nx.rival);
    const homeTeam = nx.home === false ? nx.rival : BJK;
    const awayTeam = nx.home === false ? BJK : nx.rival;
    const homeLogo = nx.home === false ? oppUrl : bjkUrl;
    const awayLogo = nx.home === false ? bjkUrl : oppUrl;
    const league = nx.league || (isB ? 'EuroLeague' : 'Süper Lig');

    return `<section class="matchday-hero" aria-label="Sıradaki maç günü">
      <div class="md-team">
        <div class="md-logo entity-link" ${teamKeyAttr(sp, homeTeam)} title="${esc(homeTeam)} künyesi">${homeLogo ? `<img src="${esc(homeLogo)}" alt="${esc(homeTeam)}" onerror="this.remove()">` : `<span>${esc(initialsOf(homeTeam))}</span>`}</div>
        <b class="entity-link" ${teamKeyAttr(sp, homeTeam)}>${esc(homeTeam)}</b>
        <span class="md-side-tag">Ev Sahibi</span>
      </div>
      <div class="md-center">
        <span class="md-kicker">${isB ? '🏀' : '⚽'} Maç Günü</span>
        <span class="tour-pill">${tourLogo(league, 'md')}<span>${esc(league)}${nx.round ? ' · ' + esc(nx.round) : ''}</span></span>
        <div class="countdown" data-deadline="${esc(nx.date || '')}">${countdownInner(nx.date)}</div>
        <div class="md-when">${esc(dayTimeLabel(nx.date))}</div>
        ${nx.venue ? `<div class="md-venue">${esc(nx.venue)}</div>` : ''}
        <div class="md-actions">
          <button type="button" class="q-pill" data-team-h2h-open="${sp}" data-team-h2h-rival="${esc(nx.rival)}">⚔ BJK vs. Rakip</button>
          <button type="button" class="q-pill" ${teamKeyAttr(sp, nx.rival)}>Rakip Künyesi →</button>
          <button type="button" class="q-pill teal" data-h2h-open="${sp}">Oyuncu Kıyasla</button>
          <button type="button" class="q-pill" data-briefing-open="${sp}" data-briefing-rival="${esc(nx.rival)}">📋 Maç Öncesi Brifing</button>
        </div>
      </div>
      <div class="md-team">
        <div class="md-logo entity-link" ${teamKeyAttr(sp, awayTeam)} title="${esc(awayTeam)} künyesi">${awayLogo ? `<img src="${esc(awayLogo)}" alt="${esc(awayTeam)}" onerror="this.remove()">` : `<span>${esc(initialsOf(awayTeam))}</span>`}</div>
        <b class="entity-link" ${teamKeyAttr(sp, awayTeam)}>${esc(awayTeam)}</b>
        <span class="md-side-tag">Deplasman</span>
      </div>
    </section>`;
  }

  function autoInsightsStrip() {
    const F = D.futbol;
    const B = D.basketbol;
    const cards = [];

    if (F && F.details && Array.isArray(F.matches)) {
      const mDates = F.matches.slice().sort((a, b) => (a.date < b.date ? -1 : 1)).map(m => m.date);
      const pRatings = new Map();
      for (const dt of mDates) {
        const det = F.details[dt];
        if (!det || !Array.isArray(det.players)) continue;
        for (const dp of det.players) {
          const rv = dp.s && dp.s['Maç puanı (kaynağa göre)'];
          if (rv == null || rv === '' || !Number.isFinite(+rv)) continue;
          const k = norm(dp.name);
          if (!pRatings.has(k)) pRatings.set(k, { name: dp.name, arr: [] });
          pRatings.get(k).arr.push(+rv);
        }
      }
      const top3 = [...pRatings.values()]
        .filter(x => x.arr.length >= 3)
        .map(x => { const s = x.arr.slice(-5); return { name: x.name, avg: s.reduce((a, b) => a + b, 0) / s.length }; })
        .sort((a, b) => b.avg - a.avg)
        .slice(0, 3);
      if (top3.length) {
        cards.push(`<article class="insight-card">
          <span class="ins-label">En Formda 3 (Son 5 Maç)</span>
          <div class="ins-mini-list">${top3.map(x => `<div class="ins-mini-item"><span class="entity-link" ${playerKeyAttr('futbol', x.name)}>${esc(x.name)}</span><b>${nf(x.avg, 2)}</b></div>`).join('')}</div>
        </article>`);
      }
    }

    if (F && Array.isArray(F.matches) && F.matches.length) {
      const isHome = m => norm(m.Saha).startsWith('ic') || /\b(ev|home)\b/.test(norm(m.Saha));
      const sum = arr => {
        const g = arr.filter(m => m.Sonuç === 'G').length;
        const b = arr.filter(m => m.Sonuç === 'B').length;
        const l = arr.filter(m => m.Sonuç === 'M').length;
        const pts = g * 3 + b;
        return { n: arr.length, g, b, l, ppm: arr.length ? pts / arr.length : 0 };
      };
      const h = sum(F.matches.filter(isHome));
      const a = sum(F.matches.filter(m => !isHome(m)));
      cards.push(`<article class="insight-card">
        <span class="ins-label">İç Saha vs Deplasman</span>
        <div class="ins-mini-list">
          <div class="ins-mini-item"><span>Ev (${h.g}G-${h.b}B-${h.l}M)</span><b>${nf(h.ppm, 2)} p/m</b></div>
          <div class="ins-mini-item"><span>Dep (${a.g}G-${a.b}B-${a.l}M)</span><b>${nf(a.ppm, 2)} p/m</b></div>
        </div>
        <span class="ins-sub">Futbol sezon geneli puan ortalaması</span>
      </article>`);
    }

    if (B && Array.isArray(REFS.bPlayers) && REFS.bPlayers.length) {
      const topPir = REFS.bPlayers.slice().sort((a, b) => (b._stats.avgPir || 0) - (a._stats.avgPir || 0))[0];
      const topPts = REFS.bPlayers.slice().sort((a, b) => (b._stats.avgPts || 0) - (a._stats.avgPts || 0))[0];
      cards.push(`<article class="insight-card teal">
        <span class="ins-label">Basketbol Liderleri</span>
        <div class="ins-mini-list">
          ${topPir ? `<div class="ins-mini-item"><span class="entity-link" ${playerKeyAttr('basketbol', topPir.name)}>${esc(PN.toFirstLast(topPir.name))}</span><b>${nf(topPir._stats.avgPir, 1)} PIR</b></div>` : ''}
          ${topPts ? `<div class="ins-mini-item"><span class="entity-link" ${playerKeyAttr('basketbol', topPts.name)}>${esc(PN.toFirstLast(topPts.name))}</span><b>${nf(topPts._stats.avgPts, 1)} sayı</b></div>` : ''}
        </div>
        <span class="ins-sub">Maç başına ortalama · tıklayıp künyeyi açın</span>
      </article>`);
    }

    if (F && Array.isArray(F.matches) && F.matches.length) {
      const sorted = F.matches.slice().sort((a, b) => (a.date < b.date ? -1 : 1));
      let unbeaten = 0;
      for (let i = sorted.length - 1; i >= 0; i--) {
        if (sorted[i].Sonuç === 'G' || sorted[i].Sonuç === 'B') unbeaten++;
        else break;
      }
      const best = sorted.slice().sort((a, b) => ((+b.Atılan - +b.Yenilen) - (+a.Atılan - +a.Yenilen)) || (+b.Atılan - +a.Atılan))[0];
      cards.push(`<article class="insight-card teal">
        <span class="ins-label">Seri &amp; Sezon Rekoru</span>
        <div class="ins-value">${unbeaten} maç yenilmezlik</div>
        ${best ? `<span class="ins-sub entity-link" data-jump-match="futbol:${esc(best.date)}">En farklı galibiyet: <b>${esc(best.Atılan)}–${esc(best.Yenilen)}</b> vs ${esc(best.Rakip)}</span>` : ''}
      </article>`);
    }

    if (!cards.length) return '';
    return `<div class="section-title"><h2>Otomatik İçgörüler</h2><span class="hint">gerçek sezon verilerinden anlık hesaplandı</span></div>
      <div class="insights-grid">${cards.join('')}</div>`;
  }

  function seasonTrendCard() {
    const sp = state.sTrendSport || 'futbol';
    const isB = sp === 'basketbol';
    const srcM = isB ? ((D.basketbol && D.basketbol.matches) || []) : ((D.futbol && D.futbol.matches) || []);
    if (srcM.length < 2) return '';
    const sorted = srcM.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : ((+a.No || +a.no || 0) - (+b.No || +b.no || 0))));
    let cum = 0;
    const pts = sorted.map((m, idx) => {
      if (!isB) {
        const p = m.Sonuç === 'G' ? 3 : m.Sonuç === 'B' ? 1 : 0;
        cum += p;
        return { i: idx, val: cum, label: `${m.Atılan}–${m.Yenilen}`, res: m.Sonuç, opp: m.Rakip, date: m.date, key: m.date, unit: 'puan' };
      }
      const diff = (+m.pts || 0) - (+m.opp || 0);
      return { i: idx, val: diff, label: `${m.pts}–${m.opp}`, res: m.res, opp: m.rival, date: m.date, key: String(m.no), unit: 'fark' };
    });

    const W = 820, H = 190, pl = 38, pr = 16, pt = 18, pb = 28;
    const vals = pts.map(p => p.val);
    const minV = Math.min(isB ? -20 : 0, ...vals);
    const maxV = Math.max(isB ? 20 : 10, ...vals);
    const span = maxV - minV || 1;
    const xOf = i => pl + (i / (pts.length - 1)) * (W - pl - pr);
    const yOf = v => pt + (1 - (v - minV) / span) * (H - pt - pb);
    const lineD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(p.val).toFixed(1)}`).join(' ');
    const baseY = yOf(isB ? 0 : minV).toFixed(1);
    const areaD = `${lineD} L${xOf(pts.length - 1).toFixed(1)},${baseY} L${xOf(0).toFixed(1)},${baseY} Z`;
    const color = isB ? '#3A9D9D' : '#D9BA6A';

    const circles = pts.map((p, i) => {
      const c = p.res === 'G' ? '#6EE7C8' : p.res === 'M' ? '#F39E92' : '#D9BA6A';
      return `<circle class="strend-pt" cx="${xOf(i).toFixed(1)}" cy="${yOf(p.val).toFixed(1)}" r="4" fill="${c}" stroke="#0D0E10" stroke-width="1.3" data-jump-match="${esc(sp + ':' + p.key)}"><title>${esc(dayLabel(p.date, true))} · ${esc(p.opp)} (${esc(p.label)} ${esc(p.res)}) · ${p.val > 0 && isB ? '+' : ''}${p.val} ${p.unit}</title></circle>`;
    }).join('');

    return `<section class="card strend-card" aria-label="Sezon trend grafiği">
      <div class="card-head">
        <h3>Sezon Trend Grafiği · ${isB ? 'Basketbol Skor Farkı' : 'Futbol Kümülatif Puan'}</h3>
        <div class="toggle-group" role="group" aria-label="Trend spor seçimi">
          <button type="button" class="chip sm ${!isB ? 'active' : ''}" data-strend-sport="futbol">Futbol</button>
          <button type="button" class="chip teal sm ${isB ? 'active' : ''}" data-strend-sport="basketbol">Basketbol</button>
        </div>
      </div>
      <div class="strend-svg-wrap">
        <svg class="strend-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Sezon performans grafiği">
          <defs><linearGradient id="strendFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${color}" stop-opacity=".28"/><stop offset="100%" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>
          <line x1="${pl}" y1="${baseY}" x2="${W - pr}" y2="${baseY}" stroke="rgba(234,228,215,.18)" stroke-dasharray="4 4"/>
          <text x="${pl - 6}" y="${yOf(maxV) + 4}" text-anchor="end" font-size="10" fill="rgba(222,214,198,.6)">${maxV}</text>
          <text x="${pl - 6}" y="${Number(baseY) + 4}" text-anchor="end" font-size="10" fill="rgba(222,214,198,.6)">${isB ? 0 : minV}</text>
          <path d="${areaD}" fill="url(#strendFill)"/>
          <path d="${lineD}" fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
          ${circles}
          <text x="${pl}" y="${H - 8}" font-size="10" fill="rgba(222,214,198,.55)">${esc(dayLabel(pts[0].date, false))}</text>
          <text x="${W - pr}" y="${H - 8}" text-anchor="end" font-size="10" fill="rgba(222,214,198,.55)">${esc(dayLabel(pts[pts.length - 1].date, false))}</text>
        </svg>
      </div>
      <span class="small dim">Noktaların üzerine gelerek maç özetini görün; tıklayarak maç detayına atlayın.</span>
    </section>`;
  }

  // ---------- İKİLİ OYUNCU KARŞILAŞTIRMA (H2H) ----------
  function h2hPlayerList(sport) {
    if (sport === 'basketbol') {
      return (REFS.bPlayers || []).map(p => ({ name: PN.toFirstLast(p.name), photo: p.photo || '', p })).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
    }
    return (REFS.fPlayers || []).map(p => ({ name: p.name, photo: p.photo || '', p })).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  }
  function h2hMetrics(sport, entry, mode = 'avg') {
    if (!entry) return [];
    const p = entry.p;
    const PA = window.ProAnaliz;
    if (sport === 'basketbol') {
      const s = p._stats || {};
      const pts = (p.games || []).map(g => +g['Sayı']).filter(v => Number.isFinite(v));
      const agg = PA ? PA.aggregateBasketPlayers(D).find(x => norm(x.name) === norm(entry.name)) : null;
      const totMin = agg ? agg.min : 0;
      const gCnt = (agg ? agg.m : (s.m || s.games || 0)) || 0;
      if (mode === 'rate' && PA && totMin > 0 && agg) {
        return [
          { k: 'Sayı / 40 dk', l: PA.per40(agg.pts, totMin) || 0, fmt: v => nf(v, 1) },
          { k: 'Ribaund / 40 dk', l: PA.per40(agg.reb, totMin) || 0, fmt: v => nf(v, 1) },
          { k: 'Asist / 40 dk', l: PA.per40(agg.ast, totMin) || 0, fmt: v => nf(v, 1) },
          { k: 'PIR / 40 dk', l: PA.per40(agg.pir, totMin) || 0, fmt: v => nf(v, 1) },
          { k: 'TS %', l: agg.ts || 0, fmt: v => v ? nf(v, 1) + '%' : '—' },
          { k: 'Toplam Dakika', l: totMin, fmt: v => int(v) + "'" },
        ];
      }
      if (mode === 'total' && agg) {
        return [
          { k: 'Oynanan Maç', l: gCnt, fmt: v => int(v) },
          { k: 'Toplam Sayı', l: agg.pts, fmt: v => int(v) },
          { k: 'Toplam Ribaund', l: agg.reb, fmt: v => int(v) },
          { k: 'Toplam Asist', l: agg.ast, fmt: v => int(v) },
          { k: 'Toplam PIR', l: agg.pir, fmt: v => int(v) },
          { k: 'Toplam Dakika', l: totMin, fmt: v => int(v) + "'" },
        ];
      }
      return [
        { k: 'Oynanan Maç', l: s.m || s.games || 0, fmt: v => int(v) },
        { k: 'Sayı Ort.', l: s.avgPts || 0, fmt: v => nf(v, 1) },
        { k: 'Ribaund Ort.', l: s.avgReb || 0, fmt: v => nf(v, 1) },
        { k: 'Asist Ort.', l: s.avgAst || 0, fmt: v => nf(v, 1) },
        { k: 'PIR Ort.', l: s.avgPir || 0, fmt: v => nf(v, 1) },
        { k: 'En Yüksek Sayı', l: pts.length ? Math.max(...pts) : 0, fmt: v => int(v) },
      ];
    }
    const c = (p.comp && p.comp.all) || {};
    const dk = +c.dk || 0;
    const aggF = PA ? PA.aggregateFootballPlayers(D).find(x => norm(x.name) === norm(entry.name)) : null;
    if (mode === 'rate' && PA && dk > 0) {
      return [
        { k: 'Gol / 90 dk', l: PA.per90(c.g || 0, dk) || 0, fmt: v => nf(v, 2) },
        { k: 'Asist / 90 dk', l: PA.per90(c.a || 0, dk) || 0, fmt: v => nf(v, 2) },
        { k: 'xG / 90 dk', l: aggF ? (PA.per90(aggF.xg, aggF.min) || 0) : 0, fmt: v => nf(v, 2) },
        { k: 'Pas İsabeti %', l: (aggF && aggF.passPct) || 0, fmt: v => v ? nf(v, 1) + '%' : '—' },
        { k: 'Ort. Puan', l: c.ort || 0, fmt: v => v ? nf(v, 2) : '—' },
        { k: 'Dakika', l: dk, fmt: v => int(v) + "'" },
      ];
    }
    if (mode === 'total') {
      return [
        { k: 'Oynanan Maç', l: c.m || 0, fmt: v => int(v) },
        { k: 'Dakika', l: dk, fmt: v => int(v) + "'" },
        { k: 'Toplam Gol', l: c.g || 0, fmt: v => int(v) },
        { k: 'Toplam Asist', l: c.a || 0, fmt: v => int(v) },
        { k: 'Toplam xG', l: aggF ? aggF.xg : 0, fmt: v => nf(v, 2) },
        { k: 'Piyasa Değeri (€M)', l: p.value ? (+p.value / 1e6) : 0, fmt: v => v ? nf(v, 1) : '—' },
      ];
    }
    return [
      { k: 'Oynanan Maç', l: c.m || 0, fmt: v => int(v) },
      { k: 'Dakika', l: dk, fmt: v => int(v) + "'" },
      { k: 'Gol', l: c.g || 0, fmt: v => int(v) },
      { k: 'Asist', l: c.a || 0, fmt: v => int(v) },
      { k: 'Ort. Puan', l: c.ort || 0, fmt: v => v ? nf(v, 2) : '—' },
      { k: 'Piyasa Değeri (€M)', l: p.value ? (+p.value / 1e6) : 0, fmt: v => v ? nf(v, 1) : '—' },
    ];
  }
  function openH2H(sport = 'futbol', nameA = '') {
    const sp = sport === 'basketbol' ? 'basketbol' : 'futbol';
    const list = h2hPlayerList(sp);
    if (list.length < 2) return;
    const a = nameA && list.find(x => norm(x.name) === norm(nameA)) ? list.find(x => norm(x.name) === norm(nameA)).name : list[0].name;
    const b = (list.find(x => norm(x.name) !== norm(a)) || list[1]).name;
    state.h2h = { sport: sp, a, b, mode: "rate" };
    renderH2H();
  }
  function closeH2H() {
    state.h2h = null;
    const root = $('#h2h-root');
    if (root) { root.hidden = true; root.innerHTML = ''; }
  }
  function renderH2H() {
    const root = $('#h2h-root');
    if (!root || !state.h2h) return;
    const { sport, a, b, mode = 'rate' } = state.h2h;
    const list = h2hPlayerList(sport);
    const ea = list.find(x => x.name === a) || list[0];
    const eb = list.find(x => x.name === b) || list[1];
    const ma = h2hMetrics(sport, ea, mode);
    const mb = h2hMetrics(sport, eb, mode);
    const PA = window.ProAnaliz;
    const rA = PA ? (sport === 'basketbol' ? PA.computeBasketRadar(ea && ea.name, D) : PA.computeFootballRadar(ea && ea.name, D)) : null;
    const rB = PA ? (sport === 'basketbol' ? PA.computeBasketRadar(eb && eb.name, D) : PA.computeFootballRadar(eb && eb.name, D)) : null;
    const radarOverlay = (PA && rA && rB) ? `<div class="pa-h2h-radar-box">${PA.radarSvg([rA, rB], { size: 248 })}<div class="pa-h2h-legend"><span><i style="background:#D9BA6A"></i>${esc(ea.name)}</span><span><i style="background:#3A9D9D"></i>${esc(eb.name)}</span></div></div>` : '';
    const modeBar = `<div class="pa-norm-bar" style="justify-content:center;margin:6px 0 10px">
      <button type="button" class="chip sm ${mode === 'total' ? 'active' : ''}" data-h2h-mode="total">Toplam</button>
      <button type="button" class="chip sm ${mode === 'avg' ? 'active' : ''}" data-h2h-mode="avg">Maç Başı</button>
      <button type="button" class="chip sm ${mode === 'rate' ? 'active' : ''}" data-h2h-mode="rate">${sport === 'basketbol' ? '40 dk' : '90 dk'}</button>
    </div>`;
    const opts = sel => list.map(x => `<option value="${esc(x.name)}"${x.name === sel ? ' selected' : ''}>${esc(x.name)}</option>`).join('');
    const bars = ma.map((r, i) => {
      const lv = +r.l || 0, rv = +(mb[i] ? mb[i].l : 0) || 0;
      const max = Math.max(lv, rv, 1);
      const lw = Math.round((lv / max) * 100);
      const rw = Math.round((rv / max) * 100);
      const lWin = lv > rv ? 'win' : '';
      const rWin = rv > lv ? 'win teal' : '';
      return `<div class="h2h-row">
        <div class="h2h-row-labels"><span class="lv ${lWin}">${esc(r.fmt(lv))}</span><span class="lbl">${esc(r.k)}</span><span class="rv ${rWin}">${esc(r.fmt(rv))}</span></div>
        <div class="h2h-track"><div class="h2h-bar-l"><div class="h2h-fill-l" style="width:${lw}%"></div></div><div class="h2h-bar-r"><div class="h2h-fill-r" style="width:${rw}%"></div></div></div>
      </div>`;
    }).join('');
    root.hidden = false;
    root.innerHTML = `<div class="h2h-backdrop" data-h2h-close>
      <div class="h2h-modal" role="dialog" aria-modal="true" aria-label="Oyuncu karşılaştırma">
        <div class="h2h-head">
          <h3>⚔ Oyuncu Karşılaştırma</h3>
          <div style="display:flex;gap:8px;align-items:center">
            <button type="button" class="chip sm ${sport === 'futbol' ? 'active' : ''}" data-h2h-sport="futbol">Futbol</button>
            <button type="button" class="chip teal sm ${sport === 'basketbol' ? 'active' : ''}" data-h2h-sport="basketbol">Basketbol</button>
            <button type="button" class="drawer-close" data-h2h-close aria-label="Kapat">×</button>
          </div>
        </div>
        <div class="h2h-players">
          <div class="h2h-side">${kunyePhotoEl(ea.name, ea.photo, false)}<select class="h2h-select" data-h2h-sel="a" aria-label="1. Oyuncu">${opts(ea.name)}</select></div>
          <span class="md-vs h2h-vs">VS</span>
          <div class="h2h-side">${kunyePhotoEl(eb.name, eb.photo, true)}<select class="h2h-select" data-h2h-sel="b" aria-label="2. Oyuncu">${opts(eb.name)}</select></div>
        </div>
        ${modeBar}${radarOverlay}
        <div class="h2h-bars">${bars}</div>
      </div>
    </div>`;
  }

  // ---------- CTRL+K HIZLI KOMUT / ARAMA PALETİ ----------
  let cmdkItems = [];
  function buildCmdkIndex() {
    const out = [
      { kind: 'Sekme', label: 'Anasayfa Komuta Merkezi', sub: 'Genel bakış', action: () => setTab('genel') },
      { kind: 'Sekme', label: 'Futbol · Maç Maç Puan Matrisi', sub: 'Heatmap', action: () => { state.fSubTab = 'matrix'; setTab('futbol'); } },
      { kind: 'Sekme', label: 'Basketbol · Maç Maç Oyuncu Matrisi', sub: 'Sayı / PIR', action: () => { state.bSubTab = 'matrix'; setTab('basketbol'); } },
      { kind: 'Araç', label: 'Oyuncu Karşılaştır (Futbol)', sub: 'Head-to-Head', action: () => openH2H('futbol') },
      { kind: 'Araç', label: 'Oyuncu Karşılaştır (Basketbol)', sub: 'Head-to-Head', action: () => openH2H('basketbol') },
      { kind: 'Araç', label: 'Takım Karşılaştır (Futbol)', sub: 'BJK vs. Rakip', action: () => openTeamH2H('futbol') },
      { kind: 'Araç', label: 'Takım Karşılaştır (Basketbol)', sub: 'BJK vs. Rakip', action: () => openTeamH2H('basketbol') },
    ];
    for (const p of REFS.fPlayers || []) out.push({ kind: 'Futbolcu', label: p.name, sub: `#${p.no || '—'} · ${p.pos || ''}`, action: () => openDrawer({ type: 'eplayer', sport: 'futbol', name: p.name }) });
    for (const p of REFS.bPlayers || []) {
      const nm = PN.toFirstLast(p.name);
      out.push({ kind: 'Basketbolcu', label: nm, sub: `#${p.no || '—'} · ${p.pos || ''}`, action: () => openDrawer({ type: 'eplayer', sport: 'basketbol', name: nm }) });
    }
    const seenT = new Set();
    for (const m of (D.futbol && D.futbol.matches) || []) {
      const rk = norm(m.Rakip);
      if (rk && !seenT.has('f:' + rk)) { seenT.add('f:' + rk); out.push({ kind: 'Takım', label: m.Rakip, sub: 'Futbol', action: () => openDrawer({ type: 'eteam', sport: 'futbol', team: m.Rakip }) }); }
    }
    for (const m of (D.basketbol && D.basketbol.matches) || []) {
      const rk = norm(m.rival);
      if (rk && !seenT.has('b:' + rk)) { seenT.add('b:' + rk); out.push({ kind: 'Takım', label: m.rival, sub: 'Basketbol', action: () => openDrawer({ type: 'eteam', sport: 'basketbol', team: m.rival }) }); }
    }
    return out;
  }
  function openCmdk() {
    state.cmdkOpen = true;
    state.cmdkQ = '';
    state.cmdkIdx = 0;
    const root = $('#cmdk-root');
    if (!root) return;
    root.hidden = false;
    root.innerHTML = `<div class="cmdk-backdrop" data-cmdk-close>
      <div class="cmdk-box" role="dialog" aria-modal="true" aria-label="Hızlı arama">
        <div class="cmdk-input-wrap">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          <input type="search" class="cmdk-input" id="cmdk-input" placeholder="Oyuncu, takım, sekme veya araç ara…" autocomplete="off">
          <button type="button" class="drawer-close" data-cmdk-close aria-label="Kapat" style="width:28px;height:28px;font-size:16px">×</button>
        </div>
        <div class="cmdk-list" id="cmdk-list"></div>
        <div class="cmdk-foot"><span>↑ ↓ gezin · Enter aç · Esc kapat</span><span id="cmdk-count"></span></div>
      </div>
    </div>`;
    renderCmdkList();
    const inp = $('#cmdk-input');
    if (inp) inp.focus();
  }
  function closeCmdk() {
    state.cmdkOpen = false;
    const root = $('#cmdk-root');
    if (root) { root.hidden = true; root.innerHTML = ''; }
  }
  function renderCmdkList() {
    const el = $('#cmdk-list');
    if (!el) return;
    const all = buildCmdkIndex();
    const q = norm(state.cmdkQ);
    cmdkItems = (q ? all.filter(x => norm(x.label + ' ' + x.sub + ' ' + x.kind).includes(q)) : all).slice(0, 20);
    if (state.cmdkIdx >= cmdkItems.length) state.cmdkIdx = 0;
    const cnt = $('#cmdk-count');
    if (cnt) cnt.textContent = `${cmdkItems.length} sonuç`;
    if (!cmdkItems.length) { el.innerHTML = '<div class="hm-empty" style="padding:20px"><b>Sonuç bulunamadı</b></div>'; return; }
    el.innerHTML = cmdkItems.map((it, i) => `<button type="button" class="cmdk-item ${i === state.cmdkIdx ? 'active' : ''}" data-cmdk-pick="${i}"><span class="cmdk-item-l"><span class="nm">${esc(it.label)}</span><span class="small dim">${esc(it.sub)}</span></span><span class="cmdk-kind">${esc(it.kind)}</span></button>`).join('');
  }

  // ---------- EVRENSEL OYUNCU / TAKIM KÜNYESİ ----------
  function findLogoAny(sport, teamName) {
    const maps = sport === 'basketbol'
      ? [D.widget && D.widget.logosB, D.basketbol && D.basketbol.logos, D.apiB && D.apiB.logos]
      : [D.widget && D.widget.logos, D.futbol && D.futbol.logos, D.apiF && D.apiF.logos];
    for (const m of maps) {
      if (!m) continue;
      const u = safeUrl(findLogo(teamName, m));
      if (u) return u;
    }
    return '';
  }
  function kunyeLogoEl(sport, teamName) {
    const url = findLogoAny(sport, teamName);
    if (url) return `<div class="kunye-team-logo"><img src="${esc(url)}" alt="${esc(teamName)}" onerror="this.remove()"></div>`;
    return `<div class="kunye-team-logo"><span class="kunye-photo-fallback">${esc(initialsOf(teamName))}</span></div>`;
  }
  function kunyePhotoEl(name, photo, isTeal) {
    const ok = typeof photo === 'string' && /^img\//.test(safeUrl(photo));
    const cls = isTeal ? 'kunye-photo teal' : 'kunye-photo';
    if (ok) return `<div class="${cls}"><img src="${esc(photo)}" alt="${esc(name)}" onerror="this.parentElement.innerHTML='<span class=\\'kunye-photo-fallback\\'>${esc(initialsOf(name))}</span>'"></div>`;
    return `<div class="${cls}"><span class="kunye-photo-fallback">${esc(initialsOf(name))}</span></div>`;
  }


  // ---------- PR #5: MAÇ MERKEZİ (Futbol & Basketbol) ----------
  function findEspnMatchFor(m) {
    if (!m || !D.apiF || !Array.isArray(D.apiF.teamFixtures)) return null;
    const dStr = String(m.date || '').slice(0, 10);
    return D.apiF.teamFixtures.find(f => String(f.date || '').slice(0, 10) === dStr) || null;
  }
  function espnEventNumericId(fx) {
    if (!fx || !fx.id) return '';
    return String(fx.id).replace(/^e/, '').replace(/[^0-9]/g, '');
  }
  function tryFetchLiveEspnSummary(evId, cacheKey) {
    if (!evId || state.mcLive[cacheKey]) return;
    state.mcLive[cacheKey] = { loading: true };
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary?event=${encodeURIComponent(evId)}`, { signal: ctrl.signal })
      .then(r => r.ok ? r.json() : null)
      .then(j => {
        clearTimeout(timer);
        if (!j || !j.boxscore) { state.mcLive[cacheKey] = { failed: true }; return; }
        const teams = (j.boxscore.teams || []).map(t => ({
          name: (t.team && t.team.displayName) || '',
          homeAway: t.homeAway || '',
          stats: (t.statistics || []).map(s => ({ k: s.name || s.label, label: s.label || s.name, v: s.displayValue })),
        }));
        const events = (j.keyEvents || []).map(ev => ({
          min: (ev.clock && ev.clock.displayValue) || '',
          type: (ev.type && ev.type.text) || '',
          text: ev.text || ev.shortText || '',
          team: (ev.team && ev.team.displayName) || '',
          scoring: !!ev.scoringPlay,
        }));
        state.mcLive[cacheKey] = { ok: true, teams, events };
        if (state.drawer && state.drawer.type === 'match' && state.drawer.key === cacheKey) renderDrawer();
      })
      .catch(() => {
        clearTimeout(timer);
        state.mcLive[cacheKey] = { failed: true };
      });
  }
  function mcCompareRow(label, lv, rv, lTxt, rTxt, isTealRight = true) {
    const a = Number.isFinite(+lv) ? Math.max(0, +lv) : 0;
    const b = Number.isFinite(+rv) ? Math.max(0, +rv) : 0;
    const tot = a + b;
    const lw = tot ? Math.round((a / tot) * 100) : 0;
    const rw = tot ? Math.max(0, 100 - lw) : 0;
    const lWin = a > b ? 'win' : '';
    const rWin = b > a ? (isTealRight ? 'win teal' : 'win') : '';
    return `<div class="mc-cmp-row">
      <div class="h2h-row-labels"><span class="lv ${lWin}">${esc(lTxt)}</span><span class="lbl">${esc(label)}</span><span class="rv ${rWin}">${esc(rTxt)}</span></div>
      <div class="mc-split-bar"><div class="mc-bar-l" style="width:${lw}%"></div><div class="mc-bar-r" style="width:${rw}%"></div></div>
    </div>`;
  }
  function openMatchCenter(sport, matchKey, pushHistory = true) {
    const sp = sport === 'basketbol' ? 'basketbol' : 'futbol';
    openDrawer({ type: 'match', sport: sp, key: String(matchKey) }, pushHistory);
  }
  function matchCenterDrawerHtml(sport, mKey) {
    const isB = sport === 'basketbol';
    const map = isB ? ((D.widget && D.widget.logosB) || {}) : ((D.widget && D.widget.logos) || {});
    if (!isB) {
      const F = D.futbol;
      const matches = (F && F.matches) || [];
      let m = matches.find(x => x.date === mKey || String(x.No) === String(mKey));
      let apiFx = m ? findEspnMatchFor(m) : ((D.apiF && D.apiF.teamFixtures) || []).find(f => String(f.id) === String(mKey) || String(f.date || '').slice(0, 10) === String(mKey).slice(0, 10));
      // Türkiye Kupası maçı: Excel'de puanlı detay yoksa TFF kaydı gösterilir
      const kupaMaci = D.kupa && D.kupa.matches.find(x => (isBJK(x.home) || isBJK(x.away)) && (m ? String(m.apiId || '') === 't' + x.id : (!apiFx && (mKey === 't' + x.id || String(x.date).slice(0, 10) === String(mKey).slice(0, 10)))));
      const kupaDet = m && D.futbol.details && D.futbol.details[m.date];
      if (kupaMaci && (!kupaDet || kupaDet.source === 'TFF')) return kupaDrawerHtml(kupaMaci.id);
      if (!m && !apiFx) {
        return `<div class="drawer-top"><div class="drawer-title"><h2>Maç Merkezi</h2></div><button type="button" class="drawer-close" data-close-drawer aria-label="Kapat">×</button></div><div class="drawer-section"><p class="dim small">Bu maç için yerel kayıt bulunamadı.</p></div>`;
      }
      const isHome = m ? !/dep/i.test(String(m.Saha || '')) : (apiFx ? isBJK(apiFx.home && apiFx.home.name) : true);
      const rival = m ? m.Rakip : (isHome ? (apiFx.away && apiFx.away.name) : (apiFx.home && apiFx.home.name));
      const homeTeam = isHome ? BJK : rival;
      const awayTeam = isHome ? rival : BJK;
      const played = m ? (m.Atılan != null && m.Yenilen != null) : (apiFx && apiFx.status === 'FT');
      const hs = played ? (m ? (isHome ? m.Atılan : m.Yenilen) : apiFx.hs) : null;
      const as = played ? (m ? (isHome ? m.Yenilen : m.Atılan) : apiFx.as) : null;
      const league = m ? m.Organizasyon : (apiFx && apiFx.league && apiFx.league.name) || 'Süper Lig';
      const round = m ? (m.Tur || '') : ((apiFx && apiFx.league && apiFx.league.round) || '');
      const venue = m ? (m.Stadyum || '') : ((apiFx && apiFx.venue) || '');
      const dateStr = m ? m.date : (apiFx && apiFx.date);
      const det = m && F && F.details ? F.details[m.date] : null;
      const goals = m && F && Array.isArray(F.goals) ? F.goals.filter(g => g.match === m.No).sort((a, b) => (+a.min || 0) - (+b.min || 0)) : [];

      // Optional non-blocking ESPN live enrichment
      const evId = espnEventNumericId(apiFx);
      const liveState = state.mcLive[mKey];
      if (evId && !liveState && played) tryFetchLiveEspnSummary(evId, mKey);

      const scoreStrip = `<div class="mc-hero">
        <div class="mc-side entity-link" ${teamKeyAttr('futbol', homeTeam)}>${crest(homeTeam, map, 'lg')}<b>${esc(homeTeam)}</b></div>
        <div class="mc-center">
          <span class="tour-pill">${tourLogo(league, 'sm')}${esc(league)}${round ? ' · ' + esc(round) : ''}</span>
          <div class="mc-score">${played ? `<span>${esc(hs)}</span><span class="dash">–</span><span>${esc(as)}</span>` : '<span class="vs">VS</span>'}</div>
          <span class="mc-status ${played ? 'done' : 'up'}">${played ? 'Maç Sonucu' : 'Yaklaşan Maç'}</span>
          <div class="small dim">${esc(dayTimeLabel(dateStr))}${venue ? ' · ' + esc(venue) : ''}</div>
          ${m && m['İlk yarı'] ? `<div class="small dim">İY: ${esc(m['İlk yarı'])}</div>` : ''}
        </div>
        <div class="mc-side entity-link" ${teamKeyAttr('futbol', awayTeam)}>${crest(awayTeam, map, 'lg')}<b>${esc(awayTeam)}</b></div>
      </div>`;

      const actionsHtml = `<div class="mc-actions">
        <button type="button" class="q-pill" data-team-h2h-open="futbol" data-team-h2h-rival="${esc(rival)}">⚔ BJK vs. ${esc(rival)} Kıyasla</button>
        <button type="button" class="q-pill" ${teamKeyAttr('futbol', rival)}>Rakip Künyesi →</button>
      </div>`;

      const conflictHtml = (m && m.needsReview && m.conflict)
        ? `<div class="drawer-section"><div class="card warn-card"><b>Kontrol gerekli · Skor çelişkisi</b><p class="small">Excel: <b>${esc(m.conflict.excel && m.conflict.excel.score)}</b> · Canlı kaynak: <b>${esc(m.conflict.api && m.conflict.api.score)}</b></p></div></div>`
        : '';

      const fmtGoalNote = raw => {
        const clean = String(raw || '').replace(/^[\s(\[]+/, '').replace(/[\s)\]]+$/, '').replace(/\s+/g, ' ').trim();
        return clean ? `(${clean})` : '';
      };
      const goalsHtml = goals.length ? `<div class="drawer-section"><p class="eyebrow">Goller &amp; Kronoloji</p><div class="mc-timeline">${goals.map(g => { const nt = fmtGoalNote(g.note); return `<div class="mc-tl-row ${g.bjk ? 'bjk' : 'opp'}"><span class="mc-min">${esc(g.min)}'</span><span class="mc-ev-ico">⚽</span><span class="mc-ev-txt"><b class="entity-link" ${playerKeyAttr('futbol', g.scorer)}>${esc(g.scorer)}</b> ${nt ? `<span class="dim">${esc(nt)}</span>` : ''}</span><span class="kunye-badge ${g.bjk ? 'gold' : ''}">${g.bjk ? 'BJK' : esc(rival)}</span></div>`; }).join('')}</div></div>` : '';

      let statsHtml = '';
      if (liveState && liveState.ok && Array.isArray(liveState.teams) && liveState.teams.length === 2) {
        const ht = liveState.teams.find(t => t.homeAway === 'home') || liveState.teams[0];
        const at = liveState.teams.find(t => t.homeAway === 'away') || liveState.teams[1];
        const want = [['possessionPct', 'Topa Sahip %'], ['totalShots', 'Toplam Şut'], ['shotsOnTarget', 'İsabetli Şut'], ['wonCorners', 'Korner'], ['foulsCommitted', 'Faul'], ['yellowCards', 'Sarı Kart'], ['redCards', 'Kırmızı Kart'], ['offsides', 'Ofsayt'], ['saves', 'Kurtarış']];
        const rows = want.map(([k, lbl]) => {
          const s1 = (ht.stats || []).find(s => s.k === k || s.label === k);
          const s2 = (at.stats || []).find(s => s.k === k || s.label === k);
          if (!s1 && !s2) return '';
          const v1 = s1 ? parseFloat(String(s1.v).replace('%', '')) : 0;
          const v2 = s2 ? parseFloat(String(s2.v).replace('%', '')) : 0;
          return mcCompareRow(lbl, v1, v2, s1 ? s1.v : '—', s2 ? s2.v : '—');
        }).filter(Boolean).join('');
        if (rows) statsHtml = `<div class="drawer-section"><p class="eyebrow">Maç İstatistikleri (ESPN Canlı)</p><div class="mc-cmp-wrap">${rows}</div></div>`;
      } else if (det && Array.isArray(det.team) && det.team.length) {
        const rows = det.team.slice(0, 12).map(x => mcCompareRow(x.k, +x.b || 0, +x.r || 0, x.b != null ? String(x.b) : '—', x.r != null ? String(x.r) : '—')).join('');
        if (rows) statsHtml = `<div class="drawer-section"><p class="eyebrow">Takım Maç İstatistikleri (${esc(det.source || 'Excel')})</p><div class="mc-cmp-wrap">${rows}</div></div>`;
      } else if (det && det.team && typeof det.team === 'object') {
        const entries = Object.entries(det.team).filter(([, v]) => v != null && v !== '' && (typeof v === 'number' || typeof v === 'string')).slice(0, 12);
        if (entries.length) {
          statsHtml = `<div class="drawer-section"><p class="eyebrow">Takım Maç İstatistikleri (Excel)</p><div class="bio-grid stats-drawer">${entries.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(typeof v === 'number' ? (Number.isInteger(v) ? int(v) : nf(v, 2)) : v)}</b></div>`).join('')}</div></div>`;
        }
      }

      let playersHtml = '';
      if (det && Array.isArray(det.players) && det.players.length) {
        const tab = state.mcfTab || 'ozet';
        const isEspnOnly = det.source === 'ESPN' || det.source === 'TFF';
        const mcfDefs = {
          ozet: [
            ['min', 'Dk', s => s['Dakika'], v => v != null ? v + "'" : '—'],
            ['rating', 'Puan', s => s['Maç puanı (kaynağa göre)'], v => v != null ? nf(v, 2) : (isEspnOnly ? '<span class="dim small">puan bekleniyor</span>' : '—')],
            ['g', 'Gol', s => s['Gol'], v => int(v ?? 0)],
            ['a', 'Ast', s => s['Asist'], v => int(v ?? 0)],
            ['sh', 'Şut', s => s['Toplam Şut'], v => v != null ? int(v) : '—'],
            ['sot', 'İsb', s => s['İsabetli Şut'], v => v != null ? int(v) : '—'],
            ['xg', 'xG', s => s['Gol Beklentisi (xG)'], v => v != null ? nf(v, 2) : '—'],
            ['xa', 'xA', s => s['Asist Beklentisi (xA)'], v => v != null ? nf(v, 2) : '—'],
          ],
          pas: [
            ['pas', 'Pas', s => s['İsabetli Pas'], (v, s) => s['Toplam pas'] != null ? `${s['İsabetli Pas'] ?? 0}/${s['Toplam pas']}` : '—'],
            ['passPct', 'Pas %', s => hmfValOf(s, hmfMeta('passPct')), v => v != null ? Math.round(v) + '%' : '—'],
            ['lng', 'Uzun', s => s['İsabetli uzun pas'], (v, s) => s['Uzun pas sayısı'] != null ? `${s['İsabetli uzun pas'] ?? 0}/${s['Uzun pas sayısı']}` : '—'],
            ['longPct', 'Uzun %', s => hmfValOf(s, hmfMeta('longPct')), v => v != null ? Math.round(v) + '%' : '—'],
            ['crs', 'Orta', s => s['İsabetli orta'], (v, s) => s['Orta sayısı'] != null ? `${s['İsabetli orta'] ?? 0}/${s['Orta sayısı']}` : '—'],
            ['crossPct', 'Orta %', s => hmfValOf(s, hmfMeta('crossPct')), v => v != null ? Math.round(v) + '%' : '—'],
            ['tch', 'Buluşma', s => s['Topla Buluşma'], v => v != null ? int(v) : '—'],
          ],
          savunma: [
            ['grd', 'Zemin', s => s['Kazanılan zemin mücadelesi'], (v, s) => s['Toplam zemin mücadelesi'] != null ? `${s['Kazanılan zemin mücadelesi'] ?? 0}/${s['Toplam zemin mücadelesi']}` : '—'],
            ['groundPct', 'Zem %', s => hmfValOf(s, hmfMeta('groundPct')), v => v != null ? Math.round(v) + '%' : '—'],
            ['air', 'Hava', s => s['Kazanılan hava topu'], (v, s) => s['Toplam hava mücadelesi'] != null ? `${s['Kazanılan hava topu'] ?? 0}/${s['Toplam hava mücadelesi']}` : '—'],
            ['airPct', 'Hava %', s => hmfValOf(s, hmfMeta('airPct')), v => v != null ? Math.round(v) + '%' : '—'],
            ['tkl', 'Müdahale', s => s['Top çalma müdahalesi'], v => v != null ? int(v) : '—'],
            ['int', 'Pas Ar.', s => s['Pas Arası'], v => v != null ? int(v) : '—'],
            ['rec', 'T.Kaz.', s => s['Top kazanma'], v => v != null ? int(v) : '—'],
            ['blk', 'Eng.Şut', s => s['Savunmada engellenen şut'], v => v != null ? int(v) : '—'],
            ['fc', 'Faul', s => s['Yapılan faul'], v => v != null ? int(v) : '—'],
            ['fs', 'F.Aldı', s => s['Maruz kalınan faul'], v => v != null ? int(v) : '—'],
          ],
          fizik: [
            ['dist', 'Koşu km', s => s['Koşu Mesafesi (km)'], v => v != null ? nf(v, 1) : '—'],
            ['spd', 'Maks Hız', s => s['Maksimum Hız (km/sa)'], v => v != null ? nf(v, 1) : '—'],
            ['sv', 'Kurtarış', s => s['Kurtarış sayısı'], v => v != null ? int(v) : '—'],
            ['svb', 'C.İçi Kurt.', s => s['Ceza sahası içinden şut kurtarışı'], v => v != null ? int(v) : '—'],
            ['xgot', 'xGOT', s => s['Karşılaşılan x GOT'], v => v != null ? nf(v, 2) : '—'],
            ['gp', 'Eng.Gol', s => s['Engellenen Gol'], v => v != null ? nf(v, 2) : '—'],
            ['yc', 'Sarı dk', s => s['Sarı kart (dk)'], v => v != null && v !== '' ? esc(v) : '—'],
            ['rc', 'Kırm. dk', s => s['Kırmızı kart (dk)'], v => v != null && v !== '' ? esc(v) : '—'],
          ],
        };
        const cols = mcfDefs[tab] || mcfDefs.ozet;
        const rawList = det.players.slice().filter(p => p.s && (+p.s['Dakika'] > 0 || p.s['Maç puanı (kaynağa göre)'] != null || p.ratingPending));
        const st = state.mcfSort || { key: 'rating', dir: -1 };
        const sortCol = cols.find(c => c[0] === st.key) || null;
        rawList.sort((a, b) => {
          if (st.key === 'name') return String(a.name).localeCompare(String(b.name), 'tr') * st.dir;
          const fn = sortCol ? sortCol[2] : (s => s['Maç puanı (kaynağa göre)']);
          const va = fn(a.s || {}), vb = fn(b.s || {});
          const na = va != null && va !== '' && Number.isFinite(+va) ? +va : -999;
          const nb = vb != null && vb !== '' && Number.isFinite(+vb) ? +vb : -999;
          return (nb - na) * -st.dir;
        });
        const tbtn = (id, lbl) => `<button type="button" class="chip sm ${tab === id ? 'active' : ''}" data-mcf-tab="${id}">${lbl}</button>`;
        const th = (k, lbl) => `<th class="sortable ${st.key === k ? 'active' : ''}" data-mcf-sort="${k}" tabindex="0" role="button">${lbl}</th>`;
        const rowsHtml = rawList.map(p => {
          const s = p.s || {};
          return `<tr><td><span class="entity-link" ${playerKeyAttr('futbol', p.name)}>${esc(p.name)}</span></td>${cols.map(([, , fn, fmt]) => {
            const v = fn(s);
            const txt = fmt(v != null && v !== '' && Number.isFinite(+v) ? +v : v, s);
            return `<td class="c">${txt}</td>`;
          }).join('')}</tr>`;
        }).join('');
        playersHtml = `<div class="drawer-section">
          <div class="drawer-head-row" style="margin-bottom:8px"><p class="eyebrow">Oyuncu İstatistikleri (${rawList.length}${isEspnOnly ? ' · ESPN · puan bekleniyor' : ' · 39 Metrik'})</p></div>
          <div class="chips" style="margin-bottom:10px" role="tablist" aria-label="Maç içi istatistik kategorileri">${tbtn('ozet', 'Özet')}${tbtn('pas', 'Pas & Orta')}${tbtn('savunma', 'Mücadele & Savunma')}${tbtn('fizik', 'Fiziksel & Kaleci')}</div>
          <div class="table-wrap"><table class="mini-table sortable-tbl"><thead><tr>${th('name', 'Oyuncu')}${cols.map(([k, lbl]) => th(k, lbl)).join('')}</tr></thead><tbody>${rowsHtml}</tbody></table></div>
        </div>`;
      }

      return `<div class="drawer-top"><div class="drawer-title"><h2>Maç Merkezi</h2></div><button type="button" class="drawer-close" data-close-drawer aria-label="Kapat">×</button></div>
        ${scoreStrip}${conflictHtml}${actionsHtml}${goalsHtml}${statsHtml}${playersHtml}`;
    }

    // BASKETBOL MAÇ MERKEZİ
    const B = D.basketbol;
    const matches = (B && B.matches) || [];
    const m = matches.find(x => String(x.no) === String(mKey) || x.date === mKey);
    if (!m) {
      return `<div class="drawer-top"><div class="drawer-title"><h2>Maç Merkezi</h2></div><button type="button" class="drawer-close" data-close-drawer aria-label="Kapat">×</button></div><div class="drawer-section"><p class="dim small">Bu basketbol maçı için yerel kayıt bulunamadı.</p></div>`;
    }
    const homeTeam = m.home || (m.bjkHome ? BJK : m.rival);
    const awayTeam = m.away || (m.bjkHome ? m.rival : BJK);
    const rival = m.rival || (m.bjkHome ? awayTeam : homeTeam);
    const played = m.hs != null && m.as != null;
    const tm = m.team || {};
    const scoreStrip = `<div class="mc-hero teal">
      <div class="mc-side entity-link" ${teamKeyAttr('basketbol', homeTeam)}>${crest(homeTeam, map, 'lg')}<b>${esc(homeTeam)}</b></div>
      <div class="mc-center">
        <span class="tour-pill">${tourLogo(m.org || 'EuroLeague', 'sm')}${esc(m.org || 'EuroLeague')}${m.roundLabel ? ' · ' + esc(m.roundLabel) : ''}</span>
        <div class="mc-score">${played ? `<span>${esc(m.hs)}</span><span class="dash">–</span><span>${esc(m.as)}</span>` : '<span class="vs">VS</span>'}</div>
        <span class="mc-status ${played ? 'done' : 'up'}">${played ? (m.overtime ? 'Maç Sonucu (UZ)' : 'Maç Sonucu') : 'Yaklaşan Maç'}</span>
        <div class="small dim">${esc(dayLabel(m.date, true))}${m.venue ? ' · ' + esc(m.venue) : ''}</div>
      </div>
      <div class="mc-side entity-link" ${teamKeyAttr('basketbol', awayTeam)}>${crest(awayTeam, map, 'lg')}<b>${esc(awayTeam)}</b></div>
    </div>`;
    const bConflictHtml = (m.needsReview && m.conflict)
      ? `<div class="drawer-section"><div class="card warn-card"><b>Kontrol gerekli · Skor çelişkisi</b><p class="small">Excel: <b>${esc(m.conflict.excel && m.conflict.excel.score)}</b> · Canlı kaynak: <b>${esc(m.conflict.api && m.conflict.api.score)}</b></p></div></div>`
      : '';
    const quartersHtml = (m.quarters && Array.isArray(m.quarters.home) && m.quarters.home.length >= 4 && Array.isArray(m.quarters.away))
      ? `<div class="drawer-section"><p class="eyebrow">Çeyrek Skorları</p><div class="table-wrap"><table class="mini-table"><thead><tr><th>Takım</th>${m.quarters.home.map((_, i) => `<th class="c">${i < 4 ? (i + 1) + 'P' : 'UZ' + (i - 3)}</th>`).join('')}<th class="c">Top.</th></tr></thead><tbody><tr><td><b>${esc(homeTeam)}</b></td>${m.quarters.home.map(v => `<td class="c">${esc(v)}</td>`).join('')}<td class="c"><b>${esc(m.hs)}</b></td></tr><tr><td><b>${esc(awayTeam)}</b></td>${m.quarters.away.map(v => `<td class="c">${esc(v)}</td>`).join('')}<td class="c"><b>${esc(m.as)}</b></td></tr></tbody></table></div></div>`
      : '';
    const actionsHtml = `<div class="mc-actions">
      <button type="button" class="q-pill teal" data-team-h2h-open="basketbol" data-team-h2h-rival="${esc(rival)}">⚔ BJK vs. ${esc(rival)} Kıyasla</button>
      <button type="button" class="q-pill" ${teamKeyAttr('basketbol', rival)}>Rakip Künyesi →</button>
    </div>${bConflictHtml}${quartersHtml}`;

    const pctStr = (md, att) => (+att > 0 ? nf((+md / +att) * 100, 1) + '%' : '—');
    const teamGrid = Object.keys(tm).length ? `<div class="drawer-section"><p class="eyebrow">Beşiktaş Maç İstatistikleri</p><div class="bio-grid stats-drawer">
      <div><span>2 Sayı</span><b>${tm['2S isabet'] ?? '—'}/${tm['2S deneme'] ?? '—'} (${pctStr(tm['2S isabet'], tm['2S deneme'])})</b></div>
      <div><span>3 Sayı</span><b>${tm['3S isabet'] ?? '—'}/${tm['3S deneme'] ?? '—'} (${pctStr(tm['3S isabet'], tm['3S deneme'])})</b></div>
      <div><span>Serbest Atış</span><b>${tm['SA isabet'] ?? '—'}/${tm['SA deneme'] ?? '—'} (${pctStr(tm['SA isabet'], tm['SA deneme'])})</b></div>
      <div><span>Ribaund (H/S)</span><b>${tm['Ribaund'] ?? '—'} (${tm['Hücum rib.'] ?? 0}/${tm['Savunma rib.'] ?? 0})</b></div>
      <div><span>Asist</span><b>${tm['Asist'] ?? '—'}</b></div>
      <div><span>Top Çalma / Kayıp</span><b>${tm['Top çalma'] ?? '—'} / ${tm['Top kaybı'] ?? '—'}</b></div>
      <div><span>Blok</span><b>${tm['Blok'] ?? '—'}</b></div>
      <div><span>PIR</span><b class="gold">${tm['PIR'] ?? '—'}</b></div>
    </div></div>` : '';

    const ldRow = (arr, title) => Array.isArray(arr) && arr.length ? `<div class="mc-ld-col"><p class="eyebrow">${esc(title)}</p>${arr.map(x => `<div class="roster-row"><span class="roster-name entity-link" ${playerKeyAttr('basketbol', PN.toFirstLast(x.n))}>${esc(PN.toFirstLast(x.n))}</span><span class="roster-role"><b>${esc(x.v)}</b> ${esc(x.k)}</span></div>`).join('')}</div>` : '';
    const leadersHtml = (m.leadersHome || m.leadersAway) ? `<div class="drawer-section"><div class="mc-ld-grid">${ldRow(m.leadersHome, homeTeam)}${ldRow(m.leadersAway, awayTeam)}</div></div>` : '';

    // Sortable Beşiktaş Box-Score from players[i].games
    const boxRows = [];
    for (const p of (REFS.bPlayers || [])) {
      const g = (p.games || []).find(x => String(x['S.N.']) === String(m.no));
      if (!g) continue;
      const mn = parseMin(g['Dakika']);
      if (mn <= 0) continue;
      boxRows.push({
        name: PN.toFirstLast(p.name),
        minStr: g['Dakika'] || '—', min: mn,
        pts: +g['Sayı'] || 0, reb: +g['Total'] || 0, ast: +g['AST'] || 0,
        stl: +g['STL'] || 0, to: +g['TO'] || 0, blk: +g['Blocks F'] || 0, pir: +g['PIR'] || 0,
      });
    }
    const sk = state.mcSort.key || 'pts', sd = state.mcSort.dir || -1;
    boxRows.sort((a, b) => (sk === 'name' ? a.name.localeCompare(b.name, 'tr') * sd : ((b[sk] - a[sk]) * -sd)));
    const th = (k, lbl) => `<th class="sortable ${sk === k ? 'active' : ''}" data-mc-sort="${k}" tabindex="0" role="button">${lbl}</th>`;
    const boxHtml = boxRows.length ? `<div class="drawer-section"><p class="eyebrow">Beşiktaş Box-Score (${boxRows.length} oyuncu · sütun başlığı sıralar)</p><div class="table-wrap"><table class="mini-table sortable-tbl"><thead><tr>${th('name', 'Oyuncu')}${th('min', 'Dk')}${th('pts', 'Sayı')}${th('reb', 'Rib')}${th('ast', 'Ast')}${th('stl', 'TÇ')}${th('to', 'TK')}${th('blk', 'Blk')}${th('pir', 'PIR')}</tr></thead><tbody>${boxRows.map(r => `<tr><td><span class="entity-link" ${playerKeyAttr('basketbol', r.name)}>${esc(r.name)}</span></td><td class="c">${esc(r.minStr)}</td><td class="c"><b>${r.pts}</b></td><td class="c">${r.reb}</td><td class="c">${r.ast}</td><td class="c">${r.stl}</td><td class="c">${r.to}</td><td class="c">${r.blk}</td><td class="c"><b class="gold">${r.pir}</b></td></tr>`).join('')}</tbody></table></div></div>` : '';

    return `<div class="drawer-top"><div class="drawer-title"><h2>Maç Merkezi</h2></div><button type="button" class="drawer-close" data-close-drawer aria-label="Kapat">×</button></div>
      ${scoreStrip}${actionsHtml}${teamGrid}${leadersHtml}${boxHtml}`;
  }

  // ---------- PR #5: TAKIM KARŞILAŞTIRMA ARACI (BJK vs. Rakip) ----------
  function teamH2HList(sport) {
    const list = [BJK];
    const addUnique = nm => {
      if (!nm || isBJK(nm)) return;
      const k = norm(nm);
      if (!k) return;
      const exists = list.some(e => {
        const ek = norm(e);
        return ek === k || (Math.min(k.length, ek.length) >= 5 && (ek.includes(k) || k.includes(ek)));
      });
      if (!exists) list.push(nm);
    };
    if (sport === 'basketbol') {
      for (const s of ((D.ligb && D.ligb.el && D.ligb.el.standings) || [])) addUnique(s['Takım']);
      for (const s of ((D.ligb && D.ligb.bsl && D.ligb.bsl.standings) || [])) addUnique(s['Takım']);
      for (const m of ((D.basketbol && D.basketbol.matches) || [])) addUnique(m.rival);
    } else {
      for (const t of ((D.ligf && D.ligf.sl && D.ligf.sl.teams) || [])) addUnique(t.team);
      for (const t of ((D.ligf && D.ligf.uel && D.ligf.uel.teams) || [])) addUnique(t.team);
      for (const m of ((D.futbol && D.futbol.matches) || [])) addUnique(m.Rakip);
    }
    return list.sort((a, b) => (isBJK(a) ? -1 : isBJK(b) ? 1 : a.localeCompare(b, 'tr')));
  }
  function openTeamH2H(sport = 'futbol', rivalName = '') {
    const sp = sport === 'basketbol' ? 'basketbol' : 'futbol';
    const list = teamH2HList(sp);
    if (list.length < 2) return;
    const match = nm => list.find(x => norm(x) === norm(nm) || (norm(nm).length >= 5 && (norm(x).includes(norm(nm)) || norm(nm).includes(norm(x)))));
    const a = list.find(x => isBJK(x)) || list[0];
    const b = (rivalName && match(rivalName)) || list.find(x => !isBJK(x)) || list[1];
    state.teamH2H = { sport: sp, a, b, split: 'all' };
    renderTeamH2H();
  }
  function closeTeamH2H() {
    state.teamH2H = null;
    const root = $('#team-h2h-root');
    if (root) { root.hidden = true; root.innerHTML = ''; }
  }
  function teamMetricsForH2H(sport, teamName, split, prefLeague = null) {
    const isB = sport === 'basketbol';
    const k = norm(teamName);
    const isSelf = isBJK(teamName);
    const mT = tn => tn && (norm(tn) === k || (isSelf && isBJK(tn)) || (k.length >= 5 && (norm(tn).includes(k) || k.includes(norm(tn)))));
    const spRow = findSplitRow(sport, isB ? 'E' : prefLeague, teamName);
    const bucket = spRow ? (spRow[split] || spRow.all) : null;

    if (!isB) {
      let lt = null;
      const ligOrder = prefLeague === 'uefa.europa' ? ['uel', 'sl'] : ['sl', 'uel'];
      if (D.ligf) for (const lk of ligOrder) {
        const L = D.ligf[lk];
        if (L && Array.isArray(L.teams)) { lt = L.teams.find(t => mT(t.team)); if (lt) break; }
      }
      const m = bucket ? bucket.m : (lt ? lt.m : 0);
      const pts = bucket ? bucket.pts : (lt && lt.sum ? lt.sum.Puan : 0);
      const gf = bucket ? bucket.gf : (lt && lt.sum ? lt.sum.Atılan : 0);
      const ga = bucket ? bucket.ga : (lt && lt.sum ? lt.sum.Yenilen : 0);
      const out = [
        { k: 'Puan', v: pts || 0, fmt: v => int(v) },
        { k: 'Maç Başı Puan', v: m ? pts / m : 0, fmt: v => nf(v, 2) },
        { k: 'Atılan Gol / Maç', v: m ? gf / m : 0, fmt: v => nf(v, 2) },
        { k: 'Yenilen Gol / Maç', v: m ? ga / m : 0, fmt: v => nf(v, 2), lowGood: true },
        { k: 'Averaj', v: gf - ga, fmt: v => (v > 0 ? '+' : '') + int(v) },
      ];
      if (lt && lt.sum && lt.m) {
        if (typeof lt.sum.xG === 'number') out.push({ k: 'xG / Maç (Sezon)', v: lt.sum.xG / lt.m, fmt: v => nf(v, 2) });
        if (typeof lt.sum.xGA === 'number') out.push({ k: 'xGA / Maç (Sezon)', v: lt.sum.xGA / lt.m, fmt: v => nf(v, 2), lowGood: true });
        if (typeof lt.sum.xPuan === 'number') out.push({ k: 'xPuan (Sezon)', v: lt.sum.xPuan, fmt: v => nf(v, 1) });
      }
      return { metrics: out, form: (spRow && spRow.form) || (lt && lt.form) || '' };
    }
    let st = null;
    if (D.ligb) for (const lk of ['el', 'bsl']) {
      const L = D.ligb[lk];
      if (L && Array.isArray(L.standings)) { st = L.standings.find(r => mT(r['Takım'])); if (st) break; }
    }
    const adv = findBasketTeamAdv(teamName);
    const m = bucket ? bucket.m : (st ? +st['Maç'] || 0 : 0);
    const w = bucket ? bucket.w : (st ? +st['G'] || 0 : 0);
    const pf = bucket ? bucket.pf : (st ? +st['Attığı'] || 0 : 0);
    const pa = bucket ? bucket.pa : (st ? +st['Yediği'] || 0 : 0);
    const out = [
      { k: 'Galibiyet %', v: m ? (w / m) * 100 : 0, fmt: v => nf(v, 1) + '%' },
      { k: 'Sayı Ort.', v: m ? pf / m : 0, fmt: v => nf(v, 1) },
      { k: 'Yenilen Ort.', v: m ? pa / m : 0, fmt: v => nf(v, 1), lowGood: true },
      { k: 'Sayı Farkı', v: pf - pa, fmt: v => (v > 0 ? '+' : '') + int(v) },
    ];
    if (adv) {
      if (adv.efg != null) out.push({ k: 'eFG % (EL)', v: adv.efg, fmt: v => nf(v, 1) + '%' });
      if (adv.ts != null) out.push({ k: 'TS % (EL)', v: adv.ts, fmt: v => nf(v, 1) + '%' });
      if (adv.orPct != null) out.push({ k: 'OR % (EL)', v: adv.orPct, fmt: v => nf(v, 1) + '%' });
      if (adv.drPct != null) out.push({ k: 'DR % (EL)', v: adv.drPct, fmt: v => nf(v, 1) + '%' });
      if (adv.astTo != null) out.push({ k: 'AST / TO (EL)', v: adv.astTo, fmt: v => nf(v, 2) });
    }
    return { metrics: out, form: (spRow && spRow.form) || '' };
  }
  function renderTeamH2H() {
    const root = $('#team-h2h-root');
    if (!root || !state.teamH2H) return;
    const { sport, a, b, split } = state.teamH2H;
    const isB = sport === 'basketbol';
    const list = teamH2HList(sport);
    const map = isB ? ((D.widget && D.widget.logosB) || {}) : ((D.widget && D.widget.logos) || {});
    const opts = sel => list.map(x => `<option value="${esc(x)}" ${x === sel ? 'selected' : ''}>${esc(x)}</option>`).join('');
    let prefLeague = null;
    if (!isB && D.apiF && D.apiF.splits) {
      const inLg = (lg, nm) => {
        const arr = D.apiF.splits[lg];
        if (!Array.isArray(arr)) return false;
        const k = norm(nm);
        return arr.some(r => r && (norm(r.team) === k || (isBJK(nm) && isBJK(r.team)) || (k.length >= 5 && (norm(r.team).includes(k) || k.includes(norm(r.team))))));
      };
      if (inLg('tur.1', a) && inLg('tur.1', b)) prefLeague = 'tur.1';
      else if (inLg('uefa.europa', a) && inLg('uefa.europa', b)) prefLeague = 'uefa.europa';
      else prefLeague = 'tur.1';
    }
    const da = teamMetricsForH2H(sport, a, split, prefLeague);
    const db = teamMetricsForH2H(sport, b, split, prefLeague);
    const bars = da.metrics.map((m, i) => {
      const m2 = db.metrics[i];
      if (!m2) return '';
      const lv = +m.v || 0, rv = +m2.v || 0;
      let lw, rw;
      if (lv < 0 || rv < 0) {
        if (lv === rv) { lw = 50; rw = 50; }
        else {
          const floor = Math.min(lv, rv, 0);
          const la = lv - floor, ra = rv - floor;
          const max = Math.max(la, ra, 0.1);
          lw = Math.max(12, Math.round((la / max) * 100));
          rw = Math.max(12, Math.round((ra / max) * 100));
        }
      } else {
        const max = Math.max(lv, rv, 0.1);
        lw = Math.round((lv / max) * 100);
        rw = Math.round((rv / max) * 100);
      }
      const lWin = m.lowGood ? lv < rv : lv > rv;
      const rWin = m.lowGood ? rv < lv : rv > lv;
      return `<div class="h2h-row">
        <div class="h2h-row-labels"><span class="lv ${lWin ? 'win' : ''}">${esc(m.fmt(lv))}</span><span class="lbl">${esc(m.k)}</span><span class="rv ${rWin ? 'win teal' : ''}">${esc(m2.fmt(rv))}</span></div>
        <div class="h2h-track"><div class="h2h-bar-l"><div class="h2h-fill-l" style="width:${lw}%"></div></div><div class="h2h-bar-r"><div class="h2h-fill-r" style="width:${rw}%"></div></div></div>
      </div>`;
    }).join('');
    // Season matches between BJK and the rival
    let h2hMatches = [];
    const rival = isBJK(a) ? b : a;
    const rk = norm(rival);
    const mR = tn => tn && (norm(tn) === rk || (rk.length >= 5 && (norm(tn).includes(rk) || rk.includes(norm(tn)))));
    if (!isB && D.futbol && Array.isArray(D.futbol.matches)) {
      h2hMatches = D.futbol.matches.filter(m => mR(m.Rakip)).map(m => ({ key: m.date, date: m.date, score: `${m.Atılan}–${m.Yenilen}`, res: m.Sonuç, org: m.Organizasyon }));
    } else if (isB && D.basketbol && Array.isArray(D.basketbol.matches)) {
      h2hMatches = D.basketbol.matches.filter(m => mR(m.rival)).map(m => ({ key: String(m.no), date: m.date, score: `${m.pts}–${m.opp}`, res: m.res, org: m.org }));
    }
    const h2hMatchHtml = h2hMatches.length ? `<div class="th2h-matches"><p class="eyebrow">Bu Sezon Aralarındaki Maçlar</p>${h2hMatches.map(m => `<div class="kunye-match-row"><span class="kunye-match-date">${esc(dayLabel(m.date, false))}</span><span>${tourLogo(m.org, 'sm')}</span><span class="kunye-match-opp">${esc(m.org || '')}</span><span class="kunye-match-score entity-link" data-open-match="${esc(sport + ':' + m.key)}" title="Maç Merkezini aç">${esc(m.score)}</span><span class="kunye-match-stat">${badge(m.res, 'sm')}</span></div>`).join('')}</div>` : '';

    root.hidden = false;
    root.innerHTML = `<div class="h2h-backdrop" data-team-h2h-close>
      <div class="h2h-modal th2h-modal" role="dialog" aria-modal="true" aria-label="Takım karşılaştırma">
        <div class="h2h-head">
          <h3>⚔ Takım Karşılaştırma</h3>
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
            <button type="button" class="chip sm ${!isB ? 'active' : ''}" data-team-h2h-sport="futbol">Futbol</button>
            <button type="button" class="chip teal sm ${isB ? 'active' : ''}" data-team-h2h-sport="basketbol">Basketbol</button>
            <button type="button" class="drawer-close" data-team-h2h-close aria-label="Kapat">×</button>
          </div>
        </div>
        <div class="toggle-group" style="margin:0 0 12px" role="tablist" aria-label="Saha filtresi">
          <button type="button" class="chip sm ${split === 'all' ? 'active' : ''}" data-team-h2h-split="all">Genel</button>
          <button type="button" class="chip sm ${split === 'home' ? 'active' : ''}" data-team-h2h-split="home">İç Saha</button>
          <button type="button" class="chip sm ${split === 'away' ? 'active' : ''}" data-team-h2h-split="away">Deplasman</button>
        </div>
        <div class="h2h-players">
          <div class="h2h-side">${crest(a, map, 'lg')}<select class="h2h-select" data-team-h2h-sel="a" aria-label="1. Takım">${opts(a)}</select>${da.form ? `<div class="th2h-form">${formPills(da.form.split(''), 5)}</div>` : ''}</div>
          <span class="md-vs h2h-vs">VS</span>
          <div class="h2h-side">${crest(b, map, 'lg')}<select class="h2h-select" data-team-h2h-sel="b" aria-label="2. Takım">${opts(b)}</select>${db.form ? `<div class="th2h-form">${formPills(db.form.split(''), 5)}</div>` : ''}</div>
        </div>
        <div class="h2h-bars">${bars}</div>
        ${h2hMatchHtml}
      </div>
    </div>`;
  }

  function rivalPlayerDrawerHtml(sport, rawName, hintTeam) {
    const isB = sport === 'basketbol';
    const name = isB ? PN.toFirstLast(rawName) : String(rawName || '');
    const hit = findRivalPlayer(sport, name, hintTeam);
    if (!hit) return null;
    const p = hit.p;
    const team = hit.team || hintTeam || '';
    const tLogo = findLogoAny(sport, team);
    const tour = hit.lg || (isB ? 'EuroLeague' : 'Süper Lig');
    const chips = `<span class="kunye-badge ${isB ? 'teal' : 'gold'}">${isB ? 'Basketbol' : 'Futbol'}</span>
      <span class="tour-pill">${tourLogo(tour, 'sm')}${esc(tour)}</span>
      ${p.no ? `<span class="kunye-badge">#${esc(p.no)}</span>` : ''}
      ${p.pos ? `<span class="kunye-badge">${esc(p.pos)}</span>` : ''}
      ${team ? `<span class="kunye-badge entity-link" ${teamKeyAttr(sport, team)}>${tLogo ? `<img src="${esc(tLogo)}" alt="" style="width:16px;height:16px;object-fit:contain">` : ''}${esc(team)}</span>` : ''}`;
    let statsHtml = '';
    let advHtml = '';
    if (!isB) {
      if (hit.isRoster) {
        statsHtml = `<div class="bio-grid"><div><span>Rol / Mevki</span><b>${esc(p.role || '—')}</b></div><div><span>Ülke</span><b>${esc(p.c || '—')}</b></div></div>`;
      } else {
        statsHtml = `<div class="bio-grid stats-drawer">
          <div><span>Maç</span><b>${int(p.m || 0)}</b></div>
          <div><span>Gol</span><b class="gold">${int(p.g || 0)}</b></div>
          <div><span>Asist</span><b>${int(p.a || 0)}</b></div>
          <div><span>Şut</span><b>${int(p.sh || 0)}</b></div>
          <div><span>İsabetli Şut</span><b>${int(p.sot || 0)}</b></div>
          <div><span>Sarı / Kırmızı</span><b>${int(p.yc || 0)} / ${int(p.rc || 0)}</b></div>
          <div><span>Faul Y / A</span><b>${int(p.fc || 0)} / ${int(p.fs || 0)}</b></div>
          <div><span>Ofsayt</span><b>${int(p.off || 0)}</b></div>
          ${(p.sv || p.ga || p.sf) ? `<div><span>Kurtarış / Y.Gol</span><b>${int(p.sv || 0)} / ${int(p.ga || 0)}</b></div>` : ''}
          <div><span>Yedek Giriş</span><b>${int(p.sub || 0)}</b></div>
        </div>`;
      }
    } else {
      const pct = (m, a) => (+a > 0 ? nf((+m / +a) * 100, 1) + '%' : '—');
      statsHtml = `<div class="bio-grid stats-drawer">
        <div><span>Maç / İlk 5</span><b>${int(p.m || 0)} / ${int(p.gs || 0)}</b></div>
        <div><span>Sayı Ort.</span><b class="gold">${p.pts != null ? nf(p.pts, 1) : '—'}</b></div>
        <div><span>PIR Ort.</span><b>${p.pir != null ? nf(p.pir, 1) : '—'}</b></div>
        <div><span>Ribaund Ort.</span><b>${p.reb != null ? nf(p.reb, 1) : '—'}</b></div>
        <div><span>Asist Ort.</span><b>${p.ast != null ? nf(p.ast, 1) : '—'}</b></div>
        <div><span>Dakika Ort.</span><b>${p.min != null ? nf(p.min, 1) : '—'}</b></div>
        <div><span>Top Çalma</span><b>${p.stl != null ? nf(p.stl, 1) : '—'}</b></div>
        <div><span>Top Kaybı</span><b>${p.to != null ? nf(p.to, 1) : '—'}</b></div>
        <div><span>Blok</span><b>${p.blk != null ? nf(p.blk, 1) : '—'}</b></div>
        <div><span>2S %</span><b>${pct(p.p2m, p.p2a)}</b></div>
        <div><span>3S %</span><b>${pct(p.p3m, p.p3a)}</b></div>
        <div><span>SA %</span><b>${pct(p.ftm, p.fta)}</b></div>
      </div>`;
      if (hit.adv) {
        const a = hit.adv;
        advHtml = `<div class="drawer-section"><p class="eyebrow">Gelişmiş Metrikler (EuroLeague API v3)</p><div class="bio-grid stats-drawer">
          <div><span>eFG %</span><b class="gold">${a.efg != null ? nf(a.efg, 1) + '%' : '—'}</b></div>
          <div><span>TS %</span><b class="gold">${a.ts != null ? nf(a.ts, 1) + '%' : '—'}</b></div>
          <div><span>OR %</span><b>${a.orPct != null ? nf(a.orPct, 1) + '%' : '—'}</b></div>
          <div><span>DR %</span><b>${a.drPct != null ? nf(a.drPct, 1) + '%' : '—'}</b></div>
          <div><span>REB %</span><b>${a.rebPct != null ? nf(a.rebPct, 1) + '%' : '—'}</b></div>
          <div><span>AST/TO</span><b>${a.astTo != null ? nf(a.astTo, 2) : '—'}</b></div>
          <div><span>AST %</span><b>${a.astRatio != null ? nf(a.astRatio, 1) + '%' : '—'}</b></div>
          <div><span>TO %</span><b>${a.toRatio != null ? nf(a.toRatio, 1) + '%' : '—'}</b></div>
          ${a.age != null ? `<div><span>Yaş</span><b>${int(a.age)}</b></div>` : ''}
        </div></div>`;
      }
    }
    return `<div class="drawer-top">
      ${kunyePhotoEl(name, '', isB)}
      <div class="drawer-title"><h2>${esc(name)}</h2><div class="kunye-meta-chips">${chips}</div></div>
      <button type="button" class="drawer-close" data-close-drawer aria-label="Kapat">×</button>
    </div>
    <div class="drawer-section"><p class="eyebrow">Sezon İstatistikleri · ${esc(hit.source)}</p>${statsHtml}</div>
    ${advHtml}
    ${team ? `<div class="drawer-section"><button type="button" class="q-pill ${isB ? 'teal' : ''}" ${teamKeyAttr(sport, team)}>Takım Künyesine Git: ${esc(team)} →</button></div>` : ''}`;
  }

  function entityPlayerDrawerHtml(sport, rawName, hintTeam) {
    const isB = sport === 'basketbol';
    const name = isB ? PN.toFirstLast(rawName) : String(rawName || '');
    const key = norm(name);
    const bjkLogo = findLogoAny(sport, BJK);
    // Beşiktaş kadrosunda yoksa doğrudan rakip oyuncu künyesine yönlendir
    const inBjk = isB
      ? (REFS.bPlayers || []).some(x => norm(PN.toFirstLast(x.name)) === key)
      : (REFS.fPlayers || []).some(x => norm(x.name) === key);
    if (!inBjk) {
      const rivalHtml = rivalPlayerDrawerHtml(sport, name, hintTeam);
      if (rivalHtml) return rivalHtml;
    }

    if (!isB) {
      const F = D.futbol;
      const p = (REFS.fPlayers || []).find(x => norm(x.name) === key) || null;
      const matches = ((F && F.matches) || []).slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.No - b.No)));
      const games = [];
      for (const m of matches) {
        const det = F && F.details && F.details[m.date];
        if (!det || !Array.isArray(det.players)) continue;
        const dp = det.players.find(x => norm(x.name) === key);
        if (!dp) continue;
        const s = dp.s || {};
        const rRaw = s['Maç puanı (kaynağa göre)'];
        const rating = rRaw != null && rRaw !== '' && Number.isFinite(+rRaw) ? +rRaw : null;
        const min = s['Dakika'] != null && Number.isFinite(+s['Dakika']) ? +s['Dakika'] : null;
        if (rating == null && (min == null || min === 0)) continue;
        games.push({ m, rating, min, g: +s['Gol'] || 0, a: +s['Asist'] || 0 });
      }
      const ratings = games.map(x => x.rating).filter(v => v != null);
      const totMin = games.reduce((a, x) => a + (x.min || 0), 0);
      const totG = games.reduce((a, x) => a + x.g, 0);
      const totA = games.reduce((a, x) => a + x.a, 0);
      const avg = (p && p.comp && p.comp.all && p.comp.all.ort) || (ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null);
      const hi = ratings.length ? Math.max(...ratings) : null;
      const lo = ratings.length ? Math.min(...ratings) : null;
      const mp = (p && p.comp && p.comp.all && p.comp.all.m) || games.length;
      const bio = (p && p.bio) || {};
      const bioRows = [];
      if (p && p.country) bioRows.push(['Uyruk', esc(p.country)]);
      if (p && p.age != null) bioRows.push(['Yaş', `${p.age}${p.born ? ' · ' + esc(bornLabel(p.born)) : ''}`]);
      if (bio.height) bioRows.push(['Boy', esc(bio.height)]);
      if (bio.foot) bioRows.push(['Ayak', esc(bio.foot)]);
      if (p && p.prevTeam) bioRows.push(['Önceki Kulüp', esc(p.prevTeam)]);
      if (p && p.value) bioRows.push(['Piyasa Değeri', `<span class="gold">${money(p.value)}</span>`]);
      if (p && p.wage) bioRows.push(['Yıllık Maaş', money(p.wage)]);
      if (p && p.feeLabel) bioRows.push(['Bonservis', esc(p.feeLabel)]);
      if (p && p.contract) bioRows.push(['Sözleşme Sonu', esc(contractLabel(p.contract))]);

      const recentHtml = games.slice().reverse().slice(0, 12).map(x => {
        const sc = `${x.m.Atılan}–${x.m.Yenilen}`;
        const stCls = x.rating == null ? '' : x.rating >= 7.5 ? 'good' : x.rating < 6.5 ? 'low' : '';
        return `<div class="kunye-match-row">
          <span class="kunye-match-date">${esc(dayLabel(x.m.date, false))}</span>
          <span class="entity-link" ${teamKeyAttr('futbol', x.m.Rakip)}>${crest(x.m.Rakip, (D.widget && D.widget.logos) || {}, 'sm')}</span>
          <button type="button" class="kunye-match-opp entity-link" ${teamKeyAttr('futbol', x.m.Rakip)}>${esc(x.m.Rakip)} <span class="dim">${x.min != null ? `· ${x.min}'` : ''}${x.g ? ` · ${x.g}G` : ''}${x.a ? ` · ${x.a}A` : ''}</span></button>
          <span class="kunye-match-score entity-link" data-jump-match="futbol:${esc(x.m.date)}" title="Maç detayına git">${esc(sc)} ${esc(x.m.Sonuç || '')}</span>
          <span class="kunye-match-stat ${stCls}">${x.rating != null ? nf(x.rating, 1) : '—'}</span>
        </div>`;
      }).join('') || '<p class="dim small">Maç puanı kaydı bulunamadı.</p>';

      return `<div class="drawer-top">
        ${kunyePhotoEl(name, p && p.photo, false)}
        <div class="drawer-title">
          <h2>${esc(name)}</h2>
          <div class="kunye-meta-chips">
            <span class="kunye-badge gold">Futbol</span>
            ${p && p.no ? `<span class="kunye-badge">#${esc(p.no)}</span>` : ''}
            ${p && p.pos ? `<span class="kunye-badge">${esc(p.pos)}</span>` : ''}
            <span class="kunye-badge entity-link" ${teamKeyAttr('futbol', BJK)}>${bjkLogo ? `<img src="${esc(bjkLogo)}" alt="" style="width:16px;height:16px;object-fit:contain">` : ''}Beşiktaş</span>
            <button type="button" class="kunye-badge gold" data-h2h-open="futbol" data-h2h-name="${esc(name)}" style="cursor:pointer">⚔ Karşılaştır</button>
          </div>
        </div>
        <button type="button" class="drawer-close" data-close-drawer aria-label="Kapat">×</button>
      </div>
      <div class="drawer-section">
        <div class="bio-grid stats-drawer">
          <div><span>Maç</span><b>${int(mp)}</b></div>
          <div><span>Dakika</span><b>${int(totMin)}'</b></div>
          <div><span>Gol / Asist</span><b>${int(totG)} / ${int(totA)}</b></div>
          <div><span>Ort. Puan</span><b class="gold">${avg != null ? nf(avg, 2) : '—'}</b></div>
          <div><span>En Yüksek</span><b>${hi != null ? nf(hi, 1) : '—'}</b></div>
          <div><span>En Düşük</span><b>${lo != null ? nf(lo, 1) : '—'}</b></div>
        </div>
      </div>
${(() => {
        const sum = k => {
          let t = 0, seen = false;
          for (const m of matches) {
            const det = F && F.details && F.details[m.date];
            if (!det || !Array.isArray(det.players)) continue;
            const dp = det.players.find(x => norm(x.name) === key);
            const v = dp && dp.s ? dp.s[k] : null;
            if (v != null && v !== '' && Number.isFinite(+v)) { t += +v; seen = true; }
          }
          return seen ? t : null;
        };
        const arrOf = k => {
          const out = [];
          for (const m of matches) {
            const det = F && F.details && F.details[m.date];
            if (!det || !Array.isArray(det.players)) continue;
            const dp = det.players.find(x => norm(x.name) === key);
            const v = dp && dp.s ? dp.s[k] : null;
            if (v != null && v !== '' && Number.isFinite(+v)) out.push(+v);
          }
          return out;
        };
        const ratio = (n, d) => (n != null && d != null && d > 0) ? `${int(n)}/${int(d)} (${nf((n / d) * 100, 1)}%)` : null;
        const groups = [];
        const pasItems = [
          ['Pas İsabeti', ratio(sum('İsabetli Pas'), sum('Toplam pas'))],
          ['Uzun Pas', ratio(sum('İsabetli uzun pas'), sum('Uzun pas sayısı'))],
          ['Orta İsabeti', ratio(sum('İsabetli orta'), sum('Orta sayısı'))],
        ].filter(x => x[1]);
        if (pasItems.length) groups.push(['Pas & Orta', pasItems]);
        const duelItems = [
          ['Zemin Mücadelesi', ratio(sum('Kazanılan zemin mücadelesi'), sum('Toplam zemin mücadelesi'))],
          ['Hava Topu', ratio(sum('Kazanılan hava topu'), sum('Toplam hava mücadelesi'))],
        ].filter(x => x[1]);
        if (duelItems.length) groups.push(['İkili Mücadele', duelItems]);
        const defItems = [
          ['Müdahale', sum('Top çalma müdahalesi') != null ? int(sum('Top çalma müdahalesi')) : null],
          ['Pas Arası', sum('Pas Arası') != null ? int(sum('Pas Arası')) : null],
          ['Top Kazanma', sum('Top kazanma') != null ? int(sum('Top kazanma')) : null],
          ['Engellenen Şut', sum('Savunmada engellenen şut') != null ? int(sum('Savunmada engellenen şut')) : null],
          ['Faul (Y / A)', (sum('Yapılan faul') != null || sum('Maruz kalınan faul') != null) ? `${int(sum('Yapılan faul') || 0)} / ${int(sum('Maruz kalınan faul') || 0)}` : null],
        ].filter(x => x[1]);
        if (defItems.length) groups.push(['Savunma', defItems]);
        const attItems = [
          ['xG / xA', (sum('Gol Beklentisi (xG)') != null || sum('Asist Beklentisi (xA)') != null) ? `${nf(sum('Gol Beklentisi (xG)') || 0, 2)} / ${nf(sum('Asist Beklentisi (xA)') || 0, 2)}` : null],
          ['Şut İsabeti', ratio(sum('İsabetli Şut'), sum('Toplam Şut'))],
          ['Topla Buluşma', sum('Topla Buluşma') != null ? int(sum('Topla Buluşma')) : null],
        ].filter(x => x[1]);
        if (attItems.length) groups.push(['Hücum & Beklenti', attItems]);
        const distArr = arrOf('Koşu Mesafesi (km)'), spdArr = arrOf('Maksimum Hız (km/sa)');
        const physItems = [
          ['Koşu Ort. / Maks.', distArr.length ? `${nf(distArr.reduce((a, b) => a + b, 0) / distArr.length, 2)} / ${nf(Math.max(...distArr), 2)} km` : null],
          ['Maks. Hız Rekoru', spdArr.length ? `${nf(Math.max(...spdArr), 1)} km/sa` : null],
          ['Kurtarış (C.İçi)', sum('Kurtarış sayısı') != null ? `${int(sum('Kurtarış sayısı'))} (${int(sum('Ceza sahası içinden şut kurtarışı') || 0)})` : null],
          ['xGOT / Eng. Gol', (sum('Karşılaşılan x GOT') != null || sum('Engellenen Gol') != null) ? `${nf(sum('Karşılaşılan x GOT') || 0, 2)} / ${nf(sum('Engellenen Gol') || 0, 2)}` : null],
        ].filter(x => x[1]);
        if (physItems.length) groups.push(['Fiziksel & Kaleci', physItems]);
        if (!groups.length) return '';
        return `<div class="drawer-section"><p class="eyebrow">Sezonluk Gelişmiş Metrikler</p><div class="p39-groups">${groups.map(([gt, items]) => `<div class="p39-group"><span class="p39-title">${esc(gt)}</span><div class="bio-grid stats-drawer">${items.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}</div></div>`).join('')}</div></div>`;
      })()}
      ${(() => { const PA = window.ProAnaliz; const rd = PA ? PA.computeFootballRadar(name, D) : null; return rd ? `<div class="drawer-section">${PA.renderRadarCardHtml(rd)}</div>` : ''; })()}
      ${ratings.length >= 2 ? `<div class="drawer-section"><div class="kunye-spark-box"><div><span class="eyebrow">Form Trendi (Maç Puanları)</span><div class="small dim">${ratings.length} puanlanmış maç · son maç sağda</div></div>${hmSparklineSvg(ratings, 5.5, 9.0, 'futbol')}</div></div>` : ''}
      ${bioRows.length ? `<div class="drawer-section"><p class="eyebrow">Kimlik &amp; Sözleşme</p><div class="bio-grid">${bioRows.map(([k, v]) => `<div><span>${esc(k)}</span><b>${v}</b></div>`).join('')}</div></div>` : ''}
      <div class="drawer-section"><div class="drawer-head-row"><p class="eyebrow">Son Maçlar</p><span class="small dim">Rakibe veya skora tıklayın</span></div><div class="kunye-match-list">${recentHtml}</div></div>`;
    }

    // Basketbol oyuncusu
    const B = D.basketbol;
    const p = (REFS.bPlayers || []).find(x => norm(PN.toFirstLast(x.name)) === key) || null;
    const matchByNo = new Map(((B && B.matches) || []).map(m => [+m.no, m]));
    const games = [];
    if (p && Array.isArray(p.games)) {
      for (const g of p.games) {
        if (String(g['Dakika'] || '').toUpperCase() === 'DNP' || String(g['Sayı'] || '').toUpperCase() === 'DNP') continue;
        const m = matchByNo.get(+g['S.N.']);
        if (!m) continue;
        games.push({ m, g, pts: +g['Sayı'] || 0, reb: +g['Total'] || 0, ast: +g['AST'] || 0, pir: +g['PIR'] || 0, min: g['Dakika'] || '—' });
      }
      games.sort((a, b) => (a.m.date < b.m.date ? -1 : a.m.date > b.m.date ? 1 : (a.m.no - b.m.no)));
    }
    const st = (p && p._stats) || {};
    const ptsArr = games.map(x => x.pts);
    const hiPts = ptsArr.length ? Math.max(...ptsArr) : null;
    const bioRows = [];
    if (p && p.country) bioRows.push(['Uyruk', esc(p.country)]);
    if (p && p.born) bioRows.push(['Doğum', esc(bornLabel(p.born))]);
    if (p && p.height) bioRows.push(['Boy', esc(p.height)]);
    if (p && p.career) {
      const careerTxt = Array.isArray(p.career)
        ? [...new Set(p.career.slice().reverse().map(c => (typeof c === 'string' ? c : (c && c.team ? `${c.team}${c.season ? ` (${c.season})` : ''}` : ''))).filter(Boolean))].slice(0, 6).join(' · ')
        : String(p.career).slice(0, 120);
      if (careerTxt) bioRows.push(['Kariyer', esc(careerTxt)]);
    }

    const recentHtml = games.slice().reverse().slice(0, 12).map(x => {
      const sc = `${x.m.pts}–${x.m.opp}`;
      const stCls = x.pir >= 18 ? 'good' : x.pir < 5 ? 'low' : '';
      return `<div class="kunye-match-row">
        <span class="kunye-match-date">${esc(dayLabel(x.m.date, false))}</span>
        <span class="entity-link" ${teamKeyAttr('basketbol', x.m.rival)}>${crest(x.m.rival, (D.widget && D.widget.logosB) || {}, 'sm')}</span>
        <button type="button" class="kunye-match-opp entity-link" ${teamKeyAttr('basketbol', x.m.rival)}>${esc(x.m.rival)} <span class="dim">· ${esc(x.min)} · ${x.reb}R ${x.ast}A</span></button>
        <span class="kunye-match-score entity-link" data-jump-match="basketbol:${esc(x.m.no)}" title="Maç detayına git">${esc(sc)} ${esc(x.m.res || '')}</span>
        <span class="kunye-match-stat ${stCls}">${x.pts}s · ${x.pir}P</span>
      </div>`;
    }).join('') || '<p class="dim small">Bu oyuncu için maç kaydı bulunamadı.</p>';

    return `<div class="drawer-top">
      ${kunyePhotoEl(name, p && p.photo, true)}
      <div class="drawer-title">
        <h2>${esc(name)}</h2>
        <div class="kunye-meta-chips">
          <span class="kunye-badge teal">Basketbol</span>
          ${p && p.no ? `<span class="kunye-badge">#${esc(p.no)}</span>` : ''}
          ${p && p.pos ? `<span class="kunye-badge">${esc(p.pos)}</span>` : ''}
          <span class="kunye-badge entity-link" ${teamKeyAttr('basketbol', BJK)}>${bjkLogo ? `<img src="${esc(bjkLogo)}" alt="" style="width:16px;height:16px;object-fit:contain">` : ''}Beşiktaş</span>
          <button type="button" class="kunye-badge teal" data-h2h-open="basketbol" data-h2h-name="${esc(name)}" style="cursor:pointer">⚔ Karşılaştır</button>
        </div>
      </div>
      <button type="button" class="drawer-close" data-close-drawer aria-label="Kapat">×</button>
    </div>
    <div class="drawer-section">
      <div class="bio-grid stats-drawer">
        <div><span>Maç</span><b>${int(st.games || games.length)}</b></div>
        <div><span>Sayı Ort.</span><b class="gold">${st.avgPts != null ? nf(st.avgPts, 1) : '—'}</b></div>
        <div><span>Ribaund Ort.</span><b>${st.avgReb != null ? nf(st.avgReb, 1) : '—'}</b></div>
        <div><span>Asist Ort.</span><b>${st.avgAst != null ? nf(st.avgAst, 1) : '—'}</b></div>
        <div><span>PIR Ort.</span><b>${st.avgPir != null ? nf(st.avgPir, 1) : '—'}</b></div>
        <div><span>En Yüksek Sayı</span><b>${hiPts != null ? int(hiPts) : '—'}</b></div>
      </div>
    </div>
    ${(() => { const PA = window.ProAnaliz; const rd = PA ? PA.computeBasketRadar(name, D) : null; return rd ? `<div class="drawer-section">${PA.renderRadarCardHtml(rd)}</div>` : ''; })()}
    ${ptsArr.length >= 2 ? `<div class="drawer-section"><div class="kunye-spark-box"><div><span class="eyebrow">Form Trendi (Sayı)</span><div class="small dim">${ptsArr.length} maç · son maç sağda</div></div>${hmSparklineSvg(ptsArr, 0, 26, 'basketbol')}</div></div>` : ''}
    ${bioRows.length ? `<div class="drawer-section"><p class="eyebrow">Oyuncu Bilgileri</p><div class="bio-grid">${bioRows.map(([k, v]) => `<div><span>${esc(k)}</span><b>${v}</b></div>`).join('')}</div></div>` : ''}
    <div class="drawer-section"><div class="drawer-head-row"><p class="eyebrow">Son Maçlar</p><span class="small dim">Rakibe veya skora tıklayın</span></div><div class="kunye-match-list">${recentHtml}</div></div>`;
  }

  function entityTeamDrawerHtml(sport, teamName) {
    const isB = sport === 'basketbol';
    const key = norm(teamName);
    const standingSrc = isB ? ((D.basketbol && D.basketbol.standings) || []) : ((D.futbol && D.futbol.standings) || []);
    const foundTables = [];
    for (const tbl of standingSrc) {
      const row = (tbl.rows || []).find(r => norm(r.team) === key || (isBJK(teamName) && isBJK(r.team)));
      if (row) foundTables.push({ name: tbl.name, row });
    }
    const primaryTour = foundTables[0] ? foundTables[0].name : (isB ? 'EuroLeague' : 'Süper Lig');

    // Matches vs Beşiktaş (or BJK's recent matches if Beşiktaş itself)
    const isSelf = isBJK(teamName);
    let relMatches = [];
    if (!isB) {
      const M = (D.futbol && D.futbol.matches) || [];
      relMatches = M.filter(m => isSelf || norm(m.Rakip).includes(key) || key.includes(norm(m.Rakip))).slice().sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 10).map(m => ({
        date: m.date, opp: isSelf ? m.Rakip : BJK, score: `${m.Atılan}–${m.Yenilen}`, res: m.Sonuç, org: m.Organizasyon, key: m.date,
      }));
    } else {
      const M = (D.basketbol && D.basketbol.matches) || [];
      relMatches = M.filter(m => isSelf || norm(m.rival).includes(key) || key.includes(norm(m.rival))).slice().sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 10).map(m => ({
        date: m.date, opp: isSelf ? m.rival : BJK, score: `${m.pts}–${m.opp}`, res: m.res, org: m.org, key: String(m.no),
      }));
    }

    const tablesHtml = foundTables.length ? foundTables.map(ft => {
      const r = ft.row;
      return `<div class="comp-card all">
        <div class="drawer-head-row"><span class="tour-pill">${tourLogo(ft.name, 'sm')}${esc(ft.name)}</span><span class="kunye-badge ${isB ? 'teal' : 'gold'}">#${esc(r.pos ?? '—')}</span></div>
        <div class="comp-grid">
          <div><b>${esc(r.p ?? '—')}</b><small>O</small></div>
          <div><b>${esc(r.w ?? '—')}</b><small>G</small></div>
          <div><b>${esc(isB ? (r.l ?? '—') : (r.d ?? '—'))}</b><small>${isB ? 'M' : 'B'}</small></div>
          <div><b>${esc(isB ? (r.av ?? r.diff ?? '—') : (r.l ?? '—'))}</b><small>${isB ? 'AV' : 'M'}</small></div>
          <div><b class="gold">${esc(isB ? (r.pct != null ? nf(+r.pct * 100, 0) + '%' : '—') : (r.pts ?? '—'))}</b><small>${isB ? 'G%' : 'P'}</small></div>
        </div>
      </div>`;
    }).join('') : '<p class="dim small">Bu takım için yerel puan durumu satırı bulunamadı.</p>';

    const map = isB ? ((D.widget && D.widget.logosB) || {}) : ((D.widget && D.widget.logos) || {});
    const matchesHtml = relMatches.length ? relMatches.map(m => `<div class="kunye-match-row">
      <span class="kunye-match-date">${esc(dayLabel(m.date, false))}</span>
      <span class="entity-link" ${teamKeyAttr(sport, m.opp)}>${crest(m.opp, map, 'sm')}</span>
      <button type="button" class="kunye-match-opp entity-link" ${teamKeyAttr(sport, m.opp)}>${esc(m.opp)} <span class="dim">${tourLogo(m.org, 'sm')} ${esc(m.org || '')}</span></button>
      <span class="kunye-match-score entity-link" data-jump-match="${esc(sport + ':' + m.key)}" title="Maç detayına git">${esc(m.score)}</span>
      <span class="kunye-match-stat">${badge(m.res, 'sm')}</span>
    </div>`).join('') : '<p class="dim small">Beşiktaş ile kayıtlı maç bulunamadı.</p>';

    // Ev / Deplasman / Genel ayrımı (ücretsiz API fikstürlerinden hesaplanan splits)
    const splitObj = findSplitRow(sport, isB ? 'E' : null, teamName);
    let splitsHtml = '';
    if (splitObj) {
      const box = (lbl, b) => {
        if (!b || !b.m) return '';
        const diff = isB ? (b.diff ?? ((b.pf || 0) - (b.pa || 0))) : ((b.gf || 0) - (b.ga || 0));
        return `<div class="split-card"><span class="eyebrow">${lbl}</span><b>${b.m} maç · ${b.w}G${!isB ? ' ' + b.d + 'B' : ''} ${b.l}M</b><small>${isB ? `${b.pf}–${b.pa}` : `${b.gf}–${b.ga}`} (${diff > 0 ? '+' + diff : diff})</small></div>`;
      };
      splitsHtml = `<div class="drawer-section"><p class="eyebrow">Genel / İç Saha / Deplasman${splitObj.form ? ' · Form: ' + esc(splitObj.form) : ''}</p><div class="split-grid">${box('Genel', splitObj.all)}${box('İç Saha', splitObj.home)}${box('Deplasman', splitObj.away)}</div></div>`;
    }

    // Takım gelişmiş istatistikleri
    let teamAdvHtml = '';
    if (!isB && D.ligf) {
      let lt = null;
      for (const k of ['sl', 'uel']) {
        const L = D.ligf[k];
        if (!L || !Array.isArray(L.teams)) continue;
        lt = L.teams.find(t => norm(t.team) === key || (isSelf && isBJK(t.team)) || (key.length >= 5 && (norm(t.team).includes(key) || key.includes(norm(t.team)))));
        if (lt) break;
      }
      if (lt && lt.sum) {
        const s = lt.sum;
        const items = [];
        for (const [k, l] of [['xG', 'xG'], ['xGA', 'xGA'], ['xPuan', 'xPuan'], ['Şut', 'Şut'], ['İsabetli şut', 'İsabetli Şut'], ['Net fırsat', 'Net Fırsat'], ['Topa sahip %', 'Topa Sahip %'], ['Pas', 'Pas'], ['Koşu (km)', 'Koşu (km)']]) {
          if (typeof s[k] === 'number') items.push(`<div><span>${esc(l)}</span><b>${/%/.test(k) && lt.m ? nf(s[k] / lt.m, 1) + '%' : (Number.isInteger(s[k]) ? int(s[k]) : nf(s[k], 1))}</b></div>`);
        }
        if (items.length) teamAdvHtml = `<div class="drawer-section"><p class="eyebrow">Takım Gelişmiş İstatistikleri</p><div class="bio-grid stats-drawer">${items.join('')}</div></div>`;
      }
    } else if (isB) {
      const adv = findBasketTeamAdv(teamName);
      if (adv) {
        teamAdvHtml = `<div class="drawer-section"><p class="eyebrow">Gelişmiş Verimlilik (EuroLeague API v3)</p><div class="bio-grid stats-drawer">
          <div><span>eFG %</span><b class="gold">${adv.efg != null ? nf(adv.efg, 1) + '%' : '—'}</b></div>
          <div><span>TS %</span><b class="gold">${adv.ts != null ? nf(adv.ts, 1) + '%' : '—'}</b></div>
          <div><span>OR %</span><b>${adv.orPct != null ? nf(adv.orPct, 1) + '%' : '—'}</b></div>
          <div><span>DR %</span><b>${adv.drPct != null ? nf(adv.drPct, 1) + '%' : '—'}</b></div>
          <div><span>REB %</span><b>${adv.rebPct != null ? nf(adv.rebPct, 1) + '%' : '—'}</b></div>
          <div><span>AST / TO</span><b>${adv.astTo != null ? nf(adv.astTo, 2) : '—'}</b></div>
          <div><span>AST %</span><b>${adv.astRatio != null ? nf(adv.astRatio, 1) + '%' : '—'}</b></div>
          <div><span>TO %</span><b>${adv.toRatio != null ? nf(adv.toRatio, 1) + '%' : '—'}</b></div>
        </div></div>`;
      }
    }

    // Tam rakip kadrosu & oyuncu istatistikleri (her oyuncu tıklanabilir!)
    let squadHtml = '';
    const mTeam = tn => {
      const k2 = norm(tn);
      return k2 === key || (isSelf && isBJK(tn)) || (key.length >= 5 && (k2.includes(key) || key.includes(k2)));
    };
    if (!isB && D.apiF && Array.isArray(D.apiF.players)) {
      const ps = D.apiF.players.filter(p => mTeam(p.team)).sort((a, b) => (b.g || 0) - (a.g || 0) || (b.m || 0) - (a.m || 0));
      if (ps.length) {
        squadHtml = `<div class="drawer-section"><p class="eyebrow">Kadro &amp; Oyuncu İstatistikleri (${ps.length})</p><div class="roster-box tall">${ps.slice(0, 40).map(p => `<div class="roster-row"><span class="roster-name entity-link" ${playerKeyAttr('futbol', p.name)} data-player-team="${esc(p.team || '')}">${esc(p.name)}</span><span class="roster-role">${p.pos ? esc(p.pos) + ' · ' : ''}${p.m || 0} maç · ${p.g || 0}G ${p.a || 0}A</span></div>`).join('')}</div></div>`;
      }
    } else if (isB) {
      const seenP = new Set();
      const ps = [];
      for (const arr of [D.ligb && D.ligb.el && D.ligb.el._players, D.ligb && D.ligb.bsl && D.ligb.bsl._players, D.apiB && D.apiB.players]) {
        if (!Array.isArray(arr)) continue;
        for (const p of arr) {
          if (!mTeam(p.team)) continue;
          const nm = PN.toFirstLast(p.name);
          const pk = norm(nm);
          if (!pk || seenP.has(pk)) continue;
          seenP.add(pk);
          ps.push({ ...p, name: nm });
        }
      }
      ps.sort((a, b) => (b.pts || 0) - (a.pts || 0));
      if (ps.length) {
        squadHtml = `<div class="drawer-section"><p class="eyebrow">Kadro &amp; Oyuncu İstatistikleri (${ps.length})</p><div class="roster-box tall">${ps.slice(0, 30).map(p => `<div class="roster-row"><span class="roster-name entity-link" ${playerKeyAttr('basketbol', p.name)} data-player-team="${esc(p.team || '')}">${esc(p.name)}</span><span class="roster-role">${p.m || 0} maç · ${nf(p.pts, 1)} sayı · ${nf(p.reb, 1)} rib · ${nf(p.ast, 1)} ast</span></div>`).join('')}</div></div>`;
      }
    }

    return `<div class="drawer-top">
      ${kunyeLogoEl(sport, teamName)}
      <div class="drawer-title">
        <h2>${esc(teamName)}</h2>
        <div class="kunye-meta-chips">
          <span class="tour-pill">${tourLogo(primaryTour, 'sm')}${esc(primaryTour)}</span>
          <span class="kunye-badge ${isB ? 'teal' : 'gold'}">${isB ? 'Basketbol' : 'Futbol'}</span>
          ${!isSelf ? `<button type="button" class="kunye-badge ${isB ? 'teal' : 'gold'}" data-team-h2h-open="${sport}" data-team-h2h-rival="${esc(teamName)}" style="cursor:pointer">⚔ BJK ile Kıyasla</button>` : ''}
        </div>
      </div>
      <button type="button" class="drawer-close" data-close-drawer aria-label="Kapat">×</button>
    </div>
    <div class="drawer-section"><p class="eyebrow">Lig Sıralaması</p><div class="comp-grid-wrap">${tablesHtml}</div></div>
    ${splitsHtml}
    ${teamAdvHtml}
    ${squadHtml}
    <div class="drawer-section"><div class="drawer-head-row"><p class="eyebrow">${isSelf ? 'Son Beşiktaş Maçları' : 'Beşiktaş ile Maçlar'}</p><span class="small dim">Skora tıklayarak maç detayını açın</span></div><div class="kunye-match-list">${matchesHtml}</div></div>`;
  }

  // ---------- ÇEKMECE (oyuncu / kulüp detayı) ----------
  let lastFocus = null;
  function drawerContent() {
    const dr = state.drawer;
    if (!dr) return '';
    if (dr.type === 'briefing') return window.ProAnaliz ? window.ProAnaliz.renderPreMatchBriefingHtml(D, dr.sport, dr.rival) : '';
    if (dr.type === 'kupa') return kupaDrawerHtml(dr.id);
    if (dr.type === 'match') return matchCenterDrawerHtml(dr.sport, dr.key);
    if (dr.type === 'eplayer') return entityPlayerDrawerHtml(dr.sport, dr.name, dr.team || '');
    if (dr.type === 'eteam') return entityTeamDrawerHtml(dr.sport, dr.team);
    if (dr.type === 'fplayer') return fPlayerDrawerHtml(dr.i);
    if (dr.type === 'bplayer') return bPlayerDrawerHtml(dr.i);
    if (dr.type === 'fclub' || dr.type === 'bclub') return clubDrawerHtml(dr.type, dr.key, dr.team);
    return '';
  }
  function renderDrawer() {
    const root = $('#drawer-root');
    if (!root) return;
    if (!state.drawer) {
      root.hidden = true; root.innerHTML = '';
      document.body.classList.remove('drawer-open');
      return;
    }
    const backBtn = state.drawerHistory.length
      ? `<div class="drawer-nav-bar"><button type="button" class="drawer-back" data-drawer-back>← Geri</button><span class="small dim">${state.drawerHistory.length} önceki görünüm</span></div>`
      : '';
    root.hidden = false;
    root.innerHTML = `<div class="drawer-backdrop" data-close-drawer></div><aside class="drawer" role="dialog" aria-modal="true" aria-label="Detay paneli"><div class="drawer-inner">${backBtn}${drawerContent()}</div></aside>`;
    document.body.classList.add('drawer-open');
  }
  function openDrawer(dr, pushHistory = false) {
    if (!state.drawer) lastFocus = document.activeElement;
    else if (pushHistory) state.drawerHistory.push(state.drawer);
    else state.drawerHistory = [];
    state.drawer = dr;
    if (dr.type === 'fclub' || dr.type === 'bclub') state.searches.clubRoster = '';
    renderDrawer();
    const close = $('.drawer .drawer-close'); if (close) close.focus();
  }
  function closeDrawer() {
    if (!state.drawer) return;
    state.drawer = null;
    state.drawerHistory = [];
    renderDrawer();
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus(); } catch (e) { } }
  }

  // ---------- ARAMA BÖLGELERİ ----------
  const SEARCH_REGIONS = {
    fSquad: () => fsquadRegion(),
    bSquad: () => bSquadRegion(),
    bFix: () => bFixRegion(),
    flig: () => ligFSearchRegion(),
    kupa: () => kupaMaclarRegion(),
    blig: () => ligBSearchRegion(),
    blPlayers: () => blPlayersRegion(),
    apiFFixture: () => apiFFixtureRegion(),
    apiFPlayer: () => apiFPlayersRegion(),
    apiBFixture: () => apiBFixtureRegion(),
    apiBPlayer: () => apiBPlayersRegion(),
    clubRoster: () => clubRosterRegion(),
  };
  function cssEsc(s) { return String(s).replace(/["\\]/g, '\\$&'); }
  function updateSearchRegion(key) {
    const fn = SEARCH_REGIONS[key];
    if (fn) document.querySelectorAll('[data-search-out="' + cssEsc(key) + '"]').forEach(el => { el.innerHTML = fn(); });
    if (key === 'flig') { const rest = $('#flig-rest'); if (rest) rest.hidden = !!sq('flig').trim(); }
    if (key === 'blig') { const rest = $('#blig-rest'); if (rest) rest.hidden = !!sq('blig').trim(); }
    const inp = document.querySelector('[data-search="' + cssEsc(key) + '"]');
    if (inp) { const btn = inp.closest('.search-box') && inp.closest('.search-box').querySelector('.search-clear'); if (btn) btn.hidden = !inp.value; }
  }

  // ---------- İSKELET / YÖNLENDİRME ----------
  function updateChrome() {
    document.querySelectorAll('#tabs .tab').forEach(b => {
      const on = b.dataset.tab === state.tab;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.setAttribute('aria-current', on ? 'page' : 'false');
    });
    const pill = $('#sync-pill'); const txt = $('#sync-text');
    const idx = D.index; const errs = warningsList();
    if (pill) pill.classList.remove('warn', 'err', 'ok');
    const fresh = dataFreshness();
    if (!idx) { if (txt) txt.textContent = 'Veri durumu bilinmiyor'; if (pill) pill.classList.add('err'); }
    else {
      const suffix = fresh.cls === 'stale' ? ' · Güncelleme gecikmeli' : '';
      if (txt) txt.textContent = 'Son güncelleme · ' + dayTimeLabel(idx.updated) + suffix;
      if (pill) {
        pill.classList.add((errs.length || fresh.cls === 'stale') ? 'warn' : 'ok');
        pill.title = errs.length ? `${errs.length} uyarı — Anasayfa'da ayrıntılı` : (fresh.cls === 'stale' ? 'Veri 24 saatten eski' : 'Tüm kaynaklar sağlıklı');
      }
    }
    const fs = $('#footer-sync');
    if (fs) {
      const sf = idx && idx.seasons && idx.seasons.futbol && idx.seasons.futbol[0];
      const sb = idx && idx.seasons && idx.seasons.basketbol && idx.seasons.basketbol[0];
      const s = idx && idx.seasons ? ` · Futbol ${(sf && sf.matches) ?? '—'} maç · Basketbol ${(sb && sb.matches) ?? '—'} maç (${sb && sb.players ? sb.players + ' oyuncu' : '—'})` : '';
      fs.textContent = idx ? `Son senkronizasyon: ${dayTimeLabel(idx.updated)}${s} · Doğrulama: ${errs.length ? errs.length + ' uyarı' : '0 hata'} · v2.0` : '';
    }
    const crestEl = $('#brand-crest');
    if (crestEl && D.widget && !crestEl.dataset.done) {
      const url = findLogo(BJK, D.widget.logos || {});
      if (url) { crestEl.innerHTML = `<img alt="" src="${esc(url)}" onerror="this.remove()"><span>BJK</span>`; crestEl.dataset.done = '1'; }
    }
  }

  function render() {
    const view = $('#view');
    try {
      let html = '';
      if (state.tab === 'genel') html = renderOverview();
      else if (state.tab === 'futbol') html = renderFutbol();
      else if (state.tab === 'basketbol') html = renderBasketbol();
      else if (state.tab === 'futbol-ligleri') html = renderFutbolLigi();
      else if (state.tab === 'basketbol-ligleri') html = renderBasketbolLigi();
      else if (state.tab === 'canli') html = renderCanli();
      view.innerHTML = html;
      if (state.tab === 'futbol' && state.fSubTab === 'matrix') mountMatrixTable('futbol');
      else if (state.tab === 'basketbol' && state.bSubTab === 'matrix') mountMatrixTable('basketbol');
      hideHmTooltip();
      view.classList.remove('view-enter');
      void view.offsetWidth;
      view.classList.add('view-enter');
      document.documentElement.dataset.ready = '1';
    } catch (err) {
      view.innerHTML = `<div class="card warn-card"><h3>Görüntüleme hatası</h3><p class="small">${esc(err && err.message)}</p></div>`;
      document.documentElement.dataset.ready = 'error';
      throw err;
    }
    updateChrome();
  }

  function tabFromHash() {
    const h = (location.hash || '').replace(/^#/, '');
    return TABS.includes(h) ? h : null;
  }
  function setTab(tab) {
    if (!TABS.includes(tab)) return;
    state.tab = tab;
    state.drawer = null; renderDrawer();
    if (location.hash !== '#' + tab) history.replaceState(null, '', '#' + tab);
    render();
    if (window.scrollTo) window.scrollTo({ top: 0, behavior: 'auto' });
    const active = document.querySelector('#tabs .tab.active');
    if (active && active.scrollIntoView) { try { active.scrollIntoView({ inline: 'center', block: 'nearest' }); } catch (e) { } }
  }

  function showBannerErr() {
    const b = $('#banner');
    if (b && loadErrors.length) {
      b.hidden = false;
      b.innerHTML = `<div class="banner-card warn"><b>Bazı veri dosyaları yüklenemedi:</b><ul>${loadErrors.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
    }
  }

  let refreshing = false;
  async function refreshData() {
    if (refreshing) return;
    refreshing = true;
    const btn = document.querySelector('[data-action="refresh"]');
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spin-sm" aria-hidden="true"></span> Yenileniyor…'; }
    try {
      await loadAll(true);
      state.refreshedAt = Date.now();
      state.apiFLimit = 100; state.apiBLimit = 100; state.blPlayersLimit = 120;
      render();
      if (state.drawer) renderDrawer();
      showBannerErr();
      if (btn) { btn.disabled = false; btn.innerHTML = '<span aria-hidden="true">↻</span> Canlı Yenile'; }
    } catch (e) {
      loadErrors.push('Yenileme hatası: ' + (e && e.message));
      refreshing = false;
      if (btn) { btn.disabled = false; btn.innerHTML = '<span aria-hidden="true">↻</span> Canlı Yenile'; }
      render();
    }
    refreshing = false;
  }

  // ---------- OLAY DİNLEYİCİLERİ ----------
  function chartHit(e) {
    return e.target && e.target.closest ? e.target.closest('[data-chart][data-i]') : null;
  }
  function handleChartHit(t) {
    if (!t) return false;
    const i = +t.dataset.i;
    if (t.dataset.chart === 'trendf') showTrendTip(i);
    else if (t.dataset.chart === 'basket') showBasketTip(i);
    else if (t.dataset.chart === 'scatter') showScatterTip(i);
    return true;
  }

  document.addEventListener('click', e => {
    const t = e.target;
    if (!t || !t.closest) return;
    const clear = t.closest('[data-clear-search]');
    if (clear) {
      const key = clear.dataset.clearSearch;
      state.searches[key] = '';
      const inp = document.querySelector('[data-search="' + cssEsc(key) + '"]');
      if (inp) { inp.value = ''; inp.focus(); }
      updateSearchRegion(key);
      return;
    }
    if (handleChartHit(chartHit(e))) return;
    if (t.closest('#back-to-top')) {
      const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
      return;
    }
    const qp = t.closest('[data-quick]');
    if (qp) {
      const qk = qp.dataset.quick;
      if (qk === 'f-matrix') { state.fSubTab = 'matrix'; setTab('futbol'); }
      else if (qk === 'f-economy') { state.fSubTab = 'overview'; setTab('futbol'); setTimeout(() => { const el = $('#f-economy'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 60); }
      else if (qk === 'b-upcoming') { state.bSubTab = 'overview'; setTab('basketbol'); setTimeout(() => { const el = $('#bsl-upcoming'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 60); }
      else if (qk === 'lig-compare') { setTab('futbol-ligleri'); }
      return;
    }
    const fsub = t.closest('[data-f-subtab]'); if (fsub) { state.fSubTab = fsub.dataset.fSubtab; render(); return; }
    const bsub = t.closest('[data-b-subtab]'); if (bsub) { state.bSubTab = bsub.dataset.bSubtab; render(); return; }
    const hmfm = t.closest('[data-hmf-metric]'); if (hmfm) { state.hmF.metric = hmfm.dataset.hmfMetric; const row = hmfm.closest('.hm-metric-pills'); if (row) row.querySelectorAll('.chip').forEach(c => c.classList.toggle('active', c === hmfm)); mountMatrixTable('futbol'); return; }
    const mcft = t.closest('[data-mcf-tab]'); if (mcft) { state.mcfTab = mcft.dataset.mcfTab; renderDrawer(); return; }
    const mcfs = t.closest('[data-mcf-sort]'); if (mcfs) { toggleSort(state.mcfSort, mcfs.dataset.mcfSort, mcfs.dataset.mcfSort !== 'name'); renderDrawer(); return; }
    const hmfc = t.closest('[data-hmf-comp]'); if (hmfc) { state.hmF.comp = hmfc.dataset.hmfComp; t.closest('.chips').querySelectorAll('.chip').forEach(c => c.classList.toggle('active', c === hmfc)); mountMatrixTable('futbol'); return; }
    const hmbc = t.closest('[data-hmb-comp]'); if (hmbc) { state.hmB.comp = hmbc.dataset.hmbComp; t.closest('.chips').querySelectorAll('.chip').forEach(c => c.classList.toggle('active', c === hmbc)); mountMatrixTable('basketbol'); return; }
    const hmbm = t.closest('[data-hmb-metric]'); if (hmbm) { state.hmB.metric = hmbm.dataset.hmbMetric; render(); return; }
    const hmrs = t.closest('[data-hm-reset]');
    if (hmrs) {
      if (hmrs.dataset.hmReset === 'futbol') state.hmF = { comp: 'all', pos: 'all', sort: 'avg', scope: 'squad', q: '' };
      else state.hmB = { comp: 'all', pos: 'all', sort: 'avg', metric: 'pts', q: '' };
      render(); return;
    }
    const hmexp = t.closest('[data-hm-export]'); if (hmexp) { exportMatrixCsv(hmexp.dataset.hmExport); return; }
    const hmJump = t.closest('th[data-match-jump]');
    if (hmJump) {
      const tbl = hmJump.closest('.hm-table');
      const sp = tbl && tbl.dataset.hmSport;
      const mKey = hmJump.dataset.matchJump;
      if (sp && mKey) openMatchCenter(sp, mKey, !!state.drawer);
      return;
    }
    const hmTd = t.closest('.hm-cell');
    if (hmTd && hmTd._hmInfo) {
      if (hmFocusedCell) hmFocusedCell.classList.remove('hm-cell-focus');
      hmFocusedCell = hmTd;
      hmTd.classList.add('hm-cell-focus');
      showHmTooltip(hmTd, e);
      return;
    }
    const tab = t.closest('[data-tab]'); if (tab) { setTab(tab.dataset.tab); return; }
    const goto = t.closest('[data-goto]'); if (goto) { setTab(goto.dataset.goto); return; }
    const kpt = t.closest('[data-kupa-tur]'); if (kpt) { state.kupaTur = kpt.dataset.kupaTur; updateSearchRegion('kupa'); return; }
    const kpm = t.closest('[data-open-kupa]'); if (kpm) { openDrawer({ type: 'kupa', id: kpm.dataset.openKupa }, !!state.drawer); return; }
    const lf = t.closest('[data-lig-f]'); if (lf) { state.ligF = lf.dataset.ligF; state.fLeader = 0; state.fScatter[lf.dataset.ligF] = state.fScatter[lf.dataset.ligF] || { x: 'xG', y: 'Atılan' }; render(); return; }
    const lb = t.closest('[data-lig-b]'); if (lb) { state.ligB = lb.dataset.ligB; state.blMetric = 'pts'; state.blSort = { key: 'pts', dir: -1 }; state.blPlayersLimit = 120; render(); return; }
    const ff = t.closest('[data-filter-f]'); if (ff) { state.filterF = ff.dataset.filterF; render(); return; }
    const fb = t.closest('[data-filter-b]'); if (fb) { state.filterB = fb.dataset.filterB; render(); return; }
    const bfx = t.closest('[data-bfix-filter]'); if (bfx) { state.bFixFilter = bfx.dataset.bfixFilter; render(); return; }
    const ftrend = t.closest('[data-ftrend]'); if (ftrend) { state.fTrend = ftrend.dataset.ftrend; render(); return; }
    const fmode = t.closest('[data-fmetric-mode]'); if (fmode) { state.fMetricMode = fmode.dataset.fmetricMode; render(); return; }
    const bmode = t.closest('[data-bmode]'); if (bmode) { state.bSquadMode = bmode.dataset.bmode; render(); return; }
    const ltab = t.closest('[data-leader-tab]'); if (ltab) { if (ltab.dataset.leaderTab === 'futbol') state.leaderF = +ltab.dataset.i || 0; else state.leaderB = +ltab.dataset.i || 0; render(); return; }
    const sfs = t.closest('[data-sort-fs]'); if (sfs) { const k = sfs.dataset.sortFs; toggleSort(state.fSquadSort, k, !['name', 'pos', 'country', 'contract', 'prevTeam'].includes(k)); updateSearchRegion('fSquad'); return; }
    const sbs = t.closest('[data-sort-bs]'); if (sbs) { const k = sbs.dataset.sortBs; toggleSort(state.bSquadSort, k, !['name', 'pos', 'country'].includes(k)); updateSearchRegion('bSquad'); return; }
    const sbl = t.closest('[data-sort-bl]'); if (sbl) { const k = sbl.dataset.sortBl; toggleSort(state.blSort, k, !['name', 'team'].includes(k)); updateSearchRegion('blPlayers'); return; }
    const saf = t.closest('[data-sort-apif]'); if (saf) { const k = saf.dataset.sortApif; toggleSort(state.apiFPlayerSort, k, !['name', 'team', 'lg', 'pos'].includes(k)); updateSearchRegion('apiFPlayer'); return; }
    const sab = t.closest('[data-sort-apib]'); if (sab) { const k = sab.dataset.sortApib; toggleSort(state.apiBPlayerSort, k, !['name', 'team'].includes(k)); updateSearchRegion('apiBPlayer'); return; }
    const apiffx = t.closest('[data-apif-fx-filter]'); if (apiffx) { state.apiFFixtureFilter = apiffx.dataset.apifFxFilter; render(); return; }
    const apibfx = t.closest('[data-apib-fx-filter]'); if (apibfx) { state.apiBFixtureFilter = apibfx.dataset.apibFxFilter; render(); return; }
    const fpo = t.closest('[data-open-fplayer]'); if (fpo) { openDrawer({ type: 'fplayer', i: +fpo.dataset.openFplayer }); return; }
    const bpo = t.closest('[data-open-bplayer]'); if (bpo) { openDrawer({ type: 'bplayer', i: +bpo.dataset.openBplayer }); return; }
    const fcl = t.closest('[data-open-fclub]'); if (fcl) { openDrawer({ type: 'fclub', key: state.ligF, team: fcl.dataset.openFclub }); return; }
    const bcl = t.closest('[data-open-bclub]'); if (bcl) { openDrawer({ type: 'bclub', key: state.ligB, team: bcl.dataset.openBclub }); return; }
    if (t.closest('#cmdk-open')) { openCmdk(); return; }
    if (t.closest('[data-cmdk-close]') && t.matches('[data-cmdk-close], .drawer-close')) { closeCmdk(); return; }
    const cmdkPick = t.closest('[data-cmdk-pick]');
    if (cmdkPick) { const it = cmdkItems[+cmdkPick.dataset.cmdkPick]; closeCmdk(); if (it && it.action) it.action(); return; }
    const h2hOp = t.closest('[data-h2h-open]');
    if (h2hOp) { closeDrawer(); openH2H(h2hOp.dataset.h2hOpen, h2hOp.dataset.h2hName || ''); return; }
    if (t.closest('[data-h2h-close]') && (t.matches('[data-h2h-close]') || t.matches('.drawer-close'))) { closeH2H(); return; }
    const brOp = t.closest('[data-briefing-open]');
    if (brOp) { openDrawer({ type: 'briefing', sport: brOp.dataset.briefingOpen, rival: brOp.dataset.briefingRival || '' }); return; }
    const h2hMd = t.closest('[data-h2h-mode]');
    if (h2hMd && state.h2h) { state.h2h.mode = h2hMd.dataset.h2hMode; renderH2H(); return; }
    const h2hSp = t.closest('[data-h2h-sport]');
    if (h2hSp) { openH2H(h2hSp.dataset.h2hSport); return; }
    const th2hOp = t.closest('[data-team-h2h-open]');
    if (th2hOp) { closeDrawer(); openTeamH2H(th2hOp.dataset.teamH2hOpen, th2hOp.dataset.teamH2hRival || ''); return; }
    if (t.closest('[data-team-h2h-close]') && (t.matches('[data-team-h2h-close]') || t.matches('.drawer-close'))) { closeTeamH2H(); return; }
    const th2hSp = t.closest('[data-team-h2h-sport]');
    if (th2hSp) { openTeamH2H(th2hSp.dataset.teamH2hSport); return; }
    const th2hSplit = t.closest('[data-team-h2h-split]');
    if (th2hSplit && state.teamH2H) { state.teamH2H.split = th2hSplit.dataset.teamH2hSplit; renderTeamH2H(); return; }
    const mcSort = t.closest('[data-mc-sort]');
    if (mcSort) { toggleSort(state.mcSort, mcSort.dataset.mcSort, mcSort.dataset.mcSort !== 'name'); renderDrawer(); return; }
    const ssf = t.closest('[data-stand-split-f]');
    if (ssf) { state.standSplitF = ssf.dataset.standSplitF; render(); return; }
    const ssb = t.closest('[data-stand-split-b]');
    if (ssb) { state.standSplitB = ssb.dataset.standSplitB; render(); return; }
    const sftt = t.closest('[data-sort-ftt]');
    if (sftt) { const k = sftt.dataset.sortFtt; toggleSort(state.fTeamTableSort, k, k !== 'team'); const box = $('#ftt-region'); if (box) box.innerHTML = fTeamStatsTableRegion(); return; }
    const strSp = t.closest('[data-strend-sport]');
    if (strSp) { state.sTrendSport = strSp.dataset.strendSport; render(); return; }
    if (t.closest('[data-drawer-back]')) {
      const prev = state.drawerHistory.pop();
      if (prev) { state.drawer = prev; renderDrawer(); }
      else closeDrawer();
      return;
    }
    const om = t.closest('[data-open-match]');
    if (om) {
      const raw = om.dataset.openMatch || '';
      const idx = raw.indexOf(':');
      const sp = idx > 0 ? raw.slice(0, idx) : 'futbol';
      const mKey = idx > 0 ? raw.slice(idx + 1) : raw;
      closeTeamH2H();
      openMatchCenter(sp, mKey, !!state.drawer);
      return;
    }
    const jmp = t.closest('[data-jump-match]');
    if (jmp) {
      const raw = jmp.dataset.jumpMatch || '';
      const idx = raw.indexOf(':');
      const sp = idx > 0 ? raw.slice(0, idx) : 'futbol';
      const mKey = idx > 0 ? raw.slice(idx + 1) : raw;
      if (mKey) openMatchCenter(sp, mKey, !!state.drawer);
      return;
    }
    const pKeyEl = t.closest('[data-player-key]');
    if (pKeyEl) {
      const raw = pKeyEl.dataset.playerKey || '';
      const idx = raw.indexOf(':');
      const sp = idx > 0 ? raw.slice(0, idx) : 'futbol';
      const nm = idx > 0 ? raw.slice(idx + 1) : raw;
      if (nm) openDrawer({ type: 'eplayer', sport: sp, name: nm, team: pKeyEl.dataset.playerTeam || '' }, !!state.drawer);
      return;
    }
    const tKeyEl = t.closest('[data-team-key]');
    if (tKeyEl) {
      const raw = tKeyEl.dataset.teamKey || '';
      const idx = raw.indexOf(':');
      const sp = idx > 0 ? raw.slice(0, idx) : 'futbol';
      const tm = idx > 0 ? raw.slice(idx + 1) : raw;
      if (tm) openDrawer({ type: 'eteam', sport: sp, team: tm }, !!state.drawer);
      return;
    }
    const closer = t.closest('[data-close-drawer]'); if (closer) { closeDrawer(); return; }
    const more = t.closest('[data-more]'); if (more) {
      const k = more.dataset.more;
      if (k === 'apiFPlayers') { state.apiFLimit = (state.apiFLimit || 100) + 200; updateSearchRegion('apiFPlayer'); }
      else if (k === 'apiBPlayers') { state.apiBLimit = (state.apiBLimit || 100) + 200; updateSearchRegion('apiBPlayer'); }
      else if (k === 'blPlayers') { state.blPlayersLimit = (state.blPlayersLimit || 120) + 120; updateSearchRegion('blPlayers'); }
      return;
    }
    const act = t.closest('[data-action="refresh"]'); if (act) { refreshData(); return; }
  });

  document.addEventListener('change', e => {
    const ht = e.target;
    if (ht && ht.matches) {
      if (ht.matches('[data-hmf-pos]')) { state.hmF.pos = ht.value; mountMatrixTable('futbol'); return; }
      if (ht.matches('[data-hmf-scope]')) { state.hmF.scope = ht.value; mountMatrixTable('futbol'); return; }
      if (ht.matches('[data-hmf-sort]')) { state.hmF.sort = ht.value; mountMatrixTable('futbol'); return; }
      if (ht.matches('[data-hmb-pos]')) { state.hmB.pos = ht.value; mountMatrixTable('basketbol'); return; }
      if (ht.matches('[data-hmb-sort]')) { state.hmB.sort = ht.value; mountMatrixTable('basketbol'); return; }
      if (ht.matches('[data-h2h-sel]') && state.h2h) {
        if (ht.dataset.h2hSel === 'a') state.h2h.a = ht.value;
        else state.h2h.b = ht.value;
        renderH2H(); return;
      }
      if (ht.matches('[data-team-h2h-sel]') && state.teamH2H) {
        if (ht.dataset.teamH2hSel === 'a') state.teamH2H.a = ht.value;
        else state.teamH2H.b = ht.value;
        renderTeamH2H(); return;
      }
    }
    const sel = e.target && e.target.closest ? e.target.closest('[data-set]') : null;
    if (!sel) return;
    const key = sel.dataset.set, val = sel.value;
    if (key === 'fMetric') { state.fMetric = val; render(); }
    else if (key === 'fLeader') { state.fLeader = +val || 0; render(); }
    else if (key === 'fScatterX') { state.fScatter[state.ligF] = { ...(state.fScatter[state.ligF] || { x: 'xG', y: 'Atılan' }), x: val }; render(); }
    else if (key === 'fScatterY') { state.fScatter[state.ligF] = { ...(state.fScatter[state.ligF] || { x: 'xG', y: 'Atılan' }), y: val }; render(); }
    else if (key === 'bTeamMetric') { state.bTeamMetric = val; render(); }
    else if (key === 'blMetric') { state.blMetric = val; render(); }
    else if (key === 'apiFLeague') { state.apiFLeague = val; state.apiFLimit = 100; updateSearchRegion('apiFPlayer'); }
    else if (key === 'apiBTeamMetric') { state.apiBTeamMetric = val; const box = $('#apib-team-bars'); if (box) box.innerHTML = apiBTeamBarsHtml(); }
    else if (key === 'flLeaderMetric') { state.flLeaderMetric = val; const box = $('#fl-api-leaders'); if (box) box.innerHTML = fLeaguePlayersRegion(); }
    else if (key === 'flLeaderTeam') { state.flLeaderTeam = val; const box = $('#fl-api-leaders'); if (box) box.innerHTML = fLeaguePlayersRegion(); }
    else if (key === 'blLeaderTeam') { state.blLeaderTeam = val; render(); }
  });

  document.addEventListener('input', e => {
    const hi = e.target;
    if (hi && hi.matches) {
      if (hi.matches('[data-hmf-q]')) { state.hmF.q = hi.value; mountMatrixTable('futbol'); return; }
      if (hi.matches('[data-hmb-q]')) { state.hmB.q = hi.value; mountMatrixTable('basketbol'); return; }
      if (hi.matches('#cmdk-input')) { state.cmdkQ = hi.value; state.cmdkIdx = 0; renderCmdkList(); return; }
      if (hi.matches('[data-fl-leader-q]')) { state.flLeaderQ = hi.value; const box = $('#fl-api-leaders'); if (box) { box.innerHTML = fLeaguePlayersRegion(); const n = box.querySelector('[data-fl-leader-q]'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } } return; }
      if (hi.matches('[data-ftt-q]')) { state.fTeamTableQ = hi.value; const box = $('#ftt-region'); if (box) { box.innerHTML = fTeamStatsTableRegion(); const n = box.querySelector('[data-ftt-q]'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } } return; }
    }
    const inp = e.target && e.target.closest ? e.target.closest('[data-search]') : null;
    if (!inp) return;
    const key = inp.dataset.search;
    state.searches[key] = inp.value;
    updateSearchRegion(key);
  });

  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (state.cmdkOpen) closeCmdk(); else openCmdk();
      return;
    }
    if (e.key === '/' && !state.cmdkOpen && !/INPUT|TEXTAREA|SELECT/.test((document.activeElement && document.activeElement.tagName) || '')) {
      e.preventDefault(); openCmdk(); return;
    }
    if (state.cmdkOpen) {
      if (e.key === 'ArrowDown') { e.preventDefault(); state.cmdkIdx = (state.cmdkIdx + 1) % Math.max(1, cmdkItems.length); renderCmdkList(); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); state.cmdkIdx = (state.cmdkIdx - 1 + Math.max(1, cmdkItems.length)) % Math.max(1, cmdkItems.length); renderCmdkList(); return; }
      if (e.key === 'Enter' && cmdkItems[state.cmdkIdx]) { e.preventDefault(); const it = cmdkItems[state.cmdkIdx]; closeCmdk(); it.action(); return; }
    }
    if (e.key === 'Escape') {
      if (state.cmdkOpen) { closeCmdk(); return; }
      if (state.teamH2H) { closeTeamH2H(); return; }
      if (state.h2h) { closeH2H(); return; }
      if (state.drawer) { closeDrawer(); return; }
      hideHmTooltip();
      if (hmFocusedCell) { hmFocusedCell.classList.remove('hm-cell-focus'); hmFocusedCell = null; }
      return;
    }
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const t = e.target;
    if (!t || !t.closest) return;
    const clickable = t.closest('[data-sort-fs],[data-sort-bs],[data-sort-bl],[data-sort-apif],[data-sort-apib],[data-open-fplayer],[data-open-bplayer],[data-player-key],[data-team-key],[data-jump-match]');
    if (clickable && clickable.tagName !== 'BUTTON' && clickable.tagName !== 'A') { e.preventDefault(); clickable.click(); }
  });

  document.addEventListener('pointermove', e => {
    const t = chartHit(e);
    if (t) { handleChartHit(t); return; }
    const cell = e.target && e.target.closest ? e.target.closest('.hm-cell') : null;
    if (cell) {
      const tbl = cell.closest('.hm-table');
      if (tbl) {
        clearHmHighlight(tbl);
        const tr = cell.closest('tr');
        if (tr) { tr.classList.add('hm-row-hl'); hmActiveRow = tr; }
        const ci = cell.dataset.col;
        if (ci != null) {
          tbl.querySelectorAll(`[data-col="${cssEsc(ci)}"]`).forEach(el => el.classList.add('hm-col-hl'));
          hmActiveCol = ci;
        }
      }
      if (cell._hmInfo) showHmTooltip(cell, e);
      else hideHmTooltip();
    } else if (e.target && !e.target.closest('.hm-table')) {
      hideHmTooltip();
      if (hmActiveRow) clearHmHighlight(hmActiveRow.closest('.hm-table'));
    }
  });

  window.addEventListener('scroll', () => {
    const y = window.scrollY || document.documentElement.scrollTop || 0;
    const mh = $('#masthead');
    if (mh) mh.classList.toggle('scrolled', y > 18);
    const bt = $('#back-to-top');
    if (bt) bt.hidden = y < 420;
  }, { passive: true });

  // Maç detayları açıldığında kutu skorlarını tembel yükle
  document.addEventListener('toggle', e => {
    const d = e.target;
    if (!d || !d.matches || !d.matches('details.match') || !d.open) return;
    const body = d.querySelector('.m-body[data-lazy]');
    if (!body || body.dataset.loaded) return;
    if (body.dataset.lazy === 'f') {
      const m = (D.futbol && D.futbol.matches || []).find(x => String(x.date) === body.dataset.date);
      if (m) body.innerHTML = futbolMatchBody(m, D.futbol);
    } else if (body.dataset.lazy === 'b') {
      const m = (D.basketbol && D.basketbol.matches || []).find(x => String(x.no) === String(body.dataset.no));
      if (m) body.innerHTML = bMatchBody(m);
    }
    body.dataset.loaded = '1';
  }, true);

  window.addEventListener('hashchange', () => {
    const t = tabFromHash();
    if (t && t !== state.tab) { state.tab = t; state.drawer = null; renderDrawer(); render(); if (window.scrollTo) window.scrollTo({ top: 0, behavior: 'auto' }); }
  });

  window.addEventListener('error', ev => {
    const b = $('#banner');
    if (!b) return;
    b.hidden = false;
    b.innerHTML = `<div class="banner-card">Beklenmeyen bir hata oluştu: ${esc(ev.message || 'bilinmeyen hata')}</div>`;
  });

  let countdownTimer = null;
  async function boot() {
    await loadAll(false);
    state.tab = tabFromHash() || 'genel';
    render();
    showBannerErr();
    updateCountdowns();
    countdownTimer = setInterval(updateCountdowns, 1000);
    checkLatestMatchLive();
  }

  // ---------- S1 (A3): Açılışta ve ekrana dönüldüğünde son maçı kaynaktan denetle (CORS/ağ engellerse kayıtlı veriyle devam) ----------
  let lastLiveCheckMs = 0;
  async function checkLatestMatchLive() {
    if (navigator.onLine === false) return;
    const now = Date.now();
    if (now - lastLiveCheckMs < 120e3) return;
    lastLiveCheckMs = now;
    const candidates = [];
    for (const sp of ['futbol', 'basketbol']) {
      const doc = D[sp];
      const list = (doc && Array.isArray(doc.unified)) ? doc.unified : [];
      for (const m of list) {
        if (!m || !m.apiId || m.status === 'detay tamam' || m.status === 'ertelendi') continue;
        const kick = m.dateTime ? Date.parse(m.dateTime) : NaN;
        if (Number.isNaN(kick)) continue;
        const ageH = (now - kick) / 3600e3;
        if (ageH >= 0 && ageH <= 30 && (m.bjkScore == null || m.status === 'canlı' || m.stale)) {
          candidates.push({ sp, m });
        }
      }
    }
    if (!candidates.length) return;
    let updatedAny = false;
    for (const { sp, m } of candidates.slice(0, 2)) {
      try {
        if (sp === 'basketbol' && /^el\d+$/i.test(String(m.apiId))) {
          const code = String(m.apiId).replace(/^el/i, '');
          const y = String((D.basketbol && D.basketbol.season) || '2026-27').slice(0, 4);
          const r = await fetch(`https://api-live.euroleague.net/v2/competitions/E/seasons/E${y}/games/${code}`, { signal: AbortSignal.timeout(6000) });
          if (!r.ok) continue;
          const j = await r.json();
          if (j && j.played && j.local && j.road && j.local.score != null && j.road.score != null) {
            const bjkScore = m.home ? +j.local.score : +j.road.score;
            const oppScore = m.home ? +j.road.score : +j.local.score;
            const res = bjkScore > oppScore ? 'G' : 'M';
            m.bjkScore = bjkScore; m.oppScore = oppScore; m.res = res; m.status = 'skor geldi'; m.stale = false;
            if (D.widget && D.widget.basketbol) {
              D.widget.basketbol.pendingLatest = null;
              if (!D.widget.basketbol.results.some(x => x.date === m.date && norm(x.rival) === norm(m.rival))) {
                D.widget.basketbol.results.unshift({ date: m.date, rival: m.rival, home: m.home, org: m.competition, round: m.round || '', venue: m.venue || '', score: `${bjkScore}-${oppScore}`, res });
              }
            }
            updatedAny = true;
          }
        } else if (sp === 'futbol' && /^e?\d+$/i.test(String(m.apiId))) {
          const id = String(m.apiId).replace(/^e/i, '');
          const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary?event=${id}`, { signal: AbortSignal.timeout(6000) });
          if (!r.ok) continue;
          const j = await r.json();
          const comp = j && j.header && j.header.competitions && j.header.competitions[0];
          const st = comp && comp.status && comp.status.type;
          if (comp && st && (st.completed || st.state === 'post' || st.state === 'in')) {
            const H = (comp.competitors || []).find(c => c.homeAway === 'home');
            const A = (comp.competitors || []).find(c => c.homeAway === 'away');
            if (H && A && H.score != null && A.score != null) {
              const bjkScore = m.home ? +H.score : +A.score;
              const oppScore = m.home ? +A.score : +H.score;
              const done = Boolean(st.completed || st.state === 'post');
              const res = done ? (bjkScore > oppScore ? 'G' : bjkScore < oppScore ? 'M' : 'B') : null;
              m.bjkScore = bjkScore; m.oppScore = oppScore; m.res = res; m.status = done ? 'skor geldi' : 'canlı'; m.stale = false;
              if (done && D.widget && D.widget.futbol) {
                D.widget.futbol.pendingLatest = null;
                if (!D.widget.futbol.results.some(x => x.date === m.date && norm(x.rival) === norm(m.rival))) {
                  D.widget.futbol.results.unshift({ date: m.date, rival: m.rival, home: m.home, org: m.competition, round: m.round || '', venue: m.venue || '', score: `${bjkScore}-${oppScore}`, res });
                }
              }
              updatedAny = true;
            }
          }
        }
      } catch (e) { /* CORS veya ağ engeli: kayıtlı veriyle sessizce devam */ }
    }
    if (updatedAny) {
      render();
      if (state.drawer) renderDrawer();
    }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkLatestMatchLive();
  });

  // ---------- PR #6: PWA (Service Worker · Çevrimdışı Mod · Kurulum Önerisi) ----------
  function initPwa() {
    const offlineEl = $('#offline-pill');
    const syncOffline = () => {
      if (offlineEl) offlineEl.hidden = navigator.onLine !== false;
    };
    window.addEventListener('online', syncOffline);
    window.addEventListener('offline', syncOffline);
    syncOffline();

    // Service Worker yalnızca https: veya localhost altında kaydedilir (file:// üzerinde hata üretmez).
    const proto = location.protocol;
    const isLocal = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
    if ('serviceWorker' in navigator && (proto === 'https:' || (proto === 'http:' && isLocal))) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => { /* sessiz fallback */ });
      });
    }

    // Opsiyonel, kapatılabilir "Uygulamayı Kur" düğmesi
    let deferredPrompt = null;
    const wrap = $('#pwa-install-wrap');
    const installBtn = $('#pwa-install-btn');
    const dismissBtn = $('#pwa-install-dismiss');
    window.addEventListener('beforeinstallprompt', e => {
      e.preventDefault();
      deferredPrompt = e;
      if (wrap) wrap.hidden = false;
    });
    window.addEventListener('appinstalled', () => {
      deferredPrompt = null;
      if (wrap) wrap.hidden = true;
    });
    if (installBtn) {
      installBtn.addEventListener('click', async () => {
        if (!deferredPrompt) return;
        try {
          deferredPrompt.prompt();
          await deferredPrompt.userChoice;
        } catch (err) { /* yok say */ }
        deferredPrompt = null;
        if (wrap) wrap.hidden = true;
      });
    }
    if (dismissBtn) {
      dismissBtn.addEventListener('click', () => {
        deferredPrompt = null;
        if (wrap) wrap.hidden = true;
      });
    }
  }
  initPwa();

  boot().catch(err => {
    const view = $('#view');
    if (view) view.innerHTML = `<div class="card warn-card"><h3>Veriler yüklenemedi</h3><p class="small">${esc(err && err.message)}</p></div>`;
  });
})();
