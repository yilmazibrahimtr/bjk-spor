// ESPN lig adı sınıflandırması (trLeague) ve tur.cup yanlış eşlemesi regresyon testleri.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const FREE = createRequire(import.meta.url)('./free.js');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// espnEvent'in beklediği en küçük ESPN fikstür olayı.
const espnOlay = (leagueName, slug) => ({
  id: '999001', date: '2026-10-06T19:00Z',
  season: { year: 2026, slug: '2026-27' },
  league: { name: leagueName, slug },
  competitions: [{
    date: '2026-10-06T19:00Z',
    status: { type: { completed: true, state: 'post', description: 'Full Time' } },
    venue: { fullName: 'Test Stadı' },
    competitors: [
      { homeAway: 'home', score: '2', team: { id: '359', displayName: 'Crystal Palace', abbreviation: 'CRY' } },
      { homeAway: 'away', score: '1', team: { id: '371', displayName: 'Middlesbrough', abbreviation: 'MID' } },
    ],
  }],
});

test('trLeague: Türkiye Kupası yalnızca açık Türkçe kupa adlarıyla eşleşir', () => {
  for (const ad of ['Turkish Cup', 'Ziraat Türkiye Kupası', 'Ziraat Turkish Cup', 'Türkiye Kupası', 'ziraat', 'Ziraat', 'tur.cup', 'TUR.CUP']) {
    assert.equal(FREE.trLeague(ad), 'Türkiye Kupası', ad);
  }
});

test('trLeague: yabancı ulusal kupalar Türkiye Kupası sayılmaz; adları korunur', () => {
  for (const ad of ['EFL Cup', 'Carabao Cup', 'Scottish League Cup', 'DFB-Pokal', 'FA Cup', 'Scottish Cup', 'Copa del Rey', 'Coupe de France', 'Coppa Italia']) {
    assert.notEqual(FREE.trLeague(ad), 'Türkiye Kupası', ad);
    assert.equal(FREE.trLeague(ad), ad, ad);
  }
});

test('trLeague: UEFA kupaları (UEFA Cup ayrı, Avrupa Ligi ve Şampiyonlar Ligi doğru)', () => {
  assert.equal(FREE.trLeague('UEFA Cup'), 'UEFA Kupası');
  assert.equal(FREE.trLeague('uefa.uefa'), 'UEFA Kupası');
  assert.notEqual(FREE.trLeague('UEFA Cup'), 'Türkiye Kupası');
  assert.equal(FREE.trLeague('UEFA Europa League'), 'UEFA Avrupa Ligi');
  assert.equal(FREE.trLeague('UEFA Europa Conference League'), 'UEFA Konferans Ligi');
  assert.equal(FREE.trLeague('UEFA Champions League'), 'UEFA Şampiyonlar Ligi');
  assert.equal(FREE.trLeague('Turkish Super Lig'), 'Süper Lig');
});

test('espnEvent: İngiliz Lig Kupası maçı tur.cup veya Türkiye Kupası olarak etiketlenmez', () => {
  const f = FREE.espnEvent(espnOlay('EFL Cup', 'eng.league_cup'));
  assert.equal(f.league.name, 'EFL Cup');
  assert.notEqual(f.league.name, 'Türkiye Kupası');
  assert.notEqual(f.league.id, 'tur.cup');
  assert.equal(f.home.name, 'Crystal Palace');
  assert.equal(f.status, 'FT');
  assert.equal(f.hs, 2); assert.equal(f.as, 1);
});

test('espnEvent: Turkish Cup olayı Türkiye Kupası etiketiyle kalır', () => {
  const f = FREE.espnEvent(espnOlay('Turkish Cup', 'tur.cup'));
  assert.equal(f.league.name, 'Türkiye Kupası');
});

test('espnEvent: eski UEFA Kupası (uefa.uefa) UEFA Kupası etiketiyle ayrılır', () => {
  const f = FREE.espnEvent(espnOlay('UEFA Cup', 'uefa.uefa'));
  assert.equal(f.league.name, 'UEFA Kupası');
  assert.notEqual(f.league.name, 'Türkiye Kupası');
});

test('api-futbol.json: normalize edilmiş veride tur.cup kirliliği yok', () => {
  const p = path.join(ROOT, 'docs', 'data', 'api-futbol.json');
  if (!existsSync(p)) return; // veri dosyası yoksa (ör. temiz klon) yalnız sınıflandırma testleri çalışır
  const j = JSON.parse(readFileSync(p, 'utf8'));
  const all = [...(j.teamFixtures || []), ...((j.leagues || []).flatMap(l => l.fixtures || []))];
  assert.ok(all.length > 0, 'api-futbol.json boş olmamalı');
  const kotu = all.filter(f => f.league && (f.league.id === 'tur.cup' || FREE.trLeague(f.league.name) === 'Türkiye Kupası'));
  assert.deepEqual(kotu.slice(0, 5).map(f => [f.date, f.home && f.home.name, f.away && f.away.name, f.league && f.league.name]), []);
  // Lig adları yeniden sınıflandırıldığında da hiçbiri Türkiye Kupası'na düşmemeli
  const adlar = [...new Set(all.map(f => f.league && f.league.name).filter(Boolean))];
  for (const ad of adlar) assert.notEqual(FREE.trLeague(ad), 'Türkiye Kupası', ad);
  // UEFA Kupası (uefa.uefa) geçerse etiketi düzgün olmalı
  for (const f of all.filter(x => x.league && x.league.id === 'uefa.uefa')) assert.equal(f.league.name, 'UEFA Kupası');
});

test('arsiv: index.json dosya listesi ve boyutları gerçek dosyalarla tutarlı; günlük cron arşive dokunmaz', () => {
  const dir = path.join(ROOT, 'docs', 'data', 'arsiv');
  const idxYolu = path.join(dir, 'index.json');
  if (!existsSync(idxYolu)) return; // arşiv henüz yoksa atla
  const idx = JSON.parse(readFileSync(idxYolu, 'utf8'));
  assert.equal(idx.totals.files, idx.files.length + 1);
  let toplam = 0;
  for (const f of idx.files) {
    const p = path.join(dir, f.file);
    assert.ok(existsSync(p), `eksik arşiv dosyası: ${f.file}`);
    assert.equal(readFileSync(p).length, f.bytes, `boyut uyuşmuyor: ${f.file}`);
    toplam += f.bytes;
  }
  assert.equal(toplam, idx.totals.bytes, 'dosya boyutları toplamı totals.bytes ile uyuşmuyor');
  assert.ok(toplam < 40 * 1024 * 1024, 'arşiv hedeflenen 15-25 MB bandını aşmamalı');
  // tur.cup arşivde olmamalı (ESPN'de yok)
  assert.equal(idx.files.some(f => /tur\.cup/.test(f.file)), false);
  // günlük güncelleme betiği arşiv klasörüne yazmamalı / okumamalı
  const upd = readFileSync(path.join(ROOT, 'scripts', 'update.js'), 'utf8');
  assert.equal(/arsiv/i.test(upd), false, 'scripts/update.js arşive referans etmemeli');
});
