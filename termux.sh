#!/bin/sh
# Copyright (C) 2026 shizukaprotect
# SPDX-License-Identifier: GPL-3.0-only
# MediaShizu'yu Android'de Termux içinde kurar, günceller ve başlatır.
cd "$(dirname "$0")" || exit 1
# Termux'ta LANG hep İngilizcedir, telefonun kendi dili sorulur.
MEDIASHIZU_LANGUAGE=$(getprop persist.sys.locale 2>/dev/null)
export MEDIASHIZU_LANGUAGE="${MEDIASHIZU_LANGUAGE:-$(getprop ro.product.locale 2>/dev/null)}"
say() { # say "Türkçe" "English": telefonun dilinde yazar
  case "$MEDIASHIZU_LANGUAGE" in
    en | en[_.-]*) echo "$2" ;;
    *) echo "$1" ;;
  esac
}
if [ ! -d "$HOME/storage/downloads" ]; then
  say "Önce termux-setup-storage yazıp dosya iznini ver, sonra yeniden dene." "First run termux-setup-storage and allow file access, then try again."
  exit 1
fi
for tool in python ffmpeg node; do
  command -v "$tool" >/dev/null || { pkg install -y python ffmpeg nodejs || exit 1; break; }
done
say "Bileşenler denetleniyor..." "Checking components..."
# Derleme isteyen isteğe bağlı paketler atlanır; yt-dlp-ejs, yt-dlp'nin istediği sürümde kurulur.
if python -m pip install -q --disable-pip-version-check -U yt-dlp mutagen requests certifi; then
  EJS=$(python -c 'import importlib.metadata as m; print(next(r.split(";")[0].strip() for r in m.requires("yt-dlp") if r.startswith("yt-dlp-ejs")))')
  python -m pip install -q --disable-pip-version-check "${EJS:-yt-dlp-ejs}"
else
  say "Güncelleme yapılamadı, kurulu sürümle deneniyor." "Could not update, trying the installed version."
fi
command -v termux-wake-lock >/dev/null && termux-wake-lock
python mediashizu.py --tab
command -v termux-wake-unlock >/dev/null && termux-wake-unlock
