/* BJK Spor — Beşiktaş futbol & basketbol günlük veri panosu
   Veriler yalnızca göreli ./data/*.json dosyalarından okunur (GitHub Pages ve yerel sunucuda aynı çalışır). */
(() => {
  'use strict';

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
  };
  const TABS = ['genel', 'futbol', 'basketbol', 'futbol-ligleri', 'basketbol-ligleri'];

  const D = {};
  const loadErrors = [];
  const state = {
    tab: 'genel',
    ligF: 'sl', ligB: 'el',
    filterF: 'all', filterB: 'all',
    sortF: 'g', sortB: 'avgPts',
    fMetric: 'xG', fLeader: 0, bMetric: 'pts',
  };

  // ---------- yardımcılar ----------
  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = s => String(s == null ? '' : s).toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/[^a-z0-9]/g, '');
  const nf = (v, d = 1) => (v == null || Number.isNaN(+v)) ? '—' : (+v).toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const int = v => (v == null || Number.isNaN(+v)) ? '—' : Math.round(+v).toLocaleString('tr-TR');
  const pctOf = (v, d = 1) => (v == null || Number.isNaN(+v)) ? '—' : nf(+v * 100, d) + '%';
  const isBJK = s => /be[sş]ikta[sş]/i.test(String(s || ''));
  const resClass = r => ({ G: 'g', B: 'b', M: 'm' }[String(r || '').toUpperCase()] || 'b');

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
  function dayLabel(s, withYear = true) { const d = toDate(s); if (!d) return '—'; return (withYear ? fDayYear : fDay).format(d); }
  function dayTimeLabel(s) { const d = toDate(s); if (!d) return '—'; return `${fDayYear.format(d)} · ${fTime.format(d)} KST`; }
  function parseMin(v) {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    const m = /^(\d+):(\d+)$/.exec(String(v || '').trim());
    return m ? +m[1] + +m[2] / 60 : 0;
  }

  // Name → logo eşleştirme (widget logos haritaları tarafından üretilir: anahtar = normalize ad)
  const LOGO_ALIAS = {
    spartaprag: 'acspartapraha', spartaprague: 'acspartapraha', celje: 'nkcelje', olympiakos: 'olympiacos',
    levskisofya: 'levskisofia', salzburg: 'rbsalzburg', ofigirit: 'oficrete', marsilya: 'marseille',
    lillestrm: 'lillestrom', lillestroem: 'lillestrom',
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
    const url = findLogo(name, map);
    const letter = esc(String(name || '?').trim().charAt(0).toLocaleUpperCase('tr'));
    if (!url) return `<span class="crest ${cls}" aria-hidden="true"><span class="crest-txt">${letter}</span></span>`;
    return `<span class="crest ${cls}" aria-hidden="true"><img loading="lazy" alt="" src="${esc(url)}" onerror="this.remove()"><span class="crest-txt">${letter}</span></span>`;
  }
  function initialsOf(name) {
    const w = String(name || '?').trim().split(/\s+/).filter(Boolean);
    return (w.length > 1 ? w[0][0] + w[w.length - 1][0] : (w[0] || '?').slice(0, 2)).toLocaleUpperCase('tr');
  }
  function avatar(name, photo, cls = '') {
    const okPhoto = typeof photo === 'string' && /^(img\/|https:\/\/)/.test(photo);
    const img = okPhoto ? `<img loading="lazy" alt="" src="${esc(photo)}" onerror="this.remove()">` : '';
    return `<span class="avatar ${cls}">${img}<span class="avatar-txt">${esc(initialsOf(name))}</span></span>`;
  }

  function missingCard(file) {
    return `<div class="card warn-card"><div class="card-head"><h3>⚠️ Veri bulunamadı</h3></div><p class="dim">${esc(file)} okunamadı ya da henüz üretilmedi. Günlük güncellemenin çalışmasını bekleyin.</p></div>`;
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
  const sportLabel = s => s === 'futbol' ? 'Futbol' : s === 'basketbol' ? 'Basketbol' : (s || '');
  const ligLabel = k => ({ sl: 'Süper Lig', uel: 'UEFA Avrupa Ligi', el: 'EuroLeague', bsl: 'Basketbol Süper Ligi' }[k] || k || '');

  // ---------- ortak parçalar ----------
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
      return `<tr class="${isBJK(r.team) ? 'bjk' : ''}"><td>${r.pos ?? '—'}</td><td><span class="team-cell">${crest(r.team, map)}<span class="nm">${esc(r.team)}</span></span></td>${mid}</tr>`;
    }).join('');
    return `<div class="table-wrap"><table class="mini-table"><thead>${head}</thead><tbody>${body}</tbody></table></div>`;
  }

  function miniTableCard(table, map, withPts) {
    const rows = table.rows || [];
    const bi = rows.findIndex(r => isBJK(r.team));
    const show = rows.slice(0, 5);
    const extra = bi >= 5 ? rows[bi] : null;
    const rowHtml = r => `<tr class="${isBJK(r.team) ? 'bjk' : ''}"><td>${r.pos}</td><td><span class="team-cell">${crest(r.team, map, 'sm')}<span class="nm">${esc(r.team)}</span></span></td><td>${r.p ?? '—'}</td><td>${r.w ?? '—'}</td>${withPts ? `<td>${r.d ?? '—'}</td>` : ''}<td>${r.l ?? '—'}</td>${withPts ? `<td><b>${r.pts ?? '—'}</b></td>` : ''}</tr>`;
    const head = `<tr><th>#</th><th>Takım</th><th>O</th><th>G</th>${withPts ? '<th>B</th>' : ''}<th>M</th>${withPts ? '<th>P</th>' : ''}</tr>`;
    return `<div style="margin-bottom:12px"><p class="eyebrow" style="margin-bottom:6px">${esc(table.name || '')}</p>
      <div class="table-wrap"><table class="mini-table"><thead>${head}</thead><tbody>${show.map(rowHtml).join('')}${extra ? `<tr><td colspan="${withPts ? 7 : 6}" class="c dim">⋯</td></tr>${rowHtml(extra)}` : ''}</tbody></table></div></div>`;
  }

  function leaderCard(leader, limit = 4) {
    if (!leader || !Array.isArray(leader.rows)) return '';
    const rows = leader.rows.slice(0, limit).map((r, i) => `<div class="leader-item">
        <span class="rk">${i + 1}</span>${avatar(r.name, r.photo)}
        <span class="nm">${esc(r.name)}${r.n != null ? `<small>${r.n} maç</small>` : ''}</span>
        <span class="val">${r.v == null ? '—' : (Number.isInteger(r.v) ? int(r.v) : nf(r.v, 1))}${r.avg != null ? `<small> · ${nf(r.avg, 2)} ort.</small>` : ''}</span>
      </div>`).join('');
    return `<div style="margin-bottom:10px"><p class="eyebrow" style="margin-bottom:4px">${esc(leader.label || '')}</p><div class="leader-list">${rows}</div></div>`;
  }

  // ---------- GENEL BAKIŞ ----------
  function posChips(w) {
    const out = [];
    for (const t of (w.tables || [])) {
      const r = (t.rows || []).find(x => isBJK(x.team));
      if (!r) continue;
      const detail = r.pts != null ? `${r.pts} puan · ${r.w ?? '—'}G ${r.d ?? 0}B ${r.l ?? '—'}M` : `${r.w ?? '—'}G ${r.l ?? '—'}M`;
      out.push(`<span class="pos-chip">${esc(t.name)} · ${r.pos}. sıra <span class="dim">(${detail})</span></span>`);
    }
    return out.length ? `<div class="pos-chips">${out.join('')}</div>` : '';
  }

  function heroCard(sport) {
    const w = D.widget && D.widget[sport];
    if (!w) return '';
    const isF = sport === 'futbol';
    const map = (D.widget && (isF ? D.widget.logos : D.widget.logosB)) || {};
    const next = (w.next || [])[0];
    const last = (w.results || [])[0];
    const vs = next ? (next.home
      ? `<span class="vs-team">${crest(BJK, map)}<b>Beşiktaş</b></span><span class="vs">vs</span><span class="vs-team"><b>${esc(next.rival)}</b>${crest(next.rival, map)}</span>`
      : `<span class="vs-team">${crest(next.rival, map)}<b>${esc(next.rival)}</b></span><span class="vs">vs</span><span class="vs-team"><b>Beşiktaş</b>${crest(BJK, map)}</span>`) : '';
    const nextHtml = next ? `<div class="next-box">
        <span class="eyebrow">Sıradaki maç</span>
        <div class="vs-row">${vs}</div>
        <div class="meta-row">
          <span>🗓 ${dayTimeLabel(next.date)}</span>
          ${next.league ? `<span>${esc(next.league)}${next.round ? ' · ' + esc(next.round) : ''}</span>` : ''}
          <span>${next.home ? 'Ev sahibi' : 'Deplasman'}</span>
          ${next.venue ? `<span>📍 ${esc(next.venue)}</span>` : ''}
        </div>
      </div>` : '<div class="next-box"><span class="eyebrow">Sıradaki maç</span><p class="muted small" style="margin-top:6px">Sıradaki maç bilgisi yok.</p></div>';
    const lastHtml = last ? `<div class="last-box">
        <div>
          <span class="eyebrow">Son maç</span>
          <div class="vs-row" style="margin-top:4px">
            <span class="vs-team">${crest(BJK, map)}<b>Beşiktaş</b></span>
            <span class="m-score">${esc(String(last.score || '').replace('-', '–'))}</span>
            <span class="vs-team"><b>${esc(last.rival)}</b>${crest(last.rival, map)}</span>
          </div>
          <div class="meta-row">${dayLabel(last.date)}${last.org ? ' · ' + esc(last.org) : ''}${last.round ? ' · ' + esc(last.round) : ''}${last.home === false ? ' · Deplasman' : ''}</div>
        </div>
        <span class="badge ${resClass(last.res)}">${esc(last.res || '–')}</span>
      </div>` : '';
    return `<article class="hero-card ${isF ? 'futbol' : 'basketbol'}">
      <div class="hero-head">
        <span class="sport-ico" aria-hidden="true">${isF ? '⚽' : '🏀'}</span>
        <div><h2>${isF ? 'Futbol' : 'Basketbol'}</h2><p class="sub">${isF ? 'Süper Lig &amp; UEFA Avrupa Ligi' : 'EuroLeague &amp; BSL'} · ${esc(w.season || '2026–27')}</p></div>
        ${posChips(w)}
      </div>
      ${nextHtml}
      ${lastHtml}
    </article>`;
  }

  function recentList(block, map) {
    const results = (block && block.results) || [];
    if (!results.length) return '<p class="dim small">Sonuç kaydı yok.</p>';
    return `<div class="leader-list">${results.slice(0, 5).map(r => `<div class="leader-item">
        <span class="dim small" style="width:46px">${dayLabel(r.date, false)}</span>
        ${crest(r.rival, map, 'sm')}
        <span class="nm">Beşiktaş ${esc(String(r.score || '').replace('-', '–'))} ${esc(r.rival)} <small>${esc(r.org || '')}${r.round ? ' · ' + esc(r.round) : ''}</small></span>
        <span class="val"><span class="badge ${resClass(r.res)} sm">${esc(r.res || '–')}</span></span>
      </div>`).join('')}</div>`;
  }

  function syncRow(status, title, mid, when, extra) {
    const cls = /^error/.test(status) ? 'err' : (status === 'kept-previous' || !status) ? 'warn' : '';
    const text = { updated: 'güncellendi', unchanged: 'değişmedi', 'kept-previous': 'önceki sürüm korundu', 'error-kept-previous': 'hata · önceki sürüm korundu', error: 'hata', ok: 'hazır' }[status] || status || '—';
    return `<div class="sync-row ${cls}"><span class="st-dot" aria-hidden="true"></span><b>${esc(title)}</b><span class="dim">${esc(text)}</span>${mid ? `<span class="small muted">${esc(mid)}</span>` : ''}${extra ? `<span class="small dim">${esc(extra)}</span>` : ''}${when ? `<span class="dim">${esc(when)}</span>` : ''}</div>`;
  }

  function syncStatusCard() {
    const idx = D.index;
    if (!idx) return '';
    const rows = [];
    (idx.sources || []).forEach(s => rows.push(syncRow(s.status, `${sportLabel(s.sport)} ${s.season || ''} (Drive Excel)`, s.matches != null ? `${s.matches} maç · ${s.players ?? '—'} oyuncu` : '', s.updated ? dayLabel(s.updated) : '', s.error || s.note || '')));
    (idx.leagues || []).forEach(l => rows.push(syncRow(l.status, `Lig: ${ligLabel(l.key)}`, '', l.modified ? dayLabel(l.modified) : '', l.error || l.note || '')));
    ['futbol', 'basketbol'].forEach(sp => {
      const a = idx.api && idx.api[sp];
      if (!a) return;
      rows.push(syncRow(a.status || (a.error ? 'error' : 'ok'), `Canlı API · ${sportLabel(sp)} (${a.source || (sp === 'futbol' ? 'ESPN' : 'EuroLeague')})`, a.fixtures != null ? `${a.fixtures} fikstür` : '', a.checked ? dayTimeLabel(a.checked) : '', a.error || ''));
    });
    return `<div class="section-title"><h2>Veri Durumu</h2><span class="hint">son güncelleme: ${esc(dayTimeLabel(idx.updated))}</span></div>
      <div class="card"><div class="sync-list">${rows.join('') || '<p class="dim small">Kayıt yok.</p>'}</div></div>`;
  }

  function renderOverview() {
    const w = D.widget;
    const errs = warningsList();
    const html = [];
    if (errs.length) html.push(`<div class="card warn-card" style="margin-bottom:16px"><div class="card-head"><h3>⚠️ Veri uyarıları</h3><span class="sub">önceki sağlam veri korunmuş olabilir</span></div><ul class="errors-list">${errs.map(e => `<li>${esc(e)}</li>`).join('')}</ul></div>`);
    if (!w) {
      html.push(missingCard('widget.json'));
    } else {
      html.push(`<div class="grid grid-2">${heroCard('futbol')}${heroCard('basketbol')}</div>`);
      html.push(`<div class="section-title"><h2>Son Maçlar</h2><span class="hint">widget özeti · en son 5</span></div>
        <div class="grid grid-2">
          <div class="card"><div class="card-head"><h3>⚽ Futbol</h3></div>${recentList(w.futbol, w.logos)}</div>
          <div class="card"><div class="card-head"><h3>🏀 Basketbol</h3></div>${recentList(w.basketbol, w.logosB)}</div>
        </div>`);
      html.push(`<div class="section-title"><h2>Puan Durumu</h2><span class="hint">ilk 5 + Beşiktaş</span></div>
        <div class="grid grid-2">
          <div class="card">${(w.futbol && w.futbol.tables || []).map(t => miniTableCard(t, w.logos, true)).join('')}</div>
          <div class="card">${(w.basketbol && w.basketbol.tables || []).map(t => miniTableCard(t, w.logosB, false)).join('')}</div>
        </div>`);
      const fL = (w.futbol && w.futbol.leaders) || {};
      const bL = (w.basketbol && w.basketbol.leaders) || {};
      html.push(`<div class="section-title"><h2>Liderler</h2><span class="hint">sezona göre en iyiler</span></div>
        <div class="grid grid-2">
          <div class="card"><div class="card-head"><h3>⚽ Futbol</h3></div>${leaderCard(fL.gol)}${leaderCard(fL.asist)}</div>
          <div class="card"><div class="card-head"><h3>🏀 Basketbol</h3></div>${leaderCard(bL.sayi)}${leaderCard(bL.asist)}</div>
        </div>`);
    }
    html.push(syncStatusCard());
    return html.join('');
  }

  // ---------- FUTBOL ----------
  function compGroupF(org) { return /süper lig/i.test(String(org || '')) ? 'SL' : 'AVR'; }

  function futbolMatchItem(m, map, F) {
    // "İç saha" / "Dış saha" — Türkçe büyük İ'nin küçültmesi sorun çıkarmasın diye norm ile karşılaştırılır
    const home = norm(m.Saha).startsWith('ic');
    const score = home ? `${m.Atılan}–${m.Yenilen}` : `${m.Yenilen}–${m.Atılan}`;
    const bjkC = crest(BJK, map);
    const rivC = crest(m.Rakip, map);
    const teams = home
      ? `${bjkC}<span class="nm">Beşiktaş</span><span class="m-score">${esc(score)}</span><span class="nm">${esc(m.Rakip)}</span>${rivC}`
      : `${rivC}<span class="nm">${esc(m.Rakip)}</span><span class="m-score">${esc(score)}</span><span class="nm">Beşiktaş</span>${bjkC}`;
    const det = F.details && F.details[m.date];
    const goals = (F.goals || []).filter(g => g.match === m.No);
    const meta = [];
    if (m.Stadyum) meta.push(`<span>📍 ${esc(m.Stadyum)}</span>`);
    if (m.Seyirci) meta.push(`<span>👥 ${int(m.Seyirci)} seyirci</span>`);
    if (m['Maçın oyuncusu']) meta.push(`<span>⭐ Maçın oyuncusu: <b>${esc(m['Maçın oyuncusu'])}</b>${m['En yüksek puan'] ? ` (${nf(m['En yüksek puan'], 1)})` : ''}</span>`);
    if (m['İlk yarı']) meta.push(`<span>İlk yarı: ${esc(m['İlk yarı'])}</span>`);
    let body = '';
    if (meta.length) body += `<div class="meta-row" style="margin-top:0">${meta.join('')}</div>`;
    if (goals.length) body += `<div><span class="eyebrow">Goller</span><div class="goals" style="margin-top:5px">${goals.map(g => `<div class="goal ${g.bjk ? '' : 'rival'}"><b>${esc(g.min)}'</b><span>${esc(g.scorer)} <small>${esc(g.note || '')}</small></span></div>`).join('')}</div></div>`;
    if (det && Array.isArray(det.players) && det.players.length) {
      const rated = det.players.map(p => ({ name: p.name, min: p.s && p.s['Dakika'], r: p.s && p.s['Maç puanı (kaynağa göre)'] })).filter(p => p.r > 0).sort((a, b) => b.r - a.r).slice(0, 6);
      if (rated.length) body += `<div><span class="eyebrow">En yüksek maç puanı${det.source ? ' · ' + esc(det.source) : ''}</span><div class="rated-grid">${rated.map(p => `<div class="rated-item"><span>${esc(p.name)}${p.min ? ` <small>${esc(p.min)}'</small>` : ''}</span><b>${nf(p.r, 2)}</b></div>`).join('')}</div></div>`;
    }
    if (!body) body = '<p class="dim small">Bu maç için ayrıntılı rapor yok.</p>';
    return `<details class="match">
      <summary>
        <span class="m-when"><b>${dayLabel(m.date, false)}</b><span>${esc(m.Tur || m.Organizasyon || '')}</span></span>
        <span class="m-main">
          <span class="m-teams">${teams}</span>
          <span class="m-sub">${esc(m.Organizasyon || '')}${m.Stadyum ? ' · ' + esc(m.Stadyum) : ''}</span>
        </span>
        <span class="badge ${resClass(m.Sonuç)}">${esc(m.Sonuç || '–')}</span>
      </summary>
      <div class="m-body">${body}</div>
    </details>`;
  }

  function futbolSquad(F) {
    const P = [...(F.players || [])];
    const key = state.sortF;
    const val = p => { const a = (p.comp && p.comp.all) || {}; return typeof a[key] === 'number' ? a[key] : -1; };
    P.sort((a, b) => val(b) - val(a) || (((b.comp && b.comp.all && b.comp.all.m) || 0) - ((a.comp && a.comp.all && a.comp.all.m) || 0)));
    const th = (k, label) => `<th class="sortable ${key === k ? 'active' : ''}" data-sort-f="${k}">${label}</th>`;
    const rows = P.map((p, i) => {
      const a = (p.comp && p.comp.all) || {};
      const posLong = (p.bio && p.bio.posLong) || p.pos || '';
      return `<tr>
        <td>${p.no !== undefined && p.no !== '' ? esc(p.no) : i + 1}</td>
        <td><span class="team-cell">${avatar(p.name, p.photo)}<span class="nm" style="font-weight:700">${esc(p.name)}</span></span></td>
        <td class="c">${esc(posLong)}</td>
        <td>${a.m ?? '—'}</td><td>${a.g ?? '—'}</td><td>${a.a ?? '—'}</td>
        <td>${a.dk != null ? int(a.dk) : '—'}</td><td>${a.ort != null ? nf(a.ort, 2) : '—'}</td>
      </tr>`;
    }).join('');
    return `<div class="table-wrap"><table><thead><tr><th>#</th><th>Oyuncu</th><th class="c">Mevki</th>${th('m', 'Maç')}${th('g', 'Gol')}${th('a', 'Asist')}${th('dk', 'Dakika')}${th('ort', 'Ort. puan')}</tr></thead><tbody>${rows}</tbody></table></div>
      <p class="small dim" style="margin-top:8px">Sütun başlığına dokunarak sıralayın · "Ort. puan" maç puanı ortalamasıdır.</p>`;
  }

  function renderFutbol() {
    const F = D.futbol;
    if (!F) return missingCard('futbol-2026-27.json');
    const map = (D.widget && D.widget.logos) || F.logos || {};
    const M = F.matches || [];
    const g = M.filter(m => m.Sonuç === 'G').length, d = M.filter(m => m.Sonuç === 'B').length, l = M.filter(m => m.Sonuç === 'M').length;
    const gf = M.reduce((a, m) => a + (+m.Atılan || 0), 0), ga = M.reduce((a, m) => a + (+m.Yenilen || 0), 0);
    const ppg = M.length ? ((g * 3 + d) / M.length) : 0;
    const topScorer = (F.leaders && F.leaders.gol && F.leaders.gol[0]) || null;
    const filter = state.filterF;
    const counts = { all: M.length, SL: M.filter(m => compGroupF(m.Organizasyon) === 'SL').length, AVR: M.filter(m => compGroupF(m.Organizasyon) === 'AVR').length };
    const list = M.filter(m => filter === 'all' || compGroupF(m.Organizasyon) === filter).slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.No - a.No)));
    const chip = (k, label) => `<button type="button" class="chip ${filter === k ? 'active' : ''}" data-filter-f="${k}">${label} <span class="dim">(${counts[k]})</span></button>`;
    return `
      <div class="section-title"><h2>Beşiktaş Futbol · ${esc(F.season || '2026-27')}</h2><span class="hint">sezon dosyası: ${esc(dayTimeLabel(F.updated))}</span></div>
      <div class="stats">
        <div class="stat"><div class="k">Oynanan</div><div class="v">${M.length}<small> maç</small></div><div class="s">${esc(F.source ? 'Drive Excel' : '')}</div></div>
        <div class="stat"><div class="k">Galibiyet</div><div class="v">${g}</div><div class="s">${M.length ? Math.round(g / M.length * 100) : 0}%</div></div>
        <div class="stat"><div class="k">Beraberlik</div><div class="v">${d}</div><div class="s">&nbsp;</div></div>
        <div class="stat"><div class="k">Mağlubiyet</div><div class="v" style="color:var(--loss)">${l}</div><div class="s">&nbsp;</div></div>
        <div class="stat"><div class="k">Gol</div><div class="v">${gf}:${ga}</div><div class="s">atılan : yenilen</div></div>
        <div class="stat"><div class="k">Maç başına puan</div><div class="v">${nf(ppg, 2)}</div><div class="s">${nf(M.length ? gf / M.length : 0, 2)} gol/maç</div></div>
        <div class="stat"><div class="k">Gol kralı</div><div class="v" style="font-size:1rem">${topScorer ? esc(topScorer.name) : '—'}</div><div class="s">${topScorer ? esc(topScorer.v) + ' gol' : ''}</div></div>
      </div>

      <div class="section-title"><h2>Fikstür ve Sonuçlar</h2><span class="hint">bir maça dokunarak gol ve puan ayrıntısını açın</span></div>
      <div class="chips">${chip('all', 'Tümü')}${chip('SL', 'Süper Lig')}${chip('AVR', 'Avrupa')}</div>
      <div class="match-list">${list.map(m => futbolMatchItem(m, map, F)).join('') || '<div class="card"><p class="dim">Bu filtrede maç yok.</p></div>'}</div>

      <div class="section-title"><h2>Kadro ve İstatistikler</h2><span class="hint">${(F.players || []).length} oyuncu · tüm turnuvalar</span></div>
      <div class="card">${futbolSquad(F)}</div>

      <div class="section-title"><h2>Puan Durumu</h2><span class="hint">${esc(F.season || '2026-27')}</span></div>
      <div class="grid grid-2">${(F.standings || []).map(t => `<div class="card"><div class="card-head"><h3>${esc(t.name)}</h3></div>${standingsTable(t, map, { withPts: true })}</div>`).join('')}</div>

      <div class="section-title"><h2>Sezon Liderleri</h2></div>
      <div class="grid grid-2">
        <div class="card"><div class="card-head"><h3>⚽ Gol Krallığı</h3></div><div class="leader-list">${((F.leaders && F.leaders.gol) || []).map((r, i) => `<div class="leader-item"><span class="rk">${i + 1}</span><span class="nm">${esc(r.name)}</span><span class="val">${esc(r.v)} gol</span></div>`).join('')}</div></div>
        <div class="card"><div class="card-head"><h3>🅰️ Asist</h3></div><div class="leader-list">${((F.leaders && F.leaders.asist) || []).map((r, i) => `<div class="leader-item"><span class="rk">${i + 1}</span><span class="nm">${esc(r.name)}</span><span class="val">${esc(r.v)} asist</span></div>`).join('')}</div></div>
      </div>`;
  }

  // ---------- BASKETBOL ----------
  function basTeamName(n) { return String(n || '').replace(/Beşiktaş Fuzul İstanbul/i, 'Beşiktaş'); }

  function basketbolPlayerStats(p) {
    const s = { m: 0, min: 0, pts: 0, reb: 0, ast: 0, stl: 0, blk: 0, pir: 0 };
    const num = v => (typeof v === 'number' ? v : (+v || 0));
    for (const g of p.games || []) {
      const min = parseMin(g['Dakika']);
      if (!(min > 0)) continue;
      s.m++; s.min += min; s.pts += num(g['Sayı']); s.reb += num(g['Total']); s.ast += num(g['AST']); s.stl += num(g['STL']); s.blk += num(g['Blocks F']); s.pir += num(g['PIR']);
    }
    const div = k => (s.m ? s[k] / s.m : null);
    return { ...s, avgMin: div('min'), avgPts: div('pts'), avgReb: div('reb'), avgAst: div('ast'), avgStl: div('stl'), avgBlk: div('blk'), avgPir: div('pir') };
  }

  function basketbolMatchItem(m, map) {
    const home = basTeamName(m.home), away = basTeamName(m.away);
    const score = `${m.hs ?? '—'}–${m.as ?? '—'}`;
    const t = m.team || {};
    const pairs = [
      ['Sayı', `${m.pts ?? t['Atılan sayı'] ?? '—'}:${m.opp ?? t['Yenilen sayı'] ?? '—'}`],
      ['2 Sayı', `${t['2S isabet'] ?? '—'}/${t['2S deneme'] ?? '—'}`],
      ['3 Sayı', `${t['3S isabet'] ?? '—'}/${t['3S deneme'] ?? '—'}`],
      ['Serbest atış', `${t['SA isabet'] ?? '—'}/${t['SA deneme'] ?? '—'}`],
      ['Ribaund', t['Ribaund'] ?? '—'],
      ['Asist', t['Asist'] ?? '—'],
      ['Top çalma', t['Top çalma'] ?? '—'],
      ['Top kaybı', t['Top kaybı'] ?? '—'],
      ['Blok', t['Blok'] ?? '—'],
      ['PIR', t['PIR'] ?? '—'],
    ];
    const box = `<div class="box-grid">${pairs.map(([k, v]) => `<div class="box-item"><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div></div>`).join('')}</div>`;
    const bjkLeaders = m.bjkHome ? m.leadersHome : m.leadersAway;
    const rivLeaders = m.bjkHome ? m.leadersAway : m.leadersHome;
    const lead = (title, arr) => `<div><p class="eyebrow" style="margin-bottom:4px">${esc(title)}</p><div class="leader-list">${(arr || []).map(l => `<div class="leader-item"><span class="nm">${esc(l.n)}</span><span class="val">${esc(l.v)} <small>${esc(l.k)}</small></span></div>`).join('') || '<span class="dim small">—</span>'}</div></div>`;
    const meta = [];
    if (m.venue) meta.push(`<span>📍 ${esc(m.venue)}</span>`);
    if (m.phase) meta.push(`<span>${esc(m.phase)}</span>`);
    return `<details class="match">
      <summary>
        <span class="m-when"><b>${dayLabel(m.date, false)}</b><span>${esc(m.roundLabel || m.org || '')}</span></span>
        <span class="m-main">
          <span class="m-teams">${crest(m.home, map)}<span class="nm">${esc(home)}</span><span class="m-score">${esc(score)}</span><span class="nm">${esc(away)}</span>${crest(m.away, map)}</span>
          <span class="m-sub">${esc(m.org || '')}${m.roundLabel ? ' · ' + esc(m.roundLabel) : ''}${m.venue ? ' · ' + esc(m.venue) : ''}</span>
        </span>
        <span class="badge ${resClass(m.res)}">${esc(m.res || '–')}</span>
      </summary>
      <div class="m-body">
        ${meta.length ? `<div class="meta-row" style="margin-top:0">${meta.join('')}</div>` : ''}
        <div><span class="eyebrow">Beşiktaş maç istatistikleri</span><div style="margin-top:6px">${box}</div></div>
        <div class="leaders-two">${lead('Beşiktaş', bjkLeaders)}${lead(m.rival, rivLeaders)}</div>
      </div>
    </details>`;
  }

  function basketbolSquad(B) {
    const rows = (B.players || []).map(p => ({ p, s: basketbolPlayerStats(p) }));
    const key = state.sortB;
    rows.sort((a, b) => (b.s[key] ?? -1) - (a.s[key] ?? -1));
    const th = (k, label) => `<th class="sortable ${key === k ? 'active' : ''}" data-sort-b="${k}">${label}</th>`;
    const body = rows.map(({ p, s }, i) => `<tr>
        <td>${p.no !== undefined && p.no !== '' ? esc(p.no) : i + 1}</td>
        <td><span class="team-cell">${avatar(p.name, p.photo)}<span class="nm" style="font-weight:700">${esc(p.name)}</span></span></td>
        <td class="c">${esc(p.pos || '')}</td>
        <td>${s.m}</td>
        <td>${s.avgMin != null ? nf(s.avgMin, 1) : '—'}</td>
        <td>${s.avgPts != null ? nf(s.avgPts, 1) : '—'}</td>
        <td>${s.avgReb != null ? nf(s.avgReb, 1) : '—'}</td>
        <td>${s.avgAst != null ? nf(s.avgAst, 1) : '—'}</td>
        <td>${s.avgStl != null ? nf(s.avgStl, 1) : '—'}</td>
        <td>${s.avgBlk != null ? nf(s.avgBlk, 1) : '—'}</td>
        <td>${s.avgPir != null ? nf(s.avgPir, 1) : '—'}</td>
      </tr>`).join('');
    return `<div class="table-wrap"><table><thead><tr><th>#</th><th>Oyuncu</th><th class="c">Pozisyon</th>${th('m', 'Maç')}${th('avgMin', 'Dakika')}${th('avgPts', 'Sayı')}${th('avgReb', 'Ribaund')}${th('avgAst', 'Asist')}${th('avgStl', 'Top çalma')}${th('avgBlk', 'Blok')}${th('avgPir', 'PIR')}</tr></thead><tbody>${body}</tbody></table></div>
      <p class="small dim" style="margin-top:8px">Maç başına ortalamalar (oynadığı maçlar üzerinden) · sütun başlığına dokunarak sıralayın.</p>`;
  }

  function renderBasketbol() {
    const B = D.basketbol;
    if (!B) return missingCard('basketbol-2026-27.json');
    const map = (D.widget && D.widget.logosB) || B.logos || {};
    const M = B.matches || [];
    const g = M.filter(m => m.res === 'G').length, l = M.filter(m => m.res === 'M').length, d = M.length - g - l;
    const pf = M.reduce((a, m) => a + (+m.pts || 0), 0), pa = M.reduce((a, m) => a + (+m.opp || 0), 0);
    const filter = state.filterB;
    const counts = { all: M.length, EuroLeague: M.filter(m => m.org === 'EuroLeague').length, BSL: M.filter(m => m.org === 'BSL').length };
    const list = M.filter(m => filter === 'all' || m.org === filter).slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.no - a.no)));
    const chip = (k, label) => `<button type="button" class="chip teal ${filter === k ? 'active' : ''}" data-filter-b="${k}">${label} <span class="dim">(${counts[k] || 0})</span></button>`;
    const now = new Date();
    const fx = (B.fixtures || []).filter(f => { const dd = toDate(f.date); return dd && dd > now; }).sort((a, b) => (a.date < b.date ? -1 : 1)).slice(0, 8);
    const fxHtml = fx.length ? `<div class="leader-list">${fx.map(f => `<div class="leader-item">
        <span class="dim small" style="width:58px">${dayLabel(f.date, false)}</span>
        ${crest(f.opp, map, 'sm')}
        <span class="nm">${esc(f.opp)} <small>${esc(f.org || '')}${f.round ? ' · ' + esc(f.round) : ''} · ${f.home ? 'Ev' : 'Dep'}</small></span>
        <span class="val small">${esc(dayTimeLabel(f.date).replace(/^\d+ \w+ \d+ · /, ''))}</span>
      </div>`).join('')}</div>` : '<p class="dim small">Takvimde yaklaşan maç yok.</p>';
    const leaders = B.leaders || {};
    const top = leaders.sayi && leaders.sayi[0];
    return `
      <div class="section-title"><h2>Beşiktaş Basketbol · ${esc(B.season || '2026-27')}</h2><span class="hint">sezon dosyası: ${esc(dayTimeLabel(B.updated))}</span></div>
      <div class="stats">
        <div class="stat"><div class="k">Oynanan</div><div class="v">${M.length}<small> maç</small></div><div class="s">EuroLeague + BSL</div></div>
        <div class="stat"><div class="k">Galibiyet</div><div class="v">${g}</div><div class="s">${M.length ? Math.round(g / M.length * 100) : 0}%</div></div>
        <div class="stat"><div class="k">Mağlubiyet</div><div class="v" style="color:var(--loss)">${l}</div><div class="s">${d ? d + ' beraberlik' : '&nbsp;'}</div></div>
        <div class="stat"><div class="k">Sayı</div><div class="v">${M.length ? nf(pf / M.length, 1) : '—'}<small> ort.</small></div><div class="s">yedikleri ${M.length ? nf(pa / M.length, 1) : '—'}</div></div>
        <div class="stat"><div class="k">Sayı kralı</div><div class="v" style="font-size:1rem">${top ? esc(top.name) : '—'}</div><div class="s">${top ? `${nf(top.avg, 1)} ort. · ${top.v} toplam` : ''}</div></div>
      </div>

      <div class="section-title"><h2>Fikstür ve Sonuçlar</h2><span class="hint">bir maça dokunarak kutu skorunu açın</span></div>
      <div class="chips">${chip('all', 'Tümü')}${chip('EuroLeague', 'EuroLeague')}${chip('BSL', 'BSL')}</div>
      <div class="match-list">${list.map(m => basketbolMatchItem(m, map)).join('') || '<div class="card"><p class="dim">Bu filtrede maç yok.</p></div>'}</div>

      <div class="section-title"><h2>Yaklaşan Maçlar</h2><span class="hint">Drive Excel "Fikstür" sayfası · Kore saati ile</span></div>
      <div class="card">${fxHtml}</div>

      <div class="section-title"><h2>Kadro ve İstatistikler</h2><span class="hint">${(B.players || []).length} oyuncu · maç başına ortalamalar</span></div>
      <div class="card">${basketbolSquad(B)}</div>

      <div class="section-title"><h2>Puan Durumu</h2></div>
      <div class="grid grid-2">${(B.standings || []).map(t => `<div class="card"><div class="card-head"><h3>${esc(t.name)}</h3></div>${standingsTable(t, map, { withPts: false })}</div>`).join('')}</div>

      <div class="section-title"><h2>Sezon Liderleri</h2></div>
      <div class="grid grid-2">
        <div class="card"><div class="card-head"><h3>🏀 Sayı</h3></div><div class="leader-list">${(leaders.sayi || []).slice(0, 8).map((r, i) => `<div class="leader-item"><span class="rk">${i + 1}</span>${avatar(r.name, r.photo)}<span class="nm">${esc(r.name)}</span><span class="val">${esc(r.v)} <small>· ${nf(r.avg, 1)} ort.</small></span></div>`).join('')}</div></div>
        <div class="card"><div class="card-head"><h3>🅰️ Asist</h3></div><div class="leader-list">${(leaders.asist || []).slice(0, 8).map((r, i) => `<div class="leader-item"><span class="rk">${i + 1}</span>${avatar(r.name, r.photo)}<span class="nm">${esc(r.name)}</span><span class="val">${esc(r.v)} <small>· ${nf(r.avg, 1)} ort.</small></span></div>`).join('')}</div></div>
      </div>`;
  }

  // ---------- FUTBOL LİGLERİ ----------
  function renderFutbolLigi() {
    const LF = D.ligf;
    if (!LF) return missingCard('lig-futbol.json');
    const key = LF[state.ligF] ? state.ligF : (LF.sl ? 'sl' : Object.keys(LF)[0]);
    const L = LF[key];
    const map = (D.widget && D.widget.logos) || {};
    const teams = [...(L.teams || [])].sort((a, b) => ((b.sum && b.sum.Puan) || 0) - ((a.sum && a.sum.Puan) || 0) || (((b.sum && b.sum.Atılan) - (b.sum && b.sum.Yenilen)) || 0) - (((a.sum && a.sum.Atılan) - (a.sum && a.sum.Yenilen)) || 0) || ((b.sum && b.sum.Atılan) || 0) - ((a.sum && a.sum.Atılan) || 0));
    const cols = (L.cols || []).filter(c => c !== 'Arma' && c !== 'Rakip arması');
    if (!cols.includes(state.fMetric)) state.fMetric = cols.includes('xG') ? 'xG' : (cols[0] || '');
    const metricRows = teams.map(t => ({ team: t.team, v: t.sum ? t.sum[state.fMetric] : null })).filter(x => typeof x.v === 'number' && Number.isFinite(x.v)).sort((a, b) => b.v - a.v).slice(0, 12);
    const maxV = metricRows.reduce((m, x) => Math.max(m, Math.abs(x.v)), 0) || 1;
    const leaders = L.leaders || [];
    const li = Math.min(state.fLeader, Math.max(0, leaders.length - 1));
    const leader = leaders[li];
    const clubs = (L.clubs || []).slice().sort((a, b) => String(a.team).localeCompare(String(b.team), 'tr'));
    const rosterByTeam = new Map();
    for (const r of L.roster || []) { if (!rosterByTeam.has(r.team)) rosterByTeam.set(r.team, []); rosterByTeam.get(r.team).push(r); }
    const formHtml = f => String(f || '').split('').map(c => `<span class="badge ${resClass(c)} sm">${esc(c)}</span>`).join(' ');
    const standingBody = teams.map((t, i) => {
      const s = t.sum || {};
      const av = (+s.Atılan || 0) - (+s.Yenilen || 0);
      return `<tr class="${isBJK(t.team) ? 'bjk' : ''}">
        <td>${i + 1}</td>
        <td><span class="team-cell">${crest(t.team, map)}<span class="nm">${esc(t.team)}</span></span></td>
        <td>${t.m ?? '—'}</td><td>${t.w ?? '—'}</td><td>${t.d ?? '—'}</td><td>${t.l ?? '—'}</td>
        <td>${s.Atılan ?? '—'}</td><td>${s.Yenilen ?? '—'}</td><td>${av > 0 ? '+' + av : av}</td><td><b>${s.Puan ?? '—'}</b></td>
        <td>${formHtml(t.form)}</td>
      </tr>`;
    }).join('');
    const clubHtml = clubs.map(c => {
      const list = rosterByTeam.get(c.team) || [];
      const staff = list.filter(r => r.staff === 1), squad = list.filter(r => r.staff !== 1);
      return `<details class="club">
        <summary>${crest(c.team, map)}<span>${esc(c.team)}</span><span class="dim">${esc(c.city || '')}${c.coach ? ' · ' + esc(c.coach) : ''}</span></summary>
        <div class="club-body">
          <div class="kv">
            ${c.full ? `<span>Kulüp</span><span>${esc(c.full)}</span>` : ''}
            ${c.league ? `<span>Lig</span><span>${esc(c.league)}</span>` : ''}
            ${c.founded ? `<span>Kuruluş</span><span>${esc(c.founded)}</span>` : ''}
            ${c.venue ? `<span>Stadyum</span><span>${esc(c.venue)}</span>` : ''}
            ${c.history ? `<span>Tarihçe</span><span>${esc(c.history)}</span>` : ''}
            ${c.honours ? `<span>Başarılar</span><span>${esc(c.honours)}</span>` : ''}
          </div>
          ${list.length ? `<div class="roster-box">${staff.concat(squad).map(r => `<div class="roster-row"><span>${esc(r.name)}</span><span>${esc(r.role || '')}${r.c ? ' · ' + esc(r.c) : ''}</span></div>`).join('')}</div>` : ''}
        </div>
      </details>`;
    }).join('');
    return `
      <div class="subtabs" role="tablist" aria-label="Futbol ligleri">
        <button type="button" class="subtab ${key === 'sl' ? 'active' : ''}" data-lig-f="sl">Süper Lig</button>
        <button type="button" class="subtab ${key === 'uel' ? 'active' : ''}" data-lig-f="uel">UEFA Avrupa Ligi</button>
      </div>
      <div class="section-title"><h2>${esc(L.title || ligLabel(key))}</h2><span class="hint">${esc(L.note || '')}${L.modified ? ' · güncelleme: ' + dayLabel(L.modified) : ''}</span></div>

      <div class="card"><div class="card-head"><h3>Puan Durumu</h3><span class="sub">${teams.length} takım · ${esc(key === 'sl' ? 'Süper Lig' : 'UEFA Avrupa Ligi')}</span></div>
        <div class="table-wrap"><table><thead><tr><th>#</th><th>Takım</th><th>O</th><th>G</th><th>B</th><th>M</th><th>A</th><th>Y</th><th>AV</th><th>P</th><th class="c">Form</th></tr></thead><tbody>${standingBody}</tbody></table></div>
      </div>

      <div class="grid grid-2" style="margin-top:16px">
        <div class="card">
          <div class="card-head"><h3>Takım İstatistiği Sıralaması</h3></div>
          <div class="select-row"><label for="f-metric">İstatistik</label>
            <select id="f-metric">${cols.map(c => `<option value="${esc(c)}" ${c === state.fMetric ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
          </div>
          <div class="bar-list">${metricRows.map((x, i) => `<div class="bar-row"><span class="nm">${crest(x.team, map, 'sm')}${esc(x.team)}</span><span class="bar-track"><span class="bar-fill" style="width:${Math.max(2, Math.round(Math.abs(x.v) / maxV * 100))}%"></span></span><span class="val">${Number.isInteger(x.v) ? int(x.v) : nf(x.v, 1)}</span></div>`).join('') || '<p class="dim small">Bu istatistik için veri yok.</p>'}</div>
        </div>
        <div class="card">
          <div class="card-head"><h3>Oyuncu Liderleri</h3></div>
          <div class="select-row"><label for="f-leader">Kategori</label>
            <select id="f-leader">${leaders.map((l, i) => `<option value="${i}" ${i === li ? 'selected' : ''}>${esc(l.k)}</option>`).join('')}</select>
          </div>
          <div class="leader-list">${leader ? leader.list.slice(0, 10).map((r, i) => `<div class="leader-item"><span class="rk">${r.r ?? i + 1}</span><span class="nm">${esc(r.name)} <small>${esc(r.team || '')}</small></span><span class="val">${Number.isInteger(r.v) ? int(r.v) : nf(r.v, 1)}</span></div>`).join('') : '<p class="dim small">Lider listesi yok.</p>'}</div>
        </div>
      </div>

      <div class="section-title"><h2>Kulüp Künyeleri ve Kadrolar</h2><span class="hint">${clubs.length} kulüp · bir kulübe dokunarak açın</span></div>
      <div class="club-list">${clubHtml || '<p class="dim small">Kulüp bilgisi yok.</p>'}</div>`;
  }

  // ---------- BASKETBOL LİGLERİ ----------
  const B_METRICS = [
    ['pts', 'Sayı ort.'], ['reb', 'Ribaund ort.'], ['ast', 'Asist ort.'], ['pir', 'PIR ort.'],
    ['stl', 'Top çalma ort.'], ['blk', 'Blok ort.'], ['min', 'Dakika ort.'], ['p3m', 'Üçlük isabet ort.'], ['ftm', 'Serbest atış isabet ort.'], ['p2m', 'İki sayı isabet ort.'],
  ];

  function renderBasketbolLigi() {
    const LB = D.ligb;
    if (!LB) return missingCard('lig-basketbol.json');
    const key = LB[state.ligB] ? state.ligB : (LB.el ? 'el' : Object.keys(LB)[0]);
    const L = LB[key];
    const map = (D.widget && D.widget.logosB) || {};
    const standings = [...(L.standings || [])].sort((a, b) => (+a['Sıra'] || 0) - (+b['Sıra'] || 0));
    const stBody = standings.map(s => {
      const bjk = isBJK(s['Takım']);
      return `<tr class="${bjk ? 'bjk' : ''}">
        <td>${s['Sıra'] ?? '—'}</td>
        <td><span class="team-cell">${crest(s['Takım'], map)}<span class="nm">${esc(s['Takım'])}</span></span></td>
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
    const metric = B_METRICS.some(m => m[0] === state.bMetric) ? state.bMetric : 'pts';
    const players = [...(L.players || [])].filter(p => typeof p[metric] === 'number' && (p.m || 0) >= 1).sort((a, b) => b[metric] - a[metric]).slice(0, 20);
    const clubs = (L.clubs || []).slice().sort((a, b) => String(a.team).localeCompare(String(b.team), 'tr'));
    const rosterByTeam = new Map();
    for (const r of L.roster || []) { if (!rosterByTeam.has(r.team)) rosterByTeam.set(r.team, []); rosterByTeam.get(r.team).push(r); }
    const clubHtml = clubs.map(c => {
      const list = rosterByTeam.get(c.team) || [];
      const staff = list.filter(r => r.staff === 1), squad = list.filter(r => r.staff !== 1);
      return `<details class="club">
        <summary>${crest(c.team, map)}<span>${esc(c.team)}</span><span class="dim">${esc(c.city || '')}${c.coach ? ' · ' + esc(c.coach) : ''}</span></summary>
        <div class="club-body">
          <div class="kv">
            ${c.full ? `<span>Kulüp</span><span>${esc(c.full)}</span>` : ''}
            ${c.league ? `<span>Lig</span><span>${esc(c.league)}</span>` : ''}
            ${c.founded ? `<span>Kuruluş</span><span>${esc(c.founded)}</span>` : ''}
            ${c.venue ? `<span>Salon</span><span>${esc(c.venue)}</span>` : ''}
            ${c.history ? `<span>Tarihçe</span><span>${esc(c.history)}</span>` : ''}
            ${c.honours ? `<span>Başarılar</span><span>${esc(c.honours)}</span>` : ''}
          </div>
          ${list.length ? `<div class="roster-box">${staff.concat(squad).map(r => `<div class="roster-row"><span>${esc(r.name)}</span><span>${esc(r.role || '')}${r.c ? ' · ' + esc(r.c) : ''}</span></div>`).join('')}</div>` : ''}
        </div>
      </details>`;
    }).join('');
    return `
      <div class="subtabs" role="tablist" aria-label="Basketbol ligleri">
        <button type="button" class="subtab ${key === 'el' ? 'active' : ''}" data-lig-b="el">EuroLeague</button>
        <button type="button" class="subtab ${key === 'bsl' ? 'active' : ''}" data-lig-b="bsl">Basketbol Süper Ligi</button>
      </div>
      <div class="section-title"><h2>${esc(L.title || ligLabel(key))}</h2><span class="hint">${esc(L.note || '')}${L.modified ? ' · güncelleme: ' + dayLabel(L.modified) : ''}</span></div>

      <div class="card"><div class="card-head"><h3>Puan Durumu</h3><span class="sub">${standings.length} takım · ${L.games != null ? L.games + ' tamamlanan maç' : ''}</span></div>
        <div class="table-wrap"><table><thead><tr><th>#</th><th>Takım</th><th>O</th><th>G</th><th>M</th><th>G %</th><th>Attığı</th><th>Yediği</th><th>Averaj</th>${standings[0] && standings[0]['Puan'] != null ? '<th>P</th>' : ''}</tr></thead><tbody>${stBody}</tbody></table></div>
      </div>

      <div class="grid grid-2" style="margin-top:16px">
        <div class="card">
          <div class="card-head"><h3>Oyuncu Liderleri</h3><span class="sub">maç başına ortalama · ilk 20</span></div>
          <div class="select-row"><label for="b-metric">İstatistik</label>
            <select id="b-metric">${B_METRICS.map(([k, l]) => `<option value="${k}" ${k === metric ? 'selected' : ''}>${l}</option>`).join('')}</select>
          </div>
          <div class="leader-list">${players.map((p, i) => `<div class="leader-item"><span class="rk">${i + 1}</span><span class="nm">${esc(p.name)} <small>${esc(p.team || '')} · ${p.m} maç</small></span><span class="val">${nf(p[metric], 2)}${metric === 'min' ? "'" : ''}</span></div>`).join('') || '<p class="dim small">Oyuncu verisi yok.</p>'}</div>
        </div>
        <div class="card">
          <div class="card-head"><h3>Takım İstatistikleri</h3><span class="sub">maç başına</span></div>
          <div class="table-wrap"><table class="mini-table"><thead><tr>${tsCols.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${tsBody}</tbody></table></div>
        </div>
      </div>

      <div class="section-title"><h2>Kulüp Künyeleri ve Kadrolar</h2><span class="hint">${clubs.length} kulüp · bir kulübe dokunarak açın</span></div>
      <div class="club-list">${clubHtml || '<p class="dim small">Kulüp bilgisi yok.</p>'}</div>`;
  }

  // ---------- İskelet ----------
  function updateChrome() {
    document.querySelectorAll('#tabs .tab').forEach(b => {
      const on = b.dataset.tab === state.tab;
      b.classList.toggle('active', on);
      b.setAttribute('aria-current', on ? 'page' : 'false');
    });
    const pill = $('#sync-pill'); const txt = $('#sync-text');
    const idx = D.index;
    const errs = warningsList();
    pill.classList.remove('warn', 'err');
    if (!idx) { txt.textContent = 'Veri durumu bilinmiyor'; pill.classList.add('err'); }
    else {
      txt.textContent = `Son güncelleme · ${dayTimeLabel(idx.updated)}`;
      pill.classList.add(errs.length ? 'warn' : 'ok');
      pill.title = errs.length ? `${errs.length} uyarı — Genel Bakış'ta ayrıntılı` : 'Tüm kaynaklar sağlıklı';
    }
    const fs = $('#footer-sync');
    if (fs) {
      const s = idx && idx.seasons ? ` · Futbol ${((idx.seasons.futbol || [])[0] || {}).matches ?? '—'} maç · Basketbol ${((idx.seasons.basketbol || [])[0] || {}).matches ?? '—'} maç` : '';
      fs.textContent = idx ? `Son senkronizasyon: ${dayTimeLabel(idx.updated)}${s} · Doğrulama: ${errs.length ? errs.length + ' uyarı' : '0 hata'}` : '';
    }
    const crestEl = $('#brand-crest');
    if (crestEl && D.widget) {
      const url = findLogo(BJK, D.widget.logos || {});
      if (url) crestEl.innerHTML = `<img alt="" src="${esc(url)}" onerror="this.remove()"><span>BJK</span>`;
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
      view.innerHTML = html;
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
    if (location.hash !== '#' + tab) history.replaceState(null, '', '#' + tab);
    render();
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  document.addEventListener('click', e => {
    const t = e.target.closest('[data-tab]');
    if (t) { setTab(t.dataset.tab); return; }
    const lf = e.target.closest('[data-lig-f]');
    if (lf) { state.ligF = lf.dataset.ligF; state.fLeader = 0; render(); return; }
    const lb = e.target.closest('[data-lig-b]');
    if (lb) { state.ligB = lb.dataset.ligB; render(); return; }
    const ff = e.target.closest('[data-filter-f]');
    if (ff) { state.filterF = ff.dataset.filterF; render(); return; }
    const fb = e.target.closest('[data-filter-b]');
    if (fb) { state.filterB = fb.dataset.filterB; render(); return; }
    const sf = e.target.closest('[data-sort-f]');
    if (sf) { state.sortF = sf.dataset.sortF; render(); return; }
    const sb = e.target.closest('[data-sort-b]');
    if (sb) { state.sortB = sb.dataset.sortB; render(); return; }
  });

  document.addEventListener('change', e => {
    if (e.target.id === 'f-metric') { state.fMetric = e.target.value; render(); }
    else if (e.target.id === 'f-leader') { state.fLeader = +e.target.value || 0; render(); }
    else if (e.target.id === 'b-metric') { state.bMetric = e.target.value; render(); }
  });

  window.addEventListener('hashchange', () => {
    const t = tabFromHash();
    if (t && t !== state.tab) { state.tab = t; render(); window.scrollTo({ top: 0, behavior: 'auto' }); }
  });

  window.addEventListener('error', ev => {
    const b = $('#banner');
    if (!b) return;
    b.hidden = false;
    b.innerHTML = `<div class="banner-card">Beklenmeyen bir hata oluştu: ${esc(ev.message || 'bilinmeyen hata')}</div>`;
  });

  async function boot() {
    await Promise.all(Object.entries(FILES).map(async ([file, key]) => {
      try {
        const res = await fetch('./data/' + file, { cache: 'no-store' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        D[key] = await res.json();
      } catch (e) {
        loadErrors.push(`${file} yüklenemedi (${e.message})`);
        D[key] = null;
      }
    }));
    state.tab = tabFromHash() || 'genel';
    render();
    if (loadErrors.length) {
      const b = $('#banner');
      b.hidden = false;
      b.innerHTML = `<div class="banner-card"><b>Bazı veri dosyaları yüklenemedi:</b><ul>${loadErrors.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
    }
  }

  boot().catch(err => {
    const view = $('#view');
    if (view) view.innerHTML = `<div class="card warn-card"><h3>Veriler yüklenemedi</h3><p class="small">${esc(err && err.message)}</p></div>`;
  });
})();
