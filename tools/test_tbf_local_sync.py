#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""tools/tbf_local_sync.py için çevrimdışı mock testleri (internet gerekmez).

Gerçek TBF API yanıt biçimleri (sportsdataverse/wehoop fixture'ları) taklit edilerek:
  - yaklaşan maçların çıkarılması (durum 1 = oynandı, 4 = oynanmadı, 19 = tarih yok)
  - oyuncu kutu skorlarının doğru toplanması (pts, 2p, 3p, ft, reb, ast, stl, blk, to, pf, pir)
  - adların "Adı Soyadı" biçimine gelmesi ve kopyaların birleşmesi
  - puan durumu / takım istatistikleri
  - Cloudflare HTML 403 → temiz Türkçe mesaj ve dosyanın DEĞİŞMEMESİ
  - --fixtures-only, --dry-run, --limit (kaldığı yerden devam), parametre adı esnekliği

Çalıştırma: python tools/test_tbf_local_sync.py   (veya python -m unittest ...)
"""
from __future__ import annotations

import copy
import hashlib
import importlib.util
import json
import shutil
import sys
import tempfile
import threading
import unittest
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

TOOLS_DIR = Path(__file__).resolve().parent
REPO_ROOT = TOOLS_DIR.parent
spec = importlib.util.spec_from_file_location("tbf_local_sync", TOOLS_DIR / "tbf_local_sync.py")
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

LIG_SRC = REPO_ROOT / "docs" / "data" / "lig-basketbol.json"
BASE_PREFIX = "/webapi-service/api"

# ---------------------------------------------------------------------------
# Sentetik TBF verisi
# ---------------------------------------------------------------------------
CANON_TEAMS = [
    "Bahçeşehir Koleji", "Fenerbahçe", "Anadolu Efes", "Türk Telekom", "Beşiktaş", "Galatasaray",
    "Aliağa Petkim", "Karşıyaka", "Bioteknokent Körfez", "Tofaş", "Trabzonspor", "Yukatel Denizli",
    "Bandırma", "Glint Çayırova", "Esenler Erokspor", "Bursaspor",
]
TBF_NAME = {
    "Bahçeşehir Koleji": "BAHÇEŞEHİR KOLEJİ",
    "Fenerbahçe": "FENERBAHÇE BEKO",
    "Anadolu Efes": "ANADOLU EFES",
    "Türk Telekom": "TÜRK TELEKOM",
    "Beşiktaş": "BEŞİKTAŞ FUTBOL A.Ş.",
    "Galatasaray": "GALATASARAY MCT TECHNIC",
    "Aliağa Petkim": "ALİAĞA PETKİM SPOR",
    "Karşıyaka": "KARŞIYAKA",
    "Bioteknokent Körfez": "BİOTEKNOKENT KÖRFEZ BELEDİYESİ",
    "Tofaş": "TOFAŞ",
    "Trabzonspor": "TRABZONSPOR",
    "Yukatel Denizli": "YUKATEL DENİZLİ BASKET",
    "Bandırma": "PİZZABULLS BORDO BANDIRMA",
    "Glint Çayırova": "GLİNT ÇAYIROVA BELEDİYESİ",
    "Esenler Erokspor": "ESENLER EROKSPOR",
    "Bursaspor": "BURSASPOR",
}

FIRST_POOL = ["Ahmet", "Mehmet", "Can", "Kerem", "Emir", "Burak", "Kaan", "Efe", "Mert", "Onur",
              "Hakan", "Serkan", "Tolga", "Barış", "Deniz", "Arda", "Yusuf", "Ozan", "Sinan", "Cem"]
LAST_POOL = ["Yılmaz", "Demir", "Kaya", "Çelik", "Şahin", "Yıldız", "Yıldırım", "Öztürk", "Aydın",
             "Özdemir", "Arslan", "Doğan", "Kılıç", "Aslan", "Çetin", "Kara", "Koç", "Kurt", "Özkan", "Şimşek"]


def _row(name, mins="20:00", starter=True, pts=0, p2m=0, p2a=0, p3m=0, p3a=0, ftm=0, fta=0,
         reb=0, ast=0, stl=0, blk=0, to=0, pf=0, pir=0, pid=0):
    return {
        "minutesPlayed": mins, "points": pts,
        "twoPointShots": p2m, "twoPointShotAttempts": p2a,
        "threePointShots": p3m, "threePointShotAttempts": p3a,
        "freeThrows": ftm, "freeThrowAttempts": fta,
        "totalRebounds": reb, "assists": ast, "steals": stl, "blocks": blk,
        "turnovers": to, "fouls": pf, "efficiency": pir,
        "playerId": pid, "playerName": name, "jerseyNumber": "0", "image": "",
        "isHome": True, "isActive": False, "isStarter": starter, "pno": 0, "caption": False, "teamName": "",
    }


def _team_total(pts, p2m, p2a, p3m, p3a, ftm, fta, reb, ast, stl, blk, to, pf, pir):
    return {
        "minutesPlayed": "200:00", "points": pts, "shotAttempts": p2a + p3a,
        "successfulShots": p2m + p3m, "twoPointShots": p2m, "twoPointPercentage": 0,
        "threePointShots": p3m, "threePointPercentage": 0, "freeThrows": ftm, "freeThrowPercentage": 0,
        "freeThrowAttempts": fta, "offensiveRebounds": 0, "defensiveRebounds": reb, "totalRebounds": reb,
        "assists": ast, "blocks": blk, "steals": stl, "turnovers": to, "fouls": pf, "plusMinus": "",
        "efficiency": pir, "twoPointShotAttempts": p2a, "threePointShotAttempts": p3a,
        "rivalFoul": 0, "blocksReceived": 0, "playerId": 0, "playerName": "", "jerseyNumber": "",
    }


# 346279 numaralı gerçek maçtan (wehoop fixture) alınmış kutu skoru: TOFAŞ 90 – 89 Bandırma
G1_HOME = [
    ("homeTopFive", "Yiğitcan Saybir", "25:19", True, 18, 6, 8, 1, 6, 3, 4, 2, 1, 1, 1, 3, 3, 12, 196413),
    ("homeTopFive", "Terrell Carter II", "18:07", True, 6, 2, 3, 0, 0, 2, 2, 3, 0, 1, 2, 1, 5, 10, 485299),
    ("homeTopFive", "Efe Postel", "17:40", True, 5, 0, 0, 1, 4, 2, 2, 2, 0, 0, 0, 0, 1, 4, 389934),
    ("homeTopFive", "Bryce Jones", "24:59", True, 15, 3, 4, 0, 1, 9, 9, 3, 6, 3, 0, 4, 0, 21, 778401),
    ("homeTopFive", "Gabe Brown", "27:32", True, 9, 3, 3, 1, 6, 0, 0, 4, 1, 2, 1, 0, 2, 12, 778398),
    ("homeBenchPlayers", "Sadık Kabaca", "18:17", False, 3, 0, 0, 1, 5, 0, 0, 5, 3, 0, 0, 3, 3, 4, 227173),
    ("homeBenchPlayers", "Jamuni McNeace", "19:04", False, 11, 5, 7, 0, 0, 1, 2, 6, 0, 0, 0, 0, 3, 14, 508900),
    ("homeBenchPlayers", "Zach Nutall", "25:45", False, 15, 2, 2, 2, 7, 5, 7, 2, 0, 2, 1, 5, 3, 8, 778402),
    ("homeBenchPlayers", "Tre'shawn Thurman", "0:00", False, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 736069),
    ("homeBenchPlayers", "Emirhan Serbest", "0:00", False, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 434482),
    ("homeBenchPlayers", "Shavar Reynolds Jr.", "17:32", False, 8, 3, 5, 0, 3, 2, 2, 2, 2, 0, 0, 1, 4, 6, 778399),
    ("homeBenchPlayers", "Leon Apaydın", "5:45", False, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 3, 1, 197570),
]
G1_AWAY = [
    ("awayTopFive", "Ty Gordon", "18:10", True, 5, 2, 2, 0, 2, 1, 1, 0, 4, 1, 0, 3, 2, 5, 666515),
    ("awayTopFive", "Berk Demir", "10:52", True, 2, 1, 1, 0, 0, 0, 0, 3, 0, 0, 0, 0, 3, 5, 109611),
    ("awayTopFive", "Boubacar Toure", "14:59", True, 8, 2, 3, 0, 0, 4, 7, 8, 0, 0, 0, 1, 2, 11, 512379),
    ("awayTopFive", "Damien Jefferson", "24:07", True, 8, 1, 1, 2, 5, 0, 0, 2, 1, 3, 0, 3, 1, 8, 667625),
    ("awayTopFive", "Quentin Peterson", "31:19", True, 31, 6, 9, 4, 7, 7, 11, 3, 4, 1, 0, 8, 4, 21, 501076),
    ("awayBenchPlayers", "Okben Ulubay", "27:12", False, 3, 0, 3, 1, 5, 0, 2, 5, 5, 0, 0, 2, 4, 2, 130898),
    ("awayBenchPlayers", "Edon Maxhuni", "22:59", False, 12, 2, 7, 2, 6, 2, 2, 5, 1, 1, 0, 1, 0, 9, 704476),
    ("awayBenchPlayers", "Kadir Bayram", "6:06", False, 3, 0, 0, 0, 0, 3, 4, 0, 1, 0, 0, 0, 1, 3, 106461),
    ("awayBenchPlayers", "Özgür Şahin", "0:00", False, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 85925),
    ("awayBenchPlayers", "Peyton Aldridge", "20:50", False, 0, 0, 1, 0, 1, 0, 0, 3, 2, 2, 0, 1, 3, 4, 473261),
    ("awayBenchPlayers", "Mehmet Oğuzhan Kızıl", "0:00", False, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 307500),
    ("awayBenchPlayers", "Zach Hankins", "23:26", False, 17, 6, 6, 0, 0, 5, 6, 7, 0, 2, 0, 1, 4, 24, 778310),
]


def make_game1_box():
    d = {"matchId": None, "homeTopFive": [], "awayTopFive": [], "homeBenchPlayers": [], "awayBenchPlayers": []}
    for grp, name, mins, st, pts, p2m, p2a, p3m, p3a, ftm, fta, reb, ast, stl, blk, to, pf, pir, pid in G1_HOME + G1_AWAY:
        d[grp].append(_row(name, mins, st, pts, p2m, p2a, p3m, p3a, ftm, fta, reb, ast, stl, blk, to, pf, pir, pid))
    d["homeTeamTotal"] = _team_total(90, 24, 32, 6, 32, 24, 28, 33, 13, 9, 5, 17, 27, 92)
    d["awayTeamTotal"] = _team_total(89, 20, 33, 9, 26, 22, 33, 40, 18, 10, 0, 22, 24, 92)
    return {"data": d, "isSuccess": True, "message": "Success", "problemDetails": None}


def make_game2_box():
    """346300: TOFAŞ 70 – 75 Fenerbahçe. Shavar Reynolds (son eksiz) aynı takımda G1'deki
    'Shavar Reynolds Jr.' ile birleşmeli (m=2, gs=1). Ayrıca DNP satırı var."""
    d = {"matchId": None, "homeTopFive": [], "awayTopFive": [], "homeBenchPlayers": [], "awayBenchPlayers": []}
    home = [
        ("homeTopFive", "Shavar Reynolds", "20:00", True, 10, 2, 4, 1, 3, 3, 4, 3, 2, 1, 0, 1, 2, 10),
        ("homeTopFive", "Quentin Peterson", "25:00", True, 12, 4, 6, 1, 4, 1, 2, 2, 3, 1, 0, 2, 1, 12),
        ("homeTopFive", "Zach Nutall", "21:00", True, 15, 3, 5, 3, 6, 0, 0, 3, 1, 1, 0, 1, 2, 14),
        ("homeTopFive", "Ty Gordon", "18:00", True, 8, 1, 3, 2, 4, 0, 0, 2, 4, 0, 0, 2, 1, 8),
        ("homeTopFive", "Berk Demir", "12:00", True, 4, 2, 2, 0, 0, 0, 0, 3, 0, 0, 0, 0, 2, 4),
        ("homeBenchPlayers", "Okben Ulubay", "15:00", False, 5, 1, 2, 1, 2, 0, 0, 2, 1, 0, 0, 1, 1, 5),
        ("homeBenchPlayers", "Edon Maxhuni", "18:00", False, 9, 0, 3, 3, 5, 0, 0, 3, 2, 1, 0, 0, 2, 9),
        ("homeBenchPlayers", "Kadir Bayram", "5:00", False, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0),
        ("homeBenchPlayers", "Peyton Aldridge", "15:00", False, 2, 1, 2, 0, 1, 0, 0, 4, 1, 0, 0, 1, 2, 2),
        ("homeBenchPlayers", "Zach Hankins", "20:00", False, 13, 5, 7, 0, 0, 3, 4, 6, 0, 1, 1, 1, 3, 14),
        ("homeBenchPlayers", "Emirhan Serbest", "0:00", False, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
    ]
    away = [
        ("awayTopFive", "Nigel Hayes", "22:00", True, 18, 5, 8, 2, 4, 2, 2, 6, 2, 1, 0, 1, 2, 18),
        ("awayTopFive", "Wade Baldwin IV", "24:00", True, 20, 4, 7, 2, 5, 6, 7, 4, 5, 2, 0, 2, 3, 20),
        ("awayTopFive", "Marko Guduric", "20:00", True, 12, 2, 4, 2, 5, 2, 2, 3, 3, 1, 0, 1, 2, 12),
        ("awayTopFive", "Tarik Biberovic", "18:00", True, 10, 2, 3, 2, 4, 0, 0, 3, 1, 0, 0, 1, 1, 10),
        ("awayTopFive", "Sertac Sanli", "16:00", True, 8, 3, 5, 0, 1, 2, 2, 5, 0, 0, 2, 1, 3, 8),
        ("awayBenchPlayers", "Melih Mahmutoglu", "12:00", False, 5, 1, 1, 1, 3, 0, 0, 1, 1, 0, 0, 0, 1, 5),
        ("awayBenchPlayers", "Nicolo Melli", "15:00", False, 5, 1, 2, 1, 2, 0, 0, 4, 2, 1, 0, 0, 2, 5),
        ("awayBenchPlayers", "Devon Hall", "10:00", False, 4, 1, 2, 0, 1, 2, 2, 2, 1, 0, 0, 0, 1, 4),
        ("awayBenchPlayers", "Yigit Mestoglu", "4:00", False, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
        ("awayBenchPlayers", "Nate Sestina", "0:00", False, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0),
    ]
    for grp, name, mins, st, pts, p2m, p2a, p3m, p3a, ftm, fta, reb, ast, stl, blk, to, pf, pir in home + away:
        d[grp].append(_row(name, mins, st, pts, p2m, p2a, p3m, p3a, ftm, fta, reb, ast, stl, blk, to, pf, pir))
    d["homeTeamTotal"] = _team_total(70, 19, 33, 8, 25, 8, 10, 28, 15, 7, 1, 9, 16, 78)
    d["awayTeamTotal"] = _team_total(75, 18, 30, 8, 21, 15, 18, 28, 15, 5, 2, 7, 15, 84)
    return {"data": d, "isSuccess": True, "message": "Success", "problemDetails": None}


def _simple_players(team_idx, team_pts, side):
    """5 oyuncu × 2 takım için basit ama tutarlı kutu satırları üretir."""
    pts_share = [team_pts // 5 + (1 if i < team_pts % 5 else 0) for i in range(5)]
    rows = []
    for i, pts in enumerate(pts_share):
        fn = FIRST_POOL[(team_idx * 3 + i) % len(FIRST_POOL)]
        ln = LAST_POOL[(team_idx * 5 + i * 2) % len(LAST_POOL)]
        p2 = pts // 2
        ft = pts - 2 * p2
        rows.append(_row(f"{fn} {ln}", "20:00", i < 5, pts, p2, p2 + 1, 0, 1, ft, max(ft, 0), 3, 2, 1, 0, 1, 2, pts + 2 - max(0, (p2 + 1) - p2)))
    return rows


def build_dataset():
    """schedule (hafta→maçlar) ve boxes (matchId→kutu) üretir."""
    schedule = []
    boxes = {}
    mid = 346279

    def add_match(week, home, away, hs, as_, status=1, date="2026-09-25T19:00:00", venue="Salon", city="İSTANBUL"):
        nonlocal mid
        m = {
            "matchId": float(mid), "activityName": "BSL 2026-2027", "activityId": 22214.0,
            "activityDisplayName": "Türkiye Sigorta Basketbol Süper Ligi", "activityCode": "bsl",
            "seasonId": 174.0, "season": "2026-2027", "matchDate": date, "matchDateOnly": date[:10],
            "matchTime": date[11:16], "week": week, "halfValue": "1",
            "homeTeam": {"id": 1.0, "name": TBF_NAME[home], "score": str(hs) if hs is not None else "", "isHome": True},
            "awayTeam": {"id": 2.0, "name": TBF_NAME[away], "score": str(as_) if as_ is not None else "", "isHome": False},
            "youtubeLink": "", "broadcastChannel": "beINSports", "isFavorite": False, "cinsiyet": "Erkek",
            "matchStatusId": float(status), "salonAdi": venue, "matchCode": f"M{mid}", "genuisId": "",
            "hasUzatma": False, "il": city,
        }
        schedule.append(m)
        mid += 1
        return int(m["matchId"])

    # --- Hafta 1: 8 maç (16 takım) ---
    # Ayrıntılı gerçek maç: TOFAŞ 90 – 89 Bandırma
    m1 = add_match("1. Hafta", "Tofaş", "Bandırma", 90, 89, date="2026-09-25T19:00:00", venue="Tofaş Spor Salonu", city="BURSA")
    boxes[m1] = make_game1_box()
    assert m1 == 346279

    pairs = [
        ("Beşiktaş", "Fenerbahçe", 80, 76),
        ("Anadolu Efes", "Galatasaray", 88, 70),
        ("Türk Telekom", "Bahçeşehir Koleji", 71, 79),
        ("Aliağa Petkim", "Karşıyaka", 85, 80),
        ("Bioteknokent Körfez", "Trabzonspor", 66, 74),
        ("Yukatel Denizli", "Glint Çayırova", 90, 81),
        ("Esenler Erokspor", "Bursaspor", 77, 77 - 0),  # 77-77 değil: aşağıda düzeltiliyor
    ]
    pairs[-1] = ("Esenler Erokspor", "Bursaspor", 77, 69)
    team_index = {t: i for i, t in enumerate(CANON_TEAMS)}
    schedule_week1 = []
    for ht, at, hs, as_ in pairs:
        m = add_match("1. Hafta", ht, at, hs, as_, date="2026-09-26T13:00:00")
        mi = int(m)
        schedule_week1.append((mi, ht, at, hs, as_))
        d = {"matchId": None, "homeTopFive": _simple_players(team_index[ht], hs, "home"),
             "awayTopFive": _simple_players(team_index[at], as_, "away"),
             "homeBenchPlayers": [], "awayBenchPlayers": []}
        d["homeTeamTotal"] = _team_total(hs, hs // 2, hs // 2 + 2, 0, 2, hs % 2, max(1, hs % 2), 25, 12, 6, 2, 10, 15, 80)
        d["awayTeamTotal"] = _team_total(as_, as_ // 2, as_ // 2 + 2, 0, 2, as_ % 2, max(1, as_ % 2), 25, 12, 6, 2, 10, 15, 80)
        boxes[mi] = {"data": d, "isSuccess": True, "message": "Success", "problemDetails": None}

    # --- Hafta 2: TOFAŞ 70 – 75 Fenerbahçe (Reynolds kopya birleşme testi) ---
    m2 = add_match("2. Hafta", "Tofaş", "Fenerbahçe", 70, 75, date="2026-10-03T15:30:00")
    boxes[m2] = make_game2_box()

    # Ayrıntılı G1 kutusunda 'data' sarmalı var; resmi yanıt da öyle gelir
    boxes[m2] = {"data": boxes[m2]["data"], "isSuccess": True, "message": "Success", "problemDetails": None}

    # --- Hafta 13: 3 yaklaşan maç (durum 4, 4, 19) ---
    u1 = add_match("13. Hafta", "Beşiktaş", "Fenerbahçe", None, None, status=4,
                   date="2026-12-27T13:00:00", venue="Sinan Erdem Spor Salonu", city="İSTANBUL")
    u2 = add_match("13. Hafta", "Aliağa Petkim", "Tofaş", None, None, status=19, date="", venue="", city="")
    u3 = add_match("13. Hafta", "Karşıyaka", "Türk Telekom", None, None, status=4, date="2026-12-20T15:30:00",
                   venue="Karşıyaka Arena", city="İZMİR")
    upcoming_ids = [u1, u2, u3]

    weeks = [{"sezon_Hafta": str(i), "devre_ID": 1.0, "devre_Deger": None, "display_Text": f"Hafta {i}", "isCurrentWeek": i == 13}
             for i in range(1, 14)]
    return {"weeks": weeks, "schedule": schedule, "boxes": boxes, "upcoming_ids": upcoming_ids, "played_ids": [int(m["matchId"]) for m in schedule if int(m["matchStatusId"]) == 1]}


DATA = build_dataset()


# ---------------------------------------------------------------------------
# Mock HTTP sunucusu
# ---------------------------------------------------------------------------
class MockHandler(BaseHTTPRequestHandler):
    server_version = "TBFMock/1.0"

    def log_message(self, *args):  # sessiz
        pass

    def _send(self, status, body, ctype="application/json; charset=utf-8", extra=None):
        data = body.encode("utf-8") if isinstance(body, str) else body
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(data)

    def _cloudflare(self):
        html = ("<!DOCTYPE html><html><head><title>Attention Required! | Cloudflare</title></head>"
                "<body><h1>Sorry, you have been blocked</h1><p>Cloudflare Ray ID: 0000</p></body></html>")
        self._send(403, html, "text/html; charset=UTF-8", {"Server": "cloudflare", "cf-ray": "0000"})

    def do_GET(self):
        srv = self.server
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        qs = urllib.parse.parse_qs(parsed.query)
        mode = getattr(srv, "mode", "ok")
        srv.requests.append(path + ("?" + parsed.query if parsed.query else ""))

        if mode == "blocked":
            self._cloudflare(); return
        if mode == "cf_on_box" and path.endswith("/mac-istatistik"):
            self._cloudflare(); return
        if not path.startswith(BASE_PREFIX):
            self._send(404, json.dumps({"isSuccess": False, "message": "not found"})); return

        if path.endswith("/League/get-league-weeks"):
            self._send(200, json.dumps({"data": DATA["weeks"], "isSuccess": True, "message": "Success", "problemDetails": None}))
            return

        if path.endswith("/Match/get-all-matches-for-filter"):
            act = (qs.get("ActivityId") or qs.get("activityId") or ["22214"])[0]
            if str(act) != "22214":
                self._send(200, json.dumps({"data": [], "count": 0, "isSuccess": True})); return
            wk = (qs.get("WeekFilter") or qs.get("hafta") or qs.get("week") or [None])[0]
            rows = [m for m in DATA["schedule"] if wk is None or str(m["week"]).split(".")[0].strip() == str(wk)]
            self._send(200, json.dumps({"data": rows, "count": len(rows), "pageNumber": 1, "pageCount": 1,
                                        "hasPreviousPage": False, "hasNextPage": False, "isSuccess": True,
                                        "message": "Success", "problemDetails": None}, ensure_ascii=False))
            return

        if path.endswith("/Match/mac-istatistik") or path.endswith("/Match/mac-header"):
            if mode == "legacy_params" and "matchId" in qs:
                self._send(400, json.dumps({"isSuccess": False, "message": "matchId desteklenmiyor", "problemDetails": {"detail": "use match_id"}}))
                return
            raw_mid = (qs.get("matchId") or qs.get("match_id") or [None])[0]
            try:
                mid = int(float(raw_mid))
            except (TypeError, ValueError):
                self._send(400, json.dumps({"isSuccess": False, "message": "matchId gerekli"})); return
            if mid in DATA["boxes"]:
                if path.endswith("/mac-istatistik"):
                    self._send(200, json.dumps(DATA["boxes"][mid], ensure_ascii=False))
                else:
                    m = next(x for x in DATA["schedule"] if int(x["matchId"]) == mid)
                    hdr = {"data": {"matchDateTime": m["matchDate"], "homeTeam": {"teamName": m["homeTeam"]["name"]},
                                    "awayTeam": {"teamName": m["awayTeam"]["name"]},
                                    "homeTeamScore": m["homeTeam"]["score"], "awayTeamScore": m["awayTeam"]["score"],
                                    "faaliyetId": 22214.0, "seasonId": 174.0, "matchStatusId": 1, "players": []},
                           "isSuccess": True}
                    self._send(200, json.dumps(hdr, ensure_ascii=False))
                return
            self._send(404, json.dumps({"isSuccess": False, "message": "maç yok"})); return

        self._send(404, json.dumps({"isSuccess": False, "message": "bilinmeyen uç nokta"}))


class MockServer:
    def __init__(self, mode="ok"):
        self.httpd = ThreadingHTTPServer(("127.0.0.1", 0), MockHandler)
        self.httpd.mode = mode
        self.httpd.requests = []
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)

    @property
    def base_url(self):
        host, port = self.httpd.server_address
        return f"http://{host}:{port}{BASE_PREFIX}"

    @property
    def requests(self):
        return self.httpd.requests

    def __enter__(self):
        self.thread.start()
        return self

    def __exit__(self, *exc):
        self.httpd.shutdown()
        self.httpd.server_close()


def _sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


class TbfLocalSyncTests(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="tbf-sync-test-"))
        self.out = self.tmp / "docs" / "data"
        self.out.mkdir(parents=True)
        self.cache = self.tmp / "tools" / ".tbf-cache"
        self.summary = self.tmp / "tools" / "tbf-last-run.json"
        self.lig = self.out / "lig-basketbol.json"
        shutil.copyfile(LIG_SRC, self.lig)
        self.orig = json.loads(self.lig.read_text(encoding="utf-8"))
        self.orig_sha = _sha(self.lig)

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def _run(self, mode="ok", **kw):
        with MockServer(mode) as srv:
            args = dict(out_dir=self.out, cache_dir=self.cache, summary_path=self.summary,
                        base_url=srv.base_url, interval=0.0, log=lambda *a, **k: None)
            args.update(kw)
            summary, code = mod.run_sync(**args)
            return summary, code, list(srv.requests)

    # ---------- 1. Birim testleri: ad ve takım normalleştirme ----------
    def test_name_normalization(self):
        self.assertEqual(mod.to_first_last("Yiğitcan Saybir"), "Yiğitcan Saybir")
        self.assertEqual(mod.to_first_last("REYNOLDS SHAVAR JR."), "Shavar Reynolds Jr.")
        self.assertEqual(mod.to_first_last("SAYBIR YIGITCAN"), "Yigitcan Saybir")
        self.assertEqual(mod.to_first_last("LAST, FIRST"), "First Last")
        self.assertEqual(mod.to_first_last("THURMAN, TRE'SHAWN"), "Tre'Shawn Thurman")
        self.assertEqual(mod.to_first_last("Terrell Carter II"), "Terrell Carter II")
        self.assertEqual(mod.to_first_last("QUENTIN PETERSON"), "Quentin Peterson")
        self.assertEqual(mod.identity_key("Shavar Reynolds Jr."), mod.identity_key("Shavar Reynolds"))
        self.assertTrue(mod.names_likely_same("Shavar Reynolds Jr.", "Shavar Reynolds"))
        self.assertFalse(mod.names_likely_same("Zach Nutall", "Zach Hankins"))

    def test_canonical_team(self):
        known = CANON_TEAMS
        self.assertEqual(mod.canonical_team("PİZZABULLS BORDO BANDIRMA", known), "Bandırma")
        self.assertEqual(mod.canonical_team("BEŞİKTAŞ FUTBOL A.Ş.", known), "Beşiktaş")
        self.assertEqual(mod.canonical_team("FENERBAHÇE BEKO", known), "Fenerbahçe")
        self.assertEqual(mod.canonical_team("ALİAĞA PETKİM SPOR", known), "Aliağa Petkim")
        self.assertEqual(mod.canonical_team("GLİNT ÇAYIROVA BELEDİYESİ", known), "Glint Çayırova")
        self.assertEqual(mod.canonical_team("BİOTEKNOKENT KÖRFEZ BELEDİYESİ", known), "Bioteknokent Körfez")
        self.assertEqual(mod.canonical_team("YUKATEL DENİZLİ BASKET", known), "Yukatel Denizli")
        self.assertEqual(mod.canonical_team("TÜRK TELEKOM", known), "Türk Telekom")
        self.assertEqual(mod.canonical_team("TOFAŞ", known), "Tofaş")
        # bilinmeyen takım korunur (başlık biçiminde)
        self.assertEqual(mod.canonical_team("YENİ TAKIM SK", known), "Yeni Takim Sk")

    def test_date_conversion(self):
        self.assertEqual(mod.tbf_date_to_iso("2026-12-27T13:00:00"), "2026-12-27T13:00:00+03:00")
        self.assertIsNone(mod.tbf_date_to_iso(""))
        self.assertIsNone(mod.tbf_date_to_iso("1900-01-01T00:00:00"))
        self.assertEqual(mod.parse_minutes("25:19"), 25 + 19 / 60)
        self.assertEqual(mod.parse_minutes("0:00"), 0)

    # ---------- 2. Tam senkronizasyon ----------
    def test_full_sync(self):
        summary, code, reqs = self._run()
        self.assertEqual(code, 0, summary)
        self.assertEqual(summary["status"], "ok")
        self.assertTrue(summary["wrote"])
        new = json.loads(self.lig.read_text(encoding="utf-8"))
        bsl, old_bsl = new["bsl"], self.orig["bsl"]

        # EuroLeague bloğu, kulüpler, kadro, Excel kaynağı dokunulmamış
        self.assertEqual(new["el"], self.orig["el"])
        self.assertEqual(bsl["clubs"], old_bsl["clubs"])
        self.assertEqual(bsl["roster"], old_bsl["roster"])
        self.assertEqual(bsl["source"], old_bsl["source"])
        self.assertEqual(bsl["hash"], old_bsl["hash"])
        self.assertEqual(bsl["title"], old_bsl["title"])

        # --- Yaklaşan maçlar: 3 kayıt, tarihe göre sıralı, durum 4/19 ayrımı ---
        up = bsl["upcoming"]
        self.assertEqual(len(up), 3)
        self.assertEqual([u["id"] for u in up], [DATA["upcoming_ids"][2], DATA["upcoming_ids"][0], DATA["upcoming_ids"][1]])
        u_first, u_second, u_nodate = up
        self.assertEqual(u_first["week"], "13. Hafta")
        self.assertEqual(u_first["home"], "Karşıyaka")
        self.assertEqual(u_first["away"], "Türk Telekom")
        self.assertEqual(u_first["date"], "2026-12-20T15:30:00+03:00")
        self.assertEqual(u_first["status"], 4)
        self.assertEqual(u_first["statusText"], "Oynanmadı")
        self.assertEqual(u_first["venue"], "Karşıyaka Arena")
        self.assertEqual(u_second["home"], "Beşiktaş")
        self.assertEqual(u_second["away"], "Fenerbahçe")
        self.assertEqual(u_second["date"], "2026-12-27T13:00:00+03:00")
        self.assertEqual(u_nodate["home"], "Aliağa Petkim")
        self.assertEqual(u_nodate["away"], "Tofaş")
        self.assertIsNone(u_nodate["date"])
        self.assertEqual(u_nodate["status"], 19)
        self.assertEqual(u_nodate["statusText"], "Tarih bekliyor")
        # oynanan maç yaklaşanlarda yok
        self.assertNotIn(346279, [u["id"] for u in up])

        # --- Oynanan maç sayısı ---
        self.assertEqual(bsl["games"], 9)
        self.assertEqual(summary["games"], 9)
        self.assertIn("9 tamamlanan maç", bsl["note"])

        # --- Puan durumu: 16 takım, sıra hatası yok, puan = 2G+M ---
        st = bsl["standings"]
        self.assertEqual(len(st), 16)
        self.assertEqual([s["Sıra"] for s in st], list(range(1, 17)))
        by_team = {s["Takım"]: s for s in st}
        self.assertEqual(set(by_team), set(CANON_TEAMS))
        for s in st:
            self.assertEqual(s["Puan"], 2 * s["G"] + s["M"])
            self.assertEqual(s["Maç"], s["G"] + s["M"])
            self.assertEqual(s["Averaj"], s["Attığı"] - s["Yediği"])
        tofas = by_team["Tofaş"]
        self.assertEqual((tofas["Maç"], tofas["G"], tofas["M"], tofas["Attığı"], tofas["Yediği"], tofas["Averaj"], tofas["Puan"]),
                         (2, 1, 1, 160, 164, -4, 3))
        self.assertEqual((by_team["Fenerbahçe"]["G"], by_team["Fenerbahçe"]["M"], by_team["Fenerbahçe"]["Puan"]), (1, 1, 3))
        self.assertEqual((by_team["Beşiktaş"]["G"], by_team["Beşiktaş"]["M"], by_team["Beşiktaş"]["Puan"]), (1, 0, 2))
        self.assertEqual((by_team["Bandırma"]["G"], by_team["Bandırma"]["M"], by_team["Bandırma"]["Puan"]), (0, 1, 1))
        # sıralama: Puan azalan, Averaj azalan
        for a, b in zip(st, st[1:]):
            self.assertTrue(a["Puan"] > b["Puan"] or (a["Puan"] == b["Puan"] and a["Averaj"] >= b["Averaj"]))

        # --- Takım istatistikleri ---
        ts = {r["Takım"]: r for r in bsl["teamStats"]}
        self.assertEqual(len(ts), 16)
        self.assertEqual(ts["Tofaş"]["Maç"], 2)
        self.assertAlmostEqual(ts["Bandırma"]["Attığı / maç"], 89.0)
        self.assertAlmostEqual(ts["Bandırma"]["Yediği / maç"], 90.0)
        self.assertAlmostEqual(ts["Bandırma"]["Ribaund"], 40.0)
        self.assertAlmostEqual(ts["Bandırma"]["Asist"], 18.0)
        self.assertAlmostEqual(ts["Bandırma"]["2S %"], round(20 / 33, 4))
        self.assertAlmostEqual(ts["Bandırma"]["3S %"], round(9 / 26, 4))
        self.assertAlmostEqual(ts["Bandırma"]["SA %"], round(22 / 33, 4))

        # --- Oyuncular: kutu skoru toplama (Yiğitcan Saybir) ---
        players = bsl["players"]
        self.assertGreaterEqual(len(players), 50)
        names = [p["name"] for p in players]
        self.assertEqual(len(names), len(set((p["team"], p["name"]) for p in players)), "kopya oyuncu satırı kaldı")
        yigit = next(p for p in players if p["name"] == "Yiğitcan Saybir")
        self.assertEqual(yigit["team"], "Tofaş")
        self.assertEqual(yigit["m"], 1)
        self.assertEqual(yigit["gs"], 1)
        self.assertAlmostEqual(yigit["min"], round(25 + 19 / 60, 3), places=3)
        self.assertEqual(yigit["pts"], 18)
        self.assertEqual(yigit["p2m"], 6)
        self.assertEqual(yigit["p2a"], 8)
        self.assertEqual(yigit["p3m"], 1)
        self.assertEqual(yigit["p3a"], 6)
        self.assertEqual(yigit["ftm"], 3)
        self.assertEqual(yigit["fta"], 4)
        self.assertEqual(yigit["reb"], 2)
        self.assertEqual(yigit["ast"], 1)
        self.assertEqual(yigit["stl"], 1)
        self.assertEqual(yigit["blk"], 1)
        self.assertEqual(yigit["to"], 3)
        self.assertEqual(yigit["pf"], 3)
        self.assertEqual(yigit["pir"], 12)

        # DNP (0:00) oyuncular listeye girmez
        self.assertNotIn("Tre'shawn Thurman", names)
        self.assertNotIn("Emirhan Serbest", names)
        self.assertNotIn("Özgür Şahin", names)
        self.assertNotIn("Mehmet Oğuzhan Kızıl", names)
        self.assertNotIn("Nate Sestina", names)

        # Kopya birleşme: "Shavar Reynolds Jr." (G1) + "Shavar Reynolds" (G2) → tek satır, m=2, gs=1
        reyn = [p for p in players if "Reynolds" in p["name"]]
        self.assertEqual(len(reyn), 1)
        r = reyn[0]
        self.assertEqual(r["team"], "Tofaş")
        self.assertEqual(r["name"], "Shavar Reynolds Jr.")
        self.assertEqual(r["m"], 2)
        self.assertEqual(r["gs"], 1)
        self.assertAlmostEqual(r["pts"], round((8 + 10) / 2, 3), places=3)
        self.assertAlmostEqual(r["min"], round(((17 + 32 / 60) + 20) / 2, 3), places=3)
        self.assertAlmostEqual(r["pf"], round((4 + 2) / 2, 3), places=3)
        self.assertAlmostEqual(r["pir"], round((6 + 10) / 2, 3), places=3)

        # Tüm adlar "Adı Soyadı" biçiminde (yeniden sıralanmamış / büyük harf değil)
        import re as _re
        for p in players:
            self.assertRegex(p["name"], _re.compile(r"^[A-ZÇĞİÖŞÜ][^\s]+( [A-ZÇĞİÖŞÜa-zçğıöşü][^\s]*)+( (Jr\.|Sr\.|II|III|IV))?$"))
        self.assertIn("Quentin Peterson", names)

        # --- sync meta ---
        self.assertEqual(bsl["sync"]["source"], "tbf-local")
        self.assertEqual(bsl["sync"]["activityId"], 22214)
        self.assertEqual(bsl["sync"]["finishedGames"], 9)
        self.assertEqual(bsl["sync"]["upcomingCount"], 3)

        # --- özet dosyası ---
        s_file = json.loads(self.summary.read_text(encoding="utf-8"))
        self.assertEqual(s_file["status"], "ok")
        self.assertEqual(s_file["schedule"]["played"], 9)
        self.assertEqual(s_file["schedule"]["upcoming"], 3)
        self.assertTrue(s_file["wrote"])

        # --- istek aralığı: tüm haftalar + 9 kutu (+ hafta listesi); istek sayısı ---
        schedule_reqs = [r for r in reqs if "get-all-matches-for-filter" in r]
        box_reqs = [r for r in reqs if "mac-istatistik" in r]
        self.assertEqual(len(schedule_reqs), 13)  # 13 hafta
        self.assertEqual(len(box_reqs), 9)

        # --- ikinci çalıştırma: önbellek (kutu indirilmez), dosya değişmez ---
        sha_after_first = _sha(self.lig)
        summary2, code2, reqs2 = self._run()
        self.assertEqual(code2, 0)
        self.assertEqual(summary2["boxes"]["fetched"], 0)
        self.assertEqual(summary2["boxes"]["cached"], 9)
        self.assertFalse(summary2["wrote"])
        self.assertEqual(_sha(self.lig), sha_after_first)
        self.assertEqual([r for r in reqs2 if "mac-istatistik" in r], [])

    # ---------- 3. --fixtures-only ----------
    def test_fixtures_only(self):
        summary, code, reqs = self._run(fixtures_only=True)
        self.assertEqual(code, 0)
        self.assertEqual(summary["status"], "ok")
        self.assertEqual([r for r in reqs if "mac-istatistik" in r], [])
        new = json.loads(self.lig.read_text(encoding="utf-8"))
        bsl, old = new["bsl"], self.orig["bsl"]
        self.assertEqual(len(bsl["upcoming"]), 3)
        for k in ("games", "players", "standings", "teamStats", "note", "clubs", "roster"):
            self.assertEqual(bsl[k], old[k], f"fixtures-only {k} alanına dokunmamalı")
        self.assertEqual(new["el"], self.orig["el"])

    # ---------- 4. --dry-run ----------
    def test_dry_run(self):
        summary, code, _ = self._run(dry_run=True)
        self.assertEqual(code, 0)
        self.assertEqual(summary["status"], "dry-run")
        self.assertTrue(summary["wouldWrite"])
        self.assertEqual(_sha(self.lig), self.orig_sha)
        self.assertFalse(summary["wrote"])

    # ---------- 5. Cloudflare 403 ----------
    def test_cloudflare_blocked_message_and_no_write(self):
        buf = []
        with MockServer("blocked") as srv:
            summary, code = mod.run_sync(out_dir=self.out, cache_dir=self.cache, summary_path=self.summary,
                                         base_url=srv.base_url, interval=0.0, log=lambda *a, **k: buf.append(" ".join(str(x) for x in a)))
        self.assertEqual(code, 2)
        self.assertEqual(summary["status"], "blocked")
        self.assertFalse(summary["wrote"])
        self.assertEqual(_sha(self.lig), self.orig_sha, "Cloudflare hatasında lig-basketbol.json değişmemeli")
        self.assertFalse(self.cache.exists() and any(self.cache.iterdir()), "önbelleğe de yazılmamalı")
        msg = "\n".join(buf)
        for must in ("Cloudflare", "403", "Türkiye", "Kore", "bsl-sync.mjs", "DOKUNULMADI"):
            self.assertIn(must, msg)
        self.assertEqual(summary["error"], "cloudflare-403")

    # ---------- 6. Cloudflare kutuda (yarı yolda engel) → yine yazma yok ----------
    def test_cloudflare_on_box_keeps_file(self):
        summary, code, _ = self._run(mode="cf_on_box")
        self.assertEqual(code, 2)
        self.assertEqual(summary["status"], "blocked")
        self.assertEqual(_sha(self.lig), self.orig_sha)

    # ---------- 7. --limit: kısmi önbellek + sonraki çalıştırmada devam ----------
    def test_limit_then_resume(self):
        summary, code, _ = self._run(limit=2)
        self.assertEqual(code, 0)
        self.assertEqual(summary["status"], "ok")
        self.assertEqual(summary["boxes"]["fetched"], 2)
        self.assertEqual(summary["missingBoxes"], 7)
        new = json.loads(self.lig.read_text(encoding="utf-8"))
        # yalnızca upcoming güncellenir; istatistiklere dokunulmaz
        self.assertEqual(len(new["bsl"]["upcoming"]), 3)
        for k in ("games", "players", "standings", "teamStats"):
            self.assertEqual(new["bsl"][k], self.orig["bsl"][k])

        # ikinci çalıştırma: kalan 7 kutu indirilir, önbellekten 2 kullanılır
        summary2, code2, _ = self._run()
        self.assertEqual(code2, 0)
        self.assertEqual(summary2["boxes"]["cached"], 2)
        self.assertEqual(summary2["boxes"]["fetched"], 7)
        new2 = json.loads(self.lig.read_text(encoding="utf-8"))
        self.assertEqual(len(new2["bsl"]["standings"]), 16)
        self.assertEqual(new2["bsl"]["games"], 9)

    # ---------- 8. Parametre adı esnekliği (match_id / hafta) ----------
    def test_legacy_param_fallback(self):
        summary, code, reqs = self._run(mode="legacy_params")
        self.assertEqual(code, 0, summary)
        self.assertEqual(summary["boxes"]["fetched"], 9)
        new = json.loads(self.lig.read_text(encoding="utf-8"))
        self.assertEqual(new["bsl"]["games"], 9)
        self.assertTrue(any("match_id=" in r for r in reqs))

    # ---------- 9. Belirgin şekilde bozuk veri → üzerine yazma ----------
    def test_refuses_tiny_standings(self):
        # 16 takımlık lig verisi yerine sadece 2 oynanmış maç içeren sahte fikstür: kapsam guard'ı devreye girmeli
        # aggregate doğrudan çağrılarak sınanır
        sched2 = [m for m in DATA["schedule"] if int(m["matchId"]) in (DATA["played_ids"][0], DATA["played_ids"][-1])]
        boxes2 = {DATA["played_ids"][0]: DATA["boxes"][DATA["played_ids"][0]]["data"],
                  DATA["played_ids"][-1]: DATA["boxes"][DATA["played_ids"][-1]]["data"]}
        agg = mod.aggregate(sched2, boxes2, CANON_TEAMS)
        self.assertEqual(len(agg["standings"]), 3)  # Tofaş, Bandırma, Fenerbahçe → güvenlik eşiğinin altında
        with self.assertRaises(mod.TbfError):
            mod.merge_payload(self.orig, upcoming=[], agg=agg, meta={"activity_id": 22214, "season_id": 174})


if __name__ == "__main__":
    unittest.main(verbosity=2)
