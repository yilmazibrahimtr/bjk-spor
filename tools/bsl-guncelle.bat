@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0.."
title BJK Spor - BSL Yerel TBF Guncellemesi

echo ============================================================
echo  BJK Spor - BSL Yerel TBF Guncellemesi (tools\tbf_local_sync.py)
echo ============================================================
echo.
echo  NOT: TBF sunucusu Turkiye disindaki IP'leri (Kore, VPN, veri merkezi)
echo  Cloudflare ile engeller. Bu araci Turkiye baglantisiyla calistirin.
echo.

set "PY="
where py >nul 2>nul
if not errorlevel 1 set "PY=py -3"
if not defined PY (
  where python >nul 2>nul
  if not errorlevel 1 set "PY=python"
)
if not defined PY (
  echo [HATA] Python 3 bulunamadi.
  echo        https://www.python.org/downloads/ adresinden kurun ve "Add python.exe to PATH" secin.
  echo.
  pause
  exit /b 1
)

%PY% tools\tbf_local_sync.py %*
if errorlevel 1 (
  echo.
  echo [HATA] Guncelleme tamamlanamadi. Mevcut docs\data\lig-basketbol.json dosyasina dokunulmadi.
  echo        Yukaridaki mesaji okuyun (ornek: Cloudflare engeli - Turkiye baglantisi gerekli).
  echo.
  pause
  exit /b 1
)

echo.
where node >nul 2>nul
if errorlevel 1 (
  echo [BILGI] Node.js bulunamadi; veri dogrulamasi (scripts\verify-data.mjs) atlandi.
) else (
  echo --- Veri dogrulamasi (node scripts\verify-data.mjs) ---
  node scripts\verify-data.mjs
  if errorlevel 1 (
    echo.
    echo [HATA] Veri dogrulamasi basarisiz. Degisiklikleri geri almak icin:
    echo        git checkout -- docs/data/lig-basketbol.json
    echo.
    pause
    exit /b 1
  )
)

echo.
set "ANS="
set /p "ANS=Degisiklikleri GitHub'a gondermek ister misiniz? (E/H): "
if /i "%ANS%"=="E" goto :push
if /i "%ANS%"=="EVET" goto :push
goto :done

:push
git add docs/data/lig-basketbol.json
git diff --cached --quiet
if errorlevel 1 (
  git commit -m "veri: BSL yerel TBF guncellemesi"
  if errorlevel 1 (
    echo [HATA] commit basarisiz.
    pause
    exit /b 1
  )
  git push origin main
  if errorlevel 1 (
    echo [HATA] push basarisiz. Internet baglantisini ve GitHub girisini kontrol edin.
    pause
    exit /b 1
  )
  echo [OK] Degisiklikler GitHub'a gonderildi.
) else (
  echo Degisiklik yok; commit atilmadi.
)

:done
echo.
echo Bitti.
pause
exit /b 0
