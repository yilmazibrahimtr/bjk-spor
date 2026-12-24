/* BJK Spor — Sekme Çekmecesi / Hızlı Erişim (feat/ui-tasarim-ve-cekmece)
   Mobilde soldan açılan çekmece, masaüstünde hızlı erişim menüsü.
   Mevcut app.js'e dokunmaz: gezinme, sitenin kendi [data-tab],
   [data-f-subtab]/[data-b-subtab], [data-team-h2h-open] ve
   [data-briefing-open] tıklama işleyicileri üzerinden yapılır.
   Ctrl+K çekmece aramasını açar; Esc kapatır; odak yönetimi vardır. */
(function () {
  'use strict';
  if (window.__bjkUiDrawer) return;
  window.__bjkUiDrawer = true;

  var GROUPS = [
    { title: 'Anasayfa', items: [
      { ico: '⌂', label: 'Anasayfa', sub: 'Komuta merkezi · genel bakış', tab: 'genel' },
      { ico: '◉', label: 'Canlı & API', sub: 'Canlı skor ve API fikstürü', tab: 'canli' }
    ]},
    { title: 'Futbol & Basketbol Matrisleri', items: [
      { ico: '▦', label: 'Futbol · Puan Matrisi', sub: 'Maç maç oyuncu puanları', tab: 'futbol', subtab: 'data-f-subtab' },
      { ico: '▦', label: 'Basketbol · Oyuncu Matrisi', sub: 'Sayı / PIR ısı haritası', tab: 'basketbol', subtab: 'data-b-subtab' },
      { ico: '⚽', label: 'Futbol · Genel Görünüm', sub: 'Kadro, form ve istatistik', tab: 'futbol' },
      { ico: '🏀', label: 'Basketbol · Genel Görünüm', sub: 'Kadro, form ve istatistik', tab: 'basketbol' }
    ]},
    { title: 'Maç Merkezi', items: [
      { ico: '◎', label: 'Maç Merkezi', sub: 'Sıradaki maçın detay kartı', action: 'match-center' }
    ]},
    { title: 'BJK vs. Rakip', items: [
      { ico: '⚔', label: 'Takım Karşılaştır · Futbol', sub: 'BJK vs. rakip kıyası', attrs: { 'data-team-h2h-open': 'futbol' } },
      { ico: '⚔', label: 'Takım Karşılaştır · Basketbol', sub: 'BJK vs. rakip kıyası', attrs: { 'data-team-h2h-open': 'basketbol' } }
    ]},
    { title: 'Kazanma Korelasyonu', items: [
      { ico: '↗', label: 'Kazanma Korelasyonu', sub: 'Eşik bazlı galibiyet oranı', action: 'correlation' }
    ]},
    { title: 'Maç Öncesi Brifing', items: [
      { ico: '▤', label: 'Brifing · Futbol', sub: 'Son 5 form, H2H, kilit eşleşmeler', attrs: { 'data-briefing-open': 'futbol', 'data-briefing-rival': '' } },
      { ico: '▤', label: 'Brifing · Basketbol', sub: 'Son 5 form, H2H, kilit eşleşmeler', attrs: { 'data-briefing-open': 'basketbol', 'data-briefing-rival': '' } }
    ]},
    { title: 'Lig Tabloları', items: [
      { ico: '☰', label: 'Futbol Ligleri', sub: 'Süper Lig, Avrupa ve Türkiye Kupası', tab: 'futbol-ligleri' },
      { ico: '☰', label: 'Basketbol Ligleri', sub: 'EuroLeague ve BSL tabloları', tab: 'basketbol-ligleri' }
    ]}
  ];

  function norm(s) {
    return String(s || '').toLocaleLowerCase('tr-TR')
      .replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g')
      .replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c');
  }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  var trigger, backdrop, drawer, searchInput, nav, lastFocus = null, open = false;

  function activeTab() {
    var t = document.querySelector('#tabs .tab.active');
    return t ? t.getAttribute('data-tab') : (location.hash || '').replace(/^#/, '');
  }

  function build() {
    /* Tetik düğmesi: üst çubukta hızlı arama düğmesinin önüne */
    trigger = el('button', 'ui-drawer-trigger');
    trigger.type = 'button';
    trigger.id = 'ui-drawer-open';
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-controls', 'ui-drawer');
    trigger.setAttribute('aria-label', 'Bölüm menüsünü aç (Ctrl+K)');
    trigger.title = 'Bölüm menüsü (Ctrl+K)';
    trigger.innerHTML = '<span aria-hidden="true">☰</span><span>Bölümler</span>';
    var host = document.querySelector('.topbar > div:last-child') ||
               document.querySelector('.topbar') || document.body;
    var cmdk = document.getElementById('cmdk-open');
    if (cmdk && cmdk.parentNode === host) host.insertBefore(trigger, cmdk);
    else host.appendChild(trigger);

    backdrop = el('div', 'ui-drawer-backdrop');
    backdrop.id = 'ui-drawer-backdrop';
    backdrop.hidden = true;

    drawer = el('aside', 'ui-drawer');
    drawer.id = 'ui-drawer';
    drawer.setAttribute('role', 'dialog');
    drawer.setAttribute('aria-modal', 'true');
    drawer.setAttribute('aria-label', 'Bölüm menüsü');
    drawer.hidden = true;

    var head = el('div', 'ui-drawer-head');
    var headText = el('div');
    headText.appendChild(el('h2', null, 'Bölümler'));
    headText.appendChild(el('p', null, 'Beşiktaş Spor Panosu · hızlı erişim'));
    var closeBtn = el('button', 'ui-drawer-close', '×');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Menüyü kapat');
    closeBtn.addEventListener('click', close);
    head.appendChild(headText);
    head.appendChild(closeBtn);

    var searchWrap = el('div', 'ui-drawer-search');
    searchInput = el('input');
    searchInput.type = 'search';
    searchInput.id = 'ui-drawer-search';
    searchInput.placeholder = 'Bölüm ara… (ör. matris, brifing)';
    searchInput.setAttribute('aria-label', 'Bölüm ara');
    searchInput.autocomplete = 'off';
    searchInput.addEventListener('input', function () { renderNav(searchInput.value); });
    searchWrap.appendChild(searchInput);

    nav = el('nav', 'ui-drawer-nav');
    nav.setAttribute('aria-label', 'Site bölümleri');

    var foot = el('div', 'ui-drawer-foot');
    foot.innerHTML = '<kbd>Ctrl</kbd>+<kbd>K</kbd> aç/kapat · <kbd>Esc</kbd> kapat · <kbd>↑</kbd><kbd>↓</kbd> gezin';

    drawer.appendChild(head);
    drawer.appendChild(searchWrap);
    drawer.appendChild(nav);
    drawer.appendChild(foot);
    document.body.appendChild(backdrop);
    document.body.appendChild(drawer);

    trigger.addEventListener('click', function () { open ? close() : openDrawer(); });
    backdrop.addEventListener('click', close);
    renderNav('');
  }

  function renderNav(query) {
    var q = norm(query).trim();
    var current = activeTab();
    nav.innerHTML = '';
    var shown = 0;
    GROUPS.forEach(function (group) {
      var items = group.items.filter(function (it) {
        return !q || norm(group.title + ' ' + it.label + ' ' + it.sub).indexOf(q) !== -1;
      });
      if (!items.length) return;
      var g = el('div', 'ui-drawer-group');
      g.appendChild(el('h3', null, group.title));
      items.forEach(function (it) {
        shown++;
        var b = el('button', 'ui-drawer-item' + (it.tab && it.tab === current && !it.subtab ? ' active' : ''));
        b.type = 'button';
        if (it.tab && it.tab === current && !it.subtab) b.setAttribute('aria-current', 'page');
        if (it.attrs) Object.keys(it.attrs).forEach(function (k) { b.setAttribute(k, it.attrs[k]); });
        var ico = el('span', 'ui-ico', it.ico);
        ico.setAttribute('aria-hidden', 'true');
        var lbl = el('span', 'ui-lbl');
        lbl.appendChild(el('b', null, it.label));
        lbl.appendChild(el('small', null, it.sub));
        b.appendChild(ico);
        b.appendChild(lbl);
        b.addEventListener('click', function () { go(it); });
        g.appendChild(b);
      });
      nav.appendChild(g);
    });
    if (!shown) nav.appendChild(el('p', 'ui-drawer-empty', 'Sonuç bulunamadı.'));
  }

  function clickTab(tab) {
    var t = document.querySelector('#tabs .tab[data-tab="' + tab + '"]');
    if (t) { t.click(); return true; }
    location.hash = '#' + tab;
    return false;
  }
  function afterRender(fn) {
    /* app.js render'ı eşzamanlı; yine de bir kare bekleyip dene */
    requestAnimationFrame(function () { setTimeout(fn, 30); });
  }

  function go(it) {
    close();
    if (it.attrs) return; /* app.js belge tıklama işleyicisi aracı açar */
    if (it.action === 'match-center') {
      clickTab('genel');
      afterRender(function () {
        var m = document.querySelector('#view [data-open-match]');
        if (m) m.click();
      });
      return;
    }
    if (it.action === 'correlation') {
      clickTab('genel');
      afterRender(function () {
        var s = document.querySelector('.pa-corr-section');
        if (s) s.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      return;
    }
    if (it.tab) {
      clickTab(it.tab);
      if (it.subtab) afterRender(function () {
        var s = document.querySelector('[' + it.subtab + '="matrix"]');
        if (s) s.click();
      });
    }
  }

  function openDrawer() {
    if (open) return;
    open = true;
    lastFocus = document.activeElement;
    renderNav(searchInput.value);
    backdrop.hidden = false;
    drawer.hidden = false;
    requestAnimationFrame(function () {
      backdrop.classList.add('open');
      drawer.classList.add('open');
    });
    trigger.setAttribute('aria-expanded', 'true');
    document.body.classList.add('ui-drawer-locked');
    setTimeout(function () { searchInput.focus(); searchInput.select(); }, 60);
  }

  function close() {
    if (!open) return;
    open = false;
    backdrop.classList.remove('open');
    drawer.classList.remove('open');
    trigger.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('ui-drawer-locked');
    setTimeout(function () {
      if (!open) { backdrop.hidden = true; drawer.hidden = true; }
    }, 280);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 'k') {
      e.preventDefault();
      e.stopPropagation();
      open ? close() : openDrawer();
      return;
    }
    if (!open) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      var items = Array.prototype.slice.call(nav.querySelectorAll('.ui-drawer-item'));
      if (!items.length) return;
      e.preventDefault();
      var i = items.indexOf(document.activeElement);
      var next = e.key === 'ArrowDown'
        ? items[(i + 1) % items.length]
        : items[(i - 1 + items.length) % items.length];
      next.focus();
      return;
    }
    if (e.key === 'Tab') {
      var focusables = drawer.querySelectorAll('button, input');
      if (!focusables.length) return;
      var first = focusables[0], last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  }, true);

  window.addEventListener('hashchange', function () { if (open) renderNav(searchInput.value); });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build);
  else build();
})();
