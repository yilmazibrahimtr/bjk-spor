/* Beşiktaş Takip — Excel okuyucu ve veri çıkarıcı.
   JSZip ile .xlsx açar, hücre değerlerini (formüllerin son hesaplanmış hâli) okur
   ve futbol / basketbol veri modelini üretir. Tarayıcıda ve node'da çalışır. */
(function (G) {
  'use strict';

  const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  function dec(s) {
    return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e) => {
      if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
      return ENT[e.toLowerCase()] || m;
    });
  }
  function textOf(xml) { // tüm <t> içeriklerini birleştir
    let out = '', re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g, m;
    while ((m = re.exec(xml))) out += m[1];
    return dec(out);
  }
  function colIdx(ref) { // "AB12" -> 27 (0 tabanlı)
    let n = 0, i = 0;
    for (; i < ref.length; i++) { const c = ref.charCodeAt(i); if (c < 65) break; n = n * 26 + (c - 64); }
    return [n - 1, parseInt(ref.slice(i), 10) - 1];
  }

  async function openWorkbook(data, JSZipLib) {
    const zip = await JSZipLib.loadAsync(data);
    const rd = p => { const f = zip.file(p); return f ? f.async('string') : Promise.resolve(''); };
    const wbXml = await rd('xl/workbook.xml');
    const relXml = await rd('xl/_rels/workbook.xml.rels');
    const rels = {};
    relXml.replace(/<Relationship\b([^>]*)\/?>/g, (m, a) => {
      const id = /Id="([^"]+)"/.exec(a), t = /Target="([^"]+)"/.exec(a);
      if (id && t) rels[id[1]] = t[1].replace(/^\/?xl\//, '').replace(/^\//, '');
      return m;
    });
    const sheets = [];
    wbXml.replace(/<sheet\b([^>]*)\/?>/g, (m, a) => {
      const n = /name="([^"]*)"/.exec(a), r = /r:id="([^"]+)"/.exec(a);
      if (n && r) sheets.push({ name: dec(n[1]), path: 'xl/' + rels[r[1]] });
      return m;
    });
    const ssXml = await rd('xl/sharedStrings.xml');
    const ss = [];
    ssXml.replace(/<si>([\s\S]*?)<\/si>/g, (m, inner) => { ss.push(textOf(inner)); return m; });
    // Hücre içi resimler (Excel "Hücreye yerleştir"): vm -> xl/media/...
    const vmImg = [];
    try {
      const md = await rd('xl/metadata.xml');
      if (md) {
        const fut = []; const fm = /<futureMetadata[^>]*name="XLRICHVALUE"[^>]*>([\s\S]*?)<\/futureMetadata>/.exec(md);
        if (fm) fm[1].replace(/<bk>([\s\S]*?)<\/bk>/g, (m, b) => { const i = /rvb i="(\d+)"/.exec(b); fut.push(i ? +i[1] : -1); return m; });
        const vmB = /<valueMetadata[^>]*>([\s\S]*?)<\/valueMetadata>/.exec(md);
        const vmList = []; if (vmB) vmB[1].replace(/<bk>([\s\S]*?)<\/bk>/g, (m, b) => { const rc = /<rc t="\d+" v="(\d+)"/.exec(b); vmList.push(rc ? +rc[1] : -1); return m; });
        const struct = []; (await rd('xl/richData/rdrichvaluestructure.xml')).replace(/<s [^>]*>([\s\S]*?)<\/s>/g, (m, b) => { const keys = []; b.replace(/<k n="([^"]+)"/g, (x, n) => { keys.push(n); return x; }); struct.push(keys); return m; });
        const rvs = []; (await rd('xl/richData/rdrichvalue.xml')).replace(/<rv s="(\d+)"[^>]*>([\s\S]*?)<\/rv>/g, (m, si, b) => { const vals = []; b.replace(/<v[^>]*>([\s\S]*?)<\/v>/g, (x, v) => { vals.push(v); return x; }); const keys = struct[+si] || []; const k = keys.indexOf('_rvRel:LocalImageIdentifier'); rvs.push(k >= 0 ? +vals[k] : -1); return m; });
        const relIds = []; (await rd('xl/richData/richValueRel.xml')).replace(/<rel [^>]*r:id="([^"]+)"/g, (m, id) => { relIds.push(id); return m; });
        const rr = {}; (await rd('xl/richData/_rels/richValueRel.xml.rels')).replace(/<Relationship\b([^>]*)\/?>/g, (m, a) => { const id = /Id="([^"]+)"/.exec(a), t = /Target="([^"]+)"/.exec(a); if (id && t) rr[id[1]] = 'xl/' + t[1].replace(/^\.\.\//, '').replace(/^\/?xl\//, ''); return m; });
        vmList.forEach((fi, i) => { const rv = fut[fi]; const rel = rvs[rv]; const target = rr[relIds[rel]]; vmImg[i + 1] = target || null; });
      }
    } catch (e) { /* resim yoksa sorun değil */ }
    const media = async p => { const f = zip.file(p); return f ? f.async('uint8array') : null; };
    const cache = {};
    async function sheet(name) {
      if (cache[name]) return cache[name];
      const sh = sheets.find(s => s.name === name);
      if (!sh) return null;
      const xml = await rd(sh.path);
      const grid = []; grid.imgs = [];
      const re = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
      let m;
      while ((m = re.exec(xml))) {
        const attrs = m[1], body = m[2];
        const r = /\br="([A-Z]+\d+)"/.exec(attrs);
        if (!r) continue;
        const vm = /\bvm="(\d+)"/.exec(attrs);
        if (vm && vmImg[+vm[1]]) { const [c0, r0] = colIdx(r[1]); (grid.imgs[r0] || (grid.imgs[r0] = []))[c0] = vmImg[+vm[1]]; }
        if (!body) continue;
        const t = (/\bt="([^"]+)"/.exec(attrs) || [])[1];
        let v;
        if (t === 'inlineStr') v = textOf(body);
        else {
          const vm = /<v>([\s\S]*?)<\/v>/.exec(body);
          if (!vm) continue;
          const raw = dec(vm[1]);
          if (t === 's') v = ss[+raw];
          else if (t === 'str' || t === 'e') v = raw;
          else if (t === 'b') v = raw === '1';
          else v = raw === '' ? null : (isNaN(+raw) ? raw : +raw);
        }
        if (v === '' || v == null) continue;
        const [c, rr] = colIdx(r[1]);
        (grid[rr] || (grid[rr] = []))[c] = v;
      }
      cache[name] = grid;
      return grid;
    }
    return { names: sheets.map(s => s.name), sheet, media, cached: () => Object.keys(cache).map(k => [k, cache[k]]) };
  }

  // ---------- yardımcılar ----------
  const cell = (g, r, c) => (g[r] ? g[r][c] : undefined);
  const S = v => (v == null ? '' : String(v)).replace(/\s+/g, ' ').trim();
  const num = v => (typeof v === 'number' ? v : (v == null || v === '' || isNaN(+String(v).replace(',', '.')) ? null : +String(v).replace(',', '.')));
  function serialToISO(v) {
    if (typeof v === 'number' && v > 20000 && v < 80000) {
      const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v * 864e5));
      return d.toISOString().slice(0, 10);
    }
    if (typeof v === 'string') {
      let m = /(\d{4})-(\d{2})-(\d{2})/.exec(v); if (m) return m[0];
      m = /(\d{2})[./](\d{2})[./](\d{4})/.exec(v); if (m) return `${m[3]}-${m[2]}-${m[1]}`;
    }
    return null;
  }
  const L = s => { let n = 0; for (const ch of s) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
  function headerRow(g, r, from = 0, to = 400) {
    const row = g[r] || [], h = [];
    for (let c = from; c < Math.min(row.length, to); c++) if (row[c] != null) h.push([c, S(row[c])]);
    return h;
  }
  function rowObj(g, r, hdr) {
    const o = {};
    for (const [c, k] of hdr) { const v = cell(g, r, c); if (v != null) o[k] = v; }
    return o;
  }
  function normName(s) {
    return S(s).toLocaleLowerCase('tr').normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/ı/g, 'i').replace(/[^a-z0-9]/g, '');
  }

  // Excel'deki gol/asist toplamları isim yazım farkı yüzünden 0 kalabiliyor; gol listesinden yeniden say
  function lev(a, b) {
    const m = a.length, n = b.length; if (Math.abs(m - n) > 3) return 9;
    let prev = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
    return prev[n];
  }
  function nameKey(s) { return S(s).split(/\s+/).map(normName).filter(Boolean).sort().join(' '); }
  function findPlayer(players, raw) {
    const k = nameKey(raw); if (!k || k.length < 3) return null;
    let best = null, bd = 9;
    for (const p of players) { const d = lev(k, nameKey(p.name)); if (d < bd) { bd = d; best = p; } }
    return bd <= Math.max(1, Math.floor(k.length / 8)) ? best : null;
  }
  function compOf(org) {
    const o = normName(org);
    if (/super|lig$/.test(o) && !/avrupa|uefa|europa|sampiyon|konferans/.test(o)) return 'sl';
    if (/avrupa|uefa|europa|sampiyon|konferans/.test(o)) return 'uel';
    if (/kupa/.test(o)) return 'tk';
    return null;
  }
  function reconcileGoals(out) {
    if (!out.goals.length || !out.players.length) return;
    const byNo = {}; out.matches.forEach(m => { byNo[m.No] = compOf(m['Organizasyon']); });
    const cnt = new Map();
    const bump = (p, comp, k) => { if (!p || !comp) return; const c = cnt.get(p) || {}; c[comp] = c[comp] || { g: 0, a: 0 }; c[comp][k]++; cnt.set(p, c); };
    for (const g of out.goals) {
      if (!g.bjk) continue;
      const comp = byNo[g.match];
      bump(findPlayer(out.players, g.scorer), comp, 'g');
      const rawNote = S(g.note);
      const n = rawNote.replace(/^[\s(\[]+/, '').replace(/[\s)\]]+$/, '').replace(/\s+/g, ' ').trim();
      const isNonPlayer = !n || /^(pen|pen\.|penalt[iı]|penalty|pk|k\.?\s*k\.?|kk|kendi\s+kalesine|og|own\s+goal)$/i.test(n);
      if (!isNonPlayer) bump(findPlayer(out.players, n), comp, 'a');
    }
    for (const [p, c] of cnt) {
      let fixed = false;
      for (const comp of Object.keys(c)) {
        const x = p.comp[comp] || (p.comp[comp] = { m: 0, dk: 0, g: 0, a: 0, ort: null });
        for (const k of ['g', 'a']) if (c[comp][k] > (x[k] || 0)) { x[k] = c[comp][k]; fixed = true; }
      }
      if (fixed && p.comp.all) for (const k of ['g', 'a']) p.comp.all[k] = Math.max(p.comp.all[k] || 0, ['sl', 'uel', 'tk'].reduce((t, cc) => t + ((p.comp[cc] || {})[k] || 0), 0));
      if (fixed) p.fixedFromGoals = true;
    }
  }

  // ---------- FUTBOL ----------
  async function extractFootball(wb) {
    const out = { sport: 'futbol', matches: [], goals: [], details: {}, players: [], updated: new Date().toISOString() };

    // Maç maç takım verisi
    const mm = await wb.sheet('MAÇ MAÇ TAKIM');
    if (mm) {
      let hr = mm.findIndex(r => r && S(r[0]) === 'No');
      if (hr < 0) hr = 2;
      const hdr = headerRow(mm, hr);
      for (let r = hr + 1; r < mm.length; r++) {
        if (!mm[r] || num(mm[r][0]) == null) continue;
        const o = rowObj(mm, r, hdr);
        o.date = serialToISO(o['Tarih']);
        if (!o.date || o['Skor'] == null) continue;
        delete o['_satır'];
        out.matches.push(o);
      }
    }

    // Goller
    const gl = await wb.sheet('_GOL');
    if (gl) {
      const hdr = headerRow(gl, 0);
      for (let r = 1; r < gl.length; r++) {
        if (!gl[r]) continue;
        const o = rowObj(gl, r, hdr);
        const bm = num(o['Beşiktaş dk']), rm = num(o['Rakip dk']);
        if (bm == null && rm == null) continue;
        out.goals.push({
          match: num(o['Maç no']), bjk: bm != null, min: bm != null ? bm : rm,
          scorer: S(bm != null ? o['Beşiktaş golcü'] : o['Rakip golcü']),
          note: S(bm != null ? o['Beşiktaş not'] : o['Rakip not'])
        });
      }
    }

    // Maç detay sayfaları (oyuncu + takım istatistikleri)
    for (const name of wb.names) {
      if (name.startsWith('_')) continue;
      const g = await wb.sheet(name);
      if (!g || S(cell(g, 3, 0)) !== 'Oyuncu') continue;
      const date = serialToISO(cell(g, 1, 10));
      if (!date) continue;
      const row4 = g[3] || [];
      let bcol = row4.findIndex((v, i) => i > 5 && S(v) === 'Beşiktaş');
      if (bcol < 0) bcol = L('AP');
      const phdr = headerRow(g, 3, 0, bcol);
      const players = [];
      for (let r = 4; r < Math.min(g.length, 60); r++) {
        const nm = S(cell(g, r, 0));
        if (!nm) break;
        const o = { name: nm, status: S(cell(g, r, 1)), s: {} };
        for (const [c, k] of phdr.slice(2)) { const v = cell(g, r, c); if (v != null && typeof v === 'number') o.s[k] = v; }
        players.push(o);
      }
      const team = []; let sec = '';
      for (let r = 4; r < Math.min(g.length, 80); r++) {
        const a = cell(g, r, bcol), lab = S(cell(g, r, bcol + 2)), b = cell(g, r, bcol + 4);
        if (!lab && typeof a === 'string' && a.trim()) { sec = S(a).replace(/^[\s▍▌▎▐|•·–—-]+/u, '').trim(); continue; }
        if (lab && (num(a) != null || num(b) != null)) team.push({ sec, k: lab, b: num(a), r: num(b) });
      }
      out.details[date] = { sheet: name, source: S(cell(g, 2, 0)).replace(/^Kaynak\s*·\s*/, '').split(' ')[0], venue: S(cell(g, 2, 10)), players, team };
    }

    // Kadro (genel istatistik)
    const gi = await wb.sheet('GENEL İSTATİSTİK');
    const bios = {};
    for (const name of wb.names) {
      const g = await wb.sheet(name);
      if (!g || S(cell(g, 0, 0)) !== 'GENEL BİLGİLER') continue;
      const b = {};
      for (let r = 1; r < 8; r++) {
        const k1 = S(cell(g, r, 0)), v1 = cell(g, r, 1), k2 = S(cell(g, r, 3)), v2 = cell(g, r, 4);
        if (k1 && v1 != null) b[k1] = v1;
        if (k2 && v2 != null) b[k2] = v2;
      }
      const prev = S(cell(g, 7, 3)); if (prev) b['OYNADIĞI TAKIMLAR'] = prev;
      b.__sheet = name;
      bios[normName(name)] = b;
    }
    if (gi) {
      const groups = [['sl', 'L'], ['uel', 'Q'], ['tk', 'V'], ['all', 'AA']];
      for (let r = 3; r < gi.length; r++) {
        const nm = S(cell(gi, r, L('D')));
        if (!nm) continue;
        const p = {
          no: S(cell(gi, r, L('B'))).replace('#', ''), pos: S(cell(gi, r, L('C'))), name: nm,
          country: S(cell(gi, r, L('E'))), born: S(cell(gi, r, L('F'))), contract: serialToISO(cell(gi, r, L('G'))) || S(cell(gi, r, L('G'))),
          prevTeam: S(cell(gi, r, L('H'))), fee: cell(gi, r, L('I')), value: num(cell(gi, r, L('J'))), wage: num(cell(gi, r, L('K'))), comp: {}
        };
        for (const [k, c0] of groups) {
          const c = L(c0);
          p.comp[k] = { m: num(cell(gi, r, c)) || 0, dk: num(cell(gi, r, c + 1)) || 0, g: num(cell(gi, r, c + 2)) || 0, a: num(cell(gi, r, c + 3)) || 0, ort: num(cell(gi, r, c + 4)) };
        }
        const key = normName(nm);
        let bio = bios[key];
        if (!bio) { const k2 = Object.keys(bios).find(k => k.includes(key.slice(-6)) && k.slice(0, 3) === key.slice(0, 3)); bio = k2 && bios[k2]; }
        if (bio) p.sheet = bio.__sheet;
        if (bio) p.bio = { place: S(bio['DOĞUM YERİ']), height: S(bio['BOY']), foot: S(bio['AYAK']), caps: S(bio['MİLLİ MAÇ']), since: serialToISO(bio['SÖZLEŞME BAŞLANGICI']), teams: S(bio['OYNADIĞI TAKIMLAR']), posLong: S(bio['MEVKİ']) };
        out.players.push(p);
      }
    }
    // Yeni maçın ayrı detay sayfası yoksa puan tablosundaki süreleri kullan.
    const ratingGrid = await wb.sheet('FOTMOB MAÇ PUANI');
    if (ratingGrid) {
      const firstNames = ratingGrid[2] || [], lastNames = ratingGrid[3] || [];
      const playersByName = new Map(out.players.map(p => [normName(p.name), p.name]));
      const matchesByNo = new Map(out.matches.map(m => [num(m.No), m]));
      for (let row = 4; row + 1 < ratingGrid.length; row++) {
        const no = num(cell(ratingGrid, row, 0));
        const match = no > 0 ? matchesByNo.get(no) : null;
        if (!match || out.details[match.date]) continue;
        const players = [];
        for (let col = 6; col < Math.max(firstNames.length, lastNames.length); col++) {
          const first = S(firstNames[col]), last = S(lastNames[col]);
          const minutes = num(cell(ratingGrid, row + 1, col));
          if (!first || !last || !(minutes > 0)) continue;
          const name = first + ' ' + last;
          const s = { 'Dakika': minutes };
          const rating = num(cell(ratingGrid, row, col));
          if (rating > 0) s['Maç puanı (kaynağa göre)'] = rating;
          players.push({ name: playersByName.get(normName(name)) || name, status: '', s });
        }
        if (players.length) out.details[match.date] = { sheet: 'FOTMOB MAÇ PUANI', source: 'FotMob', venue: S(match.Stadyum), players, team: [] };
      }
    }
    reconcileGoals(out);
    return out;
  }

  // ---------- PUAN DURUMU (iki dal için ortak) ----------
  function titleCase(t) {
    t = S(t).replace(/^G[ÜU]NCEL PUAN DURUMU\s*[·\-–]\s*/i, '').replace(/\s*·\s*Lİ?G AŞAMASI$/i, ' · Lig aşaması');
    if (t && t === t.toLocaleUpperCase('tr')) t = t.toLocaleLowerCase('tr').replace(/(^|\s)(\S)/g, (m, a, b) => a + b.toLocaleUpperCase('tr')).replace(/\bUefa\b/, 'UEFA');
    return t;
  }
  const STD_KEYS = [[/^(o|maç|m\.)$/i, 'p'], [/^g$/i, 'w'], [/^b$/i, 'd'], [/^m$/i, 'l'], [/^(a|atılan)$/i, 'f'], [/^(y|yenilen)$/i, 'a'], [/^(p|puan)$/i, 'pts'], [/^sayı \/ maç$/i, 'favg'], [/^yenilen \/ maç$/i, 'aavg']];
  async function extractStandings(wb) {
    const out = [];
    for (const name of wb.names) {
      const ln = name.toLocaleLowerCase('tr');
      if (!/puan durumu|lig tablo|istatisti/.test(ln) || /takım|özel|oyuncu/.test(ln)) continue;
      const g = await wb.sheet(name); if (!g) continue;
      for (let r = 0; r < Math.min(g.length, 400); r++) {
        const row = g[r]; if (!row) continue;
        for (let c = 0; c < row.length; c++) {
          const v = S(row[c]);
          const isSira = v === 'Sıra', isTakim = v === 'Takım' && S(row[c + 1]) === 'G';
          if (!isSira && !isTakim) continue;
          // başlıklar
          const hdr = []; let teamCol = -1;
          for (let k = c; k < c + 16; k++) {
            const h = S(row[k]);
            if (!h) { if (k > c + 2) break; else continue; }
            if (k > c && (h === 'Sıra' || (h === 'Takım' && isTakim))) break;
            if (h === 'Takım') teamCol = k;
            const m = STD_KEYS.find(([re]) => re.test(h));
            if (m) hdr.push([k, m[1]]);
          }
          if (teamCol < 0) continue;
          let title = isTakim ? S(cell(g, r - 2, c)) : '';
          for (let up = 1; up <= 3 && !title; up++) {
            for (const cc of [c, c - 1]) { const t = S(cell(g, r - up, cc)); if (t && t.length > 3 && !/^(■|kaynak)/i.test(t)) { title = t; break; } }
          }
          const rows = [];
          for (let rr = r + 1; rr < g.length; rr++) {
            const team = S(cell(g, rr, teamCol));
            if (!team || (isSira && num(cell(g, rr, c)) == null)) break;
            const o = { pos: isSira ? num(cell(g, rr, c)) : rows.length + 1, team };
            for (const [k, key] of hdr) o[key] = num(cell(g, rr, k));
            if (o.p == null && o.w != null && o.l != null) o.p = o.w + o.l + (o.d || 0);
            if (o.f == null && o.favg != null && o.p) { o.f = Math.round(o.favg * o.p); o.a = Math.round(o.aavg * o.p); }
            rows.push(o);
          }
          if (rows.length >= 4) out.push({ name: titleCase(title.split('\n')[0].split(/ {2,}|\. /)[0]) || name, rows, sheet: name });
        }
      }
    }
    // aynı isimli tabloyu bir kez tut
    const seen = new Set();
    return out.filter(t => { const k = t.name + t.rows.length; if (seen.has(k)) return false; seen.add(k); return true; });
  }
  function seasonOf(dates) {
    const ds = dates.filter(Boolean).sort();
    if (!ds.length) return null;
    const y = +ds[0].slice(0, 4), m = +ds[0].slice(5, 7);
    const s = m >= 7 ? y : y - 1;
    return `${s}-${String((s + 1) % 100).padStart(2, '0')}`;
  }

  // ---------- BASKETBOL ----------
  const BK_MAP = { '#': 'S.N.', 'İlk 5': 'İLK 5', 'H. rib.': 'O.R.', 'S. rib.': 'D.R.', 'Ribaund': 'Total', 'Asist': 'AST', 'Top çalma': 'STL', 'Top kaybı': 'TO', 'Blok': 'Blocks F', 'Faul': 'Fouls C', 'Rakip': 'RAKİP', 'Organizasyon': 'TURNUVA', 'Saha': 'YER' };
  function fixTime(v) { // "0:28:12" -> "28:12", 0.0195 (gün) -> "28:05"
    if (typeof v === 'number' && v > 0 && v < 1) { const s = Math.round(v * 86400); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
    const m = /^(\d+):(\d+):(\d+)/.exec(S(v)); if (m) return (+m[1] * 60 + +m[2]) + ':' + m[3];
    return v;
  }
  async function extractBasketball(wb) {
    const out = { sport: 'basketbol', matches: [], players: [], updated: new Date().toISOString() };
    const ms = await wb.sheet('MAÇ SONUÇLARI');
    const mb = await wb.sheet('MAÇ BAZINDA');
    const mbRows = [];
    if (mb) {
      const hdr = headerRow(mb, 0);
      for (let r = 1; r < mb.length; r++) if (mb[r] && mb[r][0]) mbRows.push(rowObj(mb, r, hdr));
    }
    const oldLayout = ms && ms.some((row, r) => r > 0 && row && num(row[0]) != null && row.some(v => /^\s*\d+\s*-\s*\d+\s*$/.test(S(v))));
    if (oldLayout) {
      const h0 = (ms[0] || []).map(S);
      let sc = h0.indexOf('SONUÇ'); if (sc < 0) sc = L('H');
      let lc = h0.indexOf('SAYI LİDERİ'); if (lc < 0) lc = sc + 2;
      const leaders = (r) => {
        const o = []; const lab = ['Sayı', 'Ribaund', 'Asist', 'PIR'];
        for (let i = 0; i < 4; i++) { const n = S(cell(ms, r, lc + i * 2)), v = num(cell(ms, r, lc + 1 + i * 2)); if (n) o.push({ k: lab[i], n, v }); }
        return o;
      };
      let i = 0;
      for (let r = 1; r < ms.length; r++) {
        if (num(cell(ms, r, 0)) == null) continue;
        const home = S(cell(ms, r, sc - 1)), away = S(cell(ms, r, sc + 1));
        const score = S(cell(ms, r, sc)).split('-').map(x => num(x.trim()));
        if (score[0] == null) continue;
        let pc = -1; for (let c = 3; c < sc - 1; c++) if (/season|sezon|play|final|grup|tur/i.test(S(cell(ms, r, c)))) { pc = c; break; }
        const bjkHome = /be[sş]ikta[sş]/i.test(home);
        const m = { no: num(cell(ms, r, 0)), date: serialToISO(cell(ms, r, 1)), venue: S(cell(ms, r, 2)), phase: pc >= 0 ? S(cell(ms, r, pc)) : '', round: pc >= 0 ? num(cell(ms, r, pc + 1)) : null,
          home, away, hs: score[0], as: score[1], bjkHome, rival: bjkHome ? away : home, leadersHome: leaders(r), leadersAway: leaders(r + 1) };
        const t = mbRows[i];
        if (t) { m.org = S(t['Organizasyon']); m.team = t; } else m.org = /normal sezon/i.test(m.phase) ? 'BSL' : 'EuroLeague';
        out.matches.push(m); i++;
      }
    } else {
      mbRows.forEach((t, i) => {
        const pts = num(t['Atılan sayı']), opp = num(t['Yenilen sayı']);
        if (pts == null || opp == null) return;
        const bjkHome = /^i[cç]/i.test(S(t['Saha']));
        const rival = S(t['Rakip']);
        out.matches.push({ no: i + 1, date: serialToISO(t['Tarih']), venue: '', phase: S(t['Tur / hafta']), round: null, roundLabel: S(t['Tur / hafta']), org: S(t['Organizasyon']),
          home: bjkHome ? 'Beşiktaş' : rival, away: bjkHome ? rival : 'Beşiktaş', hs: bjkHome ? pts : opp, as: bjkHome ? opp : pts, bjkHome, rival, leadersHome: [], leadersAway: [], team: t });
      });
    }
    for (const m of out.matches) {
      m.pts = m.bjkHome ? m.hs : m.as; m.opp = m.bjkHome ? m.as : m.hs; m.res = m.pts > m.opp ? 'G' : 'M';
      if (!m.roundLabel) m.roundLabel = m.round != null ? (m.org === 'BSL' ? m.round + '. hafta' : m.round + '. tur') : S(m.phase);
    }

    for (const name of wb.names) {
      const g = await wb.sheet(name);
      if (!g || !g[0]) continue;
      let games = [], bio = {}, career = [], pname = S(cell(g, 0, 0)), no = '', pos = '', country = '', height = '', born = '';
      const snCol = g[0].findIndex(v => S(v) === 'S.N.');
      const r0 = g[0].map(S);
      if (snCol >= 0 && r0.includes('Dakika') && r0.includes('PIR')) {
        // 2026-27 düzeni (her iki sürüm)
        const hdr = headerRow(g, 0, snCol).filter(([c, k]) => !k.startsWith('_'));
        const pirIdx = hdr.findIndex(([c, k]) => k === 'PIR');
        const H = pirIdx > 0 ? hdr.slice(0, pirIdx + 1) : hdr;
        for (let r = 1; r < g.length; r++) { if (num(cell(g, r, snCol)) == null) continue; games.push(rowObj(g, r, H)); }
        for (let r = 1; r < 14; r++) for (let c = 0; c < Math.min(snCol, 8); c++) {
          const k = S(cell(g, r, c)); const mm = /^(No|Position|Country|Height|Born|Place)\s*:?$/i.exec(k);
          if (mm && cell(g, r, c + 1) != null) bio[mm[1]] = cell(g, r, c + 1);
        }
        no = S(bio.No); pos = S(bio.Position); country = S(bio.Country); height = S(bio.Height);
        born = serialToISO(bio.Born) || S(bio.Born).slice(0, 10); if (bio.Place) born += ', ' + S(bio.Place);
      } else {
        // 2025-26 düzeni: "Maç günlüğü" tablosu
        let hr = -1;
        for (let r = 0; r < Math.min(g.length, 60) && hr < 0; r++) { const row = (g[r] || []).map(S); if (row.includes('#') && row.includes('Dakika') && row.includes('Sayı')) hr = r; }
        if (hr < 0) continue;
        const hdr = headerRow(g, hr).map(([c, k]) => [c, BK_MAP[k] || k]);
        const sn = hdr.find(([c, k]) => k === 'S.N.')[0];
        for (let r = hr + 1; r < g.length; r++) {
          if (num(cell(g, r, sn)) == null) continue;
          const o = rowObj(g, r, hdr);
          if (!o['Dakika'] || Object.keys(o).length <= 3) { o['Dakika'] = 'DNP'; }
          games.push(o);
        }
        const lab = {};
        for (let r = 1; r < hr; r++) for (let c = 0; c < 3; c++) {
          const k = S(cell(g, r, c)); if (!/^(Forma no|Pozisyon|Uyruk|Boy|Doğum)$/.test(k)) continue;
          for (let c2 = c + 1; c2 < c + 6; c2++) if (cell(g, r, c2) != null) { lab[k] = cell(g, r, c2); break; }
        }
        no = S(lab['Forma no']); pos = S(lab['Pozisyon']); country = S(lab['Uyruk']); height = S(lab['Boy']); born = serialToISO(lab['Doğum']) || S(lab['Doğum']);
      }
      if (!games.length) continue;
      for (const o of games) {
        o['Dakika'] = fixTime(o['Dakika']);
        for (const t of ['2P', '3P', 'FT']) {
          const m = /^(\d+)\s*\/\s*(\d+)/.exec(S(o[t + ' İsabet']));
          if (m) { o[t + ' İsabet'] = +m[1]; o[t + ' Deneme'] = +m[2]; }
        }
        if (o['Total'] == null && num(o['O.R.']) != null) o['Total'] = num(o['O.R.']) + (num(o['D.R.']) || 0);
        const mt = out.matches.find(x => x.no === +o['S.N.']);
        if (mt && !o['RAKİP']) o['RAKİP'] = mt.rival;
      }
      for (let r = 1; r < 16; r++) for (let c = 0; c < 12; c++) {
        const s = cell(g, r, c);
        if (typeof s === 'string' && /^\d{4}[-–]\d{2}\s*\n/.test(s) && num(cell(g, r, c + 1)) != null) {
          const parts = s.split('\n');
          career.push({ season: S(parts[0]), team: S(parts.slice(1).join(' ')), pts: num(cell(g, r, c + 1)), reb: num(cell(g, r, c + 2)), ast: num(cell(g, r, c + 3)) });
        }
      }
      out.players.push({ sheet: name, name: pname || name, no: no.replace('#', ''), pos, country, height, born, career, games });
    }
    // Kalan maçlar (Fikstür sayfası): tarih + saat Kore saatiyle (UTC+9) girilir
    const fx = await wb.sheet('Fikstür');
    if (fx) {
      const hr = fx.findIndex(row => row && row.some(v => S(v) === 'Tarih') && row.some(v => S(v) === 'Yarışma'));
      if (hr >= 0) {
        const h = fx[hr].map(S), ix = k => h.indexOf(k);
        out.fixtures = [];
        for (let r = hr + 1; r < fx.length; r++) {
          const row = fx[r]; if (!row) continue;
          const day = serialToISO(row[ix('Tarih')]), opp = S(row[ix('Rakip')]);
          if (!day || !opp) continue;
          const t = /^(\d{1,2}):(\d{2})$/.exec(S(row[ix('Saat')]));
          const date = t ? new Date(Date.parse(`${day}T${t[1].padStart(2, '0')}:${t[2]}:00+09:00`)).toISOString().replace('.000Z', 'Z') : day;
          out.fixtures.push({ date, home: S(row[ix('İç/Dış')]) !== 'Dış', org: S(row[ix('Yarışma')]), round: S(row[ix('Tur / hafta')]), opp, venue: S(row[ix('Salon')]).replace(/^—$/, ''), tv: S(row[ix('Yayın')]).replace(/^—$/, ''), note: S(row[ix('Not')]) });
        }
      }
    }
    return out;
  }

  // ---------- liderler ----------
  function leaders(d) {
    if (d.sport === 'futbol') {
      const top = k => d.players.map(p => ({ name: p.name, v: p.comp.all[k] || 0 })).sort((a, b) => b.v - a.v).filter(x => x.v > 0).slice(0, 5);
      return { gol: top('g'), asist: top('a') };
    }
    const tot = k => d.players.map(p => { const gs = p.games.filter(g => num(g[k]) != null && !/DNP/.test(S(g['Dakika']))); const s = gs.reduce((t, g) => t + num(g[k]), 0); return { name: p.name, v: s, avg: gs.length ? s / gs.length : 0, n: gs.length }; })
      .filter(x => x.n > 0).sort((a, b) => b.v - a.v).slice(0, 5);
    return { sayi: tot('Sayı'), ribaund: tot('Total'), asist: tot('AST') };
  }

  // ---------- logolar ve oyuncu fotoğrafları ----------
  async function collectImages(wb, d) {
    const known = new Map();
    const add = n => { n = S(n); if (n && n.length > 2) known.set(normName(n), n); };
    (d.standings || []).forEach(t => t.rows.forEach(r => add(r.team)));
    d.matches.forEach(m => { add(m['Rakip'] || m.rival); add(m.home); add(m.away); });
    add('Beşiktaş');
    const logos = {}, files = {};
    // aday eşleşmeler: resim -> yanındaki takım adları
    for (const n of ["SONUÇLAR", "MAÇ SONUÇLARI", "Puan Durumu"]) if (wb.names.includes(n)) await wb.sheet(n);
    const cand = new Map(); // img -> Map(nameKey -> count)
    const isTeam = v => { const k = normName(v); return known.has(k) || /be[sş]ikta[sş]/i.test(v); };
    for (const [name, g] of wb.cached()) {
      g.imgs.forEach((row, r) => row && row.forEach((img, c) => {
        if (!img) return;
        for (const cc of [c + 1, c - 1, c + 2, c - 2]) {
          const v = S(cell(g, r, cc));
          if (!v) continue;
          if (!isTeam(v)) { if (Math.abs(cc - c) === 1) break; else continue; }
          const k = /be[sş]ikta[sş]/i.test(v) ? 'besiktas' : normName(v);
          const m = cand.get(img) || new Map(); m.set(k, (m.get(k) || 0) + 1); cand.set(img, m);
          break;
        }
      }));
    }
    // birden fazla takımın yanında görünen resim (turnuva logosu vb.) elenir
    const usedAsLogo = new Set();
    const tk = k => (known.get(k) || k).toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').split(/[^a-z0-9]+/).map(t => t.replace(/spor$/, '')).filter(t => t.length >= 4 && !/^(basket|basketball|club|istanbul)$/.test(t));
    for (const [img, m] of cand) {
      const keys = [...m.keys()];
      if (keys.length > 1) {
        const first = new Set(tk(keys[0]));
        const same = keys.every(k => tk(k).some(t => first.has(t)));
        if (!same) continue;
      }
      for (const k of keys) if (!logos[k]) { logos[k] = img; files[img] = 1; }
    }
    for (const [img] of cand) usedAsLogo.add(img);
    // oyuncu fotoğrafları: oyuncu sayfasının sol üst bölümündeki resim
    for (const p of d.players) {
      if (!p.sheet) continue;
      const g = await wb.sheet(p.sheet);
      if (!g) continue;
      // fotoğraf künye bölümündedir (sol üst, A–F sütunları); sağdaki maç günlüğü logoları sayılmaz
      let ph = null, best = 0;
      for (let r = 0; r < 12; r++) { const row = g.imgs[r]; if (row) for (let c = 0; c < 6; c++) { const img = row[c]; if (!img || usedAsLogo.has(img)) continue; const b = await wb.media(img); if (b && b.length > best) { best = b.length; ph = img; } } }
      if (ph && best > 3000) { p.photo = ph; files[ph] = 1; }
    }
    d.logos = logos;
    const bytes = {};
    for (const f of Object.keys(files)) { const b = await wb.media(f); if (b) bytes[f] = b; }
    Object.defineProperty(d, 'mediaBytes', { value: bytes, enumerable: false });
  }

  async function parseExcel(data, JSZipLib) {
    const wb = await openWorkbook(data, JSZipLib);
    let d = null;
    if (wb.names.includes('MAÇ MAÇ TAKIM') || wb.names.includes('GENEL İSTATİSTİK')) d = await extractFootball(wb);
    else if (wb.names.includes('MAÇ SONUÇLARI') || wb.names.includes('MAÇ BAZINDA')) d = await extractBasketball(wb);
    if (d) {
      d.standings = await extractStandings(wb);
      d.season = seasonOf(d.matches.map(m => m.date));
      d.leaders = leaders(d);
      await collectImages(wb, d);
      return d;
    }
    throw new Error('Bu dosya tanınmadı. Futbol ya da basketbol Excel dosyanızı seçin.');
  }

  G.BJKExcel = { parseExcel, serialToISO, normName, seasonOf, openWorkbook };
  if (typeof module !== 'undefined') module.exports = G.BJKExcel;
})(typeof window !== 'undefined' ? window : globalThis);
