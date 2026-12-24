#!/bin/sh
# Copyright (C) 2026 shizukaprotect
# SPDX-License-Identifier: GPL-3.0-only
# MediaShizu'yu Android'de Termux içinde kurar, günceller ve başlatır.
cd "$(dirname "$0")" || exit 1
if [ ! -d "$HOME/storage/downloads" ]; then
  echo "Önce termux-setup-storage yazıp dosya iznini ver, sonra yeniden dene."
  exit 1
fi
for tool in python ffmpeg node; do
  command -v "$tool" >/dev/null || { pkg install -y python ffmpeg nodejs || exit 1; break; }
done
echo "Bileşenler denetleniyor..."
# Derleme isteyen isteğe bağlı paketler atlanır; yt-dlp-ejs, yt-dlp'nin istediği sürümde kurulur.
if python -m pip install -q --disable-pip-version-check -U yt-dlp mutagen requests certifi; then
  EJS=$(python -c 'import importlib.metadata as m; print(next(r.split(";")[0].strip() for r in m.requires("yt-dlp") if r.startswith("yt-dlp-ejs")))')
  python -m pip install -q --disable-pip-version-check "${EJS:-yt-dlp-ejs}"
else
  echo "Güncelleme yapılamadı, kurulu sürümle deneniyor."
fi
command -v termux-wake-lock >/dev/null && termux-wake-lock
python mediashizu.py --tab
command -v termux-wake-unlock >/dev/null && termux-wake-unlock
