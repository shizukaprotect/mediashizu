# Mega yama: 0.7.0 ve 0.7.1

Önce eklentiler (0.7.0), en son güvenlik (0.7.1). Durum: ⬜ bekliyor, ✅ bitti.

## Bölüm 1: Eklentiler (0.7.0)

| # | Eklenti | Ne yapar | Durum |
| --- | --- | --- | --- |
| 1 | Gerçek saat | Shizu'nun denizinde sabah olur, gün batar, gece yıldızlar çıkar | ✅ |
| 2 | Kış | Aralık, ocak ve şubatta kar yağar | ✅ |
| 3 | Yılbaşı | 31 Aralık akşamı ve 1 Ocak'ta havai fişek | ✅ |
| 4 | Uykucu Shizu | Gece yarısından sonra kartında uyur, dokununca uyanır | ✅ |
| 5 | Arkadaşlar | Sırtında lastik ördek veya penguen taşır | ✅ |
| 6 | Favoriler | Kalp, favori süzgeci. "Bitenleri temizle" favorileri silmez | ✅ |
| 7 | Karışık ve tekrar | Oynatıcıda karışık çalma ve tek kaydı tekrarlama | ✅ |
| 8 | Shizu'nun Yılı | Kaydırmalı yıl özeti ve paylaşılan kart | ✅ |
| 9 | Dans videosu | Shizu'nun şarkınla dansından 15 saniyelik durum videosu | ✅ |
| 10 | Sticker | Shizu'nun o anki halini arka plansız resim yapar | ✅ |
| 11 | Ana ekran widget'ı | Android'de ilerlemeyi gösterir, dokununca uygulamayı açar | ✅ |

## Bölüm 2: Güvenlik (0.7.1)

| # | Bulgu | Önem | Düzeltme | Durum |
| --- | --- | --- | --- | --- |
| 1 | APK hata ayıklama kipinde derleniyor, USB ile bağlanan biri uygulama verisini okuyabilir | Yüksek | Hata ayıklama kapalı sürüm | ✅ |
| 2 | APK'nın test imza anahtarı ve parolası depoda | Yüksek | Gizli anahtar desteği, anahtar yoksa uyarı | 🟡 depo sahibi anahtarı eklemeli |
| 3 | Android'de inen yt-dlp güncellemesinin özeti denetlenmiyor | Yüksek | SHA-256 denetimi | ✅ |
| 4 | Bilgisayardaki başka kullanıcı hesapları arayüze girebiliyor | Yüksek | Tek kullanımlık giriş bağlantısı ve çerez | ✅ |
| 5 | Sahte video dosyası FFmpeg'e başka yerel dosyaları okutabilir (denenen güncel FFmpeg bunu zaten engelliyor, eski sürümler için ek önlem) | Düşük | Yalnızca bilinen medya biçimleri | ✅ |
| 6 | Bağlı telefon veya kötü niyetli liste ev ağındaki cihazlara istek attırabilir | Orta | Özel ağ adresleri engeli | ✅ |
| 7 | İnen dosya arayüzün adresinde sayfa olarak açılabilir | Orta | Yalnızca ses, video ve resim gösterilir, gerisi iner | ✅ |
| 8 | Android köprüsü istenen her yolu paylaşabilir | Orta | Yalnızca MediaShizu klasörü | ✅ |
| 9 | Android'de sayfadan her tür bağlantı açılabilir | Orta | Yalnızca http ve https | ✅ |
| 10 | Yavaş bağlantılar sunucuyu meşgul tutabilir | Orta | Zaman aşımı ve bağlantı sınırı | ✅ |
| 11 | Telefon bağlantısı açık unutulabilir | Orta | 12 saat sonra kendiliğinden kapanır | ✅ |
| 12 | İndirme geçmişi dosyası diğer kullanıcılarca okunabilir | Orta | Yalnızca sahibi okur | ✅ |
| 13 | Başka siteden gelen istekler yalnızca özel başlıkla ayrılıyor | Düşük | Origin ve Sec-Fetch-Site denetimi | ✅ |
| 14 | Bazı tarayıcı koruma başlıkları eksik | Düşük | CORP, COOP, Permissions-Policy, sıkı CSP | ✅ |
| 15 | GitHub iş akışı gereğinden geniş yetkili | Orta | En az yetki | ✅ |
| 16 | GitHub eylemleri değiştirilebilir etiketle çağrılıyor | Orta | Değişmez sürüm özeti | ✅ |
| 17 | İnen APK doğrulanamıyor | Düşük | SHA256SUMS dosyası | ✅ |
| 18 | Güvenlik açığı bildirme yolu yok | Düşük | SECURITY.md | ✅ |

## Bilerek ertelenenler

- **Şarkı sözleri:** dinlediğin şarkının adını başka bir sunucuya göndermek gerekir. "Ara sunucu yok" sözüne ters.
- **Hesap ve bulut eşitleme:** sunucu, parola ve kişisel veri saklamak gerekir.
- **Adlandırılmış çalma listeleri:** favoriler oturduktan sonra.
