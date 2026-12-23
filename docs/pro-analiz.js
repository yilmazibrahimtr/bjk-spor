/* BJK Spor — Pro Analiz & Maç Öncesi Brifing Motoru (PR #8)
 * Sıfır dış CDN, XSS-güvenli, TAMGA Obsidyen–Altın–Turkuaz temalı saf JS + SVG.
 * Sağlar:
 *  1) Per-90 / Per-40 / Maç Başı / Toplam normalizasyonu (sıfıra bölme güvenli)
 *  2) Oyuncu Yetenek Radarı (Futbol & Basketbol, 6 eksen, takım yüzdeliği 0–100, tekli & ikili overlay SVG)
 *  3) Kazanma Korelasyonu & Rakip Gücü Kırılımı (Üst / Orta / Alt sıra)
 *  4) Maç Öncesi Tek Ekran Brifingi (son 5 form, ev/deplasman, en güçlü/zayıf 3, H2H, kilit eşleşmeler)
 */
(function (root) {
  'use strict';

  const esc = s => String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  const safeNum = v => {
    if (v == null || v === '' || typeof v === 'boolean') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  const norm = s => String(s == null ? '' : s)
    .toLocaleLowerCase('tr-TR')
    .replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's')
    .replace(/ı/g, 'i').replace(/i̇/g, 'i').replace(/ö/g, 'o').replace(/ç/g, 'c')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

  const fmt = (v, d = 1) => {
    if (v == null || !Number.isFinite(+v)) return '—';
    return Number(v).toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
  };

  const fmtInt = v => (v == null || !Number.isFinite(+v) ? '—' : Math.round(+v).toLocaleString('tr-TR'));

  const isBJK = s => /\bbesiktas\b/.test(norm(s));

  const toFirstLast = raw => {
    if (root.PlayerNames && typeof root.PlayerNames.toFirstLast === 'function') {
      return root.PlayerNames.toFirstLast(raw);
    }
    const s = String(raw || '').trim();
    if (!s.includes(',')) return s;
    const [last, first] = s.split(',').map(x => x.trim());
    return first && last ? `${first} ${last}` : s;
  };

  // "22:07" veya sayı -> dakika (ondalık)
  function parseMin(val) {
    if (val == null || val === '') return 0;
    if (typeof val === 'number') return Number.isFinite(val) && val > 0 ? val : 0;
    const s = String(val).trim();
    if (!s || /^dnp$/i.test(s)) return 0;
    if (s.includes(':')) {
      const parts = s.split(':').map(Number);
      if (parts.length === 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
        return Math.max(0, parts[0] + parts[1] / 60);
      }
    }
    const n = Number(s.replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  // ---------- 1. PER-90 / PER-40 NORMALİZASYONU ----------
  function per90(val, mins) {
    const v = safeNum(val), m = safeNum(mins);
    if (v == null || m == null || m <= 0) return null;
    return (v / m) * 90;
  }

  function per40(val, mins) {
    const v = safeNum(val), m = safeNum(mins);
    if (v == null || m == null || m <= 0) return null;
    return (v / m) * 40;
  }

  function normalizeVal(val, mins, games, mode, sport) {
    const v = safeNum(val);
    if (v == null) return null;
    if (mode === 'per90' || (mode === 'rate' && sport === 'futbol')) return per90(v, mins);
    if (mode === 'per40' || (mode === 'rate' && sport === 'basketbol')) return per40(v, mins);
    if (mode === 'avg') {
      const g = safeNum(games);
      return g != null && g > 0 ? v / g : null;
    }
    return v; // 'total'
  }

  // Yüzdelik sıralama (0–100 arası, NaN yok)
  function percentile(val, pool) {
    const v = safeNum(val);
    const arr = (pool || []).map(safeNum).filter(x => x != null).sort((a, b) => a - b);
    if (v == null || !arr.length) return 0;
    if (arr.length === 1) return v >= arr[0] ? 70 : 30;
    let below = 0, equal = 0;
    for (const x of arr) {
      if (x < v) below++;
      else if (x === v) equal++;
    }
    const p = ((below + 0.5 * equal) / arr.length) * 100;
    return clamp(Math.round(p), 5, 99);
  }

  function avg(arr) {
    const a = (arr || []).filter(x => x != null && Number.isFinite(+x));
    return a.length ? a.reduce((s, x) => s + +x, 0) / a.length : null;
  }

  // ---------- 2. FUTBOL OYUNCU TOPLAMA & 6 EKSEN RADAR ----------
  function aggregateFootballPlayers(D) {
    const F = D && D.futbol;
    if (!F || !F.details) return [];
    const byKey = new Map();
    const details = Object.values(F.details || {});
    for (const det of details) {
      for (const dp of (det.players || [])) {
        const s = dp.s || {};
        const min = safeNum(s['Dakika']) || 0;
        if (min <= 0) continue;
        const k = norm(dp.name);
        if (!k) continue;
        if (!byKey.has(k)) {
          byKey.set(k, {
            key: k, name: dp.name, m: 0, min: 0,
            g: 0, xg: 0, sh: 0, sot: 0,
            a: 0, xa: 0, passOk: 0, passTot: 0,
            crossOk: 0, crossTot: 0, longOk: 0, longTot: 0,
            gDuelOk: 0, gDuelTot: 0, aDuelOk: 0, aDuelTot: 0,
            tkl: 0, inter: 0, rec: 0, blk: 0,
            distArr: [], spdArr: [], ratingArr: [],
          });
        }
        const o = byKey.get(k);
        o.m++;
        o.min += min;
        o.g += safeNum(s['Gol']) || 0;
        o.xg += safeNum(s['Gol Beklentisi (xG)']) || 0;
        o.sh += safeNum(s['Toplam Şut']) || 0;
        o.sot += safeNum(s['İsabetli Şut']) || 0;
        o.a += safeNum(s['Asist']) || 0;
        o.xa += safeNum(s['Asist Beklentisi (xA)']) || 0;
        o.passOk += safeNum(s['İsabetli Pas']) || 0;
        o.passTot += safeNum(s['Toplam pas']) || 0;
        o.crossOk += safeNum(s['İsabetli orta']) || 0;
        o.crossTot += safeNum(s['Orta sayısı']) || 0;
        o.longOk += safeNum(s['İsabetli uzun pas']) || 0;
        o.longTot += safeNum(s['Uzun pas sayısı']) || 0;
        o.gDuelOk += safeNum(s['Kazanılan zemin mücadelesi']) || 0;
        o.gDuelTot += safeNum(s['Toplam zemin mücadelesi']) || 0;
        o.aDuelOk += safeNum(s['Kazanılan hava topu']) || 0;
        o.aDuelTot += safeNum(s['Toplam hava mücadelesi']) || 0;
        o.tkl += safeNum(s['Top çalma müdahalesi']) || 0;
        o.inter += safeNum(s['Pas Arası']) || 0;
        o.rec += safeNum(s['Top kazanma']) || 0;
        o.blk += safeNum(s['Savunmada engellenen şut']) || 0;
        const d = safeNum(s['Koşu Mesafesi (km)']);
        if (d != null && d > 0) o.distArr.push(d);
        const sp = safeNum(s['Maksimum Hız (km/sa)']);
        if (sp != null && sp > 0) o.spdArr.push(sp);
        const rt = safeNum(s['Maç puanı (kaynağa göre)']);
        if (rt != null && rt > 0) o.ratingArr.push(rt);
      }
    }
    const list = [...byKey.values()];
    for (const o of list) {
      o.passPct = o.passTot > 0 ? (o.passOk / o.passTot) * 100 : null;
      o.crossPct = o.crossTot > 0 ? (o.crossOk / o.crossTot) * 100 : null;
      o.longPct = o.longTot > 0 ? (o.longOk / o.longTot) * 100 : null;
      o.gDuelPct = o.gDuelTot > 0 ? (o.gDuelOk / o.gDuelTot) * 100 : null;
      o.aDuelPct = o.aDuelTot > 0 ? (o.aDuelOk / o.aDuelTot) * 100 : null;
      o.distAvg = avg(o.distArr);
      o.spdMax = o.spdArr.length ? Math.max(...o.spdArr) : null;
      o.ratingAvg = avg(o.ratingArr);
      // Bileşik skorlar (per-90 + verimlilik)
      o.attRaw = ((o.g + o.xg) * 2.2 + o.sh * 0.45 + o.sot * 0.6) * (90 / Math.max(o.min, 1));
      o.creRaw = ((o.a + o.xa) * 3.0) * (90 / Math.max(o.min, 1)) + (o.passPct != null ? o.passPct * 0.04 : 0);
      o.wingRaw = ((o.crossPct || 0) * 0.5 + (o.longPct || 0) * 0.5) * (o.crossTot + o.longTot > 0 ? 1 : 0);
      o.duelRaw = o.gDuelTot + o.aDuelTot > 0 ? ((o.gDuelPct || 0) * 0.55 + (o.aDuelPct || 0) * 0.45) : null;
      o.defRaw = (o.tkl * 1.4 + o.inter * 1.4 + o.rec * 0.7 + o.blk * 1.1) * (90 / Math.max(o.min, 1));
      o.physRaw = (o.distAvg != null ? o.distAvg * 6 : 0) + (o.spdMax != null ? o.spdMax * 1.1 : 0);
    }
    return list;
  }

  function computeFootballRadar(playerName, D, minMinutes = 90) {
    const all = aggregateFootballPlayers(D);
    const key = norm(playerName);
    const me = all.find(x => x.key === key);
    if (!me) return null;
    const eligible = all.filter(x => x.min >= minMinutes);
    const pool = eligible.length >= 6 ? eligible : all;

    const axes = [
      { label: 'Hücum', pct: percentile(me.attRaw, pool.map(x => x.attRaw)), raw: `${fmt(per90(me.g, me.min), 2)} G / ${fmt(per90(me.xg, me.min), 2)} xG (90 dk)` },
      { label: 'Oyun Kurma', pct: percentile(me.creRaw, pool.map(x => x.creRaw)), raw: `${fmt(per90(me.a, me.min), 2)} A · Pas ${me.passPct != null ? fmt(me.passPct, 1) + '%' : '—'}` },
      { label: 'Kanat & Orta', pct: percentile(me.wingRaw, pool.map(x => x.wingRaw)), raw: `Orta ${me.crossPct != null ? fmt(me.crossPct, 0) + '%' : '—'} · Uzun ${me.longPct != null ? fmt(me.longPct, 0) + '%' : '—'}` },
      { label: 'İkili Müc.', pct: me.duelRaw != null ? percentile(me.duelRaw, pool.map(x => x.duelRaw)) : 10, raw: `Zemin ${me.gDuelPct != null ? fmt(me.gDuelPct, 0) + '%' : '—'} · Hava ${me.aDuelPct != null ? fmt(me.aDuelPct, 0) + '%' : '—'}` },
      { label: 'Savunma', pct: percentile(me.defRaw, pool.map(x => x.defRaw)), raw: `${fmt(per90(me.tkl + me.inter, me.min), 1)} müd+pa / ${fmt(per90(me.rec, me.min), 1)} tk (90 dk)` },
      { label: 'Fiziksel', pct: me.physRaw > 0 ? percentile(me.physRaw, pool.map(x => x.physRaw)) : 10, raw: `${me.distAvg != null ? fmt(me.distAvg, 1) + ' km' : '—'} · ${me.spdMax != null ? fmt(me.spdMax, 1) + ' km/s' : '—'}` },
    ];
    return {
      name: me.name,
      sport: 'futbol',
      min: me.min,
      m: me.m,
      poolSize: pool.length,
      avgPct: Math.round(axes.reduce((s, a) => s + a.pct, 0) / axes.length),
      axes,
      stats: me,
    };
  }

  // ---------- 3. BASKETBOL OYUNCU TOPLAMA & 6 EKSEN RADAR ----------
  function aggregateBasketPlayers(D) {
    const B = D && D.basketbol;
    if (!B || !Array.isArray(B.players)) return [];
    const advList = (D.apiB && Array.isArray(D.apiB.advanced)) ? D.apiB.advanced : [];
    const advMap = new Map(advList.map(a => [norm(toFirstLast(a.name)), a]));
    const list = [];
    for (const p of B.players) {
      const display = toFirstLast(p.name);
      const key = norm(display);
      let m = 0, min = 0, pts = 0, p2m = 0, p2a = 0, p3m = 0, p3a = 0, ftm = 0, fta = 0;
      let reb = 0, ast = 0, stl = 0, blk = 0, to = 0, pir = 0;
      for (const g of (p.games || [])) {
        if (String(g['Dakika'] || '').toUpperCase() === 'DNP' || String(g['Sayı'] || '').toUpperCase() === 'DNP') continue;
        const gm = parseMin(g['Dakika']);
        if (gm <= 0) continue;
        m++;
        min += gm;
        pts += safeNum(g['Sayı']) || 0;
        p2m += safeNum(g['2P İsabet']) || 0;
        p2a += safeNum(g['2P Deneme']) || 0;
        p3m += safeNum(g['3P İsabet']) || 0;
        p3a += safeNum(g['3P Deneme']) || 0;
        ftm += safeNum(g['FT İsabet']) || 0;
        fta += safeNum(g['FT Deneme']) || 0;
        reb += safeNum(g['Total']) || 0;
        ast += safeNum(g['AST']) || 0;
        stl += safeNum(g['STL']) || 0;
        blk += safeNum(g['Blocks F']) || 0;
        to += safeNum(g['TO']) || 0;
        pir += safeNum(g['PIR']) || 0;
      }
      if (m === 0) continue;
      const fga = p2a + p3a;
      const fgm = p2m + p3m;
      const efg = fga > 0 ? ((fgm + 0.5 * p3m) / fga) * 100 : null;
      const tsDen = 2 * (fga + 0.44 * fta);
      const ts = tsDen > 0 ? (pts / tsDen) * 100 : null;
      const adv = advMap.get(key) || null;

      const scoreRaw = per40(pts, min) || 0;
      const effRaw = ((adv && safeNum(adv.ts)) || ts || 0) * 0.55 + ((adv && safeNum(adv.efg)) || efg || 0) * 0.45;
      const playRaw = (per40(ast, min) || 0) * 2.2 + ((adv && safeNum(adv.astRatio)) || 0) * 0.35;
      const rebRaw = (per40(reb, min) || 0) * 1.6 + ((adv && safeNum(adv.rebPct)) || 0) * 0.5;
      const defRaw = (per40(stl + blk, min) || 0) * 2.2 - (per40(to, min) || 0) * 0.45;
      const pirRaw = per40(pir, min) || 0;

      list.push({
        key, name: display, m, min, pts, p2m, p2a, p3m, p3a, ftm, fta,
        reb, ast, stl, blk, to, pir, efg, ts, adv,
        scoreRaw, effRaw, playRaw, rebRaw, defRaw, pirRaw,
      });
    }
    return list;
  }

  function computeBasketRadar(playerName, D, minMinutes = 40) {
    const all = aggregateBasketPlayers(D);
    const key = norm(toFirstLast(playerName));
    const me = all.find(x => x.key === key);
    if (!me) return null;
    const eligible = all.filter(x => x.min >= minMinutes);
    const pool = eligible.length >= 6 ? eligible : all;

    const axes = [
      { label: 'Skor', pct: percentile(me.scoreRaw, pool.map(x => x.scoreRaw)), raw: `${fmt(per40(me.pts, me.min), 1)} sayı (40 dk)` },
      { label: 'Şut Verimi', pct: percentile(me.effRaw, pool.map(x => x.effRaw)), raw: `TS ${me.ts != null ? fmt(me.ts, 1) + '%' : '—'} · eFG ${me.efg != null ? fmt(me.efg, 1) + '%' : '—'}` },
      { label: 'Oyun Kurma', pct: percentile(me.playRaw, pool.map(x => x.playRaw)), raw: `${fmt(per40(me.ast, me.min), 1)} AST (40 dk)` },
      { label: 'Ribaund', pct: percentile(me.rebRaw, pool.map(x => x.rebRaw)), raw: `${fmt(per40(me.reb, me.min), 1)} REB (40 dk)` },
      { label: 'Sav. / Disp.', pct: percentile(me.defRaw, pool.map(x => x.defRaw)), raw: `${fmt(per40(me.stl + me.blk, me.min), 1)} Ç+B · ${fmt(per40(me.to, me.min), 1)} TK` },
      { label: 'Genel Etki', pct: percentile(me.pirRaw, pool.map(x => x.pirRaw)), raw: `${fmt(per40(me.pir, me.min), 1)} PIR (40 dk)` },
    ];
    return {
      name: me.name,
      sport: 'basketbol',
      min: me.min,
      m: me.m,
      poolSize: pool.length,
      avgPct: Math.round(axes.reduce((s, a) => s + a.pct, 0) / axes.length),
      axes,
      stats: me,
    };
  }

  // ---------- 4. SAF SVG RADAR ÇİZİM MOTORU (Tekli veya İkili Overlay) ----------
  function radarSvg(series, opts = {}) {
    const valid = (series || []).filter(s => s && Array.isArray(s.axes) && s.axes.length >= 3);
    if (!valid.length) return '';
    const size = opts.size || 276;
    const padX = Math.round(size * 0.18);
    const padY = 6;
    const vw = size + padX * 2;
    const vh = size + padY * 2;
    const cx = vw / 2;
    const cy = vh / 2;
    const R = size * 0.32;
    const n = valid[0].axes.length;
    const angleAt = i => (-Math.PI / 2) + (i * 2 * Math.PI) / n;
    const pt = (r, i) => [cx + r * Math.cos(angleAt(i)), cy + r * Math.sin(angleAt(i))];

    const rings = [25, 50, 75, 100].map(lv => {
      const pts = Array.from({ length: n }, (_, i) => pt((R * lv) / 100, i).map(v => v.toFixed(1)).join(',')).join(' ');
      return `<polygon points="${pts}" fill="none" stroke="rgba(234,228,215,${lv === 100 ? '.22' : '.10'})" stroke-width="${lv === 50 ? '1' : '0.8'}"${lv === 50 ? ' stroke-dasharray="3 3"' : ''}/>`;
    }).join('');

    const spokes = valid[0].axes.map((ax, i) => {
      const [x, y] = pt(R, i);
      const [lx, ly] = pt(R + 18, i);
      const anchor = Math.abs(lx - cx) < 10 ? 'middle' : lx > cx ? 'start' : 'end';
      const dy = ly < cy - 12 ? '-2' : ly > cy + 12 ? '9' : '4';
      return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="rgba(234,228,215,.12)" stroke-width="0.8"/>
        <text x="${lx.toFixed(1)}" y="${(ly + +dy).toFixed(1)}" text-anchor="${anchor}" class="pa-radar-lbl">${esc(ax.label)}</text>`;
    }).join('');

    const palette = [
      { stroke: '#D9BA6A', fill: 'rgba(217,186,106,.24)', dot: '#D9BA6A' },
      { stroke: '#3A9D9D', fill: 'rgba(58,157,157,.24)', dot: '#57C4C4' },
    ];

    const polys = valid.map((s, si) => {
      const col = palette[si % palette.length];
      const coords = s.axes.map((ax, i) => pt((R * clamp(safeNum(ax.pct) || 0, 4, 100)) / 100, i));
      const d = coords.map(c => c.map(v => v.toFixed(1)).join(',')).join(' ');
      const dots = coords.map((c, i) => {
        const ax = s.axes[i];
        return `<circle cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="3.4" fill="${col.dot}" stroke="#0D0E10" stroke-width="1.2"><title>${esc(s.name)} · ${esc(ax.label)}: %${ax.pct} (${esc(ax.raw || '')})</title></circle>`;
      }).join('');
      return `<polygon points="${d}" fill="${col.fill}" stroke="${col.stroke}" stroke-width="2" stroke-linejoin="round"/>${dots}`;
    }).join('');

    return `<svg class="pa-radar-svg" viewBox="0 0 ${vw} ${vh}" role="img" aria-label="Oyuncu yetenek radarı">
      ${rings}${spokes}${polys}
    </svg>`;
  }

  function renderRadarCardHtml(radar, opts = {}) {
    if (!radar) return '';
    const isB = radar.sport === 'basketbol';
    const title = opts.title || 'Yetenek Radarı (Takım Yüzdeliği)';
    return `<div class="pa-radar-card ${isB ? 'teal' : ''}">
      <div class="pa-radar-head">
        <div>
          <span class="eyebrow">${esc(title)}</span>
          <div class="small dim">${radar.m} maç · ${Math.round(radar.min)} dk · ${radar.poolSize} oyunculu havuz</div>
        </div>
        <span class="pa-radar-ovr">${radar.avgPct}</span>
      </div>
      <div class="pa-radar-grid">
        <div class="pa-radar-wrap">${radarSvg([radar], { size: 264 })}</div>
        <div class="pa-radar-axes">
          ${radar.axes.map(a => `<div class="pa-axis-row">
            <div class="pa-axis-top"><span>${esc(a.label)}</span><b>%${a.pct}</b></div>
            <div class="pa-axis-bar"><i style="width:${a.pct}%"></i></div>
            <span class="pa-axis-raw">${esc(a.raw)}</span>
          </div>`).join('')}
        </div>
      </div>
    </div>`;
  }

  // ---------- 5. KAZANMA KORELASYONU & RAKİP GÜCÜ KIRILIMI ----------
  function computeWinCorrelation(D) {
    const out = { futbol: { rules: [], tiers: [] }, basketbol: { rules: [], tiers: [] } };

    // --- Futbol ---
    const F = D && D.futbol;
    if (F && Array.isArray(F.matches) && F.matches.length) {
      const slTable = (F.standings || []).find(t => /s[uü]per lig/i.test(t.name || ''));
      const posMap = new Map();
      const totalSL = slTable ? (slTable.rows || []).length : 18;
      if (slTable) {
        for (const r of (slTable.rows || [])) posMap.set(norm(r.team), safeNum(r.pos));
      }

      const mStats = F.matches.map(m => {
        const det = (F.details && F.details[m.date]) || null;
        const players = (det && Array.isArray(det.players)) ? det.players : [];
        let passOk = 0, passTot = 0, duelOk = 0, duelTot = 0, xg = 0, distSum = 0, distN = 0;
        for (const p of players) {
          const s = p.s || {};
          passOk += safeNum(s['İsabetli Pas']) || 0;
          passTot += safeNum(s['Toplam pas']) || 0;
          duelOk += (safeNum(s['Kazanılan zemin mücadelesi']) || 0) + (safeNum(s['Kazanılan hava topu']) || 0);
          duelTot += (safeNum(s['Toplam zemin mücadelesi']) || 0) + (safeNum(s['Toplam hava mücadelesi']) || 0);
          xg += safeNum(s['Gol Beklentisi (xG)']) || 0;
          const dk = safeNum(s['Koşu Mesafesi (km)']);
          if (dk != null && dk > 0) { distSum += dk; distN++; }
        }
        return {
          m,
          res: m.Sonuç,
          gf: safeNum(m.Atılan) || 0,
          ga: safeNum(m.Yenilen) || 0,
          pts: m.Sonuç === 'G' ? 3 : m.Sonuç === 'B' ? 1 : 0,
          passPct: passTot > 0 ? (passOk / passTot) * 100 : null,
          duelPct: duelTot > 0 ? (duelOk / duelTot) * 100 : null,
          xg: players.length ? xg : null,
          distTot: distN > 0 ? distSum : null,
          pos: posMap.get(norm(m.Rakip)) || null,
        };
      });

      const rule = (label, fn, desc) => {
        const yes = mStats.filter(x => fn(x) === true);
        const no = mStats.filter(x => fn(x) === false);
        if (!yes.length && !no.length) return;
        const wr = arr => arr.length ? Math.round((arr.filter(x => x.res === 'G').length / arr.length) * 100) : null;
        out.futbol.rules.push({
          label, desc,
          yesN: yes.length, yesW: wr(yes),
          noN: no.length, noW: wr(no),
        });
      };
      rule('Pas İsabeti ≥ %82', x => x.passPct == null ? null : x.passPct >= 82, 'Takım pas isabeti yüksek olduğunda');
      rule('İkili Müc. ≥ %50', x => x.duelPct == null ? null : x.duelPct >= 50, 'Zemin + hava ikili mücadele üstünlüğü');
      rule('Toplam xG ≥ 1,50', x => x.xg == null ? null : x.xg >= 1.5, 'Üretilen gol beklentisi eşiği');
      rule('İlk Golü BJK Attı', x => !x.m['İlk gol'] ? null : isBJK(x.m['İlk gol']), 'Maçta öne geçme etkisi');

      // Rakip gücü kırılımı (Süper Lig sıralaması varsa)
      const buckets = {
        ust: { label: 'Üst Sıra (1–6)', arr: [] },
        orta: { label: 'Orta Sıra (7–12)', arr: [] },
        alt: { label: 'Alt Sıra (13+)', arr: [] },
        avr: { label: 'Avrupa Rakipleri', arr: [] },
      };
      for (const x of mStats) {
        if (/avrupa/i.test(x.m.Organizasyon || '')) { buckets.avr.arr.push(x); continue; }
        if (x.pos == null) continue;
        if (x.pos <= 6) buckets.ust.arr.push(x);
        else if (x.pos <= Math.min(12, totalSL - 4)) buckets.orta.arr.push(x);
        else buckets.alt.arr.push(x);
      }
      out.futbol.tiers = Object.values(buckets).filter(b => b.arr.length).map(b => {
        const n = b.arr.length;
        const w = b.arr.filter(x => x.res === 'G').length;
        const d = b.arr.filter(x => x.res === 'B').length;
        const l = b.arr.filter(x => x.res === 'M').length;
        const pts = w * 3 + d;
        const diff = b.arr.reduce((s, x) => s + (x.gf - x.ga), 0);
        return { label: b.label, n, w, d, l, ppm: pts / n, diff };
      });
    }

    // --- Basketbol ---
    const B = D && D.basketbol;
    if (B && Array.isArray(B.matches) && B.matches.length) {
      const elTable = (B.standings || []).find(t => /euroleague/i.test(t.name || ''));
      const bslTable = (B.standings || []).find(t => /s[uü]per|bsl/i.test(t.name || ''));
      const elPos = new Map((elTable ? elTable.rows || [] : []).map(r => [norm(r.team), safeNum(r.pos)]));
      const bslPos = new Map((bslTable ? bslTable.rows || [] : []).map(r => [norm(r.team), safeNum(r.pos)]));

      const mStats = B.matches.map(m => {
        const t = m.team || {};
        const p2m = safeNum(t['2S isabet']) || 0, p2a = safeNum(t['2S deneme']) || 0;
        const p3m = safeNum(t['3S isabet']) || 0, p3a = safeNum(t['3S deneme']) || 0;
        const ftm = safeNum(t['SA isabet']) || 0, fta = safeNum(t['SA deneme']) || 0;
        const pts = safeNum(m.pts) || 0, opp = safeNum(m.opp) || 0;
        const fga = p2a + p3a;
        const efg = fga > 0 ? ((p2m + p3m + 0.5 * p3m) / fga) * 100 : null;
        const tsDen = 2 * (fga + 0.44 * fta);
        const ts = tsDen > 0 ? (pts / tsDen) * 100 : null;
        const reb = safeNum(t['Ribaund']);
        const to = safeNum(t['Top kaybı']);
        const ast = safeNum(t['Asist']);
        const isEL = /euroleague/i.test(m.org || '');
        const pos = isEL ? elPos.get(norm(m.rival)) : bslPos.get(norm(m.rival));
        return { m, res: m.res, pts, opp, efg, ts, reb, to, ast, pos: pos || null, isEL };
      });

      const rule = (label, fn, desc) => {
        const yes = mStats.filter(x => fn(x) === true);
        const no = mStats.filter(x => fn(x) === false);
        if (!yes.length && !no.length) return;
        const wr = arr => arr.length ? Math.round((arr.filter(x => x.res === 'G').length / arr.length) * 100) : null;
        out.basketbol.rules.push({
          label, desc,
          yesN: yes.length, yesW: wr(yes),
          noN: no.length, noW: wr(no),
        });
      };
      rule('eFG% ≥ %54', x => x.efg == null ? null : x.efg >= 54, 'Etkili saha içi isabet eşiği');
      rule('TS% ≥ %58', x => x.ts == null ? null : x.ts >= 58, 'Gerçek şut yüzdesi eşiği');
      rule('Top Kaybı ≤ 12', x => x.to == null ? null : x.to <= 12, 'Düşük top kaybı disiplini');
      rule('Ribaund ≥ 35', x => x.reb == null ? null : x.reb >= 35, 'Toplam ribaund hakimiyeti');

      const buckets = {
        ust: { label: 'Üst Sıra (1–6)', arr: [] },
        orta: { label: 'Orta Sıra (7–12)', arr: [] },
        alt: { label: 'Alt Sıra (13+)', arr: [] },
      };
      for (const x of mStats) {
        if (x.pos == null) continue;
        if (x.pos <= 6) buckets.ust.arr.push(x);
        else if (x.pos <= 12) buckets.orta.arr.push(x);
        else buckets.alt.arr.push(x);
      }
      out.basketbol.tiers = Object.values(buckets).filter(b => b.arr.length).map(b => {
        const n = b.arr.length;
        const w = b.arr.filter(x => x.res === 'G').length;
        const l = b.arr.filter(x => x.res === 'M').length;
        const diff = b.arr.reduce((s, x) => s + (x.pts - x.opp), 0);
        return { label: b.label, n, w, d: 0, l, winPct: (w / n) * 100, diff };
      });
    }

    return out;
  }

  function renderCorrelationPanelHtml(D) {
    const corr = computeWinCorrelation(D);
    if (!corr.futbol.rules.length && !corr.basketbol.rules.length) return '';

    const renderSide = (sp, data) => {
      const isB = sp === 'basketbol';
      const accent = isB ? 'teal' : 'gold';
      const rulesHtml = data.rules.map(r => `<div class="pa-corr-row">
        <div class="pa-corr-label"><b>${esc(r.label)}</b><span class="small dim">${esc(r.desc)}</span></div>
        <div class="pa-corr-bars">
          <div class="pa-corr-pill ok" title="Sağlandığında ${r.yesN} maç"><span>✓ ${r.yesN}m</span><b>${r.yesW != null ? r.yesW + '% G' : '—'}</b></div>
          <div class="pa-corr-pill no" title="Sağlanmadığında ${r.noN} maç"><span>✗ ${r.noN}m</span><b>${r.noW != null ? r.noW + '% G' : '—'}</b></div>
        </div>
      </div>`).join('');

      const tierHtml = data.tiers.length ? `<div class="pa-tier-grid">${data.tiers.map(t => `<div class="pa-tier-box">
        <span class="pa-tier-lbl">${esc(t.label)}</span>
        <b class="pa-tier-rec">${t.w}G${isB ? '' : '–' + t.d + 'B'}–${t.l}M</b>
        <span class="small dim">${isB ? `${fmt(t.winPct, 0)}% G` : `${fmt(t.ppm, 2)} p/m`} · ${t.diff > 0 ? '+' : ''}${t.diff}</span>
      </div>`).join('')}</div>` : '';

      return `<article class="card pa-corr-card ${accent}">
        <div class="card-head"><h3>${isB ? '🏀 Basketbol' : '⚽ Futbol'} · Kazanma Korelasyonu</h3><span class="sub">eşik bazlı galibiyet oranı</span></div>
        <div class="pa-corr-list">${rulesHtml || '<p class="dim small">Yeterli veri yok.</p>'}</div>
        ${tierHtml ? `<p class="eyebrow" style="margin:12px 0 6px">Rakip Gücü Kırılımı</p>${tierHtml}` : ''}
      </article>`;
    };

    return `<section class="pa-corr-section" aria-label="Kazanma korelasyonu ve rakip gücü">
      <div class="section-title"><h2>Teknik Ekip İçgörüleri · Kazanma Korelasyonu</h2><span class="hint">ek API olmadan gerçek maç verisinden</span></div>
      <div class="grid grid-2">${renderSide('futbol', corr.futbol)}${renderSide('basketbol', corr.basketbol)}</div>
    </section>`;
  }

  // ---------- 6. MAÇ ÖNCESİ TEK EKRAN BRİFİNGİ ----------
  function findTeamSplit(D, sport, leagueId, teamName) {
    const k = norm(teamName);
    const src = sport === 'basketbol'
      ? (D.apiB && D.apiB.splits && D.apiB.splits[leagueId]) || []
      : (D.apiF && D.apiF.splits && D.apiF.splits[leagueId]) || [];
    if (!k) return null;
    if (isBJK(teamName)) return src.find(r => isBJK(r.team)) || null;
    return src.find(r => norm(r.team) === k || norm(r.team).includes(k) || k.includes(norm(r.team))) || null;
  }

  function renderPreMatchBriefingHtml(D, sport, rivalName, opts = {}) {
    const isB = sport === 'basketbol';
    const rival = String(rivalName || '').trim() || (isB ? 'Rakip' : 'Rakip');
    const rKey = norm(rival);
    const nextList = (D.widget && D.widget[sport] && D.widget[sport].next) || [];
    const nx = nextList.find(x => norm(x.rival) === rKey || norm(x.rival).includes(rKey) || rKey.includes(norm(x.rival))) || nextList[0] || { rival };
    const leagueId = isB ? 'E' : (/avrupa/i.test(nx.league || '') ? 'uefa.europa' : 'tur.1');
    const bjkSplit = findTeamSplit(D, sport, leagueId, 'Beşiktaş');
    const rivSplit = findTeamSplit(D, sport, leagueId, rival);

    const formDots = str => String(str || '').split('').slice(-5).map(ch => {
      const cls = ch === 'G' ? 'g' : ch === 'M' ? 'm' : 'b';
      return `<span class="pa-fdot ${cls}">${esc(ch)}</span>`;
    }).join('') || '<span class="dim small">—</span>';

    const splitLine = (spRow) => {
      if (!spRow) return '<span class="dim small">Ev/Dep verisi yok</span>';
      const h = spRow.home || {}, a = spRow.away || {};
      return isB
        ? `Ev: <b>${h.w || 0}G–${h.l || 0}M</b> · Dep: <b>${a.w || 0}G–${a.l || 0}M</b>`
        : `Ev: <b>${h.w || 0}G ${h.d || 0}B ${h.l || 0}M</b> · Dep: <b>${a.w || 0}G ${a.d || 0}B ${a.l || 0}M</b>`;
    };

    // Bu sezon aralarındaki maçlar (H2H)
    const h2hMatches = isB
      ? ((D.basketbol && D.basketbol.matches) || []).filter(m => norm(m.rival).includes(rKey) || rKey.includes(norm(m.rival)))
      : ((D.futbol && D.futbol.matches) || []).filter(m => norm(m.Rakip).includes(rKey) || rKey.includes(norm(m.Rakip)));

    // En güçlü / zayıf 3 metrik (Basketball teamAdvanced veya Football split oranları)
    const strengthsWeak = (isB && D.apiB && Array.isArray(D.apiB.teamAdvanced)) ? (() => {
      const findAdv = nm => {
        if (isBJK(nm)) return D.apiB.teamAdvanced.find(x => isBJK(x.team));
        const nk = norm(nm);
        return D.apiB.teamAdvanced.find(x => norm(x.team) === nk || norm(x.team).includes(nk) || nk.includes(norm(x.team)));
      };
      const ba = findAdv('Beşiktaş'), ra = findAdv(rival);
      const metrics = [
        ['eFG%', 'efg', true], ['TS%', 'ts', true], ['Hüc. Rib.%', 'orPct', true],
        ['Sav. Rib.%', 'drPct', true], ['AST/TO', 'astTo', true], ['Top Kaybı%', 'toRatio', false],
      ];
      const rank = row => {
        if (!row) return null;
        const pool = D.apiB.teamAdvanced;
        return metrics.map(([lbl, k, hiGood]) => {
          const val = safeNum(row[k]);
          if (val == null) return null;
          const p = percentile(val, pool.map(x => x[k]));
          return { lbl, val, score: hiGood ? p : 100 - p };
        }).filter(Boolean).sort((a, b) => b.score - a.score);
      };
      return { bjk: rank(ba), riv: rank(ra) };
    })() : null;

    // Kilit oyuncu eşleşmeleri (BJK en skorer / en formda 2 oyuncu)
    const keyPlayers = isB
      ? aggregateBasketPlayers(D).sort((a, b) => (per40(b.pir, b.min) || 0) - (per40(a.pir, a.min) || 0)).slice(0, 3)
          .map(p => `<div class="pa-kp-item"><b>${esc(p.name)}</b><span>${fmt(p.pts / Math.max(p.m, 1), 1)} sayı · ${fmt(p.pir / Math.max(p.m, 1), 1)} PIR</span></div>`).join('')
      : aggregateFootballPlayers(D).filter(p => p.min >= 180).sort((a, b) => (b.ratingAvg || 0) - (a.ratingAvg || 0)).slice(0, 3)
          .map(p => `<div class="pa-kp-item"><b>${esc(p.name)}</b><span>${fmt(p.ratingAvg, 2)} puan · ${p.g}G ${p.a}A</span></div>`).join('');

    const bjkRankList = (list) => {
      if (!list || !list.length) return '<span class="dim small">Yeterli ileri metrik yok</span>';
      const top = list.slice(0, 3).map(x => `<span class="pa-sw-tag good">▲ ${esc(x.lbl)} ${fmt(x.val, 1)}</span>`).join('');
      const bot = list.slice(-2).map(x => `<span class="pa-sw-tag bad">▼ ${esc(x.lbl)} ${fmt(x.val, 1)}</span>`).join('');
      return top + bot;
    };

    return `<div class="drawer-top pa-brief-head">
      <div class="drawer-title">
        <span class="eyebrow">${isB ? '🏀 Basketbol' : '⚽ Futbol'} · Maç Öncesi Tek Ekran Brifingi</span>
        <h2>Beşiktaş vs. ${esc(rival)}</h2>
        <div class="small dim">${esc(nx.league || (isB ? 'EuroLeague' : 'Süper Lig'))}${nx.round ? ' · ' + esc(nx.round) : ''}${nx.venue ? ' · ' + esc(nx.venue) : ''}</div>
      </div>
      <div style="display:flex;gap:8px;align-items:center">
        <button type="button" class="chip sm pa-print-hide" onclick="window.print()" title="Brifingi yazdır / PDF kaydet">🖨 Yazdır</button>
        <button type="button" class="drawer-close pa-print-hide" data-close-drawer aria-label="Kapat">×</button>
      </div>
    </div>

    <div class="pa-brief-grid">
      <div class="pa-brief-card">
        <span class="eyebrow">Beşiktaş · Son 5 &amp; Ev/Dep</span>
        <div class="pa-form-row">${formDots(bjkSplit && bjkSplit.form)}</div>
        <div class="small">${splitLine(bjkSplit)}</div>
        ${strengthsWeak && strengthsWeak.bjk ? `<div class="pa-sw-wrap">${bjkRankList(strengthsWeak.bjk)}</div>` : ''}
      </div>
      <div class="pa-brief-card ${isB ? 'teal' : ''}">
        <span class="eyebrow">${esc(rival)} · Son 5 &amp; Ev/Dep</span>
        <div class="pa-form-row">${formDots(rivSplit && rivSplit.form)}</div>
        <div class="small">${splitLine(rivSplit)}</div>
        ${strengthsWeak && strengthsWeak.riv ? `<div class="pa-sw-wrap">${bjkRankList(strengthsWeak.riv)}</div>` : ''}
      </div>
    </div>

    <div class="drawer-section">
      <p class="eyebrow">Bu Sezon Karşılaşmaları (H2H)</p>
      ${h2hMatches.length ? `<div class="pa-h2h-list">${h2hMatches.map(m => isB
        ? `<div class="pa-h2h-item"><span>${esc(m.date)}</span><b>${m.pts}–${m.opp}</b><span class="pa-fdot ${m.res === 'G' ? 'g' : 'm'}">${esc(m.res)}</span></div>`
        : `<div class="pa-h2h-item"><span>${esc(m.date)}</span><b>${m.Atılan}–${m.Yenilen}</b><span class="pa-fdot ${m.Sonuç === 'G' ? 'g' : m.Sonuç === 'M' ? 'm' : 'b'}">${esc(m.Sonuç)}</span></div>`
      ).join('')}</div>` : '<p class="dim small">Bu sezon henüz kayıtlı resmi karşılaşma yok.</p>'}
    </div>

    <div class="drawer-section">
      <p class="eyebrow">Beşiktaş Kilit İsimler (Form &amp; Etki)</p>
      <div class="pa-kp-list">${keyPlayers || '<p class="dim small">Veri yok.</p>'}</div>
    </div>

    <div class="drawer-section pa-print-hide">
      <button type="button" class="q-pill ${isB ? 'teal' : ''}" data-team-h2h-open="${esc(sport)}" data-team-h2h-rival="${esc(rival)}">⚔ Detaylı Takım Karşılaştırmasına Git →</button>
    </div>`;
  }

  root.ProAnaliz = {
    esc,
    safeNum,
    parseMin,
    per90,
    per40,
    normalizeVal,
    percentile,
    aggregateFootballPlayers,
    aggregateBasketPlayers,
    computeFootballRadar,
    computeBasketRadar,
    radarSvg,
    renderRadarCardHtml,
    computeWinCorrelation,
    renderCorrelationPanelHtml,
    renderPreMatchBriefingHtml,
  };
})(typeof window !== 'undefined' ? window : globalThis);
