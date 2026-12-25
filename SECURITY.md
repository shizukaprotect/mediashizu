# Güvenlik / Security

## Açık bildirme / Reporting

Açığı herkese açık bir issue olarak yazma. Depodaki **Security > Report a vulnerability** düğmesini kullan (depo herkese açıldığında etkinleştirilir).
Please do not open a public issue. Use **Security > Report a vulnerability** on this repository.

## Nasıl korunuyor?

- Arayüz yalnızca bu cihazdan açılır. Her pencere tek kullanımlık bağlantıyla girer, sonrasını yalnızca o tarayıcıda duran bir çerez taşır.
- Telefon bağlantısı isteğe bağlıdır: 8 haneli kod ister, 20 yanlış denemede ve 12 saat sonunda kapanır. Bağlı telefon ayarları değiştiremez, dosya silemez, ev ağındaki adresleri açtıramaz (yönlendirmeler dahil).
- Başka sitelerden ve aynı bilgisayardaki başka sayfalardan gelen istekler reddedilir.
- İnen dosyalar arayüzün adresinde sayfa olarak çalışmaz. Video diye gelen oynatma listeleri reddedilir, FFmpeg yalnızca gerçek medya dosyalarını açar.
- Geçmiş, çerezler ve anahtar yalnızca sahibinin okuyabileceği dosyalarda durur.
- Android'de yt-dlp güncellemesi yayıncının SHA-256 özetiyle karşılaştırılır.

## Bilinen sınırlar

- Telefon bağlantısı şifrelenmez (HTTP). Yalnızca güvendiğin ağda aç.
- Ev ağı engeli MediaShizu'nun kendi bağlantılarını kapsar. Vekil sunucu (proxy) kullanıyorsan adresleri o çözdüğü için uygulanamaz.
- Tek dokunuşla indirme açıkken telefondaki başka bir uygulama "Paylaş" ile bağlantı gönderip indirme başlatabilir.
- "Özel indirme" yalnızca MediaShizu'nun kendi listesini, kaydını ve raporunu kapsar. İndirme bitene veya listeden kaldırılana kadar kayıtta durur. Site, internet sağlayıcın ve klasörü açan herkes yine görebilir.
- "Sponsor bölümlerini atla" varsayılan olarak kapalıdır. Açıkken YouTube indirmelerinde SponsorBlock (`sponsor.ajay.app`) adlı bağımsız hizmete bağlanılır: hizmet IP adresini ve video kimliğinin SHA-256 özetinin ilk 4 karakterini görür. Bağlı telefon bunu ancak sahibi Ayarlar'da veya bir ön ayarda açtıysa kullanabilir.
- yt-dlp özeti aynı yayından gelir; yayıncının hesabı ele geçirilirse bunu yakalamaz.
- `android/test.keystore` herkesin bildiği bir test anahtarıdır. Yayımlanan APK'lar onunla değil, geliştiricinin gizli anahtarıyla imzalanır. Sertifikanın SHA-256 parmak izi: `cb85daaf1b4d9f6e183f00946d40aa3d9c6a24951bcf5e65c9f4a9dcd7150d11`. APK'yı yalnızca bu deponun Releases sayfasından indir ve `SHA256SUMS` ile karşılaştır.

## Kendi imza anahtarın

Bir kez, kendi bilgisayarında (telefonda Termux ile de olur: önce `pkg install openjdk-17`):

```
keytool -genkeypair -v -keystore mediashizu.keystore -alias mediashizu -keyalg RSA -keysize 4096 -validity 10000
base64 -w0 mediashizu.keystore
```

Depoda **Settings > Secrets and variables > Actions** altına iki gizli değer ekle: `KEYSTORE_BASE64` (ikinci komutun çıktısı) ve `KEYSTORE_PASSWORD`.
Anahtar dosyasını ve parolayı yedekle, depoya koyma. Kaybedersen eski kurulumlar güncellenemez.
İmza değiştiği için telefondaki eski sürüm bir kez kaldırılıp yeniden kurulmalıdır.
