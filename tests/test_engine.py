# Copyright (C) 2026 shizukaprotect
# SPDX-License-Identifier: GPL-3.0-only
"""Motor testleri: internet gerekmez, dosyalar bu bilgisayarda açılan küçük bir sunucudan iner."""
import hashlib
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest import mock

ROOT = Path(tempfile.mkdtemp(prefix="mediashizu-test-"))
os.environ["MEDIASHIZU_DATA"] = str(ROOT / "data")
os.environ["MEDIASHIZU_DOWNLOADS"] = str(ROOT / "indirilen")
os.environ["NO_PROXY"] = os.environ["no_proxy"] = "127.0.0.1"
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import engine  # noqa: E402

REAL_LOCAL = time.localtime
DATA = os.urandom(1024) * 20 * 1024  # 20 MB


class Site(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    ranges = True         # parçalı indirme destekleniyor mu
    slow = 0.0            # her 64 KB'tan sonra bekleme (bağlantı başına hız sınırı)
    refuse_many = False   # aynı anda birden çok bağlantıya 429 ver
    drop = 0              # yarıda kesilecek yanıt sayısı
    changes = 0           # bu bayttan sonrası istenince dosya değişir
    data, tag = DATA, '"a"'
    page = False          # dosya yerine HTML sayfası ver
    busy = 0              # tek baytlık yoklamaya verilecek 503 sayısı
    open_now = 0
    most_open = 0
    lock = threading.Lock()

    def log_message(self, *args): pass

    def do_HEAD(self): self.do_GET(body=False)

    def do_GET(self, body=True):
        if "yok" in self.path:
            return self.send_error(404)
        site = type(self)
        if site.page:
            body = b"<!DOCTYPE html><html><body>Oturum a\xc3\xa7</body></html>"
            self.send_response(200)
            self.send_header("Content-Type", "text/html")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            return self.wfile.write(body)
        if site.busy and self.headers.get("Range") == "bytes=0-0":
            site.busy -= 1
            return self.send_error(503)
        wanted = re.match(r"bytes=(\d+)-(\d*)", self.headers.get("Range") or "") if site.ranges else None
        if site.changes and wanted and int(wanted[1]) >= site.changes:
            site.data, site.tag = DATA[::-1], '"b"'
        content, tag = site.data, site.tag
        size = len(content)
        if wanted and int(wanted[1]) >= size:
            return self.send_error(416)
        first, last = (int(wanted[1]), min(int(wanted[2] or size - 1), size - 1)) if wanted else (0, size - 1)
        with site.lock:
            site.open_now += 1
            site.most_open = max(site.most_open, site.open_now)
            crowded = site.refuse_many and site.open_now > 1
            cut = body and last - first > 1_000_000 and site.drop > 0
            site.drop -= cut
        try:
            if crowded:
                return self.send_error(429)
            self.send_response(206 if wanted else 200)
            self.send_header("Content-Type", "video/mp4")
            self.send_header("Content-Length", str(last - first + 1))
            self.send_header("ETag", tag)
            if site.ranges:
                self.send_header("Accept-Ranges", "bytes")
            if wanted:
                self.send_header("Content-Range", f"bytes {first}-{last}/{size}")
            self.end_headers()
            if not body:
                return
            for start in range(first, last + 1, 65536):
                if cut and start - first > 500_000:
                    self.close_connection = True
                    return self.connection.shutdown(2)
                self.wfile.write(content[start:min(start + 65536, last + 1)])
                time.sleep(site.slow)
        except OSError:
            self.close_connection = True
        finally:
            with site.lock:
                site.open_now -= 1


class EngineTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), Site)
        cls.server.daemon_threads = True
        cls.server.handle_error = lambda *args: None  # istemcinin kapattığı bağlantılar beklenir
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.base = f"http://127.0.0.1:{cls.server.server_port}/"

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        shutil.rmtree(ROOT, ignore_errors=True)

    def setUp(self):
        for name, value in dict(ranges=True, slow=0.0, refuse_many=False, drop=0, most_open=0, changes=0, data=DATA, tag='"a"', page=False, busy=0).items():
            setattr(Site, name, value)
        for name in ("data", "indirilen"):
            shutil.rmtree(ROOT / name, ignore_errors=True)
        self.engines = []
        start = engine.Engine.__init__

        def remember(new, *args, **kwargs):
            self.engines.append(new)
            start(new, *args, **kwargs)

        patch = mock.patch.object(engine.Engine, "__init__", remember)
        patch.start()
        self.addCleanup(patch.stop)
        self.engine = engine.Engine()
        self.engine.settings["tags"] = False  # veri gerçek video değil, FFmpeg'e verilmez

    def tearDown(self):
        self.engine.pause_all()
        until = time.time() + 20
        while self.engine.busy() and time.time() < until:
            time.sleep(.05)
        # Arka planda kalan iş, aynı klasörü kullanan sonraki testin kaydına yazmasın. Yazma kilit
        # altında yapılır; bu yüzden yarım kalan bir kayıt da burada bitmiş olur.
        for old in self.engines:
            with old.lock:
                old._save = lambda: None

    def test_unwritable_state_does_not_block_queue(self):
        with mock.patch.object(engine.os, "replace", side_effect=OSError(28, "No space left on device")):
            self.engine._save()

    def add(self, name="a.mp4", **extra):
        return self.engine.add([{"url": self.base + name, "title": name}], "best", **extra)

    def wait(self, *status, timeout=40):
        until = time.time() + timeout
        while time.time() < until:
            job = list(self.engine.jobs.values())[-1]
            if job["status"] in status:
                return job
            time.sleep(.05)
        self.fail(f"Beklenen {status}, durum: {job['status']} {job['error']} {job.get('note')}")

    def assertComplete(self, job):
        self.assertEqual(hashlib.md5(Path(job["path"]).read_bytes()).digest(), hashlib.md5(DATA).digest())

    def test_many_connections_are_faster(self):
        Site.slow = .01
        times = {}
        for connections in (1, 8):
            self.engine.settings["connections"] = connections
            started = time.time()
            self.add(f"hiz{connections}.mp4")
            self.assertComplete(self.wait("done"))
            times[connections] = time.time() - started
        self.assertGreater(Site.most_open, 3)
        self.assertLess(times[8], times[1] * .7, times)

    def test_server_without_ranges(self):
        Site.ranges = False
        self.add()
        self.assertComplete(self.wait("done"))

    def test_server_refusing_many_connections(self):
        Site.refuse_many = True
        Site.slow = .002
        self.add()
        self.assertComplete(self.wait("done"))

    def test_dropped_connections_continue(self):
        Site.drop = 4
        self.add()
        self.assertComplete(self.wait("done"))

    def test_pause_and_resume_keeps_progress(self):
        Site.slow = .03
        self.add()
        until = time.time() + 20
        job = next(iter(self.engine.jobs.values()))
        while job["percent"] < 30 and time.time() < until:
            time.sleep(.05)
        self.engine.pause(job["id"])
        self.wait("paused")
        kept = json.loads(next((ROOT / "data/temp" / job["id"]).glob("*.shizu")).read_text())
        self.assertGreater(sum(kept["done"]), len(DATA) * .2)
        self.engine.retry(job["id"])
        self.assertComplete(self.wait("done"))
        self.assertFalse((ROOT / "data/temp" / job["id"]).exists())

    def test_network_loss_retries_then_succeeds(self):
        original = engine.yt_dlp.YoutubeDL.extract_info
        calls = []

        def flaky(ydl, *args, **kwargs):
            calls.append(1)
            if len(calls) == 1:
                raise engine.DownloadError("Unable to download webpage: connection reset by peer")
            return original(ydl, *args, **kwargs)

        with mock.patch.object(engine, "RETRY_WAITS", (1, 1, 1)), mock.patch.object(engine.yt_dlp.YoutubeDL, "extract_info", flaky):
            self.add()
            self.assertComplete(self.wait("done"))
        self.assertEqual(len(calls), 2)

    def test_missing_page_is_not_retried(self):
        self.add("yok.mp4")
        job = self.wait("error", timeout=10)
        self.assertIn("bulunamadı", job["error"])
        self.assertIn("404", job["detail"])

    def test_full_disk_is_explained(self):
        usage = shutil.disk_usage(ROOT)
        with mock.patch.object(engine.shutil, "disk_usage", return_value=usage._replace(free=5_000_000)):
            self.add()
            self.assertIn("Yeterli yer yok", self.wait("error")["error"])

    def test_repeats_are_skipped_unless_forced(self):
        self.assertEqual(self.add(), {"added": 1, "repeated": 0})
        first = self.wait("done")
        self.assertEqual(self.add(), {"added": 0, "repeated": 1})
        self.assertEqual(self.add(force=True), {"added": 1, "repeated": 0})
        self.assertComplete(self.wait("done"))
        self.assertEqual(len(self.engine.jobs), 1)
        Path(first["path"]).unlink()
        self.assertEqual(self.add()["added"], 1)

    def test_list_goes_to_its_own_folder(self):
        self.add(group='Yaz: "2026" / karışık')
        path = Path(self.wait("done")["path"])
        self.assertEqual(path.parent.parent, ROOT / "indirilen")
        self.add("b.mp4", group="../../kacis")
        self.assertTrue(Path(self.wait("done")["path"]).resolve().is_relative_to((ROOT / "indirilen").resolve()))

    def test_delete_file_and_missing_mark(self):
        self.add()
        job = self.wait("done")
        self.engine.delete_file(job["id"])
        self.assertFalse(os.path.exists(job["path"]))
        self.assertFalse(self.engine.jobs)
        self.add("c.mp4")
        os.unlink(self.wait("done")["path"])
        self.engine.missing = (0, set())
        self.assertTrue(self.engine.snapshot()["jobs"][0]["missing"])

    def test_damaged_state_uses_backup(self):
        self.add()
        self.wait("done")
        time.sleep(.2)
        self.engine.update_settings({"limit": 5})
        self.engine.state_file.write_text("{yarım")
        self.assertEqual(len(engine.Engine().jobs), 1)

    def test_pause_all_and_resume_all(self):
        Site.slow = .02
        for name in ("1.mp4", "2.mp4", "3.mp4"):
            self.add(name)
        self.engine.pause_all()
        until = time.time() + 20
        while self.engine.busy() and time.time() < until:
            time.sleep(.05)
        self.assertEqual({j["status"] for j in self.engine.jobs.values()}, {"paused"})
        Site.slow = 0
        self.engine.resume_all()
        until = time.time() + 30
        while self.engine.busy() and time.time() < until:
            time.sleep(.05)
        self.assertEqual({j["status"] for j in self.engine.jobs.values()}, {"done"})

    def test_cookies_are_checked_and_private(self):
        row = "{}\tTRUE\t/\tTRUE\t1999999999\toturum\tgizli-deger"
        for bad in ("merhaba", "a\tb", '[{"name": "x"}]'):
            with self.assertRaises(engine.UserError):
                self.engine.set_cookies(bad)
        self.assertIsNone(self.engine.cookie_summary())
        self.engine.set_cookies("# Netscape HTTP Cookie File\r\n" + row.format(".site.com") + "\r\n#HttpOnly_" + row.format("www.diger.org"))
        self.assertEqual(self.engine.cookie_summary(), ["diger.org", "site.com"])
        if os.name != "nt":
            self.assertEqual(self.engine.cookie_file.stat().st_mode & 0o777, 0o600)
        self.assertNotIn("gizli-deger", json.dumps([self.engine.snapshot(), self.engine.diagnostics()]))
        with engine.yt_dlp.YoutubeDL(self.engine._base_options()) as ydl:
            self.assertEqual({c.domain for c in ydl.cookiejar}, {".site.com", "www.diger.org"})
        self.add()
        self.assertComplete(self.wait("done"))
        self.assertIn("gizli-deger", self.engine.cookie_file.read_text())
        self.engine.set_cookies("")
        self.assertFalse(self.engine.cookie_file.exists())

    def test_wifi_only_waits_and_continues(self):
        network = ROOT / "ag"
        network.write_text("metered")
        with mock.patch.object(engine, "IS_ANDROID", True), mock.patch.dict(os.environ, MEDIASHIZU_NETWORK=str(network)):
            self.engine.settings["wifi_only"] = True
            threading.Thread(target=self.engine._watch, daemon=True).start()
            Site.slow = .03
            self.add()
            time.sleep(1)
            job = next(iter(self.engine.jobs.values()))
            self.assertEqual(job["status"], "queued")
            network.write_text("free")
            until = time.time() + 20
            while job["percent"] < 20 and time.time() < until:
                time.sleep(.05)
            network.write_text("metered")
            self.wait("queued", timeout=10)
            self.assertGreater(job["percent"], 15)
            network.write_text("free")
            Site.slow = 0
            self.assertComplete(self.wait("done"))
            self.engine.settings["wifi_only"] = False

    def test_download_waits_for_its_own_time(self):
        self.assertEqual(self.add(at=time.strftime("%H:%M", time.localtime(time.time() + 3600)))["added"], 1)
        job = next(iter(self.engine.jobs.values()))
        self.assertAlmostEqual(job["at"], time.time() + 3600, delta=61)
        time.sleep(2.5)
        self.assertEqual(job["status"], "queued")
        self.assertEqual(self.engine._must_wait(job), "later")
        summary = self.engine.summary()
        self.assertEqual((summary["active"], summary["next"]), (0, int(job["at"])))  # telefon bütün akşam uyanık kalmasın
        self.assertTrue(self.engine.busy())  # masaüstünde pencere kapansa da program beklesin
        self.engine.settings["hours"] = "00:00-00:01" if time.localtime().tm_hour else "12:00-12:01"
        with self.engine.lock:
            job["at"] = time.time() + 1
        self.assertComplete(self.wait("done"))  # kendi saati, genel saat aralığından önce gelir
        self.assertIsNone(job["at"])
        self.assertEqual(self.engine.summary()["next"], 0)

    def test_scheduled_download_can_start_now_or_be_paused(self):
        self.add(at="00:00")
        job = next(iter(self.engine.jobs.values()))
        self.engine.pause(job["id"])
        self.assertEqual(self.engine.summary()["next"], 0)
        self.engine.retry(job["id"])
        self.assertEqual((job["status"], self.engine._must_wait(job)), ("queued", "later"))
        self.engine.first(job["id"])
        self.assertComplete(self.wait("done"))

    def test_scheduled_download_survives_restart(self):
        self.add(at=time.strftime("%H:%M", time.localtime(time.time() + 3600)))
        with self.engine.lock:  # ilk motor bu işi ayrıca indirmesin
            job = next(iter(self.engine.jobs.values()))
            self.engine._save()
            self.engine.jobs.clear()
        again = engine.Engine()
        kept = again.jobs[job["id"]]
        self.assertEqual((kept["status"], kept["at"]), ("queued", job["at"]))
        with again.lock:  # saat, program kapalıyken geçmiş
            kept["at"] = time.time() - 5000
            again._save()
            again.jobs.clear()
        self.engine = engine.Engine()
        self.engine.settings["tags"] = False
        self.assertComplete(self.wait("done"))

    def test_start_time_is_the_next_one_and_checked(self):
        real = time.mktime((2026, 12, 31, 23, 30, 0, 0, 0, -1))
        with mock.patch.object(engine.time, "time", lambda: real), mock.patch.object(engine.time, "localtime", lambda *_: REAL_LOCAL(real)):
            self.assertEqual(REAL_LOCAL(engine.Engine._next_time("02:00"))[:5], (2027, 1, 1, 2, 0))
            self.assertEqual(REAL_LOCAL(engine.Engine._next_time("23:45"))[:5], (2026, 12, 31, 23, 45))
            self.assertEqual(REAL_LOCAL(engine.Engine._next_time("23:30"))[:5], (2027, 1, 1, 23, 30))
        for wrong in ("24:00", "2:00", "02:60", "02:00\n", "02:00:00", 200, ["02:00"], True):
            with self.assertRaises(engine.UserError):
                self.add(at=wrong)
        self.assertFalse(self.engine.jobs)

    def test_follow_downloads_only_new_items(self):
        entries = ["1.mp4", "2.mp4"]

        def fake(url, whole_list=False, limit=0, **_):
            return {"kind": "list", "title": "Kanal", "items": [
                {"url": self.base + n, "item": None, "title": n, "thumb": ""} for n in entries]}

        with mock.patch.object(self.engine, "analyze", fake):
            self.engine.follow(self.base + "liste", "best")
            follow = next(iter(self.engine.follows))
            self.assertEqual(self.engine.check_follow(follow), {"added": 0})
            entries.insert(0, "3.mp4")
            self.assertEqual(self.engine.check_follow(follow), {"added": 1})
            job = self.wait("done")
            self.assertComplete(job)
            self.assertEqual((job["title"], Path(job["path"]).parent.name), ("3.mp4", "Kanal"))
            entries.remove("2.mp4")
            self.engine.check_follow(follow)
            entries.append("2.mp4")
            self.assertEqual(self.engine.check_follow(follow), {"added": 0})
            with self.assertRaises(engine.UserError):
                self.engine.follow(self.base + "liste", "best")
        self.assertEqual(engine.Engine().follows[follow]["added"], 1)
        with mock.patch.object(self.engine, "analyze", side_effect=engine.UserError("Kapalı")):
            with self.assertRaises(engine.UserError):
                self.engine.check_follow(follow)
        self.assertEqual(self.engine.snapshot()["follows"][0]["error"], "Kapalı")
        self.engine.unfollow(follow)
        self.assertFalse(self.engine.snapshot()["follows"])

    def test_same_name_from_different_addresses(self):
        self.add("bir/video.mp4")
        first = self.wait("done")
        self.add("iki/video.mp4")
        second = self.wait("done")
        self.assertNotEqual(first["path"], second["path"])
        self.assertComplete(first)
        self.assertComplete(second)
        # aynı anda inerken de karışmamalı
        self.engine.settings["parallel"] = 5
        for number in range(5):
            self.add(f"{number}/ayni.mp4")
        until = time.time() + 40
        while self.engine.busy() and time.time() < until:
            time.sleep(.05)
        same = [j for j in self.engine.jobs.values() if "ayni" in j["title"]]
        self.assertEqual({j["status"] for j in same}, {"done"}, [j.get("detail") for j in same])
        self.assertEqual(len({j["path"] for j in same}), 5)
        for job in same:
            self.assertComplete(job)
        self.assertFalse(list((ROOT / "indirilen").glob("*.part")))

    @unittest.skipUnless(shutil.which("ffmpeg"), "FFmpeg yok")
    def test_studio_makes_shareable_files(self):
        folder = ROOT / "indirilen"
        folder.mkdir(parents=True, exist_ok=True)
        source = folder / "klip.mp4"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=1080x1920:r=30:d=70", "-f", "lavfi", "-i", "sine=d=70",
                        "-c:v", "libx264", "-preset", "ultrafast", "-b:v", "6M", "-c:a", "aac", str(source)], check=True)
        self.add()
        job = self.wait("done")
        job["path"] = str(source)
        made = {}
        for tool, start, value in (("status", 0, 30), ("small", 0, 8), ("audio", 0, 0)):
            self.engine.make(job["id"], tool, start, value)
            result = self.wait("done", timeout=120)
            self.assertEqual(result["tool"], tool)
            made[tool] = result
        length = lambda path: engine.studio.probe("ffmpeg", Path(path))["duration"]  # noqa: E731
        parts_made = made["status"]["files"]
        self.assertEqual([round(length(p)) for p in parts_made], [30, 30, 10])
        self.assertEqual([Path(p).name[-11:] for p in parts_made], ["Durum 1.mp4", "Durum 2.mp4", "Durum 3.mp4"])
        self.assertLessEqual(os.path.getsize(made["small"]["path"]), 8 * 1024 * 1024)
        self.assertGreater(os.path.getsize(made["small"]["path"]), 5 * 1024 * 1024)
        self.engine.delete_file(made["status"]["id"])
        self.assertFalse(any(os.path.exists(p) for p in parts_made))
        self.assertTrue(source.exists())
        for bad in (("x", 0, 1), ("small", -1, 8), ("small", 0, 7), ("gif", 0, 3)):
            with self.assertRaises(engine.UserError):
                self.engine.make(job["id"], *bad)
        self.engine.make(job["id"], "audio", 0, 0)
        self.wait("done")
        source.write_bytes(b"bozuk")
        self.engine.make(job["id"], "audio", 0, 0)
        self.assertIn("okunamadı", self.wait("error")["error"])

    def test_favorites_survive_clear_and_history(self):
        self.add()
        job = self.wait("done")
        self.engine.favorite(job["id"], True)
        self.engine.clear()
        self.assertIn(job["id"], self.engine.jobs)
        with mock.patch.object(engine, "MAX_HISTORY", 0):
            self.engine._save()
        self.assertTrue(engine.Engine().jobs[job["id"]]["fav"])
        self.engine.favorite(job["id"], False)
        self.engine.clear()
        self.assertNotIn(job["id"], self.engine.jobs)

    def test_old_dance_videos_survive_update(self):
        self.asleep()
        self.add("1.mp4")
        self.add("2.mp4")
        made, waiting = self.engine.jobs.values()
        video = ROOT / "indirilen" / "Shizu dansı.mp4"
        video.parent.mkdir(parents=True, exist_ok=True)
        video.write_bytes(b"x")
        made.update(status="done", tool="dance", label="Dans videosu", path=str(video), sound="x")
        waiting.update(status="queued", tool="dance", source=str(video), start=0, value=0, sound="x")
        self.engine._save()
        again = engine.Engine()
        self.assertEqual(again.file_path(made["id"]), video)
        with self.assertRaisesRegex(engine.UserError, "artık yok"):
            again._run_tool(again.jobs[waiting["id"]], ROOT / "is")
        self.assertTrue(video.exists())

    def test_looked_up_link_is_not_looked_up_again(self):
        real, asked = engine.yt_dlp.YoutubeDL.extract_info, []

        def count(ydl, url, *args, **kwargs):
            asked.append(kwargs.get("download"))
            return real(ydl, url, *args, **kwargs)

        with mock.patch.object(engine.yt_dlp.YoutubeDL, "extract_info", count):
            found = self.engine.analyze(self.base + "a.mp4")
            self.engine.add([found], "best")
            first = self.wait("done")
            self.assertEqual(asked, [False])
            self.assertEqual(Path(first["path"]).read_bytes(), DATA)
            self.engine.analyze(self.base + "a.mp4")  # çözülen adres bozulursa baştan çözülür
            for _, info in self.engine.known.values():
                for one in (info, *info.get("formats", [])):
                    one["url"] = self.base + "yok.mp4"
            self.engine.add([found], "best", force=True)
            self.assertEqual(Path(self.wait("done")["path"]).read_bytes(), DATA)
            self.assertEqual(asked, [False, False, True])

    # ---------- sağlamlık ----------
    def later(self, check, timeout=30):
        until = time.time() + timeout
        while time.time() < until:
            if value := check():
                return value
            time.sleep(.02)
        self.fail("Beklenen olmadı")

    def asleep(self):
        """İndirme başlatmayan motor."""
        self.engine.settings.update(hours="01:00-02:00")
        patcher = mock.patch.object(engine.time, "strftime", return_value="12:00")
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_killed_at_first_bytes_recovers(self):
        """Program parça dosyası oluşur oluşmaz öldürülürse boş dosya inmiş sayılmamalı."""
        Site.slow = .05
        code = (f"import sys, time; sys.path.insert(0, {str(Path(engine.__file__).parent)!r}); import engine; e = engine.Engine(); "
                f"e.settings['tags'] = False; e.add([{{'url': {self.base + 'a.mp4'!r}, 'title': 'a'}}], 'best'); time.sleep(60)")
        with subprocess.Popen([sys.executable, "-W", "ignore", "-c", code]) as process:
            try:
                self.later(lambda: list((ROOT / "data" / "temp").glob("*/*.part")))
            finally:
                process.kill()
        Site.slow = 0
        self.engine = engine.Engine()
        self.engine.settings["tags"] = False
        self.engine.resume_all()
        self.assertComplete(self.wait("done", "error"))

    def test_file_changing_midway_is_not_mixed(self):
        Site.changes = 10_000_000
        self.add()
        self.assertEqual(Path(self.wait("done")["path"]).read_bytes(), DATA[::-1])

    def test_brief_error_on_resume_keeps_progress(self):
        Site.slow = .03
        self.add()
        job = next(iter(self.engine.jobs.values()))
        self.later(lambda: job["percent"] > 40)
        self.engine.pause(job["id"])
        self.wait("paused")
        Site.busy, Site.slow = 1, 0
        with mock.patch.object(engine, "RETRY_WAITS", (3,)):
            self.engine.retry(job["id"])
            self.later(lambda: job.get("note") or job["status"] == "done")
            kept = [json.loads(f.read_text()) for f in (ROOT / "data/temp" / job["id"]).glob("*.shizu")]
            self.assertTrue(kept and sum(kept[0]["done"]) > len(DATA) * .3)
            self.assertComplete(self.wait("done"))

    def test_web_page_is_not_saved_as_video(self):
        for connections in (8, 1):
            self.engine.settings["connections"] = connections
            found = self.engine.analyze(self.base + f"{connections}.mp4")
            Site.page = True
            info = dict(self.engine.known[found["url"]][1])
            with mock.patch.object(engine.yt_dlp.YoutubeDL, "extract_info", lambda ydl, *a, **k: ydl.process_ie_result(dict(info), download=True)):
                self.engine.add([found], "best")
                self.assertIn("sayfa", self.wait("done", "error")["error"] or "")
            Site.page = False
            self.engine.resume_all()  # sayfa geride kalıp sonraki denemeyi bozmaz
            self.assertComplete(self.wait("done", "error"))

    def test_paused_downloads_are_never_trimmed(self):
        self.asleep()
        with mock.patch.object(engine, "MAX_HISTORY", 3):
            self.engine.add([{"url": f"{self.base}{n}.mp4"} for n in range(10)], "best")
            self.engine.pause_all()
            self.assertEqual(len(self.engine.jobs), 10)
            again = engine.Engine()
            again._save()
            self.assertEqual([j["url"][-5:] for j in again.jobs.values()], [f"{n}.mp4" for n in range(10)])

    def test_damaged_entries_do_not_lose_the_rest(self):
        self.add()
        job = self.wait("done")
        self.engine.favorite(job["id"], True)
        time.sleep(.5)  # indirmenin son kaydı, aşağıda bozulan dosyanın üstüne yazmasın
        state = json.loads(self.engine.state_file.read_text())
        state["jobs"] += [{"id": "x"}, None, {"id": "eski", "url": self.base + "b.mp4", "status": "queued", "percent": None},
                          {"id": "biten", "url": self.base + "c.mp4", "status": "done", "size": "5"}]
        state["diary"], state["stats"] = {"2020": None}, {"count": 1}  # 0.8.1 ve öncesinin kayıtları
        state["settings"]["parallel"] = "çok"
        state["follows"] = [{"id": "f", "url": self.base, "seen": []}, {"id": "g"}]
        for file in (self.engine.state_file, self.engine.backup_file):
            file.write_text(json.dumps(state))
        again = engine.Engine()
        self.assertEqual(set(again.jobs), {job["id"], "eski", "biten"})
        self.assertTrue(again.jobs[job["id"]]["fav"])
        self.assertEqual((again.settings["parallel"], list(again.follows)), (2, ["f"]))
        self.assertEqual(json.loads((ROOT / "data" / "state.bozuk").read_text()), state)
        again.snapshot()
        self.engine = again
        again.retry("eski")
        self.later(lambda: again.jobs["eski"]["status"] == "done")

    def test_newest_state_survives_crash_between_renames(self):
        self.asleep()
        self.add("1.mp4")
        self.add("2.mp4")
        os.replace(self.engine.state_file, self.engine.state_file.with_suffix(".tmp"))
        self.assertEqual(len(engine.Engine().jobs), 2)

    def test_restart_clears_running_marks_and_leftovers(self):
        self.asleep()
        self.add()
        job = next(iter(self.engine.jobs.values()))
        target = ROOT / "indirilen" / "a.mp4"
        target.parent.mkdir(parents=True, exist_ok=True)
        Path(f"{target}.part").write_bytes(b"yar")
        for folder in ("sarki", "dans"):
            (ROOT / "data" / folder).mkdir()
            (ROOT / "data" / folder / "eski").write_bytes(b"x")
        job.update(status="running", stopping=True, note="x", _part="x", _base=50, placing=str(target))
        self.engine._save()
        job["status"] = "paused"
        again = next(iter(engine.Engine().jobs.values()))
        self.assertFalse({"stopping", "note", "_part", "_base", "placing"} & set(again))
        self.assertFalse(Path(f"{target}.part").exists() or list((ROOT / "data").glob("sarki/*")) or list((ROOT / "data").glob("dans/*")))

    def test_half_emoji_does_not_break_saving(self):
        self.engine.add([{"url": self.base + "a.mp4", "title": "kedi \ud83d"}], "best")
        self.assertComplete(self.wait("done", "error"))
        self.assertEqual(len(engine.Engine().jobs), 1)
        import mediashizu
        handler, sent = mock.Mock(), []
        handler._send = lambda status, body, kind: sent.append(body)
        mediashizu.Handler._json(handler, self.engine.snapshot())
        self.assertEqual(json.loads(sent[0])["jobs"][0]["title"], "kedi ")

    def test_files_of_cleared_downloads_are_not_overwritten(self):
        self.add("bir/video.mp4")
        first = self.wait("done")
        self.engine.clear()
        Site.data = DATA[::-1]
        self.add("iki/video.mp4")
        second = self.wait("done")
        self.assertNotEqual(first["path"], second["path"])
        self.assertComplete(first)
        self.engine.favorite(second["id"], True)
        self.add("iki/video.mp4", force=True)  # aynı içerik yeniden inince yeri ve favorisi değişmez
        third = self.wait("done")
        self.assertEqual((third["path"], third["fav"]), (second["path"], True))

    def test_folder_names_fit_every_system(self):
        self.add(group="🎵" * 80)
        self.assertComplete(self.wait("done", "error"))
        self.add("b.mp4", group="CON")
        self.assertEqual(Path(self.wait("done")["path"]).parent.name, "_CON")

    def test_same_link_added_at_once_is_queued_once(self):
        self.asleep()
        real = engine.clean_url
        with mock.patch.object(engine, "clean_url", lambda raw: (time.sleep(.1), real(raw))[1]):
            threads = [threading.Thread(target=self.add) for _ in range(6)]
            for thread in threads:
                thread.start()
            for thread in threads:
                thread.join()
        self.assertEqual(len(self.engine.jobs), 1)

    def test_deleting_from_long_list_does_not_download_old_items(self):
        self.asleep()
        names = [f"{n}.mp4" for n in range(9)]

        def fake(url, whole_list=False, limit=0, **_):
            return {"kind": "list", "title": "K", "items": [{"url": self.base + n, "item": None, "title": n, "thumb": ""} for n in names[:limit]]}

        with mock.patch.object(engine, "FOLLOW_SCAN", 5), mock.patch.object(self.engine, "analyze", fake):
            self.engine.follow(self.base + "liste", "best")
            follow = next(iter(self.engine.follows))
            del names[1]
            names.insert(0, "yeni.mp4")
            del names[2:4]
            self.assertEqual(self.engine.check_follow(follow), {"added": 1})
            self.assertEqual([j["title"] for j in self.engine.jobs.values()], ["yeni.mp4"])
            self.assertEqual(self.engine.check_follow(follow), {"added": 0})

    @unittest.skipUnless(shutil.which("ffmpeg"), "FFmpeg yok")
    def test_clip_can_be_paused(self):
        clip = ROOT / "uzun.mp4"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=640x360:r=30:d=30", "-c:v", "libx264", "-preset", "ultrafast",
                        "-b:v", "3M", "-movflags", "+faststart", str(clip)], check=True)
        Site.data, Site.slow = clip.read_bytes(), .3
        self.add("k.mp4", start=20, end=29)
        job = self.engine.jobs[next(iter(self.engine.jobs))]
        self.later(lambda: list((ROOT / "data/temp" / job["id"]).glob("*.part")))
        self.engine.pause(job["id"])
        self.wait("paused", timeout=5)
        Site.slow = 0
        self.engine.retry(job["id"])
        self.assertAlmostEqual(engine.studio.probe("ffmpeg", Path(self.wait("done", "error")["path"]))["duration"], 9, delta=.2)

    @unittest.skipUnless(shutil.which("ffmpeg"), "FFmpeg yok")
    def test_shrinking_never_enlarges(self):
        source, out = ROOT / "minik.mp4", ROOT / "atolye"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=640x360:r=25:d=10", "-f", "lavfi", "-i", "sine=d=10", "-c:v", "libx264",
                        "-crf", "30", "-c:a", "aac", str(source)], check=True)
        made = engine.studio.make("ffmpeg", source, out, ROOT / "is", "small", 0, 25, lambda percent: None, lambda: False)
        self.assertLess(made[0].stat().st_size, source.stat().st_size * 1.15)
        with mock.patch.object(engine.studio.os, "replace", side_effect=OSError(28, "No space left on device")), self.assertRaises(OSError):
            engine.studio.make("ffmpeg", source, out, ROOT / "is", "audio", 0, 0, lambda percent: None, lambda: False)
        self.assertEqual(list(out.iterdir()), made)  # yarım dosya kalmaz

    def test_file_shortened_while_playing_does_not_hang(self):
        import http.client

        import mediashizu
        path = ROOT / "oynayan.mp4"
        path.write_bytes(DATA)

        class Player(mediashizu.Handler):
            def do_GET(self):
                self._send_file(path, False)

        server = mediashizu.LocalServer(("127.0.0.1", 0), Player)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.shutdown)
        connection = http.client.HTTPConnection("127.0.0.1", server.server_port, timeout=8)
        connection.request("GET", "/")
        response = connection.getresponse()
        os.truncate(path, 1_000_000)
        with self.assertRaises(http.client.IncompleteRead):
            response.read()
        connection.close()

    def test_two_programs_cannot_share_the_same_data(self):
        code = (f"import sys, time; sys.path.insert(0, {str(Path(engine.__file__).parent)!r}); import mediashizu; "
                "print(mediashizu.hold_data(.1), flush=True); time.sleep(float(sys.argv[1]))")
        first = subprocess.Popen([sys.executable, "-W", "ignore", "-c", code, "30"], stdout=subprocess.PIPE, text=True)
        try:
            self.assertEqual(first.stdout.readline().strip(), "True")
            second = [sys.executable, "-W", "ignore", "-c", code, "0"]
            self.assertEqual(subprocess.run(second, capture_output=True, text=True).stdout.strip(), "False")
        finally:
            first.kill()
            first.wait()
            first.stdout.close()
        self.assertEqual(subprocess.run(second, capture_output=True, text=True).stdout.strip(), "True")

    # ---------- ön ayarlar ----------
    def test_presets_are_checked_and_kept(self):
        self.engine.save_preset({"name": "  Müzik\n arşivi ", "choice": "mp3-320", "subtitle": "tr", "tags": True, "default": True, "exec": "rm"})
        self.engine.save_preset({"name": "Dizi", "choice": "720", "subtitle": "en-GB", "default": True})
        music, series = self.engine.snapshot()["presets"]
        self.assertEqual(music, {"id": music["id"], "name": "Müzik arşivi", "choice": "mp3-320", "subtitle": "", "tags": True, "sponsors": False, "extra": "", "default": False})
        self.assertEqual((series["subtitle"], series["tags"], series["default"]), ("en-GB", False, True))
        for bad in ({"name": ""}, {"name": "x", "choice": "bv*+ba --exec x"}, {"name": "x", "choice": None}, {"name": "x", "choice": "720", "subtitle": "all,-x"},
                    {"name": "x", "choice": "best", "id": "yok"}, {"name": "MÜZİK ARŞİVİ".replace("İ", "i"), "choice": "best"}):
            with self.assertRaises(engine.UserError, msg=bad):
                self.engine.save_preset(bad)
        self.engine.save_preset(series | {"name": "Dizi", "choice": "1080"})
        again = engine.Engine()
        self.assertEqual([p["choice"] for p in again.snapshot()["presets"]], ["mp3-320", "1080"])
        again.remove_preset(music["id"])
        with self.assertRaises(engine.UserError):
            again.remove_preset(music["id"])
        with mock.patch.object(engine, "MAX_PRESETS", 1), self.assertRaises(engine.UserError):
            again.save_preset({"name": "Bir daha", "choice": "best"})

    def test_extra_options_are_limited_to_the_list(self):
        self.assertEqual(engine.read_extra(" --limit-rate 2.5M  -S vcodec:av01,+size --embed-chapters --retries=9 "),
                         {"--limit-rate": 2621440, "--format-sort": ["vcodec:av01", "+size"], "--embed-chapters": True, "--retries": 9})
        self.assertEqual(engine.read_extra(None), {})
        for bad in ("--exec rm", "--exec=rm", "-o /tmp/x", "--paths x", "--proxy http://a.example", "--cookies x", "--config-locations x", "--external-downloader x",
                    "--downloader-args a:b", "--postprocessor-args a:b", "--ffmpeg-location x", "--plugin-dirs x", "--load-info-json x", "--batch-file x", "--username x",
                    "--extractor-args a:b", "--enable-file-urls", "--no-check-certificates", "https://a.example/", "-", "--",
                    "--limit", "--limit-rate", "--limit-rate 1K", "--limit-rate x", "--limit-rate --retries", "--retries 51", "--retries -1", "--retries ²", "--retries " + "9" * 200,
                    "--sleep-interval 61", "--format-sort a;b", "--format-sort vcodec:$(id)", "--merge-output-format exe", "--embed-chapters=1", "--force-ipv4=x", "-S fps " * 60):
            with self.assertRaises(engine.UserError, msg=bad):
                engine.read_extra(bad)
            with self.assertRaises(engine.UserError, msg=bad):
                self.engine.save_preset({"name": "x", "choice": "best", "extra": bad})
            with self.assertRaises(engine.UserError, msg=bad):
                self.engine.add([{"url": "https://example.com/a.mp4"}], "best", extra=bad)

    def test_extra_options_reach_the_download(self):
        self.asleep()
        self.engine.ffmpeg = "ffmpeg"
        line = "--limit-rate 8M --format-sort vcodec:vp9 --merge-output-format mkv --embed-chapters --force-ipv4 --sleep-requests 2"
        self.engine.save_preset({"name": "Yavaş", "choice": "720", "extra": line.replace(" ", "  ")})
        self.assertEqual(engine.Engine().snapshot()["presets"][0]["extra"], line)
        self.engine.settings["limit"] = 3
        item = [{"url": "https://example.com/a.mp4"}]
        self.engine.add(item, "720", extra=line)
        self.engine.add([{"url": "https://example.com/b.mp4"}], "mp3-320", extra=line, tags=False)
        video, audio = [self.engine._job_options(job, ROOT) for job in self.engine.jobs.values()]
        self.assertEqual(video["ratelimit"], 3 * 1024 * 1024)
        self.assertEqual(video["format_sort"][:2], ["res:720", "vcodec:vp9"])
        self.assertEqual((video["merge_output_format"], video["source_address"], video["sleep_interval_requests"]), ("mkv", "0.0.0.0", 2))
        self.assertNotIn("merge_output_format", audio)
        self.assertEqual(audio["format_sort"], ["vcodec:vp9"])
        self.assertIn({"key": "FFmpegMetadata", "add_metadata": False, "add_chapters": True}, audio["postprocessors"])
        with mock.patch.object(engine, "is_private", return_value=False):
            with self.assertRaises(engine.UserError):  # telefon yalnızca sahibinin kaydettiği satırı kullanabilir
                self.engine.add(item, "720", extra="--retries 1", public_only=True)
            self.assertEqual(self.engine.add([{"url": "https://example.com/c.mp4"}], "720", extra=line, public_only=True)["added"], 1)

    def test_damaged_presets_do_not_lose_the_rest(self):
        self.asleep()
        self.add()
        self.engine.save_preset({"name": "Bir", "choice": "best", "default": True})
        state = json.loads(self.engine.state_file.read_text())
        good = state["presets"][0]
        state["presets"] += [None, {"id": "a", "name": "x", "choice": "--exec"}, {"name": "kimliksiz", "choice": "best"}, good | {"id": "b", "name": "İki"}]
        self.engine.state_file.write_text(json.dumps(state))
        again = engine.Engine()
        self.assertEqual([(p["name"], p["default"]) for p in again.presets.values()], [("Bir", True), ("İki", False)])
        self.assertEqual(len(again.jobs), 1)
        del state["presets"]  # 0.9.0 ve öncesinin kaydı
        self.engine.state_file.write_text(json.dumps(state))
        again = engine.Engine()
        self.assertEqual((again.presets, len(again.jobs)), ({}, 1))

    def test_choices_belong_to_the_download(self):
        self.asleep()
        self.engine.settings["tags"], self.engine.ffmpeg = True, "ffmpeg"
        self.add("1.mp4")
        self.add("2.mp4", tags=False)
        self.engine.add([{"url": self.base + n} for n in ("3.mp4", "4.mp4")], "720", subtitle="tr")  # listede de geçerli
        with self.assertRaises(engine.UserError):
            self.engine.add([{"url": self.base + n} for n in ("5.mp4", "6.mp4")], "720", start=5)
        jobs = list(self.engine.jobs.values())
        keys = [[p["key"] for p in self.engine._job_options(job, ROOT / "is")["postprocessors"]] for job in jobs]
        self.assertEqual(keys, [["FFmpegMetadata"], [], *[["FFmpegMetadata", "FFmpegEmbedSubtitle"]] * 2])
        self.engine.settings["tags"] = False  # seçim yapılmamış indirme Ayarlar'a uyar
        self.assertEqual(self.engine._job_options(jobs[0], ROOT / "is")["postprocessors"], [])
        del jobs[0]["tags"]  # eski kayıt
        self.assertEqual(self.engine._job_options(jobs[0], ROOT / "is")["postprocessors"], [])

    # ---------- altyazı dili ----------
    def test_closest_subtitle_is_chosen(self):
        for wanted, offered, best in (
                ("en", ["en-GB", "en", "en-US"], "en"), ("en", ["en-AU", "en-GB", "en-US"], "en-US"), ("en", ["en-AU", "en-GB"], "en-GB"), ("en", ["tr", "en_us"], "en_us"),
                ("en", ["en-nP7x2PuUl7o", "en-IE"], "en-IE"), ("en", ["en-nP7x2PuUl7o"], "en-nP7x2PuUl7o"), ("en", ["EN", "en-US"], "EN"),
                ("pt", ["pt-PT", "pt-BR"], "pt-BR"), ("es", ["es-419", "es-ES"], "es-ES"), ("es", ["es-419"], "es-419"), ("zh", ["zh-Hant", "zh-Hans"], "zh-Hans"),
                ("en-GB", ["en", "en-US"], None), ("en", ["eng", "tr", "fr"], None), ("en", ["en-../../x", "en-US/..", None], None), ("tr", [], None)):
            for codes in (offered, offered[::-1]):  # sitenin sırası sonucu değiştirmez
                self.assertEqual(engine.closest_subtitle(wanted, codes), best, (wanted, codes))

    @unittest.skipUnless(shutil.which("ffmpeg"), "FFmpeg yok")
    def test_regional_subtitle_is_added_when_exact_is_missing(self):
        """Gerçek yt-dlp ve FFmpeg ile: dosyaya tek bir altyazı girer, otomatik olanlar hiç alınmaz."""
        source = ROOT / "altyazisiz.mp4"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=d=3:s=160x90", str(source)], check=True)
        Site.data = source.read_bytes()
        self.engine.ffmpeg = shutil.which("ffmpeg")
        texts = lambda codes: {code: [{"ext": "vtt", "data": f"WEBVTT\n\n00:00.000 --> 00:02.000\nyazi {code}\n"}] for code in codes}  # noqa: E731

        def video(_, url):
            return {"id": "x", "title": "Deneme", "url": self.base + "a.mp4", "ext": "mp4", "subtitles": texts(url.rsplit("/", 1)[1].split("+")), "automatic_captions": texts(["en", "en-orig"])}
        with mock.patch("yt_dlp.extractor.generic.GenericIE._real_extract", video):
            for codes, best in (("en+en-GB", ["en"]), ("de+en-GB+en-US", ["en-US"]), ("de", [])):
                for looked_up in (False, True):  # tek dokunuşla ve "Getir" ile çözülmüş bağlantıda aynı sonuç
                    if looked_up:
                        self.engine.analyze(self.base + codes)
                    self.engine.add([{"url": self.base + codes, "title": "Deneme"}], "best", subtitle="en", force=True)
                    job = self.wait("done", "error")
                    self.assertEqual((job["status"], job["error"]), ("done", None))
                    found = subprocess.run(["ffmpeg", "-v", "error", "-i", job["path"], "-map", "0:s?", "-f", "srt", "-"], capture_output=True, text=True).stdout
                    self.assertEqual(re.findall(r"yazi (\S+)", found), best, codes)
                    self.assertEqual(subprocess.run(["ffmpeg", "-i", job["path"]], capture_output=True, text=True).stderr.count(" Subtitle: "), len(best))

    # ---------- biçim seçimi ----------
    FORMATS = [
        {"format_id": "sb0", "vcodec": "none", "acodec": "none"},
        {"format_id": "140", "vcodec": "none", "acodec": "mp4a.40.2", "abr": 128, "ext": "m4a", "filesize": 1000, "language": "tr"},
        {"format_id": "251", "vcodec": "none", "acodec": "opus", "tbr": 160, "ext": "webm"},
        {"format_id": "22", "vcodec": "avc1.64001F", "acodec": "mp4a.40.2", "width": 720, "height": 1280, "fps": 30, "ext": "mp4", "filesize_approx": 5000.7},
        {"format_id": "701-hdr", "vcodec": "av01.0.13M", "acodec": "none", "width": 3840, "height": 2160, "fps": 59.94, "ext": "mp4", "dynamic_range": "HDR10"},
        {"format_id": "x'] or b[", "vcodec": "avc1", "acodec": "none", "height": 480},
        {"format_id": "drm", "vcodec": "avc1", "acodec": "none", "height": 480, "has_drm": True},
        {"format_id": "0", "ext": "mp4"},
    ]

    def test_offered_formats_are_described(self):
        found = engine.list_formats(self.FORMATS, 10)
        self.assertEqual([row["id"] for row in found["video"]], ["701-hdr", "22", "0"])
        self.assertEqual([row["id"] for row in found["audio"]], ["251", "140"])
        hdr, both, plain = found["video"]
        self.assertEqual((hdr["side"], hdr["fps"], hdr["codec"], hdr["hdr"], hdr["sound"], hdr["size"]), (2160, 60, "AV1", True, False, 0))
        self.assertEqual((both["side"], both["codec"], both["sound"], both["size"]), (720, "H.264", True, 5000))
        self.assertEqual((plain["codec"], plain["sound"]), ("", True))
        self.assertEqual((found["audio"][0]["size"], found["audio"][1]["language"]), (200_000, "tr"))  # hızdan hesaplanan boyut
        info = {"title": "x", "duration": 10, "formats": self.FORMATS}
        self.engine.ffmpeg = "ffmpeg"
        self.assertEqual(self.engine._describe_single(self.base, info, False)["formats"], found)
        self.engine.ffmpeg = None
        self.assertIsNone(self.engine._describe_single(self.base, info, False)["formats"])

    def test_exact_format_reaches_the_downloader(self):
        self.asleep()
        self.engine.ffmpeg = "ffmpeg"
        item = [{"url": self.base + "a.mp4"}]
        wanted = {("1080", "137", "140"): "bv*[format_id='137']+ba[format_id='140']", ("1080", "137", None): "bv*[format_id='137']+ba/bv*[format_id='137']",
                  ("1080", None, "140"): "bv+ba[format_id='140']", ("m4a", "137", "251"): "ba[format_id='251']", ("m4a", None, None): "ba[ext=m4a]/ba/b",
                  ("1080", None, None): "bv*+ba/b"}
        for (choice, video, audio), selector in wanted.items():
            self.assertEqual(self.engine.add(item, choice, video=video, audio=audio)["added"], 1)  # farklı seçim aynı indirme sayılmaz
            self.assertEqual(self.engine._job_options(list(self.engine.jobs.values())[-1], ROOT / "is")["format"], selector)
        for bad in ("137+140", "a']/b[", "best/worst", "x y", 137, ["137"], "a" * 81, "ı"):
            for kind in ("video", "audio"):
                with self.assertRaises(engine.UserError, msg=bad):
                    self.engine.add(item, "1080", **{kind: bad})
        with self.assertRaises(engine.UserError):
            self.engine.add(item + [{"url": self.base + "b.mp4"}], "1080", video="137")
        self.engine.ffmpeg = None
        with self.assertRaises(engine.UserError):
            self.engine.add(item, "1080", video="22")

    def test_formats_of_one_video_stay_side_by_side(self):
        self.asleep()
        self.engine.ffmpeg = "ffmpeg"
        paths = []
        for video in ("137", "303", "137"):
            self.engine.add([{"url": self.base + "a.mp4"}], "1080", video=video, force=True)
            paths.append(self.place(list(self.engine.jobs.values())[-1]))
        self.assertNotEqual(paths[0], paths[1])
        self.assertEqual(paths[0], paths[2])

    # ---------- sponsor bölümleri ----------
    def steps(self, job):
        return [step["key"] for step in self.engine._job_options(job, ROOT / "is")["postprocessors"]]

    def test_sponsors_are_skipped_only_when_asked(self):
        self.asleep()
        self.engine.settings["tags"], self.engine.ffmpeg, self.engine.probe = True, "ffmpeg", True
        item = [{"url": self.base + "a.mp4"}]
        last = lambda: list(self.engine.jobs.values())[-1]  # noqa: E731
        self.engine.add(item, "720", subtitle="tr")
        self.assertEqual(self.steps(last()), ["FFmpegMetadata", "FFmpegEmbedSubtitle"])  # kapalıyken hiçbir adım değişmez
        self.engine.add(item, "720", subtitle="tr", sponsors=True)
        self.assertEqual(self.steps(last()), ["SponsorBlock", "FFmpegEmbedSubtitle", "ModifyChapters", "FFmpegMetadata"])
        first, *_, cut, _ = self.engine._job_options(last(), ROOT / "is")["postprocessors"]
        self.assertEqual(first, {"key": "SponsorBlock", "categories": ["sponsor"], "when": "after_filter"})
        self.assertEqual(cut, {"key": "ModifyChapters", "remove_sponsor_segments": ["sponsor"]})
        self.engine.update_settings({"sponsors": True})
        self.engine.add(item, "mp3-320")
        self.assertEqual(self.steps(last()), ["SponsorBlock", "FFmpegExtractAudio", "ModifyChapters", "FFmpegThumbnailsConvertor", "FFmpegMetadata", "EmbedThumbnail"])
        self.engine.add(item, "720", start=5)
        self.assertNotIn("SponsorBlock", self.steps(last()))
        self.engine.add(item, "720", sponsors=False)
        self.assertNotIn("ModifyChapters", self.steps(last()))
        self.assertIn("Sponsor bölümleri", engine.explain(engine.DownloadError("SponsorBlock: connection timed out")))

    def test_sponsors_need_probe_and_the_owner(self):
        self.asleep()
        self.assertFalse(self.engine.settings["sponsors"])
        self.engine.ffmpeg, self.engine.probe = "ffmpeg", False
        item = [{"url": "https://example.com/a.mp4"}]
        for run in (lambda: self.engine.update_settings({"sponsors": True}), lambda: self.engine.add(item, "720", sponsors=True),
                    lambda: self.engine.save_preset({"name": "x", "choice": "720", "sponsors": True})):
            with self.assertRaisesRegex(engine.UserError, "ffprobe"):
                run()
        self.engine.probe = True
        with mock.patch.object(engine, "is_private", return_value=False):
            with self.assertRaises(engine.UserError):  # telefon, sahibinin açmadığı bir hizmete bağlatamaz
                self.engine.add(item, "720", sponsors=True, public_only=True)
            self.engine.save_preset({"name": "x", "choice": "720", "sponsors": True})
            self.assertEqual(self.engine.add(item, "720", sponsors=True, public_only=True)["added"], 1)
        folder = ROOT / "arac"
        folder.mkdir(exist_ok=True)
        for name in ("libffmpeg.so", "libffprobe.so"):
            self.assertFalse(engine.has_probe(str(folder / "libffmpeg.so")))
            (folder / name).write_bytes(b"")
        self.assertTrue(engine.has_probe(str(folder / "libffmpeg.so")))
        self.assertFalse(engine.has_probe(None))

    def apart(self):
        """FFmpeg ile ffprobe'un ayrı klasörlerde kurulu olduğu bir bilgisayar."""
        tools = {name: shutil.which(name) for name in ("ffmpeg", "ffprobe")}
        folders = {name: ROOT / f"ayri-{name}" for name in tools}
        for name, folder in folders.items():
            folder.mkdir(parents=True, exist_ok=True)
            (folder / name).unlink(missing_ok=True)
            (folder / name).symlink_to(tools[name])
        path = mock.patch.dict(os.environ, PATH=os.pathsep.join(map(str, folders.values())))
        path.start()
        self.addCleanup(path.stop)
        return folders

    @unittest.skipUnless(os.name == "posix" and shutil.which("ffmpeg") and shutil.which("ffprobe"), "FFmpeg veya ffprobe yok")
    def test_probe_is_found_in_another_folder(self):
        folders = self.apart()
        ffmpeg = str(folders["ffmpeg"] / "ffmpeg")
        one = engine.Engine()
        self.assertEqual((one.ffmpeg, one.probe), (ffmpeg, True))
        self.assertNotIn("ffmpeg_location", one._base_options())
        with mock.patch.object(engine, "IS_ANDROID", True):  # Android'de yer hep söylenir
            self.assertFalse(engine.in_different_folders(ffmpeg))
            self.assertEqual(one._base_options()["ffmpeg_location"], ffmpeg)
        one.ffmpeg = str(ROOT / "baska" / "ffmpeg")  # yolda bulunan FFmpeg bizimki değilse tahmin edilmez
        self.assertEqual(one._base_options()["ffmpeg_location"], one.ffmpeg)
        (folders["ffmpeg"] / "ffprobe").symlink_to(folders["ffprobe"] / "ffprobe")  # yan yanaysa eskisi gibi
        self.addCleanup((folders["ffmpeg"] / "ffprobe").unlink)
        one = engine.Engine()
        self.assertEqual((one.probe, one._base_options()["ffmpeg_location"]), (True, ffmpeg))
        (folders["ffprobe"] / "ffprobe").unlink()
        self.assertFalse(engine.in_different_folders(ffmpeg))

    @unittest.skipUnless(os.name == "posix" and shutil.which("ffmpeg") and shutil.which("ffprobe"), "FFmpeg veya ffprobe yok")
    def test_sponsors_are_cut_with_tools_in_different_folders(self):
        """Gerçek yt-dlp ve FFmpeg ile: 9 saniyelik videodan 3 saniyelik bölüm kesilir."""
        self.apart()
        source = ROOT / "sponsorlu.mp4"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=d=9:s=320x180", "-f", "lavfi", "-i", "sine=d=9", "-g", "25", "-shortest", str(source)], check=True)
        Site.data = source.read_bytes()
        one = self.engine = engine.Engine()

        def video(_, url):
            return {"id": "abcdefghijk", "title": "Deneme", "duration": 9, "extractor": "youtube", "extractor_key": "Youtube",
                    "formats": [{"format_id": "18", "url": self.base + "a.mp4", "ext": "mp4", "vcodec": "avc1", "acodec": "mp4a.40.2", "width": 320, "height": 180}]}
        segment = {"segment": [3.0, 6.0], "category": "sponsor", "actionType": "skip", "videoDuration": 9.0, "UUID": "x", "videoID": "abcdefghijk"}
        with mock.patch("yt_dlp.extractor.generic.GenericIE._real_extract", video), \
                mock.patch("yt_dlp.postprocessor.sponsorblock.SponsorBlockPP._get_sponsor_segments", lambda *_: [segment]):
            one.add([{"url": self.base + "izle", "title": "Deneme"}], "best", sponsors=True)
            job = self.wait("done", "error")
        self.assertEqual((job["status"], job["error"]), ("done", None))
        self.assertAlmostEqual(engine.studio.probe("ffmpeg", Path(job["path"]))["duration"], 6, delta=.5)

    @unittest.skipUnless(shutil.which("ffmpeg"), "FFmpeg yok")
    def test_joining_works_but_lists_stay_closed(self):
        """yt-dlp'nin kesme adımındaki komut: birleştirme dosyası açılır, internet listesi yine açılmaz."""
        folder = ROOT / "kes"
        folder.mkdir(exist_ok=True)
        source = folder / "a.mp4"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=d=9:s=320x180", "-g", "25", str(source)], check=True)
        (folder / "l.m3u8").write_text(f"#EXTM3U\n#EXT-X-TARGETDURATION:9\n#EXTINF:9,\n{source}\n#EXT-X-ENDLIST\n")

        def join(name):
            (folder / "x.concat").write_text(f"ffconcat version 1.0\nfile 'file:{folder / name}'\noutpoint 3\nfile 'file:{folder / name}'\ninpoint 6\n")
            return subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", *engine.studio.SAFE_JOIN, "-i", str(folder / "x.concat"),
                                   "-c", "copy", str(folder / "b.mp4")], capture_output=True).returncode
        self.assertEqual(join("a.mp4"), 0)
        self.assertAlmostEqual(engine.studio.probe("ffmpeg", folder / "b.mp4")["duration"], 6, delta=.3)
        self.assertNotEqual(join("l.m3u8"), 0)

    # ---------- kalıcı yazıların dili ----------
    def test_words_in_file_names_follow_the_interface(self):
        self.asleep()
        self.engine.ffmpeg = "ffmpeg"
        item = [{"url": self.base + "a.mp4"}]
        name = lambda job: self.engine._job_options(job, ROOT / "is")["outtmpl"]["default"]  # noqa: E731
        last = lambda: list(self.engine.jobs.values())[-1]  # noqa: E731
        self.engine.add(item, "m4a", language="en")
        self.assertIn(" (audio) ", name(last()))
        self.assertEqual(last()["title"], "Untitled")
        self.engine.add(item, "720", start=5, language="en")
        self.assertIn(", 5-end s) ", name(last()))
        self.engine.add(item, "720", start=5, end=9, language="xx")
        self.assertIn(", 5-9 sn) ", name(last()))
        self.engine.add([{"url": self.base + "b.mp4"}], "m4a")
        old = last()
        self.assertEqual((old["title"], old.pop("language")), ("Adsız", "tr"))
        self.assertIn(" (ses) ", name(old))  # dili yazmayan eski kayıt
        done = ROOT / "eski.m4a"
        done.write_bytes(b"x")
        old.update(status="done", path=str(done))
        self.engine.add([{"url": self.base + "b.mp4"}], "m4a", force=True, language="en")
        self.assertIn(" (ses) ", name(last()))  # yeniden inen dosyanın adı değişmez

    @unittest.skipUnless(shutil.which("ffmpeg"), "FFmpeg yok")
    def test_status_video_is_named_in_the_interface_language(self):
        source = ROOT / "indirilen" / "klip.mp4"
        source.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=d=2:s=160x90", str(source)], check=True)
        self.add()
        first = self.wait("done")
        first["path"] = str(source)
        for language, wanted in (("en", "klip - Status.mp4"), ("tr", "klip - Durum.mp4")):
            self.engine.make(first["id"], "status", 0, 30, language)
            self.assertEqual(Path(self.wait("done", "error")["path"]).name, wanted)

    def test_missing_titles_follow_the_interface(self):
        entries = [{"_type": "url", "url": self.base + "1.mp4"}, {"_type": "url", "url": self.base + "2.mp4", "title": "Adsız"}]
        for language, wanted in (("tr", ["Liste", "1. öğe", "Adsız"]), ("en", ["Playlist", "Item 1", "Adsız"])):
            found = self.engine._describe_list(self.base, {"entries": entries}, language)
            self.assertEqual([found["title"], *(item["title"] for item in found["items"])], wanted)
        self.assertEqual(self.engine._describe_single(self.base, {}, False, "en")["title"], "Untitled")
        asked = []

        def fake(*args, language=None, **_):
            asked.append(language)
            return self.engine._describe_list(self.base, {"entries": entries[:len(asked)]}, language)
        self.asleep()
        with mock.patch.object(self.engine, "analyze", fake):
            self.engine.follow(self.base + "liste", "best", language="en")
            follow, = self.engine.follows.values()
            self.engine.check_follow(follow["id"])
            del follow["language"]  # eski kayıt
            self.engine.check_follow(follow["id"])
        self.assertEqual((follow["title"], asked), ("Playlist", ["en", "en", None]))
        job, = self.engine.jobs.values()
        self.assertEqual((job["group"], job["language"]), ("Playlist", "en"))

    # ---------- özel indirme ----------
    def test_private_download_leaves_no_entry(self):
        go = threading.Event()

        def fake(job, options, check):
            go.wait(10)
            return self.INFO | {"requested_downloads": [{"filepath": str(self.ready(job))}]}

        self.engine.update_settings({"names": "date-title", "folders": "site"})
        with mock.patch.object(self.engine, "_download", fake), mock.patch.object(self.engine, "_save_twice", wraps=self.engine._save_twice) as saved:
            self.add("gizli-ad.mp4", private=True)
            job = next(iter(self.engine.jobs.values()))
            self.assertEqual(self.engine.summary()["title"], "MediaShizu")
            self.assertIn("gizli-ad", self.engine.state_file.read_text())  # yarım kalırsa sürebilmeli
            go.set()
            self.later(lambda: saved.called and not self.engine.jobs)
            time.sleep(.2)
        self.assertEqual(Path(job["path"]), ROOT / "indirilen/example.com/2026-03-15 - Başlık (1080p) [abc].mp4")
        self.assertEqual(Path(job["path"]).read_text(), job["id"])
        self.assertFalse((engine.DATA_DIR / "temp" / job["id"]).exists())
        for file in (self.engine.state_file, self.engine.backup_file):  # yedekte de adı kalmaz
            self.assertNotIn("gizli-ad", file.read_text())
        self.assertEqual((self.engine.snapshot()["jobs"], self.engine.snapshot()["private_done"]), ([], 1))
        self.assertEqual(list(self.engine.summary()["finished"].values()), [["done", ""]])

    def test_failed_private_download_stays_out_of_the_report(self):
        error = io.StringIO()
        with mock.patch.object(engine.sys, "stderr", error):
            self.add("yok-gizli.mp4", private=True)
            job = self.wait("error")
            self.later(lambda: "error" in self.engine.state_file.read_text())
        self.assertNotIn("gizli", error.getvalue())
        self.assertEqual(self.engine.diagnostics()["errors"], [])
        self.assertEqual(list(self.engine.summary()["finished"].values()), [["error", ""]])
        self.engine.remove(job["id"])
        for file in (self.engine.state_file, self.engine.backup_file):
            self.assertNotIn("gizli", file.read_text())

    def test_private_download_does_not_touch_the_listed_one(self):
        self.asleep()
        self.add("1.mp4")
        listed = next(iter(self.engine.jobs.values()))
        path = self.place(listed)
        self.engine.favorite(listed["id"], True)
        self.assertEqual(self.add("1.mp4", private=True)["added"], 1)
        self.assertEqual(self.place(list(self.engine.jobs.values())[-1]), path)
        self.assertTrue(self.engine.jobs[listed["id"]]["fav"])
        with self.assertRaises(engine.UserError):
            self.add("2.mp4", private=True, public_only=True)

    # ---------- dosya adları ----------
    INFO = {"uploader": "Örnek / Kanal: \"1\"", "upload_date": "20260315", "webpage_url": "https://www.example.com:8080/izle?v=1"}

    def ready(self, job, name="Başlık (1080p) [abc].mp4"):
        path = engine.DATA_DIR / "temp" / job["id"] / "bitti" / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(job["id"].encode())
        return path

    def place(self, job, info=None, **kwargs):
        self.engine._home(job).mkdir(parents=True, exist_ok=True)
        job.update(status="done", path=self.engine._place(job, self.ready(job, **kwargs), self.INFO if info is None else info))
        job.pop("placing", None)
        return Path(job["path"]).relative_to(ROOT / "indirilen").as_posix()

    def test_file_names_follow_the_setting(self):
        self.asleep()
        wanted = {("title", ""): "Başlık (1080p) [abc].mp4", ("date-title", "site"): "example.com/2026-03-15 - Başlık (1080p) [abc].mp4"}
        for (names, folders), path in wanted.items():
            self.engine.update_settings({"names": names, "folders": folders})
            self.add(f"{names}.mp4")
            self.assertEqual(self.place(list(self.engine.jobs.values())[-1]), path)
        self.engine.update_settings({"names": "uploader-title", "folders": "uploader"})
        self.add("u.mp4")
        path = self.place(list(self.engine.jobs.values())[-1])
        self.assertRegex(path, r'^Örnek [^/:"]+ Kanal[^/:"]+/Örnek [^/:"]+ - Başlık \(1080p\) \[abc\]\.mp4$')
        self.add("bos.mp4")  # site bilgi vermediyse yalnızca başlık
        self.assertEqual(self.place(list(self.engine.jobs.values())[-1], {}), "Başlık (1080p) [abc] (2).mp4")
        self.add("liste.mp4", group="Yaz")  # listenin kendi klasörü önce gelir
        self.assertRegex(self.place(list(self.engine.jobs.values())[-1]), "^Yaz/Örnek")
        for bad in ({"names": "%(id)s"}, {"names": None}, {"folders": "../x"}, {"folders": ["site"]}):
            with self.assertRaises(engine.UserError):
                self.engine.update_settings(bad)
        self.engine._save()
        state = json.loads(self.engine.state_file.read_text())
        self.assertEqual(engine.Engine().settings["names"], "uploader-title")
        state["settings"].update(names="../../x", folders="{}")
        self.engine.state_file.write_text(json.dumps(state))
        self.assertEqual([engine.Engine().settings[k] for k in ("names", "folders")], ["title", ""])

    def test_odd_names_stay_in_the_folder(self):
        for text in ("..", "../../kacis", "/etc/passwd", "C:\\Windows", "a\x00b\nc", ". . .", "CON", "nul.txt", "🎵" * 90, "x" * 500, "\ud800", "", None, 5):
            name = engine.safe_name(text, 46)
            self.assertNotRegex(name, r'[/\\:*?"<>|\x00-\x1f]|^\.|[. ]$|^(CON|nul)\b', repr(text))
            self.assertLessEqual(len(name.encode()), 47)
            lead = engine.lead_of({"uploader": text}, "uploader-title")
            self.assertLessEqual(len(lead.encode()), engine.MAX_LEAD)
            for folders in engine.FOLDERS:
                self.assertNotIn("/", engine.subfolder_of({"uploader": text, "webpage_url": text}, folders, "http://[bozuk"))
        self.assertEqual(engine.subfolder_of({}, "site", "https://ad:parola@m.example.com/x"), "example.com")

    def test_name_setting_does_not_disturb_waiting_downloads(self):
        self.asleep()
        self.add("1.mp4")
        job = next(iter(self.engine.jobs.values()))
        before = self.engine._job_options(job, ROOT / "is")["outtmpl"]
        self.assertIn("%(title).150B", before["default"])
        self.engine.update_settings({"names": "uploader-title", "folders": "site"})
        self.assertEqual(self.engine._job_options(job, ROOT / "is")["outtmpl"], before)
        self.assertEqual(self.place(job), "Başlık (1080p) [abc].mp4")
        Path(job["path"]).unlink()
        for key in ("names", "folders"):  # eski sürümün kaydı
            del job[key]
        self.assertEqual(self.engine._job_options(job, ROOT / "is")["outtmpl"], before)
        self.assertEqual(self.place(job), "Başlık (1080p) [abc].mp4")
        self.add("2.mp4")
        self.assertIn("%(title).100B", self.engine._job_options(list(self.engine.jobs.values())[-1], ROOT / "is")["outtmpl"]["default"])

    def test_named_files_are_replaced_and_numbered(self):
        self.asleep()
        self.engine.update_settings({"names": "uploader-title", "folders": "site"})
        self.add("1.mp4")
        first = next(iter(self.engine.jobs.values()))
        path = self.place(first)
        self.assertEqual(self.add("1.mp4")["repeated"], 1)
        self.add("2.mp4")  # aynı adlı başka içerik
        self.assertIn(" (2).mp4", self.place(list(self.engine.jobs.values())[-1]))
        self.add("1.mp4", force=True)
        again = list(self.engine.jobs.values())[-1]
        self.assertEqual(self.place(again), path)
        self.assertEqual(Path(again["path"]).read_text(), again["id"])
        self.engine.settings["folders"] = "uploader"
        self.add("3.mp4")
        (ROOT / "indirilen" / engine.safe_name(self.INFO["uploader"])).write_text("dosya")  # klasör açılamıyor
        self.assertNotIn("/", self.place(list(self.engine.jobs.values())[-1]))
        self.assertFalse(list((ROOT / "indirilen").rglob("*.part")))
        self.add("4.mp4")  # taşınamazsa hazır dosya adıyla durur, "Yeniden dene" baştan indirmez
        job = list(self.engine.jobs.values())[-1]
        with mock.patch.object(engine.shutil, "move", side_effect=OSError(28, "No space left on device")), self.assertRaises(OSError):
            self.place(job)
        self.assertTrue((engine.DATA_DIR / "temp" / job["id"] / "bitti" / "Başlık (1080p) [abc].mp4").exists())

    def test_example_shows_every_choice(self):
        shown = self.engine.snapshot()["examples"]
        self.assertEqual((set(shown["names"]), set(shown["folders"])), (set(engine.NAMES), set(engine.FOLDERS)))
        self.assertEqual(shown["names"]["uploader-title"], "{uploader} - {title} (1080p) [abc123].mp4")
        self.assertEqual(shown["folders"], {"": "", "site": "example.com", "uploader": "{uploader}"})

    def test_followed_list_keeps_its_choices(self):
        self.asleep()
        entries = ["1.mp4"]
        fake = lambda *args, **_: {"kind": "list", "title": "K", "items": [{"url": self.base + n, "item": None, "title": n, "thumb": ""} for n in entries]}  # noqa: E731
        with mock.patch.object(self.engine, "analyze", fake), mock.patch.object(self.engine, "ffmpeg", "ffmpeg"):
            self.engine.follow(self.base + "liste", "720", "tr", False)
            entries.append("2.mp4")
            self.engine.check_follow(next(iter(self.engine.follows)))
        job, = self.engine.jobs.values()
        self.assertEqual((job["choice"], job["subtitle"], job["tags"]), ("720", "tr", False))

    def test_hours_window(self):
        for hours, clock, waits in (("01:00-07:00", "03:00", ""), ("01:00-07:00", "07:00", "hours"),
                                    ("23:00-06:00", "23:30", ""), ("23:00-06:00", "05:59", ""), ("23:00-06:00", "12:00", "hours")):
            self.engine.settings["hours"] = hours
            with mock.patch.object(engine.time, "strftime", return_value=clock):
                self.assertEqual(self.engine._must_wait(), waits, (hours, clock))
        for bad in ("25:00-01:00", "01:00-01:00", "x"):
            with self.assertRaises(engine.UserError):
                self.engine.update_settings({"hours": bad})

    def test_first_skips_queue_and_hours(self):
        self.engine.settings.update(hours="01:00-02:00", parallel=1)
        with mock.patch.object(engine.time, "strftime", return_value="12:00"):
            for name in ("1.mp4", "2.mp4"):
                self.add(name)
            first, second = self.engine.jobs.values()
            time.sleep(.3)
            self.assertEqual((first["status"], second["status"]), ("queued", "queued"))
            self.engine.first(second["id"])
            self.assertComplete(self.wait("done"))
            self.assertEqual(first["status"], "queued")

    def test_speed_limit(self):
        self.engine.settings["limit"] = 5
        started = time.time()
        self.add()
        self.assertComplete(self.wait("done"))
        self.assertGreater(time.time() - started, 3)

    def test_report_hides_titles_and_paths(self):
        self.add("yok.mp4")
        job = self.wait("error")
        job.update(title="Gizli Başlık", detail=f"ERROR: unable to open {ROOT}/indirilen/Gizli Başlık [abc].mp4: hata")
        self.assertNotRegex(str(self.engine.diagnostics()["errors"]), "Gizli|abc|" + re.escape(ROOT.name))

    def test_report_hides_links(self):
        self.add("yok.mp4")
        self.wait("error")
        report = json.dumps(self.engine.diagnostics(), ensure_ascii=False)
        self.assertIn("404", report)
        self.assertNotIn("yok", report.split("errors")[1])


if __name__ == "__main__":
    unittest.main()
