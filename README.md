# BJK Spor · Beşiktaş Futbol & Basketbol Panosu

Beşiktaş'ın futbol ve basketbol sezon verilerini tek bir GitHub Pages sitesinde gösteren bağımsız, halka açık spor panosu. Tasarım **TAMGA Obsidyen–Altın–Turkuaz** paletini kullanır (`#0D0E10` zemin, `#17191D` yüzey, `#EAE4D7` metin, `#C4A459` altın, `#267B7B` turkuaz, `#C85A4A` hata/mağlubiyet, `#D9BA6A` vurgu).

## Bölümler

| Sekme | İçerik |
|---|---|
| **Genel Bakış** | Widget özeti: futbol & basketbol için sıradaki/son maçlar, puan durumu (ilk 5 + Beşiktaş), sezon liderleri, son senkronizasyon durumu ve varsa veri uyarıları |
| **Futbol** | 2026–27 fikstür ve sonuçlar (Süper Lig / Avrupa filtresi, maça dokununca gol ve maç puanı ayrıntısı), kadro istatistikleri, puan durumu, sezon liderleri |
| **Basketbol** | 2026–27 fikstür ve sonuçlar (EuroLeague / BSL filtresi, kutu skoru ayrıntısı), yaklaşan maçlar, kadro ortalamaları, puan durumu, sezon liderleri |
| **Futbol Ligleri** | Süper Lig & UEFA Avrupa Ligi: puan durumu, xG–gerçek gol saçılım grafiği, 48 metrikli takım karşılaştırması (toplam / maç başı), 24 kategorili oyuncu liderleri, arama, kulüp künyesi + tam kadro çekmecesi |
| **Basketbol Ligleri** | EuroLeague & Basketbol Süper Ligi: puan durumu, takım metrik karşılaştırması, oyuncu liderleri + şut ustaları, tüm oyuncular tablosu (arama/sıralama), kulüp künyesi + kadro + oyuncu istatistikleri çekmecesi |
| **Canlı & API** | ESPN futbol (1.256 oyuncu, 51 takım fikstürü) ve EuroLeague basketbol (235 oyuncu, 38 fikstür, 20 takım istatistiği) açık verileri; arama/sıralama, veri tazeliği ve elle **Canlı Yenile** düğmesi |

### v2.0 görsel ve içerik yükseltmesi

- **Genel Bakış:** iki branş için premium skorboard kartları, canlı geri sayım (maç başlamasına kalan gün/saat/dakika/saniye), galibiyet oranı donut grafiği, son 5 maç form rozetleri, kategorili sezon liderleri.
- **Saf SVG grafikler (dış kütüphane/CDN yok):** futbol kümülatif puan & gol farkı trendi (28 maç; üzerine gelince rakip/skor okunur), basketbol atılan–yenilen sayı çizgileri + fark çubukları (30 maç), lig saçılım grafiği (xG–Gol vb.), şut dağılım barları (2S%, 3S%, SA%).
- **Tembel yüklenen maç detayları:** futbol maçlarında tam oyuncu kutu skoru + takım istatistik karşılaştırması; basketbolda Beşiktaş oyuncu kutu skoru, şut dağılımı ve liderler.
- **Kadro ekonomisi:** futbol kadrosunda bonservis, piyasa değeri, yıllık maaş, sözleşme, önceki takım ve yaş; oyuncu satırına dokununca detay çekmecesi.
- **Basketbol oyuncu profilleri:** maç başına/toplam geçişi, kariyer tablosu, maç maç kayıt ve şut barları.
- **Basketbol oyuncu adları:** `docs/player-names.js` ortak modülü tüm basketbol adlarını **Adı Soyadı** biçimine getirir ve sıra/yazım farkıyla oluşan kopya satırları (ör. `Crawford Jordon` + `Jordan Crawford`) ağırlıklı ortalamayla birleştirir. Aynı modülü `scripts/leagues.js` ve `scripts/update.js` günlük senkronizasyonda da kullanır (`api-basketbol.json` için `LAST, FIRST` → `First Last`). Böylece futbol dışındaki tüm basketbol tabloları, liderler, çekmeceler ve API listeleri tek biçimde ve tekilleşmiş kalır.

Sayfa iki küçük betikle çalışır: `docs/player-names.js` (ortak ad normalleştirme) ve `docs/app.js` (arayüz); stiller `docs/styles.css` içindedir. Veriler yalnızca göreli `./data/*.json` yollarından okunur. Böylece GitHub Pages'te ve yerel bir statik sunucuda aynı şekilde çalışır; dal ayrımı yoktur.

## Veri akışı

```
Google Drive Excel (salt-okunur bağlantı)
  ├─ futbol-2026-27.xlsx ──► docs/data/futbol-2026-27.json
  ├─ basketbol-2026-27.xlsx ─► docs/data/basketbol-2026-27.json
  ├─ süper lig istatistik ──► lig-futbol.json → sl
  ├─ avrupa l. istatistik ──► lig-futbol.json → uel
  ├─ euroleague istatistik ─► lig-basketbol.json → el
  └─ BSL istatistik ────────► lig-basketbol.json → bsl

Canlı açık API'ler (3–6 saatte bir tazelenir)
  ├─ ESPN (Beşiktaş fikstürü, rakip fikstürleri, lig fikstürleri, oyuncu istatistikleri) ─► api-futbol.json
  └─ EuroLeague (maçlar, oyuncu ve takım istatistikleri) ──────────────────────────────► api-basketbol.json

widget.json ← sezon + API özeti (son 8 maç, sıradaki 4 maç, puan tabloları, liderler, armalar)
index.json  ← sezon sayıları, kaynak durumları (status), hatalar, API kontrol zamanları
```

- Kaynak kimlikleri `sources.json` içindedir (yalnızca bağlantıya sahip herkesin okuyabildiği Drive Excel dosyaları; buradan hiçbir dosya değiştirilmez).
- `kaynak/futbol-mac-detaylari.json`: Excel'de ayrıntı sayfası olmayan birkaç maç için elle eklenmiş maç raporu (FotMob). Mevcut ayrıntı varsa üzerine yazılmaz.
- Armalar ve oyuncu fotoğrafları `docs/img/` altında yerel dosyalar olarak tutulur (`img/<hash>-96.png`, `img/<hash>-160.png`, `img/oyuncu/*.webp`); JSON'lar bunlara göreli yol ile işaret eder.

## Günlük güncelleme (`daily-sync.yml`)

- Zamanlama: **her gün 07:00 KST** (`cron: '0 22 * * *'`) + elle `workflow_dispatch`.
- Yetki: `contents: write`. Node 22, `jszip` ve `sharp` kurulur, `node scripts/update.js` çalışır, ardından `node scripts/verify-data.mjs` doğrulama yapar.
- **Üzerine yazmama koruması:**
  - Sezon Excel'i okunamazsa, branş/sezon beklenenden farklıysa veya maç sayısı önceki sağlam veriye göre %20'den fazla düşerse yeni veri yazılmaz; önceki dosya korunur ve hata `index.json`'a işlenir.
  - Lig dosyası boş okunursa veya satır sayısı %40'tan fazla düşerse önceki veri korunur.
  - ESPN/EuroLeague hata verirse veya fikstür sayısı yarıdan aza düşerse önceki `api-*.json` korunur (`error` notu düşülür).
  - Doğrulama (`verify-data.mjs`) başarısız olursa workflow `docs/data` ve `docs/img` değişikliklerini geri alır, kırmızıyla bitir ve hiçbir şey commit edilmez.
- Her kaynağın son durumu (`updated`, `unchanged`, `kept-previous`, `error-kept-previous`, `error`) `docs/data/index.json` içindeki `sources`, `leagues` ve `api` alanlarında tutulur; sitedeki "Veri Durumu" kartı bunu gösterir.

### BSL yaklaşan maçlar ve puan durumu

- **API-Sports (`scripts/bsl-sync.mjs`):** `API_SPORTS_KEY` tanımlıysa günlük akış (`scripts/update.js`) içinden otomatik çalışır (2–3 istek; `BSL_LEAGUE_ID` ile 2). Türkiye BSL ligini bulur, tüm fikstürü (oynanan + yaklaşan) ve puan durumunu çeker; `docs/data/lig-basketbol.json` içindeki `bsl.upcoming`, `bsl.standings`, `bsl.games` ve `bsl.sync` alanlarını güvenle günceller. Hata, eksik anahtar veya kısa puan durumunda mevcut veri korunur. İlk çalıştırmada 1 oynanmış maç için `/games/statistics/players` + `/games/statistics/teams` sondası yapılır (sonuç `bsl.sync.probe`). **Not (Aralık 2026):** API-Sports ücretsiz planı 2026-27 sezonuna erişemiyor (`Free plans do not have access to this season, try from 2022 to 2024`); bu durumda yaklaşan Beşiktaş BSL maçları Drive sezon fikstüründen (`basketbol-2026-27.json → fixtures`) yedeklenir ve kartta "Drive fikstürü · yaklaşanlar" rozeti görünür (`bsl.sync.lastStatus = error-fallback`). Elle: `API_SPORTS_KEY=... node scripts/bsl-sync.mjs [--dry-run]` (offline test: `node scripts/test-bsl-sync.mjs`).
- **Yerel TBF (`tools/tbf_local_sync.py`, `tools/bsl-guncelle.bat`):** TBF'nin mobil uygulama API'sinden oyuncu/takım istatistikleri + puan durumu + yaklaşan maçları çeker; **Türkiye IP'si gerekir** (TBF yurt dışı IP'leri Cloudflare ile engeller). Windows'ta `.bat` dosyasına çift tıklanır; ayrıntılar `tools/README-BSL.md` (offline test: `python tools/test_tbf_local_sync.py`).
- **“Yaklaşan BSL Maçları”** kartı `bsl.upcoming` doluysa Basketbol Ligleri → BSL sekmesinde ve Basketbol özetinde görünür; boşsa gizlenir.

## Yerel çalıştırma

```bash
# Uygulama bağımlılıkları (veri güncellemek için)
npm install --no-save --no-package-lock jszip@3.10.1 sharp@0.33.5

# Veriyi Drive + canlı API'lerden üret
node scripts/update.js

# Doğrula (0 hata ile bitmeli)
node scripts/verify-data.mjs

# Siteyi sun (http://localhost:8765)
cd docs && python3 -m http.server 8765
```

`scripts/update.js` ayrıca test için `LOCAL_DIR=<klasör>` (indirilen .xlsx dosyalarını diskten okumak için) ve isteğe bağlı `API_SPORTS_KEY` + `USE_API_SPORTS=1` ortam değişkenlerini destekler. Varsayılan olarak ücretsiz ESPN ve EuroLeague uç noktaları kullanılır.

## Doğrulama (`scripts/verify-data.mjs`)

- 8 JSON dosyasının tamamının geçerli ve dolu olduğunu,
- maç/oyuncu/takım sayılarının "felaket eşiğinin" (2026-27 sezonu için: futbol ≥ 20 maç, basketbol ≥ 20 maç, lig takım sayıları vb.) altına düşmediğini,
- `index.json`'daki maç sayılarının dosyalarla uyuştuğunu,
- tüm yerel görsel referanslarının (`img/...`) diskte bulunduğunu,
- dosyalarda e-posta, kimlik bilgisi veya kişisel veri kalıbı olmadığını denetler.

## Gizlilik ilkesi

Bu depo yalnızca halka açık spor verisi (maçlar, puan durumları, oyuncu istatistikleri, kulüp bilgileri, takım armaları) içerir. Kişisel veri, hesap bilgisi, gizli anahtar veya uygulama imza dosyası içermez; `docs/data` altındaki dosyalar yalnızca yukarıdaki kaynaklardan üretilir.

## Lisans / kaynak notu

Veriler Beşiktaş resmi kaynakları, Drive'daki kulüp istatistik tabloları, ESPN ve EuroLeague açık servislerinden derlenir; ticari kullanım amacı taşımaz. Yazı tipi: Manrope (SIL Open Font License — `docs/fonts/manrope-OFL.txt`).
