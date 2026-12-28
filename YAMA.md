# MediaShizu sürüm notları

## 1.2.0

- **Daha sonra indir:** indirme, seçilen saatte kendiliğinden başlar. Listede "Başlama: 02:00" yazar, "Şimdi başlat" ile beklemeden de başlatılır. Program kapanıp açılsa da kayıt durur.
- **Android'de bilinmesi gereken:** saat gelince telefonu bir alarm uyandırır. Android 12 ve sonrasında başlama gecikebilir. Telefon yeniden başlatılırsa indirme MediaShizu açılınca başlar. Bütün gece uyuyan bir telefonda henüz denenmedi.

## 1.1.0

- **Ön ayarlara ek seçenekler:** bir ön ayara `--limit-rate 2M --embed-chapters` gibi yt-dlp seçenekleri yazılabilir. Hız sınırı, yeniden deneme, bekleme, biçim sıralaması, birleştirme biçimi, bölüm işaretleri ve IPv4 için on seçenek kabul edilir. Komut çalıştıran veya dosya seçen seçenekler kabul edilmez.
- **Güncelleme uygulamaları:** APK'nın içindeki sürüm artık sürüm sayfasındakiyle aynı yazılır, Obtainium gibi uygulamalar yeni sürümü doğru tanır. Nasıl kurulacağı README'de.

## 1.0.1

### Sponsor bölümleri

- FFmpeg ile ffprobe bilgisayarda ayrı klasörlerdeyse de sponsor bölümleri atlanabilir. Eskiden ffprobe kurulu olduğu halde bulunamıyordu.

### Altyazı

- Listelerde, takip edilen listelerde, ön ayarlarda ve tek dokunuşla indirmede seçilen dil videoda bölgesel adla duruyorsa da eklenir: İngilizce seçiliyken "en" yoksa "en-US" veya "en-GB" altyazısı alınır. Yine tek bir altyazı iner, otomatik altyazılar kullanılmaz.

### Dil

- İngilizce arayüzde Türkçe kalan yazılar çevrildi: başlığı olmayan içeriklerin yedek adları, raporun içindeki "[gizlendi]" gibi sözler, konsol ve başlatma yazıları, Android'in başlatma hatası.
- Dosya adına yazılan sözler ("ses", "- Durum" gibi) indirmenin eklendiği dildedir ve o indirmede hep aynı kalır. Eskiden inmiş dosyaların adı değişmez.

## 1.0.0

- **İngilizce arayüz:** Ayarlar'daki "Dil" seçeneğiyle Sistem, Türkçe veya English seçilir, seçim hemen uygulanır. "Sistem" tarayıcının veya telefonun diline uyar, başka dillerde Türkçe açılır.
- Uyarılar, hata yazıları, tanılama raporu, tarihler ve sayılar da seçilen dilde görünür. Sitelerin kendi hata yazıları çevrilmez.
- Android'de bildirimler, widget ve açılış yazıları telefonun diline uyar.
- **Ön ayarlar:** kalite veya ses biçimi, altyazı ve etiket seçimlerini bir adla sakla, indirirken tek dokunuşla seç. Biri varsayılan olabilir: hazır seçili gelir ve tek dokunuşla indirmede kullanılır. Bağlı telefon ön ayarları kullanabilir ama değiştiremez.
- **Dosya adı ve klasör:** dosya adının başına yükleyen veya tarih eklenebilir, inenler siteye ya da yükleyene göre alt klasörlere ayrılabilir. Ayarlar'da canlı örnek görünür. Varsayılan ad değişmedi, seçim yalnızca sonradan eklenen indirmelere uygulanır.
- **Biçimi kendin seç:** tek videoda sitenin sunduğu görüntü ve ses biçimleri çözünürlük, kare hızı, kodek ve yaklaşık boyutla listelenir, istediğin ikisi birleştirilir. Aynı videonun farklı biçimleri yan yana saklanır.
- **Sponsor bölümlerini atla:** YouTube videolarındaki sponsor bölümleri kesilebilir. Varsayılan olarak kapalıdır, çünkü açıkken SponsorBlock adlı bağımsız hizmete bağlanır. ffprobe ister, kesitlerde uygulanmaz.
- **Özel indirme:** açıkken biten indirme listede, kayıtta ve tanılama raporunda yer almaz, dosyası klasörde kalır. Bağlı telefonda kullanılamaz.
- Altyazı dili listelerde ve takip edilen listelerde de seçilebilir, olan videolara eklenir. Etiket ekleme seçimi tek bir indirme için değiştirilebilir.
- Kaydedilmemiş ayar değişikliklerinden "Vazgeç" ile dönülebilir.

## 0.9.0

- **Sadeleşti:** uygulama artık yalnızca indirme, dinleme ve dönüştürme üzerine. Shizu sekmesi, gardırop ve seviyeler, yıl özeti, kart, sticker, ses efektleri, uyku zamanlayıcısı, zil sesi, GIF, kar ve havai fişek kaldırıldı.
- Dinleme süresi ve indirme günlüğü artık tutulmaz.
- Daha önce hazırladığın zil sesi, GIF ve efektli ses dosyaları listede kalır.
- Android'in geri tuşu oynatıcıyı yeniden kapatır (0.8.1'de bozulmuştu).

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
- Tanılama raporu başlıkları ve dosya yollarını da gizler.
