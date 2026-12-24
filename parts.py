# Copyright (C) 2026 shizukaprotect
# SPDX-License-Identifier: GPL-3.0-only
"""Tek dosyayı birden çok bağlantıyla indirir.

Birçok sunucu hızı bağlantı başına sınırlar. Dosya parçalara bölünür, her bağlantı sıradaki parçayı alır.
Sunucu parçalı indirmeyi desteklemiyorsa veya reddederse yt-dlp'nin tek bağlantılı indiricisine dönülür.
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import threading
import time
from collections import deque

from yt_dlp import downloader
from yt_dlp.downloader import external
from yt_dlp.downloader.http import HttpFD
from yt_dlp.networking import Request
from yt_dlp.networking.exceptions import HTTPError, TransportError
from yt_dlp.utils.networking import HTTPHeaderDict

CHUNK = 4 * 1024 * 1024
BLOCK = 64 * 1024
MIN_SIZE = 2 * CHUNK
TRIES = 5
PAGE = "web page instead of media"


class NotSplittable(Exception):
    """Sunucu bu dosyayı parçalı vermiyor."""


class Crowded(Exception):
    """Sunucu aynı anda bu kadar bağlantı istemiyor; inen bölüm geçerli."""


def tag_of(response) -> str:
    return response.headers.get("ETag") or response.headers.get("Last-Modified") or ""


def is_page(path: str) -> bool:
    with open(path, "rb") as file:
        return file.read(512).lstrip(b"\xef\xbb\xbf \t\r\n").lower().startswith((b"<!doctype html", b"<html"))


class PartsFD(HttpFD):
    def real_download(self, filename, info_dict):
        connections = self.params.get("mediashizu_connections") or 1
        headers = info_dict.get("http_headers") or {}
        part = self.temp_name(filename)
        single = (
            connections < 2 or filename == "-" or info_dict.get("request_data")
            or any(name.lower() == "range" for name in headers)
            # Tek bağlantıyla başlamış yarım dosya aynı yolla sürer.
            or (os.path.exists(part) and not os.path.exists(part + ".shizu"))
        )
        if not single:
            try:
                try:
                    return self._split(filename, part, info_dict, connections)
                except Crowded:
                    time.sleep(1)
                    return self._split(filename, part, info_dict, 1)
            except NotSplittable:
                for leftover in (part, part + ".shizu"):
                    self.try_remove(leftover)
                time.sleep(.5)  # sunucu az önceki bağlantıları kapatabilsin
        done = super().real_download(filename, info_dict)
        # Süresi dolan bağlantılar hata yerine giriş sayfası verebilir; sayfa video diye saklanmaz.
        if done and os.path.isfile(filename) and is_page(filename):
            self.try_remove(filename)
            raise TransportError(PAGE)
        return done

    def _open(self, info_dict, first, last):
        headers = HTTPHeaderDict({"Accept-Encoding": "identity"}, info_dict.get("http_headers"), {"Range": f"bytes={first}-{last}"})
        extensions = {}
        target = self._get_impersonate_target(info_dict)
        if target is not None:
            extensions["impersonate"] = target
        response = self.ydl.urlopen(Request(info_dict["url"], headers=headers, extensions=extensions))
        span = re.fullmatch(r"bytes (\d+)-(\d+)/(\d+)", response.headers.get("Content-Range") or "")
        if response.status != 206 or not span or int(span[1]) != first:
            page = (response.headers.get("Content-Type") or "").startswith("text/html")
            response.close()
            raise TransportError(PAGE) if page else NotSplittable
        return response, int(span[3])

    def _split(self, filename, part, info_dict, connections):
        try:
            response, total = self._open(info_dict, 0, 0)
        except (HTTPError, TransportError) as error:
            if os.path.exists(part) and not (isinstance(error, HTTPError) and error.status == 416):
                raise  # geçici bir hata inen bölümü sildirmesin
            raise NotSplittable from None
        tag = tag_of(response)
        response.close()
        if total < MIN_SIZE:
            raise NotSplittable

        count = -(-total // CHUNK)
        done = self._read_progress(part, total, tag, count)
        if done is None:
            done = [0] * count
            # Önce ilerleme yazılır: tek başına kalan boş dosya, inmiş sayılırdı.
            self._write_progress(part, total, tag, done)
            with open(part, "wb") as file:
                file.truncate(total)
        size = lambda index: min(CHUNK, total - index * CHUNK)  # noqa: E731
        waiting = deque(index for index in range(count) if done[index] < size(index))
        lock, stop = threading.Lock(), threading.Event()
        failures: list[BaseException] = []
        started = time.monotonic()
        resumed = sum(done)
        limit = self.params.get("ratelimit")
        self.report_destination(filename)

        def fetch(index, file):
            attempt = 0
            while True:
                start, before = index * CHUNK, done[index]
                try:
                    response, now_total = self._open(info_dict, start + done[index], start + size(index) - 1)
                    with response:
                        if (now_total, tag_of(response)) != (total, tag):
                            raise NotSplittable  # dosya inerken değişmiş, parçalar karışmasın
                        file.seek(start + done[index])
                        while done[index] < size(index) and not stop.is_set():
                            block = response.read(min(BLOCK, size(index) - done[index]))
                            if not block:
                                raise TransportError("connection closed early")
                            if stop.is_set():
                                return
                            file.write(block)
                            with lock:
                                done[index] += len(block)
                                ahead = (sum(done) - resumed) / limit - (time.monotonic() - started) if limit else 0
                            if ahead > 0:
                                stop.wait(min(ahead, 5))
                    return
                except (HTTPError, TransportError) as error:
                    if stop.is_set():
                        return
                    if isinstance(error, HTTPError) and error.status in (403, 404, 410, 416, 429) and (error.status != 429 or connections > 1):
                        raise
                    attempt = 1 if done[index] > before else attempt + 1
                    if attempt == TRIES:
                        raise
                    stop.wait(attempt * 2 - 1)

        def work():
            try:
                with open(part, "r+b", buffering=0) as file:
                    while not stop.is_set():
                        with lock:
                            if not waiting:
                                return
                            index = waiting.popleft()
                        fetch(index, file)
            except BaseException as error:  # ana iş parçacığında bildirilir
                failures.append(error)
                stop.set()

        workers = [threading.Thread(target=work, daemon=True) for _ in range(min(connections, len(waiting)))]
        for worker in workers:
            worker.start()
        samples = deque([(started, resumed)])
        saved = started
        try:
            while any(worker.is_alive() for worker in workers):
                stop.wait(.3) if not stop.is_set() else time.sleep(.05)
                now, got = time.monotonic(), sum(done)
                samples.append((now, got))
                while now - samples[0][0] > 6:
                    samples.popleft()
                span = now - samples[0][0]
                speed = (got - samples[0][1]) / span if span > .5 else None
                self._hook_progress({
                    "status": "downloading", "filename": filename, "tmpfilename": part,
                    "downloaded_bytes": got, "total_bytes": total, "speed": speed,
                    "eta": int((total - got) / speed) if speed else None, "elapsed": now - started,
                }, info_dict)
                if now - saved > 2:
                    self._write_progress(part, total, tag, done)
                    saved = now
        finally:
            stop.set()
            until = time.monotonic() + 5  # çok yavaş sunucuda bekleyen bağlantı duraklatmayı geciktirmesin
            for worker in workers:
                worker.join(max(0, until - time.monotonic()))
            self._write_progress(part, total, tag, done)

        if failures:
            error = failures[0]
            status = error.status if isinstance(error, HTTPError) else None
            # Sunucu çoklu bağlantıyı istemiyorsa tek bağlantıyla sürer; hiç parça alınamadıysa baştan denenir.
            if status == 416 or (status in (403, 429) and not sum(done)):
                raise NotSplittable
            if status in (403, 429) and connections > 1:
                raise Crowded
            raise error
        if sum(done) != total:
            raise TransportError("connection closed early")
        self.try_remove(part + ".shizu")
        self.try_rename(part, filename)
        self._hook_progress({
            "status": "finished", "filename": filename, "downloaded_bytes": total, "total_bytes": total,
            "elapsed": time.monotonic() - started,
        }, info_dict)
        return True

    @staticmethod
    def _read_progress(part, total, tag, count):
        try:
            with open(part + ".shizu", encoding="utf-8") as file:
                saved = json.load(file)
            if (saved["total"], saved["tag"], saved["chunk"]) == (total, tag, CHUNK) and os.path.getsize(part) == total:
                done = [int(value) for value in saved["done"]]
                if len(done) == count and all(0 <= value <= CHUNK for value in done):
                    return done
        except (OSError, ValueError, KeyError, TypeError):
            pass
        return None

    @staticmethod
    def _write_progress(part, total, tag, done):
        temp = part + ".shizu.tmp"
        with open(temp, "w", encoding="utf-8") as file:
            json.dump({"total": total, "tag": tag, "chunk": CHUNK, "done": list(done)}, file)
        os.replace(temp, part + ".shizu")


watching = threading.local()  # bu iş parçacığındaki indirmenin durdurma denetimi


class StoppablePopen(external.Popen):
    """Kesiti FFmpeg indirir ve ilerleme bildirmez; duraklatma beklerken denetlenir."""

    def wait(self, timeout=None):
        while timeout is None and (check := getattr(watching, "check", None)):
            try:
                return super().wait(.5)
            except subprocess.TimeoutExpired:
                try:
                    check()
                except BaseException:
                    watching.check = None
                    raise
        return super().wait(timeout)


def install() -> None:
    external.Popen = StoppablePopen
    for protocol in ("http", "https"):
        downloader.PROTOCOL_MAP[protocol] = PartsFD
