# BSL Yerel TBF Güncellemesi — kısa kılavuz

> **ÖNEMLİ (Cloudflare):** TBF sunucusu (`miniappapi.tbf.org.tr`) Cloudflare arkasındadır ve
> **Türkiye dışındaki IP'leri (Kore dahil), VPN'leri ve veri merkezlerini engeller**
> (“Sorry, you have been blocked”, HTTP 403). Bu araç Cloudflare/Turnstile'ı aşmaya çalışmaz.
> - **Türkiye'de bir internet/telefon bağlantısındaysanız:** aşağıdaki `.bat` dosyasını çalıştırın.
> - **Kore'deyseniz:** `scripts/bsl-sync.mjs` aracını kullanın (API-Sports; `API_SPORTS_KEY` gerekir, GitHub'da günlük akışa bağlıdır).

## Ne yapar?

`docs/data/lig-basketbol.json` içindeki **`bsl`** bloğunu TBF'nin resmî mobil uygulama API'sinden günceller:

- `bsl.upcoming` — henüz oynanmamış BSL maçları (tarih/saat, hafta, ev, deplasman, durum) → sitede **“Yaklaşan BSL Maçları”** kartı
- `bsl.standings` — puan durumu (Galibiyet 2, Mağlubiyet 1 puan)
- `bsl.games`, `bsl.players` (Adı Soyadı, kopyalar birleşik), `bsl.teamStats`

`el` (EuroLeague) bloğuna, kulüp künyelerine ve Excel kaynak bilgilerine **dokunmaz**. Hata olursa (ör. Cloudflare 403, bağlantı kopması) mevcut dosya **aynen korunur**.

## Nasıl çalıştırılır? (3 adım)

1. MSI laptopta `tools\bsl-guncelle.bat` dosyasına **çift tıkla** (Python 3 gerekir; `pip install` yok).
2. Çıkan özeti oku: kaç maç oynandı, kaç yaklaşan maç var, kaç yeni maç kutusu indirildi. Node varsa veri doğrulaması da otomatik çalışır.
3. Sorulduğunda **`E`** → değişiklik GitHub'a gönderilir. (`H` → sadece bu bilgisayarda kalır.)

İlk çalıştırma biraz sürer (oynanan her maçın kutusu ~1.2 sn arayla indirilir; örn. 96 maç ≈ 2–3 dakika).
Sonraki çalıştırmalar hızlıdır: önbellek `tools/.tbf-cache/` altında tutulur, yalnızca **yeni biten maçlar** indirilir.

## İsteğe bağlı komutlar

```bat
python tools\tbf_local_sync.py --fixtures-only   :: yalnızca yaklaşan maçlar (çok hızlı)
python tools\tbf_local_sync.py --limit 5         :: deneme: en fazla 5 yeni maç kutusu indir
python tools\tbf_local_sync.py --dry-run         :: dosyayı yazma, ne değişeceğini göster
python tools\tbf_local_sync.py --help
```

Test (internet gerekmez): `python tools\test_tbf_local_sync.py`

## Sorun giderme

| Mesaj | Anlamı / çözüm |
|---|---|
| `Cloudflare ile engelledi (HTTP 403)` | Türkiye dışı IP / VPN kullanılıyor. VPN'i kapatıp Türkiye bağlantısıyla deneyin; Kore'deyseniz `scripts/bsl-sync.mjs` kullanın. |
| `Python 3 bulunamadı` | python.org'dan kurun, “Add python.exe to PATH” seçeneğini işaretleyin. |
| `Bilgi: N maçın kutusu henüz önbellekte yok` | İndirme sınıra takıldı (`--limit`) veya yarıda kaldı; aynı komutu tekrar çalıştırın, kaldığı yerden devam eder. |
