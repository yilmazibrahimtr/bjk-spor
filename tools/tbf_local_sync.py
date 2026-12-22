#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""BJK Spor — BSL yerel TBF API çekicisi (ev IP'si için, saf Python 3 standard kütüphanesi).

TBF mobil uygulama API'sinden (miniappapi.tbf.org.tr) BSL 2026-27 maç fikstürünü,
oyuncu/takım istatistiklerini ve puan durumunu çeker; docs/data/lig-basketbol.json
dosyasındaki `bsl` bloğunu güvenle (hata olursa ASLA üzerine yazmadan) günceller:

  - bsl.upcoming   : henüz oynanmamış BSL maçları (tarih/saat, hafta, ev, deplasman, durum)
  - bsl.games      : oynanan maç sayısı
  - bsl.players    : oyuncu maç başına ortalamaları ("Adı Soyadı" biçiminde, kopyalar birleşik)
  - bsl.standings  : puan durumu (Galibiyet=2, Mağlubiyet=1 puan)
  - bsl.teamStats  : takım maç başına ortalamaları
  - bsl.sync       : kaynak/zaman bilgisi

ÖNEMLİ — Cloudflare notu: TBF sunucusu Cloudflare arkasındadır ve Türkiye DIŞINDAKİ
IP'leri (Kore, veri merkezleri, VPN'ler) "Sorry, you have been blocked" (HTTP 403) ile
engeller. Bu araç Cloudflare/Turnstile'ı AŞMAYA ÇALIŞMAZ; 403/Cloudflare sayfası
görürse net bir Türkçe mesajla durur ve mevcut dosyaya dokunmaz.
  - Türkiye'de bir internet/telefon bağlantısındaysanız bu aracı kullanın.
  - Kore'deyseniz scripts/bsl-sync.mjs (API-Sports, API_SPORTS_KEY) kullanın.

Kullanım:
  python tools/tbf_local_sync.py                    # tam senkronizasyon
  python tools/tbf_local_sync.py --fixtures-only    # yalnızca yaklaşan maçlar (hızlı)
  python tools/tbf_local_sync.py --limit 5          # sadece 5 yeni maç kutusu indir (deneme)
  python tools/tbf_local_sync.py --dry-run          # dosyayı yazma, özeti göster
  python tools/tbf_local_sync.py --competition bsl --activity-id 22214 --season-id 174

Ayarlar: TBF_BASE_URL ortam değişkeni ile uç nokta değiştirilebilir (testler için).
"""
from __future__ import annotations

import argparse
import copy
import datetime as _dt
import json
import os
import re
import socket
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

TOOL_NAME = "tbf_local_sync"
TOOL_VERSION = "1.0.0"

TOOLS_DIR = Path(__file__).resolve().parent
REPO_ROOT = TOOLS_DIR.parent
DEFAULT_BASE_URL = os.environ.get("TBF_BASE_URL", "https://miniappapi.tbf.org.tr/webapi-service/api")
DEFAULT_OUT_DIR = REPO_ROOT / "docs" / "data"
DEFAULT_CACHE_DIR = TOOLS_DIR / ".tbf-cache"
DEFAULT_SUMMARY_PATH = TOOLS_DIR / "tbf-last-run.json"

# TBF league-seasons (wehoop/sportsdataverse belgelerine göre): BSL 2026-27
COMPETITIONS = {
    "bsl": {"activity_id": 22214, "season_id": 174, "label": "Türkiye Sigorta Basketbol Süper Ligi"},
}

MIN_REQUEST_INTERVAL = 1.2   # saniye — nazik aralık (≥ 1.2 sn)
MAX_RETRIES = 3
REQUEST_TIMEOUT = 25

MIN_BSL_TEAMS = 14           # scripts/verify-data.mjs felaket eşiği
MIN_BSL_PLAYERS = 50

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)

CF_KEYWORDS = (
    "attention required",
    "just a moment",
    "sorry, you have been blocked",
    "__cf_chl",
    "cf-challenge",
    "challenges.cloudflare.com",
    "cf-error-details",
    "cloudflare",
    "cf-ray",
)

CF_MESSAGE = (
    "TBF sunucusu (miniappapi.tbf.org.tr) isteği Cloudflare ile engelledi (HTTP 403).\n"
    "TBF, Türkiye dışındaki IP'leri (Kore, veri merkezi/bulut sunucuları, VPN'ler) de blokluyor.\n"
    "Yapılabilecekler:\n"
    "  1) Bu aracı Türkiye'deki bir internet/telefon bağlantısından çalıştırın.\n"
    "  2) Cloudflare/Turnstile'ı aşmaya çalışmayın — bu araç bilerek bunu yapmaz.\n"
    "  3) Kore'deyseniz API-Sports kullanan scripts/bsl-sync.mjs aracını kullanın (API_SPORTS_KEY gerekir).\n"
    "Mevcut docs/data/lig-basketbol.json dosyasına DOKUNULMADI."
)


class TbfError(Exception):
    """Genel TBF API hatası."""


class TbfBlocked(TbfError):
    """Cloudflare / 403 engeli."""


class TbfNotFound(TbfError):
    """HTTP 404 — kayıt yok."""


class TbfBadRequest(TbfError):
    """HTTP 400/422 — istek/parametre hatası."""


# ---------------------------------------------------------------------------
# İsim ve takım normalleştirme (docs/player-names.js kurallarının Python karşılığı)
# ---------------------------------------------------------------------------
_TR_MAP = str.maketrans({
    "İ": "i", "I": "i", "ı": "i", "Ş": "s", "ş": "s", "Ğ": "g", "ğ": "g",
    "Ç": "c", "ç": "c", "Ö": "o", "ö": "o", "Ü": "u", "ü": "u",
    "Â": "a", "â": "a", "Î": "i", "î": "i", "Û": "u", "û": "u",
})


def norm_key(s):
    """Alnum, küçük harf, Türkçe/diacritic sadeleştirilmiş anahtar (player-names.js normKey)."""
    s = str(s if s is not None else "").translate(_TR_MAP).lower()
    s = unicodedata.normalize("NFD", s)
    s = "".join(ch for ch in s if unicodedata.category(ch) != "Mn")
    return re.sub(r"[^a-z0-9]", "", s)


def _fold_tokens(s):
    s = str(s if s is not None else "").translate(_TR_MAP).lower()
    s = unicodedata.normalize("NFD", s)
    s = "".join(ch for ch in s if unicodedata.category(ch) != "Mn")
    return [t for t in re.split(r"[^a-z0-9]+", s) if t]


_SUFFIX_CANON = {"jr": "Jr.", "sr": "Sr.", "ii": "II", "iii": "III", "iv": "IV", "v": "V"}
_SUFFIX_RE = re.compile(r"^(jr\.?|sr\.?|ii|iii|iv|v)$", re.I)

_CASE_FIX = {
    "daquan": "DaQuan", "dejulius": "DeJulius", "mckissic": "McKissic", "mckinley": "McKinley",
    "mccollum": "McCollum", "mcneace": "McNeace", "mcintyre": "McIntyre", "mckinney": "McKinney",
    "deshawn": "DeShawn", "deandre": "DeAndre", "dangelo": "D'Angelo", "oshae": "O'Shae",
}

# player-names.js SEED_EXTRA_FIRST'ten BSL/EL'e özgü yaygın adlar — "Soyadı Adı" sırasını çevirmek için
_FIRST_HINTS = set("""
kadir berk furkan melih onuralp yigit yigit efe can kaan mustafa mahir yaman yusuf sehmus burak
emirhan tolga ridvan cevher anil dogus mete ata goktug emircan kerem sadik yagiz zek bugrahan
bugra kevrem sarp ege mert berkay canberk enes kartal ozgur muhsin yunus metecan ali emir cengiz
tarik salih ibrahim ismail mehmet ahmet hasan huseyin osman fatih serkan hakan murat ilker volkan
sinan baris cem deniz arda alp eren altan atahan paulius metahan daron erkan mike yohan myles
mathis edwin lorenz markus kenan zacharie rolands niels justus tobias daquan lonnie patrick
johnathan nemanja marcelinho abdrahamane agustin juan dwight khadeen tomer john gur iffe devin
diego nicola stefano tyler bryant jean omiros nikos panagiotis eleftherios dimitris nikolaos joao
maozinha joffrey vanja bandja derek gabriel sergio eli maksym mouhamadou awudu davide francesco
kaodirichi dovydas deividas killian mady dain rodrigue andrej shaquielle max keandre tibet anzejs
khyri jarrod ozan ismet aleksa malachi damien isiaha luka maxim mateusz marcquise trevion peyton
dogan ty edon alexei qj boubacar okben boo matt alex bryce javon leyton martynas brandon ergi
warren nate amadou egehan errick james keye dallas demircan oumar vrenz berkan chimezie aleksej
dyshawn jerome kj alen nysier fabian roberto gani muhammed michal ishmael steven yavuz rashard
cyril xavier kendall yakuba markel briante egemen yalin leon terrell jamuni shavar mantas
yigitcan treshawn bj isaiah troy royce brady akwasi ismael kris jerrick tim tony uros mustapha
victor tyron jhonathan erten brae chasson ruzgar shaquille alican emanuel muhaymin adem
""".split())
_FIRST_HINTS = {norm_key(x) for x in _FIRST_HINTS if x}

# TBF'nin yazdığı takım adları → sitedeki kanonik kısa adlar (clubs/standings ile aynı).
# Anahtarlar norm_key() ile üretilmiştir.
TEAM_ALIASES = {
    "pizzabullsbordobandirma": "Bandırma",
    "bordobandirma": "Bandırma",
    "bandirma": "Bandırma",
    "teksutbandirma": "Bandırma",
    "besiktas": "Beşiktaş",
    "besiktasfuzulistanbul": "Beşiktaş",
    "fenerbahce": "Fenerbahçe",
    "fenerbahcebeko": "Fenerbahçe",
    "anadoluefes": "Anadolu Efes",
    "anadoluefesistanbul": "Anadolu Efes",
    "galatasaray": "Galatasaray",
    "galatasaraymcttechnic": "Galatasaray",
    "tofas": "Tofaş",
    "turktelekom": "Türk Telekom",
    "aliagapetkim": "Aliağa Petkim",
    "aliagapetkimspor": "Aliağa Petkim",
    "karsiyaka": "Karşıyaka",
    "karsiyakabasketbol": "Karşıyaka",
    "bahcesehir": "Bahçeşehir Koleji",
    "bahcesehirkoleji": "Bahçeşehir Koleji",
    "bioteknokentkorfez": "Bioteknokent Körfez",
    "bioteknokentkorfezbelediyesi": "Bioteknokent Körfez",
    "korfezbasketbol": "Bioteknokent Körfez",
    "trabzonspor": "Trabzonspor",
    "yukateldenizli": "Yukatel Denizli",
    "yukateldenizlibasket": "Yukatel Denizli",
    "denizlibasketbol": "Yukatel Denizli",
    "glintcayirova": "Glint Çayırova",
    "glintcayirovabelediyesi": "Glint Çayırova",
    "cayirovabelediyesi": "Glint Çayırova",
    "esenlererokspor": "Esenler Erokspor",
    "erokspor": "Esenler Erokspor",
    "bursaspor": "Bursaspor",
    "bursasporkoleji": "Bursaspor",
}

_KNOWN_TEAM_KEYS = None  # doldurulacak


def _turkish_lower(s):
    return str(s if s is not None else "").translate(_TR_MAP).lower()


def _title_segment(seg):
    if not seg:
        return ""
    key = norm_key(seg)
    if key in _CASE_FIX:
        return _CASE_FIX[key]
    if len(seg) == 2 and re.match(r"^[A-Za-z][jJ]$", seg):
        return seg.upper()
    has_lower = bool(re.search(r"[a-zçğıöşüâîû]", seg))
    has_upper = bool(re.search(r"[A-ZÇĞİÖŞÜÂÎÛ]", seg))
    if has_lower and has_upper:
        up_ratio = len(re.findall(r"[A-ZÇĞİÖŞÜÂÎÛ]", seg)) / max(1, len(seg))
        if up_ratio > 0.6:
            low = _turkish_lower(seg)
            first = "İ" if (low[:1] == "i" and seg[:1] == "İ") else low[:1].upper()
            return first + low[1:]
        return seg  # zaten karışık yazılmış (ör. "DeJulius", "Tre'shawn")
    low = _turkish_lower(seg)
    first = "İ" if (low[:1] == "i" and seg[:1] == "İ") else low[:1].upper()
    return first + low[1:]


def title_token(tok):
    if not tok:
        return ""
    if re.match(r"^([A-Za-z]\.)+[A-Za-z]?\.?$", tok):
        return tok.upper().replace(" ", "")
    parts = re.split(r"([-'])", tok)
    return "".join(p if p in ("-", "'") else _title_segment(p) for p in parts)


def _looks_like_suffix(tok):
    return bool(_SUFFIX_RE.match(str(tok or "").rstrip(".")))


def _parse_name_parts(raw):
    s = re.sub(r"\s+", " ", str(raw if raw is not None else "")).strip()
    suffix = ""
    if not s:
        return [], ""
    if "," in s:
        parts = [p.strip() for p in s.split(",") if p.strip()]
        if len(parts) >= 2:
            if _looks_like_suffix(parts[1].replace(" ", "")):
                suffix = _SUFFIX_CANON.get(norm_key(parts[1].replace(".", "")), "")
                s = parts[0]
            else:
                last_part = parts[0]
                first_part = " ".join(parts[1:])
                lw = [w for w in last_part.split(" ") if w]
                if len(lw) > 1 and _looks_like_suffix(lw[-1]):
                    suffix = _SUFFIX_CANON.get(norm_key(lw[-1].replace(".", "")), "")
                    lw.pop()
                    last_part = " ".join(lw)
                s = (first_part + " " + last_part).strip()
    toks = [t for t in s.split(" ") if t]
    if len(toks) > 1 and _looks_like_suffix(toks[-1]):
        if not suffix:
            suffix = _SUFFIX_CANON.get(norm_key(toks[-1].replace(".", "")), "")
        toks.pop()
    return toks, suffix


def to_first_last(raw):
    """Herhangi bir yazımı 'Adı Soyadı [Jr./II/III/IV]' biçimine getirir."""
    if raw is None:
        return ""
    raw_str = re.sub(r"\s+", " ", str(raw)).strip()
    if not raw_str:
        return ""
    toks, suffix = _parse_name_parts(raw_str)
    if not toks:
        return raw_str
    # "Soyadı Adı" düzeltmesi: son belirteç bilinen bir adsa ve ilki değilse çevir
    if len(toks) >= 2:
        fk = norm_key(toks[0])
        lk = norm_key(toks[-1])
        if lk in _FIRST_HINTS and fk not in _FIRST_HINTS:
            toks = [toks[-1]] + toks[:-1]
    formatted = " ".join(title_token(t) for t in toks)
    return f"{formatted} {suffix}".strip() if suffix else formatted


def _identity_tokens(name):
    toks, _ = _parse_name_parts(to_first_last(name))
    alias = {"nate": "nathan", "nikos": "nikolaos", "zach": "zacharie", "zachary": "zacharie"}
    return sorted(alias.get(norm_key(t), norm_key(t)) for t in toks if norm_key(t))


def identity_key(name):
    return " ".join(_identity_tokens(name))


def _lev(a, b):
    if a == b:
        return 0
    if abs(len(a) - len(b)) > 2:
        return 9
    m = list(range(len(b) + 1))
    for i in range(1, len(a) + 1):
        prev = m[0]
        m[0] = i
        for j in range(1, len(b) + 1):
            tmp = m[j]
            m[j] = min(m[j] + 1, m[j - 1] + 1, prev + (0 if a[i - 1] == b[j - 1] else 1))
            prev = tmp
    return m[len(b)]


def _tokens_similar(a, b):
    if a == b:
        return True
    alias = {"nate": "nathan", "nikos": "nikolaos", "zach": "zacharie", "zachary": "zacharie"}
    aa, bb = alias.get(a, a), alias.get(b, b)
    if aa == bb:
        return True
    if min(len(a), len(b)) >= 4 and _lev(a, b) <= 1:
        return True
    if min(len(a), len(b)) >= 3 and (a.startswith(b) or b.startswith(a)):
        return True
    return False


def names_likely_same(a, b):
    ta = _identity_tokens(a)
    tb = _identity_tokens(b)
    if not ta or len(ta) != len(tb):
        return False
    diffs = 0
    for x, y in zip(ta, tb):
        if x == y:
            continue
        if _tokens_similar(x, y):
            diffs += 1
        else:
            return False
    return diffs <= 1


def _name_pref(name, count=0):
    _, suffix = _parse_name_parts(name)
    letters = len(re.findall(r"[A-Za-zÇĞİÖŞÜçğıöşü]", name))
    return (1000 if suffix else 0) + letters * 10 + count


def canonical_team(raw, known_teams):
    """TBF/API takım adını sitedeki kanonik kısa ada çevirir."""
    raw = re.sub(r"\s+", " ", str(raw if raw is not None else "")).strip()
    if not raw:
        return ""
    k = norm_key(raw)
    if not k:
        return raw
    if k in TEAM_ALIASES:
        return TEAM_ALIASES[k]
    known = [(norm_key(t), t) for t in (known_teams or []) if norm_key(t)]
    for kk, t in known:
        if k == kk:
            return t
    # içerik eşleşmesi (en uzun kanonik ad kazanır)
    hits = sorted(((len(kk), t) for kk, t in known if len(kk) >= 4 and (kk in k or k in kk)), reverse=True)
    if hits:
        return hits[0][1]
    # belirteç örtüşmesi (ör. "PİZZABULLS BORDO BANDIRMA" ↔ "Bandırma")
    toks = {w for w in _fold_tokens(raw) if len(w) >= 4}
    if toks:
        scored = []
        for kk, t in known:
            kt = {w for w in _fold_tokens(t) if len(w) >= 4}
            sc = len(toks & kt)
            if sc:
                scored.append((sc, len(kk), t))
        if scored:
            scored.sort(reverse=True)
            if len(scored) == 1 or scored[0][0] > scored[1][0]:
                return scored[0][2]
    return to_title_tr(raw)


def to_title_tr(raw):
    """BİLGİ: 'PİZZABULLS BORDO BANDIRMA' → 'Pizzabulls Bordo Bandırma'."""
    s = re.sub(r"\s+", " ", str(raw if raw is not None else "")).strip()
    return " ".join(title_token(t) for t in s.split(" ") if t)


# ---------------------------------------------------------------------------
# HTTP istemcisi (nazik aralık + Cloudflare farkındalığı)
# ---------------------------------------------------------------------------
class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):  # noqa: D401
        return None


def _is_cloudflare_body(body, headers):
    b = (body or "").lower()
    if any(m in b for m in CF_KEYWORDS):
        return True
    try:
        ct = (headers.get("content-type") or "").lower() if headers else ""
        srv = (headers.get("server") or "").lower() if headers else ""
    except Exception:
        ct, srv = "", ""
    # HTML gövde + cloudflare sunucu başlığı → engel sayfası
    if "text/html" in ct and "cloudflare" in srv:
        return True
    return False


class TbfClient:
    """TBF API istemcisi: istekler arası ≥ `interval` sn, kibar yeniden deneme."""

    def __init__(self, base_url=DEFAULT_BASE_URL, interval=MIN_REQUEST_INTERVAL,
                 timeout=REQUEST_TIMEOUT, max_retries=MAX_RETRIES, sleep=time.sleep):
        self.base_url = base_url.rstrip("/")
        self.interval = float(interval)
        self.timeout = timeout
        self.max_retries = max_retries
        self._sleep = sleep
        self._last = 0.0
        self._opener = urllib.request.build_opener(_NoRedirect())
        self.request_count = 0

    def _pace(self):
        wait = self.interval - (time.monotonic() - self._last)
        if wait > 0:
            self._sleep(wait)
        self._last = time.monotonic()

    def get_json(self, path, params=None):
        params = {k: v for k, v in (params or {}).items() if v is not None}
        qs = urllib.parse.urlencode(params)
        url = f"{self.base_url}/{path.lstrip('/')}" + (f"?{qs}" if qs else "")
        headers = {
            "Accept": "application/json",
            "Accept-Language": "tr-TR,tr;q=0.9,en;q=0.6",
            "User-Agent": USER_AGENT,
        }
        last_err = None
        for attempt in range(self.max_retries + 1):
            self._pace()
            self.request_count += 1
            req = urllib.request.Request(url, headers=headers)
            try:
                with self._opener.open(req, timeout=self.timeout) as resp:
                    raw = resp.read()
                    status = resp.status
                    rheaders = resp.headers
                body = raw.decode("utf-8", "replace")
                if status >= 300:
                    raise TbfError(f"Beklenmeyen HTTP durumu {status}: {url}")
                if body.lstrip()[:1] == "<":
                    if _is_cloudflare_body(body, rheaders):
                        raise TbfBlocked(CF_MESSAGE)
                    raise TbfError(f"JSON beklenirken HTML yanıt geldi ({path}).")
                try:
                    data = json.loads(body)
                except ValueError as e:
                    raise TbfError(f"JSON çözümlenemedi ({path}): {e}")
                if isinstance(data, dict) and data.get("isSuccess") is False:
                    pd = data.get("problemDetails") or {}
                    msg = data.get("message") or (pd.get("detail") if isinstance(pd, dict) else "") or "isSuccess=false"
                    raise TbfError(f"TBF API hatası ({path}): {msg}")
                return data
            except urllib.error.HTTPError as e:
                body = ""
                try:
                    body = e.read().decode("utf-8", "replace")
                except Exception:
                    pass
                hdrs = e.headers
                if e.code == 403 or _is_cloudflare_body(body, hdrs):
                    raise TbfBlocked(CF_MESSAGE)
                if e.code == 404:
                    raise TbfNotFound(f"Bulunamadı (404): {path}")
                if e.code in (400, 422):
                    msg = body[:200]
                    try:
                        pd = json.loads(body).get("problemDetails") or {}
                        msg = pd.get("detail") or pd.get("title") or msg
                    except Exception:
                        pass
                    raise TbfBadRequest(f"Geçersiz istek ({e.code}) {path}: {msg}")
                if e.code == 429:
                    ra = 0
                    try:
                        ra = min(60, int(hdrs.get("Retry-After") or 10))
                    except Exception:
                        ra = 10
                    last_err = TbfError(f"HTTP 429 (çok istek): {path}")
                    if attempt < self.max_retries:
                        self._sleep(max(ra, 2))
                        continue
                    raise last_err
                if 500 <= e.code < 600:
                    last_err = TbfError(f"HTTP {e.code} (geçici sunucu hatası): {path}")
                    if attempt < self.max_retries:
                        self._sleep(2 ** (attempt + 1))
                        continue
                    raise last_err
                raise TbfError(f"HTTP {e.code}: {path}")
            except (urllib.error.URLError, socket.timeout, TimeoutError, ConnectionError, OSError) as e:
                last_err = TbfError(f"Bağlantı hatası ({path}): {getattr(e, 'reason', e)}")
                if attempt < self.max_retries:
                    self._sleep(2 ** (attempt + 1))
                    continue
                raise last_err
        raise last_err or TbfError("Bilinmeyen hata")


# ---------------------------------------------------------------------------
# Yardımcı dönüşümler
# ---------------------------------------------------------------------------
def _to_int(v):
    if v is None or v == "":
        return None
    try:
        f = float(v)
        return int(round(f))
    except (TypeError, ValueError):
        return None


def _to_num(v, default=0):
    if v is None or v == "":
        return default
    try:
        return float(v)
    except (TypeError, ValueError):
        return default


def parse_minutes(txt):
    """'25:19' → 25.3167 (dakika); '0:00'/'' → 0."""
    m = re.match(r"^\s*(\d+):(\d{1,2})(?::(\d{1,2}))?\s*$", str(txt or ""))
    if not m:
        try:
            return float(txt or 0)
        except (TypeError, ValueError):
            return 0.0
    if m.group(3) is not None:  # ss:dd:sn biçimi (nadir) → saat:dakika:saniye
        return int(m.group(1)) * 60 + int(m.group(2)) + int(m.group(3)) / 60.0
    return int(m.group(1)) + int(m.group(2)) / 60.0


_ISO_LOCAL_RE = re.compile(r"^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$")


def tbf_date_to_iso(raw):
    """TBF maç tarihi (Türkiye yerel, saat dilimi yok) → '+03:00' ekli ISO 8601.
    Geçersiz / boş / çok eski (yıl < 2000) → None."""
    s = str(raw or "").strip()
    m = _ISO_LOCAL_RE.match(s)
    if not m:
        return None
    y = int(m.group(1))
    if y < 2000:
        return None
    sec = m.group(6) or "00"
    return f"{m.group(1)}-{m.group(2)}-{m.group(3)}T{m.group(4)}:{m.group(5)}:{sec}+03:00"


def _now_iso():
    return _dt.datetime.now(_dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


STATUS_TEXT = {1: "Oynandı", 4: "Oynanmadı", 19: "Tarih bekliyor"}


# ---------------------------------------------------------------------------
# TBF istekleri (parametre adı esnekliğiyle)
# ---------------------------------------------------------------------------
def _get_with_param_fallback(client, path, base_params, param_key, value, fallback_keys):
    """Asıl parametre adı 400/422 verirse alternatif adlarla dener."""
    keys = [param_key] + [k for k in fallback_keys if k != param_key]
    last = None
    for k in keys:
        p = dict(base_params)
        p[k] = value
        try:
            return client.get_json(path, p)
        except TbfBadRequest as e:
            last = e
            continue
    raise last


def fetch_weeks(client, activity_id, season_id):
    body = client.get_json("League/get-league-weeks", {"seasonId": season_id, "leagueId": activity_id})
    rows = body.get("data") or []
    weeks = []
    for w in rows:
        v = w.get("sezon_Hafta")
        if v is None:
            v = w.get("hafta")
        if v is not None and str(v).strip() != "":
            s = str(int(float(v))) if re.match(r"^\d+(\.0+)?$", str(v).strip()) else str(v).strip()
            if s not in weeks:
                weeks.append(s)
    return weeks


def fetch_schedule(client, activity_id, season_id, log=print):
    weeks = fetch_weeks(client, activity_id, season_id)
    if not weeks:
        log("UYARI: hafta listesi boş geldi; WeekFilter olmadan denenecek.")
        weeks = [None]
    matches, seen = [], set()
    for wk in weeks:
        base = {"ActivityId": activity_id, "Page": 1, "PageSize": -1}
        if wk is None:
            body = client.get_json("Match/get-all-matches-for-filter", base)
        else:
            body = _get_with_param_fallback(client, "Match/get-all-matches-for-filter", base,
                                            "WeekFilter", wk, ["weekFilter", "hafta", "week"])
        for r in (body.get("data") or []):
            sid = _to_int(r.get("seasonId"))
            if season_id is not None and sid is not None and sid != int(season_id):
                continue
            mid = _to_int(r.get("matchId"))
            if mid is None or mid in seen:
                continue
            seen.add(mid)
            matches.append(r)
    matches.sort(key=lambda r: (str(r.get("matchDate") or "9999"), _to_int(r.get("matchId")) or 0))
    return weeks, matches


def fetch_box(client, match_id):
    """mac-istatistik — matchId parametresi (gerekirse match_id ile tekrar dener)."""
    body = _get_with_param_fallback(client, "Match/mac-istatistik", {}, "matchId", match_id, ["match_id"])
    return body


def fetch_header(client, match_id):
    body = _get_with_param_fallback(client, "Match/mac-header", {}, "matchId", match_id, ["match_id"])
    return body


# ---------------------------------------------------------------------------
# Toplulaştırma
# ---------------------------------------------------------------------------
def _side_players(box_data, side):
    """side: 'home' | 'away' → o takımın oyuncu satırları (ilk 5 + yedekler).
    NOT: TBF yanıtında 'isHome' alanı güvenilmez (deplasman oyuncularında da true);
    takım, listenin hangisinde olduğuna göre belirlenir."""
    out = []
    for grp in (f"{side}TopFive", f"{side}BenchPlayers"):
        for p in (box_data.get(grp) or []):
            if isinstance(p, dict):
                out.append(p)
    return out


def _side_total(box_data, side):
    t = box_data.get(f"{side}TeamTotal")
    return t if isinstance(t, dict) else None


def build_upcoming(schedule_rows, known_teams):
    up = []
    for r in schedule_rows:
        st = _to_int(r.get("matchStatusId"))
        if st == 1:
            continue
        if st not in (4, 19):
            # bilinmeyen durum: maç tarihi ileri tarihliyse yine de listele
            st_val = st if st is not None else 19
        else:
            st_val = st
        ht = r.get("homeTeam") or {}
        at = r.get("awayTeam") or {}
        date_iso = tbf_date_to_iso(r.get("matchDate"))
        if st_val == 19 and not date_iso:
            date_iso = None
        item = {
            "id": _to_int(r.get("matchId")),
            "date": date_iso,
            "week": str(r.get("week") or "").strip(),
            "home": canonical_team(ht.get("name"), known_teams),
            "away": canonical_team(at.get("name"), known_teams),
            "venue": str(r.get("salonAdi") or "").strip(),
            "city": str(r.get("il") or "").strip(),
            "status": st_val,
            "statusText": STATUS_TEXT.get(st_val, "Oynanmadı"),
            "source": "tbf",
        }
        bc = str(r.get("broadcastChannel") or "").strip()
        if bc:
            item["broadcast"] = bc
        up.append(item)
    up.sort(key=lambda x: (x.get("date") or "9999-99-99", x.get("id") or 0))
    return up


def _new_player_acc(team):
    return {
        "team": team, "names": {}, "m": 0, "gs": 0,
        "tot": {k: 0.0 for k in ("min", "pts", "p2m", "p2a", "p3m", "p3a", "ftm", "fta",
                                 "reb", "ast", "stl", "to", "blk", "pf", "pir")},
    }


PLAYER_STAT_KEYS = ("min", "pts", "p2m", "p2a", "p3m", "p3a", "ftm", "fta", "reb", "ast", "stl", "to", "blk", "pf", "pir")


def _add_player_row(acc, p):
    mins = parse_minutes(p.get("minutesPlayed"))
    if mins <= 0:
        return False  # oynamadı (DNP)
    acc["m"] += 1
    if p.get("isStarter"):
        acc["gs"] += 1
    t = acc["tot"]
    t["min"] += mins
    t["pts"] += _to_num(p.get("points"))
    t["p2m"] += _to_num(p.get("twoPointShots"))
    t["p2a"] += _to_num(p.get("twoPointShotAttempts"))
    t["p3m"] += _to_num(p.get("threePointShots"))
    t["p3a"] += _to_num(p.get("threePointShotAttempts"))
    t["ftm"] += _to_num(p.get("freeThrows"))
    t["fta"] += _to_num(p.get("freeThrowAttempts"))
    t["reb"] += _to_num(p.get("totalRebounds"))
    t["ast"] += _to_num(p.get("assists"))
    t["stl"] += _to_num(p.get("steals"))
    t["to"] += _to_num(p.get("turnovers"))
    t["blk"] += _to_num(p.get("blocks"))
    t["pf"] += _to_num(p.get("fouls"))
    t["pir"] += _to_num(p.get("efficiency"))
    return True


def aggregate_players(boxes_by_team):
    """boxes_by_team: [(team, [player_row, ...]), ...] → ham toplamlar birleşik (aynı takımdaki kopyalar dahil)."""
    accs = {}  # team → list of acc
    for team, rows in boxes_by_team:
        team_accs = accs.setdefault(team, [])
        for p in rows:
            raw_name = str(p.get("playerName") or "").strip()
            if not raw_name:
                continue
            norm_name = to_first_last(raw_name)
            # aynı takımda aynı kimlik (veya yazım farkı) → mevcut hesaba ekle
            hit = None
            for a in team_accs:
                if identity_key(a["_key_name"]) == identity_key(norm_name) or names_likely_same(a["_key_name"], norm_name):
                    hit = a
                    break
            if hit is None:
                hit = _new_player_acc(team)
                hit["_key_name"] = norm_name
                team_accs.append(hit)
            if _add_player_row(hit, p):
                hit["names"][norm_name] = hit["names"].get(norm_name, 0) + 1
    players = []
    for team in sorted(accs.keys(), key=norm_key):
        for a in accs[team]:
            if not a["m"]:
                continue
            # görünen ad: en sık yazım; eşitlikte daha uzun/son ekli olan
            disp = max(a["names"].items(), key=lambda kv: (_name_pref(kv[0], kv[1]), kv[1]))[0] if a["names"] else to_first_last(a["_key_name"])
            row = {"team": team, "name": to_first_last(disp), "m": a["m"], "gs": a["gs"]}
            for k in PLAYER_STAT_KEYS:
                row[k] = round(a["tot"][k] / a["m"], 3)
            players.append(row)
    players.sort(key=lambda r: (norm_key(r["team"]), -(r["pts"] or 0), norm_key(r["name"])))
    # aynı takım içinde hâlâ çakışan kimlik kalırsa (ör. yazım farkı sonradan) güvenlik birleştirmesi
    return players


def _merge_same_team_players(players):
    """Ortalama satırları üzerinden aynı takım/işaretlenen kopyaları ağırlıklı ortalamayla birleştirir."""
    groups = {}
    for p in players:
        key = (norm_key(p["team"]), identity_key(p["name"]))
        groups.setdefault(key, []).append(p)
    out, done = [], set()
    keys = list(groups.keys())
    for i, k in enumerate(keys):
        if k in done:
            continue
        group = list(groups[k])
        done.add(k)
        # aynı takımda yazım farkı (ad benzerliği) → birleştir
        for k2 in keys[i + 1:]:
            if k2 in done or k2[0] != k[0]:
                continue
            if names_likely_same(group[0]["name"], groups[k2][0]["name"]):
                group.extend(groups[k2])
                done.add(k2)
        if len(group) == 1:
            out.append(group[0])
            continue
        total_m = sum(g["m"] for g in group)
        merged = {"team": group[0]["team"], "name": max((g["name"] for g in group), key=lambda n: _name_pref(n)),
                  "m": total_m, "gs": sum(g["gs"] for g in group)}
        for st in PLAYER_STAT_KEYS:
            merged[st] = round(sum(g.get(st, 0) * g["m"] for g in group) / total_m, 3) if total_m else 0
        out.append(merged)
    out.sort(key=lambda r: (norm_key(r["team"]), -(r["pts"] or 0), norm_key(r["name"])))
    return out


def aggregate(schedule_rows, boxes, known_teams, log=print):
    """Oynanan maçlardan puan durumu, takım ve oyuncu ortalamalarını hesaplar.

    boxes: {match_id: box_data(dict)}
    Dönüş: dict(games, standings, teamStats, players, warnings, finished_ids, missing_boxes)
    """
    warnings = []
    finished = []
    for r in schedule_rows:
        if _to_int(r.get("matchStatusId")) != 1:
            continue
        mid = _to_int(r.get("matchId"))
        ht, at = r.get("homeTeam") or {}, r.get("awayTeam") or {}
        hs, as_ = _to_int(ht.get("score")), _to_int(at.get("score"))
        if mid is None:
            continue
        finished.append((mid, r, hs, as_))
    team_rec = {}   # team → {m,g,l,pf,pa}
    team_tot = {}   # team → {m, ...sums}
    boxes_by_team = []
    missing_boxes = []

    def rec(team):
        return team_rec.setdefault(team, {"m": 0, "g": 0, "l": 0, "pf": 0, "pa": 0})

    def ttot(team):
        return team_tot.setdefault(team, {"m": 0, "pts": 0.0, "p2m": 0.0, "p2a": 0.0, "p3m": 0.0, "p3a": 0.0,
                                          "ftm": 0.0, "fta": 0.0, "reb": 0.0, "ast": 0.0, "stl": 0.0,
                                          "to": 0.0, "blk": 0.0, "pir": 0.0})

    for mid, r, hs, as_ in finished:
        ht, at = r.get("homeTeam") or {}, r.get("awayTeam") or {}
        home = canonical_team(ht.get("name"), known_teams)
        away = canonical_team(at.get("name"), known_teams)
        if hs is None or as_ is None:
            # puan durumu için skor yoksa atla
            warnings.append(f"maç {mid}: skor yok, puan durumuna eklenmedi")
            continue
        rh, ra = rec(home), rec(away)
        rh["m"] += 1; ra["m"] += 1
        rh["pf"] += hs; rh["pa"] += as_
        ra["pf"] += as_; ra["pa"] += hs
        if hs > as_:
            rh["g"] += 1; ra["l"] += 1
        elif as_ > hs:
            ra["g"] += 1; rh["l"] += 1
        else:
            warnings.append(f"maç {mid}: basketbolda beraberlik ({hs}-{as_})")

        box = boxes.get(mid)
        if not box:
            missing_boxes.append(mid)
            continue
        for side, team, opp_score, own_score in (("home", home, as_, hs), ("away", away, hs, as_)):
            rows = _side_players(box, side)
            played = [p for p in rows if parse_minutes(p.get("minutesPlayed")) > 0]
            boxes_by_team.append((team, rows))
            tot = ttot(team)
            tot["m"] += 1
            tt = _side_total(box, side)
            if tt:
                tot["pts"] += _to_num(tt.get("points"), own_score)
                tot["p2m"] += _to_num(tt.get("twoPointShots"))
                tot["p2a"] += _to_num(tt.get("twoPointShotAttempts"))
                tot["p3m"] += _to_num(tt.get("threePointShots"))
                tot["p3a"] += _to_num(tt.get("threePointShotAttempts"))
                tot["ftm"] += _to_num(tt.get("freeThrows"))
                tot["fta"] += _to_num(tt.get("freeThrowAttempts"))
                tot["reb"] += _to_num(tt.get("totalRebounds"))
                tot["ast"] += _to_num(tt.get("assists"))
                tot["stl"] += _to_num(tt.get("steals"))
                tot["to"] += _to_num(tt.get("turnovers"))
                tot["blk"] += _to_num(tt.get("blocks"))
                tot["pir"] += _to_num(tt.get("efficiency"))
            else:
                for p in played:
                    tot["pts"] += _to_num(p.get("points"))
                    tot["p2m"] += _to_num(p.get("twoPointShots"))
                    tot["p2a"] += _to_num(p.get("twoPointShotAttempts"))
                    tot["p3m"] += _to_num(p.get("threePointShots"))
                    tot["p3a"] += _to_num(p.get("threePointShotAttempts"))
                    tot["ftm"] += _to_num(p.get("freeThrows"))
                    tot["fta"] += _to_num(p.get("freeThrowAttempts"))
                    tot["reb"] += _to_num(p.get("totalRebounds"))
                    tot["ast"] += _to_num(p.get("assists"))
                    tot["stl"] += _to_num(p.get("steals"))
                    tot["to"] += _to_num(p.get("turnovers"))
                    tot["blk"] += _to_num(p.get("blocks"))
                    tot["pir"] += _to_num(p.get("efficiency"))

    # --- Puan durumu ---
    st_rows = []
    for team, r in team_rec.items():
        g, m = r["g"], r["l"]
        played = g + m
        win_pct = round(g / played, 2) if played else 0
        st_rows.append({
            "Takım": team, "Maç": played, "G": g, "M": m, "G %": win_pct,
            "Attığı": int(r["pf"]), "Yediği": int(r["pa"]), "Averaj": int(r["pf"] - r["pa"]),
            "Puan": 2 * g + m,
        })
    st_rows.sort(key=lambda s: (-s["Puan"], -s["Averaj"], -s["Attığı"], norm_key(s["Takım"])))
    for i, s in enumerate(st_rows, 1):
        s["Sıra"] = i
    # sütun sırası: Sıra, Takım, ...
    st_rows = [{"Sıra": s["Sıra"], "Takım": s["Takım"], "Maç": s["Maç"], "G": s["G"], "M": s["M"],
                "G %": s["G %"], "Attığı": s["Attığı"], "Yediği": s["Yediği"], "Averaj": s["Averaj"],
                "Puan": s["Puan"]} for s in st_rows]

    # --- Takım istatistikleri (maç başına) ---
    rank_of = {s["Takım"]: s["Sıra"] for s in st_rows}
    ts_rows = []
    for team, t in team_tot.items():
        m = t["m"] or 1
        rec_t = team_rec.get(team, {"g": 0, "l": 0, "pf": 0, "pa": 0})
        ts_rows.append({
            "Takım": team, "Maç": t["m"], "G": rec_t["g"], "M": rec_t["l"],
            "Attığı / maç": round(t["pts"] / m, 2), "Yediği / maç": round(rec_t["pa"] / m, 2) if m else 0,
            "Fark / maç": round((t["pts"] - rec_t["pa"]) / m, 2) if m else 0,
            "Ribaund": round(t["reb"] / m, 2), "Asist": round(t["ast"] / m, 2),
            "Top çalma": round(t["stl"] / m, 2), "Top kaybı": round(t["to"] / m, 2),
            "Blok": round(t["blk"] / m, 2), "PIR": round(t["pir"] / m, 2),
            "2S %": round(t["p2m"] / t["p2a"], 4) if t["p2a"] else 0,
            "3S %": round(t["p3m"] / t["p3a"], 4) if t["p3a"] else 0,
            "SA %": round(t["ftm"] / t["fta"], 4) if t["fta"] else 0,
        })
    ts_rows.sort(key=lambda r: (rank_of.get(r["Takım"], 999), norm_key(r["Takım"])))

    # --- Oyuncular ---
    players = aggregate_players(boxes_by_team)
    players = _merge_same_team_players(players)

    # --- Son oynanan hafta ---
    last_week = ""
    for mid, r, hs, as_ in finished:
        wk = str(r.get("week") or "").strip()
        if wk:
            last_week = wk

    return {
        "games": len([1 for _, _, hs, as_ in finished if hs is not None and as_ is not None]),
        "standings": st_rows,
        "teamStats": ts_rows,
        "players": players,
        "warnings": warnings,
        "missing_boxes": missing_boxes,
        "last_week": last_week,
    }


# ---------------------------------------------------------------------------
# lig-basketbol.json güvenli birleştirme
# ---------------------------------------------------------------------------
def known_teams_from_payload(payload):
    bsl = (payload or {}).get("bsl") or {}
    names = []
    for c in (bsl.get("clubs") or []):
        if c.get("team"):
            names.append(c["team"])
    for s in (bsl.get("standings") or []):
        if s.get("Takım"):
            names.append(s["Takım"])
    for t in (bsl.get("teamStats") or []):
        if t.get("Takım"):
            names.append(t["Takım"])
    for p in (bsl.get("players") or []):
        if p.get("team"):
            names.append(p["team"])
    seen, out = set(), []
    for n in names:
        k = norm_key(n)
        if k and k not in seen:
            seen.add(k)
            out.append(n)
    return out


def merge_payload(payload, upcoming=None, agg=None, meta=None, fixtures_only=False):
    """Yeni payload döndürür (girdiyi değiştirmez). `el` bloğuna ve Excel alanlarına dokunmaz."""
    out = copy.deepcopy(payload)
    bsl = out.setdefault("bsl", {})
    meta = meta or {}
    changed = []

    if upcoming is not None:
        if bsl.get("upcoming") != upcoming:
            changed.append("bsl.upcoming")
        bsl["upcoming"] = upcoming

    if agg is not None and not fixtures_only:
        games = agg.get("games") or 0
        standings = agg.get("standings") or []
        team_stats = agg.get("teamStats") or []
        players = agg.get("players") or []
        if len(standings) < MIN_BSL_TEAMS:
            raise TbfError(f"Puan durumu çok az takım içeriyor ({len(standings)} < {MIN_BSL_TEAMS}); üzerine yazılmadı.")
        if len(players) < MIN_BSL_PLAYERS:
            raise TbfError(f"Oyuncu listesi çok küçük ({len(players)} < {MIN_BSL_PLAYERS}); üzerine yazılmadı.")
        for key, val in (("games", games), ("players", players), ("standings", standings), ("teamStats", team_stats)):
            if bsl.get(key) != val:
                changed.append(f"bsl.{key}")
            bsl[key] = val
        note = f"NORMAL SEZON • {len(standings)} takım • {games} tamamlanan maç"
        lw = (agg.get("last_week") or "").strip()
        if lw:
            m = re.match(r"^(\d+)", lw)
            note += f" • {m.group(1)}. hafta sonu" if m else f" • {lw}"
        if bsl.get("note") != note:
            changed.append("bsl.note")
        bsl["note"] = note

    sync = dict(bsl.get("sync") or {})
    if upcoming is not None:
        sync["upcomingCount"] = len(upcoming)
    if agg is not None and not fixtures_only:
        sync["finishedGames"] = agg.get("games") or 0
        sync["teams"] = len(agg.get("standings") or [])
        sync["players"] = len(agg.get("players") or [])
    sync.update({
        "source": "tbf-local",
        "activityId": meta.get("activity_id"),
        "seasonId": meta.get("season_id"),
        "competition": meta.get("competition", "bsl"),
        "checked": meta.get("checked") or _now_iso(),
        "tool": TOOL_NAME,
        "upcomingSource": "tbf-local",
    })
    bsl["sync"] = sync
    return out, changed


# ---------------------------------------------------------------------------
# Önbellek
# ---------------------------------------------------------------------------
def _read_json(path):
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return None


def _write_json(path, obj, indent=None):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    with open(tmp, "w", encoding="utf-8") as f:
        if indent is None:
            json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
        else:
            json.dump(obj, f, ensure_ascii=False, indent=indent)
        f.write("\n")
    os.replace(tmp, path)


def _box_is_valid(box):
    if not isinstance(box, dict):
        return False
    d = box.get("data") if "data" in box and isinstance(box.get("data"), dict) else box
    if not isinstance(d, dict):
        return False
    return any(isinstance(d.get(k), list) and d.get(k) for k in ("homeTopFive", "awayTopFive", "homeBenchPlayers", "awayBenchPlayers"))


def _box_data(box_obj):
    if isinstance(box_obj, dict) and isinstance(box_obj.get("data"), dict) and "isSuccess" in box_obj:
        return box_obj["data"]
    if isinstance(box_obj, dict) and isinstance(box_obj.get("data"), dict) and "matchId" in box_obj["data"]:
        return box_obj["data"]
    return box_obj if isinstance(box_obj, dict) else {}


# ---------------------------------------------------------------------------
# İsteğe bağlı: docs/player-names.js ile birebir ad normalleştirme (Node varsa)
# ---------------------------------------------------------------------------
def _normalize_players_with_node(players, repo_root=REPO_ROOT, log=print):
    """Node.js varsa docs/player-names.js normalizeLeaguePlayers'ı uygular; yoksa None."""
    import shutil
    import subprocess
    node = shutil.which("node")
    pn = Path(repo_root) / "docs" / "player-names.js"
    if not node or not pn.exists():
        return None
    script = (
        "const fs=require('fs');const PN=require(process.argv[1]);"
        "const rows=JSON.parse(fs.readFileSync(0,'utf8'));"
        "process.stdout.write(JSON.stringify(PN.normalizeLeaguePlayers(rows)));"
    )
    try:
        res = subprocess.run([node, "-e", script, str(pn)], input=json.dumps(players, ensure_ascii=False),
                             capture_output=True, text=True, encoding="utf-8", timeout=30)
        if res.returncode != 0 or not res.stdout.strip():
            return None
        out = json.loads(res.stdout)
        return out if isinstance(out, list) and out else None
    except Exception:
        return None


# ---------------------------------------------------------------------------
# Ana akış
# ---------------------------------------------------------------------------
def run_sync(
    out_dir=DEFAULT_OUT_DIR,
    cache_dir=DEFAULT_CACHE_DIR,
    summary_path=DEFAULT_SUMMARY_PATH,
    base_url=DEFAULT_BASE_URL,
    competition="bsl",
    activity_id=None,
    season_id=None,
    dry_run=False,
    fixtures_only=False,
    limit=None,
    interval=MIN_REQUEST_INTERVAL,
    use_node=True,
    client=None,
    log=print,
):
    """Senkronizasyonu çalıştırır ve özet sözlüğü döndürür (durum: ok|blocked|error|dry-run|partial)."""
    started = _now_iso()
    comp = (competition or "bsl").lower()
    preset = COMPETITIONS.get(comp, COMPETITIONS["bsl"])
    aid = int(activity_id) if activity_id is not None else preset["activity_id"]
    sid = int(season_id) if season_id is not None else preset["season_id"]

    out_dir = Path(out_dir)
    cache_dir = Path(cache_dir)
    lig_path = out_dir / "lig-basketbol.json"
    boxes_dir = cache_dir / "boxes"

    summary = {
        "tool": TOOL_NAME, "version": TOOL_VERSION, "status": "error",
        "startedAt": started, "competition": comp, "activityId": aid, "seasonId": sid,
        "wrote": False, "changed": [], "warnings": [], "error": None,
    }

    def finish(code_status, exit_code, err=None):
        summary["status"] = code_status
        summary["finishedAt"] = _now_iso()
        if err:
            summary["error"] = err
        try:
            _write_json(summary_path, summary, indent=2)
        except Exception:
            pass
        return summary, exit_code

    payload = _read_json(lig_path)
    if not isinstance(payload, dict):
        return finish("error", 1, f"lig-basketbol.json okunamadı: {lig_path}")

    client = client or TbfClient(base_url, interval=interval)
    try:
        # 1) Hafta listesi + tüm maçlar
        weeks, matches = fetch_schedule(client, aid, sid, log=log)
        played = [m for m in matches if _to_int(m.get("matchStatusId")) == 1]
        log(f"TBF fikstür: {len(weeks)} hafta, {len(matches)} maç ({len(played)} oynandı).")
        known = known_teams_from_payload(payload)
        upcoming = build_upcoming(matches, known)
        summary["schedule"] = {"weeks": len(weeks), "matches": len(matches), "played": len(played), "upcoming": len(upcoming)}

        # 2) Maç kutuları (önbellek + yalnızca yeni bitenler)
        agg = None
        boxes_status = {"cached": 0, "fetched": 0, "failed": 0}
        missing_boxes = []
        if not fixtures_only:
            boxes = {}
            finished_ids = [_to_int(m.get("matchId")) for m in played]
            finished_ids = [i for i in finished_ids if i is not None]
            to_fetch = []
            for mid in finished_ids:
                cached = _read_json(boxes_dir / f"{mid}.json")
                if cached and _box_is_valid(cached):
                    boxes[mid] = _box_data(cached) if isinstance(cached.get("data"), dict) else cached
                    boxes_status["cached"] += 1
                else:
                    to_fetch.append(mid)
            if limit is not None:
                to_fetch = to_fetch[:max(0, int(limit))]
            failed_ids = []
            for mid in to_fetch:
                try:
                    body = fetch_box(client, mid)
                    d = body.get("data") if isinstance(body, dict) else None
                    if not isinstance(d, dict) or not _box_is_valid(d):
                        raise TbfError("boş/geçersiz istatistik yanıtı")
                    _write_json(boxes_dir / f"{mid}.json", body)
                    boxes[mid] = d
                    boxes_status["fetched"] += 1
                except TbfBlocked:
                    raise
                except TbfNotFound:
                    failed_ids.append(mid)
                    log(f"UYARI: maç {mid} istatistiği bulunamadı (404), atlandı.")
                except TbfError as e:
                    failed_ids.append(mid)
                    summary["warnings"].append(f"maç {mid}: {e}")
                    log(f"UYARI: maç {mid} kutusu alınamadı: {e}")
            boxes_status["failed"] = len(failed_ids)
            summary["boxes"] = boxes_status
            missing_boxes = [i for i in finished_ids if i not in boxes]
            if not missing_boxes:
                agg = aggregate(matches, boxes, known, log=log)
                if use_node:
                    js_players = _normalize_players_with_node(agg["players"], log=log)
                    if js_players:
                        agg["players"] = js_players
                summary["players"] = len(agg["players"])
                summary["teams"] = len(agg["standings"])
                summary["games"] = agg["games"]
                summary["lastWeek"] = agg.get("last_week", "")
                for w in agg["warnings"]:
                    summary["warnings"].append(w)
            else:
                summary["missingBoxes"] = len(missing_boxes)
                log(f"Bilgi: {len(missing_boxes)} maçın kutusu henüz önbellekte yok "
                    f"({boxes_status['cached']} önbellek, {boxes_status['fetched']} yeni indirildi). "
                    "Bu çalıştırmada yalnızca yaklaşan maçlar güncellenecek; kalan kutular sonraki çalıştırmada tamamlanır.")

        # 3) Birleştir (güvenli: hata olursa yazma yok)
        meta = {"activity_id": aid, "season_id": sid, "competition": comp}
        new_payload, changed = merge_payload(payload, upcoming=upcoming, agg=agg, meta=meta, fixtures_only=fixtures_only)

        # Şema sağlamlık kontrolü (verify-data kuralları)
        _sanity_check(new_payload)

        summary["changed"] = changed
        if dry_run:
            log(f"DRY-RUN: dosya yazılmadı. Değişecek alanlar: {', '.join(changed) if changed else 'yok'}")
            summary["wouldWrite"] = bool(changed)
            return finish("dry-run", 0)

        if changed:
            backup = cache_dir / "lig-basketbol.backup.json"
            try:
                if not backup.exists():
                    _write_json(backup, payload)
            except Exception:
                pass
            _write_json(lig_path, new_payload)
            summary["wrote"] = True
        else:
            log("Değişiklik yok; dosya aynı kaldı.")
        return finish("ok", 0)

    except TbfBlocked as e:
        log("")
        log("=" * 72)
        log(str(e))
        log("=" * 72)
        return finish("blocked", 2, "cloudflare-403")
    except TbfError as e:
        log("HATA: " + str(e))
        return finish("error", 1, str(e))
    except Exception as e:  # beklenmeyen hata — yine dosyaya dokunulmaz
        log("HATA (beklenmeyen): " + repr(e))
        return finish("error", 1, f"beklenmeyen hata: {e}")


def _sanity_check(payload):
    bsl = payload.get("bsl") or {}
    el = payload.get("el")
    if not isinstance(bsl, dict):
        raise TbfError("payload.bsl kaybolmuş")
    if el is not None and not isinstance(el, dict):
        raise TbfError("payload.el bozulmuş")
    st = bsl.get("standings")
    if not isinstance(st, list) or len(st) < MIN_BSL_TEAMS:
        raise TbfError(f"şema kontrolü: bsl.standings yetersiz ({len(st) if isinstance(st, list) else 'yok'})")
    for s in st:
        if not s.get("Takım") or not isinstance(s.get("Maç"), int):
            raise TbfError("şema kontrolü: puan durumu satırı eksik")
    if bsl.get("upcoming") is not None:
        if not isinstance(bsl["upcoming"], list):
            raise TbfError("şema kontrolü: bsl.upcoming dizi değil")
        for u in bsl["upcoming"]:
            if not u.get("home") or not u.get("away"):
                raise TbfError("şema kontrolü: yaklaşan maç satırında takım eksik")


def main(argv=None):
    try:  # Windows konsoluna UTF-8 çıktı (ş/ğ/ı/— güvenli)
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
    p = argparse.ArgumentParser(
        prog="tbf_local_sync.py",
        description="BJK Spor — BSL yerel TBF API çekicisi (docs/data/lig-basketbol.json bsl bloğu)",
    )
    p.add_argument("--competition", default="bsl", help="Lig (varsayılan: bsl)")
    p.add_argument("--activity-id", type=int, default=None, help="TBF faaliyet (activity) kimliği (BSL 2026-27: 22214)")
    p.add_argument("--season-id", type=int, default=None, help="TBF sezon kimliği (2026-27: 174)")
    p.add_argument("--out-dir", default=str(DEFAULT_OUT_DIR), help="Çıktı klasörü (varsayılan: docs/data)")
    p.add_argument("--cache-dir", default=str(DEFAULT_CACHE_DIR), help="Önbellek (varsayılan: tools/.tbf-cache)")
    p.add_argument("--summary-path", default=str(DEFAULT_SUMMARY_PATH), help="Özet JSON yolu (varsayılan: tools/tbf-last-run.json)")
    p.add_argument("--base-url", default=DEFAULT_BASE_URL, help="API kökü (testler için)")
    p.add_argument("--interval", type=float, default=MIN_REQUEST_INTERVAL, help="İstekler arası en az saniye (varsayılan 1.2)")
    p.add_argument("--dry-run", action="store_true", help="Dosyayı yazma; ne değişeceğini göster")
    p.add_argument("--fixtures-only", action="store_true", help="Yalnızca yaklaşan maç fikstürünü güncelle (hızlı)")
    p.add_argument("--limit", type=int, default=None, help="Bu çalıştırmada en fazla N yeni maç kutusu indir (deneme)")
    p.add_argument("--no-node", action="store_true", help="Node ile player-names.js doğrulaması yapma")
    args = p.parse_args(argv)

    if (args.competition or "bsl").lower() != "bsl":
        print(f"HATA: yalnızca --competition bsl destekleniyor (verildi: {args.competition}).")
        return 1

    summary, code = run_sync(
        out_dir=args.out_dir, cache_dir=args.cache_dir, summary_path=args.summary_path,
        base_url=args.base_url, competition=args.competition, activity_id=args.activity_id,
        season_id=args.season_id, dry_run=args.dry_run, fixtures_only=args.fixtures_only,
        limit=args.limit, interval=args.interval, use_node=not args.no_node,
    )
    if summary.get("status") == "ok":
        print("")
        print("ÖZET")
        print(f"  durum        : {summary['status']}")
        print(f"  fikstür      : {summary.get('schedule', {}).get('matches', 0)} maç · "
              f"{summary.get('schedule', {}).get('played', 0)} oynandı · "
              f"{summary.get('schedule', {}).get('upcoming', 0)} yaklaşan")
        if "boxes" in summary:
            b = summary["boxes"]
            print(f"  maç kutuları : {b['cached']} önbellek · {b['fetched']} yeni · {b['failed']} hata")
        if "players" in summary:
            print(f"  oyuncular    : {summary['players']} · takımlar: {summary.get('teams', 0)} · oynanan maç: {summary.get('games', 0)}")
        print(f"  yazıldı      : {'evet' if summary.get('wrote') else 'hayır'} ({', '.join(summary.get('changed') or []) or 'değişiklik yok'})")
        for w in summary.get("warnings") or []:
            print("  UYARI:", w)
    return code


if __name__ == "__main__":
    sys.exit(main())
