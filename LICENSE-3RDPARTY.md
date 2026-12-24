# Third-party components · Üçüncü taraf parçalar

MediaShizu's own code is GPL-3.0, see [`LICENSE`](LICENSE). · MediaShizu'nun kendi kodu GPL-3.0 lisanslıdır.

This list covers the main parts MediaShizu contains or downloads. It is a summary, the licence of each
project is what applies. · Bu liste özet niteliğindedir, her projenin kendi lisansı geçerlidir.

## In this repository · Bu depoda

| Component | Licence | Where |
|---|---|---|
| DM Sans font | SIL Open Font License 1.1, © 2014 The DM Sans Project Authors | `web/dmsans.woff`, full text in `web/OFL-DMSans.txt` |
| Shizu mascot | © 2026 shizukaprotect, all rights reserved | `web/`, `docs/`, `android/app/src/main/res/`, `mediashizu.ico`, see `web/LISANS-maskot.txt` |
| Gradle Wrapper | Apache-2.0 | `android/gradle/wrapper/` |

## Inside the APK · APK'nın içinde

| Component | Licence |
|---|---|
| [youtubedl-android](https://github.com/yausername/youtubedl-android) 0.18.1 | GPL-3.0 |
| [FFmpeg](https://ffmpeg.org/legal.html), as packaged by youtubedl-android | GPL-3.0-or-later (this build) |
| [yt-dlp](https://github.com/yt-dlp/yt-dlp) | Unlicense |
| [CPython](https://docs.python.org/3/license.html) 3.12 | PSF-2.0 |
| [Mutagen](https://github.com/quodlibet/mutagen) | GPL-2.0-or-later |
| [PyCryptodome](https://github.com/Legrandin/pycryptodome) | BSD-2-Clause and public domain |
| [QuickJS](https://bellard.org/quickjs/) | MIT |
| AndroidX, Kotlin, Jackson, Apache Commons | Apache-2.0 |

Python and FFmpeg also bring libraries under their own licences, among them OpenSSL, SQLite, zlib, ncurses,
libass, libbluray, GnuTLS, GMP, FFTW, Rubber Band and SVT-AV1.

Because of the GPL-3.0 parts, sharing the APK means following the GPL-3.0 terms. · GPL-3.0 parçalar yüzünden
APK'yı paylaşan, GPL-3.0 koşullarına uymalıdır.

## Source code · Kaynak kod

MediaShizu: this repository, at the tag of the release. The Python, FFmpeg and QuickJS binaries come unchanged
from the published package `io.github.junkfood02.youtubedl-android` 0.18.1; its project page links the source and
the build steps. If you cannot find a source you are entitled to, open an issue.

MediaShizu'nun kaynağı bu depoda, sürümün etiketindedir. Python, FFmpeg ve QuickJS dosyaları yayımlanmış
`io.github.junkfood02.youtubedl-android` 0.18.1 paketinden değiştirilmeden alınır. Aradığın kaynağı bulamazsan issue aç.

## Downloaded on first start on a computer · Bilgisayarda ilk açılışta inenler

These are not in this repository, `pip` fetches them: yt-dlp (Unlicense) with its optional packages,
[imageio-ffmpeg](https://github.com/imageio/imageio-ffmpeg) (BSD-2-Clause, brings an FFmpeg binary) and
[Deno](https://github.com/denoland/deno) (MIT).
