<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/brand/horizontal-dark.png">
  <img src="assets/brand/horizontal-light.png" alt="Notal" width="420">
</picture>

### Toplantı bitsin, notu hazır olsun.

**Teams ve Zoom toplantılarını kaydeder, kimin ne dediğini yazar,**
**özeti, kararları ve aksiyonları yerel yapay zekâ modelleriyle çıkarır.**

*A desktop meeting recorder for Windows. It records Teams and Zoom calls,
writes down who said what while the meeting is still running, and turns it into
a summary with decisions and action items. Speech recognition, speaker
separation and the local summary all run on the user's own computer, in Turkish
and English.*

<a href="#kurulum"><img alt="Notal'ı kur" src="https://img.shields.io/badge/Notal'ı_kur-56644F?style=for-the-badge&logo=electron&logoColor=white"></a>

[![sürüm](https://img.shields.io/github/package-json/v/topraksv/notal?label=s%C3%BCr%C3%BCm&color=56644F)](CHANGELOG.md)
[![Windows 11](https://img.shields.io/badge/Windows-11-2A211C)](#kurulum)
[![Electron 45](https://img.shields.io/badge/Electron-45-2A211C?logo=electron&logoColor=9FEAF9)](https://www.electronjs.org/)
[![OpenVINO](https://img.shields.io/badge/OpenVINO-2026-2A211C?logo=intel&logoColor=white)](https://docs.openvino.ai/)
[![Node 24](https://img.shields.io/badge/Node-24-2A211C?logo=nodedotjs&logoColor=5FA04E)](#kurulum)
[![Proprietary](https://img.shields.io/badge/license-proprietary-56644F)](LICENSE)

<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/ozet-dark.png">
  <img src="assets/screenshots/ozet-light.png" alt="Bir toplantının sayfası: solda kayıtlar, sağda video oynatıcı ve altında toplantının özeti" width="860">
</picture>

<sub>Ekran görüntüleri uygulamadan alındı, içlerindeki toplantılar kurgudur.</sub>

</div>

---

## Notal ne yapar?

Notal, Windows için bir toplantı kayıt uygulamasıdır. Not alma işini üstlenir, toplantıdakiler konuşmaya odaklanır.

- **Kaydeder.** Teams ya da Zoom toplantısı başlayınca ekranın köşesinde kaydı başlatmayı sorar, toplantı bitince kendiliğinden durur. Görüntü, bilgisayar sesi ve mikrofon tek bir MP4 dosyasında toplanır.
- **Yazıya döker.** Transcript toplantı sürerken oluşur. Konuşanlar seslerinden ayrılır, bir kez adlandırılan kişi sonraki toplantılarda tanınır.
- **Özetler.** Genel bakış, konular, kararlar, sahibi ve tarihiyle aksiyonlar, açık kalan sorular. Özeti yerel model ya da kullanıcının kendi Claude hesabı yazar.

Adı "not al"dan gelir. Hesap, abonelik ya da toplantıya katılan bir bot gerektirmez.

---

## Ekranlar

<table>
<tr>
<td align="center" colspan="2"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/aksiyonlar-dark.png"><img src="assets/screenshots/aksiyonlar-light.png" alt="Özetin devamı: kararlar, sahibi ve tarihiyle aksiyonlar, açık konular" width="840"></picture></td>
</tr>
<tr>
<td align="center" colspan="2"><b>Kararlar ve aksiyonlar</b><br><sub>Her satırın sağındaki saat, videoyu o konunun geçtiği ana götürür. Sahip, tarih ve metin yerinde düzenlenir.</sub></td>
</tr>
<tr>
<td align="center" width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/kayit-dark.png"><img src="assets/screenshots/kayit-light.png" alt="Kayıt sürerken ana ekran: süre, ses dalgası ve hareketli arka plan" width="410"></picture></td>
<td align="center" width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/transcript-dark.png"><img src="assets/screenshots/transcript-light.png" alt="Transcript sayfası: video oynatıcı ve konuşanların adlarıyla sözleri" width="410"></picture></td>
</tr>
<tr>
<td align="center"><b>Kayıt sürerken</b><br><sub>Süre, iki tarafın ses dalgası ve o ana kadar yazılan kısım. Pencere kapatılınca kayıt bildirim alanında sürer.</sub></td>
<td align="center"><b>Kim ne dedi</b><br><sub>Tıklanan cümle videoyu o ana götürür. Yanlış yazılan yerler ve konuşan adları yerinde düzeltilir.</sub></td>
</tr>
<tr>
<td align="center" width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/hazirlik-dark.png"><img src="assets/screenshots/hazirlik-light.png" alt="Transcript hazırlanırken listede ilerleme çubuğu" width="410"></picture></td>
<td align="center" width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/ayarlar-dark.png"><img src="assets/screenshots/ayarlar-light.png" alt="Ayarlar: özetin kim tarafından yazılacağını seçen iki kart" width="410"></picture></td>
</tr>
<tr>
<td align="center"><b>Toplantı bitince</b><br><sub>Kalan kısım tamamlanır, çubuk kalan süreyi gösterir. Bu sırada yeni bir toplantı kaydedilebilir.</sub></td>
<td align="center"><b>Özet seçenekleri</b><br><sub>Yerel model, kullanıcının kendi Claude hesabı ya da ikisi birden.</sub></td>
</tr>
</table>

---

## Hızlı başvuru

| İşlem | Yer | Ne olur |
|---|---|---|
| **Kaydı başlatmak** | Kırmızı düğme ya da köşedeki soru | Notal toplantı başlayınca sorar. Kayıt toplantının ortasında da başlatılabilir |
| **Kimin ne dediğini görmek** | **Kayıt → Transcript** | Konuşanın adı, saati ve sözü görünür. Tıklanan satır videoyu o ana götürür |
| **Kararları ve aksiyonları görmek** | **Kayıt → Özet** | Genel bakış, konular, kararlar, aksiyonlar ve açık konular listelenir |
| **Ekiple paylaşmak** | **Özet → gönder simgesi** | E-posta ya da Teams mesajı metni hazırlanır, gönderimi kullanıcı yapar |
| **Eski bir kaydı yazıya dökmek** | **Dosyadan ekle** ya da pencereye bırakma | Video ya da ses dosyası kopyalanır, aslı değişmez |
| **Yanlış yazılan bir adı düzeltmek** | Kelimeye tıklayıp **Hep böyle yaz** | Düzeltme sonraki toplantılara da uygulanır |
| **Sık geçen terimleri tanıtmak** | **Ayarlar → Özel kelimeler** | Model bu listeyi konuşmayı dinlemeden önce okur |
| **Hızlı erişim** | Bildirim alanındaki simge | Kaydı başlatma, bitirme, mikrofonu kapatma, son kaydı açma |
| **Dosyalara ulaşmak** | Kayıt klasörü | `kayıt.mp4`, `transcript.md`, `özet.md`, yazışma varsa `chat.md` |

Toplantının adı Teams'in yerel kaydından, Outlook takviminden ya da pencere başlığından alınır ve sonradan değiştirilebilir.

---

## Yerel çalışan modeller

Toplantılarda çoğu zaman gizli bilgi konuşulur, bu yüzden Notal sesi hiçbir sunucuya göndermez. Dört model de uygulamanın kurulu olduğu bilgisayarda çalışır:

| Model | Görevi | Çalıştığı birim | Lisans |
|---|---|---|---|
| pyannote segmentation 3.0 | Kimin ne zaman konuştuğunu bulur | CPU | MIT |
| WeSpeaker ResNet34-LM | Hangi sesin kime ait olduğunu bulur | CPU | CC-BY-4.0 |
| Whisper large-v3-turbo, [Türkçe ince ayarlı](https://huggingface.co/darkem0/whisperturbo-fp) (int8) | Konuşmayı yazıya çevirir | Kayıt sürerken CPU, kayıt bitince GPU | Apache-2.0 |
| Gemma 4 E2B (int4) | Özeti, kararları ve aksiyonları çıkarır | GPU | Apache-2.0 |

GPU hızlandırması OpenVINO ile yapılır ve [Intel GPU](https://docs.openvino.ai/2026/openvino-workflow/running-inference/inference-devices-and-modes/gpu-device.html) gerektirir (örnek: Iris Xe, Arc). Intel GPU bulunmayan bilgisayarda bütün modeller CPU'da çalışır, transcript ve özet daha uzun sürer.

- **Görüşmeye yer bırakır.** Kayıt sürerken modeller CPU'da iki iş parçacığıyla çalışır, GPU görüşmeye kalır.
- **Kaldığı yerden sürer.** Her adım diske yazılır. Uygulama kapanırsa yarım kalan iş bir sonraki açılışta devam eder.
- **Kaydı korur.** Modeller ayrı bir süreçte çalışır. Biri takılırsa yeniden başlatılır, kayıt etkilenmez.
- **Disk dolarken uyarır.** Yer biterse görüntü kaydı durur, ses kaydı sürer.

### Hız

Süreler donanıma göre değişir. Aşağıdaki değerler şu örnek bilgisayarda ölçüldü: Intel Core i7-1185G7 CPU (4 çekirdek), Intel Iris Xe tümleşik GPU, 32 GB RAM, Windows 11.

| Ölçüm | Sonuç |
|---|---|
| Hazır bir video ya da ses dosyasını yazıya dökme | Ses süresinin yaklaşık beşte biri, 1 saatlik dosyada 11-13 dakika |
| Toplantı sürerken transcript'in gecikmesi | Ortalama 22 saniye, aynı bilgisayarda Zoom görüşmesi açıkken 72 saniye |
| Yazıya dökerken bellek kullanımı | Yaklaşık 2,3 GB |

Intel GPU bulunmayan ya da 16 GB RAM'li bir bilgisayarda henüz ölçüm yapılmadı.

### Doğruluk

Herkese açık ses kayıtlarıyla 24 Aralık 2026'da ölçüldü:

| Ses | Yanlış, eksik ya da fazla kelime |
|---|---|
| Metinden okunan Türkçe, 15 dakika | %6 |
| Metinden okunan İngilizce, 3 dakika | %4 |
| Karşılıklı doğal Türkçe konuşma, 31 dakika | %20 |

Bir saatlik bir konuşma kaydında sözlerin %92'si doğru kişiye yazıldı. Gürültü, uzak mikrofon ve üst üste konuşma hatayı artırır.

Doğal konuşma testindeki kişilerin bir kısmı modelin eğitiminde kullanılmış olabilir. Modelin geliştiricisinin teste ayırdığı iki konuşanda hata %19.

---

## Özet seçenekleri

Yerel model taslak düzeyinde bir özet çıkarır, Claude daha eksiksiz sonuç verir. İki seçenek, ayarlar yapılırken kullanılmamış 8 kurgu toplantıda karşılaştırıldı (Claude için Sonnet, tek deneme):

| | Yerel model (Gemma 4 E2B) | Claude (Sonnet) |
|---|---|---|
| Bulunan aksiyon | %76 | %100 |
| Yazılan aksiyonların doğruluğu | %70 | %69 |
| Bulunan karar | %61 | %97 |
| Yazılan kararların doğruluğu | %51 | %71 |
| Bulunan açık konu | %58 | %100 |
| Yazılan açık konuların doğruluğu | %50 | %55 |
| Doğru tarih | %70 | %98 |

"Bulunan" satırları toplantıda geçenlerin ne kadarının yakalandığını, "doğruluk" satırları yazılanların ne kadarının gerçekten toplantıda geçtiğini gösterir. Özet her iki seçenekte de hata içerebilir, paylaşmadan önce kontrol edilmelidir.

### Claude bağlantısı

Her kullanıcı kendi Claude hesabını bağlar. Notal hesap bilgisi, şifre ya da API anahtarı istemez, Claude masaüstü uygulamasına küçük bir uzantı ekler.

1. Notal'ın ayarlarında **Claude hesabın** kartı seçilir ve **Bağla** düğmesine basılır.
2. Claude açılır ve Notal uzantısı için onay ister. Yükleme onaylanınca Notal bağlantıyı kendisi algılar.

Bundan sonra her transcript hazır olduğunda bildirim gelir. **Claude ile özetle** düğmesi Claude'u hazır bir mesajla açar. Kullanıcı mesajı gönderince özet Notal'daki sayfaya kendiliğinden eklenir.

Yükleme penceresi açılmazsa Claude'da Ayarlar → Uzantılar → gelişmiş ayarlar → **Uzantı yükle…** yolundan İndirilenler klasöründeki `Notal.mcpb` dosyası seçilir. Dosya hazırlandığı bilgisayarın klasör yollarını içerir, bu yüzden her kullanıcı onu kendi Notal'ından hazırlar.

---

## Gizlilik ve güvenlik

- **Ses ve görüntü bilgisayardan çıkmaz.** Transcript, konuşan ayrımı ve yerel özet internet olmadan da çalışır.
- **Claude seçilirse** özetlenen toplantının transcript'i ve sohbeti Claude'a gider. Uzantı kayıt klasöründeki bütün toplantıları listeleyebilir ve sorulan toplantıyı açabilir. Listede ad, tarih ve süre görünür. Kişisel planlarda metnin model eğitiminde kullanılması, hesabın gizlilik ayarına bağlıdır.
- **Tanınan sesler** yalnız uygulamanın kurulu olduğu bilgisayarda saklanır. Ayarlar'daki **Hepsini unut** düğmesi tümünü siler.
- **Modeller sabitlenmiştir.** `npm run models` her dosyayı belli bir sürümden indirir ve SHA-256 özetini karşılaştırır. Konuşma modeli bu deponun [0.1.1 sürümünden](https://github.com/topraksv/notal/releases/tag/v0.1.1), ötekiler Hugging Face'ten gelir.
- **Arayüz kapalı bir kutudur.** Pencereler sandbox içinde, sıkı bir Content Security Policy ile çalışır ve dışarıdan hiçbir şey yüklemez.
- **Kendiliğinden ileti göndermez.** E-posta, Teams mesajı ve Claude isteği hazırlanır, gönderimi kullanıcı yapar.

Toplantı kaydetme ve metni başka bir servisle paylaşma kuralları şirkete göre değişir. Kullanmadan önce ilgili şirketin kurallarına bakılmalıdır.

---

## Tasarım

- **Logo:** ses dalgasının iki çubuğu N harfini kurar, aralarından bir yaprak çıkar. Çubuklar konuşan iki tarafı, yaprak konuşmadan büyüyen notu anlatır.
- **Cam:** paneller arkalarındaki ışığı kırar, arka plan yavaşça hareket eder. Kayıt sürerken ya da pencere arkadayken daha az kare çizer, ikisi birden olunca durur.
- **Palet:** mürekkep, kiremit ve adaçayı. Açık ve koyu tema sistemi izler ya da Ayarlar'dan seçilir.
- **Hareket kapatılabilir,** arayüz Türkçe ve İngilizcedir.

---

## Kurulum

| Gereksinim | |
|---|---|
| İşletim sistemi | Windows 11 |
| Node.js | 24 ya da üstü |
| RAM | 16 GB ve üstü önerilir. Yazıya dökme 3 GB, yerel özet 6 GB boş bellek ister |
| GPU | İsteğe bağlı. Intel GPU varsa modeller onunla hızlanır (örnek: Iris Xe) |
| Disk | Modeller için 5 GB, GPU için derlenen kopyalar için 2 GB |

Notal'ı çalıştırmak için geliştiricinin yazılı izni gerekir, koşullar [Lisans](#lisans--license) bölümündedir.

```powershell
git clone https://github.com/topraksv/notal.git
cd notal
npm ci
npm run models
npm start
```

Electron ilk `npm start` ile iner, bu yüzden ilk açılış daha uzun sürer. Yarıda kesilen model indirmesi aynı komutla kaldığı yerden sürer. Modeller her bilgisayarda GPU için bir kez derlenir, uygulama bunu ilk açılıştan sonra boştayken kendisi yapar.

Toplantı algılama ve Zoom sohbeti PowerShell betikleriyle çalışır. Betik çalıştırmanın kapalı olduğu bilgisayarlarda bu iki özellik devre dışı kalır ve kayıt elle başlatılır. Notal bu ayarı aşmaya çalışmaz.

### Güncelleme

Notal bildirim alanından kapatılır, ardından proje klasöründe şu komutlar çalıştırılır:

```powershell
git pull
npm ci
npm run models
```

`npm run models` yalnızca değişen dosyaları indirir. Kayıtlar ve ayarlar başka klasörlerde durur, güncelleme onları değiştirmez.

### Geliştirme

```powershell
npm test
npm run lint
npm run models -- --check
```

Üçüncü komut model dosyalarını SHA-256 özetleriyle karşılaştırır. İlk ikisi GitHub'a gönderilen her değişiklikte de çalışır.

| Yer | Sorumluluk |
|---|---|
| `src/main/` | Ana süreç. `main.mjs` toplantıyı görünce sorar, kaydı başlatıp bitirir. `jobs.mjs` ve `live.mjs` transcript ile özeti sıraya koyar, `library.mjs` ve `record.mjs` kayıt klasörlerini ve düzeltmeleri tutar |
| `src/window/` | Pencereler. `recorder.mjs` ve `encoder-worker.mjs` görüntü ile sesi MP4'e yazar, `page.mjs` kaydın sayfasını, `backdrop.mjs` ve `glass.mjs` arka plan ile camı çizer |
| `src/shared/` | İki tarafın birlikte kullandıkları: metinler, kalite seçenekleri, ilerleme hesabı, logo |
| `src/transcribe/` | Modeller ve ayrı süreçleri. `transcribe.mjs` sesi pencerelere bölüp yazdırır, `people.mjs` konuşanları ayırır, `notes.mjs` ile `gemma.mjs` özeti çıkarır |
| `src/detect/` | Mikrofonu kullanan toplantı uygulamasını, penceresini ve takvimdeki adını bulur |
| `src/chat/` | Teams sohbetini yerel cache'ten, Zoom sohbetini açık panelden okur |
| `src/claude/` | Claude masaüstü uygulamasına verilen uzantı |
| `tools/` | Model indirme, logo ve ikon üretimi |

Bir toplantı kaçırılırsa sebebi `%APPDATA%\Notal\algilama.log` dosyasında yazar. Her kaydın sonunda yazılan ve kaybolan kare sayısı da oradadır.

Saniyede 60 kare iki ayara bağlıdır. Windows 11 arkada kalan pencerelerin zamanlayıcısını kabalaştırır, bu yüzden `detector.ps1` kayıt boyunca uygulama için tam zamanlayıcı ister. `main.mjs` içindeki `WebRtcAllowWgcUsingTexture` ise görüntüyü GPU'da tutar. İkincisi Chromium'da deneyseldir, Electron yükseltildiğinde kare hızı yeniden ölçülmelidir.

---

## Lisans / License

**Proprietary, all rights reserved.** © 2026 Ömer Toprak Şavlı.

Kaynak, şeffaflık ve inceleme için görünürdür, açık kaynak değildir. Yazılı izin olmadan çalıştırma, kopyalama, değiştirme, dağıtma ya da ticari kullanım hakkı vermez. Tam koşullar [LICENSE](LICENSE) içinde. Modeller ve bağımlılıklar kendi lisanslarına tabidir.
