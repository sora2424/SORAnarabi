@echo off
chcp 65001 >nul
setlocal
title SORAnarabi インストール / アップデート
set "REPO=sora2424/SORAnarabi"
set "ZIPURL=https://github.com/%REPO%/releases/latest/download/SORAnarabi-extension.zip"
set "DEST=%LOCALAPPDATA%\SORAnarabi"
set "TMPZIP=%TEMP%\SORAnarabi-extension.zip"
set "TMPDIR=%TEMP%\SORAnarabi-new"
set "MODE=install"
if exist "%DEST%\manifest.json" set "MODE=update"

echo.
echo  ==============================================
echo     SORAnarabi インストール / アップデート
echo  ==============================================
echo.
echo  1. 最新版をダウンロードしています...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ProgressPreference='SilentlyContinue'; [Net.ServicePointManager]::SecurityProtocol='Tls12'; try { Invoke-WebRequest -UseBasicParsing -Uri '%ZIPURL%' -OutFile '%TMPZIP%'; if (Test-Path '%TMPDIR%') { Remove-Item -Recurse -Force '%TMPDIR%' }; Expand-Archive -Path '%TMPZIP%' -DestinationPath '%TMPDIR%' -Force; exit 0 } catch { Write-Host $_.Exception.Message; exit 1 }"
if errorlevel 1 (
  echo.
  echo  [エラー] ダウンロードできませんでした。
  echo  インターネットにつながっているか確認して、もう一度ダブルクリックしてください。
  echo.
  pause
  exit /b 1
)
if not exist "%TMPDIR%\manifest.json" (
  echo  [エラー] ダウンロードしたファイルの中身が正しくありません。
  pause
  exit /b 1
)

echo  2. 決まった場所に入れています...
robocopy "%TMPDIR%" "%DEST%" /MIR /NFL /NDL /NJH /NJS /NP >nul
if errorlevel 8 (
  echo  [エラー] コピーに失敗しました。Chrome を閉じてからもう一度試してください。
  pause
  exit /b 1
)
del /q "%TMPZIP%" >nul 2>&1
rmdir /s /q "%TMPDIR%" >nul 2>&1
for /f "usebackq delims=" %%v in (`powershell -NoProfile -Command "(Get-Content -Raw '%DEST%\manifest.json' | ConvertFrom-Json).version"`) do set "VER=%%v"
echo     場所: %DEST%
echo     バージョン: %VER%
echo.

powershell -NoProfile -Command "Set-Clipboard -Value ($env:LOCALAPPDATA + '\SORAnarabi')"

set "HASCHROME="
set "HASEDGE="
reg query "HKCU\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe" >nul 2>&1 && set "HASCHROME=1"
reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe" >nul 2>&1 && set "HASCHROME=1"
reg query "HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe" >nul 2>&1 && set "HASEDGE=1"
reg query "HKCU\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe" >nul 2>&1 && set "HASEDGE=1"
set "BROWSER=edge"
if defined HASCHROME set "BROWSER=chrome"
if defined HASCHROME if defined HASEDGE (
  echo  どちらのブラウザで使いますか？
  echo     1 = Google Chrome
  echo     2 = Microsoft Edge
  choice /c 12 /n /m "  1 か 2 のキーを押してください: "
  if errorlevel 2 (set "BROWSER=edge") else (set "BROWSER=chrome")
  echo.
)
echo  3. 拡張機能のページを開きます...
if "%BROWSER%"=="chrome" (
  start "" chrome "chrome://extensions/"
) else (
  start "" msedge "edge://extensions/"
)
echo.
echo  ----------------------------------------------
if "%MODE%"=="update" (
  echo   アップデートの準備ができました！
  echo.
  echo   拡張機能のページで、SORAnarabi の「くるっと矢印」ボタン を押して、
  echo   SORAnarabi のタブを開き直せば完了です。
) else (
  echo   はじめてのインストールです。ガイドPDFの絵も見てね。
  echo.
  if "%BROWSER%"=="chrome" (
    echo   ^(1^) 右上の「デベロッパー モード」をオンにする
    echo   ^(2^) 左上の「パッケージ化されていない拡張機能を読み込む」を押す
  ) else (
    echo   ^(1^) 左側の下のほうの「開発者モード」をオンにする
    echo   ^(2^) 上のほうの「展開して読み込み」を押す
  )
  echo   ^(3^) 出てきた画面の上の場所の欄を押して Ctrl + V → Enter
  echo   ^(4^) 右下の「フォルダーの選択」を押す
  echo.
  echo   次からのアップデートは、このファイルをもう一度
  echo   ダブルクリックするだけです。
)
echo  ----------------------------------------------
echo.
pause
