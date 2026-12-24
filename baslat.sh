#!/bin/sh
# Copyright (C) 2026 shizukaprotect
# SPDX-License-Identifier: GPL-3.0-only
# MediaShizu'yu kurar, günceller ve başlatır (macOS ve Linux).
cd "$(dirname "$0")" || exit 1
if ! python3 -c 'import sys; sys.exit(sys.version_info < (3, 10))' 2>/dev/null; then
  echo "Python 3.10 veya üstü gerekli: https://www.python.org/downloads/"
  exit 1
fi
if ! .venv/bin/python -m pip --version >/dev/null 2>&1; then # yarım kalmış kurulum baştan yapılır
  rm -rf .venv
  python3 -m venv .venv || { rm -rf .venv; echo "Debian ve Ubuntu'da önce: sudo apt install python3-venv"; exit 1; }
fi
echo "Bileşenler denetleniyor..."
if ! .venv/bin/python -m pip install -q --disable-pip-version-check -U -r requirements.txt; then
  echo "Güncelleme yapılamadı, kurulu sürümle deneniyor."
fi
exec .venv/bin/python mediashizu.py "$@"
