# MediaShizu sürüm notları

## 0.8.1

- **Dans kaldırıldı:** fok dansları, dans videosu, şarkı seçme ve Shizu'nun ritmi artık yok. Müzik çalarken Shizu sakin sakin yüzer.
- Daha önce yaptığın dans videoları listede kalır.

## 0.8.0

- **Sade arayüz:** ana sayfada yalnızca indirme var. Shizu'nun kendi sekmesi oldu. Oynatıcının ve ayarların az kullanılan yerleri açılır bölümlere taşındı.
- **Dans videosunda kalite seçimi:** 720p, 1080p, 1440p ve 4K. Kenarlar her boyutta yumuşatılır. Boyut cihaza büyük gelirse bir küçüğü yapılır.
- **Bozuk güncellemeye karşı koruma (Android):** yeni yt-dlp açılmazsa önceki sürüme dönülür, "Tekrar dene" düğmesi çıkar.
- **Lisanslar** uygulamanın içinden okunur. README yenilendi.
- **Güvenlik:** 7 açık kapatıldı. Video diye gelen oynatma listesi artık başka dosyaları okutamaz, bağlı telefon yönlendirmeyle bile ev ağına erişemez, dosya yollarını göremez.
- **Sağlamlık:** 18 hata giderildi. Duraklatılan indirmeler geçmiş kısaltılırken silinmiyor, bozuk bir kayıt bütün listeyi götürmüyor, sunucuda değişen dosya yarım yarım birleşmiyor, aynı adlı eski dosyanın üstüne yazılmıyor.
- **Kullanım:** "Bitenleri temizle" önce sorar, geri tuşu önce açık pencereyi kapatır, kaydedilmemiş ayar kaybolmaz.
- Testler 64'e çıktı.
- Tanılama raporu başlıkları ve dosya yollarını da gizler.

## 0.7.7

- **Şarkıyı sen seç:** Shizu, uygulamanın ritmiyle, indirdiğin herhangi bir şarkıyla veya cihazındaki bir dosyayla dans eder.
- **En coşkulu yere git:** şarkının en hareketli 15 saniyesini bulur, video oradan başlar.
- Shizu maskotu ve adlar artık "tüm hakları saklıdır". Kod GPL-3.0 olarak kalır.

## 0.7.6

- **Net dans videosu:** 1080x1920. Canlı görüntüden kaydedilmiyor, 450 kare tek tek tam çözünürlükte çiziliyor. Hızlı telefonda kenar yumuşatma da var.
- Vuruşlar şarkının seçilen bölümünden önceden bulunuyor, dans videoda baştan sona ritimde kalıyor.
- Ana sayfadaki ve oynatıcıdaki Shizu daha keskin.

## 0.7.5

- **Çılgın fok dansı:** Shizu bir buz parçasında kameraya döner, ağzını açıp bağırır, yüzgeçleri yerde kuyruğunu savurur, sonra kendi çevresinde döner. Çalan şarkının temposuna uyar.
- **Shizu'nun ritmi:** dansla aynı anda ilerleyen, tamamen hesaplanarak üretilmiş müzik ve fok sesi. Hiçbir kayıttan örnek alınmadı (`araclar/ritim.py`).
- Oynatıcıda üç dans var: çılgın fok, fok zıplaması, sakin.

## 0.7.4 (akıcılık)

- **İndirme daha çabuk başlıyor:** "Getir" ile çözülen bağlantı indirirken ikinci kez çözülmüyor. Adresin süresi dolduysa kendiliğinden baştan çözülür.
- **60 kare:** hızlı telefonda Shizu saniyede 60 kareye kadar çizilir (önceki sınır 30).
- **Akıcı liste:** uzun liste parça parça eklenir, yalnızca değişen satırlar yenilenir, ekranda olmayanlar çizilmez.
- **Fok dansı:** müzik çalarken Shizu göğsünü sudan kaldırıp her vuruşta zıplar, yüzgeçlerini çırpar. Tempo şarkıdan bulunur, dans videosunda da kullanılır. İstenirse "sakin" seçilir.
- **Takılmasız deniz:** 3B programı küçültüldü, ilk indirmedeki görüntü takılması 1,1 saniyeden 0,3 saniyeye indi.
- **Geçişler:** sayfalar, pencereler ve düğmeler yumuşak hareket eder. Bağlantı beklenirken yer tutucu ve geçen süre görünür.

## 0.7.3

- **Android'de hızlı açılış:** indirme motorunun hazırlanan kodu artık saklanıyor. Önceden her açılışta baştan derleniyordu.
- **İlk bağlantı beklemiyor:** site tanıyıcıları açılıştan hemen sonra arka planda yükleniyor.
- **İlk kurulum:** güncelleme, dosyalar çıkarılırken aynı anda iniyor. İnternet yavaşsa en çok 12 saniye bekleniyor.
- Bildirim yazısı "Hazır, link bekliyor" oldu. Tanılama raporu açılış sürelerini de gösterir.

## 0.7.2

- **Donma giderildi:** 3B Shizu artık arayüzden ayrı bir iş parçacığında hazırlanıp çiziliyor. Ölçümde açılıştaki 1,7 ve indirme başlangıcındaki 1,4 saniyelik kilitlenme kalktı.
- **Telefona göre ayar:** çizim boyutu telefonun hızına göre küçülür veya büyür. Kareler arasında arayüze zaman bırakılır.
- **3B'yi kapatma seçeneği:** Ayarlar > Görünüm > Shizu'yu 3B göster.
- Tanılama raporu 3B sahnenin hızını da yazar.

## 0.7.1 (güvenlik)

Ayrıntılı liste: [YAMA-0.7.md](YAMA-0.7.md). Koruma ve sınırlar: [SECURITY.md](SECURITY.md).

- **Arayüz kilitli:** her pencere tek kullanımlık bağlantıyla açılır, bilgisayarın başka kullanıcıları giremez.
- **Telefon bağlantısı** 12 saat sonra kapanır ve ev ağındaki adresleri açamaz.
- **APK** hata ayıklama kapalı derlenir, yt-dlp güncellemesi SHA-256 ile denetlenir, köprü yalnızca MediaShizu klasörüne erişir.
- **Sunucu:** yabancı sayfa denetimi, zaman aşımı, bağlantı sınırı, sıkı koruma başlıkları. İnen dosyalar sayfa olarak çalışmaz.
- **Geçmiş, çerez ve anahtar** dosyalarını yalnızca sahibi okur.
- **GitHub iş akışı** en az yetkiyle çalışır, APK'ların yanında SHA256SUMS yayımlanır.
- 13 güvenlik testi eklendi, toplam 39 test.

## 0.7.0

- **Canlı dünya:** Shizu'nun denizi gerçek saate uyar. Sabah olur, gün batar, kışın kar yağar, yılbaşında havai fişek patlar. Gece yarısından sonra Shizu kartında uyur.
- **Arkadaşlar:** Shizu sırtında lastik ördek (15 indirme) veya penguen (40 indirme) taşır.
- **Favoriler:** kalbe dokun, Favori süzgecinden dinle. "Bitenleri temizle" favorileri silmez.
- **Karışık çalma ve tekrar.**
- **Shizu'nun Yılı:** indirme ve dinleme özeti, paylaşılabilir kart. Kayıtlar yalnızca cihazda durur.
- **Dans videosu:** Shizu'nun şarkınla dansından 15 saniyelik dikey video.
- **Sticker:** Shizu'nun o anki kıyafetiyle arka plansız resim.
- **Android widget'ı:** ana ekranda indirme ilerlemesi.
- Testler 26'ya çıktı.

## 0.6.0

- **Shizu'nun gardırobu:** bere, güneş gözlüğü, atkı, can simidi ve taç. Hepsi 3B, indirdikçe açılır. Bere baştan hediye.
- **Dans eden Shizu:** ses dosyası çalarken Shizu ritme göre zıplar.
- **Shizu'yu sev:** kartındaki veya havuzdaki Shizu'ya dokununca tepki verir, bazen suya saklanır.
- **Ses efektleri:** yavaş ve yankılı, hızlı, 8D ve bas. Oynatıcıda dinlenir, istenirse MP3 olarak kaydedilir.
- **Uyku zamanlayıcısı:** seçilen sürede veya kayıt bitince durur, son 20 saniyede ses yavaşça kısılır.
- **Shizu kartı:** kıyafeti, seviyesi ve indirme sayısıyla paylaşılabilir görsel. İndirilenlerin adı yazmaz.
- **GPL-3.0:** projenin kendi kodu artık bu lisansla.

## 0.5.0

- **Tek dokunuşla indir:** açıkken bağlantıyı yapıştırmak veya telefonda paylaşmak yeter, son seçilen kaliteyle hemen iner.
- **Atölye:** inen videodan durum videosu (parçalara bölünmüş), zil sesi, GIF, küçük video (8-50 MB) ve MP3 yapar. Hepsi cihazda olur.
- **Paylaş:** dosyayı doğrudan WhatsApp gibi uygulamalara gönderir.
- **Shizu büyüyor:** indirdikçe seviye atlar, yeni kulaklık renkleri açılır.
- **Sadeleşme:** takip, saat aralığı ve bağlantı ayarları Ayarlar > Gelişmiş altına taşındı.
- **Çakışma giderildi:** aynı adlı dosyalar aynı anda inince birbirini bozabiliyordu. Her indirme kendi klasöründe tamamlanıp en son taşınıyor.
- Testler 23'e çıktı.

## 0.4.0

- **Takip:** bir listeyi veya kanalı takibe al, sonradan eklenenler kendiliğinden insin. Uygulama açıkken 6 saatte bir bakar.
- **Saatli indirme:** yalnızca seçtiğin saatlerde indirir (gece yarısını aşabilir). "Şimdi başlat" ile tek indirme beklemeden başlar.
- **Öne al:** sıradaki bir indirmeyi başa taşır.
- **Oynatıcı:** önceki ve sonraki, kendiliğinden sıradakine geçme, oynatma hızı, uzun kayıtlarda kalınan yerden devam.
- **Yanlış dosya hatası giderildi:** farklı adreslerdeki aynı adlı dosyalarda ikinci indirme ilkinin dosyasını gösteriyordu.
- Testler 22'ye çıktı.

## 0.3.0

- **Giriş gerektiren siteler:** cookies.txt dosyası eklenebilir, telefonda da çalışır. Dosya yalnızca cihazda durur, çerezler arayüze veya tanılama raporuna yazılmaz.
- **Yalnızca Wi-Fi'da indir (Android):** mobil veriye geçince indirmeler bekler, Wi-Fi gelince kaldığı yerden sürer.
- **Yapıştır düğmesi:** panodaki bağlantıyı tek dokunuşla getirir.
- **Android 7 çökmesi giderildi:** tam ekran videoda geri tuşuna basınca uygulama kapanacaktı.
- Android kodu Android 14 arayüz dosyasına karşı derlenip denetlendi.
- Testler 18'e çıktı.

# Büyük yama 0.2.0

Projede bulunan eksikler ve yapılan düzeltmeler.

## Hız

1. **Dosyalar tek bağlantıyla iniyordu.** Sunucu hızı bağlantı başına kısınca indirme KB/sn'de kalıyordu. Artık dosya parçalara bölünüp varsayılan 8, en çok 16 bağlantıyla iniyor (`parts.py`). Sunucu izin vermezse tek bağlantıya dönülür.
2. **JavaScript motoru eksikse bunu kimse söylemiyordu.** Eksikse YouTube yavaşlar veya hata verir. Durum artık üst çubukta görünür.
3. **Toplam hız görünmüyordu.** Shizu'nun havuzunda yazıyor.

## Dayanıklılık

4. **İnternet kopunca indirme hataya düşüyordu.** 5, 15 ve 45 saniye bekleyip kaldığı yerden sürdürür.
5. **Disk dolunca anlaşılmaz hata çıkıyordu.** Yer yetmiyorsa indirme durur, ne kadar gerektiği yazılır.
6. **Kayıt dosyası bozulursa ayarlar ve geçmiş siliniyordu.** Yedek kopya tutulur, bozulunca oradan okunur. Disk dolup kayıt yazılamazsa kuyruk takılmaz.
7. **Aynı şey iki kez indirilebiliyordu.** Yinelenenler atlanır, istersen yeniden indirilir.

## Kullanım

8. **Kalite her seferinde sıfırlanıyordu.** Son seçim hatırlanır.
9. **İndirmeler tek tek duraklatılıyordu.** Tümünü duraklat ve tümünü sürdür eklendi.
10. **Listeler dosyaları karıştırıyordu.** Her liste kendi klasörüne iner (kapatılabilir).
11. **Dosya uygulamadan silinemiyordu.** Kaldırırken dosyayı da silme seçeneği var.
12. **Silinmiş dosya "Tamamlandı" görünüyordu.** Artık belirtilir ve yeniden indirilebilir.
13. **Hatanın aslı görünmüyordu.** Ayrıntı penceresi ve kopyalama eklendi.
14. **Sorun bildirmek zordu.** Tanılama raporu eklendi; içerik adı ve bağlantı içermez.
15. **Telefonda olmayan bir ayar öneriliyordu.** Hata yazıları cihaza göre değişir.

## Android

16. **Ekran kapanınca telefon indirmeyi uyutabilirdi.** İndirme sürerken işlemci ve Wi-Fi uyanık tutulur.
17. **Bildirim ilerlemeyi göstermiyordu.** Yüzde ve hız yazar, bitince ayrıca haber verir.
18. **yt-dlp güncellemesi açılışı bekletiyordu.** Yalnızca ilk açılışta beklenir, sonra arka planda iner. Bozuk dosya kurulmaz.
19. **İş bitince hizmet arkada açık kalıyordu.** Uygulama kaydırılıp kapatılınca iş yoksa durur.

## Geliştirme

20. **Hiç otomatik test yoktu.** 16 motor testi eklendi; GitHub, testler geçmeden APK derlemez.

## Henüz yapılmayanlar

- İngilizce arayüz
- Windows için `.exe` paketi
- Mağazada yayımlamak için gizli imza anahtarı
