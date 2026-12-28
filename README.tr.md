<div align="center">

<img src="docs/assets/readme/hero-tr.jpg" width="100%" alt="MediaShizu: kendi cihazında çalışan video ve ses indirici">

[English](README.md) · **Türkçe**

**Android · Windows · macOS · Linux**  ·  **Python 3.10+**  ·  **yt-dlp + FFmpeg**  ·  **Ara sunucu yok**  ·  **GPL-3.0**

[Ekranlar](#ekranlar) · [Öne çıkanlar](#one-cikanlar) · [Atölye](#atolye) · [Kurulum](#kurulum) · [Sorumlu kullanım](#sorumlu-kullanim) · [Gizlilik](#gizlilik) · [Geliştirme](#gelistirme) · [Sürümler](https://github.com/shizukaprotect/mediashizu/releases)

</div>

MediaShizu video ve sesi **kendi telefonunda veya bilgisayarında** indirir. Bağlantıyı yapıştır ya da başka
bir Android uygulamasından paylaş, dosya siteden doğrudan cihazına gelsin. Bu sırada **Shizu** adındaki 3B fok
ilerlemenle birlikte denizde yüzer, hepsi bitince suya dalar.

> **Sorumlu kullan.** Yalnızca indirme hakkın olan içerikleri indir ve her sitenin koşullarına uy. MediaShizu
> DRM'yi aşmaz ve hiçbir siteyle bağlantılı değildir. [Ayrıntı](#sorumlu-kullanim)

<img src="docs/assets/readme/shizu.gif" width="100%" alt="Yüzde artarken Shizu yüzüyor, sonunda suya dalıyor">

> **Bilgin olsun.** İndirme motorunun otomatik testleri var, ama Android uygulaması farklı telefonlarda
> düzenli olarak denenmedi. Arayüz Türkçe ve İngilizcedir.

<a id="ekranlar"></a>

<img src="docs/assets/readme/h-01-tr.png" width="100%" alt="01 Ekranlar">

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/assets/readme/app-home.png" alt="İndir ekranı, Shizu yüzde 54 ilerlemede yüzüyor"><br><b>İndir</b><br><sub>Yapıştır, tek dokunuş</sub></td>
    <td align="center" width="33%"><img src="docs/assets/readme/app-list.png" alt="Biten indirmeler listesi"><br><b>Liste</b><br><sub>Oynat, paylaş, dönüştür</sub></td>
    <td align="center" width="33%"><img src="docs/assets/readme/app-player.png" alt="Oynatıcı, müzik çalarken Shizu yüzüyor"><br><b>Dinle</b><br><sub>Hız, sıra, favoriler</sub></td>
  </tr>
  <tr>
    <td align="center" width="33%"><img src="docs/assets/readme/app-studio.png" alt="Üç dönüştürme seçeneğiyle Atölye"><br><b>Atölye</b><br><sub>Cihazında hazırlanır</sub></td>
    <td align="center" width="33%"><img src="docs/assets/readme/app-settings.png" alt="Ayarlar ekranı"><br><b>Ayarlar</b><br><sub>Gruplu ve sade</sub></td>
    <td align="center" width="33%"><img src="docs/assets/readme/app-light.png" alt="Açık temada indirme ekranı"><br><b>Açık tema</b><br><sub>Koyu, açık veya sistem</sub></td>
  </tr>
</table>

<img src="docs/assets/readme/app-desktop.png" width="100%" alt="İki indirmenin sürdüğü masaüstü penceresi">

<sub>Gerçek arayüz, örnek içerikle.</sub>

<a id="one-cikanlar"></a>

<img src="docs/assets/readme/h-02-tr.png" width="100%" alt="02 Öne çıkanlar">

<img src="docs/assets/readme/highlights-tr.jpg" width="100%" alt="Yapıştır, insin. 16 bağlantı. Kaldığı yerden sürer. Atölyede dönüştür.">

**İndirme**

- **Tek dokunuş.** *Tek dokunuşla indir*'i bir kez aç. Sonra yapıştırdığın veya paylaştığın bağlantı son seçtiğin kaliteyle hemen iner. Listelerde önce içindekiler gösterilir, sen seçersin.
- **Kaliteyi sen seç.** Sitenin sunduğu en iyi kaliteye kadar video veya yalnızca ses: MP3 (320 / 192 kbps) ya da M4A, başlık ve kapakla.
- **Dosya başına 16 bağlantıya kadar,** sunucu izin verirse. Varsayılan 8. İnternet hızının üstüne çıkamaz.
- **Kaldığı yerden sürer.** Duraklatınca, internet kopunca veya uygulama kapanınca, sunucu izin veriyorsa baştan başlamaz.
- **Daha sonra indir.** Başlama saatini seç, örneğin gece 02:00. O sırada pencereyi kapatabilirsin; cihaz kapalı veya uykudaysa indirme MediaShizu yeniden çalışınca başlar. Android 12 ve sonrasında sistem biraz geç başlatabilir.
- **Liste, kesit ve altyazı.** Listeden seç, videonun yalnızca bir bölümünü indir veya altyazıyı göm.
- **Ön ayarlar.** Kalite, altyazı ve etiket seçimini bir adla sakla, tek dokunuşla kullan. Ön ayara `--limit-rate 2M --embed-chapters` gibi birkaç yt-dlp seçeneği de yazılabilir. Yalnızca kısa bir listedeki seçenekler kabul edilir; komut çalıştıran veya dosya seçen yoktur.
- **Biçim seçimi.** Tek videoda görüntüyü ve sesi çözünürlük, codec ve tahmini boyuta bakarak ayrı ayrı seç.
- **Özel indirme.** Biten iş listede ve raporda yer almaz, dosya kalır.
- **Bilgisayarın telefonundan.** Aynı Wi-Fi'daki bir telefon, bilgisayardaki MediaShizu'yu kodla kullanabilir.

**Dinleme**

- **Favoriler, karışık çalma, tekrar ve hız.** Uzun kayıtlar kaldığı yerden açılır.

**Shizu**

- **İlerlemeni gösterir.** İndirme sürerken denizde yüzer, bitince suya dalar. Gökyüzü saatine göre değişir. İstersen 3B görünümü ve sesleri kapatabilirsin.
- **Android widget'ı** indirme ilerlemesini ana ekranında gösterir.

<details>
<summary><b>Dahası, Ayarlar altında</b></summary>

- *Dil*: sistem, Türkçe veya İngilizce
- *İndirme*: hız sınırı, aynı anda indirme, dosya başına bağlantı, yalnızca seçilen saatlerde indirme
- *İndirme*: dosya adı (başlık, başında yükleyen veya tarih) ve siteye ya da yükleyene göre alt klasör
- *İndirme › Sponsor bölümlerini atla*: yalnızca YouTube, varsayılan kapalı, ffprobe içeren tam FFmpeg ister
- *İndirme › Takip edilen listeler*: liste veya kanal takibi, yeni eklenenler kendiliğinden iner (uygulama açıkken 6 saatte bir bakılır)
- *Yalnızca Wi-Fi'da indir* (Android)
- *Shizu ve görünüm*: gökyüzü, 3B'yi açıp kapatma, sesler
- *Sorun giderme*: içerik adı ve bağlantı yazmayacak şekilde hazırlanan tanılama raporu
- En altta: uygulamanın ve parçalarının lisans metinleri

</details>

### Hangi siteler

Bağlantıları [yt-dlp](https://github.com/yt-dlp/yt-dlp) tanır, bu yüzden liste uzundur. Bilinenlerden bazıları:

| Tür | Siteler |
|---|---|
| **Video** | YouTube, TikTok, Vimeo, Dailymotion, Bilibili, Puhutv |
| **Sosyal medya** | Instagram, X (Twitter), Facebook, Reddit, Pinterest, Tumblr, LinkedIn, Bluesky, VK, 9GAG, Snapchat Spotlight, herkese açık Telegram gönderileri |
| **Yayın** | Twitch, Kick |
| **Müzik** | SoundCloud, Bandcamp |

Tamamı [yt-dlp'nin site listesinde](https://github.com/yt-dlp/yt-dlp/blob/master/supportedsites.md). Listede olmak her bağlantının ineceği anlamına
gelmez: siteler değişir, bazıları giriş ister. Netflix ve Spotify gibi kopya korumalı hizmetler desteklenmez.

<a id="atolye"></a>

<img src="docs/assets/readme/h-03-tr.png" width="100%" alt="03 Atölye">

Biten bir indirmenin **⋯** menüsünden **Dönüştür**'ü seç:

| Araç | Ne yapar |
|---|---|
| **Durum videosu** | Uzun videoyu 30, 60 veya 90 saniyelik parçalara böler, en çok 20 parça |
| **Küçült** | Videoyu 8, 16, 25 veya 50 MB altına indirir. Çok uzun videolar sığmayabilir |
| **MP3 yap** | Yalnızca sesini alır |

<a id="kurulum"></a>

<img src="docs/assets/readme/h-04-tr.png" width="100%" alt="04 Kurulum">

### Android 7 veya üstü

1. Telefonunda [Sürümler](https://github.com/shizukaprotect/mediashizu/releases) sayfasını aç ve **`MediaShizu.apk`** dosyasını indir. Yalnızca eski 32 bit telefonlar için: `MediaShizu-eski-telefon.apk`.
2. Dosyayı aç. Android, mağaza dışı uygulamalar için uyarır ve tarayıcına veya dosya yöneticine kurulum izni vermeni ister. Kurduktan sonra bu izni kapatabilirsin.
3. MediaShizu'yu aç. İlk açılış daha uzun sürer, çünkü motor hazırlanıp güncellenir.

APK, geliştiricinin gizli anahtarıyla imzalıdır. Yalnızca buradaki Sürümler sayfasından indir. İmza parmak izi
[`SECURITY.md`](SECURITY.md) dosyasındadır.

#### Güncelleme

MediaShizu indirme motorunu günceller, ama kendi yeni sürümüne bakmaz. Ücretsiz ve açık kaynaklı [Obtainium](https://github.com/ImranR98/Obtainium) bunu senin için yapabilir:

1. Obtainium'da **Uygulama ekle**'yi aç ve şu adresi yapıştır: `https://github.com/shizukaprotect/mediashizu`
2. **Filter links by regular expression** kutusuna `^MediaShizu\.apk$` yaz, eski 32 bit telefonda ise `eski`. **Ekle**'ye dokun.

Obtainium APK'yı aynı Sürümler sayfasından alır ve yenisi çıkınca haber verir. Android, güncellemeyi yalnızca aynı anahtarla
imzalanmışsa uygulamanın üstüne kurar. Verilerin yerinde kalır.

### Windows, macOS ve Linux

1. [Python 3.10 veya üstünü](https://www.python.org/downloads/) kur. Windows'ta **Add python.exe to PATH** kutusunu işaretle. Debian ve Ubuntu'da `python3-venv` paketini de kur.
2. Bu sayfada **Code › Download ZIP** de ve ZIP'i bir klasöre çıkar.
3. Çıkardığın klasörden başlat:

| Sistem | Başlatma |
|---|---|
| Windows | `baslat.bat` dosyasına çift tıkla. İlk seferinde masaüstüne kısayol da koyar. |
| macOS, Linux | Klasörde terminal aç ve `sh baslat.sh` çalıştır |

İlk açılış internet ister ve birkaç dakika sürebilir, çünkü yt-dlp, FFmpeg ve Deno projenin kendi `.venv` klasörüne
kurulur. Edge, Chrome veya Brave varsa kendi penceresinde, yoksa tarayıcı sekmesinde açılır.

### iPhone ve iPad

iOS uygulaması yok. MediaShizu'yu bilgisayarda aç, **Ayarlar › Telefon bağla › Bağlantıyı aç** de, sonra adresi
telefonun tarayıcısında açıp kodu gir. İkisi de aynı Wi-Fi'da olmalı.

<details>
<summary><b>APK yerine Termux</b></summary>

```sh
termux-setup-storage        # dosyalarına erişim izni
pkg install git
git clone https://github.com/shizukaprotect/mediashizu
cd mediashizu
sh termux.sh
```

Betik, biri eksikse Python, FFmpeg ve Node.js'i kurar ve MediaShizu'yu tarayıcında açar. Dosyalar
`Downloads/MediaShizu` klasörüne iner. Yeniden başlatmak için: `cd mediashizu && sh termux.sh`.

</details>

<details>
<summary><b>Sorun olursa</b></summary>

- **Bir site birden çalışmayı bıraktı:** MediaShizu'yu tamamen kapatıp yeniden aç. Bilgisayarda yt-dlp her açılışta güncellenir. Android'de güncelleme arka planda, en çok günde bir kez iner ve sonraki açılıştan itibaren kullanılır. Orada açılmayan bir güncelleme olursa MediaShizu önceki sürüme döner.
- **İndirme yavaş:** *Ayarlar › İndirme* altında *Dosya başına bağlantı* değerini 16 yap.
- **Telefon ısınıyor veya yavaşlıyor:** *Ayarlar › Shizu ve görünüm* altında *Shizu'yu 3B göster*'i kapat.
- **Neyin eksik olduğunu bilmiyorsan:** *Ayarlar › Sorun giderme › Denetle*, sonra *Raporu kopyala*.

</details>

<a id="sorumlu-kullanim"></a>

<img src="docs/assets/readme/h-05-tr.png" width="100%" alt="05 Sorumlu kullanım">

- **Yalnızca hakkın olanı indir:** kendi içeriklerin, açık lisanslı veya kamu malı eserler ya da izin aldığın içerikler.
- **Her sitenin koşullarına** ve yaşadığın yerin yasalarına uy. Teknik olarak mümkün olması izin demek değildir.
- **DRM aşılmaz.** MediaShizu kopya korumasını kaldırmaz, korumalı içerik indirilmez.
- **Özel ve giriş isteyen içerik yalnızca kendi hesabınla,** o hesabın görebildiği kadarıyla.
- **Paylaşmak ayrı bir haktır.** Kesitlerdeki ve durum videolarındaki şarkılar için de geçerlidir.

MediaShizu hiçbir siteyle bağlantılı değildir. İndirdiğinden ve paylaştığından sen sorumlusun.

<a id="gizlilik"></a>

<img src="docs/assets/readme/h-06-tr.png" width="100%" alt="06 Gizlilik">

- **Ara sunucu yok.** Bağlantılar cihazından doğrudan siteye gider. Uygulamada hesap ve izleme yok.
- **Varsayılan olarak diğer tek bağlantı güncelleme denetimidir.** Android'de uygulama açıldığında, yaklaşık günde bir kez GitHub'da yeni yt-dlp arar. Bilgisayarda ve Termux'ta başlatma betiği her açılışta Python paketlerini `pip` ile denetler (varsayılan olarak PyPI). Her bağlantıda olduğu gibi bu hizmetler IP adresini görür, indirdiğin bağlantılar gönderilmez.
- **SponsorBlock yalnızca sen açarsan.** *Sponsor bölümlerini atla* açıkken YouTube indirmelerinde bölümler sponsor.ajay.app adresine sorulur. O hizmet IP adresini ve video kimliğinin özetinden 4 karakter görür.
- **Dönüştürmeler cihazında kalır.**
- **Yalnızca bu cihaz yönetir.** Uygulama `127.0.0.1` adresini dinler. Telefon bağlantısı sen açana kadar kapalıdır, 8 haneli kod ister ve 12 saat sonra kapanır.
- **Telefon bağlantısı şifrelenmez.** Yalnızca güvendiğin ev ağında kullan.
- **Çerezler yalnızca ait oldukları site için kullanılır.** Hesabının olduğu bir site için `cookies.txt` ekleyebilirsin. Dosya bu cihazda saklanır. Arayüz yalnızca site adlarını gösterir, rapor yalnızca dosyanın var olup olmadığını yazar. O dosyayı kimseyle paylaşma.

<a id="gelistirme"></a>

<img src="docs/assets/readme/h-07-tr.png" width="100%" alt="07 Geliştirme">

```sh
pip install -r requirements.txt
python mediashizu.py --tab                # tarayıcı sekmesinde aç
python -m unittest discover -s tests      # testler, internet gerekmez
```

| Yol | Görevi |
|---|---|
| `engine.py` | Bağlantı çözümleme, kuyruk, geçmiş |
| `parts.py` | Çok bağlantılı indirici |
| `studio.py` | Dönüştürmeler |
| `mediashizu.py` | Yerel web sunucusu ve telefon bağlantısı |
| `web/` | Arayüz; `shizu3d.js` Shizu'yu kütüphanesiz WebGL ile çizer |
| `android/` | Android uygulaması ve widget |
| `tests/` | Otomatik testler |

Koda dokunan her PR'da testler çalışır ve APK yayımlanmadan derlenir. `main` dalına giden gönderimde de aynısı
yapılır. Yayımlama yalnızca `engine.py` içindeki `VERSION` daha önce yayımlanmamışsa ve depoya gizli
imza anahtarı eklenmişse yapılır ([`SECURITY.md`](SECURITY.md)). `android/test.keystore` yalnızca kendi denemelerin içindir.

<a id="belgeler"></a>

<img src="docs/assets/readme/h-08-tr.png" width="100%" alt="08 Belgeler">

- [`CONTRIBUTING.md`](CONTRIBUTING.md): sorun bildirme ve değişiklik gönderme
- [`SECURITY.md`](SECURITY.md): korumalar, bilinen sınırlar, açık bildirme
- [`YAMA.md`](YAMA.md): sürüm notları
- [`web/LISANS-maskot.txt`](web/LISANS-maskot.txt): Shizu'yu kullanma
- [`LICENSE-3RDPARTY.md`](LICENSE-3RDPARTY.md): yazı tipi, FFmpeg, yt-dlp ve diğer parçaların lisansları

<a id="lisans"></a>

<img src="docs/assets/readme/h-09-tr.png" width="100%" alt="09 Lisans">

**Kod.** MediaShizu'nun kendi kodu, Shizu'yu çizen `web/shizu3d.js` dahil, **GPL-3.0** lisanslıdır (© 2026
shizukaprotect), bkz. [`LICENSE`](LICENSE): kullanabilir, değiştirebilir ve paylaşabilirsin, ama paylaşan herkes
kaynak kodunu da aynı lisansla sunmalıdır.

**Maskot ve adlar.** Shizu karakteri, görselleri, "Shizu" ve "MediaShizu" adları © 2026 shizukaprotect, tüm hakları
saklıdır. Kodun lisansı bunları başka bir ürünün kimliği olarak kullanma izni vermez: değiştirilmiş sürümler kendi
adını ve kendi maskotunu kullanır. MediaShizu'yu değiştirmeden dağıtabilirsin, bkz. [`web/LISANS-maskot.txt`](web/LISANS-maskot.txt).

**Diğer parçalar.** DM Sans yazı tipi **SIL Open Font License** altındadır. MediaShizu,
[yt-dlp](https://github.com/yt-dlp/yt-dlp) ve [FFmpeg](https://ffmpeg.org) kullanır. APK ayrıca **GPL-3.0** lisanslı
[youtubedl-android](https://github.com/yausername/youtubedl-android) paketini ve **GPL-3.0 veya üstü** lisanslı bir
FFmpeg derlemesini içerir, yani uygulamanın bütünü GPL-3.0'a uyar.

**Kaynak kod.** Bir MediaShizu sürümünün kaynağı, bu deponun o sürümün etiketindeki halidir. APK'daki Python, FFmpeg
ve QuickJS dosyaları youtubedl-android 0.18.1'den değiştirilmeden alınır. Tam liste
[`LICENSE-3RDPARTY.md`](LICENSE-3RDPARTY.md) dosyasındadır, lisans metinleri uygulamada *Ayarlar* altında da okunur.
