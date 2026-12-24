# Copyright (C) 2026 shizukaprotect
# SPDX-License-Identifier: GPL-3.0-only
"""MediaShizu: kendi bilgisayarında çalışan video ve ses indirici.

Çalıştır: python mediashizu.py [--port 8765] [--tab] [--no-browser]
"""
from __future__ import annotations

import argparse
import hmac
import ipaddress
import json
import os
import re
import secrets
import shutil
import socket
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, quote, urlsplit

from engine import DATA_DIR, IS_ANDROID, IS_TERMUX, MAX_SONG, Engine, UserError, adopt_old_data, write_private

WEB = Path(__file__).resolve().parent / "web"
PAGES = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/style.css": ("style.css", "text/css; charset=utf-8"),
    "/app.js": ("app.js", "text/javascript; charset=utf-8"),
    "/shizu3d.js": ("shizu3d.js", "text/javascript; charset=utf-8"),
    "/shizu-worker.js": ("shizu-worker.js", "text/javascript; charset=utf-8"),
    "/shizu-ritmi.mp3": ("shizu-ritmi.mp3", "audio/mpeg"),
    "/icon.png": ("icon.png", "image/png"),
    "/shizu-uyuyor.png": ("shizu-uyuyor.png", "image/png"),
    "/shizu-merakli.png": ("shizu-merakli.png", "image/png"),
    "/shizu-yuzuyor.svg": ("shizu-yuzuyor.svg", "image/svg+xml"),
    "/dalga.svg": ("dalga.svg", "image/svg+xml"),
    "/manifest.webmanifest": ("manifest.webmanifest", "application/manifest+json"),
    "/icon-192.png": ("icon-192.png", "image/png"),
    "/icon-512.png": ("icon-512.png", "image/png"),
    "/dmsans.woff": ("dmsans.woff", "font/woff"),
}
# Uygulamanın içinden okunabilen lisans metinleri.
LICENCES = {"/lisans/gpl": "LICENSE", "/lisans/parcalar": "LICENSE-3RDPARTY.md", "/lisans/maskot": "web/LISANS-maskot.txt", "/lisans/yazi": "web/OFL-DMSans.txt"}
# Bağlı telefonun gördüğü alanlar; yeni eklenen bir alan kendiliğinden sızmasın diye tek tek yazılır.
REMOTE_FIELDS = ("id", "url", "item", "title", "thumb", "choice", "clip", "subtitle", "group", "tool", "label", "status", "percent", "speed",
                 "eta", "size", "error", "note", "missing", "fav", "now", "stopping", "created")
CSP = ("default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self'; media-src 'self'; manifest-src 'self'; "
       "img-src 'self' https: data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
# İnen dosyalar arayüzle aynı adresten gelir; hiçbiri sayfa olarak çalıştırılmaz.
FILE_CSP = "sandbox; default-src 'none'; media-src 'self'; img-src 'self'; style-src 'unsafe-inline'"
MEDIA_TYPES = {".mp4": "video/mp4", ".m4v": "video/mp4", ".webm": "video/webm", ".mkv": "video/x-matroska", ".mov": "video/quicktime",
               ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".aac": "audio/aac", ".opus": "audio/ogg", ".ogg": "audio/ogg", ".flac": "audio/flac",
               ".wav": "audio/wav", ".gif": "image/gif", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp"}
SHARE_HOURS = 12
MAX_BODY = 1_000_000
REQUEST_SECONDS = 75  # boşta bekleme dahil, bir isteğin tamamının gelmesi için
MAX_DANCE = 40_000_000  # tek seferde gönderilen kareler
MAX_WRONG_CODES = 20
# Android'de aynı telefondaki başka uygulamalar da bu porta erişebilir; anahtar yalnızca bizim pencerede vardır.
LOCAL_KEY = os.environ.get("MEDIASHIZU_KEY", "")
KEY_FILE = DATA_DIR / "anahtar"
REMOTE_ACTIONS = ("/api/analyze", "/api/add", "/api/pause", "/api/retry", "/api/remove", "/api/clear", "/api/pause-all", "/api/resume-all", "/api/first", "/api/make", "/api/favorite", "/api/listened", "/api/year")


def reveal(path: Path) -> None:
    if IS_TERMUX:
        if not path.is_file():
            raise UserError("Dosyaların telefonun İndirilenler/MediaShizu klasöründe.")
        command = ["termux-open", str(path)]
    elif sys.platform == "win32":
        command = f'explorer /select,"{path}"' if path.is_file() else f'explorer "{path}"'
    elif sys.platform == "darwin":
        command = ["open", "-R", str(path)] if path.is_file() else ["open", str(path)]
    else:
        command = ["xdg-open", str(path.parent if path.is_file() else path)]
    try:
        subprocess.Popen(command, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except OSError:
        raise UserError(f"Klasör açılamadı. Konumu: {path}") from None


def lan_address() -> str:
    """Yerel ağdaki adresi bulur; UDP olduğu için dışarı veri gönderilmez."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
        try:
            probe.connect(("192.0.2.1", 9))
            address = probe.getsockname()[0]
        except OSError:
            address = "127.0.0.1"
    if address.startswith("127."):
        raise UserError("Yerel ağ bulunamadı. Wi-Fi bağlantını kontrol et.")
    return address


class LimitedServer(ThreadingHTTPServer):
    """Açık bağlantı sayısını ve isteğin gelme süresini sınırlar; damla damla gönderilen istekler programı kilitleyemez."""

    daemon_threads = True
    most = 128
    most_each = 128  # tek adresten

    def __init__(self, *args) -> None:
        self.guard = threading.Lock()
        self.open: dict = {}  # bağlantı -> [adres, isteğin tamamlanması gereken an]
        super().__init__(*args)
        threading.Thread(target=self._reap, daemon=True).start()

    def server_close(self) -> None:
        self.closed = True
        super().server_close()

    def _reap(self) -> None:
        while not getattr(self, "closed", False):
            time.sleep(1)
            with self.guard:
                late = [request for request, (_, end) in self.open.items() if end < time.monotonic()]
            for request in late:
                try:
                    request.shutdown(socket.SHUT_RDWR)
                except OSError:
                    pass

    def expect(self, request, seconds: float) -> None:
        """Bağlantının sıradaki isteği bu süre içinde tamamlanmalı."""
        with self.guard:
            if request in self.open:
                self.open[request][1] = time.monotonic() + seconds

    def process_request(self, request, client_address) -> None:
        with self.guard:
            here = sum(address == client_address[0] for address, _ in self.open.values())
            full = len(self.open) >= self.most or here >= self.most_each
            if not full:
                self.open[request] = [client_address[0], time.monotonic() + REQUEST_SECONDS]
        if full:
            return self.shutdown_request(request)
        try:
            super().process_request(request, client_address)
        except BaseException:
            self.open.pop(request, None)
            raise

    def process_request_thread(self, request, client_address) -> None:
        try:
            super().process_request_thread(request, client_address)
        finally:
            with self.guard:
                self.open.pop(request, None)

    def handle_error(self, request, client_address) -> None:
        if not isinstance(sys.exc_info()[1], OSError):  # kopan bağlantı hata sayılmaz
            super().handle_error(request, client_address)


class ShareServer(LimitedServer):
    most = 64
    most_each = 24


class Tickets:
    """Tek kullanımlık giriş bağlantıları. Böylece bilgisayarın başka bir kullanıcısı arayüze giremez."""

    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.open: dict[str, float] = {}

    def new(self, minutes: float) -> str:
        with self.lock:
            now = time.monotonic()
            self.open = {k: end for k, end in self.open.items() if end > now}
            ticket = secrets.token_urlsafe(24)
            self.open[ticket] = now + minutes * 60
            return ticket

    def use(self, ticket: str) -> bool:
        with self.lock:
            return self.open.pop(ticket, 0) > time.monotonic()


def local_key() -> str:
    """Bu bilgisayardaki arayüzün anahtarı; dosyayı yalnızca programı çalıştıran kullanıcı okuyabilir."""
    try:
        if len(key := KEY_FILE.read_text("ascii").strip()) >= 32:
            return key
    except (OSError, ValueError):
        pass
    key = secrets.token_urlsafe(32)
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    write_private(KEY_FILE, key)
    return key


class Share:
    """Aynı ağdaki telefonlar için kodla korunan, isteğe bağlı ikinci sunucu."""

    def __init__(self, port: int) -> None:
        self.port = port
        self.lock = threading.Lock()
        self.server: ThreadingHTTPServer | None = None

    def start(self) -> None:
        with self.lock:
            if self.server:
                return
            address = lan_address()
            try:
                server = ShareServer(("0.0.0.0", self.port), RemoteHandler)
            except OSError:
                raise UserError(f"{self.port} portu dolu, bağlantı açılamadı.") from None
            self.url = f"http://{address}:{self.port}"
            self.code = "".join(secrets.choice("23456789ABCDEFGHJKMNPQRSTUVWXYZ") for _ in range(8))
            self.token = secrets.token_urlsafe(32)
            self.wrong = 0
            self.server = server
            threading.Thread(target=server.serve_forever, daemon=True).start()
            # Açık unutulan bağlantı kendiliğinden kapanır.
            self.timer = threading.Timer(SHARE_HOURS * 3600, self.stop)
            self.timer.daemon = True
            self.timer.start()

    def stop(self) -> None:
        with self.lock:
            if self.server:
                self.timer.cancel()
            server, self.server = self.server, None
            self.token = secrets.token_urlsafe(32)
        if server:
            server.shutdown()
            server.server_close()

    def info(self) -> dict | None:
        return {"url": self.url, "code": self.code} if self.server else None

    def login(self, code: object) -> str:
        given = str(code or "")[:64].strip().upper().encode()
        with self.lock:
            if hmac.compare_digest(given, self.code.encode()):
                return self.token
            self.wrong += 1
            blocked = self.wrong >= MAX_WRONG_CODES
        if blocked:
            threading.Thread(target=self.stop, daemon=True).start()
        raise UserError("Kod yanlış.")


def find_app_browser() -> str | None:
    """Adres çubuğu olmadan pencere açabilen Chromium tabanlı bir tarayıcı arar."""
    if IS_TERMUX:
        return None
    if sys.platform == "win32":
        roots = [os.environ.get(k) for k in ("ProgramFiles", "ProgramFiles(x86)", "LocalAppData")]
        tails = ("Microsoft/Edge/Application/msedge.exe", "Google/Chrome/Application/chrome.exe",
                 "BraveSoftware/Brave-Browser/Application/brave.exe")
        paths = [Path(root) / tail for tail in tails for root in roots if root]
    elif sys.platform == "darwin":
        paths = [Path(f"/Applications/{name}.app/Contents/MacOS/{name}")
                 for name in ("Google Chrome", "Microsoft Edge", "Brave Browser", "Chromium")]
    else:
        names = ("google-chrome", "chromium", "chromium-browser", "microsoft-edge", "brave-browser")
        paths = [Path(found) for name in names if (found := shutil.which(name))]
    return next((str(p) for p in paths if p.is_file()), None)


class Window:
    """MediaShizu'yu kendi penceresinde açar; pencere kapanıp işler bitince programı kapatır."""

    def __init__(self, server: ThreadingHTTPServer, address: str, tab: bool) -> None:
        self.server, self.address = server, address
        self.browser = None if tab else find_app_browser()
        self.lock = threading.Lock()
        self.count = 0

    def link(self, minutes: float = 2) -> str:
        return f"{self.address}/?k={Handler.tickets.new(minutes)}"

    def open(self) -> None:
        link = self.link()
        if IS_TERMUX:
            try:
                subprocess.Popen(["termux-open-url", link], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            except OSError:
                print(f"Tarayıcıda aç (tek kullanımlık): {link}", flush=True)
            return
        if not self.browser:
            webbrowser.open(link)
            return
        command = [self.browser, f"--app={link}", f"--user-data-dir={DATA_DIR / 'window'}",
                   "--window-size=1180,860", "--no-first-run", "--no-default-browser-check", "--disable-background-mode"]
        try:
            process = subprocess.Popen(command, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except OSError:
            self.browser = None
            return self.open()
        with self.lock:
            self.count += 1
        threading.Thread(target=self._watch, args=(process, time.monotonic()), daemon=True).start()

    def _watch(self, process: subprocess.Popen, started: float) -> None:
        process.wait()
        with self.lock:
            self.count -= 1
            alone = self.count == 0
        if not alone:
            return
        if time.monotonic() - started < 3:
            # Pencere açılamadı: normal sekmeye geçilir.
            self.browser = None
            return self.open()
        while self.count == 0:
            if not Handler.engine.busy() and not Handler.share.info():
                return self.quit()
            time.sleep(1)

    def quit(self) -> None:
        threading.Timer(0.3, self.server.shutdown).start()


class Handler(BaseHTTPRequestHandler):
    engine: Engine
    share: Share
    window: Window
    tickets = Tickets()
    remote = False
    protocol_version = "HTTP/1.1"
    timeout = 65  # isteğini yarım bırakan bağlantı kapatılır

    def log_message(self, *args) -> None:
        pass

    def handle_one_request(self) -> None:
        self.server.expect(self.connection, REQUEST_SECONDS)
        super().handle_one_request()

    def parse_request(self) -> bool:
        good = super().parse_request()
        if good and self.command != "POST":
            self.server.expect(self.connection, 1e9)  # istek geldi, yanıt uzun sürebilir
        return good

    def version_string(self) -> str:
        return "MediaShizu"

    def _guard_headers(self, policy: str) -> None:
        self.send_header("Content-Security-Policy", policy)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Permissions-Policy", "camera=(), microphone=(), geolocation=(), usb=(), payment=()")

    def _send(self, status: int, body: bytes, kind: str, cookie: str = "", goto: str = "") -> None:
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self._guard_headers(CSP)
        if goto:
            self.send_header("Location", goto)
        if cookie:
            self.send_header("Set-Cookie", f"mediashizu={cookie}; Path=/; HttpOnly; SameSite=Strict")
        if status >= 400:
            self.send_header("Connection", "close")
            self.close_connection = True
        self.end_headers()
        self.wfile.write(body)

    def _json(self, data: dict, status: int = 200) -> None:
        self._send(status, json.dumps(data).encode(), "application/json; charset=utf-8")

    def _send_file(self, path: Path, download: bool) -> None:
        size = path.stat().st_size
        first, last = 0, size - 1
        # Oynatıcı ileri sarmak için dosyanın bir bölümünü ister.
        wanted = re.fullmatch(r"bytes=(\d*)-(\d*)", self.headers.get("Range") or "")
        partial = bool(wanted and any(wanted.groups()))
        if partial:
            if wanted[1]:
                first, last = int(wanted[1]), min(int(wanted[2] or last), last)
            else:
                first = max(0, size - int(wanted[2]))
            if first > last:
                return self._json({"error": "Geçersiz aralık."}, 416)
        with path.open("rb") as source:
            source.seek(first)
            left = last - first + 1
            self.send_response(206 if partial else 200)
            kind = MEDIA_TYPES.get(path.suffix.lower())
            self.send_header("Content-Type", kind or "application/octet-stream")
            self.send_header("Content-Length", str(left))
            self.send_header("Accept-Ranges", "bytes")
            if partial:
                self.send_header("Content-Range", f"bytes {first}-{last}/{size}")
            if download or not kind:
                self.send_header("Content-Disposition", f"attachment; filename*=UTF-8''{quote(path.name, safe='')}")
            self._guard_headers(FILE_CSP)
            self.end_headers()
            self.connection.settimeout(600)  # duraklatılan video veriyi yavaş çeker
            try:
                while left > 0 and (chunk := source.read(min(262_144, left))):
                    self.wfile.write(chunk)
                    left -= len(chunk)
            except OSError:
                self.close_connection = True
            finally:
                self.connection.settimeout(self.timeout)
            if left:  # dosya bu sırada kısaldı; eksik yanıt bağlantıyı askıda bırakmasın
                self.close_connection = True

    def _state(self) -> dict:
        return self.engine.snapshot() | {"remote": False, "android": IS_ANDROID, "share": self.share.info()}

    def _has_cookie(self, value: str) -> bool:
        cookies = [part.strip() for part in (self.headers.get("Cookie") or "").split(";")]
        return any(hmac.compare_digest(c.encode(), f"mediashizu={value}".encode()) for c in cookies)

    def _signed_in(self) -> bool:
        return not LOCAL_KEY or self._has_cookie(LOCAL_KEY)

    def _refuse(self) -> None:
        self._json({"error": "Önce kodu gir."} if self.remote else
                   {"error": "Bu sekmenin izni yok. MediaShizu'yu yeniden çalıştır, doğru pencere kendiliğinden açılır.", "local": True}, 401)

    def _is_local(self) -> bool:
        """Başka sitelerin DNS hilesiyle bu sunucuya ulaşmasını engeller."""
        port = self.server.server_address[1]
        return self.headers.get("Host") in (f"127.0.0.1:{port}", f"localhost:{port}")

    def _foreign(self) -> bool:
        """İstek başka bir sayfadan mı geliyor? Aynı bilgisayardaki başka portlar da yabancı sayılır."""
        origin = self.headers.get("Origin")
        return (self.headers.get("Sec-Fetch-Site") in ("cross-site", "same-site")
                or (origin is not None and origin != f"http://{self.headers.get('Host')}"))

    def do_GET(self) -> None:
        path = self.path.split("?")[0]
        if not self._is_local() or (path.startswith("/api/") and self._foreign()):
            self._json({"error": "Erişim reddedildi."}, 403)
        elif path == "/" and not self.remote and (ticket := parse_qs(urlsplit(self.path).query).get("k", [""])[0]):
            self._send(303, b"", "text/plain", LOCAL_KEY if self.tickets.use(ticket) else "", "/")
        elif path in PAGES:
            name, kind = PAGES[path]
            if kind.startswith("audio/"):
                return self._send_file(WEB / name, download=False)
            self._send(200, (WEB / name).read_bytes(), kind)
        elif path in LICENCES:
            self._send(200, (WEB.parent / LICENCES[path]).read_bytes(), "text/plain; charset=utf-8")
        elif not self._signed_in():
            self._refuse()
        elif path == "/api/state":
            self._json(self._state())
        elif path in ("/api/file", "/api/media"):
            try:
                query = parse_qs(urlsplit(self.path).query)
                if self.remote and query.get("id", [""])[0] not in self.engine.jobs:
                    raise UserError("Bu indirme artık listede yok.")  # dans için seçilen şarkı paylaşılmaz
                number = query.get("n", ["0"])[0]
                path_on_disk = self.engine.file_path(query.get("id", [""])[0], int(number) if number.isdecimal() else 0)
                self._send_file(path_on_disk, download=path == "/api/file")
            except UserError as error:
                self._json({"error": str(error)}, 404)
        else:
            self._json({"error": "Bulunamadı."}, 404)

    def _upload(self, most: int, take) -> None:
        """JSON olmayan, büyük gövdeli istekler: dans kareleri ve seçilen şarkı."""
        if not self._signed_in():
            return self._refuse()
        length = self.headers.get("Content-Length") or ""
        if not length.isdecimal() or not 0 < int(length) <= most:
            return self._json({"error": "Dosya çok büyük veya boş."}, 413)
        self.server.expect(self.connection, 3600)
        try:
            query = {name: values[0] for name, values in parse_qs(urlsplit(self.path).query).items()}
            self._json(take(query, int(length)) or {"ok": True})
        except UserError as error:
            self._json({"error": str(error)}, 422)
        except OSError:
            self.close_connection = True

    def _take_frames(self, query: dict, length: int) -> None:
        try:
            numbers = int(query.get("part", "-1")), query.get("end") == "1", float(query.get("start", "0")), int(query.get("effect", "0"))
        except ValueError:
            raise UserError("Geçersiz istek.") from None
        self.engine.dance(query.get("id", ""), self.rfile, length, query.get("film", ""), *numbers)

    def _take_song(self, query: dict, length: int) -> dict:
        return self.engine.pick_song(query.get("name", ""), self.rfile, length)

    def do_POST(self) -> None:
        # Özel başlık, başka sitelerin tarayıcı üzerinden komut göndermesini önler.
        if not self._is_local() or self.headers.get("X-MediaShizu") != "1" or self._foreign():
            return self._json({"error": "Erişim reddedildi."}, 403)
        if self.path.startswith("/api/dance?") and not self.remote:
            return self._upload(MAX_DANCE, self._take_frames)
        if self.path.startswith("/api/song?") and not self.remote:
            return self._upload(MAX_SONG, self._take_song)
        try:
            length = int(self.headers.get("Content-Length") or 0)
            if not 0 <= length <= MAX_BODY:
                raise ValueError
            data = json.loads(self.rfile.read(length) or b"{}")
            self.server.expect(self.connection, 1e9)
            if not isinstance(data, dict):
                raise ValueError
        except (ValueError, RecursionError):
            return self._json({"error": "Geçersiz istek."}, 400)

        if self.remote:
            if self.path == "/api/login":
                try:
                    return self._send(200, b'{"ok": true}', "application/json", self.share.login(data.get("code")))
                except UserError as error:
                    return self._json({"error": str(error)}, 422)
        if not self._signed_in():
            return self._refuse()
        if self.remote:
            if self.path not in REMOTE_ACTIONS:
                return self._json({"error": "Bu işlem yalnızca MediaShizu'nun çalıştığı cihazda yapılabilir."}, 403)

        engine = self.engine
        actions = {
            "/api/analyze": lambda: engine.analyze(data.get("url"), data.get("whole_list") is True, public_only=self.remote),
            "/api/add": lambda: engine.add(
                data.get("items"), data.get("choice"), data.get("start"), data.get("end"), data.get("subtitle"),
                data.get("group"), data.get("force") is True, self.remote),
            "/api/favorite": lambda: engine.favorite(data.get("id"), data.get("on")),
            "/api/listened": lambda: engine.listened(data.get("id"), data.get("seconds")),
            "/api/year": lambda: engine.year(data.get("year")),
            "/api/pause-all": engine.pause_all,
            "/api/resume-all": engine.resume_all,
            "/api/delete-file": lambda: engine.delete_file(data.get("id")),
            "/api/make": lambda: engine.make(data.get("id"), data.get("tool"), data.get("start"), data.get("value")),
            "/api/first": lambda: engine.first(data.get("id")),
            "/api/follow": lambda: engine.follow(data.get("url"), data.get("choice")),
            "/api/unfollow": lambda: engine.unfollow(data.get("id")),
            "/api/check-follow": lambda: engine.check_follow(data.get("id")),
            "/api/cookies": lambda: engine.set_cookies(data.get("text")),
            "/api/diagnostics": engine.diagnostics,
            "/api/pause": lambda: engine.pause(data.get("id")),
            "/api/retry": lambda: engine.retry(data.get("id")),
            "/api/remove": lambda: engine.remove(data.get("id")),
            "/api/clear": engine.clear,
            "/api/settings": lambda: engine.update_settings(data),
            "/api/share": lambda: self.share.start() if data.get("on") is True else self.share.stop(),
            "/api/window": lambda: self.window.open(),
            "/api/quit": lambda: self.window.quit(),
            "/api/reveal": lambda: reveal(engine.reveal_target(data.get("id"))),
        }
        action = actions.get(self.path)
        if not action:
            return self._json({"error": "Bulunamadı."}, 404)
        try:
            self._json(action() or {"ok": True})
        except UserError as error:
            self._json({"error": str(error)}, 422)
        except Exception as error:
            print(f"Beklenmeyen hata: {error!r}", file=sys.stderr)
            self._json({"error": "Beklenmeyen bir hata oluştu."}, 500)


class RemoteHandler(Handler):
    """Telefondan gelen istekler: kod ister, ayarlara ve dosya yollarına erişemez."""

    remote = True

    def _is_local(self) -> bool:
        host, _, port = (self.headers.get("Host") or "").rpartition(":")
        try:
            ipaddress.ip_address(host)
        except ValueError:
            return False
        return port == str(self.server.server_address[1])

    def _signed_in(self) -> bool:
        return self._has_cookie(self.share.token)

    def _state(self) -> dict:
        state = self.engine.snapshot()
        jobs = []
        for job in state["jobs"]:
            shown = {name: job[name] for name in REMOTE_FIELDS if name in job}
            shown["files"] = [Path(path).name for path in job.get("files") or []]
            if job.get("error"):  # hata yazısında dosya yolu olabilir
                shown["error"] = self.engine.without_paths(job["error"])
            jobs.append(shown)
        return {"jobs": jobs, "settings": {}, "remote": True, "waiting": state["waiting"], "stats": state["stats"]}


def show_running(address: str) -> bool:
    """Bu portta zaten MediaShizu çalışıyorsa onun penceresini öne getirir."""
    request = urllib.request.Request(f"{address}/api/window", b"{}", {"X-MediaShizu": "1", "Cookie": f"mediashizu={local_key()}"})
    try:
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        return json.load(opener.open(request, timeout=5)) == {"ok": True}
    except (OSError, ValueError):
        return False


class LocalServer(LimitedServer):
    # Windows'ta bu seçenek aynı portu iki programın açmasına izin verir.
    allow_reuse_address = os.name != "nt"


def hold_data(patience: float = 10) -> bool:
    """Aynı kayıtları iki program birden kullanırsa birbirinin listesini ezer ve yarım dosyalarını siler."""
    global _held
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    _held = open(DATA_DIR / "kilit", "a+b")
    until = time.monotonic() + patience  # yeni kapatılan program henüz çıkmamış olabilir
    while True:
        try:
            if os.name == "nt":
                import msvcrt

                _held.seek(0)
                msvcrt.locking(_held.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl

                fcntl.flock(_held, fcntl.LOCK_EX | fcntl.LOCK_NB)
            return True
        except (BlockingIOError, PermissionError):
            if time.monotonic() > until:
                return False
            time.sleep(.3)
        except OSError:  # bu disk kilit desteklemiyor
            return True


def follow_parent(server: ThreadingHTTPServer) -> None:
    """Android uygulaması kapatılırsa bu süreç de arkada kalmaz."""
    parent = os.getppid()
    while os.getppid() == parent:
        time.sleep(3)
    server.shutdown()


def report_to_android(engine: Engine) -> None:
    """Bildirimde ilerlemeyi göstermek için uygulamaya durum satırları yazar."""
    seen = set(engine.summary()["finished"])
    last = None
    while True:
        status = engine.summary()
        finished = status.pop("finished")
        for job_id in finished.keys() - seen:
            print("@bitti " + json.dumps({"ok": finished[job_id][0] == "done", "title": finished[job_id][1]}), flush=True)
        seen = set(finished)
        if status != last:
            print("@durum " + json.dumps(status), flush=True)
            last = status
        time.sleep(1.5)


def main() -> None:
    parser = argparse.ArgumentParser(description="MediaShizu video ve ses indirici")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--tab", action="store_true", help="ayrı pencere yerine tarayıcı sekmesinde aç")
    parser.add_argument("--no-browser", action="store_true", help="hiçbir pencere açma")
    args = parser.parse_args()
    if sys.stdout is None or sys.stderr is None:  # Windows'ta konsolsuz çalışma
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        sys.stdout = sys.stderr = open(DATA_DIR / "mediashizu.log", "w", encoding="utf-8", buffering=1)
    # Port başka bir programdaysa (örneğin açık kalmış eski sürüm) sonraki denenir.
    for port in (args.port, args.port + 10, args.port + 20, 0):  # 0: boş bir port sistemden istenir
        address = f"http://127.0.0.1:{port}"
        try:
            server = LocalServer(("127.0.0.1", port), Handler)
            port = server.server_address[1]
            address = f"http://127.0.0.1:{port}"
            break
        except OSError:
            if port and not args.no_browser and show_running(address):
                return
    else:
        sys.exit("Boş port bulunamadı. Şöyle dene: python mediashizu.py --port 8900")
    if not hold_data():
        sys.exit("MediaShizu zaten çalışıyor. Önce açık olanı kapat.")
    adopt_old_data()
    global LOCAL_KEY
    LOCAL_KEY = LOCAL_KEY or local_key()
    Handler.engine = Engine()
    Handler.share = Share(port + 1)
    Handler.window = Window(server, address, args.tab)
    launch, _, steps = os.environ.get("MEDIASHIZU_LAUNCH", "").partition(" ")
    if launch.isdecimal():
        Handler.engine.startup = f"{steps}, motor {int(time.time() * 1000) - int(launch)} ms"
    threading.Timer(1, Handler.engine.warm_up).start()
    print(f"MediaShizu çalışıyor: {address}\nKapatmak için bu pencerede Ctrl+C.", flush=True)
    if args.no_browser and not IS_ANDROID:
        print(f"Arayüzü açan tek kullanımlık bağlantı (15 dakika geçerli):\n{Handler.window.link(15)}", flush=True)
    if not Handler.engine.ffmpeg:
        print("Uyarı: FFmpeg bulunamadı, ses dönüştürme ve yüksek kalite kapalı.", flush=True)
    if IS_ANDROID:
        threading.Thread(target=follow_parent, args=(server,), daemon=True).start()
        threading.Thread(target=report_to_android, args=(Handler.engine,), daemon=True).start()
    if not args.no_browser:
        threading.Timer(0.3, Handler.window.open).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    print("MediaShizu kapandı.", flush=True)


if __name__ == "__main__":
    main()
