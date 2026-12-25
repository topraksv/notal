# Değişiklik Kaydı

Her sürümde neyin değiştiği, en yeni üstte. Sürüm numarası `package.json` içindeki `version`'dır. Yeni bir yetenek küçük sürümü, bir düzeltme yamayı, kullanıcının bir işlem yapmasını gerektiren değişiklik büyük sürümü artırır.

## 0.1.1

Transcript doğal konuşmada daha az kelime atlıyor, toplantı sorusu ve ayarlar sadeleşti.

### Güncelleme

Notal bildirim alanından kapatılır, proje klasöründe sırayla `git pull`, `npm ci` ve `npm run models` çalıştırılır. Yeni konuşma modeli 0,8 GB'tır. Eski modelin klasörü silinebilir: `models/OpenVINO/whisper-large-v3-turbo-int8-ov`.

### Transcript

- Konuşmayı yazan model Türkçe ince ayarlı olanla değişti.
- Video oynarken konuşulan satır yeniden işaretleniyor ve liste onu izliyor. 0.1.0'da bu bozuktu.

### Arayüz

- Toplantı sorusunda pencere seçenekleri açık bir listede duruyor, uzun adlar pencereyi taşırmıyor.
- Toplantı sorusundaki düğmeler, seçilecek pencere yokken de çalışıyor.
- Ayarlardaki ve bildirimlerdeki metinler kısaldı, aynı işi yapan düğmeler her yerde aynı adı ve rengi taşıyor.
- Anahtarlar, sekmeler ve pencereler klavye ve ekran okuyucu için adlandırıldı.

### Performans ve güvenlik

- Kayıt açıkken arka plan daha az kare çiziyor, cam paneller yalnız fare yakınındayken yenileniyor.
- Eski modellerin GPU için derlenmiş kopyaları diskten siliniyor.
- Pencerelere yalnız kaydın gerektirdiği izinler veriliyor.

### Kaynak kod

- Dosyalar `src/main`, `src/window` ve `src/shared` olarak ayrıldı, kullanılmayan kod kaldırıldı.
- Her gönderide kod denetimi ve testler koşuyor.

## 0.1.0

İlk sürüm. Teams ve Zoom toplantılarını kaydeder, yerel modellerle yazıya döker ve özetler.

### Kayıt

- Toplantı başlayınca Notal köşede sorar, toplantı bitince kayıt kendiliğinden durur.
- Görüntü, bilgisayar sesi ve mikrofon tek MP4'e yazılır. 2K, Full HD, HD ve 480p, saniyede 30 ya da 60 kare seçilir.
- Teams ve Zoom sohbetinde yazılanlar kaydın yanına eklenir.
- Başka yerde kaydedilmiş video ve ses dosyaları pencereye bırakılarak eklenir.

### Transcript

- Kayıt sürerken yerel modelle yazılır, toplantı bitince kalan kısmı tamamlanır.
- Konuşanlar sesinden ayrılır. Bir kez adlandırılan kişi sonraki toplantılarda adıyla yazılır.
- Türkçe konuşmanın arasına giren İngilizce cümleler İngilizce yazılır.
- Transcript ve özetteki her şey tıklayınca düzeltilir. "Hep böyle yaz" seçilen düzeltme sonraki toplantılara da uygulanır.

### Özet

- Özet, konular, kararlar, aksiyonlar ve açık konular yerel modelle ya da kullanıcının kendi Claude hesabıyla çıkarılır. Toplantı sohbetinde yazılanlar da özete girer.
- Kararlar ve aksiyonlar e-posta ya da Teams mesajı olarak hazırlanır, gönderimi kullanıcı yapar.

### Arayüz ve kurulum

- Açık ve koyu tema, Türkçe ve İngilizce arayüz, bildirim alanı menüsü.
- `npm run models` modelleri sabit sürümleriyle indirir ve her dosyayı doğrular.
