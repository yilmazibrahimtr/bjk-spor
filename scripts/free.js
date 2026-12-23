// Ücretsiz fikstür kaynakları:
//  - Futbol: ESPN'in herkese açık JSON servisi (Süper Lig, UEFA kupaları, kupa maçları; logolar dahil)
//  - Basketbol: EuroLeague'in resmi açık API'si (EuroLeague maçları; armalar dahil)
// Çıktı, uygulamanın beklediği ortak biçimdedir: { team, teamFixtures, leagues:[{id,name,fixtures,standings}], logos }
// v2.5 (PR #4): EuroLeague v3 advanced istatistikleri (teamAdvanced / advanced) ve
//               sıfır ek istekle Genel / Ev / Deplasman + Son 5 Form (splits) özetleri.
'use strict';

const UA = { 'User-Agent': 'Mozilla/5.0 (bjk-spor; herkese acik spor sitesi)', Accept: 'application/json' };
async function getJSON(url, timeoutMs = 20000) {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(timeoutMs) });
  if (!r.ok) throw new Error(`${url} → ${r.status}`);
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
  const done = (fixtures || []).filter(f => f && f.status === 'FT' && f.hs != null && f.as != null && f.home && f.away)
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
  const done = (fixtures || []).filter(f => f && f.status === 'FT' && f.hs != null && f.as != null && f.home && f.away)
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
const ESPN_LEAGUES = [['tur.1', 'Süper Lig'], ['uefa.europa', 'UEFA Avrupa Ligi'], ['uefa.champions', 'UEFA Şampiyonlar Ligi'], ['uefa.europa.conf', 'UEFA Konferans Ligi'], ['tur.cup', 'Türkiye Kupası']];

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
  if (/turkish super lig|süper lig|super lig/i.test(n)) return 'Süper Lig';
  if (/europa conference|conference/i.test(n)) return 'UEFA Konferans Ligi';
  if (/europa/i.test(n)) return 'UEFA Avrupa Ligi';
  if (/champions/i.test(n)) return 'UEFA Şampiyonlar Ligi';
  if (/turkish cup|kupa|cup/i.test(n)) return 'Türkiye Kupası';
  return n;
}
async function espnFootball(seasonLabel, log, prev) {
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
  // Rakip takımların maçları (rakip sayfaları ve karşılaştırma için) — 6 saatte bir
  const fresh = prev && prev.leaguesChecked && (Date.now() - Date.parse(prev.leaguesChecked)) < 6 * 3600e3 && prev.leagues && prev.leagues.length;
  if (fresh) { out.leagues = prev.leagues; out.leaguesChecked = prev.leaguesChecked; Object.assign(out.logos, prev.logos || {}); }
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
  try { Object.assign(out, await espnPlayers(prev, log)); } catch (e) { log('ESPN oyuncu istatistikleri alınamadı:', e.message); }
  return out;
}

// ---------------- ESPN oyuncu istatistikleri (Süper Lig + Avrupa Ligi, tüm takımlar) ----------------
const PSTAT = { appearances: 'm', subIns: 'sub', totalGoals: 'g', goalAssists: 'a', totalShots: 'sh', shotsOnTarget: 'sot', yellowCards: 'yc', redCards: 'rc', foulsCommitted: 'fc', foulsSuffered: 'fs', offsides: 'off', saves: 'sv', goalsConceded: 'ga', shotsFaced: 'sf', ownGoals: 'og' };
async function espnPlayers(prev, log) {
  const fresh = prev && prev.playersChecked && (Date.now() - Date.parse(prev.playersChecked)) < 6 * 3600e3 && prev.players && prev.players.length;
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
function elGame(g) {
  const side = s => { const c = (s && (s.club || s.team)) || {}; return { id: pick(c.code, c.id, c.name), name: pick(c.name, c.editorialName, c.abbreviatedName, ''), logo: c.images && pick(c.images.crest, c.images.logo) } };
  const H = side(g.local || g.home), A = side(g.road || g.away);
  const played = !!(g.played || (g.status && /result|final|played/i.test(g.status)));
  const sc = s => num(s && pick(s.score, s.points));
  return {
    id: 'el' + pick(g.gameCode, g.id, g.identifier), date: pick(g.utcDate, g.date), status: played ? 'FT' : 'NS',
    league: { id: 'E', name: 'EuroLeague', round: g.round ? (typeof g.round === 'object' ? pick(g.round.name, g.round.round && g.round.round + '. tur') : g.round + '. tur') : '' },
    home: H, away: A, hs: played ? sc(g.local || g.home) : null, as: played ? sc(g.road || g.away) : null,
    venue: (g.venue && pick(g.venue.name, g.venue.code)) || ''
  };
}
async function euroleague(seasonLabel, log, prev) {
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
  // Tüm takımların oyuncu ve takım istatistikleri (maç başı ortalama)
  const EL3 = 'https://api-live.euroleague.net/v3/competitions/E/statistics';
  const q = `seasonMode=Single&seasonCode=E${y}&statisticMode=PerGame&limit=600`;
  try {
    const j = await getJSON(`${EL3}/players/traditional?${q}`);
    out.players = (j.players || j.data || []).map(r => { const pl = r.player || {}, tm = pl.team || r.team || {};
      return { lg: 'EuroLeague', team: pick(tm.name, tm.tvCodes, tm.code), teamCode: tm.code, name: pl.name, img: pl.imageUrl, m: num(r.gamesPlayed), gs: num(r.gamesStarted), min: num(r.minutesPlayed), pts: num(r.pointsScored),
        p2m: num(r.twoPointersMade), p2a: num(r.twoPointersAttempted), p3m: num(r.threePointersMade), p3a: num(r.threePointersAttempted), ftm: num(r.freeThrowsMade), fta: num(r.freeThrowsAttempted),
        or: num(r.offensiveRebounds), dr: num(r.defensiveRebounds), reb: num(r.totalRebounds), ast: num(r.assists), stl: num(r.steals), to: num(r.turnovers), blk: num(r.blocks), pf: num(r.foulsCommited), fd: num(r.foulsDrawn), pir: num(r.pir) }; })
      .filter(p => p.name && p.m);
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
    log('EuroLeague takım istatistikleri:', out.teamStats.length);
  } catch (e) {
    log('EuroLeague takım istatistikleri alınamadı:', e.message);
    if (prev && prev.teamStats) out.teamStats = prev.teamStats;
  }
  // v3 Gelişmiş istatistikler (eFG%, TS%, OR%, DR%, REB%, AST/TO, AST%, TO%, şut dağılımı) — ücretsiz/anahtarsız
  try {
    const j = await getJSON(`${EL3}/teams/advanced?${q}`);
    const rows = (j.teams || j.data || []).map(r => { const tm = r.team || {};
      return {
        team: tm.name, code: tm.code, m: num(r.gamesPlayed),
        efg: pctNum(r.effectiveFieldGoalPercentage),
        ts: pctNum(r.trueShootingPercentage),
        orPct: pctNum(r.offensiveReboundsPercentage),
        drPct: pctNum(r.defensiveReboundsPercentage),
        rebPct: pctNum(r.reboundsPercentage),
        astTo: num(r.assistsToTurnoversRatio),
        astRatio: pctNum(r.assistsRatio),
        toRatio: pctNum(r.turnoversRatio),
        p2Rate: pctNum(r.twoPointRate),
        p3Rate: pctNum(r.threePointRate),
        ftRate: pctNum(r.freeThrowsRate),
        pts2Pct: pctNum(r.pointsFromTwoPointersPercentage),
        pts3Pct: pctNum(r.pointsFromThreePointersPercentage),
        ptsFtPct: pctNum(r.pointsFromFreeThrowsPercentage),
      };
    }).filter(t => t.team);
    if (rows.length) out.teamAdvanced = rows;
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
        efg: pctNum(r.effectiveFieldGoalPercentage),
        ts: pctNum(r.trueShootingPercentage),
        orPct: pctNum(r.offensiveReboundsPercentage),
        drPct: pctNum(r.defensiveReboundsPercentage),
        rebPct: pctNum(r.reboundsPercentage),
        astTo: num(r.assistsToTurnoversRatio),
        astRatio: pctNum(r.assistsRatio),
        toRatio: pctNum(r.turnoversRatio),
        p2Rate: pctNum(r.twoPointAttemptsRatio),
        p3Rate: pctNum(r.threePointAttemptsRatio),
        ftRate: pctNum(r.freeThrowsRate),
        poss: num(r.possesions),
      };
    }).filter(p => p.name && p.m);
    if (rows.length) out.advanced = rows;
    log('EuroLeague gelişmiş oyuncu istatistikleri:', rows.length);
  } catch (e) {
    log('EuroLeague gelişmiş oyuncu istatistikleri alınamadı:', e.message);
    if (prev && prev.advanced) out.advanced = prev.advanced;
  }
  if (!out.error && !out.teamFixtures.length) out.error = 'EuroLeague verisinde Beşiktaş maçı bulunamadı.';
  return out;
}

// Opsiyonel: ESPN tek maç özeti (istatistik, zaman çizelgesi, diziliş) — kibar zaman aşımı + zarif hata dönüşü.
async function espnMatchSummary(eventId, timeoutMs = 15000) {
  const cleanId = String(eventId || '').replace(/^e/, '').replace(/[^0-9]/g, '');
  if (!cleanId) return null;
  const r = await getJSON(`${ESPN}/all/summary?event=${cleanId}`, timeoutMs);
  const comp = (r.header && r.header.competitions && r.header.competitions[0]) || {};
  const stats = ((r.boxscore && r.boxscore.teams) || []).map(t => ({
    team: (t.team && t.team.displayName) || '',
    homeAway: t.homeAway || '',
    stats: (t.statistics || []).map(s => ({ k: s.name || s.label, label: s.label || s.name, v: s.displayValue })),
  }));
  const events = (r.keyEvents || []).map(ev => ({
    min: (ev.clock && ev.clock.displayValue) || '',
    type: (ev.type && ev.type.text) || '',
    text: ev.text || ev.shortText || '',
    team: (ev.team && ev.team.displayName) || '',
    scoring: !!ev.scoringPlay,
  }));
  return { id: 'e' + cleanId, venue: (r.gameInfo && r.gameInfo.venue && r.gameInfo.venue.fullName) || '', attendance: r.gameInfo && r.gameInfo.attendance || null, stats, events, status: (comp.status && comp.status.type && comp.status.type.description) || '' };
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

// Opsiyonel ek alan çıkarıcı (PR #8): EuroLeague maç kutusundan çeyrek skorları, 2S/3S/SA verimi ve momentum özeti.
async function euroleagueGameBreakdown(seasonLabel, gameCode, timeoutMs = 15000) {
  const y = +String(seasonLabel || '').slice(0, 4);
  const code = Number(gameCode);
  if (!y || !Number.isFinite(code)) return null;
  try {
    const r = await getJSON(`${EL}/E${y}/games/${code}/stats`, timeoutMs);
    const local = (r && r.local) || {};
    const road = (r && r.road) || {};
    const shoot = side => {
      const tot = (side && side.total) || {};
      const pct = (m, a) => (a > 0 ? Math.round((m / a) * 1000) / 10 : null);
      return {
        p2Pct: pct(num(tot.fieldGoalsMade2) || 0, num(tot.fieldGoalsAttempted2) || 0),
        p3Pct: pct(num(tot.fieldGoalsMade3) || 0, num(tot.fieldGoalsAttempted3) || 0),
        ftPct: pct(num(tot.freeThrowsMade) || 0, num(tot.freeThrowsAttempted) || 0),
      };
    };
    const qtr = side => (side && Array.isArray(side.partials)) ? side.partials.map(x => num(x)) : [];
    return {
      gameCode: code,
      homeQuarters: qtr(local),
      awayQuarters: qtr(road),
      homeShooting: shoot(local),
      awayShooting: shoot(road),
    };
  } catch (e) {
    return null;
  }
}

module.exports = { espnFootball, euroleague, computeSoccerSplits, computeBasketSplits, espnMatchSummary, espnExtractTeamMetrics, euroleagueGameBreakdown };
