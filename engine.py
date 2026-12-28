# Copyright (C) 2026 shizukaprotect
# SPDX-License-Identifier: GPL-3.0-only
"""MediaShizu indirme motoru: bağlantı çözümleme, kuyruk, ilerleme ve geçmiş."""
from __future__ import annotations

import contextlib
import io
import ipaddress
import json
import socket
import os
import re
import platform
import shutil
import subprocess
import sys
import threading
import time
import urllib.request
import uuid
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import yt_dlp
from yt_dlp.cookies import YoutubeDLCookieJar
from yt_dlp.postprocessor import PostProcessor
from yt_dlp.utils import DownloadCancelled, DownloadError, download_range_func, sanitize_filename

import parts
import studio

VERSION = "1.1.0"

DATA_DIR = Path(os.environ.get("MEDIASHIZU_DATA") or Path.home() / ".mediashizu")
IS_TERMUX = "com.termux" in os.environ.get("PREFIX", "")
# Android uygulaması bu değişkenleri verir (android/ klasörü).
IS_ANDROID = bool(os.environ.get("MEDIASHIZU_ANDROID"))
SUBTITLE_CODE = re.compile(r"(?!live_chat)[A-Za-z0-9][\w-]{0,40}")
# "en" istenip yalnızca bölgesel altyazılar bulunduğunda öne geçen bölge veya yazı; diğer dillerde dille aynı adlı bölge (de-DE) öndedir.
MAIN_REGION = {"en": ("us", "gb"), "pt": ("br", "pt"), "zh": ("hans", "cn")}
MAX_PLAYLIST = 300
MAX_URL = 8000
PRIVATE = "Bağlı telefondan ev ağındaki adresler açılamaz."
MAX_HISTORY = 200
MAX_ERRORS = 500
MAX_FOLLOWS = 50
MAX_FAVORITES = 500
MAX_PRESETS = 20
MAX_FORMATS = 60
FORMAT_ID = re.compile(r"[A-Za-z0-9_.-]{1,80}")
CODECS = (("avc", "H.264"), ("h264", "H.264"), ("hev", "H.265"), ("hvc", "H.265"), ("h265", "H.265"), ("av01", "AV1"), ("vp9", "VP9"), ("vp09", "VP9"),
          ("vp8", "VP8"), ("vp08", "VP8"), ("mp4a", "AAC"), ("aac", "AAC"), ("opus", "Opus"), ("vorbis", "Vorbis"), ("mp3", "MP3"),
          ("ec-3", "E-AC-3"), ("ac-3", "AC-3"), ("flac", "FLAC"))
NAMES = ("title", "uploader-title", "date-title")
FOLDERS = ("", "site", "uploader")
MAX_LEAD = 50  # adın önüne eklenen bölüm; başlık da bu kadar kısalır, toplam uzunluk değişmez (bayt)
KNOWN_FOR = 20 * 60  # çözülen bağlantı bu kadar saniye yeniden çözülmeden indirilir
# Dosya adına veya listeye kalıcı olarak yazılan sözler. Dil, isteği gönderen arayüzünkidir ve indirmeyle saklanır:
# arayüz dili sonradan değişse de yarım kalan veya yeniden inen dosyanın adı değişmez. Dili yazmayan eski kayıtlar Türkçedir.
WORDS = {
    "tr": {"untitled": "Adsız", "item": "{}. öğe", "list": "Liste", "audio": "ses", "end": "son", "seconds": "sn", "status": "Durum"},
    "en": {"untitled": "Untitled", "item": "Item {}", "list": "Playlist", "audio": "audio", "end": "end", "seconds": "s", "status": "Status"},
}
FOLLOW_SCAN = 1000  # takip edilen listede bakılan öğe sayısı
FOLLOW_EVERY = 6 * 3600
AUDIO_FORMATS = {"mp3-320": ("mp3", "320"), "mp3-192": ("mp3", "192"), "m4a": ("m4a", None)}
BROWSERS = ("", "chrome", "firefox", "edge", "brave", "opera", "safari")
ACTIVE = ("queued", "running", "processing")
CONNECTIONS = (1, 4, 8, 16)
# Eski veya elle değiştirilmiş kayıtlarda eksik olabilecek alanlar.
JOB = {"item": None, "title": "Adsız", "thumb": "", "choice": "best", "clip": None, "group": "", "force": False, "subtitle": None, "tags": None,
       "percent": 0, "speed": None, "eta": None, "size": None, "path": None, "error": None, "at": None}
JOB_TYPES = {"title": str, "thumb": str, "choice": str, "group": str, "path": str, "percent": (int, float), "size": (int, float),
             "created": (int, float), "rank": (int, float), "at": (int, float)}
RUN_ONLY = ("_part", "_base", "stopping", "note", "placing")  # yalnızca iş sürerken anlamlı alanlar
RETRY_WAITS = (5, 15, 45)  # bağlantı koparsa saniye cinsinden bekleme süreleri
TRANSIENT = re.compile(
    r"timed out|timeout|connection|network|getaddrinfo|name resolution|resolve|unreachable|reset by peer"
    r"|incomplete ?read|bytes read|temporar|http error (50[0234]|429)|too many requests", re.I)
parts.install()


def words(language: object) -> dict[str, str]:
    return WORDS["en" if language == "en" else "tr"]


def console_language() -> str:
    """Konsol yazılarının dili sistemin dilidir; arayüzdeki gibi, Türkçe ve İngilizce dışındaki dillerde Türkçedir."""
    code = os.environ.get("MEDIASHIZU_LANGUAGE", "")  # Android uygulaması verir
    if not code and os.name == "nt":
        import ctypes

        code = "en" if ctypes.windll.kernel32.GetUserDefaultUILanguage() & 0x3FF == 9 else "tr"
    if IS_TERMUX and not code:  # Termux telefonun dilini bildirmez, LANG hep İngilizcedir; termux.sh telefona sorar
        return "tr"
    code = code or next((value for name in ("LC_ALL", "LC_MESSAGES", "LANG") if (value := os.environ.get(name))), "")
    return "en" if re.match(r"en(?![a-z])", code, re.I) else "tr"


CONSOLE = console_language()


def spoken(turkish: str, english: str) -> str:
    """Konsola ve günlük dosyasına yazılanlar arayüzden geçmez, burada iki dilde durur."""
    return english if CONSOLE == "en" else turkish


def adopt_old_data() -> None:
    """Uygulamanın eski adı Damla'ydı; ayarlar ve geçmiş bir kez yeni klasöre taşınır."""
    old = Path.home() / ".damla"
    if os.environ.get("MEDIASHIZU_DATA") or any((DATA_DIR / f"state.{end}").exists() for end in ("json", "tmp", "bak")) or not (old / "state.json").is_file():
        return
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    shutil.copy2(old / "state.json", DATA_DIR / "state.json")
    if (old / "temp").is_dir():
        shutil.copytree(old / "temp", DATA_DIR / "temp", dirs_exist_ok=True)


# pip ile kurulan yardımcı programlar (deno gibi) sanal ortamın klasöründedir.
os.environ["PATH"] = str(Path(sys.executable).parent) + os.pathsep + os.environ.get("PATH", "")


class UserError(Exception):
    """Kullanıcıya olduğu gibi gösterilebilecek hata."""


ERROR_HINTS = (
    (r"\bdrm\b", "Bu içerik DRM korumalı, indirilemez."),
    (r"sponsorblock", "Sponsor bölümleri öğrenilemedi. Biraz sonra yeniden dene veya bu seçenek kapalıyken indir."),
    (r"unsupported url", "Bu site veya bağlantı desteklenmiyor."),
    (r"private", "Bu içerik gizli." + (" Erişimin varsa Ayarlar'dan çerez dosyanı ekle." if IS_ANDROID or IS_TERMUX else " Erişimin varsa Ayarlar'dan tarayıcı oturumunu seç.")),
    (r"not a bot|sign in|log ?in|login|cookies", "Site giriş istiyor. " + (
        "Ayarlar'dan o sitenin çerez dosyasını ekle." if IS_ANDROID or IS_TERMUX
        else "Ayarlar'dan giriş yaptığın tarayıcıyı seç.")),
    (r"geo.?restrict|not available in your country|not available from your location", "Bu içerik bulunduğun ülkede açık değil."),
    (r"http error 429|too many requests", "Site çok fazla istek aldığını söylüyor. Biraz bekleyip yeniden dene."),
    (r"http error 403", "Site indirmeyi reddetti. MediaShizu'yu yeniden başlatıp güncelle, sonra tekrar dene."),
    (r"http error 404|video unavailable|has been removed", "İçerik bulunamadı veya kaldırılmış."),
    (parts.PAGE, "Site dosya yerine bir sayfa gönderdi. Bağlantının süresi dolmuş veya giriş gerekiyor olabilir."),
    (r"requested format is not available", "Seçilen biçim bu bağlantıda yok. Bağlantıyı yeniden getirip başka bir biçim seç."),
    (r"no space left", "Diskte yer kalmadı."),
    (r"ffmpeg", "Dosya dönüştürülemedi (FFmpeg hatası)."),
    (r"timed out|getaddrinfo|name resolution|connection|network", "Bağlantı kurulamadı. İnternetini kontrol et."),
)


def raw_text(error: BaseException) -> str:
    return re.sub(r"\x1b\[[0-9;]*m", "", str(error)).replace("ERROR: ", "").strip()


def explain(error: BaseException) -> str:
    if isinstance(error, (UserError, studio.StudioError)):
        return str(error)
    text = raw_text(error)
    for pattern, message in ERROR_HINTS:
        if re.search(pattern, text, re.I):
            return message
    return text.splitlines()[0][:240] if text else "Bilinmeyen bir hata oluştu."


def human(size: float) -> str:
    return f"{size / 1024 ** 3:.1f} GB".replace(".", ",") if size >= 1024 ** 3 else f"{size / 1024 ** 2:.0f} MB"


def clean_url(raw: object) -> str:
    match = re.search(r"https?://\S+", str(raw or "")[:20_000])
    try:
        if match and len(match[0]) <= MAX_URL and urlsplit(match[0]).hostname:
            return match[0]
    except ValueError:  # bozuk köşeli ayraç gibi
        pass
    raise UserError("Geçerli bir bağlantı yapıştır (https:// ile başlamalı).")


def is_private(url: str, resolve: bool = True) -> bool:
    """Adres bu cihazı veya ev ağını mı gösteriyor? resolve kapalıysa yalnızca adresin yazılışına bakılır."""
    host = (urlsplit(url).hostname or "").rstrip(".").lower()
    if host == "localhost" or host.endswith((".localhost", ".local", ".lan", ".home.arpa", ".internal")):
        return True
    try:
        # 127.1 veya 2130706433 gibi kısa yazılışlar da burada açılır, DNS'e gidilmez.
        found = [socket.inet_ntoa(socket.inet_aton(host))]
    except (OSError, ValueError):
        found = [host]
        if resolve and not re.fullmatch(r"[0-9a-f:.]*:[0-9a-f:.]*", host):
            try:
                found = [info[4][0] for info in socket.getaddrinfo(host, None, type=socket.SOCK_STREAM)]
            except (OSError, UnicodeError):
                return False  # bulunamayan ada zaten bağlanılamaz
    for text in found:
        try:
            address = ipaddress.ip_address(text.split("%")[0])
        except ValueError:
            continue
        address = getattr(address, "ipv4_mapped", None) or address
        if not address.is_global or address.is_multicast:
            return True
    return False


def clean_text(value: object, most: int = 300) -> str:
    """Kaydedilemeyen yarım karakterleri atar; tek bir bozuk başlık arayüzü ve kaydı durdurmasın."""
    return str(value or "").encode("utf-8", "ignore").decode()[:most]


def valid_choice(choice: object) -> str:
    choice = str(choice)
    if choice not in AUDIO_FORMATS and choice != "best" and not re.fullmatch(r"[1-9][0-9]{1,3}", choice):
        raise UserError("Geçersiz kalite seçimi.")
    return choice


def codec_name(codec: object) -> str:
    text = str(codec or "").lower()
    if text in ("", "none"):
        return ""
    return next((name for start, name in CODECS if text.startswith(start)), clean_text(text.split(".")[0], 12))


def list_formats(formats: list[dict], duration: object) -> dict:
    """Sitenin sunduğu görüntü ve ses biçimleri, iyiden kötüye. Kimliği güvenle yazılamayanlar gösterilmez."""
    number = lambda value: value if isinstance(value, (int, float)) and value > 0 else 0  # noqa: E731
    video, audio = [], []
    for fmt in formats:
        key = str(fmt.get("format_id") or "")
        silent, blind = fmt.get("acodec") == "none", fmt.get("vcodec") == "none"
        if not FORMAT_ID.fullmatch(key) or fmt.get("has_drm") or (silent and blind):
            continue
        rate = number(fmt.get("tbr")) or number(fmt.get("abr"))
        size = number(fmt.get("filesize")) or number(fmt.get("filesize_approx")) or rate * 125 * number(duration)
        row = {"id": key, "ext": clean_text(fmt.get("ext"), 8), "size": int(size), "rate": round(rate)}
        if blind:
            audio.append(row | {"codec": codec_name(fmt.get("acodec")), "language": clean_text(fmt.get("language"), 20)})
        else:
            sides = [side for side in (number(fmt.get("width")), number(fmt.get("height"))) if side]
            video.append(row | {"side": int(min(sides, default=0)), "fps": round(number(fmt.get("fps"))), "codec": codec_name(fmt.get("vcodec")),
                                "hdr": str(fmt.get("dynamic_range") or "SDR") != "SDR", "sound": not silent})
    video.sort(key=lambda row: (row["side"], row["fps"], row["rate"]), reverse=True)
    audio.sort(key=lambda row: row["rate"], reverse=True)
    return {"video": video[:MAX_FORMATS], "audio": audio[:MAX_FORMATS]}


def closest_subtitle(wanted: str, codes: list) -> str | None:
    """İstenen dilin sitedeki en uygun altyazısı: birebir aynısı, yoksa o dilin bir bölgesi ("en" için "en-GB")."""
    codes = sorted(code for code in codes if isinstance(code, str) and SUBTITLE_CODE.fullmatch(code))
    parts_of = lambda code: code.lower().replace("_", "-").split("-")  # noqa: E731
    start = parts_of(wanted)
    main = MAIN_REGION.get(wanted.lower(), (wanted.lower(),))

    def rank(code: str) -> tuple:
        rest = parts_of(code)[len(start):]
        if not rest:
            return (0,) if code == wanted else (1,)
        if rest[0] in main:
            return 2, main.index(rest[0]), len(rest)
        # Ülke (gb, 419) ve yazı (hant) kodları, sitenin elle ad verdiği altyazılardan ("en-nP7x2PuUl7o") öndedir.
        return 3 if re.fullmatch(r"[a-z]{2}|[a-z]{4}|[0-9]{3}", rest[0]) else 4, len(rest)
    return min((code for code in codes if parts_of(code)[:len(start)] == start), key=rank, default=None)


class SubtitleVariantPP(PostProcessor):
    """İstenen altyazı kodu videoda yoksa aynı dilin bölgesel altyazısını seçer. Otomatik altyazılar kullanılmaz."""

    def __init__(self, wanted: str) -> None:
        super().__init__()
        self.wanted = wanted

    def run(self, info: dict) -> tuple[list, dict]:
        offered = {code: formats for code, formats in (info.get("subtitles") or {}).items() if formats}
        code = None if info.get("requested_subtitles") else closest_subtitle(self.wanted, list(offered))
        if code:
            info["requested_subtitles"] = {code: dict(offered[code][-1])}  # yt-dlp de sonuncuyu, en iyisini alır
        return [], info


def safe_name(text: object, most: int = 200) -> str:
    """Her sistemde geçerli tek bir klasör veya dosya adı parçası; hiçbir şey kalmazsa boş döner. Sınır bayt sayar."""
    name = re.sub(r'[\x00-\x1f\x7f/\\:*?"<>|]', "_", sanitize_filename(clean_text(text))[:80])
    name = name.encode("utf-8", "ignore")[:most].decode("utf-8", "ignore").strip(". ")
    if re.fullmatch(r"(con|prn|aux|nul|com\d|lpt\d)(\..*)?", name, re.I):  # Windows'un ayırdığı adlar
        name = f"_{name}"
    return name


def lead_of(info: dict, names: str) -> str:
    """Seçilen düzene göre dosya adının önüne gelen bölüm; site bilgiyi vermediyse boştur."""
    text = ""
    if names == "uploader-title":
        text = safe_name(info.get("uploader") or info.get("channel"), MAX_LEAD - 4)
    elif names == "date-title":
        day = re.fullmatch(r"([0-9]{4})([0-9]{2})([0-9]{2})", str(info.get("upload_date") or info.get("release_date") or ""))
        text = "-".join(day.groups()) if day else ""
    return f"{text} - " if text else ""


def subfolder_of(info: dict, folders: str, url: str) -> str:
    if folders == "uploader":
        return safe_name(info.get("uploader") or info.get("channel"))
    if folders == "site":
        try:
            host = urlsplit(str(info.get("webpage_url") or url)).hostname or ""
        except ValueError:
            host = ""
        return safe_name(re.sub(r"^(www|m)\.", "", host.lower()))
    return ""


def name_examples() -> dict:
    """Ayarlar'daki canlı örnek; {title} ve {uploader} yerine arayüz kendi dilinde örnek yazar."""
    info = {"uploader": "{uploader}", "upload_date": "20260315", "webpage_url": "https://www.example.com/"}
    return {"names": {kind: lead_of(info, kind) + "{title} (1080p) [abc123].mp4" for kind in NAMES},
            "folders": {kind: subfolder_of(info, kind, "") for kind in FOLDERS}}


def looks_like_playlist(path: object) -> bool:
    """Video diye inen dosya, FFmpeg'e başka yerel dosyaları okutan bir oynatma listesi mi?"""
    try:
        with open(str(path), "rb") as file:
            head = file.read(2048).lstrip(b"\xef\xbb\xbf \t\r\n").lower()
    except OSError:
        return False
    return head.startswith((b"#extm3u", b"ffconcat", b"[playlist]")) or b"<mpd" in head


# Bağlı telefonun işleri "only_public" ile işaretli iş parçacığında çalışır. Yönlendirmeler dahil hiçbir adımda
# ev ağına bağlanamaz: denetim, bağlantının kurulduğu yerdeki adres çözümlemesinde yapılır.
_getaddrinfo, _thread_start = socket.getaddrinfo, threading.Thread.start


def proxy_places() -> set[tuple]:
    places = set()
    for kind, address in urllib.request.getproxies().items():
        try:
            parts = urlsplit(address if "://" in address else "//" + address)
            if kind != "no":
                places.add((parts.hostname, str(parts.port or (443 if parts.scheme == "https" else 80))))
        except ValueError:
            continue
    return places


def _guarded_getaddrinfo(host, *args, **kwargs):
    found = _getaddrinfo(host, *args, **kwargs)
    if getattr(threading.current_thread(), "only_public", False):
        name = host.decode() if isinstance(host, bytes) else str(host or "")
        port = args[0] if args else kwargs.get("port")
        # Yalnızca sistemde tanımlı vekil sunucunun kendi portuna izin verilir.
        if (name, str(port)) not in proxy_places() and any(is_private(f"http://[{info[4][0]}]" if ":" in info[4][0] else f"http://{info[4][0]}", False) for info in found):
            raise OSError("Ev ağındaki adres engellendi")
    return found


def _inheriting_start(thread) -> None:
    if getattr(threading.current_thread(), "only_public", False):
        thread.only_public = True  # parçalı indirmenin yardımcıları da aynı kurala uyar
    _thread_start(thread)


socket.getaddrinfo, threading.Thread.start = _guarded_getaddrinfo, _inheriting_start


@contextlib.contextmanager
def public_network(on: bool):
    thread = threading.current_thread()
    before = getattr(thread, "only_public", False)
    thread.only_public = before or on
    try:
        yield
    finally:
        thread.only_public = before


def write_private(path: Path, text: str) -> None:
    """Yalnızca bu kullanıcının okuyabileceği dosya yazar."""
    path.unlink(missing_ok=True)
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w", encoding="utf-8", newline="\n") as file:
        file.write(text)
        file.flush()
        os.fsync(file.fileno())  # elektrik kesilse de dosya yarım kalmasın


if IS_ANDROID or IS_TERMUX:
    _copystat = shutil.copystat

    def _lenient_copystat(*args, **kwargs) -> None:
        """Android'in ortak depolaması dosya izinlerini değiştirtmez; bu, taşımayı bozmamalı."""
        try:
            _copystat(*args, **kwargs)
        except OSError:
            pass

    shutil.copystat = _lenient_copystat


def find_ffmpeg() -> str | None:
    if IS_ANDROID:
        return os.environ.get("MEDIASHIZU_FFMPEG")
    found = shutil.which("ffmpeg")
    if found:
        return found
    try:
        import imageio_ffmpeg

        source = Path(imageio_ffmpeg.get_ffmpeg_exe())
    except Exception:
        return None
    # yt-dlp programı adından tanıdığı için sade bir adla kopyalanır.
    target = DATA_DIR / "bin" / ("ffmpeg.exe" if os.name == "nt" else "ffmpeg")
    if not target.exists() or target.stat().st_size != source.stat().st_size:
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, target)
    if shutil.which("ffprobe"):  # ffprobe ayrıca kurulmuş; yt-dlp ikisini de adıyla bulabilsin
        os.environ["PATH"] += os.pathsep + str(target.parent)
    return str(target)


def has_probe(ffmpeg: str | None) -> bool:
    """yt-dlp sponsor bölümlerini kesmek için ffprobe ister ve onu FFmpeg'in yanında arar."""
    if not ffmpeg:
        return False
    path = Path(ffmpeg)
    return any(path.with_name(name).is_file() for name in (path.name.replace("ffmpeg", "ffprobe"), "ffprobe", "ffprobe.exe"))


def in_different_folders(ffmpeg: str | None) -> bool:
    """ffprobe FFmpeg'in yanında değil ama sistemin arama yolunda mı?

    O zaman yt-dlp'ye tek bir yer söylenmez, ikisini de aynı yoldan kendisi bulur. Bulacağı FFmpeg bizim
    kullandığımızla aynı dosya olmalıdır. Android'de programların yeri bellidir, arama yapılmaz.
    """
    if IS_ANDROID or not ffmpeg or has_probe(ffmpeg):
        return False
    found = [shutil.which(name) for name in ("ffmpeg", "ffprobe")]
    if not all(found) or os.path.abspath(found[0]) != os.path.abspath(ffmpeg):
        return False
    return os.name != "nt" or all(path.lower().endswith(".exe") for path in found)  # Windows .cmd ve .bat dosyasını yalnızca adıyla başlatmaz


class QuietLogger:
    def debug(self, message): pass
    def info(self, message): pass
    def warning(self, message): pass
    def error(self, message): pass


# ---------- ek seçenekler ----------
# Ön ayara elle yazılabilen yt-dlp seçenekleri. Komut çalıştıran, dosya veya adres seçen, çerez, parola ya da vekil sunucu
# alan seçenekler bilerek yoktur: listede olmayan hiçbir seçenek yt-dlp'ye ulaşmaz.
MAX_EXTRA = 300
SORT_FIELD = re.compile(r"\+?(?:fps|hdr|channels|codec|vcodec|acodec|size|br|vbr|abr|asr|ext|vext|aext|lang|proto|quality)(?:[:~][\w.]{1,12})?")
RATE = re.compile(r"(\d{1,4}(?:\.\d{1,2})?)([KM])", re.IGNORECASE)


def _whole(least: int, most: int):
    def read(text: str) -> int:
        if not text.isascii() or not text.isdigit() or not least <= int(text[:9]) <= most:
            raise ValueError
        return int(text)
    return read


def _rate(text: str) -> int:
    match = RATE.fullmatch(text)
    speed = int(float(match[1]) * 1024 ** (1 if match[2] in "kK" else 2)) if match else 0
    if speed < 10 * 1024:
        raise ValueError
    return speed


def _sort_fields(text: str) -> list[str]:
    fields = text.split(",")
    if len(fields) > 8 or not all(SORT_FIELD.fullmatch(field) for field in fields):
        raise ValueError
    return fields


def _container(text: str) -> str:
    if text not in ("mp4", "mkv"):
        raise ValueError
    return text


# Seçenek: (yt-dlp'deki adı, değeri okuyan işlev). İşlevi olmayan seçenek değer almaz.
EXTRAS = {
    "--limit-rate": ("ratelimit", _rate),
    "--retries": ("retries", _whole(0, 50)),
    "--fragment-retries": ("fragment_retries", _whole(0, 50)),
    "--socket-timeout": ("socket_timeout", _whole(5, 120)),
    "--sleep-interval": ("sleep_interval", _whole(0, 60)),
    "--sleep-requests": ("sleep_interval_requests", _whole(0, 60)),
    "--format-sort": ("format_sort", _sort_fields),
    "--merge-output-format": ("merge_output_format", _container),
    "--embed-chapters": ("chapters", None),
    "--force-ipv4": ("source_address", None),
}
SHORT_EXTRAS = {"-r": "--limit-rate", "-R": "--retries", "-S": "--format-sort", "-4": "--force-ipv4"}


def read_extra(text: object) -> dict:
    """Yazılan satırı {seçenek: okunmuş değer} yapar; bilinmeyen seçenek veya değer reddedilir."""
    line = str(text or "").strip()
    if len(line) > MAX_EXTRA:
        raise UserError(f"Ek seçenekler en çok {MAX_EXTRA} karakter olabilir.")
    words_left, found = line.split(), {}
    while words_left:
        name, equals, value = words_left.pop(0).partition("=")
        name = SHORT_EXTRAS.get(name, name)
        if name not in EXTRAS:
            raise UserError(f"Bu ek seçenek kullanılamaz: {clean_text(name)[:40]}")
        _, read = EXTRAS[name]
        if read and not equals:
            value = words_left.pop(0) if words_left else ""
        try:
            if not read and equals:
                raise ValueError
            found[name] = read(value) if read else True
        except ValueError:
            raise UserError(f"Bu ek seçeneğin değeri geçersiz: {name}") from None
    return found


class Engine:
    def __init__(self) -> None:
        self.lock = threading.RLock()
        self.jobs: dict[str, dict] = {}
        self.cancelled: set[str] = set()
        self.held: set[str] = set()  # Wi-Fi gidince sıraya geri dönecek indirmeler
        self.settings = {
            # Termux'ta telefonun ortak İndirilenler klasörü bu bağlantının altındadır.
            "folder": os.environ.get("MEDIASHIZU_DOWNLOADS") or str(Path.home() / ("storage/downloads" if IS_TERMUX else "Downloads") / "MediaShizu"),
            "parallel": 2,
            "browser": "",
            "tags": True,
            "limit": 0,
            "connections": 8,
            "lists": True,
            "wifi_only": False,
            "hours": "",
            "names": "title",
            "folders": "",
            "sponsors": False,  # açıkken sponsor bölümleri kesilir, SponsorBlock hizmetine bağlanılır
        }
        self.follows: dict[str, dict] = {}
        self.presets: dict[str, dict] = {}
        self.checking = threading.Lock()
        self.known: dict[str, tuple[float, dict]] = {}  # az önce çözülen bağlantılar
        self.startup = ""  # tanılama raporundaki açılış süreleri
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        try:
            DATA_DIR.chmod(0o700)  # geçmişi ve çerezleri bilgisayarın diğer kullanıcıları göremesin
        except OSError:
            pass
        self.state_file = DATA_DIR / "state.json"
        self.cookie_file = DATA_DIR / "cookies.txt"
        self.backup_file = DATA_DIR / "state.bak"
        self.private_done = 0  # açılıştan beri biten özel indirmeler; adları tutulmaz
        self.missing: tuple[float, set[str]] = (0, set())
        self.ffmpeg = find_ffmpeg()
        self.probe = has_probe(self.ffmpeg) or in_different_folders(self.ffmpeg)
        self.js = self._find_js()
        self._load()
        threading.Thread(target=self._watch, daemon=True).start()

    # ---------- kalıcı durum ----------
    def _load(self) -> None:
        # Program iki yeniden adlandırma arasında kapandıysa en yeni kayıt .tmp dosyasındadır.
        for source in (self.state_file, self.state_file.with_suffix(".tmp"), self.backup_file):
            try:
                state = json.loads(source.read_text("utf-8"))
                self._adopt(state)
            except FileNotFoundError:
                continue
            except (OSError, ValueError, KeyError, TypeError, AttributeError) as error:
                print(spoken("Kayıt okunamadı", "Could not read the saved state") + f" ({source.name}): {error!r}", file=sys.stderr)
                if source == self.state_file:
                    self._keep_damaged()
                continue
            break
        else:
            return
        for job in self.jobs.values():
            if job["status"] == "queued" and job["at"]:
                continue  # ileri bir saate kurulan indirme, program kapanıp açılsa da saatini bekler
            if job["status"] in ACTIVE or job["status"] == "cancelled":
                job.update(status="paused", speed=None, eta=None)
            if job.get("placing"):  # taşınırken kapanmış
                Path(job["placing"] + ".part").unlink(missing_ok=True)
                job["old"] = job["placing"]
            for key in RUN_ONLY:
                job.pop(key, None)
        for folder in ("sarki", "dans"):  # 0.8.0'daki dans özelliğinden kalan geçici dosyalar
            shutil.rmtree(DATA_DIR / folder, ignore_errors=True)
        # Listeden silinmiş indirmelerin yarım parçaları temizlenir.
        for leftover in (DATA_DIR / "temp").glob("*"):
            if leftover.name not in self.jobs:
                shutil.rmtree(leftover, ignore_errors=True)

    def _keep_damaged(self) -> None:
        """Okunamayan kayıt üstüne yazılmadan önce kenara konur."""
        try:
            shutil.copy2(self.state_file, self.state_file.with_suffix(".bozuk"))
        except OSError:
            pass

    def _adopt(self, state: dict) -> None:
        """Kayıttaki sağlam girdileri alır; tek bozuk girdi bütün geçmişi ve favorileri götürmesin."""
        number = lambda value: isinstance(value, (int, float)) and not isinstance(value, bool)  # noqa: E731
        named = lambda row, *keys: isinstance(row, dict) and all(isinstance(row.get(k), str) and row[k] for k in keys)  # noqa: E731
        rows, lists = state["jobs"], state.get("follows") or []
        jobs = {}
        for row in list(rows):
            if named(row, "id", "url", "status"):
                fit = {k: v for k, v in row.items() if k not in JOB_TYPES or isinstance(v, JOB_TYPES[k])}
                jobs[row["id"]] = JOB | {"created": time.time()} | fit
        follows = {row["id"]: {"title": "Liste", "choice": "best", "added": 0, "error": None} | row | {"checked": row["checked"] if number(row.get("checked")) else 0}
                   for row in lists if named(row, "id", "url") and isinstance(row.get("seen"), list)}
        self.settings.update({k: v for k, v in state["settings"].items() if k in self.settings and type(v) is type(self.settings[k])})
        for name, allowed in (("names", NAMES), ("folders", FOLDERS)):
            if self.settings[name] not in allowed:
                self.settings[name] = allowed[0]
        saved, presets = state.get("presets") or [], {}
        for row in saved if isinstance(saved, list) else []:
            try:
                fit = self._read_preset(row)
                fit["default"] = fit["default"] and not any(other["default"] for other in presets.values())
                presets[str(row["id"])] = {"id": str(row["id"])} | fit
            except (UserError, KeyError, TypeError, AttributeError):
                continue
        self.jobs, self.follows, self.presets = jobs, follows, presets
        if len(jobs) < len(rows) or len(follows) < len(lists) or len(presets) < len(saved):
            print(spoken("Kayıttaki bozuk girdiler atlandı.", "Damaged entries in the saved state were skipped."), file=sys.stderr)
            self._keep_damaged()

    def busy(self) -> bool:
        with self.lock:
            return any(job["status"] in ACTIVE for job in self.jobs.values())

    @staticmethod
    def _drop_temp(job: dict) -> None:
        shutil.rmtree(DATA_DIR / "temp" / job["id"], ignore_errors=True)

    def _save(self) -> None:
        with self.lock:
            # Duraklatılanlar geçmiş değildir, sayısı ne olursa olsun durur.
            for status, most in (("done", MAX_HISTORY), ("error", MAX_ERRORS)):
                ended = [j for j in self.jobs.values() if j["status"] == status and not j.get("fav")]
                for old in ended[: max(0, len(ended) - most)]:
                    self._drop_temp(old)
                    del self.jobs[old["id"]]
            payload = {"settings": self.settings, "jobs": list(self.jobs.values()), "follows": list(self.follows.values()),
                       "presets": list(self.presets.values())}
            try:
                temp = self.state_file.with_suffix(".tmp")
                write_private(temp, json.dumps(payload))  # yarım kalmış emoji de yazılabilsin diye ASCII
                if self.state_file.exists():
                    os.replace(self.state_file, self.backup_file)
                temp.replace(self.state_file)
            except OSError as error:  # disk doluysa bile kuyruk işlemeye devam etmeli
                print(spoken("Kayıt yazılamadı", "Could not save the state") + f": {error}", file=sys.stderr)

    def _save_twice(self) -> None:
        """Yedek dosya bir önceki kaydı tutar; ikinci yazışta özel indirme oradan da çıkar."""
        self._save()
        self._save()

    def favorite(self, job_id: object, on: object) -> None:
        with self.lock:
            job = self._get(job_id)
            if job["status"] != "done":
                raise UserError("Önce indirme bitmeli.")
            if on is True and sum(bool(j.get("fav")) for j in self.jobs.values()) >= MAX_FAVORITES:
                raise UserError(f"En çok {MAX_FAVORITES} favori olabilir.")
            job["fav"] = on is True
            self._save()

    def _missing_files(self) -> set[str]:
        """Dosyası silinmiş veya taşınmış indirmeler; disk en çok 5 saniyede bir yoklanır."""
        checked, found = self.missing
        if time.monotonic() - checked > 5 or not checked:
            found = {j["id"] for j in self.jobs.values() if j["status"] == "done" and not os.path.exists(j["path"] or "")}
            self.missing = (time.monotonic(), found)
        return found

    def snapshot(self) -> dict:
        with self.lock:
            missing = self._missing_files()
            return {
                "jobs": [j | {"missing": j["id"] in missing} for j in reversed(self.jobs.values())],
                "version": VERSION,
                "js": bool(self.js),
                "waiting": self._must_wait(),
                "follows": [{k: v for k, v in f.items() if k != "seen"} for f in self.follows.values()],
                "presets": [dict(p) for p in self.presets.values()],
                "cookies": self.cookie_summary(),
                "settings": dict(self.settings),
                "examples": name_examples(),
                "ffmpeg": bool(self.ffmpeg),
                "probe": self.probe,
                "private_done": self.private_done,
                "engine": yt_dlp.version.__version__,
            }

    def update_settings(self, data: dict) -> None:
        self.known.clear()
        new = dict(self.settings)
        if "folder" in data:
            folder = Path(str(data["folder"]).strip()).expanduser()
            if not folder.is_absolute():
                raise UserError("Klasörün tam yolunu yaz.")
            try:
                folder.mkdir(parents=True, exist_ok=True)
            except OSError:
                raise UserError("Bu klasör oluşturulamadı.") from None
            if not os.access(folder, os.W_OK):
                raise UserError("Bu klasöre yazma izni yok.")
            new["folder"] = str(folder)
        if "parallel" in data:
            try:
                new["parallel"] = min(5, max(1, int(data["parallel"])))
            except (TypeError, ValueError):
                raise UserError("Aynı anda indirme sayısı geçersiz.") from None
        if "browser" in data:
            if data["browser"] not in BROWSERS:
                raise UserError("Bu tarayıcı desteklenmiyor.")
            new["browser"] = data["browser"]
        if "limit" in data:
            try:
                new["limit"] = min(1000, max(0, int(data["limit"])))
            except (TypeError, ValueError):
                raise UserError("Hız sınırı geçersiz.") from None
        if "connections" in data:
            if str(data["connections"]) not in map(str, CONNECTIONS):
                raise UserError("Bağlantı sayısı geçersiz.")
            new["connections"] = int(data["connections"])
        if "hours" in data:
            hours = str(data["hours"] or "")
            if hours and (not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d", hours) or hours[:5] == hours[6:]):
                raise UserError("Saat aralığını kontrol et. Başlangıç ve bitiş farklı olmalı.")
            new["hours"] = hours
        for name, allowed in (("names", NAMES), ("folders", FOLDERS)):
            if name in data:
                if data[name] not in allowed:
                    raise UserError("Dosya adı veya klasör seçimi geçersiz.")
                new[name] = data[name]
        if data.get("sponsors") is True:
            self._need_probe()
        for name in ("tags", "lists", "wifi_only", "sponsors"):
            if name in data:
                new[name] = bool(data[name])
        with self.lock:
            self.settings = new
            self._save()
        self._pump()

    # ---------- tanılama ----------
    @staticmethod
    def _find_js() -> str | None:
        """YouTube bağlantılarını çözmek için gereken JavaScript motoru."""
        if IS_ANDROID:
            path = os.environ.get("MEDIASHIZU_QJS") or ""
            return path if os.path.exists(path) else None
        return shutil.which("deno") or shutil.which("node")

    def warm_up(self) -> None:
        """Site tanıyıcılarını önceden yükler; yoksa ilk bağlantı bunu bekler."""
        try:
            yt_dlp.YoutubeDL({"quiet": True, "logger": QuietLogger()}).close()
        except Exception as error:  # yalnızca hızlandırma, olmazsa ilk bağlantıda yüklenir
            print(spoken("Ön yükleme yapılamadı", "Could not preload") + f": {error!r}", file=sys.stderr)

    def without_paths(self, text: object) -> str:
        for path in (self.settings["folder"], str(DATA_DIR), str(Path.home())):
            text = re.sub(re.escape(path) + r"[^'\"\n]*", "[yol]", str(text))
        return str(text)

    def diagnostics(self) -> dict:
        """Sorun bildirirken paylaşılabilecek özet. İndirilen içeriklerin adını ve adresini içermez."""
        def first_line(command: list[str]) -> str:
            try:
                flags = {"creationflags": subprocess.CREATE_NO_WINDOW} if os.name == "nt" else {}
                run = subprocess.run(command, capture_output=True, text=True, timeout=15, errors="replace", **flags)
                return (run.stdout or run.stderr).strip().splitlines()[0][:90]
            except (OSError, subprocess.SubprocessError, IndexError) as error:
                return f"çalışmadı: {error}"[:160]

        folder = Path(self.settings["folder"])
        try:
            folder.mkdir(parents=True, exist_ok=True)
            probe = folder / f".mediashizu-{uuid.uuid4().hex[:6]}"
            probe.write_bytes(b"x")
            probe.unlink()
            free = shutil.disk_usage(folder).free
            storage = (f"yazılabiliyor, {human(free)} boş", free > 500 * 1024 ** 2)
        except OSError as error:
            storage = (f"yazılamıyor: {error.strerror}", False)
        ffmpeg = first_line([self.ffmpeg, "-version"]) if self.ffmpeg else "bulunamadı"
        if not self.js:
            js = "bulunamadı, YouTube yavaş veya hatalı olabilir"
        else:
            name = "quickjs" if IS_ANDROID else Path(self.js).stem
            js = f"{name} {first_line([self.js, '-h' if IS_ANDROID else '--version'])}"
        rows = [
            ("MediaShizu", VERSION, True),
            ("Sistem", ("Android, " if IS_ANDROID else "Termux, " if IS_TERMUX else "") + platform.platform()[:90], True),
            ("Python", platform.python_version(), True),
            *([("Açılış", self.startup, True)] if self.startup else []),
            ("yt-dlp", yt_dlp.version.__version__, True),
            ("FFmpeg", ffmpeg, ffmpeg.startswith("ffmpeg version")),
            ("JavaScript motoru", js, bool(self.js) and "çalışmadı" not in js),
            ("İndirme klasörü", *storage),
            ("Çerez dosyası", "var" if self.cookie_summary() else "yok", True),
            ("Bağlantı sayısı", str(self.settings["connections"]), True),
        ]
        with self.lock:
            failed = [j for j in self.jobs.values() if j["status"] == "error" and not j.get("private")][-3:]
            names = [name for j in failed for name in (j["title"], sanitize_filename(j["title"])) if len(name) > 2]
        # Adresler, site kimlikleri, dosya yolları ve başlıklar rapora yazılmaz.
        paths = [str(p) for p in (self.settings["folder"], DATA_DIR, Path.home())]
        hide = re.compile("|".join([r"https?://\S+", r"(?<=\] )[^\s:]+(?=:)", *(re.escape(n) for n in sorted(names, key=len, reverse=True)),
                                    *(re.escape(p) + r"[^'\"\n]*" for p in paths)]))
        errors = [j.get("detail") or j["error"] for j in failed]
        return {"rows": [list(row) for row in rows], "errors": [hide.sub("[gizlendi]", str(e))[:300] for e in errors]}

    # ---------- çözümleme ----------
    def _base_options(self) -> dict:
        options = {
            "quiet": True,
            "no_warnings": True,
            "noprogress": True,
            "logger": QuietLogger(),
            "socket_timeout": 20,
            "retries": 5,
            "fragment_retries": 5,
            "js_runtimes": {"quickjs": {"path": os.environ.get("MEDIASHIZU_QJS")}} if IS_ANDROID else {"deno": {}, "node": {}},
        }
        if self.ffmpeg and not in_different_folders(self.ffmpeg):
            options["ffmpeg_location"] = self.ffmpeg
        if self.settings["browser"]:
            options["cookiesfrombrowser"] = (self.settings["browser"],)
        elif self.cookie_file.exists():
            # Bellekten verilir: aynı anda süren indirmeler dosyayı birbirinin üstüne yazamaz.
            options["cookiefile"] = io.StringIO(self.cookie_file.read_text("utf-8"))
        return options

    # ---------- çerez dosyası ----------
    def set_cookies(self, text: object) -> None:
        """Tarayıcı eklentilerinin verdiği cookies.txt (Netscape) dosyasını saklar; boş metin siler."""
        self.known.clear()  # başka oturumla çözülmüş adresler kullanılmasın
        if not str(text or "").strip():
            self.cookie_file.unlink(missing_ok=True)
            return
        rows = []
        for line in str(text).replace("\r", "").split("\n"):
            bare = line.removeprefix("#HttpOnly_")
            if (bare.startswith("#") or not bare.strip()):
                continue
            fields = line.split("\t")
            if len(fields) != 7 or not re.fullmatch(r"-?\d*(\.\d+)?", fields[4]):
                raise UserError("Bu dosya cookies.txt biçiminde değil. Netscape biçiminde dışa aktar.")
            # Bazı eklentiler bu iki alanı hatalı yazar; tek bozuk satır tüm indirmeleri durdurur.
            fields[1] = "TRUE" if bare.startswith(".") else "FALSE"
            fields[4] = str(max(0, int(float(fields[4] or 0))))
            rows.append("\t".join(fields))
        if not rows:
            raise UserError("Dosyada çerez yok.")
        content = "# Netscape HTTP Cookie File\n" + "\n".join(rows) + "\n"
        try:
            YoutubeDLCookieJar(io.StringIO(content)).load()
        except Exception:
            raise UserError("Çerez dosyası okunamadı. Tarayıcıdan yeniden dışa aktarmayı dene.") from None
        temp = self.cookie_file.with_suffix(".tmp")
        write_private(temp, content)  # çerezler hesaba giriş sağlar
        temp.replace(self.cookie_file)

    def cookie_summary(self) -> list[str] | None:
        """Çerezi olan siteler; çerezlerin kendisi arayüze hiç gönderilmez."""
        try:
            stamp = self.cookie_file.stat().st_mtime_ns
        except OSError:
            return None
        if getattr(self, "_cookie_cache", (None,))[0] != stamp:
            sites = set()
            for line in self.cookie_file.read_text("utf-8").splitlines()[1:]:
                host = line.removeprefix("#HttpOnly_").split("\t")[0].lstrip(".")
                sites.add(".".join(host.split(".")[-2:]))
            self._cookie_cache = (stamp, sorted(sites)[:12])
        return self._cookie_cache[1]

    # ---------- bekleme koşulları ----------
    def _must_wait(self, job: dict | None = None) -> str:
        """İndirmenin beklemesi gerekiyorsa nedenini verir: "later", "wifi", "hours" veya boş."""
        if job and job.get("tool"):
            return ""  # internet kullanmaz
        if job and job["at"]:
            return "later"
        if IS_ANDROID and self.settings["wifi_only"]:
            try:
                # Android ağın kotalı olup olmadığını bu dosyaya yazar.
                if Path(os.environ["MEDIASHIZU_NETWORK"]).read_text().strip() == "metered":
                    return "wifi"
            except (OSError, KeyError):
                pass
        hours = self.settings["hours"]
        if hours and not (job and job.get("now")):
            start, end, clock = hours[:5], hours[6:], time.strftime("%H:%M")
            inside = start <= clock < end if start < end else clock >= start or clock < end  # gece yarısını aşabilir
            if not inside:
                return "hours"
        return ""

    def _watch(self) -> None:
        while True:
            time.sleep(2)
            with self.lock:
                self.held |= {j["id"] for j in self.jobs.values() if j["status"] in ("running", "processing") and self._must_wait(j)}
            self._pump()
            # Saat geri alındıysa son denetim gelecekte görünür.
            due = next((f for f in list(self.follows.values()) if not 0 <= time.time() - f["checked"] <= FOLLOW_EVERY), None)
            if due and not self.checking.locked() and self._must_wait() != "wifi":
                threading.Thread(target=self._check_quietly, args=(due["id"],), daemon=True).start()

    # ---------- takip edilen listeler ----------
    @staticmethod
    def _item_key(item: dict) -> str:
        return f"{item['url']}#{item['item'] or ''}"

    def _check_choice(self, choice: object) -> str:
        choice = valid_choice(choice)
        if choice in AUDIO_FORMATS and not self.ffmpeg:
            raise UserError("Ses dönüştürmek için FFmpeg gerekiyor.")
        return choice

    def follow(self, raw_url: object, choice: object, subtitle: object = None, tags: object = None, sponsors: object = None,
               language: object = "tr", extra: object = None) -> None:
        """Listeyi takibe alır. Şu an listede olanlar indirilmez, yalnızca sonradan eklenenler indirilir."""
        url, choice = clean_url(raw_url), self._check_choice(choice)
        if subtitle and not SUBTITLE_CODE.fullmatch(str(subtitle)):
            raise UserError("Altyazı dili geçersiz.")
        extra = " ".join(str(extra or "").split())
        read_extra(extra)
        if any(f["url"] == url for f in self.follows.values()):
            raise UserError("Bu listeyi zaten takip ediyorsun.")
        if len(self.follows) >= MAX_FOLLOWS:
            raise UserError(f"En fazla {MAX_FOLLOWS} liste takip edilebilir.")
        found = self.analyze(url, True, FOLLOW_SCAN, language=language)
        if found["kind"] != "list":
            raise UserError("Yalnızca listeler ve kanallar takip edilebilir.")
        if any(i["item"] for i in found["items"]):
            # Kendi adresi olmayan öğeler yalnızca sıra numarasıyla ayrılır; araya yenisi girince karışır.
            raise UserError("Bu sayfadaki öğelerin ayrı bağlantısı yok, takip edilemiyor.")
        with self.lock:
            if any(f["url"] == url for f in self.follows.values()):  # çözülürken ikinci kez istenmiş
                raise UserError("Bu listeyi zaten takip ediyorsun.")
            item = {
                "id": uuid.uuid4().hex[:12], "url": url, "title": found["title"][:300], "choice": choice,
                "subtitle": str(subtitle) if subtitle else None, "tags": tags if isinstance(tags, bool) else None,
                "sponsors": sponsors if isinstance(sponsors, bool) else None,
                "extra": extra, "seen": [self._item_key(i) for i in found["items"]], "checked": time.time(), "added": 0, "error": None,
                "full": len(found["items"]) >= FOLLOW_SCAN, "language": "en" if language == "en" else "tr",
            }
            self.follows[item["id"]] = item
            self._save()

    def _need_probe(self) -> None:
        if not self.probe:
            raise UserError("Sponsor bölümlerini atlamak için ffprobe gerekiyor. FFmpeg'in tam sürümünü kur.")

    # ---------- ön ayarlar ----------
    @staticmethod
    def _read_preset(data: dict) -> dict:
        """Yalnızca bilinen seçimler saklanır; ek seçenekler de EXTRAS listesiyle sınırlıdır."""
        name = " ".join(clean_text(data.get("name")).split())[:40].strip()
        if not name:
            raise UserError("Ön ayara bir ad ver.")
        choice = valid_choice(data.get("choice"))
        subtitle = str(data.get("subtitle") or "")
        if subtitle and not SUBTITLE_CODE.fullmatch(subtitle):
            raise UserError("Altyazı dili geçersiz.")
        extra = " ".join(str(data.get("extra") or "").split())
        read_extra(extra)
        return {"name": name, "choice": choice, "subtitle": "" if choice in AUDIO_FORMATS else subtitle,
                "tags": data.get("tags") is True, "sponsors": data.get("sponsors") is True, "extra": extra, "default": data.get("default") is True}

    def save_preset(self, data: dict) -> None:
        """Yeni ön ayar ekler; "id" verilmişse onu değiştirir."""
        preset = self._read_preset(data)
        self._check_choice(preset["choice"])
        if preset["sponsors"]:
            self._need_probe()
        with self.lock:
            key = str(data.get("id") or "")
            if key and key not in self.presets:
                raise UserError("Bu ön ayar artık yok.")
            if any(row["name"].casefold() == preset["name"].casefold() for other, row in self.presets.items() if other != key):
                raise UserError("Bu adda bir ön ayar zaten var.")
            if not key and len(self.presets) >= MAX_PRESETS:
                raise UserError(f"En fazla {MAX_PRESETS} ön ayar olabilir.")
            if preset["default"]:
                for row in self.presets.values():
                    row["default"] = False
            key = key or uuid.uuid4().hex[:12]
            self.presets[key] = {"id": key} | preset
            self._save()

    def remove_preset(self, preset_id: object) -> None:
        with self.lock:
            if not self.presets.pop(str(preset_id), None):
                raise UserError("Bu ön ayar artık yok.")
            self._save()

    def unfollow(self, follow_id: object) -> None:
        with self.lock:
            if not self.follows.pop(str(follow_id), None):
                raise UserError("Bu liste artık takipte değil.")
            self._save()

    def check_follow(self, follow_id: object) -> dict:
        with self.checking:
            item = self.follows.get(str(follow_id))
            if not item:
                raise UserError("Bu liste artık takipte değil.")
            try:
                found = self.analyze(item["url"], True, FOLLOW_SCAN, language=item.get("language"))
                seen, items, tail = set(item["seen"]), found.get("items", []), []
                fresh = [i for i in items if self._item_key(i) not in seen]
                if item.get("full", len(seen) >= FOLLOW_SCAN) and len(fresh) < len(items):
                    # Uzun listeden bir şey silinince sondan görünenler yeni değil, bakılan sınırın ardındaki eskilerdir.
                    while self._item_key(items[-1 - len(tail)]) not in seen:
                        tail.append(fresh.pop())
                if self.follows.get(item["id"]) is not item:
                    raise UserError("Bu liste artık takipte değil.")
                for start in range(0, len(fresh), MAX_PLAYLIST):
                    self.add(fresh[start:start + MAX_PLAYLIST], item["choice"], subtitle=item.get("subtitle"), group=item["title"], tags=item.get("tags"), sponsors=item.get("sponsors"),
                             language=item.get("language"), extra=item.get("extra"))
            except UserError as error:
                with self.lock:
                    item.update(checked=time.time(), error=str(error))
                    self._save()
                raise
            with self.lock:
                # Listeden çıkıp geri gelen öğe yeniden inmesin diye eskiler de hatırlanır.
                item["seen"] = ([self._item_key(i) for i in fresh + tail] + item["seen"])[:FOLLOW_SCAN * 5]
                item.update(full=len(items) >= FOLLOW_SCAN, checked=time.time(), error=None, added=item["added"] + len(fresh))
                self._save()
            return {"added": len(fresh)}

    def _check_quietly(self, follow_id: str) -> None:
        try:
            self.check_follow(follow_id)
        except UserError:
            pass
        except Exception as error:
            print(spoken("Takip denetlenemedi", "Could not check a followed playlist") + f": {error!r}", file=sys.stderr)
            with self.lock:
                if follow_id in self.follows:
                    self.follows[follow_id].update(checked=time.time(), error="Denetlenemedi.")

    def analyze(self, raw_url: object, whole_list: bool = False, limit: int = MAX_PLAYLIST, public_only: bool = False,
                language: object = "tr") -> dict:
        """language, sitenin başlık vermediği içeriğe yazılacak yedek başlığın dilidir."""
        url = clean_url(raw_url)
        if public_only and is_private(url):
            raise UserError(PRIVATE)
        options = self._base_options() | {
            "extract_flat": "in_playlist",
            "noplaylist": not whole_list,
            "playlistend": limit,
            "skip_download": True,
        }
        try:
            with public_network(public_only), yt_dlp.YoutubeDL(options) as ydl:
                info = ydl.sanitize_info(ydl.extract_info(url, download=False))
        except DownloadError as error:
            raise UserError(explain(error)) from error
        if not info:
            raise UserError("Bu bağlantıda indirilebilir bir şey bulunamadı.")
        if not whole_list and info.get("_type", "video") == "video" and not info.get("is_live"):
            with self.lock:
                self.known[url] = (time.monotonic(), yt_dlp.YoutubeDL.sanitize_info(info, remove_private_keys=True))
                while len(self.known) > 12:
                    del self.known[next(iter(self.known))]
        if info.get("_type") in ("playlist", "multi_video"):
            return self._describe_list(url, info, language)
        return self._describe_single(url, info, whole_list, language)

    @staticmethod
    def _thumb(info: dict) -> str:
        if info.get("thumbnail"):
            return info["thumbnail"]
        thumbs = [t for t in info.get("thumbnails") or [] if t.get("url")]
        return thumbs[-1]["url"] if thumbs else ""

    def _describe_list(self, url: str, info: dict, language: object = "tr") -> dict:
        items = []
        outside = not is_private(url, resolve=False)
        for index, entry in enumerate(info.get("entries") or [], 1):
            if not entry:
                continue
            is_link = entry.get("_type") in ("url", "url_transparent")
            if is_link and outside and is_private(entry["url"], resolve=False):
                continue  # internetteki bir liste ev ağındaki cihazlara istek attıramaz
            items.append({
                "url": entry["url"] if is_link else url,
                # Aynı sayfadaki birden çok medya, sıra numarasıyla indirilir.
                "item": None if is_link else index,
                "title": entry.get("title") or words(language)["item"].format(index),
                "duration": entry.get("duration"),
                "thumb": self._thumb(entry),
            })
        if not items:
            raise UserError("Bu listede indirilebilir öğe yok.")
        return {
            "kind": "list",
            "url": url,
            "title": info.get("title") or words(language)["list"],
            "author": info.get("uploader") or info.get("channel") or "",
            "items": items,
            "limited": len(items) >= MAX_PLAYLIST,
            "video": [1080, 720, 480, 360],
        }

    def _describe_single(self, url: str, info: dict, whole_list: bool, language: object = "tr") -> dict:
        if info.get("is_live"):
            raise UserError("Canlı yayınlar yayın bitince indirilebilir.")
        formats = info.get("formats") or [info]
        sizes: dict[int, float] = {}
        audio_size = max(
            (f.get("filesize") or f.get("filesize_approx") or 0 for f in formats if f.get("vcodec") == "none"),
            default=0,
        )
        for fmt in formats:
            # Dikey videolarda "1080p" kısa kenarı anlatır.
            sides = [s for s in (fmt.get("width"), fmt.get("height")) if s]
            if fmt.get("vcodec") == "none" or not sides:
                continue
            size = fmt.get("filesize") or fmt.get("filesize_approx") or 0
            if size and fmt.get("acodec") == "none":
                size += audio_size
            sizes[min(sides)] = max(sizes.get(min(sides), 0), size)
        has_video = any(f.get("vcodec") != "none" for f in formats)
        query = parse_qs(urlsplit(url).query)
        return {
            "kind": "single",
            "url": url,
            "title": info.get("title") or words(language)["untitled"],
            "author": info.get("uploader") or info.get("channel") or ("" if info.get("extractor_key") == "Generic" else info.get("extractor_key")) or "",
            "duration": info.get("duration"),
            "thumb": self._thumb(info),
            "video": sorted(sizes, reverse=True),
            "sizes": {str(k): int(v) for k, v in sizes.items() if v},
            "has_video": has_video,
            "formats": list_formats(formats, info.get("duration")) if self.ffmpeg else None,  # birleştirmek FFmpeg ister
            "subtitles": sorted(k for k in info.get("subtitles") or {} if SUBTITLE_CODE.fullmatch(k)),
            "has_list": bool(query.get("list")) and not whole_list,
        }

    # ---------- kuyruk ----------
    @staticmethod
    def _clip(start: object, end: object) -> tuple[float, float | None] | None:
        if start in (None, 0) and end is None:
            return None
        numbers = [n for n in (start, end) if n is not None]
        if any(isinstance(n, bool) or not isinstance(n, (int, float)) or not 0 <= n < 1e6 for n in numbers):
            raise UserError("Kesit süresi geçersiz.")
        if end is not None and end <= (start or 0):
            raise UserError("Kesitin bitişi başlangıcından sonra olmalı.")
        return start or 0, end

    def add(self, items: object, choice: object, start: object = None, end: object = None, subtitle: object = None,
            group: object = None, force: bool = False, public_only: bool = False, tags: object = None,
            video: object = None, audio: object = None, sponsors: object = None, private: bool = False, language: object = "tr", extra: object = None,
            at: object = None) -> dict:
        """tags ve sponsors verilmezse Ayarlar'daki seçim geçerlidir. video ve audio, sitenin biçim kimlikleridir.
        at, "02:00" gibi bir saattir; indirme o saat ilk geldiğinde başlar."""
        at = self._next_time(at) if at else None
        clip = self._clip(start, end)
        if private and public_only:  # dosyaya yalnızca listeden ulaşabildiği için telefonun işine yaramaz
            raise UserError("Özel indirme yalnızca MediaShizu'nun çalıştığı cihazda kullanılabilir.")
        if (clip or subtitle) and not self.ffmpeg:
            raise UserError("Kesit ve altyazı için FFmpeg gerekiyor.")
        if clip and (not isinstance(items, list) or len(items) != 1):
            raise UserError("Kesit tek videoda kullanılabilir.")
        if clip and subtitle:
            raise UserError("Kesit alırken altyazı eklenemez.")
        if subtitle and not SUBTITLE_CODE.fullmatch(str(subtitle)):
            raise UserError("Altyazı dili geçersiz.")
        choice = self._check_choice(choice)
        for key in (video, audio):
            if key and (not isinstance(key, str) or not FORMAT_ID.fullmatch(key)):
                raise UserError("Biçim seçimi geçersiz.")
        if video or audio:
            if not self.ffmpeg:
                raise UserError("Bu işlem için FFmpeg gerekiyor.")
            if not isinstance(items, list) or len(items) != 1:
                raise UserError("Biçim tek videoda seçilebilir.")
        skip = (sponsors if isinstance(sponsors, bool) else self.settings["sponsors"]) and not clip  # kesitte süreler tutmaz
        if skip:
            if public_only and not self.settings["sponsors"] and not any(p["sponsors"] for p in self.presets.values()):
                raise UserError("Bu seçenek yalnızca MediaShizu'nun çalıştığı cihazda açılabilir.")
            self._need_probe()
        extra = " ".join(str(extra or "").split())
        read_extra(extra)
        if extra and public_only and not any(p["extra"] == extra for p in self.presets.values()):
            raise UserError("Bu seçenek yalnızca MediaShizu'nun çalıştığı cihazda açılabilir.")
        if not isinstance(items, list) or not 1 <= len(items) <= MAX_PLAYLIST:
            raise UserError("İndirilecek bir şey seç.")
        folder = safe_name(group) if group and self.settings["lists"] else ""
        wanted, fresh, repeated = [], 0, 0
        for item in items:
            if not isinstance(item, dict):
                raise UserError("Geçersiz istek.")
            index = item.get("item")
            job = {
                "id": uuid.uuid4().hex[:12],
                "url": clean_url(item.get("url")),
                "item": index if isinstance(index, int) and index > 0 else None,
                "title": clean_text(item.get("title")) or words(language)["untitled"],
                "thumb": clean_text(item.get("thumb"), 2000),
                "choice": choice,
                "clip": list(clip) if clip else None,
                "group": folder,
                # Duraklatılmış indirme, ayar değişse de başladığı adla sürer.
                "names": self.settings["names"],
                "folders": "" if folder else self.settings["folders"],
                "language": "en" if language == "en" else "tr",
                "force": force,
                "subtitle": str(subtitle) if subtitle else None,
                "tags": tags if isinstance(tags, bool) else None,
                "video": video if video and choice not in AUDIO_FORMATS else None,
                "audio": audio or None,
                "sponsors": skip,
                "extra": extra,
                "at": at,
                "status": "queued",
                "percent": 0,
                "speed": None,
                "eta": None,
                "size": None,
                "path": None,
                "error": None,
                "created": time.time(),
            }
            if private:
                job["private"] = True
            if public_only:
                if is_private(job["url"]):
                    raise UserError(PRIVATE)
                job["public"] = True
            wanted.append(job)
        with self.lock:
            known = {self._same_key(job): job for job in self.jobs.values()}
            for job in wanted:
                twin = known.get(self._same_key(job))
                if twin and (twin["status"] in ACTIVE or twin["status"] == "paused"
                             or (not force and twin["status"] == "done" and os.path.exists(twin["path"] or ""))):
                    repeated += 1
                    continue
                if twin:  # aynı dosya listede iki kez durmasın
                    job["language"] = twin.get("language", "tr")  # yenilenen dosyanın adı aynı kalır
                    job.update({k: v for k, v in (("fav", twin.get("fav")), ("old", twin["path"] or twin.get("old"))) if v})
                    del self.jobs[twin["id"]]
                    self._drop_temp(twin)
                known[self._same_key(job)] = self.jobs[job["id"]] = job
                fresh += 1
            self._save()
        self._pump()
        return {"added": fresh, "repeated": repeated}

    @staticmethod
    def _next_time(clock: object) -> float:
        """Saatin bundan sonra ilk geleceği an."""
        if not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", str(clock)):
            raise UserError("Başlama saati geçersiz.")
        now = time.localtime()
        moments = (time.mktime((now.tm_year, now.tm_mon, now.tm_mday + day, int(str(clock)[:2]), int(str(clock)[3:]), 0, 0, 0, -1)) for day in (0, 1))
        return next(moment for moment in moments if moment > time.time())

    @staticmethod
    def _same_key(job: dict) -> tuple:
        return *Engine._content_key(job), job["choice"], str(job.get("clip")), bool(job.get("private"))

    @staticmethod
    def _content_key(job: dict) -> tuple:
        """Bu alanları aynı olan indirmeler aynı dosyayı yeniler, farklı olanlar yan yana durur."""
        return job["url"], job["item"], job.get("subtitle"), job.get("video"), job.get("audio"), bool(job.get("sponsors")), job.get("extra") or ""

    def _pump(self) -> None:
        with self.lock:
            due = [j for j in self.jobs.values() if j["status"] == "queued" and j["at"] and j["at"] <= time.time()]
            for job in due:
                job.update(at=None, now=True)  # kendi saati, Ayarlar'daki saat aralığından önce gelir
            if due:
                self._save()
            running = sum(j["status"] in ("running", "processing") for j in self.jobs.values())
            for job in sorted(self.jobs.values(), key=lambda j: j.get("rank", 0)):
                if running >= self.settings["parallel"]:
                    break
                if job["status"] == "queued" and not self._must_wait(job):
                    job["status"] = "running"
                    running += 1
                    threading.Thread(target=self._run, args=(job,), daemon=True).start()

    def first(self, job_id: object) -> None:
        """Sıranın başına alır; saatini bekliyorsa beklemeden başlatır."""
        with self.lock:
            job = self._get(job_id)
            if job["status"] != "queued":
                raise UserError("Yalnızca sıradaki indirmeler öne alınabilir.")
            job.update(rank=min(j.get("rank", 0) for j in self.jobs.values()) - 1, now=True, at=None)
            self._save()
        self._pump()

    def _place(self, job: dict, ready: Path, info: dict | None = None) -> str:
        """Biten dosyayı seçilen adla hedef klasöre taşır. Aynı adlı dosya bu içeriğin eski kopyası değilse yanına numara koyar."""
        info = info or {}
        # Ad burada konur: geçici dosyaların adı hep aynı kaldığı için yarım indirmeler sürdürülebilir.
        name = Path(lead_of(info, job.get("names", "")) + ready.name)
        if place := subfolder_of(info, job.get("folders", ""), job["url"]):
            try:
                (Path(self.settings["folder"]) / place).mkdir(parents=True, exist_ok=True)
                job["place"] = place
            except OSError:  # aynı adda bir dosya olabilir; indirilen kaybolmasın, ana klasöre konur
                job.pop("place", None)
        folder = self._home(job)
        same = lambda other: self._content_key(other) == self._content_key(job)  # noqa: E731
        with self.lock:
            others = [other for other in self.jobs.values() if other is not job and other["path"]]
            taken = {other["path"] for other in others if not same(other)}
            own = {other["path"] for other in others if same(other) and not other.get("tool")} | {job.get("old")}
            taken |= {other["placing"] for other in self.jobs.values() if other is not job and other.get("placing")}
            number, target = 1, folder / name
            # Listeden silinmiş indirmelerin ve kullanıcının dosyaları da ezilmez.
            while str(target) in taken or (target.exists() and str(target) not in own):
                number += 1
                target = folder / f"{name.stem} ({number}){name.suffix}"
            job["placing"] = str(target)
            self._save()  # taşırken kapanırsa yarım kopya sonraki açılışta silinir
        # Kopyalama yarıda kalırsa hedefte bozuk dosya durmasın.
        part = target.with_name(target.name + ".part")
        try:
            shutil.move(ready, part)
            os.replace(part, target)
        finally:
            part.unlink(missing_ok=True)
        return str(target)

    def _home(self, job: dict) -> Path:
        folder = Path(self.settings["folder"])
        return folder / (job.get("group") or job.get("place") or "")

    def _check_space(self, job: dict, left: int, total: int) -> None:
        """Birleştirme sırasında dosyanın ikinci bir kopyası oluştuğu için boyutun fazlası istenir."""
        for place, need in ((DATA_DIR, left + total), (self._home(job), total)):
            free = shutil.disk_usage(place).free
            if free < need:
                raise UserError(f"Yeterli yer yok: yaklaşık {human(need)} gerekiyor, {human(free)} boş.")

    def _job_options(self, job: dict, temp: Path) -> dict:
        choice = job["choice"]
        tags = (self.settings["tags"] if job.get("tags") is None else job["tags"]) and bool(self.ffmpeg)
        post: list[dict] = []
        options = self._base_options() | {
            "paths": {"home": str(temp / "bitti"), "temp": str(temp)},
            "noplaylist": job["item"] is None,
            "concurrent_fragment_downloads": self.settings["connections"],
            "mediashizu_connections": self.settings["connections"],
            "updatetime": False,
            "postprocessors": post,
            "postprocessor_args": {"modifychapters+ffmpeg_i": studio.SAFE_JOIN} | {f"{name}+ffmpeg_i": studio.SAFE_EXTRAS for name in (
                "extractaudio", "merger", "metadata", "embedthumbnail", "embedsubtitle", "thumbnailsconvertor", "videoremuxer",
                "fixupm3u8", "fixupm4a", "fixupstretched", "fixuptimestamp", "fixupduration", "fixupduplicatemoov")},
        }
        if job.get("force"):
            options["overwrites"] = True
        if self.settings["limit"]:
            options["ratelimit"] = self.settings["limit"] * 1024 * 1024
        # Kimlik tırnak içinde süzgeç olarak yazılır; "mp4" veya "best" adlı bir biçim yt-dlp'nin kısaltmasıyla karışmaz.
        exact = lambda kind, key: f"{kind}[format_id='{key}']"  # noqa: E731
        video, audio = job.get("video"), job.get("audio")
        # Tek içerik beklenen adres liste çıkarsa hepsi değil, yalnızca ilki iner.
        options["playlist_items"] = str(job["item"] or 1)
        if choice in AUDIO_FORMATS:
            codec, bitrate = AUDIO_FORMATS[choice]
            label = f"{bitrate}k" if bitrate else words(job.get("language"))["audio"]
            options["format"] = exact("ba", audio) if audio else "ba[ext=m4a]/ba/b" if codec == "m4a" else "ba/b"
            post.append({"key": "FFmpegExtractAudio", "preferredcodec": codec, "preferredquality": bitrate})
            if tags:
                options["writethumbnail"] = True
                post += [
                    {"key": "FFmpegThumbnailsConvertor", "format": "jpg", "when": "before_dl"},
                    {"key": "FFmpegMetadata"},
                    {"key": "EmbedThumbnail"},
                ]
        else:
            label = "%(height&{}p|video)s"
            options["format"] = "bv*+ba/b" if self.ffmpeg else "b"
            if video:  # görüntünün kendi sesi varsa yt-dlp ikinci sesi eklemez
                options["format"] = f"{exact('bv*', video)}+{exact('ba', audio)}" if audio else f"{exact('bv*', video)}+ba/{exact('bv*', video)}"
            elif audio:
                options["format"] = f"bv+{exact('ba', audio)}"
            # "res:1080" üst sınırdır; eşitlikte her cihazda açılan H.264 + AAC seçilir.
            options["format_sort"] = ["res" if choice == "best" else f"res:{choice}", "fps", "vcodec:h264", "acodec:aac"]
            # Site ses kodeğini bildirmediğinde yt-dlp MKV seçer; MP4 daha çok cihazda açılır.
            options["merge_output_format"] = "mp4"
            if tags:
                post.append({"key": "FFmpegMetadata"})
            if job.get("subtitle"):
                options.update(writesubtitles=True, subtitleslangs=[re.escape(job["subtitle"])])
                post.append({"key": "FFmpegEmbedSubtitle"})
        if job.get("sponsors") and not job.get("clip"):
            # Bölümler inmeden önce sorulur, dosya hazır olunca kesilir: altyazıdan sonra, etiketlerden önce.
            order = ["FFmpegExtractAudio", "FFmpegEmbedSubtitle", "ModifyChapters"]
            post.append({"key": "ModifyChapters", "remove_sponsor_segments": ["sponsor"]})
            post.sort(key=lambda step: order.index(step["key"]) if step["key"] in order else len(order))
            post.insert(0, {"key": "SponsorBlock", "categories": ["sponsor"], "when": "after_filter"})
        if job.get("clip"):
            start, end = job["clip"]
            options["download_ranges"] = download_range_func([], [(start, float("inf") if end is None else end)])
            options["force_keyframes_at_cuts"] = True  # kesit tam istenen saniyede başlar
            word = words(job.get("language"))
            label += f", {start:g}-{word['end'] if end is None else format(end, 'g')} {word['seconds']}"
        self._apply_extra(options, read_extra(job.get("extra")), choice in AUDIO_FORMATS)
        if IS_ANDROID:
            options["windowsfilenames"] = True  # ortak depolama : ? * gibi karakterleri kabul etmez
        # Önüne bölüm eklenecekse başlık o kadar kısalır.
        most = 150 - (MAX_LEAD if job.get("names", "title") != "title" else 0)
        options["outtmpl"] = {"default": f"%(title).{most}B ({label}) [%(id).40B].%(ext)s"}
        return options

    def _apply_extra(self, options: dict, extra: dict, audio: bool) -> None:
        for name, value in extra.items():
            key = EXTRAS[name][0]
            if key == "ratelimit":  # Ayarlar'daki sınır aşılamaz
                options[key] = min(value, options.get(key) or value)
            elif key == "format_sort":  # seçilen kalite önde kalır
                options[key] = options.get(key, [])[:1] + value + options.get(key, [])[1:]
            elif key == "chapters":
                if self.ffmpeg and not any(step["key"] == "FFmpegMetadata" for step in options["postprocessors"]):  # etiketler bölümleri zaten yazar
                    options["postprocessors"].append({"key": "FFmpegMetadata", "add_metadata": False, "add_chapters": True})
            elif key == "source_address":
                options[key] = "0.0.0.0"
            elif key != "merge_output_format" or not audio:
                options[key] = value

    def _run(self, job: dict) -> None:
        temp = DATA_DIR / "temp" / job["id"]

        def check() -> None:
            if job["id"] in self.cancelled or job["id"] in self.held:
                raise DownloadCancelled("cancelled")

        def on_progress(event: dict) -> None:
            check()
            if event["status"] == "finished" and looks_like_playlist(event.get("filename")):
                raise UserError("Site video yerine bir oynatma listesi gönderdi, indirilmedi.")
            if event["status"] != "downloading":
                return
            done = event.get("downloaded_bytes") or 0
            total = event.get("total_bytes") or event.get("total_bytes_estimate") or 0
            info = event.get("info_dict") or {}
            parts = info.get("requested_formats") or []
            # Görüntü ve ses ayrı iner; ikisi tek yüzde olarak gösterilir.
            percent = done / total * 100 if total else 0
            with self.lock:
                if job["title"].startswith(("http://", "https://")) and info.get("title"):
                    job.update(title=clean_text(info["title"]), thumb=job["thumb"] or info.get("thumbnail") or "")
                fresh_part = total and job.get("_part") != event.get("filename")
                if fresh_part:
                    job["_base"] = job["percent"] if job.get("_part") else 0
                    job["_part"] = event.get("filename")
                base = job.get("_base", 0)
                span = 90 if info.get("vcodec") != "none" and info.get("acodec") == "none" and not parts else 100 - base
                job.update(
                    status="running",
                    percent=round(max(job["percent"], min(100, base + percent * span / 100)), 1),
                    speed=event.get("speed"),
                    eta=event.get("eta"),
                    size=total or job["size"],
                    note=None,
                )
            if fresh_part:
                self._check_space(job, max(0, total - done), total)

        def on_post(event: dict) -> None:
            check()
            if event["status"] == "started" and event.get("postprocessor") not in ("ThumbnailsConvertor", "SponsorBlock", "SubtitleVariant"):
                with self.lock:
                    job.update(status="processing", speed=None, eta=None)

        parts.watching.check = check
        try:
            check()
            if job.get("tool"):
                return self._run_tool(job, temp)
            self._home(job).mkdir(parents=True, exist_ok=True)
            options = self._job_options(job, temp)
            options.update(progress_hooks=[on_progress], postprocessor_hooks=[on_post])
            info = self._download(job, options, check)
            check()
            if info and "entries" in info:
                info = next((e for e in info["entries"] if e), None)
            files = (info or {}).get("requested_downloads") or []
            ready = files[0].get("filepath") if files else None
            if not ready or not os.path.exists(ready):
                raise UserError("İndirme bitti ama dosya oluşmadı.")
            path = self._place(job, Path(ready), info)
            with self.lock:
                job.update(status="done", percent=100, path=path, size=os.path.getsize(path), error=None, detail=None)
                job.pop("old", None)
                if job.get("private"):
                    self.jobs.pop(job["id"], None)
                    self.private_done += 1
            self._drop_temp(job)
        except (DownloadCancelled, studio.Stopped):
            with self.lock:
                job.update(status="paused" if job["id"] in self.cancelled else "queued")
        except Exception as error:  # iş parçacığı sessizce ölmemeli
            with self.lock:
                if job["id"] in self.cancelled or job["id"] in self.held:
                    job.update(status="paused" if job["id"] in self.cancelled else "queued")
                else:
                    job.update(status="error", error=explain(error), detail=raw_text(error)[:2000])
                    if not job.get("private"):  # Windows'ta bu satırlar günlük dosyasına yazılır
                        print(spoken("İndirme hatası", "Download error") + f": {raw_text(error)[:300]}", file=sys.stderr)
        finally:
            # Yarım parçalar durur; "Devam et" kaldığı yerden sürdürür.
            with self.lock:
                for key in RUN_ONLY:
                    job.pop(key, None)
                job.update(speed=None, eta=None)
                self.cancelled.discard(job["id"])
                self.held.discard(job["id"])
                self._save_twice() if job.get("private") else self._save()
            self._pump()

    # ---------- atölye ----------
    def make(self, job_id: object, tool: object, start: object, value: object, language: object = "tr") -> None:
        with self.lock:
            source = self._get(job_id)
            if source["status"] != "done":
                raise UserError("Önce indirme bitmeli.")
            self.file_path(job_id)
            if not self.ffmpeg:
                raise UserError("Bu işlem için FFmpeg gerekiyor.")
            try:
                tool, start, value = studio.check(tool, start, value)
            except studio.StudioError as error:
                raise UserError(str(error)) from None
            self._add_tool(source, tool, studio.TOOLS[tool], source["path"], start, value, "en" if language == "en" else "tr")

    def _add_tool(self, source: dict, tool: str, label: str, path: str, start: float, value: int, language: str) -> None:
        job = {
            "id": uuid.uuid4().hex[:12], "url": source["url"], "item": source["item"], "title": source["title"],
            "thumb": source["thumb"], "choice": f"{tool}-{value}-{start:g}", "clip": None, "subtitle": None,
            "group": source.get("group") or "", "place": source.get("place") or "", "tool": tool, "label": label, "source": path, "language": language,
            "start": start, "value": value, "status": "queued", "percent": 0, "speed": None, "eta": None, "size": None,
            "path": None, "error": None, "created": time.time(),
        }
        self.jobs[job["id"]] = job
        self.first(job["id"])

    def _run_tool(self, job: dict, temp: Path) -> None:
        def progress(percent: float) -> None:
            with self.lock:
                job["percent"] = round(min(99, percent), 1)

        if job["tool"] not in studio.TOOLS:
            raise UserError("Bu özellik artık yok.")
        source = Path(job["source"])
        if not source.is_file():
            raise UserError("Kaynak dosya taşınmış veya silinmiş.")
        made = studio.make(self.ffmpeg, source, self._home(job), temp, job["tool"], job["start"], job["value"],
                           progress, lambda: job["id"] in self.cancelled, words(job.get("language"))["status"])
        with self.lock:
            job.update(status="done", percent=100, path=str(made[0]), files=[str(p) for p in made],
                       size=sum(p.stat().st_size for p in made), error=None, detail=None)
        self._drop_temp(job)

    def _take_known(self, job: dict) -> dict | None:
        """"Getir" ile az önce çözülen bağlantıyı verir; site ikinci kez beklenmez."""
        with self.lock:
            moment, info = self.known.pop(job["url"], (0, None))
            if info and not job["item"] and time.monotonic() - moment < KNOWN_FOR:
                return info
        return None

    def _download(self, job: dict, options: dict, check) -> dict:
        """İndirir; bağlantı koparsa bekleyip kaldığı yerden sürdürür."""
        if job.get("public") and is_private(job["url"]):  # adres eklendikten sonra değişmiş olabilir
            raise UserError(PRIVATE)
        for attempt in range(len(RETRY_WAITS) + 1):
            try:
                if "cookiefile" in options:
                    # yt-dlp kapanırken bu belleğe yazar; her deneme temiz kopyayla başlar.
                    options["cookiefile"] = io.StringIO(self.cookie_file.read_text("utf-8")) if self.cookie_file.exists() else None
                with public_network(bool(job.get("public"))), yt_dlp.YoutubeDL(options) as ydl:
                    if options.get("writesubtitles"):
                        ydl.add_post_processor(SubtitleVariantPP(job["subtitle"]), when="pre_process")
                    if known := self._take_known(job):
                        try:
                            return ydl.process_ie_result(known, download=True)
                        except DownloadError:  # adreslerin süresi dolmuş olabilir, baştan çözülür
                            check()
                    return ydl.extract_info(job["url"], download=True)
            except DownloadError as error:
                if attempt == len(RETRY_WAITS) or not TRANSIENT.search(raw_text(error)):
                    raise
                until = time.monotonic() + RETRY_WAITS[attempt]
                while (left := until - time.monotonic()) > 0:
                    check()
                    with self.lock:
                        job.update(status="running", speed=None, eta=None, note=(
                            f"Bağlantı koptu, {int(left) + 1} sn sonra yeniden denenecek ({attempt + 1}/{len(RETRY_WAITS)})"))
                        for key in ("_part", "_base"):
                            job.pop(key, None)
                    time.sleep(.5)
                with self.lock:
                    job["note"] = None
        raise AssertionError

    def _get(self, job_id: object) -> dict:
        job = self.jobs.get(str(job_id))
        if not job:
            raise UserError("Bu indirme artık listede yok.")
        return job

    def pause(self, job_id: object) -> None:
        with self.lock:
            job = self._get(job_id)
            if job["status"] == "queued":
                job["status"] = "paused"
                self._save()
            elif job["status"] in ACTIVE:
                self.cancelled.add(job["id"])
                job["stopping"] = True

    def retry(self, job_id: object) -> None:
        with self.lock:
            job = self._get(job_id)
            if job["status"] not in ("error", "paused"):
                raise UserError("Bu indirme yeniden denenemez.")
            job.update(status="queued", error=None)
            self._save()
        self._pump()

    def remove(self, job_id: object) -> None:
        """Yalnızca listeden siler, indirilen dosyaya dokunmaz."""
        with self.lock:
            job = self._get(job_id)
            if job["status"] in ACTIVE:
                raise UserError("Önce indirmeyi duraklat.")
            del self.jobs[job["id"]]
            self._drop_temp(job)
            self._save_twice() if job.get("private") else self._save()

    def pause_all(self) -> None:
        with self.lock:
            for job in self.jobs.values():
                if job["status"] == "queued":
                    job["status"] = "paused"
                elif job["status"] in ACTIVE:
                    self.cancelled.add(job["id"])
                    job["stopping"] = True
            self._save()

    def resume_all(self) -> None:
        with self.lock:
            for job in self.jobs.values():
                if job["status"] in ("paused", "error"):
                    job.update(status="queued", error=None, detail=None)
            self._save()
        self._pump()

    def delete_file(self, job_id: object) -> None:
        """İndirilen dosyayı diskten siler ve kaydı kaldırır."""
        with self.lock:
            job = self._get(job_id)
            if job["status"] != "done":
                raise UserError("Yalnızca tamamlanan dosyalar silinebilir.")
            try:
                for path in job.get("files") or [job["path"] or ""]:
                    Path(path).unlink(missing_ok=True)
            except OSError:
                raise UserError("Dosya silinemedi. Başka bir programda açık olabilir.") from None
            self.remove(job_id)

    def summary(self) -> dict:
        """Android bildirimi için kısa durum."""
        with self.lock:
            later = [j["at"] for j in self.jobs.values() if j["status"] == "queued" and j["at"]]
            active = [j for j in self.jobs.values() if j["status"] in ACTIVE and not (j["status"] == "queued" and j["at"])]
            return {
                "next": int(min(later, default=0)),  # telefon bu anda uyandırılır
                "active": len(active),
                "percent": int(sum(j["percent"] for j in active) / len(active)) if active else 0,
                "speed": sum(j["speed"] or 0 for j in active),
                "title": ("MediaShizu" if active[0].get("private") else active[0]["title"]) if active else "",
                "finished": {j["id"]: [j["status"], "" if j.get("private") else j["title"]] for j in self.jobs.values() if j["status"] in ("done", "error")}
                | {f"private-{number}": ["done", ""] for number in range(self.private_done)},
            }

    def clear(self) -> None:
        with self.lock:
            self.jobs = {k: j for k, j in self.jobs.items() if j["status"] != "done" or j.get("fav")}
            self._save()

    def file_path(self, job_id: object, number: int = 0) -> Path:
        job = self._get(job_id)
        files = job.get("files") or [job["path"] or ""]
        path = Path(files[number] if 0 <= number < len(files) else "")
        if not path.is_file():
            raise UserError("Dosya taşınmış veya silinmiş.")
        return path

    def reveal_target(self, job_id: object = None) -> Path:
        if job_id:
            return self.file_path(job_id)
        folder = Path(self.settings["folder"])
        folder.mkdir(parents=True, exist_ok=True)
        return folder
