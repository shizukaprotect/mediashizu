# Copyright (C) 2026 shizukaprotect
# SPDX-License-Identifier: GPL-3.0-only
"""Atölye: inen dosyadan WhatsApp durumu, zil sesi, GIF, küçük video ve MP3 yapar."""
from __future__ import annotations

import os
import re
import shutil
import subprocess
import threading
from pathlib import Path

TOOLS = {
    "status": "Durum videosu",
    "ringtone": "Zil sesi",
    "gif": "GIF",
    "small": "Küçük video",
    "audio": "MP3",
    "effect": "Efektli ses",
}
# Oynatıcıdaki efektlerin dosyaya kaydedilen karşılıkları: ad, hız, ses süzgeci.
EFFECTS = {
    1: ("Yavaş", .85, "aecho=0.8:0.75:70|130|210:0.32|0.24|0.16"),
    2: ("Hızlı", 1.25, ""),
    3: ("8D", 1, "aformat=channel_layouts=stereo,apulsator=mode=sine:hz=0.1:amount=0.9,aecho=0.85:0.8:45:0.18"),
    4: ("Bas", 1, "volume=0.7,bass=g=9:f=95"),
}
FLAGS = {"creationflags": subprocess.CREATE_NO_WINDOW} if os.name == "nt" else {}
# Uzantısı video olan bir oynatma listesi FFmpeg'e başka yerel dosyaları okutabilir; yalnızca gerçek medya kapları açılır.
MEDIA_FORMATS = "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,mp3,aac,ac3,eac3,ogg,flac,wav,avi,flv,mpegts,mpeg,asf,gif"
SAFE_INPUT = ["-format_whitelist", MEDIA_FORMATS, "-protocol_whitelist", "file"]
# İndirme sonrası adımlar altyazı, kapak ve bilgi dosyası da açar; oynatma listeleri (hls, dash, concat) yine kapalıdır.
SAFE_EXTRAS = ["-format_whitelist", MEDIA_FORMATS + ",ffmetadata,srt,ass,webvtt,ttml,image2,mjpeg,jpeg_pipe,png_pipe,webp_pipe", "-protocol_whitelist", "file"]
MAX_PARTS = 20
PLACING = threading.Lock()
DANCE_SECONDS = 15
DANCE_FPS = 30


def effect_chain(value: int) -> list[str]:
    _, speed, effect = EFFECTS[value]
    return ["aresample=44100", *([f"asetrate={round(44100 * speed)}", "aresample=44100"] if speed != 1 else []), *([effect] if effect else []), "alimiter=limit=0.95"]


class StudioError(Exception):
    """Kullanıcıya gösterilebilecek hata."""


class Stopped(Exception):
    """Kullanıcı durdurdu."""


def probe(ffmpeg: str, source: Path) -> dict:
    text = subprocess.run([ffmpeg, "-hide_banner", *SAFE_INPUT, "-i", str(source)], capture_output=True, text=True,
                          errors="replace", stdin=subprocess.DEVNULL, timeout=60, **FLAGS).stderr
    length = re.search(r"Duration: (\d+):(\d+):([\d.]+)", text)
    if not length:
        raise StudioError("Dosya okunamadı.")
    # Ses dosyasına gömülü kapak resmi video sayılmaz.
    video = [line for line in text.splitlines() if " Video: " in line and "attached pic" not in line]
    return {
        "duration": int(length[1]) * 3600 + int(length[2]) * 60 + float(length[3]),
        "video": bool(video),
        "audio": " Audio: " in text,
    }


def jpeg_width(path: Path) -> int:
    """İlk karenin genişliği; bit hızı buna göre seçilir."""
    with path.open("rb") as file:
        head = file.read(65536)
    place = re.search(rb"\xff[\xc0-\xc2]..\x08(..)(..)", head, re.S)
    if not head.startswith(b"\xff\xd8") or not place:
        raise StudioError("Kareler okunamadı.")
    return int.from_bytes(place[2], "big")


def free_name(folder: Path, stem: str, ending: str) -> Path:
    for number in range(1, 1000):
        path = folder / f"{stem}{f' ({number})' if number > 1 else ''}{ending}"
        if not path.exists():
            return path
    raise StudioError("Dosya adı bulunamadı.")


def check(tool: object, start: object, value: object) -> tuple[str, float, int]:
    if tool not in TOOLS:
        raise StudioError("Bilinmeyen işlem.")
    if isinstance(start, bool) or not isinstance(start or 0, (int, float)) or not 0 <= (start or 0) < 1e6:
        raise StudioError("Başlangıç geçersiz.")
    allowed = {"status": (30, 60, 90), "ringtone": (15, 30, 40), "gif": (3, 5, 8), "small": (8, 16, 25, 50), "audio": (0,), "effect": tuple(EFFECTS)}[tool]
    if value not in allowed:
        raise StudioError("Seçim geçersiz.")
    return tool, float(start or 0), value


def make(ffmpeg: str, source: Path, folder: Path, work: Path, tool: str, start: float, value: int, progress, stopped, stem: str = "", sound: Path | None = None) -> list[Path]:
    """İşlemi yapar ve oluşan dosyaları döndürür. Yarım dosyalar hedef klasöre hiç girmez."""
    # Dans videosunun kaynağı arka arkaya yazılmış karelerdir, süre bilgisi olmaz.
    info = {"duration": DANCE_SECONDS, "video": True, "audio": True} if tool == "dance" else probe(ffmpeg, source)
    if tool in ("status", "gif", "small") and not info["video"]:
        raise StudioError("Bu dosyada görüntü yok.")
    if tool in ("ringtone", "audio", "effect") and not info["audio"]:
        raise StudioError("Bu dosyada ses yok.")
    left = info["duration"] - (0 if tool == "dance" else start)
    if left < .5:
        raise StudioError("Başlangıç, kaydın sonundan önce olmalı.")
    work.mkdir(parents=True, exist_ok=True)
    folder.mkdir(parents=True, exist_ok=True)
    for old in work.iterdir():
        old.unlink()

    def run(arguments: list[str], length: float, base: float = 0, span: float = 100, inputs: list[str] | None = None) -> None:
        inputs = inputs or ["-ss", str(start), *SAFE_INPUT, "-i", str(source)]
        command = [ffmpeg, "-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-progress", "pipe:1", *inputs, *arguments]
        with open(work / "log.txt", "w+", encoding="utf-8", errors="replace") as log:
            process = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=log, stdin=subprocess.DEVNULL, text=True, **FLAGS)
            try:
                for line in process.stdout:
                    if stopped():
                        raise Stopped
                    if (done := re.match(r"out_time_us=(\d+)", line)) and length:
                        progress(base + min(1, int(done[1]) / 1e6 / length) * span)
                if process.wait():
                    log.seek(0)
                    raise StudioError("Dönüştürülemedi: " + (log.read().strip().splitlines() or ["bilinmeyen hata"])[-1][:200])
            finally:
                if process.poll() is None:
                    process.kill()
                    process.wait()
                process.stdout.close()

    stem = (stem or source.stem)[:120].encode("utf-8", "ignore")[:200].decode("utf-8", "ignore")  # dosya adı sınırı bayt sayar
    video = ["-map", "0:v:0", "-map", "0:a:0?", "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-c:a", "aac"]
    # Kısa kenar sınırlanır, küçük video büyütülmez; H.264 çift sayılı boyut ister.
    fit = lambda side: (f"scale='if(gt(iw,ih),-2,trunc(min({side},iw)/2)*2)':'if(gt(iw,ih),trunc(min({side},ih)/2)*2,-2)'")  # noqa: E731

    if tool == "status":
        length = min(left, value * MAX_PARTS)
        run([*video, "-t", str(length), "-vf", fit(720), "-crf", "25", "-maxrate", "2500k", "-bufsize", "5000k", "-b:a", "128k",
             "-force_key_frames", f"expr:gte(t,n_forced*{value})", "-f", "segment", "-segment_time", str(value),
             "-segment_time_delta", "0.05",  # tam sınırdaki kare yuvarlama yüzünden kaçmasın
             "-reset_timestamps", "1", "-segment_format_options", "movflags=+faststart", str(work / "p%03d.mp4")], length)
        made, name, ending = sorted(work.glob("p*.mp4")), f"{stem} - Durum", ".mp4"
    elif tool == "ringtone":
        length = min(left, value)
        fade = min(1.5, length / 4)
        run(["-vn", "-map", "0:a:0", "-t", str(length), "-af", f"afade=t=in:d=0.3,afade=t=out:st={length - fade}:d={fade}",
             "-c:a", "libmp3lame", "-b:a", "192k", str(work / "p.mp3")], length)
        made, name, ending = [work / "p.mp3"], f"{stem} - Zil sesi", ".mp3"
    elif tool == "gif":
        length = min(left, value)
        run(["-an", "-t", str(length), "-filter_complex",
             "[0:v:0]fps=12,scale='min(420,iw)':-2:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4",
             str(work / "p.gif")], length)
        made, name, ending = [work / "p.gif"], stem, ".gif"
    elif tool == "audio":
        run(["-vn", "-map", "0:a:0", "-c:a", "libmp3lame", "-b:a", "192k", str(work / "p.mp3")], left)
        made, name, ending = [work / "p.mp3"], stem, ".mp3"
    elif tool == "dance":
        chain = [*effect_chain(value)] if value else ["aresample=44100"]
        rate = min(50, max(8, 14 * (jpeg_width(source) / 1080) ** 2))  # Mbit/sn
        run(["-map", "0:v:0", "-map", "1:a:0", "-vf", "scale=out_range=tv,format=yuv420p", "-af", ",".join([*chain, f"afade=t=out:st={DANCE_SECONDS - .4}:d=0.4"]),
             "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-maxrate", f"{rate:.0f}M", "-bufsize", f"{rate * 2:.0f}M", "-c:a", "aac", "-b:a", "192k",
             "-t", str(DANCE_SECONDS), "-movflags", "+faststart", str(work / "p.mp4")], DANCE_SECONDS,
            inputs=["-framerate", str(DANCE_FPS), "-f", "mjpeg", "-i", str(source), "-stream_loop", "-1", "-ss", str(start), *SAFE_INPUT, "-i", str(sound)])
        made, name, ending = [work / "p.mp4"], f"{stem} - Shizu dansı", ".mp4"
    elif tool == "effect":
        title, speed, effect = EFFECTS[value]
        chain = effect_chain(value)
        run(["-vn", "-map", "0:a:0", "-af", ",".join(chain), "-c:a", "libmp3lame", "-b:a", "192k", str(work / "p.mp3")], left / speed)
        made, name, ending = [work / "p.mp3"], f"{stem} - {title}", ".mp3"
    else:
        target, result = value * 1024 * 1024, work / "p.mp4"
        sound = (96 if value > 8 else 64) * 1000 if info["audio"] else 0
        rate = target * 8 * .95 / left - sound
        for attempt in range(3):
            if rate < 90_000:
                raise StudioError(f"Kayıt {value} MB için çok uzun. Daha büyük bir boyut seç veya kısa bir bölümünü indir.")
            if not attempt:  # zaten küçük olan dosya büyütülmez
                rate = max(90_000, min(rate, source.stat().st_size * 8 / info["duration"] - sound))
            side = 1080 if rate > 3e6 else 720 if rate > 1.2e6 else 480 if rate > 5e5 else 360 if rate > 2.2e5 else 240
            run([*video, "-vf", fit(side), "-b:v", str(int(rate)), "-maxrate", str(int(rate * 1.15)), "-bufsize", str(int(rate * 2)),
                 "-b:a", str(sound or 64000), "-movflags", "+faststart", str(result)], left)
            if result.stat().st_size <= target:
                break
            rate *= target / result.stat().st_size * .95
        else:
            raise StudioError(f"Video {value} MB altına indirilemedi. Daha büyük bir boyut seç.")
        made, name, ending = [result], f"{stem} - {value} MB", ".mp4"

    if not made or not all(path.stat().st_size for path in made):
        raise StudioError("Dosya oluşmadı.")
    placed = []
    with PLACING:  # aynı anda biten iki iş aynı adı seçmesin
        try:
            for number, path in enumerate(made, 1):
                placed.append(free_name(folder, name + (f" {number}" if len(made) > 1 else ""), ending))
                part = placed[-1].with_name(placed[-1].name + ".part")
                try:
                    shutil.move(str(path), part)
                    os.replace(part, placed[-1])
                finally:
                    part.unlink(missing_ok=True)
        except BaseException:
            for path in placed:
                path.unlink(missing_ok=True)
            raise
    return placed
