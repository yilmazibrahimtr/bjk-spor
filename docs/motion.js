/* BJK Spor — Hareket & Mikro-etkileşim katmanı (feat/gecis-animasyon-ve-ux)
   Sıfır dış bağımlılık · IIFE + strict mode · eksik öğelere karşı güvenli.
   Yalnızca ilerlemeli iyileştirme: app.js/pro-analiz.js'e dokunmaz, mevcut
   DOM seçicilerini ve data-* özniteliklerini olduğu gibi kullanır. */
(function () {
  'use strict';

  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  var docEl = document.documentElement;
  var reduceMQ = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var hasIO = typeof window.IntersectionObserver === 'function';
  var hasMO = typeof window.MutationObserver === 'function';
  var RAF = window.requestAnimationFrame
    ? window.requestAnimationFrame.bind(window)
    : function (cb) { return window.setTimeout(function () { cb(Date.now()); }, 16); };

  function prefersReduced() {
    return !!(reduceMQ && reduceMQ.matches);
  }
  function byId(id) { return document.getElementById(id); }

  /* =====================================================================
     1. Alt bildirim (toast)
     ===================================================================== */
  var toastEl = null;
  var toastTimer = null;
  var lastToastMsg = '';
  var lastToastAt = 0;

  function ensureToast() {
    if (toastEl && toastEl.isConnected) return toastEl;
    var t = document.createElement('div');
    t.id = 'bjm-toast';
    t.className = 'bjm-toast';
    t.setAttribute('role', 'status');
    t.setAttribute('aria-live', 'polite');
    t.setAttribute('aria-atomic', 'true');
    var ico = document.createElement('span');
    ico.className = 'bjm-toast-ico';
    ico.setAttribute('aria-hidden', 'true');
    ico.textContent = '✓';
    var msg = document.createElement('span');
    msg.className = 'bjm-toast-msg';
    t.appendChild(ico);
    t.appendChild(msg);
    t._bjmIco = ico;
    t._bjmMsg = msg;
    (document.body || docEl).appendChild(t);
    toastEl = t;
    return t;
  }

  function showToast(msg, icon) {
    if (!msg) return;
    msg = String(msg);
    var now = Date.now();
    if (msg === lastToastMsg && now - lastToastAt < 600) return;
    lastToastMsg = msg;
    lastToastAt = now;
    var t = ensureToast();
    t._bjmIco.textContent = icon || '✓';
    t._bjmMsg.textContent = msg;
    t.classList.add('is-visible');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      t.classList.remove('is-visible');
      toastTimer = null;
    }, 2800);
  }

  // Dışarıdan güvenli çağrı: window.bjkMotionToast?.(mesaj)
  window.bjkMotionToast = function (msg, opts) {
    try { showToast(msg, opts && opts.icon); } catch (e) { /* yok say */ }
  };

  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      ta.style.left = '-1000px';
      ta.style.opacity = '0';
      (document.body || docEl).appendChild(ta);
      ta.select();
      var ok = !!(document.execCommand && document.execCommand('copy'));
      if (ta.parentNode) ta.parentNode.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }

  function handleCopyClick(el) {
    var txt = el.getAttribute('data-copy-text') || el.getAttribute('data-copy');
    if (!txt) return false;
    var done = function () { showToast('Panoya kopyalandı', '✓'); };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(done, function () { legacyCopy(txt); done(); });
        return true;
      }
    } catch (e) { /* eski yola düş */ }
    legacyCopy(txt);
    done();
    return true;
  }

  // Kullanıcı seçip kopyaladığında da (Ctrl+C / sağ tık) kibar bir bildirim
  document.addEventListener('copy', function () {
    showToast('Panoya kopyalandı', '✓');
  });

  /* =====================================================================
     2. Üst şerit kompaktlaşması + "↑ Yukarı Çık" düğmesi
     ===================================================================== */
  function enhanceBackTop() {
    var bt = byId('back-to-top');
    if (!bt || bt.getAttribute('data-bjm-enhanced') === '1') return;
    bt.setAttribute('data-bjm-enhanced', '1');
    bt.classList.add('bjm-backtop');
    if (!bt.querySelector('.bjm-btt-label')) {
      var span = document.createElement('span');
      span.className = 'bjm-btt-label';
      span.textContent = '↑ Yukarı Çık';
      bt.appendChild(span);
    }
    try {
      bt.setAttribute('aria-label', 'Yukarı Çık');
      bt.title = 'Yukarı Çık';
    } catch (e) { /* yok say */ }
  }

  function revealSafetyCheck() {
    if (!hasIO || prefersReduced()) return;
    var vh = window.innerHeight || docEl.clientHeight || 0;
    var pending = document.querySelectorAll('.bjm-reveal:not(.is-in)');
    for (var i = 0; i < pending.length; i++) {
      var r = pending[i].getBoundingClientRect();
      if (r.bottom > 0 && r.top < vh * 0.95) revealNow(pending[i]);
    }
  }

  function syncScrollUI() {
    var y = window.pageYOffset || docEl.scrollTop || (document.body ? document.body.scrollTop : 0) || 0;
    var mh = byId('masthead');
    if (mh) mh.classList.toggle('is-scrolled', y > 24);
    var bt = byId('back-to-top');
    if (bt) {
      var show = y > 450;
      bt.classList.toggle('is-visible', show);
      if (show && bt.hidden) bt.hidden = false;
    }
    revealSafetyCheck();
  }

  var scrollTicking = false;
  window.addEventListener('scroll', function () {
    if (scrollTicking) return;
    scrollTicking = true;
    RAF(function () {
      scrollTicking = false;
      syncScrollUI();
    });
  }, { passive: true });

  /* =====================================================================
     3. Kartlar için kademeli yumuşak beliriş (IntersectionObserver)
     ===================================================================== */
  var revealIO = null;
  if (hasIO) {
    revealIO = new window.IntersectionObserver(function (entries) {
      for (var i = 0; i < entries.length; i++) {
        var en = entries[i];
        if (!en.isIntersecting) continue;
        try { revealIO.unobserve(en.target); } catch (e) { /* yok say */ }
        revealNow(en.target);
      }
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.05 });
  }

  function revealNow(el) {
    if (!el || !el.classList || !el.classList.contains('bjm-reveal')) return;
    if (el.classList.contains('is-in')) return;
    el.classList.add('is-in');
    var cleaned = false;
    function done() {
      if (cleaned) return;
      cleaned = true;
      el.classList.remove('bjm-reveal');
      el.classList.remove('is-in');
      try { el.style.removeProperty('--bjm-i'); } catch (e) { /* yok say */ }
      el.removeEventListener('animationend', done);
    }
    el.addEventListener('animationend', done);
    // Güvenlik ağı: animasyon olayı gelmezse de öğe opak kalsın.
    setTimeout(done, 1600);
  }

  function scanReveals() {
    if (!hasIO || prefersReduced() || !revealIO) return;
    var cards = document.querySelectorAll('.card:not([data-bjm-rv])');
    if (!cards.length) return;
    var vh = window.innerHeight || docEl.clientHeight || 0;
    var parentCounts = new Map();
    for (var i = 0; i < cards.length; i++) {
      var el = cards[i];
      // Panel geçişiyle doğrudan gelen kartları panel animasyonu zaten taşır.
      if (el.parentElement && el.parentElement.id === 'view') {
        el.setAttribute('data-bjm-rv', 'skip');
        continue;
      }
      // Çekmece / modal içindekiler zaten görünür açılır; belirişe gerek yok.
      if (el.closest && el.closest('#drawer-root, #h2h-root, #team-h2h-root, #cmdk-root')) {
        el.setAttribute('data-bjm-rv', 'skip');
        continue;
      }
      var r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue; // gizli öğe — sonraki taramada ele alınır
      el.setAttribute('data-bjm-rv', '1');
      // Görünüm alanında zaten olanlara dokunma (asla opaklık 0'da kalmasınlar).
      if (r.top < vh + 4) continue;
      var parent = el.parentElement || viewElement;
      var idx = parentCounts.get(parent) || 0;
      parentCounts.set(parent, idx + 1);
      el.style.setProperty('--bjm-i', String(Math.min(idx, 5)));
      el.classList.add('bjm-reveal');
      revealIO.observe(el);
    }
  }

  /* =====================================================================
     4. KPI sayıları için tek seferlik sayma animasyonu
     ===================================================================== */
  var KPI_SELECTOR = '.cmd-mini-kpi b, .stat .v, .fresh-stats b, .pa-radar-ovr';
  var KPI_NUM_RE = /^(\s*)([+\-\u2212]?)(\s*)([€$₺£¥]?)(\d[\d.,]*)(\s*)((?:%|Mr|M|K|B|bn|m|k)?)(\s*)$/;

  function parseKpi(raw) {
    if (typeof raw !== 'string') return null;
    var text = raw.trim();
    if (!text) return null;
    var m = KPI_NUM_RE.exec(text);
    if (!m) return null;
    var prefix = m[1] + m[2] + m[3] + m[4];
    var numStr = m[5];
    var suffix = m[6] + m[7] + m[8];
    if (!/^(?:\d+|\d{1,3}(?:[.,]\d+)*)$/.test(numStr) && !/^\d[\d.,]*\d?$/.test(numStr)) return null;
    if (/[.,]{2}/.test(numStr)) return null;

    var lastComma = numStr.lastIndexOf(',');
    var lastDot = numStr.lastIndexOf('.');
    var decSep = null;
    if (lastComma >= 0 && lastDot >= 0) {
      decSep = lastComma > lastDot ? ',' : '.';
    } else if (lastComma >= 0) {
      decSep = ',';
    } else if (lastDot >= 0) {
      var after = numStr.length - lastDot - 1;
      var firstDot = numStr.indexOf('.');
      // "1.256" gibi tek nokta + 3 hane → binlik ayırıcı; aksi halde ondalık.
      decSep = (after === 3 && firstDot === lastDot) ? null : '.';
    }

    var intPart;
    var fracPart = '';
    if (decSep) {
      if (decSep === '.' && numStr.indexOf('.') !== lastDot) return null;
      if (decSep === ',' && numStr.indexOf(',') !== lastComma) return null;
      var di = numStr.lastIndexOf(decSep);
      intPart = numStr.slice(0, di).replace(/[.,]/g, '');
      fracPart = numStr.slice(di + 1);
    } else {
      intPart = numStr.replace(/[.,]/g, '');
    }
    if (!intPart) intPart = '0';
    var dec = fracPart.length;
    if (dec > 3) return null;
    var value = parseFloat(intPart + (dec ? '.' + fracPart : ''));
    if (!isFinite(value)) return null;

    var formatter;
    try {
      formatter = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    } catch (e) {
      formatter = { format: function (v) { return String(v).replace('.', ','); } };
    }
    return {
      raw: raw,
      prefix: prefix,
      suffix: suffix,
      value: value,
      dec: dec,
      fmt: function (v) { return formatter.format(v); }
    };
  }

  var kpiIO = null;
  if (hasIO) {
    kpiIO = new window.IntersectionObserver(function (entries) {
      for (var i = 0; i < entries.length; i++) {
        var en = entries[i];
        if (!en.isIntersecting) continue;
        try { kpiIO.unobserve(en.target); } catch (e) { /* yok say */ }
        startCountUp(en.target);
      }
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.35 });
  }

  function startCountUp(el) {
    if (!el || el.getAttribute('data-bjm-kpi') !== 'pending') return;
    el.setAttribute('data-bjm-kpi', 'done');
    if (prefersReduced()) return;
    var p = el._bjmKpi;
    if (!p) return;
    var node = el.firstChild;
    if (!node || node.nodeType !== 3) return;
    var orig = p.raw;
    if (node.nodeValue !== orig) return;

    var duration = 680;
    var startTs = null;
    var last = orig;

    var first = p.prefix + p.fmt(0) + p.suffix;
    last = first;
    node.nodeValue = first;

    function step(ts) {
      if (!el.isConnected) return;
      if (node.nodeValue !== last) return; // içerik dışarıdan değiştiyse karışma
      if (startTs === null) startTs = ts;
      var t = Math.min(1, (ts - startTs) / duration);
      if (t >= 1) {
        last = orig;
        node.nodeValue = orig; // son metin birebir orijinaliyle geri yazılır
        return;
      }
      var eased = 1 - Math.pow(1 - t, 3);
      last = p.prefix + p.fmt(p.value * eased) + p.suffix;
      node.nodeValue = last;
      RAF(step);
    }
    RAF(step);
  }

  function scanKpis() {
    if (!hasIO || prefersReduced() || !kpiIO) return;
    var list = document.querySelectorAll(KPI_SELECTOR);
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (el.hasAttribute('data-bjm-kpi')) continue;
      if (el.childNodes.length !== 1 || el.firstChild.nodeType !== 3) continue;
      var text = el.textContent;
      var p = parseKpi(text);
      if (!p) { el.setAttribute('data-bjm-kpi', 'skip'); continue; }
      if (p.dec === 0 && Math.abs(p.value) < 1) { el.setAttribute('data-bjm-kpi', 'skip'); continue; }
      el._bjmKpi = p;
      el.setAttribute('data-bjm-kpi', 'pending');
      kpiIO.observe(el);
    }
  }

  /* =====================================================================
     5. Panel giriş geçişi (sekme değişiminde #view içeriği yenilenir)
     ===================================================================== */
  var viewElement = byId('view');
  var panelTimer = null;

  function triggerPanelEnter() {
    if (!viewElement || prefersReduced()) return;
    viewElement.classList.remove('bjm-panel-enter');
    var kids = viewElement.children;
    for (var i = 0; i < kids.length; i++) {
      try { kids[i].style.setProperty('--bjm-i', String(Math.min(i, 8))); } catch (e) { /* yok say */ }
    }
    // Yeniden akış: aynı sınıfın art arda eklenmesinde animasyonun tazelenmesi için
    void viewElement.offsetWidth;
    viewElement.classList.add('bjm-panel-enter');
    if (panelTimer) clearTimeout(panelTimer);
    panelTimer = setTimeout(function () {
      panelTimer = null;
      if (viewElement) viewElement.classList.remove('bjm-panel-enter');
    }, 900);
  }

  /* =====================================================================
     6. Çekmece / modal açılış ve kapanış akışı
        (mevcut sınıf ve data-* seçicileri: #drawer-root, #h2h-root,
         #team-h2h-root, #cmdk-root)
     ===================================================================== */
  var ROOT_IDS = { 'drawer-root': 1, 'h2h-root': 1, 'team-h2h-root': 1, 'cmdk-root': 1 };
  var openTimers = {};
  var CLOSE_MS = 190;
  var replaying = false;

  function onRootShown(root) {
    if (prefersReduced()) return;
    root.classList.remove('bjm-closing');
    root.classList.add('bjm-opening');
    if (openTimers[root.id]) clearTimeout(openTimers[root.id]);
    openTimers[root.id] = setTimeout(function () {
      openTimers[root.id] = null;
      root.classList.remove('bjm-opening');
    }, 560);
  }

  function onRootHidden(root) {
    if (openTimers[root.id]) { clearTimeout(openTimers[root.id]); openTimers[root.id] = null; }
    root.classList.remove('bjm-opening');
    root.classList.remove('bjm-closing');
  }

  function findOpenCloseTarget(t) {
    var el, root;
    el = t.closest('[data-cmdk-close]');
    if (el && t.matches('[data-cmdk-close], .drawer-close')) {
      root = byId('cmdk-root');
      if (root && !root.hidden) return { root: root, target: el };
    }
    el = t.closest('[data-team-h2h-close]');
    if (el && t.matches('[data-team-h2h-close], .drawer-close')) {
      root = byId('team-h2h-root');
      if (root && !root.hidden) return { root: root, target: el };
    }
    el = t.closest('[data-h2h-close]');
    if (el && t.matches('[data-h2h-close], .drawer-close')) {
      root = byId('h2h-root');
      if (root && !root.hidden) return { root: root, target: el };
    }
    el = t.closest('[data-close-drawer]');
    if (el) {
      root = byId('drawer-root');
      if (root && !root.hidden) return { root: root, target: el };
    }
    return null;
  }

  function animateCloseAndReplay(root, done) {
    if (openTimers[root.id]) { clearTimeout(openTimers[root.id]); openTimers[root.id] = null; }
    root.classList.remove('bjm-opening');
    root.classList.add('bjm-closing');
    setTimeout(function () {
      root.classList.remove('bjm-closing');
      try { done(); } catch (e) { /* yok say */ }
    }, CLOSE_MS);
  }

  function replayClick(el) {
    if (!el) return;
    replaying = true;
    try { el.click(); } catch (e) { /* yok say */ }
    replaying = false;
  }

  function replayEscape() {
    replaying = true;
    try {
      var ev = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true });
      var target = document.activeElement || document.body || document;
      target.dispatchEvent(ev);
    } catch (e) { /* yok say */ }
    replaying = false;
  }

  /* =====================================================================
     7. Yakalama (capture) tıklama dinleyicisi:
        - "↑ Yukarı Çık" odağı dostu yumuşak kaydırma
        - CSV indirme / panoya kopyalama bildirimleri
        - Çekmece & modal kapanış animasyonu (tekrar tıklama ile devam)
     ===================================================================== */
  document.addEventListener('click', function (e) {
    if (replaying) return;
    var t = e.target;
    if (!t || !t.closest) return;

    // 7a. Yukarı çık
    var btHit = t.closest('#back-to-top');
    if (btHit) {
      e.preventDefault();
      e.stopImmediatePropagation();
      var reduce = prefersReduced();
      try {
        window.scrollTo({ top: 0, left: 0, behavior: reduce ? 'auto' : 'smooth' });
      } catch (err) {
        window.scrollTo(0, 0);
      }
      var focusTarget = document.querySelector('#tabs .tab.active') || byId('masthead');
      var moveFocus = function () {
        if (!focusTarget || !focusTarget.focus) return;
        try { focusTarget.focus({ preventScroll: true }); }
        catch (e2) { try { focusTarget.focus(); } catch (e3) { /* yok say */ } }
      };
      if (reduce) moveFocus();
      else setTimeout(moveFocus, 420);
      return;
    }

    // 7b. CSV dışa aktarma bildirimi (app.js kendi indirmesini yapar)
    var expHit = t.closest('[data-hm-export]');
    if (expHit) {
      var sp = expHit.getAttribute('data-hm-export');
      showToast(sp === 'basketbol' ? 'Basketbol puan matrisi CSV olarak indiriliyor' : 'Futbol puan matrisi CSV olarak indiriliyor', '⬇');
    } else {
      var dlHit = t.closest('a[download]');
      if (dlHit && dlHit.isConnected) {
        var dlName = dlHit.getAttribute('download') || '';
        var isCsv = /\.csv$/i.test(dlName);
        showToast(dlName ? ((isCsv ? 'CSV indiriliyor: ' : 'Dosya indiriliyor: ') + dlName) : (isCsv ? 'CSV indiriliyor' : 'Dosya indiriliyor'), '⬇');
      }
    }

    // 7c. Panoya kopyalama düğmeleri ([data-copy] / [data-copy-text])
    var copyHit = t.closest('[data-copy], [data-copy-text]');
    if (copyHit) {
      if (handleCopyClick(copyHit)) { e.preventDefault(); }
    }

    // 7d. Çekmece / modal kapanışı — kapanış animasyonundan sonra tıklama tekrar oynatılır
    if (prefersReduced()) return;
    var hit = findOpenCloseTarget(t);
    if (!hit) return;
    if (hit.root.classList.contains('bjm-closing')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    var targetEl = hit.target;
    animateCloseAndReplay(hit.root, function () { replayClick(targetEl); });
  }, true);

  // Escape ile kapanışta da aynı yumuşak akış
  document.addEventListener('keydown', function (e) {
    if (replaying || prefersReduced()) return;
    if (e.key !== 'Escape' && e.key !== 'Esc') return;
    var ids = ['cmdk-root', 'team-h2h-root', 'h2h-root', 'drawer-root'];
    for (var i = 0; i < ids.length; i++) {
      var root = byId(ids[i]);
      if (root && !root.hidden && !root.classList.contains('bjm-closing')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        animateCloseAndReplay(root, replayEscape);
        return;
      }
    }
  }, true);

  /* =====================================================================
     8. DOM değişim gözlemcisi (rAF ile kısıtlı/toplu)
        Dinamik render edilen sekmeler, çekmeceler, yeni kartlar
        ve KPI'lar da hareket katmanından payını alır.
     ===================================================================== */
  var scanScheduled = false;

  function scheduleScan() {
    if (scanScheduled) return;
    scanScheduled = true;
    RAF(function () {
      scanScheduled = false;
      scanReveals();
      scanKpis();
    });
  }

  function onMutations(muts) {
    var viewChanged = false;
    for (var i = 0; i < muts.length; i++) {
      var m = muts[i];
      if (m.type === 'attributes') {
        if (m.attributeName === 'hidden') {
          var el = m.target;
          if (el && el.id && ROOT_IDS[el.id]) {
            if (!el.hidden) onRootShown(el);
            else onRootHidden(el);
          }
        }
        continue;
      }
      if (m.type === 'childList') {
        var tgt = m.target;
        if (tgt && tgt.id === 'view' && m.addedNodes && m.addedNodes.length) viewChanged = true;
      }
    }
    if (viewChanged) triggerPanelEnter();
    scheduleScan();
  }

  /* =====================================================================
     9. Başlatma
     ===================================================================== */
  function init() {
    enhanceBackTop();
    syncScrollUI();
    if (hasMO) {
      try {
        var mo = new MutationObserver(onMutations);
        mo.observe(document.body || docEl, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['hidden']
        });
      } catch (e) { /* yok say */ }
    }
    // <details> açılışlarında yeni görünür olan kartlar için
    document.addEventListener('toggle', function () { scheduleScan(); }, true);
    window.addEventListener('resize', function () { scheduleScan(); }, { passive: true });
    // İlk tarama (önceden basılmış içerik varsa)
    scheduleScan();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
