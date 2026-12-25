# Katkı · Contributing

**[Türkçe](#turkce)** · **[English](#english)**

<a id="turkce"></a>

## Türkçe

**Sorun bildirme**

1. MediaShizu'yu tamamen kapatıp yeniden aç, sonra bir daha dene.
2. *Ayarlar › Sorun giderme › Denetle*, sonra *Raporu kopyala*.
3. Yeni bir issue aç ve raporu yapıştır. Rapor içerik adı ve bağlantı yazmayacak şekilde hazırlanır, yine de göndermeden önce oku.

Çerez, `cookies.txt`, parola veya telefon bağlantısı kodunu asla yapıştırma. Güvenlik açığını issue olarak yazma, [`SECURITY.md`](SECURITY.md) dosyasına bak.

**Kod gönderme**

- Büyük bir değişiklikten önce issue açıp konuşalım.
- Kur ve dene: `pip install -r requirements.txt`, sonra `python mediashizu.py --tab`.
- Göndermeden önce: `python -m unittest discover -s tests`. FFmpeg gerekir, internet gerekmez.
- Arayüz kütüphanesiz HTML, CSS ve JavaScript'tir, yeni bağımlılık eklemeden önce sor. Arayüz yazıları kısa ve sade olsun. Hepsi `web/i18n.js` içinde Türkçe ve İngilizce durur, yeni yazıyı iki tabloya da ekle. Python'daki bir uyarıyı değiştirirsen aynı dosyadaki `server.` satırını da güncelle. Konsola yazılanlar `spoken("Türkçe", "English")` ile, dosya adına girenler `engine.py` içindeki `WORDS` ile iki dilde durur. Android yazıları `res/values` ve `res/values-en` içindedir.
- Ekran görüntülerinde ve testlerde gerçek içerik, sanatçı veya site adı kullanma.
- DRM'yi veya bir sitenin erişim denetimini aşan değişiklikler kabul edilmez.

Gönderdiğin kod GPL-3.0 ile yayımlanır. Shizu maskotu ve adlar ayrı haklara tabidir, bkz. [`web/LISANS-maskot.txt`](web/LISANS-maskot.txt).

<a id="english"></a>

## English

**Reporting a problem**

1. Close MediaShizu completely, start it again and retry.
2. *Settings › Troubleshooting › Run check*, then *Copy report*.
3. Open an issue and paste the report. It is made to leave out titles and links, but read it before you send it.

Never paste cookies, `cookies.txt`, passwords or the phone access code. Do not report vulnerabilities in an issue, see [`SECURITY.md`](SECURITY.md).

**Sending code**

- Open an issue before a large change so we can talk about it.
- Set up and try: `pip install -r requirements.txt`, then `python mediashizu.py --tab`.
- Before sending: `python -m unittest discover -s tests`. It needs FFmpeg but no internet.
- The interface is HTML, CSS and JavaScript without libraries; ask before adding a dependency. Keep interface text short and plain. All of it lives in `web/i18n.js` in Turkish and English; add new text to both tables. If you change a message in the Python code, update its `server.` line there too. Console output is written in both languages with `spoken("Türkçe", "English")`, and words that go into file names are in `WORDS` in `engine.py`. Android text is in `res/values` and `res/values-en`.
- Do not use real titles, artists or site names in screenshots and tests.
- Changes that circumvent DRM or a site's access control are not accepted.

Your code is published under GPL-3.0. The Shizu mascot and the names have separate rights, see [`web/LISANS-maskot.txt`](web/LISANS-maskot.txt).
