<div align="center">

<img src="docs/assets/readme/hero.jpg" width="100%" alt="MediaShizu: a video and audio downloader that runs on your own device">

**English** · [Türkçe](README.tr.md)

**Android · Windows · macOS · Linux**  ·  **Python 3.10+**  ·  **yt-dlp + FFmpeg**  ·  **No middle server**  ·  **GPL-3.0**

[Screens](#screens) · [Highlights](#highlights) · [Studio](#studio) · [Install](#install) · [Responsible use](#responsible-use) · [Privacy](#privacy) · [Development](#development) · [Releases](https://github.com/shizukaprotect/mediashizu/releases)

</div>

MediaShizu downloads video and audio **on your own phone or computer**. Paste a link, or share it from
another Android app, and the file goes straight from the site to your device. While it works, a 3D seal named
**Shizu** swims across the sea with your progress and dives in when everything is done.

> **Use it responsibly.** Download only content you have the right to, and follow each site's terms. MediaShizu
> does not bypass DRM and is not affiliated with any site. [More](#responsible-use)

<img src="docs/assets/readme/shizu.gif" width="100%" alt="Shizu swims while the percentage grows, then dives into the water">

> **Good to know.** The download engine has automated tests, but the Android app has not been tested
> systematically on different phones. The interface is in English and Turkish.

<a id="screens"></a>

<img src="docs/assets/readme/h-01.png" width="100%" alt="01 Screens">

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/assets/readme/app-home.png" alt="Download screen, Shizu swims at 54 percent"><br><b>Download</b><br><sub>Paste, one tap</sub></td>
    <td align="center" width="33%"><img src="docs/assets/readme/app-list.png" alt="List of finished downloads"><br><b>List</b><br><sub>Play, share, convert</sub></td>
    <td align="center" width="33%"><img src="docs/assets/readme/app-player.png" alt="Player, Shizu swims while music plays"><br><b>Listen</b><br><sub>Speed, order, favourites</sub></td>
  </tr>
  <tr>
    <td align="center" width="33%"><img src="docs/assets/readme/app-studio.png" alt="Studio with three conversions"><br><b>Studio</b><br><sub>Made on your device</sub></td>
    <td align="center" width="33%"><img src="docs/assets/readme/app-settings.png" alt="Settings screen"><br><b>Settings</b><br><sub>Grouped and plain</sub></td>
    <td align="center" width="33%"><img src="docs/assets/readme/app-light.png" alt="Download screen in the light theme"><br><b>Light theme</b><br><sub>Dark, light or system</sub></td>
  </tr>
</table>

<img src="docs/assets/readme/app-desktop.png" width="100%" alt="Desktop window with two downloads running">

<sub>Real interface with sample content.</sub>

<a id="highlights"></a>

<img src="docs/assets/readme/h-02.png" width="100%" alt="02 Highlights">

<img src="docs/assets/readme/highlights.jpg" width="100%" alt="Paste and go. 16 connections. Picks up again. Convert in the studio.">

**Downloading**

- **One tap.** Turn on *One-tap download* once. After that a pasted or shared link starts at once, in the last quality you picked. Playlists are shown first so you can choose.
- **Quality you choose,** up to the best the site offers, or only the sound as MP3 (320 / 192 kbps) or M4A, with title and cover art.
- **Up to 16 connections per file** when the server allows it, 8 by default. It cannot go faster than your internet.
- **Continues where it stopped** after a pause, a dropped connection or a closed app, if the server allows it.
- **Download later.** Pick a start time, for example 02:00 at night. You can close the window meanwhile; if the device was off or asleep, the download starts when MediaShizu runs again. On Android 12 and later the system may start it a little late.
- **Playlists, clips and subtitles.** Choose items from a list, download only a part, or embed subtitles.
- **Presets.** Save quality, subtitles and tags under a name and pick them with one tap. A preset can also carry a few yt-dlp options, such as `--limit-rate 2M --embed-chapters`. Only options from a short list are accepted, none that run commands or pick files.
- **Exact format.** For a single video, choose picture and sound separately by resolution, codec and estimated size.
- **Private download.** The finished item is not kept in the list or the report. The file stays.
- **Your computer from your phone.** A phone on the same Wi-Fi can use MediaShizu on the computer with a code.

**Listening**

- **Favourites, shuffle, repeat and speed.** Long recordings open where you left off.

**Shizu**

- **Shows your progress.** Swims while a download runs and dives in when it is done. The sky follows your clock. You can turn off the 3D view and the sounds.
- **Android widget** with the download progress on your home screen.

<details>
<summary><b>More, under Settings</b></summary>

- *Language*: system, Turkish or English
- *Downloads*: speed limit, parallel downloads, connections per file, download only between chosen hours
- *Downloads*: file name (title, uploader or date first) and subfolders by site or uploader
- *Downloads › Skip sponsor segments*: YouTube only, off by default, needs a full FFmpeg with ffprobe
- *Downloads › Followed playlists*: follow a playlist or channel and get new items automatically (checked every 6 hours while the app is open)
- *Download on Wi-Fi only* (Android)
- *Shizu and appearance*: sky, 3D on or off, sounds
- *Troubleshooting*: a diagnostics report made to leave out titles and links
- At the bottom: the licence texts of the app and its parts

</details>

### Supported sites

Links are recognised by [yt-dlp](https://github.com/yt-dlp/yt-dlp), so the list is long. Some well-known ones:

| Type | Sites |
|---|---|
| **Video** | YouTube, TikTok, Vimeo, Dailymotion, Bilibili, Puhutv |
| **Social** | Instagram, X (Twitter), Facebook, Reddit, Pinterest, Tumblr, LinkedIn, Bluesky, VK, 9GAG, Snapchat Spotlight, public Telegram posts |
| **Streaming** | Twitch, Kick |
| **Music** | SoundCloud, Bandcamp |

See [yt-dlp's list of sites](https://github.com/yt-dlp/yt-dlp/blob/master/supportedsites.md) for all of them. Being listed does not mean every link
will download: sites change and some ask you to sign in. Copy-protected services such as Netflix and Spotify are not supported.

<a id="studio"></a>

<img src="docs/assets/readme/h-03.png" width="100%" alt="03 Studio">

Open the **⋯** menu of a finished download and choose **Convert**:

| Tool | What you get |
|---|---|
| **Status video** | A long video cut into 30, 60 or 90 second parts, up to 20 parts |
| **Shrink** | A video under 8, 16, 25 or 50 MB. Very long videos may not fit |
| **Make MP3** | Only the sound |

<a id="install"></a>

<img src="docs/assets/readme/h-04.png" width="100%" alt="04 Install">

### Android 7 or newer

1. Open [Releases](https://github.com/shizukaprotect/mediashizu/releases) on your phone and download **`MediaShizu.apk`**. Only for old 32-bit phones: `MediaShizu-eski-telefon.apk`.
2. Open the file. Android warns about apps from outside the store and asks you to allow your browser or file manager to install them. You can turn this permission off again afterwards.
3. Open MediaShizu. The first start takes longer because the engine is unpacked and updated.

The APK is signed with the developer's private key. Download it only from the Releases page here. The signing
fingerprint is in [`SECURITY.md`](SECURITY.md).

#### Updates

MediaShizu updates its download engine, but does not look for new versions of itself. The free, open-source app [Obtainium](https://github.com/ImranR98/Obtainium) can do that for you:

1. In Obtainium open **Add app** and paste this address: `https://github.com/shizukaprotect/mediashizu`
2. Under **Filter links by regex** enter `^MediaShizu\.apk$`, or `eski` for an old 32-bit phone. Tap **Add**.

Obtainium takes the APK from the same Releases page and tells you when there is a new one. Android installs an update over
your app only if it is signed with the same key, and your data stays.

### Windows, macOS and Linux

1. Install [Python 3.10 or newer](https://www.python.org/downloads/). On Windows tick **Add python.exe to PATH**. On Debian and Ubuntu also install `python3-venv`.
2. On this page choose **Code › Download ZIP** and extract the ZIP.
3. Start it from the extracted folder:

| System | Start |
|---|---|
| Windows | Double-click `baslat.bat`. The first time it also puts a shortcut on the desktop. |
| macOS, Linux | Open a terminal in the folder and run `sh baslat.sh` |

The first start needs internet and can take a few minutes, because yt-dlp, FFmpeg and Deno are installed into the
project's own `.venv` folder. With Edge, Chrome or Brave it opens in its own window, otherwise in a browser tab.

### iPhone and iPad

There is no iOS app. Open MediaShizu on a computer, choose **Settings › Connect a phone › Start connection**, then open
the address in the phone's browser and enter the code. Both must be on the same Wi-Fi.

<details>
<summary><b>Termux instead of the APK</b></summary>

```sh
termux-setup-storage        # allow access to your files
pkg install git
git clone https://github.com/shizukaprotect/mediashizu
cd mediashizu
sh termux.sh
```

The script installs Python, FFmpeg and Node.js if one is missing and opens MediaShizu in your browser.
Files go to `Downloads/MediaShizu`. To start it again: `cd mediashizu && sh termux.sh`.

</details>

<details>
<summary><b>If something goes wrong</b></summary>

- **A site suddenly stopped working:** close MediaShizu completely and start it again. On a computer yt-dlp is updated at every start. On Android the update is downloaded in the background, at most once a day, and used from the next start. If an update cannot start there, MediaShizu goes back to the previous one.
- **Slow downloads:** set *Connections per file* to 16 under *Settings › Downloads*.
- **The phone gets warm or slow:** turn off *Show Shizu in 3D* under *Settings › Shizu and appearance*.
- **Not sure what is missing:** *Settings › Troubleshooting › Run check*, then *Copy report*.

</details>

<a id="responsible-use"></a>

<img src="docs/assets/readme/h-05.png" width="100%" alt="05 Responsible use">

- **Download only what you have the right to:** your own content, openly licensed or public domain works, or content you have permission for.
- **Respect each site's terms** and the law where you live. That something is technically possible does not make it allowed.
- **No DRM circumvention.** MediaShizu does not remove copy protection, and protected content is not downloaded.
- **Private and login content only with your own account,** and only what that account may see.
- **Sharing is a separate right.** This also applies to songs in clips and status videos.

MediaShizu is not affiliated with any site. You are responsible for what you download and share.

<a id="privacy"></a>

<img src="docs/assets/readme/h-06.png" width="100%" alt="06 Privacy">

- **No middle server.** Links go from your device to the site. The app has no account and no analytics.
- **Update checks are the other connection by default.** On Android the app looks for a new yt-dlp on GitHub about once a day when you open it. On a computer and in Termux the start script checks Python packages with `pip` (PyPI by default) at every start. Like any connection, these show your IP address to those services; your links are not sent.
- **SponsorBlock only if you turn it on.** With *Skip sponsor segments*, YouTube downloads ask sponsor.ajay.app where the segments are. It sees your IP address and 4 characters of a hash of the video ID.
- **Conversions stay on your device.**
- **Only this device can control it.** The app listens on `127.0.0.1`. Phone access is off until you open it, needs an 8-character code and closes after 12 hours.
- **Phone access is not encrypted.** Use it only on a home network you trust.
- **Cookies are used only for the site they belong to.** You can add a `cookies.txt` for a site where you have an account. The file is stored on this device. The interface shows only the site names, and the report says only whether the file exists. Never share that file.

<a id="development"></a>

<img src="docs/assets/readme/h-07.png" width="100%" alt="07 Development">

```sh
pip install -r requirements.txt
python mediashizu.py --tab                # open in a browser tab
python -m unittest discover -s tests      # tests, no internet needed
```

| Path | What it does |
|---|---|
| `engine.py` | Link analysis, queue, history |
| `parts.py` | Multi-connection downloader |
| `studio.py` | Conversions |
| `mediashizu.py` | Local web server and phone access |
| `web/` | Interface; `shizu3d.js` draws Shizu in WebGL without libraries |
| `android/` | Android app and widget |
| `tests/` | Automated tests |

Every pull request that touches the code runs the tests and builds the APK without publishing it. A push to `main` does
the same. The APK is then published only if `VERSION` in `engine.py` has not been released yet and a private signing key
has been added to the repository ([`SECURITY.md`](SECURITY.md)). `android/test.keystore` is for your own test builds.

<a id="documentation"></a>

<img src="docs/assets/readme/h-08.png" width="100%" alt="08 Documentation">

- [`CONTRIBUTING.md`](CONTRIBUTING.md): reporting problems and sending changes
- [`SECURITY.md`](SECURITY.md): protections, known limits, reporting a vulnerability (mostly Turkish)
- [`YAMA.md`](YAMA.md): release notes (Turkish)
- [`web/LISANS-maskot.txt`](web/LISANS-maskot.txt): using Shizu
- [`LICENSE-3RDPARTY.md`](LICENSE-3RDPARTY.md): font, FFmpeg, yt-dlp and the other parts

<a id="license"></a>

<img src="docs/assets/readme/h-09.png" width="100%" alt="09 License">

**Code.** MediaShizu's own code, including `web/shizu3d.js` which draws Shizu, is **GPL-3.0** (© 2026
shizukaprotect), see [`LICENSE`](LICENSE): you may use, change and share it, but whoever shares a version must also
share its source under the same licence.

**Mascot and names.** The Shizu character, its artwork and the names "Shizu" and "MediaShizu" are © 2026
shizukaprotect, all rights reserved. The code licence does not allow using them as the identity of another product:
modified versions need their own name and mascot. You may pass on unmodified MediaShizu, see [`web/LISANS-maskot.txt`](web/LISANS-maskot.txt).

**Other parts.** DM Sans is under the **SIL Open Font License**. MediaShizu uses
[yt-dlp](https://github.com/yt-dlp/yt-dlp) and [FFmpeg](https://ffmpeg.org). The APK also contains the **GPL-3.0**
package [youtubedl-android](https://github.com/yausername/youtubedl-android) and an FFmpeg build under
**GPL-3.0 or later**, so the whole app follows the GPL-3.0.

**Source code.** The source of a MediaShizu release is this repository at the tag of that release. The Python,
FFmpeg and QuickJS files in the APK come unchanged from youtubedl-android 0.18.1. The full list is in
[`LICENSE-3RDPARTY.md`](LICENSE-3RDPARTY.md), and the licence texts can also be read in the app under *Settings*.
