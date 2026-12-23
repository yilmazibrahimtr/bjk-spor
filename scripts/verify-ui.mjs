// BJK Spor — Hızlı UI, yerel varlık ve erişilebilirlik doğrulama betiği (PR #11)
// Sıfır dış paket: yalnızca Node yerleşik fs/path.
// Çalıştırma: node scripts/verify-ui.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DOCS = path.join(ROOT, 'docs');

const errors = [];
const warnings = [];
const err = (m) => errors.push(m);
const warn = (m) => warnings.push(m);

const htmlPath = path.join(DOCS, 'index.html');
if (!fs.existsSync(htmlPath)) {
  console.error('HATA: docs/index.html bulunamadı');
  process.exit(1);
}
const html = fs.readFileSync(htmlPath, 'utf8');

// 1. Temel HTML & erişilebilirlik kontrolleri
if (!/<html\b[^>]*\blang=["'][a-z-]+["']/i.test(html)) err('index.html: <html> lang niteliği eksik');
if (!/<meta\b[^>]*\bname=["']viewport["']/i.test(html)) err('index.html: viewport meta etiketi eksik');
if (!/<title\b[^>]*>.+<\/title>/i.test(html)) err('index.html: <title> eksik veya boş');

// 2. Tekrar eden HTML id kontrolü
const idCounts = new Map();
for (const m of html.matchAll(/\bid=["']([^"']+)["']/gi)) {
  const id = m[1];
  idCounts.set(id, (idCounts.get(id) || 0) + 1);
}
for (const [id, count] of idCounts.entries()) {
  if (count > 1) err(`index.html: tekrar eden id="${id}" (${count} kez)`);
}

// 3. Yerel src / href yolu doğrulaması + dış CDN sızıntısı kontrolü
const CDN_RE = /^https?:\/\/(cdn\.|unpkg\.com|cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|ajax\.googleapis\.com|fonts\.googleapis\.com|fonts\.gstatic\.com|code\.jquery\.com|stackpath\.bootstrapcdn\.com)/i;
const checkAsset = (fileLabel, rawUrl, baseDir = DOCS) => {
  const url = String(rawUrl || '').trim();
  if (!url || url.startsWith('#') || url.startsWith('data:') || url.startsWith('mailto:') || url.startsWith('javascript:')) return;
  if (/^https?:\/\//i.test(url)) {
    if (CDN_RE.test(url)) err(`${fileLabel}: ağır dış CDN referansı tespit edildi → ${url}`);
    return;
  }
  const clean = url.split('?')[0].split('#')[0];
  if (!clean || clean.includes('${')) return;
  const full = clean.startsWith('/')
    ? path.join(DOCS, clean.slice(1))
    : path.resolve(baseDir, clean);
  if (!fs.existsSync(full)) err(`${fileLabel}: kırık yerel dosya referansı → ${clean}`);
};

for (const m of html.matchAll(/\b(?:src|href)=["']([^"']+)["']/gi)) {
  checkAsset('docs/index.html', m[1]);
}

// 4. <img> alt niteliği ve boş <button> kontrolü (index.html)
for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
  if (!/\balt\s*=/i.test(m[0])) err(`index.html: alt niteliği eksik <img> → ${m[0].slice(0, 80)}`);
}
for (const m of html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/gi)) {
  const attrs = m[1] || '';
  const body = m[2] || '';
  const innerText = body.replace(/<[^>]+>/g, '').trim();
  const hasAriaLabel = /\baria-label\s*=\s*["'][^"']+["']/i.test(attrs);
  const hasAriaLabelledBy = /\baria-labelledby\s*=\s*["'][^"']+["']/i.test(attrs);
  const hasAltImg = /<img\b[^>]*\balt\s*=\s*["'][^"']+["']/i.test(body);
  const hasAriaSvg = /<svg\b[^>]*\baria-label\s*=\s*["'][^"']+["']/i.test(body);
  if (!innerText && !hasAriaLabel && !hasAriaLabelledBy && !hasAltImg && !hasAriaSvg) {
    err(`index.html: erişilebilir adı olmayan <button> (metin, aria-label, aria-labelledby, alt'lı <img> veya aria-label'lı <svg> gerekli)`);
  }
}

// 5. docs/*.css ve docs/*.js dosyalarını tara (ağır CDN sızıntısı & kırık yerel url()/img/)
const cssFiles = fs.readdirSync(DOCS).filter(f => f.endsWith('.css')).sort();
const jsFiles = fs.readdirSync(DOCS).filter(f => f.endsWith('.js')).sort();

for (const f of cssFiles) {
  const cssFilePath = path.join(DOCS, f);
  const cssDir = path.dirname(cssFilePath);
  const txt = fs.readFileSync(cssFilePath, 'utf8');
  for (const m of txt.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)) {
    checkAsset(`docs/${f}`, m[1], cssDir);
  }
  for (const m of txt.matchAll(/@import\s+(?:url\()?["']?([^"')]+)["']?\)?/gi)) {
    checkAsset(`docs/${f}`, m[1], cssDir);
  }
}

let jsImgChecked = 0;
for (const f of jsFiles) {
  const txt = fs.readFileSync(path.join(DOCS, f), 'utf8');
  for (const m of txt.matchAll(/https?:\/\/(?:cdn\.|unpkg\.com|cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|ajax\.googleapis\.com|fonts\.googleapis\.com|fonts\.gstatic\.com|code\.jquery\.com|stackpath\.bootstrapcdn\.com)[^\s"'`)]*/gi)) {
    err(`docs/${f}: ağır dış CDN referansı tespit edildi → ${m[0]}`);
  }
  // Yalnızca sabit yerel görsel yollarını (template ${...} içermeyen) doğrula
  for (const m of txt.matchAll(/["'](img\/[a-zA-Z0-9._/-]+\.(?:png|webp|svg|jpg|jpeg))["']/g)) {
    jsImgChecked++;
    const full = path.join(DOCS, m[1]);
    if (!fs.existsSync(full)) err(`docs/${f}: kırık yerel görsel yolu → ${m[1]}`);
  }
}

// 6. manifest.json ikonları varsa mevcut olmalı
const manifestPath = path.join(DOCS, 'manifest.json');
if (fs.existsSync(manifestPath)) {
  try {
    const mf = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    for (const ic of mf.icons || []) {
      if (ic && ic.src) checkAsset('docs/manifest.json', ic.src);
    }
  } catch (e) {
    err(`docs/manifest.json: geçersiz JSON (${e.message})`);
  }
}

console.log(
  `UI doğrulama özeti: HTML id: ${idCounts.size} (benzersiz) · CSS: ${cssFiles.length} · JS: ${jsFiles.length} · sabit JS görsel: ${jsImgChecked} · uyarı: ${warnings.length} · hata: ${errors.length}`
);
for (const w of warnings) console.warn('UYARI:', w);
if (errors.length) {
  for (const e of errors) console.error('HATA:', e);
  process.exit(1);
}
console.log('UI doğrulama OK — 0 hata.');
