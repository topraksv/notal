# Değişiklik Kaydı

Her sürümde neyin değiştiği, en yeni üstte. Sürüm numarası `package.json` içindeki `version`'dır. 1.0'a kadar yeni yetenekler ortadaki sayıyı, düzeltmeler sondaki sayıyı artırır.

## 0.5.0

Kayıt saati büyüdü, bayraklar geri geldi.

### Güncelleme

1. Notal bildirim alanından kapatılır.
2. Proje klasöründe `git pull` çalıştırılır. Bu sürümde paketler ve modeller değişmedi, `npm ci` ve `npm run models` gerekmez.
3. Notal yeniden açılır. Claude bağlıysa yeniden bağlamak gerekmez.

### Kayıt ve transcript

- Kayıt sayfasındaki saat büyüdü, toplantının yanından bir bakışta okunuyor.
- "Bu kim?" kutusu boş açılıyor. Şimdiki ad listede ilk sırada ve işaretli, yeni bir ad için eskisini silmek gerekmiyor.

### Ayarlar

- Türkçe ve English'in yanında bayrakları var.
- "Hepsini Unut" basılı tutunca siliyor, erken bırakınca hiçbir şey silinmiyor.

### Görünüm

- Seçim göstergesi giderken uzuyor, varınca yerine oturuyor. Biten işin onayı çizilerek geliyor.
- Düğme ve başlıkların yazımı öbür uygulamalarla aynı: "Kaydı Başlat", "Klasörü Aç".

## 0.4.0

Notal artık Mac'te de çalışıyor ve işareti yeniden çizildi.

### Güncelleme

1. Notal bildirim alanından kapatılır.
2. Proje klasöründe `git pull` çalıştırılır. Bu sürümde paketler ve modeller değişmedi, `npm ci` ve `npm run models` gerekmez.
3. Notal yeniden açılır. Claude bağlıysa yeniden bağlamak gerekmez.

### Mac

- Toplantı kaydı, canlı yazı, transcript ve ikinci dinleme Mac'te de çalışıyor. Önceden transcript hiç başlamıyordu, canlı yazı boş kalıyordu.
- Teams ya da Zoom toplantısı başlayınca Notal Mac'te de soruyor, toplantı bitince kayıt kendiliğinden duruyor.
- İlk açılışta proje klasöründe Notal adlı bir uygulama hazırlanıyor. İzin soruları ve bildirimler artık bu adla geliyor.
- İzin sorusu cevap beklerken de kayıt başlıyor, görüntü ve bilgisayar sesi cevaptan sonra katılıyor. Ekran izni yoksa Notal nereden açılacağını söylüyor.
- "Mac açılınca arka planda başlat" ve Claude bağlantısı Mac için de hazır.
- Pencere kapandıktan sonra Dock'taki simgeye tıklayınca yeniden açılıyor.
- Teams ve Zoom sohbeti ile takvimdeki toplantı adı Mac'te alınmıyor.

### Kayıt ve paylaşma

- "Kopyala" ve "Notları paylaş" metni yeniden panoya koyuyor. Önceden panoya hiçbir şey gelmiyordu.
- Bazı yeni AMD ve Intel işlemcilerde transcript ilk cümleleri tekrar yazıyordu, artık yazmıyor.
- Yalnızca özet modeli eksikse transcript ve canlı yazı yine çalışıyor, Notal eksik olanı söylüyor.

### Görünüm

- Pencerede, açılışta, kayıt sorusunda, bildirim alanında ve görev çubuğunda yeni işaret var. Yaprağın damarı küçük boylarda da seçiliyor.
- Kayıt sürerken ses yükselince işaretin iki yanında birer çubuk daha beliriyor.

## 0.3.0

Üç renk paleti geliyor ve cam yüzeyler istenirse düz çiziliyor. Kayıtlar tek tıkla siliniyor, 6 saniye içinde geri alınabiliyor. Aksiyon tarihleri Notal'ın kendi takviminden seçiliyor.

### Güncelleme

1. Notal bildirim alanından kapatılır.
2. Proje klasöründe `git pull` çalıştırılır. Bu sürümde paketler ve modeller değişmedi, `npm ci` ve `npm run models` gerekmez.
3. Notal yeniden açılır. Claude bağlıysa yeniden bağlamak gerekmez.

Eski kayıtlar ve ayarlar olduğu gibi açılır.

### Görünüm

- Ayarlar'da Adaçayı, Amber ve Petrol renk paletleri var. Kayıt sorusu ve bildirim alanı menüsü de seçilen paleti kullanıyor.
- "Saydamlığı azalt" cam yüzeyleri düz renkle çiziyor.
- Dil seçiminde bayrak yok, yalnızca dilin adı yazıyor.
- Bildirim alanı menüsünün içeriği menünün tam genişliğini kullanıyor. Önceden daha dar çiziliyordu.
- Kenar çubuğundaki uyarı iki satıra kadar yazılıyor. Önceden tek satırda kesiliyordu.
- Kalan süredeki sayı ile "dk" aynı satırda kalıyor.
- Canlı yazı açıkken çıkan bir uyarı pencerenin altında kesilmiyor, hata uyarıların önünde yazıyor.
- Uyarı dururken bir kayıt açılınca liste yerinde kalıyor. Önceden bir satır aşağı kayıyordu.
- Seçilen yazı işletim sisteminin mavisi yerine seçili paletin rengiyle boyanıyor.

### Kayıtlar

- Bir kayıt tek tıkla siliniyor, ikinci bir onay istenmiyor. 6 saniye boyunca "Geri al" ya da Ctrl+Z kaydı geri getiriyor, sonra klasör Geri Dönüşüm Kutusu'na gidiyor.
- Bir kayıt silindikten sonraki yarım saniyede gelen ikinci tıklama sayılmıyor, yerine kayan kayıt silinmiyor.
- İşlenirken adı değişen bir kayıt silinince klasörü de siliniyor. Önceden silindi yazıyor, klasör yerinde kalıyordu.

### Transcript

- Düzeltilen cümlenin yanındaki işaret son kelimenin yanında kalıyor, tek başına alt satıra düşmüyor.
- İki satırlık bir cümle düzeltilirken her satırın kendi çerçevesi var.

### Özet

- Özeti olmayan kayıtta iki özet düğmesi yan yana duruyor.
- Özetin kaynak satırı sütunun kenarlarıyla hizalı.
- "Notları paylaş" penceresi ve cümlenin önceki hâlini gösteren pencere sayfanın sütunundan taşmıyor.
- Bir aksiyonun tarihi Notal'ın kendi takviminden seçiliyor. Takvimde klavyeyle de gezilebiliyor.
- "Notları paylaş" açıkken Enter'a basınca e-posta seçiliyor: metin panoya kopyalanıyor ve e-posta penceresi açılıyor.
- Claude'a bağlanırken "Bağla" düğmesi beklediğini ve bağlandığını kendi üstünde gösteriyor.

## 0.2.0

Transcript iki ayrı dinlemeyle çıkıyor, Claude ikisini karşılaştırıp düzeltebiliyor. Kayıt sırasında bilgisayar daha az yoruluyor.

### Güncelleme

1. Notal bildirim alanından kapatılır, proje klasöründe sırayla `git pull`, `npm ci` ve `npm run models` çalıştırılır. Yeni taslak modeli 82 MB'tır.
2. Claude bağlıysa Ayarlar'da **Bağla** düğmesine bir kez daha basılır, çünkü Notal uzantısı da yenilendi.

Eski kayıtlar ve ayarlar olduğu gibi açılır.

### Transcript

- Konuşulanlar toplantı sürerken taslak olarak ekrana geliyor. Asıl transcript toplantı bitince çıkıyor.
- Türkçe kayıtlar ikinci bir modelle bir kez daha dinleniyor. Claude iki metni karşılaştırıp yanlış duyulan yerleri düzeltiyor.
- Notal her düzeltmeyi ses, sayı ve olumsuzluk açısından denetliyor. Düzeltilen cümle işaretleniyor, tek tek ya da topluca geri alınıyor.
- Eski kayıtlar da transcript yenilenmeden ikinci kez dinletilebiliyor.
- Hoparlörden gelen ses mikrofona girerse Notal kulaklık öneriyor.

### Özet

- Yerel model genel bakışı ve konuları yazıyor. Kararları, aksiyonları ve açık konuları artık yalnız Claude çıkarıyor, çünkü yerel model bunlarda fazla hata yapıyordu.

### Kayıtlar ve performans

- Kayıtlar listeden silinebiliyor. Klasör Geri Dönüşüm Kutusu'na gidiyor.
- Virüs tarayıcısı gibi bir program kayıt dosyasını kısa süre tuttuğunda kayıt artık hata vermiyor.
- Kayıt sürerken yalnız en küçük model, CPU'da çalışıyor. Ağır modeller toplantı bitince başlıyor.

### Kaynak kod

- Toplantıyı algılayan ve sohbeti okuyan kod `src/meeting` altında birleşti, küçük modüller kullanıldıkları dosyalara taşındı.
- Kullanılmayan seçenekler ve iki kez yapılan işler kaldırıldı.
- Kod denetimi ESLint 10'a, GitHub Actions adımları Node 24 kullanan sürümlere geçti.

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
