# BJK Spor · Beşiktaş Futbol & Basketbol Analitiği

[![Daily Sync](https://github.com/yilmazibrahimtr/bjk-spor/actions/workflows/daily-sync.yml/badge.svg)](https://github.com/yilmazibrahimtr/bjk-spor/actions/workflows/daily-sync.yml)
[![PR Check](https://github.com/yilmazibrahimtr/bjk-spor/actions/workflows/pr-check.yml/badge.svg)](https://github.com/yilmazibrahimtr/bjk-spor/actions/workflows/pr-check.yml)

**Canlı site:** [https://yilmazibrahimtr.github.io/bjk-spor/](https://yilmazibrahimtr.github.io/bjk-spor/)

Beşiktaş'ın futbol ve basketbol sezon verilerini, ileri istatistiklerini ve canlı fikstürlerini tek bir statik GitHub Pages panosunda birleştiren bağımsız, halka açık spor analitiği uygulaması. Tasarım **TAMGA Obsidyen–Altın–Turkuaz** paletini kullanır (`#0D0E10` zemin, `#17191D` yüzey, `#EAE4D7` metin, `#C4A459` altın, `#267B7B` turkuaz, `#C85A4A` mağlubiyet/hata, `#D9BA6A` vurgu). Dış ağır CDN/kütüphane yoktur; tüm grafikler saf HTML/CSS/JS ve satır içi SVG ile çizilir.

## Modül Haritası

| Modül | Öne Çıkan Özellikler |
|---|---|
| **Anasayfa (Komuta Merkezi)** | Maç Günü hero kartı, canlı geri sayım, kilit metrikler, son 5 maç formu, otomatik içgörüler şeridi, etkileşimli sezon trend grafiği, puan durumları ve **Kazanma Korelasyonu** paneli |
| **Futbol & Basketbol Matrisleri** | Maç maç oyuncu performans ısı haritası (sıralama, pozisyon/organizasyon filtresi, CSV dışa aktarma); basketbol oyuncu adları `docs/player-names.js` ile tekilleştirilmiş **Adı Soyadı** biçiminde |
| **39 Futbol Maç-İçi Metriği** | Matris metrik seçicisi, maç merkezi kutu skoru ve oyuncu künyesinde pas %, uzun pas %, orta %, zemin/hava ikili mücadele, müdahale, pas arası, top kazanma, xG/xA, koşu mesafesi, hız ve kaleci kurtarış metrikleri |
| **EuroLeague v3 İleri Metrikler** | `eFG%`, `TS%`, `OR%`, `DR%`, `REB%`, `AST/TO`, `AST%`, `TO%` takım ve oyuncu verileri; lig bazlı ev/deplasman ve son 5 form (`splits`) tabloları |
| **Maç Merkezi** | Maça tıklanınca açılan çekmecede skor özeti, takım karşılaştırması, sıralanabilir oyuncu kutu skorları ve maç içi detaylar |
| **BJK vs. Rakip & Oyuncu Kıyaslama** | Takım H2H çekmecesi ve ikili oyuncu karşılaştırma (Toplam / Maç Başı / 90 dk–40 dk normalizasyon + ikili overlay SVG radar) |
| **Pro Analiz · Radar · Brifing** | `docs/pro-analiz.js` + `docs/pro-analiz.css`: Per-90 / Per-40 normalizasyonu (sıfıra bölme güvenli), 6 eksen takım yüzdeliği **SVG Yetenek Radarı**, eşik bazlı kazanma korelasyonu ve rakip gücü kırılımı, yazdırılabilir **Maç Öncesi Tek Ekran Brifingi** |
| **PWA & Hızlı Arama** | `docs/manifest.json` + `docs/sw.js` ile çevrimdışı mod ve kurulabilir uygulama desteği; `Ctrl+K` / `/` hızlı komut ve arama paleti |

## Dosya Yapısı

- `docs/index.html`, `docs/styles.css`, `docs/app.js` — ana arayüz ve durum yönetimi
- `docs/player-names.js` — ortak basketbol oyuncu adı normalleştirme ve tekilleştirme
- `docs/pro-analiz.js`, `docs/pro-analiz.css` — Per-90/40, SVG radar, korelasyon ve maç öncesi brifing motoru
- `docs/manifest.json`, `docs/sw.js`, `docs/img/` — PWA yapılandırması ve yerel görsel/arma/logo varlıkları
- `docs/data/*.json` — günlük üretilen halka açık sezon, lig, API ve widget verileri
- `docs/data/arsiv/` — tek seferlik statik geçmiş arşivi (EuroLeague E2000–E2026, ESPN futbol 4 lig + Beşiktaş maç özetleri); manifest: `docs/data/arsiv/index.json`. Günlük cron bu klasöre dokunmaz.
- `scripts/update.js`, `scripts/excel.js`, `scripts/free.js`, `scripts/leagues.js`, `scripts/bsl-sync.mjs` — veri toplama ve dönüştürme betikleri
- `scripts/arsiv-olustur.mjs` — arşiv üreticisi (yalnız elle, tek seferlik; ham önbellekten `docs/data/arsiv/` yazar)
- `scripts/verify-data.mjs`, `scripts/verify-ui.mjs`, `scripts/pro-analiz.test.mjs` — otomatik veri, UI ve birim doğrulama araçları

## Statik Arşiv (`docs/data/arsiv/`)

Canlı günlük veriden ayrı, **tek seferlik** üretilmiş kompakt geçmiş arşividir (~16 MB, 220 dosya). Günlük cron (`scripts/update.js` / `daily-sync.yml`) bu klasörü okumaz ve yazmaz; canlı sezon verisi `docs/data/*.json` dosyalarında kalır.

- **EuroLeague:** `euroleague/fixtures/E2000…E2026.json` (7.065 maç + çeyrek skorları), `euroleague/stats/E2000…E2026.json` (v3 PerGame oyuncu/takım, gelişmiş metrikler), `euroleague/boxscores/E2012.json` ve `E2026.json` (Beşiktaş'ın EuroLeague sezonları; E2026 devam eden sezonun anlık görüntüsü).
- **Futbol (ESPN):** `futbol/fixtures/{lig}/{sezon}.json` + `futbol/standings/{lig}/{sezon}.json` — `tur.1` 2006–2026, `uefa.champions` 2001–2026, `uefa.europa` 2009–2026, `uefa.europa.conf` 2021–2026.
- **Beşiktaş maç özetleri:** `futbol/bjk/2006…2026.json` (928 maç, kompakt-lite: skor, diziliş, önemli olaylar, goller/kartlar, varsa takım istatistikleri).
- **Bilinen boşluklar:** `tur.cup` ESPN'de yoktur (Türkiye Kupası TFF'den ayrı gelir); eski `uefa.uefa` (UEFA Kupası) 4 lig kapsamı dışındadır; `tur.1` 2019–2023 (ve 2006–2015) maç özetlerinde kutu istatistiği yoktur; EuroLeague'de oyuncu `+/-` yalnız E2012+ doludur. Ayrıntılı liste `docs/data/arsiv/index.json` içindeki `gaps` alanındadır.

Yeniden üretmek için (ham önbellek depo dışındadır, ~0,55 sn aralıklı kibarlıkla tek tek indirilmiş JSON'lar):

```bash
node scripts/arsiv-olustur.mjs --raw /yol/ham-onbellek
```

## Otomasyon & GitHub Actions

- **`daily-sync.yml`** (`0 22 * * *` / her gün **07:00 KST** + elle `workflow_dispatch`): Salt-okunur Google Drive Excel tabloları ile ücretsiz ESPN ve EuroLeague açık API verilerini günceller, `scripts/verify-data.mjs` ile doğrular ve hata durumunda değişiklikleri geri alır.
- **`pr-check.yml`** (Pull Request): Kod sözdizimi ve veri bütünlüğü kontrollerini otomatik çalıştırır.

## Yerel Doğrulama ve Test Komutları

```bash
# Pro Analiz birim ve gerçek veri testleri (sıfır dış paket)
node --test scripts/pro-analiz.test.mjs

# UI, tekrar eden id, kırık yerel dosya, CDN sızıntısı ve erişilebilirlik kontrolü
node scripts/verify-ui.mjs

# 8 JSON veri dosyası, görsel referansları ve gizlilik taraması
node scripts/verify-data.mjs

# Yerel önizleme (http://localhost:8765)
cd docs && python3 -m http.server 8765
```

Verileri yeniden üretmek için:

```bash
npm install --no-save --no-package-lock jszip@3.10.1 sharp@0.33.5
node scripts/update.js
```

## Gizlilik ve Kaynak Notu

Bu depo yalnızca halka açık spor verisi (maçlar, puan durumları, oyuncu istatistikleri, kulüp bilgileri ve armalar) içerir; kişisel veri veya kimlik bilgisi barındırmaz. Kaynaklar: salt-okunur Google Drive Excel tabloları, ESPN ve EuroLeague açık servisleri. Yazı tipi: Manrope (SIL Open Font License — `docs/fonts/manrope-OFL.txt`).
