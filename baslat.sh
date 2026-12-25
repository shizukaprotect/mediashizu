#!/bin/sh
# Copyright (C) 2026 shizukaprotect
# SPDX-License-Identifier: GPL-3.0-only
# MediaShizu'yu kurar, günceller ve başlatır (macOS ve Linux).
cd "$(dirname "$0")" || exit 1
say() { # say "Türkçe" "English": sistemin dilinde yazar
  case "${LC_ALL:-${LC_MESSAGES:-$LANG}}" in
    en | en[_.-]*) echo "$2" ;;
    *) echo "$1" ;;
  esac
}
if ! python3 -c 'import sys; sys.exit(sys.version_info < (3, 10))' 2>/dev/null; then
  say "Python 3.10 veya üstü gerekli: https://www.python.org/downloads/" "Python 3.10 or newer is needed: https://www.python.org/downloads/"
  exit 1
fi
if ! .venv/bin/python -m pip --version >/dev/null 2>&1; then # yarım kalmış kurulum baştan yapılır
  rm -rf .venv
  python3 -m venv .venv || { rm -rf .venv; say "Debian ve Ubuntu'da önce: sudo apt install python3-venv" "On Debian and Ubuntu, first run: sudo apt install python3-venv"; exit 1; }
fi
say "Bileşenler denetleniyor..." "Checking components..."
if ! .venv/bin/python -m pip install -q --disable-pip-version-check -U -r requirements.txt; then
  say "Güncelleme yapılamadı, kurulu sürümle deneniyor." "Could not update, trying the installed version."
fi
exec .venv/bin/python mediashizu.py "$@"
