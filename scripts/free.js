// Ücretsiz fikstür kaynakları:
//  - Futbol: ESPN'in herkese açık JSON servisi (Süper Lig, UEFA kupaları; logolar dahil). Türkiye Kupası TFF'den gelir (tff-kupa.mjs).
//  - Basketbol: EuroLeague'in resmi açık API'si (EuroLeague maçları; armalar dahil)
// Çıktı, uygulamanın beklediği ortak biçimdedir: { team, teamFixtures, leagues:[{id,name,fixtures,standings}], logos }
// v2.5 (PR #4): EuroLeague v3 advanced istatistikleri (teamAdvanced / advanced) ve
//               sıfır ek istekle Genel / Ev / Deplasman + Son 5 Form (splits) özetleri.
'use strict';

const UA = { 'User-Agent': 'Mozilla/5.0 (bjk-spor; herkese acik spor sitesi)', Accept: 'application/json' };
const DEFAULT_CAPS = { espn: 200, euroleague: 120, drive: 40, tff: 260, other: 100 };
const reqState = {
  date: new Date().toISOString().slice(0, 10),
  caps: { ...DEFAULT_CAPS },
  counts: { espn: 0, euroleague: 0, drive: 0, tff: 0, other: 0 },
  retries: { espn: 0, euroleague: 0, drive: 0, tff: 0, other: 0 },
  capped: { espn: 0, euroleague: 0, drive: 0, tff: 0, other: 0 },
};

function sourceOfUrl(url) {
  const u = String(url || '');
  if (/espn\.com/i.test(u)) return 'espn';
  if (/euroleague\.net/i.test(u)) return 'euroleague';
  if (/drive\.|docs\.google\.com/i.test(u)) return 'drive';
  if (/\/\/(www\.)?tff\.org/i.test(u)) return 'tff';
  return 'other';
}

function getRequestReport() {
  return {
    date: reqState.date,
    caps: { ...reqState.caps },
    counts: { ...reqState.counts },
    retries: { ...reqState.retries },
    capped: { ...reqState.capped },
  };
}

function resetRequestReport(caps = null, nowMs = Date.now()) {
  reqState.date = new Date(nowMs).toISOString().slice(0, 10);
  reqState.caps = { ...DEFAULT_CAPS, ...(caps || {}) };
  reqState.counts = { espn: 0, euroleague: 0, drive: 0, tff: 0, other: 0 };
  reqState.retries = { espn: 0, euroleague: 0, drive: 0, tff: 0, other: 0 };
  reqState.capped = { espn: 0, euroleague: 0, drive: 0, tff: 0, other: 0 };
}

function loadRequestReport(saved, caps = null, nowMs = Date.now()) {
  const today = new Date(nowMs).toISOString().slice(0, 10);
  resetRequestReport(caps, nowMs);
  if (saved && saved.date === today) {
    for (const k of ['espn', 'euroleague', 'drive', 'tff', 'other']) {
      reqState.counts[k] = Number(saved.counts && saved.counts[k]) || 0;
      reqState.retries[k] = Number(saved.retries && saved.retries[k]) || 0;
      reqState.capped[k] = Number(saved.capped && saved.capped[k]) || 0;
    }
  }
  return getRequestReport();
}

function sleepMs(ms) { return new Promise(res => setTimeout(res, ms)); }

async function fetchWithBackoff(url, opts = {}) {
  const src = opts.source || sourceOfUrl(url);
  const timeoutMs = opts.timeoutMs || 20000;
  const maxRetries = opts.maxRetries ?? 3;
  const baseDelayMs = opts.baseDelayMs ?? 1000;
  const fetchFn = opts.fetchFn || fetch;
  const sleep = opts.sleepFn || sleepMs;

  if ((reqState.counts[src] || 0) >= (reqState.caps[src] || 100)) {
    reqState.capped[src] = (reqState.capped[src] || 0) + 1;
    throw new Error(`${src} günlük istek tavanına ulaştı (${reqState.counts[src]}/${reqState.caps[src]})`);
  }

  let lastErr = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    reqState.counts[src] = (reqState.counts[src] || 0) + 1;
    try {
      const r = await fetchFn(url, {
        headers: { ...UA, ...(opts.headers || {}) },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (r.ok) return r;
      const retryable = r.status === 429 || (r.status >= 500 && r.status < 600);
      lastErr = new Error(`${url} → ${r.status}`);
      if (!retryable || attempt === maxRetries) throw lastErr;
      reqState.retries[src] = (reqState.retries[src] || 0) + 1;
      const ra = Number(r.headers && r.headers.get && r.headers.get('retry-after'));
      const wait = Number.isFinite(ra) && ra > 0 ? Math.min(ra * 1000, 15000) : baseDelayMs * Math.pow(2, attempt);
      await sleep(wait);
    } catch (e) {
      lastErr = e;
      const isHttpNonRetry = /→\s*(4\d\d)/.test(String(e && e.message)) && !/→\s*429/.test(String(e && e.message));
      if (isHttpNonRetry || attempt === maxRetries) throw e;
      reqState.retries[src] = (reqState.retries[src] || 0) + 1;
      await sleep(baseDelayMs * Math.pow(2, attempt));
    }
  }
  throw lastErr || new Error(`${url} → başarısız`);
}

async function getJSON(url, timeoutMs = 20000, opts = {}) {
  const r = await fetchWithBackoff(url, { ...opts, timeoutMs });
  return r.json();
}
const pick = (...v) => v.find(x => x != null && x !== '');
const num = v => (v == null || v === '' || isNaN(+v) ? null : +v);
const pctNum = v => {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return isFinite(v) ? v : null;
  const s = String(v).replace('%', '').trim();
  const n = +s;
  return isFinite(n) ? n : null;
};

// Sıfır ek istekle fikstür dizisinden Genel / İç Saha / Deplasman + Son 5 Form hesaplar.
function computeSoccerSplits(fixtures) {
  const map = new Map();
  const ensure = tm => {
    const k = String(tm.id || tm.name || '').trim();
    if (!k) return null;
    if (!map.has(k)) {
      map.set(k, {
        id: tm.id || null,
        team: tm.name || '',
        all: { m: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 },
        home: { m: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 },
        away: { m: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 },
        _form: [],
      });
    }
    return map.get(k);
  };
  const done = (fixtures || []).filter(f => f && /^(FT|AET|PEN|AOT)$/.test(f.status || '') && f.hs != null && f.as != null && f.home && f.away)
    .slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  for (const f of done) {
    const H = ensure(f.home), A = ensure(f.away);
    if (!H || !A) continue;
    const hs = +f.hs, as = +f.as;
    const rec = (t, bucket, gf, ga) => {
      const r = gf > ga ? 'G' : gf < ga ? 'M' : 'B';
      for (const b of [t.all, bucket]) {
        b.m++; b.gf += gf; b.ga += ga;
        if (r === 'G') { b.w++; b.pts += 3; }
        else if (r === 'B') { b.d++; b.pts += 1; }
        else b.l++;
      }
      t._form.push(r);
    };
    rec(H, H.home, hs, as);
    rec(A, A.away, as, hs);
  }
  return [...map.values()].map(t => ({
    id: t.id, team: t.team, all: t.all, home: t.home, away: t.away, form: t._form.slice(-5).join(''),
  })).sort((a, b) => b.all.pts - a.all.pts || (b.all.gf - b.all.ga) - (a.all.gf - a.all.ga) || b.all.gf - a.all.gf);
}

function computeBasketSplits(fixtures) {
  const map = new Map();
  const ensure = tm => {
    const k = String(tm.id || tm.name || '').trim();
    if (!k) return null;
    if (!map.has(k)) {
      map.set(k, {
        code: tm.id || null,
        team: tm.name || '',
        all: { m: 0, w: 0, l: 0, pf: 0, pa: 0, diff: 0 },
        home: { m: 0, w: 0, l: 0, pf: 0, pa: 0, diff: 0 },
        away: { m: 0, w: 0, l: 0, pf: 0, pa: 0, diff: 0 },
        _form: [],
      });
    }
    return map.get(k);
  };
  const done = (fixtures || []).filter(f => f && /^(FT|AOT|AET|PEN)$/.test(f.status || '') && f.hs != null && f.as != null && f.home && f.away)
    .slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  for (const f of done) {
    const H = ensure(f.home), A = ensure(f.away);
    if (!H || !A) continue;
    const hs = +f.hs, as = +f.as;
    const rec = (t, bucket, pf, pa) => {
      const r = pf > pa ? 'G' : 'M';
      for (const b of [t.all, bucket]) {
        b.m++; b.pf += pf; b.pa += pa; b.diff = b.pf - b.pa;
        if (r === 'G') b.w++; else b.l++;
      }
      t._form.push(r);
    };
    rec(H, H.home, hs, as);
    rec(A, A.away, as, hs);
  }
  return [...map.values()].map(t => ({
    code: t.code, team: t.team, all: t.all, home: t.home, away: t.away, form: t._form.slice(-5).join(''),
  })).sort((a, b) => b.all.w - a.all.w || a.all.l - b.all.l || b.all.diff - a.all.diff);
}

// ---------------- ESPN futbol ----------------
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
const ESPN_BJK = 1895;
const ESPN_LEAGUES = [['tur.1', 'Süper Lig'], ['uefa.europa', 'UEFA Avrupa Ligi'], ['uefa.champions', 'UEFA Şampiyonlar Ligi'], ['uefa.europa.conf', 'UEFA Konferans Ligi']];

function espnEvent(ev, leagueFallback) {
  const c = (ev.competitions && ev.competitions[0]) || {};
  const comps = c.competitors || [];
  const H = comps.find(x => x.homeAway === 'home') || comps[0] || {}, A = comps.find(x => x.homeAway === 'away') || comps[1] || {};
  const st = (c.status && c.status.type) || (ev.status && ev.status.type) || {};
  const done = !!st.completed || st.state === 'post';
  const sc = x => { const s = x.score; return num(s && typeof s === 'object' ? pick(s.value, s.displayValue) : s); };
  const tm = x => ({ id: num(x.team && x.team.id) || num(x.id), name: (x.team && pick(x.team.displayName, x.team.shortDisplayName, x.team.name)) || '', logo: x.team && (x.team.logo || (x.team.logos && x.team.logos[0] && x.team.logos[0].href)) });
  const lg = ev.league || c.league || {};
  const leagueName = pick(lg.name, lg.abbreviation, leagueFallback && leagueFallback[1], ev.season && ev.season.slug, '');
  return {
    id: 'e' + ev.id, date: pick(ev.date, c.date), status: done ? 'FT' : (st.state === 'in' ? 'LIVE' : (/postpon/i.test(st.name || st.description || '') ? 'PST' : 'NS')),
    league: { id: pick(lg.slug, lg.id, leagueFallback && leagueFallback[0], leagueName), name: trLeague(leagueName), round: pick(ev.week && ev.week.text, c.notes && c.notes[0] && c.notes[0].headline, '') },
    home: tm(H), away: tm(A), hs: done ? sc(H) : null, as: done ? sc(A) : null,
    venue: (c.venue && pick(c.venue.fullName, c.venue.shortName)) || ''
  };
}
function trLeague(n) {
  const s = String(n == null ? '' : n).trim();
  if (!s) return s;
  // Türkiye Kupası yalnızca açık Türkçe kupa adlarıyla eşleşir (ör. Turkish Cup, Türkiye Kupası, Ziraat Türkiye Kupası, tur.cup).
  // Kupanın canlı kaynağı TFF'dir (tff-kupa.mjs); yabancı ulusal kupalar (EFL Cup, Carabao Cup, Scottish League Cup,
  // DFB-Pokal, FA Cup…) 'cup' kelimesi geçse bile Türkiye Kupası sayılmaz.
  if (/^(tur\.cup|ziraat)$/i.test(s) || /\bturkish cup\b/i.test(s) || /t[uü]rkiye\s*kupas[iı]?/i.test(s) || /\bziraat\b/i.test(s)) return 'Türkiye Kupası';
  if (/turkish super lig|s[uü]per lig|super lig/i.test(s)) return 'Süper Lig';
  if (/europa conference|conference/i.test(s)) return 'UEFA Konferans Ligi';
  // Eski UEFA Kupası (uefa.uefa) ayrı adlandırılır; UEFA Avrupa Ligi sanılmaz ve Türkiye Kupası'na düşmez.
  if (/^uefa cup$/i.test(s) || /^uefa\.uefa$/i.test(s)) return 'UEFA Kupası';
  if (/europa/i.test(s)) return 'UEFA Avrupa Ligi';
  if (/champions/i.test(s)) return 'UEFA Şampiyonlar Ligi';
  return s;
}
async function espnFootball(seasonLabel, log, prev, opts = {}) {
  const out = { sport: 'futbol', source: 'ESPN', season: seasonLabel, team: ESPN_BJK, teamFixtures: [], leagues: [], logos: {}, error: null };
  const addLogo = (t) => { if (t && t.name && t.logo) out.logos[t.name] = t.logo; };
  // Beşiktaş'ın oynanmış ve oynanacak maçları
  const seen = new Map();
  for (const q of ['', '?fixture=true']) {
    try {
      const j = await getJSON(`${ESPN}/all/teams/${ESPN_BJK}/schedule${q}`);
      for (const ev of j.events || []) { const f = espnEvent(ev); seen.set(f.id, f); addLogo(f.home); addLogo(f.away); }
    } catch (e) { log('ESPN takım fikstürü alınamadı:', e.message); }
  }
  out.teamFixtures = [...seen.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
  if (!out.teamFixtures.length && prev && prev.teamFixtures && prev.teamFixtures.length) {
    out.teamFixtures = prev.teamFixtures;
    Object.assign(out.logos, prev.logos || {});
  }
  // Rakip takımların maçları (rakip sayfaları ve karşılaştırma için) — günde 1 kez (veya forceLeagues)
  const leaguesTtlMs = (opts && opts.leaguesTtlMs) || 23 * 3600e3;
  const skipLeagues = Boolean(opts && opts.skipLeagues);
  const fresh = (skipLeagues || (prev && prev.leaguesChecked && (Date.now() - Date.parse(prev.leaguesChecked)) < leaguesTtlMs)) && prev && prev.leagues && prev.leagues.length;
  if (fresh) { out.leagues = prev.leagues.filter(l => l.id !== 'tur.cup'); out.leaguesChecked = prev.leaguesChecked; Object.assign(out.logos, prev.logos || {}); }
  else {
    const ids = new Set();
    try {
      const t = await getJSON(`${ESPN}/tur.1/teams`);
      const teams = (((t.sports || [])[0] || {}).leagues || [{}])[0].teams || [];
      for (const x of teams) { const tt = x.team || x; ids.add(num(tt.id)); const logo = tt.logos && tt.logos[0] && tt.logos[0].href; if (logo) out.logos[tt.displayName] = logo; }
    } catch (e) { log('ESPN takım listesi alınamadı:', e.message); }
    // Avrupa kupaları ve büyük ligler: yalnızca logo için takım listeleri (rakip ve puan tablosu logoları)
    for (const lg of ['uefa.europa', 'uefa.champions', 'uefa.europa.conf', 'eng.1', 'esp.1', 'ger.1', 'ita.1', 'fra.1', 'por.1', 'ned.1', 'bel.1', 'aut.1', 'sco.1', 'gre.1', 'cze.1', 'den.1', 'nor.1', 'swe.1', 'sui.1', 'pol.1', 'cro.1', 'srb.1', 'hun.1', 'tur.2', 'svk.1', 'arm.1', 'cyp.1', 'isr.1', 'rou.1', 'bul.1', 'ukr.1', 'svn.1', 'fin.1']) {
      try {
        const t = await getJSON(`${ESPN}/${lg}/teams`);
        const teams = (((t.sports || [])[0] || {}).leagues || [{}])[0].teams || [];
        for (const x of teams) { const tt = x.team || x; const logo = tt.logos && tt.logos[0] && tt.logos[0].href; if (logo) for (const n of [tt.displayName, tt.shortDisplayName, tt.name, tt.location]) if (n && !out.logos[n]) out.logos[n] = logo; }
      } catch (e) { /* lig yoksa geç */ }
    }
    out.teamFixtures.forEach(f => { ids.add(f.home.id); ids.add(f.away.id); });
    ids.delete(ESPN_BJK); ids.delete(null);
    const all = new Map(out.teamFixtures.map(f => [f.id, f]));
    for (const id of ids) {
      for (const q of ['', '?fixture=true']) {
        try { const j = await getJSON(`${ESPN}/all/teams/${id}/schedule${q}`); for (const ev of j.events || []) { const f = espnEvent(ev); all.set(f.id, f); addLogo(f.home); addLogo(f.away); } }
        catch (e) { /* tek takım alınamazsa devam */ }
      }
    }
    const byLeague = new Map();
    for (const f of all.values()) {
      const nm = trLeague(f.league.name); const L = ESPN_LEAGUES.find(l => l[1] === nm);
      if (!L) continue;
      f.league = { id: L[0], name: L[1], round: f.league.round };
      if (!byLeague.has(L[0])) byLeague.set(L[0], { id: L[0], name: L[1], standings: [], fixtures: [] });
      byLeague.get(L[0]).fixtures.push(f);
    }
    out.leagues = [...byLeague.values()].map(l => ({ ...l, fixtures: l.fixtures.sort((a, b) => (a.date < b.date ? -1 : 1)) }));
    out.leaguesChecked = new Date().toISOString();
    log('ESPN rakip maçları:', ids.size, 'takım,', all.size, 'maç');
  }
  // Sıfır ek istekle Ev / Deplasman + Son 5 Form (splits)
  const splits = {};
  for (const l of out.leagues || []) {
    if (l.id === 'tur.1' || l.id === 'uefa.europa') {
      splits[l.id] = computeSoccerSplits(l.fixtures || []);
    }
  }
  if (Object.keys(splits).length) out.splits = splits;
  // takım fikstüründeki lig adlarını eşitle
  out.teamFixtures.forEach(f => { const L = ESPN_LEAGUES.find(l => l[1] === trLeague(f.league.name)); if (L) f.league = { id: L[0], name: L[1], round: f.league.round }; });
  if (!out.teamFixtures.length) out.error = 'ESPN’den fikstür alınamadı.';
  try { Object.assign(out, await espnPlayers(prev, log, opts)); } catch (e) { log('ESPN oyuncu istatistikleri alınamadı:', e.message); }
  return out;
}

// ---------------- ESPN oyuncu istatistikleri (Süper Lig + Avrupa Ligi, tüm takımlar) ----------------
const PSTAT = { appearances: 'm', subIns: 'sub', totalGoals: 'g', goalAssists: 'a', totalShots: 'sh', shotsOnTarget: 'sot', yellowCards: 'yc', redCards: 'rc', foulsCommitted: 'fc', foulsSuffered: 'fs', offsides: 'off', saves: 'sv', goalsConceded: 'ga', shotsFaced: 'sf', ownGoals: 'og' };
async function espnPlayers(prev, log, opts = {}) {
  const ttlMs = (opts && opts.playersTtlMs) || 23 * 3600e3;
  const fresh = (opts.skipPlayers || (prev && prev.playersChecked && (Date.now() - Date.parse(prev.playersChecked)) < ttlMs)) && prev && prev.players && prev.players.length;
  if (fresh) return { players: prev.players, playersChecked: prev.playersChecked };
  const players = [];
  for (const [lg, lgName] of [['tur.1', 'Süper Lig'], ['uefa.europa', 'UEFA Avrupa Ligi']]) {
    let teams = [];
    try { const t = await getJSON(`${ESPN}/${lg}/teams`); teams = (((t.sports || [])[0] || {}).leagues || [{}])[0].teams || []; } catch (e) { log('ESPN takım listesi (' + lg + '):', e.message); continue; }
    for (const x of teams) {
      const tt = x.team || x;
      try {
        const r = await getJSON(`${ESPN}/${lg}/teams/${tt.id}/roster`);
        for (const a of r.athletes || []) {
          const o = { lg: lgName, team: tt.displayName, teamId: num(tt.id), name: pick(a.displayName, a.fullName), pos: (a.position && pick(a.position.abbreviation, a.position.name)) || '', no: a.jersey || '' };
          for (const c of (((a.statistics || {}).splits || {}).categories || [])) for (const st of c.stats || []) if (PSTAT[st.name]) o[PSTAT[st.name]] = num(st.value) || 0;
          if ((o.m || 0) + (o.sub || 0) > 0) players.push(o);
        }
      } catch (e) { /* tek takım alınamazsa devam */ }
    }
  }
  log('ESPN oyuncu istatistikleri:', players.length, 'oyuncu');
  return players.length ? { players, playersChecked: new Date().toISOString() } : { players: (prev && prev.players) || [], playersChecked: prev && prev.playersChecked };
}

// ---------------- EuroLeague basketbol ----------------
const EL = 'https://api-live.euroleague.net/v2/competitions/E/seasons';

// EuroLeague v2 partials nesnesini ({ partials1..4, extraPeriods: { ... } }) düzenli çeyrek dizisine çevirir.
function extractElPartials(side) {
  const p = side && side.partials;
  if (!p) return { quarters: [], extra: {} };
  if (Array.isArray(p)) return { quarters: p.map(x => num(x)).filter(x => x != null), extra: {} };
  const quarters = [];
  for (const k of ['partials1', 'partials2', 'partials3', 'partials4']) {
    const v = num(p[k]);
    if (v != null) quarters.push(v);
  }
  const extra = {};
  if (p.extraPeriods && typeof p.extraPeriods === 'object') {
    for (const [k, v] of Object.entries(p.extraPeriods)) {
      const nv = num(v);
      if (nv != null) { extra[k] = nv; quarters.push(nv); }
    }
  }
  return { quarters, extra };
}

function elGame(g) {
  const side = s => { const c = (s && (s.club || s.team)) || {}; return { id: pick(c.code, c.id, c.name), name: pick(c.name, c.editorialName, c.abbreviatedName, ''), logo: c.images && pick(c.images.crest, c.images.logo) } };
  const local = g.local || g.home;
  const road = g.road || g.away;
  const H = side(local), A = side(road);
  const played = !!(g.played || (g.status && /result|final|played/i.test(g.status)));
  const sc = s => num(s && pick(s.score, s.points));
  const hp = extractElPartials(local);
  const ap = extractElPartials(road);
  const hasQuarters = hp.quarters.length >= 4 && ap.quarters.length >= 4;
  const overtime = Object.keys(hp.extra).length > 0 || Object.keys(ap.extra).length > 0 || hp.quarters.length > 4;
  return {
    id: 'el' + pick(g.gameCode, g.id, g.identifier), date: pick(g.utcDate, g.date),
    status: played ? (overtime ? 'AOT' : 'FT') : (/postpon|cancel/i.test(g.status || '') ? 'PST' : 'NS'),
    league: { id: 'E', name: 'EuroLeague', round: g.round ? (typeof g.round === 'object' ? pick(g.round.name, g.round.round && g.round.round + '. tur') : g.round + '. tur') : '' },
    home: H, away: A, hs: played ? sc(local) : null, as: played ? sc(road) : null,
    venue: (g.venue && pick(g.venue.name, g.venue.code)) || '',
    ...(played && hasQuarters ? { quarters: { home: hp.quarters, away: ap.quarters, ...(overtime ? { extra: { home: hp.extra, away: ap.extra } } : {}) } } : {}),
  };
}
async function euroleague(seasonLabel, log, prev, opts = {}) {
  const y = +String(seasonLabel).slice(0, 4);
  const out = { sport: 'basketbol', source: 'EuroLeague', season: seasonLabel, team: 'BES', teamFixtures: [], leagues: [], logos: {}, error: null };
  let gamesList = [];
  try {
    const j = await getJSON(`${EL}/E${y}/games`);
    const list = (j.data || j.games || j || []).map(elGame).sort((a, b) => (a.date < b.date ? -1 : 1));
    gamesList = list;
    list.forEach(f => { for (const t of [f.home, f.away]) if (t.name && t.logo) out.logos[t.name] = t.logo; });
    out.leagues.push({ id: 'E', name: 'EuroLeague', standings: [], fixtures: list });
    out.teamFixtures = list.filter(f => f.home.id === 'BES' || f.away.id === 'BES');
    if (!out.teamFixtures.length) {
      const k = list.find(f => /be[sş]ikta[sş]/i.test(f.home.name) || /be[sş]ikta[sş]/i.test(f.away.name));
      if (k) { out.team = /be[sş]ikta[sş]/i.test(k.home.name) ? k.home.id : k.away.id; out.teamFixtures = list.filter(f => f.home.id === out.team || f.away.id === out.team); }
    }
  } catch (e) {
    out.error = 'EuroLeague verisi alınamadı: ' + e.message;
    log(out.error);
    if (prev && prev.leagues && prev.leagues.length) {
      out.leagues = prev.leagues;
      out.teamFixtures = prev.teamFixtures || [];
      Object.assign(out.logos, prev.logos || {});
      gamesList = (prev.leagues[0] && prev.leagues[0].fixtures) || [];
    }
  }
  // Sıfır ek istekle Ev / Deplasman + Son 5 Form (splits)
  if (gamesList.length) {
    out.splits = { E: computeBasketSplits(gamesList) };
  }
  // Tüm takımların oyuncu ve takım istatistikleri (günde 1 kez veya maç sonrası)
  const statsTtlMs = (opts && opts.statsTtlMs) || 23 * 3600e3;
  const skipV3 = Boolean(opts && opts.skipStats) || (prev && prev.statsChecked && (Date.now() - Date.parse(prev.statsChecked)) < statsTtlMs && prev.players && prev.players.length && prev.teamStats && prev.teamStats.length);
  if (skipV3 && prev) {
    if (prev.players) out.players = prev.players;
    if (prev.teamStats) out.teamStats = prev.teamStats;
    if (prev.teamAdvanced) out.teamAdvanced = prev.teamAdvanced;
    if (prev.advanced) out.advanced = prev.advanced;
    if (prev.statsChecked) out.statsChecked = prev.statsChecked;
  } else {
    const EL3 = 'https://api-live.euroleague.net/v3/competitions/E/statistics';
    const q = `seasonMode=Single&seasonCode=E${y}&statisticMode=PerGame&limit=600`;
    let anyV3Ok = false;
    try {
      const j = await getJSON(`${EL3}/players/traditional?${q}`);
      out.players = (j.players || j.data || []).map(r => { const pl = r.player || {}, tm = pl.team || r.team || {};
        return { lg: 'EuroLeague', team: pick(tm.name, tm.tvCodes, tm.code), teamCode: tm.code, name: pl.name, img: pl.imageUrl, m: num(r.gamesPlayed), gs: num(r.gamesStarted), min: num(r.minutesPlayed), pts: num(r.pointsScored),
          p2m: num(r.twoPointersMade), p2a: num(r.twoPointersAttempted), p3m: num(r.threePointersMade), p3a: num(r.threePointersAttempted), ftm: num(r.freeThrowsMade), fta: num(r.freeThrowsAttempted),
          or: num(r.offensiveRebounds), dr: num(r.defensiveRebounds), reb: num(r.totalRebounds), ast: num(r.assists), stl: num(r.steals), to: num(r.turnovers), blk: num(r.blocks), pf: num(r.foulsCommited), fd: num(r.foulsDrawn), pir: num(r.pir) }; })
        .filter(p => p.name && p.m);
      anyV3Ok = true;
      log('EuroLeague oyuncu istatistikleri:', out.players.length);
    } catch (e) {
      log('EuroLeague oyuncu istatistikleri alınamadı:', e.message);
      if (prev && prev.players) out.players = prev.players;
    }
    try {
      const j = await getJSON(`${EL3}/teams/traditional?${q}`);
      out.teamStats = (j.teams || j.data || []).map(r => { const tm = r.team || {};
        return { team: tm.name, code: tm.code, m: num(r.gamesPlayed), pts: num(r.pointsScored), p2m: num(r.twoPointersMade), p2a: num(r.twoPointersAttempted), p3m: num(r.threePointersMade), p3a: num(r.threePointersAttempted), ftm: num(r.freeThrowsMade), fta: num(r.freeThrowsAttempted), or: num(r.offensiveRebounds), dr: num(r.defensiveRebounds), reb: num(r.totalRebounds), ast: num(r.assists), stl: num(r.steals), to: num(r.turnovers), blk: num(r.blocks), pf: num(r.foulsCommited), pir: num(r.pir) }; })
        .filter(t => t.team);
      anyV3Ok = true;
      log('EuroLeague takım istatistikleri:', out.teamStats.length);
    } catch (e) {
      log('EuroLeague takım istatistikleri alınamadı:', e.message);
      if (prev && prev.teamStats) out.teamStats = prev.teamStats;
    }
    try {
      const j = await getJSON(`${EL3}/teams/advanced?${q}`);
      const rows = (j.teams || j.data || []).map(r => { const tm = r.team || {};
        return {
          team: tm.name, code: tm.code, m: num(r.gamesPlayed),
          efg: pctNum(r.effectiveFieldGoalPercentage), ts: pctNum(r.trueShootingPercentage),
          orPct: pctNum(r.offensiveReboundsPercentage), drPct: pctNum(r.defensiveReboundsPercentage), rebPct: pctNum(r.reboundsPercentage),
          astTo: num(r.assistsToTurnoversRatio), astRatio: pctNum(r.assistsRatio), toRatio: pctNum(r.turnoversRatio),
          p2Rate: pctNum(r.twoPointRate), p3Rate: pctNum(r.threePointRate), ftRate: pctNum(r.freeThrowsRate),
          pts2Pct: pctNum(r.pointsFromTwoPointersPercentage), pts3Pct: pctNum(r.pointsFromThreePointersPercentage), ptsFtPct: pctNum(r.pointsFromFreeThrowsPercentage),
        };
      }).filter(t => t.team);
      if (rows.length) { out.teamAdvanced = rows; anyV3Ok = true; }
      log('EuroLeague gelişmiş takım istatistikleri:', rows.length);
    } catch (e) {
      log('EuroLeague gelişmiş takım istatistikleri alınamadı:', e.message);
      if (prev && prev.teamAdvanced) out.teamAdvanced = prev.teamAdvanced;
    }
    try {
      const j = await getJSON(`${EL3}/players/advanced?${q}`);
      const rows = (j.players || j.data || []).map(r => { const pl = r.player || {}, tm = pl.team || r.team || {};
        return {
          lg: 'EuroLeague', team: pick(tm.name, tm.tvCodes, tm.code), teamCode: tm.code,
          name: pl.name, age: num(pl.age), img: pl.imageUrl, m: num(r.gamesPlayed), min: num(r.minutesPlayed),
          efg: pctNum(r.effectiveFieldGoalPercentage), ts: pctNum(r.trueShootingPercentage),
          orPct: pctNum(r.offensiveReboundsPercentage), drPct: pctNum(r.defensiveReboundsPercentage), rebPct: pctNum(r.reboundsPercentage),
          astTo: num(r.assistsToTurnoversRatio), astRatio: pctNum(r.assistsRatio), toRatio: pctNum(r.turnoversRatio),
          p2Rate: pctNum(r.twoPointAttemptsRatio), p3Rate: pctNum(r.threePointAttemptsRatio), ftRate: pctNum(r.freeThrowsRate),
          poss: num(r.possesions),
        };
      }).filter(p => p.name && p.m);
      if (rows.length) { out.advanced = rows; anyV3Ok = true; }
      log('EuroLeague gelişmiş oyuncu istatistikleri:', rows.length);
    } catch (e) {
      log('EuroLeague gelişmiş oyuncu istatistikleri alınamadı:', e.message);
      if (prev && prev.advanced) out.advanced = prev.advanced;
    }
    if (anyV3Ok) out.statsChecked = new Date().toISOString();
    else if (prev && prev.statsChecked) out.statsChecked = prev.statsChecked;
  }
  if (!out.error && !out.teamFixtures.length) out.error = 'EuroLeague verisinde Beşiktaş maçı bulunamadı.';
  return out;
}

// ---------------- A2: ESPN tek maç özeti (doğrulanmış gerçek şema) ----------------
function parseClockMin(clockStr) {
  const s = String(clockStr || '').trim();
  const m = /(\d+)/.exec(s);
  return m ? Number(m[1]) : null;
}

function parseEspnSummary(cleanId, r) {
  if (!r || typeof r !== 'object') return null;
  const comp = (r.header && r.header.competitions && r.header.competitions[0]) || {};
  const competitors = comp.competitors || [];
  const H = competitors.find(c => c.homeAway === 'home') || competitors[0] || {};
  const A = competitors.find(c => c.homeAway === 'away') || competitors[1] || {};
  const stType = (comp.status && comp.status.type) || {};
  const completed = Boolean(stType.completed || stType.state === 'post');
  const stats = ((r.boxscore && r.boxscore.teams) || []).map(t => ({
    team: (t.team && t.team.displayName) || '',
    homeAway: t.homeAway || '',
    stats: (t.statistics || []).map(s => ({ k: s.name || s.label, label: s.label || s.name, v: s.displayValue })),
  }));
  const rawEvents = Array.isArray(r.keyEvents) ? r.keyEvents : [];
  const events = rawEvents.map(ev => ({
    min: (ev.clock && ev.clock.displayValue) || '',
    type: (ev.type && ev.type.text) || '',
    text: ev.text || ev.shortText || '',
    team: (ev.team && ev.team.displayName) || '',
    scoring: Boolean(ev.scoringPlay),
    participants: (ev.participants || []).map(p => (p.athlete && pick(p.athlete.displayName, p.athlete.shortName)) || '').filter(Boolean),
  }));

  // Goller, kartlar ve oyuncu değişiklikleri (yalnız gerçek API yanıtındaki doğrulanmış alanlar)
  const commentary = Array.isArray(r.commentary) ? r.commentary : [];
  const goals = [];
  const cards = [];
  const substitutions = [];
  for (const ev of rawEvents) {
    const minTxt = (ev.clock && ev.clock.displayValue) || '';
    const minNum = parseClockMin(minTxt);
    const typeTxt = (ev.type && ev.type.text) || '';
    const team = (ev.team && ev.team.displayName) || '';
    const parts = (ev.participants || []).map(p => (p.athlete && pick(p.athlete.displayName, p.athlete.shortName)) || '').filter(Boolean);
    const txt = ev.text || ev.shortText || '';
    if (ev.scoringPlay) {
      const isPenalty = /penalty/i.test(typeTxt) || /penalty/i.test(txt);
      const isOwnGoal = /own goal/i.test(typeTxt) || /own goal/i.test(txt);
      let assist = null;
      if (parts.length >= 2) assist = parts[1];
      else {
        const comm = commentary.find(c => (c.time && c.time.displayValue) === minTxt && /assist(?:ed)?\s+by\s+([^.(]+)/i.test(c.text || ''));
        if (comm) {
          const am = /assist(?:ed)?\s+by\s+([^.(]+)/i.exec(comm.text);
          if (am) assist = am[1].trim();
        }
      }
      goals.push({
        min: minNum,
        minText: minTxt,
        team,
        bjk: /be[sş]ikta[sş]/i.test(team),
        scorer: parts[0] || txt.replace(/\s*\([^)]*\).*$/, '').trim(),
        assist: isPenalty || isOwnGoal ? null : assist,
        note: isPenalty ? '(pen)' : isOwnGoal ? '(k.k.)' : (assist ? `(${assist})` : ''),
        isPenalty,
        isOwnGoal,
        source: 'ESPN',
      });
    } else if (/card/i.test(typeTxt)) {
      cards.push({
        min: minNum,
        minText: minTxt,
        team,
        player: parts[0] || '',
        card: /red/i.test(typeTxt) ? 'Kırmızı' : 'Sarı',
      });
    } else if (/substitution/i.test(typeTxt)) {
      substitutions.push({
        min: minNum,
        minText: minTxt,
        team,
        inPlayer: parts[0] || '',
        outPlayer: parts[1] || '',
      });
    }
  }

  // Dizilişler ve oyuncu istatistikleri (ESPN puan/xG vermez; olmayan alan uydurulmaz)
  const lineups = (r.rosters || []).map(ro => ({
    team: (ro.team && ro.team.displayName) || '',
    homeAway: ro.homeAway || '',
    formation: ro.formation || '',
    players: (ro.roster || []).map(a => {
      const stMap = {};
      for (const st of a.stats || []) {
        if (st && st.name) stMap[st.name] = num(st.value ?? st.displayValue);
      }
      const subInPlay = (a.plays || []).find(p => p.substitution && a.subbedIn);
      const subOutPlay = (a.plays || []).find(p => p.substitution && a.subbedOut);
      return {
        name: (a.athlete && pick(a.athlete.displayName, a.athlete.fullName)) || '',
        jersey: a.jersey || '',
        pos: (a.position && pick(a.position.abbreviation, a.position.name)) || '',
        starter: Boolean(a.starter),
        subbedIn: Boolean(a.subbedIn),
        subbedOut: Boolean(a.subbedOut),
        subInMin: subInPlay && subInPlay.clock ? parseClockMin(subInPlay.clock.displayValue) : null,
        subOutMin: subOutPlay && subOutPlay.clock ? parseClockMin(subOutPlay.clock.displayValue) : null,
        stats: stMap,
      };
    }).filter(p => p.name),
  }));

  return {
    id: 'e' + cleanId,
    venue: (r.gameInfo && r.gameInfo.venue && r.gameInfo.venue.fullName) || '',
    attendance: (r.gameInfo && r.gameInfo.attendance) || null,
    status: stType.description || '',
    state: stType.state || '',
    completed,
    home: (H.team && H.team.displayName) || '',
    away: (A.team && A.team.displayName) || '',
    hs: num(H.score),
    as: num(A.score),
    stats,
    events,
    goals,
    cards,
    substitutions,
    lineups,
  };
}

async function espnMatchSummary(eventId, timeoutMs = 15000) {
  const cleanId = String(eventId || '').replace(/^e/, '').replace(/[^0-9]/g, '');
  if (!cleanId) return null;
  const r = await getJSON(`${ESPN}/all/summary?event=${cleanId}`, timeoutMs);
  return parseEspnSummary(cleanId, r);
}

// Opsiyonel ek alan çıkarıcı (PR #8): ESPN takım özeti istatistiklerinden pas%, orta%, müdahale, şut ve kartları ayırır.
function espnExtractTeamMetrics(summary) {
  if (!summary || !Array.isArray(summary.stats)) return [];
  const pickStat = (list, re) => {
    const f = (list || []).find(s => re.test(String(s.k || s.label || '')));
    return f ? f.v : null;
  };
  return summary.stats.map(t => ({
    team: t.team || '',
    homeAway: t.homeAway || '',
    passPct: pickStat(t.stats, /pass.*pct|passPct/i),
    crossPct: pickStat(t.stats, /cross/i),
    tackles: pickStat(t.stats, /tackle/i),
    shots: pickStat(t.stats, /totalShots|shots/i),
    shotsOnTarget: pickStat(t.stats, /shotsOnTarget/i),
    yellowCards: pickStat(t.stats, /yellowCards/i),
    redCards: pickStat(t.stats, /redCards/i),
  }));
}

// ---------------- A2: EuroLeague çeyrek skorları + oyuncu kutu skoru (doğrulanmış v2 şeması) ----------------
function formatSecondsToMMSS(sec) {
  const n = num(sec);
  if (n == null || n <= 0) return 'DNP';
  const totalSec = Math.round(n);
  const mm = Math.floor(totalSec / 60);
  const ss = totalSec % 60;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

function parseElBoxscore(gameCode, gameMeta, statsPayload) {
  const localStats = (statsPayload && statsPayload.local) || {};
  const roadStats = (statsPayload && statsPayload.road) || {};
  const localMeta = (gameMeta && (gameMeta.local || gameMeta.home)) || {};
  const roadMeta = (gameMeta && (gameMeta.road || gameMeta.away)) || {};

  const shoot = side => {
    const tot = (side && side.total) || {};
    const pct = (m, a) => (a > 0 ? Math.round((m / a) * 1000) / 10 : null);
    return {
      p2Pct: pct(num(tot.fieldGoalsMade2) || 0, num(tot.fieldGoalsAttempted2) || 0),
      p3Pct: pct(num(tot.fieldGoalsMade3) || 0, num(tot.fieldGoalsAttempted3) || 0),
      ftPct: pct(num(tot.freeThrowsMade) || 0, num(tot.freeThrowsAttempted) || 0),
    };
  };

  const mapTotal = side => {
    const t = (side && side.total) || null;
    if (!t) return null;
    return {
      pts: num(t.points),
      p2m: num(t.fieldGoalsMade2), p2a: num(t.fieldGoalsAttempted2),
      p3m: num(t.fieldGoalsMade3), p3a: num(t.fieldGoalsAttempted3),
      ftm: num(t.freeThrowsMade), fta: num(t.freeThrowsAttempted),
      or: num(t.offensiveRebounds), dr: num(t.defensiveRebounds), reb: num(t.totalRebounds),
      ast: num(t.assistances), stl: num(t.steals), to: num(t.turnovers),
      blkF: num(t.blocksFavour), blkA: num(t.blocksAgainst),
      pf: num(t.foulsCommited), fd: num(t.foulsReceived),
      pir: num(t.valuation),
    };
  };

  const mapPlayers = side => ((side && Array.isArray(side.players)) ? side.players : []).map(row => {
    const pl = row.player || {};
    const person = pl.person || {};
    const st = row.stats || {};
    const sec = num(st.timePlayed) || 0;
    return {
      name: pick(person.name, person.alias, ''),
      dorsal: pick(pl.dorsal, st.dorsal, ''),
      position: pl.positionName || '',
      starter: Boolean(st.startFive),
      timePlayedSec: sec,
      min: formatSecondsToMMSS(sec),
      pts: num(st.points) ?? 0,
      p2m: num(st.fieldGoalsMade2) ?? 0, p2a: num(st.fieldGoalsAttempted2) ?? 0,
      p3m: num(st.fieldGoalsMade3) ?? 0, p3a: num(st.fieldGoalsAttempted3) ?? 0,
      ftm: num(st.freeThrowsMade) ?? 0, fta: num(st.freeThrowsAttempted) ?? 0,
      or: num(st.offensiveRebounds) ?? 0, dr: num(st.defensiveRebounds) ?? 0, reb: num(st.totalRebounds) ?? 0,
      ast: num(st.assistances) ?? 0, stl: num(st.steals) ?? 0, to: num(st.turnovers) ?? 0,
      blkF: num(st.blocksFavour) ?? 0, blkA: num(st.blocksAgainst) ?? 0,
      pf: num(st.foulsCommited) ?? 0, fd: num(st.foulsReceived) ?? 0,
      pir: num(st.valuation) ?? 0,
      plusMinus: num(st.plusMinus),
    };
  }).filter(p => p.name);

  const hp = extractElPartials(localMeta.partials ? localMeta : localStats);
  const ap = extractElPartials(roadMeta.partials ? roadMeta : roadStats);
  const overtime = Object.keys(hp.extra).length > 0 || Object.keys(ap.extra).length > 0 || hp.quarters.length > 4;

  return {
    gameCode: Number(gameCode),
    played: Boolean(gameMeta ? gameMeta.played : (localStats.total && roadStats.total)),
    homeCode: (localMeta.club && localMeta.club.code) || null,
    awayCode: (roadMeta.club && roadMeta.club.code) || null,
    homeScore: num(localMeta.score ?? (localStats.total && localStats.total.points)),
    awayScore: num(roadMeta.score ?? (roadStats.total && roadStats.total.points)),
    homeQuarters: hp.quarters,
    awayQuarters: ap.quarters,
    overtime,
    ...(overtime ? { extraPeriods: { home: hp.extra, away: ap.extra } } : {}),
    homeShooting: shoot(localStats),
    awayShooting: shoot(roadStats),
    homeTotal: mapTotal(localStats),
    awayTotal: mapTotal(roadStats),
    homePlayers: mapPlayers(localStats),
    awayPlayers: mapPlayers(roadStats),
  };
}

async function euroleagueGameBreakdown(seasonLabel, gameCode, timeoutMs = 15000) {
  const y = +String(seasonLabel || '').slice(0, 4);
  const code = Number(String(gameCode || '').replace(/^el/i, ''));
  if (!y || !Number.isFinite(code)) return null;
  try {
    const [gameMeta, statsPayload] = await Promise.all([
      getJSON(`${EL}/E${y}/games/${code}`, timeoutMs).catch(() => null),
      getJSON(`${EL}/E${y}/games/${code}/stats`, timeoutMs).catch(() => null),
    ]);
    if (!gameMeta && !statsPayload) return null;
    return parseElBoxscore(code, gameMeta, statsPayload);
  } catch (e) {
    return null;
  }
}

module.exports = {
  trLeague,
  espnEvent,
  elGame,
  espnFootball,
  euroleague,
  computeSoccerSplits,
  computeBasketSplits,
  espnMatchSummary,
  parseEspnSummary,
  espnExtractTeamMetrics,
  euroleagueGameBreakdown,
  parseElBoxscore,
  extractElPartials,
  fetchWithBackoff,
  getRequestReport,
  resetRequestReport,
  loadRequestReport,
};

