@echo off
chcp 65001 >nul
title MediaShizu
cd /d "%~dp0"
set "MEDIASHIZU_DIR=%~dp0"
set PY=py -3
%PY% --version >nul 2>&1 || set PY=python
%PY% -c "import sys; sys.exit(sys.version_info < (3, 10))" >nul 2>&1
if errorlevel 1 (
  echo Python 3.10 veya ustu gerekli / Python 3.10 or newer is needed: https://www.python.org/downloads/
  echo Kurulumda "Add python.exe to PATH" kutusunu isaretle / Tick "Add python.exe to PATH" during setup.
  pause
  exit /b 1
)
if not exist .venv\Scripts\python.exe (
  echo Ilk kurulum yapiliyor, birkac dakika surebilir / First setup, this can take a few minutes...
  %PY% -m venv .venv
  powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([IO.Path]::Combine([Environment]::GetFolderPath('Desktop'),'MediaShizu.lnk')); $s.TargetPath=$env:MEDIASHIZU_DIR+'baslat.bat'; $s.WorkingDirectory=$env:MEDIASHIZU_DIR; $s.IconLocation=$env:MEDIASHIZU_DIR+'mediashizu.ico'; $s.WindowStyle=7; $s.Save()" >nul 2>&1
)
echo Bilesenler denetleniyor / Checking components...
.venv\Scripts\python.exe -m pip install -q --disable-pip-version-check -U -r requirements.txt
if errorlevel 1 echo Guncelleme yapilamadi, kurulu surumle deneniyor / Could not update, trying the installed version.
.venv\Scripts\python.exe -c "import engine"
if errorlevel 1 (
  echo MediaShizu baslatilamadi, yukaridaki hatayi kontrol et / MediaShizu could not start, see the error above.
  pause
  exit /b 1
)
start "" .venv\Scripts\pythonw.exe mediashizu.py %*
