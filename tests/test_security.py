# Copyright (C) 2026 shizukaprotect
# SPDX-License-Identifier: GPL-3.0-only
"""Güvenlik testleri: gerçek sunucuya saldırgan gibi istek atılır."""
import http.client
import http.server
import json
import os
import shutil
import socket
import stat
import subprocess
import sys
import threading
import time
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_engine import ROOT  # noqa: E402  (geçici klasörleri ayarlar)

import engine  # noqa: E402
import mediashizu  # noqa: E402

engine_is_private = engine.is_private
HEADERS = {"X-MediaShizu": "1", "Content-Type": "application/json"}


class ServerTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = mediashizu.LocalServer(("127.0.0.1", 0), mediashizu.Handler)
        cls.port = cls.server.server_address[1]
        mediashizu.LOCAL_KEY = "k" * 43
        mediashizu.Handler.engine = cls.engine = engine.Engine()
        mediashizu.Handler.share = cls.share = mediashizu.Share(0)
        mediashizu.Handler.window = mediashizu.Window(cls.server, f"http://127.0.0.1:{cls.port}", True)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.share.stop()
        cls.server.shutdown()
        cls.server.server_close()
        mediashizu.LOCAL_KEY = ""

    def ask(self, path, body=None, key="k" * 43, port=None, raw=None, **headers):
        port = port or self.port
        connection = http.client.HTTPConnection("127.0.0.1", port, timeout=10)
        headers = {name.replace("_", "-"): value for name, value in headers.items()}
        if key:
            headers["Cookie"] = "mediashizu=" + key
        if body is not None:
            headers = HEADERS | headers
        connection.request("GET" if body is None else "POST", path, raw if raw is not None else None if body is None else json.dumps(body), headers)
        response = connection.getresponse()
        data = response.read()
        connection.close()
        return response, data

    def finished(self, name, content=b"x" * 100):
        folder = ROOT / "indirilen"
        folder.mkdir(parents=True, exist_ok=True)
        path = folder / name
        path.write_bytes(content)
        job = {"id": "sec" + str(len(self.engine.jobs)), "url": "http://a/b", "item": None, "title": name, "thumb": "", "choice": "best", "clip": None,
               "status": "done", "percent": 100, "size": 100, "path": str(path), "error": None, "created": time.time()}
        self.engine.jobs[job["id"]] = job
        self.addCleanup(self.engine.jobs.pop, job["id"], None)
        return job

    def test_key_is_required(self):
        for key in ("", "yanlis"):
            self.assertEqual(self.ask("/api/state", key=key)[0].status, 401)
            for path in ("/api/settings", "/api/cookies", "/api/quit", "/api/window"):
                self.assertEqual(self.ask(path, {"text": "x"}, key=key)[0].status, 401, path)
        self.assertEqual(self.ask("/api/state")[0].status, 200)

    def test_ticket_works_once(self):
        ticket = mediashizu.Handler.tickets.new(1)
        first, _ = self.ask("/?k=" + ticket, key="")
        self.assertEqual((first.status, first.headers["Location"]), (303, "/"))
        cookie = first.headers["Set-Cookie"]
        self.assertTrue(cookie.startswith("mediashizu=" + "k" * 43) and "HttpOnly" in cookie and "SameSite=Strict" in cookie)
        self.assertIsNone(self.ask("/?k=" + ticket, key="")[0].headers["Set-Cookie"])
        self.assertIsNone(self.ask("/?k=uydurma", key="")[0].headers["Set-Cookie"])
        old = mediashizu.Handler.tickets.new(-1)
        self.assertIsNone(self.ask("/?k=" + old, key="")[0].headers["Set-Cookie"])

    def test_other_sites_are_refused(self):
        self.assertEqual(self.ask("/api/state", Host="evil.example")[0].status, 403)
        self.assertEqual(self.ask("/api/state", Sec_Fetch_Site="cross-site")[0].status, 403)
        self.assertEqual(self.ask("/api/state", Sec_Fetch_Site="same-site")[0].status, 403)  # aynı bilgisayarda başka port
        self.assertEqual(self.ask("/api/clear", {}, Origin="https://evil.example")[0].status, 403)
        self.assertEqual(self.ask("/api/clear", {}, Origin="null")[0].status, 403)
        self.assertEqual(self.ask("/api/clear", {}, X_MediaShizu="0")[0].status, 403)
        self.assertEqual(self.ask("/api/clear", {}, Origin=f"http://127.0.0.1:{self.port}", Sec_Fetch_Site="same-origin")[0].status, 200)

    def test_headers(self):
        response, _ = self.ask("/")
        self.assertIn("default-src 'none'", response.headers["Content-Security-Policy"])
        self.assertNotIn("unsafe", response.headers["Content-Security-Policy"])
        self.assertEqual((response.headers["Cross-Origin-Resource-Policy"], response.headers["X-Frame-Options"], response.headers["X-Content-Type-Options"]),
                         ("same-origin", "DENY", "nosniff"))
        self.assertEqual(response.headers["Server"], "MediaShizu")

    def test_downloaded_page_does_not_run(self):
        for name in ("a.html", "a.svg", "a.xhtml", "a"):
            response, _ = self.ask("/api/media?id=" + self.finished(name, b"<script>alert(1)</script>")["id"])
            self.assertEqual(response.headers["Content-Type"], "application/octet-stream")
            self.assertTrue(response.headers["Content-Disposition"].startswith("attachment"))
            self.assertIn("sandbox", response.headers["Content-Security-Policy"])
        response, _ = self.ask("/api/media?id=" + self.finished("a.mp4")["id"], Range="bytes=0-9")
        self.assertEqual((response.status, response.headers["Content-Type"], response.headers["Content-Disposition"]), (206, "video/mp4", None))

    def test_interface_language_reaches_the_engine(self):
        for sent, wanted in (("en", "en"), ("tr", "tr"), ("xx", "tr"), (None, "tr")):
            headers = {"X_MediaShizu_Language": sent} if sent else {}
            with mock.patch.object(self.engine, "add", return_value={}) as add, mock.patch.object(self.engine, "analyze", return_value={}) as analyze, \
                    mock.patch.object(self.engine, "follow", return_value={}) as follow, mock.patch.object(self.engine, "make", return_value={}) as make:
                for path in ("add", "analyze", "follow", "make"):
                    self.assertEqual(self.ask("/api/" + path, {}, **headers)[0].status, 200)
            self.assertEqual([add.call_args.args[-1], analyze.call_args.kwargs["language"], follow.call_args.args[-1], make.call_args.args[-1]], [wanted] * 4)

    def test_odd_paths_and_bodies(self):
        for path in ("/../engine.py", "/%2e%2e/engine.py", "/api/media?id=../../etc/passwd", "/api/file?id=&n=-1", "/engine.py"):
            self.assertEqual(self.ask(path)[0].status, 404, path)
        for raw in (b"[]", b"{", b"[" * 100_000, b"\xff\xfe"):
            self.assertEqual(self.ask("/api/clear", {}, raw=raw)[0].status, 400)
        self.assertEqual(self.ask("/api/clear", {}, raw=b"", Content_Length="99999999")[0].status, 400)

    def test_phone_limits(self):
        with mock.patch.object(mediashizu, "lan_address", return_value="127.0.0.1"):
            with socket.socket() as free:
                free.bind(("127.0.0.1", 0))
                self.share.port = free.getsockname()[1]
            self.share.start()
        port, code = self.share.port, self.share.code
        self.assertEqual(self.ask("/api/state", port=port)[0].status, 401)  # bilgisayarın anahtarı telefonda geçmez
        self.assertEqual(self.ask("/api/login", {"code": "YANLIS"}, port=port, key="")[0].status, 422)
        login, _ = self.ask("/api/login", {"code": code}, port=port, key="")
        token = login.headers["Set-Cookie"].split(";")[0].split("=", 1)[1]
        self.assertEqual(self.ask("/api/state", key=token)[0].status, 401)  # telefonun anahtarı da bilgisayarda
        state = json.loads(self.ask("/api/state", port=port, key=token)[1])
        self.assertEqual((state["settings"], "cookies" in state), ({}, False))
        for path in ("/api/settings", "/api/cookies", "/api/delete-file", "/api/quit", "/api/reveal", "/api/share", "/api/diagnostics", "/api/follow", "/api/preset", "/api/preset-remove"):
            self.assertEqual(self.ask(path, {}, port=port, key=token)[0].status, 403, path)
        for url in ("http://127.0.0.1:1/", "http://192.168.1.1/reboot", "http://localhost/", "http://2130706433/", "http://127.1/", "http://[::1]/",
                    "http://[::ffff:10.0.0.1]/", "http://169.254.169.254/latest", "http://router.lan/"):
            for path, body in (("/api/analyze", {"url": url}), ("/api/add", {"items": [{"url": url, "title": "x"}], "choice": "best"})):
                response, data = self.ask(path, body, port=port, key=token)
                self.assertEqual((response.status, json.loads(data)["error"]), (422, engine.PRIVATE), url)
        for _ in range(mediashizu.MAX_WRONG_CODES):
            try:
                self.ask("/api/login", {"code": "X"}, port=port, key="")
            except OSError:
                break
        for _ in range(50):
            if not self.share.info():
                break
            time.sleep(.1)
        self.assertIsNone(self.share.info())  # çok yanlış kodda kapanır

    def test_phone_sees_no_paths(self):
        job = self.finished("b.mp4")
        job.update(_part=str(ROOT / "x"), placing=str(ROOT), source=str(ROOT), error=f"[Errno 36] uzun: '{engine.DATA_DIR}/temp/Ad'")
        handler = mediashizu.RemoteHandler
        with mock.patch.object(mediashizu, "lan_address", return_value="127.0.0.1"):
            with socket.socket() as free:
                free.bind(("127.0.0.1", 0))
                self.share.port = free.getsockname()[1]
            self.share.start()
        self.addCleanup(self.share.stop)
        port, token = self.share.port, self.share.token
        self.assertTrue(handler.remote)
        hidden = self.finished("ozel-indirme.mp4")
        hidden.update(private=True, status="error")
        text = self.ask("/api/state", port=port, key=token)[1].decode()
        self.assertNotIn("ozel-indirme", text)
        self.assertNotIn(str(ROOT), text)
        self.assertNotIn(str(engine.DATA_DIR), text)
        self.assertEqual(self.ask("/api/file?id=" + job["id"], port=port, key=token)[0].status, 200)

    def test_broken_title_does_not_stop_anything(self):
        with mock.patch.object(self.engine, "_pump"):
            response, _ = self.ask("/api/add", {}, raw=b'{"items":[{"url":"http://a.example/b","title":"\\ud800x"}],"choice":"best"}')
        self.assertEqual(response.status, 200)
        self.assertEqual(self.ask("/api/state")[0].status, 200)
        added = list(self.engine.jobs.values())[-1]
        self.addCleanup(self.engine.jobs.pop, added["id"], None)
        self.assertEqual(added["title"], "x")
        added["title"] = "\ud800"  # eski kayıttan gelse bile
        self.assertEqual(self.ask("/api/state")[0].status, 200)
        self.engine._save()
        self.assertIn(added["id"], self.engine.state_file.read_text("utf-8"))

    def test_dripping_request_is_cut(self):
        with mock.patch.object(mediashizu, "REQUEST_SECONDS", 2):
            one = socket.create_connection(("127.0.0.1", self.port))
            one.settimeout(5)
            started = time.monotonic()
            with self.assertRaises(OSError):
                for _ in range(60):
                    one.sendall(b"a")
                    time.sleep(.2)
                raise AssertionError
            self.assertLess(time.monotonic() - started, 6)
            one.close()

    def test_share_closes_by_itself(self):
        with mock.patch.object(mediashizu, "lan_address", return_value="127.0.0.1"), mock.patch.object(mediashizu, "SHARE_HOURS", .5 / 3600):
            self.share.start()
        self.assertTrue(self.share.info())
        time.sleep(1.5)
        self.assertIsNone(self.share.info())

    def test_slow_connections(self):
        with mock.patch.object(mediashizu.Handler, "timeout", 1):
            idle = [socket.create_connection(("127.0.0.1", self.port)) for _ in range(mediashizu.LocalServer.most)]
            for one in idle:
                one.sendall(b"GET /api/state HTTP/1.1\r\nHost: ")
            time.sleep(2.5)
            self.assertEqual(self.ask("/api/state")[0].status, 200)
            for one in idle:
                one.close()


class FileTest(unittest.TestCase):
    @unittest.skipIf(os.name == "nt", "Windows izinleri farklı")
    def test_private_files(self):
        one = engine.Engine()
        one._save()
        one.set_cookies(".a.com\tTRUE\t/\tTRUE\t0\tad\tdeger")
        self.addCleanup(one.set_cookies, "")
        with mock.patch.object(mediashizu, "KEY_FILE", engine.DATA_DIR / "anahtar-test"):
            key = mediashizu.local_key()
            self.assertEqual(key, mediashizu.local_key())
            files = [one.state_file, one.cookie_file, mediashizu.KEY_FILE]
            for path in files:
                self.assertEqual(stat.S_IMODE(path.stat().st_mode), 0o600, path)
        self.assertEqual(stat.S_IMODE(engine.DATA_DIR.stat().st_mode), 0o700)

    def test_list_cannot_reach_home_network(self):
        one = engine.Engine()
        entries = [{"_type": "url", "url": url} for url in ("https://example.com/1", "http://192.168.1.1/x", "http://localhost/y")]
        found = one._describe_list("https://example.com/list", {"entries": entries})
        self.assertEqual([item["url"] for item in found["items"]], ["https://example.com/1"])
        self.assertEqual(len(one._describe_list("http://192.168.1.5/list", {"entries": entries})["items"]), 3)  # kendi ev sunucun çalışır

    def test_phone_cannot_reach_home_by_redirect_or_page(self):
        seen = []

        class Home(http.server.BaseHTTPRequestHandler):
            def log_message(self, *args): pass

            def do_HEAD(self): self.do_GET()

            def do_GET(self):
                seen.append(self.path)
                self.send_response(200)
                self.send_header("Content-Type", "video/mp4")
                self.send_header("Content-Length", "0")
                self.end_headers()

        home = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Home)
        threading.Thread(target=home.serve_forever, daemon=True).start()
        self.addCleanup(home.shutdown)
        one, url = engine.Engine(), f"http://127.0.0.1:{home.server_address[1]}/kamera.mp4"
        one.analyze(url)
        self.assertTrue(seen)  # sahibi kendi ağındaki adresi açabilir
        seen.clear()
        with mock.patch.object(engine, "is_private", side_effect=lambda u, resolve=True: False if resolve else engine_is_private(u, False)):
            with self.assertRaises(engine.UserError):  # adres denetimi atlatılsa bile bağlantı kurulmaz
                one.analyze(url, public_only=True)
        with engine.public_network(True):
            errors = []
            helper = threading.Thread(target=lambda: errors.append(self.assertRaises(OSError, socket.create_connection, home.server_address, 2)))
            helper.start()
            helper.join()
        self.assertEqual((seen, len(errors)), ([], 1))
        socket.create_connection(home.server_address, 2).close()

    @unittest.skipUnless(shutil.which("ffmpeg"), "FFmpeg yok")
    def test_download_cannot_read_local_files(self):
        ROOT.mkdir(parents=True, exist_ok=True)
        secret = ROOT / "ozel-video.ts"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "sine=d=2", str(secret)], check=True)
        bodies = {"/a.m3u8": f"#EXTM3U\n#EXT-X-TARGETDURATION:2\n#EXTINF:2,\n{secret}\n#EXT-X-ENDLIST\n", "/b.mp3": f"ffconcat version 1.0\nfile '{secret}'\n"}

        class Evil(http.server.BaseHTTPRequestHandler):
            def log_message(self, *args): pass

            def do_HEAD(self): self.do_GET()

            def do_GET(self):
                body = bodies[self.path].encode()
                self.send_response(200)
                self.send_header("Content-Type", "audio/mpeg")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body if self.command == "GET" else b"")

        evil = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Evil)
        threading.Thread(target=evil.serve_forever, daemon=True).start()
        self.addCleanup(evil.shutdown)
        one = engine.Engine()
        for path in bodies:
            for sniff in (True, False):  # ikinci tur: ilk denetim atlatılsa da FFmpeg açmaz
                with mock.patch.object(engine, "looks_like_playlist", engine.looks_like_playlist if sniff else lambda _: False):
                    one.add([{"url": f"http://127.0.0.1:{evil.server_address[1]}{path}", "title": "x"}], "mp3-192", force=True)
                    for _ in range(300):
                        job = list(one.jobs.values())[-1]
                        if job["status"] in ("done", "error"):
                            break
                        time.sleep(.05)
                self.assertEqual(job["status"], "error", (path, sniff, job["path"]))
                one.remove(job["id"])

    def test_odd_links(self):
        for url in ("file:///etc/passwd", "http://[bozuk", "https://", "javascript:alert(1)", "http://a/" + "x" * 9000, None, 5):
            with self.assertRaises(engine.UserError):
                engine.clean_url(url)

    @unittest.skipUnless(shutil.which("ffmpeg"), "FFmpeg yok")
    def test_fake_video_cannot_read_files(self):
        ROOT.mkdir(parents=True, exist_ok=True)  # motor testleri biterken klasörü siler
        secret = ROOT / "gizli.ts"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "sine=d=2", "-f", "lavfi", "-i", "testsrc=d=2", str(secret)], check=True)
        fake = ROOT / "sahte.mp4"
        for text in (f"#EXTM3U\n#EXT-X-TARGETDURATION:2\n#EXTINF:2,\n{secret}\n#EXT-X-ENDLIST\n", f"ffconcat version 1.0\nfile '{secret}'\n"):
            fake.write_text(text)
            with self.assertRaises(engine.studio.StudioError):
                engine.studio.make("ffmpeg", fake, ROOT / "cikan", ROOT / "is", "audio", 0, 0, lambda _: None, lambda: False)
        self.assertGreater(engine.studio.probe("ffmpeg", secret)["duration"], 1)  # gerçek dosya açılır


class Version(unittest.TestCase):
    def test_the_app_has_the_version_of_its_release(self):
        """Sürüm etiketi engine.VERSION'dan gelir; güncelleme uygulamaları onu telefondaki sürümle karşılaştırır."""
        gradle = Path(__file__).resolve().parents[1] / "android" / "app" / "build.gradle"
        self.assertIn(f'versionName "{engine.VERSION}"', gradle.read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
