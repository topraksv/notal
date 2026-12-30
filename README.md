<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/brand/horizontal-dark.png">
  <img src="assets/brand/horizontal-light.png" alt="Notal" width="420">
</picture>

### Toplantı bitsin, notu hazır olsun.

**Teams ve Zoom toplantılarını kaydeder, kimin ne dediğini yazar,**
**konuları özetler, istenirse Claude ile düzeltir ve aksiyonları çıkarır.**

*A desktop meeting recorder for Windows and Mac. It records Teams and Zoom calls,
writes down who said what and sums up the topics. Speech recognition, speaker
separation and this summary all run on the user's own computer, in Turkish and
English. The user's own Claude account can correct the transcript and write the
decisions and action items.*

<a href="#kurulum"><img alt="Notal'ı kur" src="https://img.shields.io/badge/Notal'ı_kur-56644F?style=for-the-badge&logo=electron&logoColor=white"></a>

[![sürüm](https://img.shields.io/github/package-json/v/topraksv/notal?label=s%C3%BCr%C3%BCm&color=56644F)](CHANGELOG.md)
[![Windows 11](https://img.shields.io/badge/Windows-11-2A211C)](#kurulum)
[![macOS](https://img.shields.io/badge/macOS-Apple_silicon-2A211C?logo=apple&logoColor=white)](#mac)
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

Notal, Windows ve Mac için bir toplantı kayıt uygulamasıdır. Not alma işini üstlenir, toplantıdakiler konuşmaya odaklanır.

- **Kaydeder.** Teams ya da Zoom toplantısı başlayınca ekranın köşesinde kaydı başlatmayı sorar, toplantı bitince kendiliğinden durur. Görüntü, bilgisayar sesi ve mikrofon tek bir MP4 dosyasında toplanır.
- **Yazıya döker.** Toplantı sürerken konuşulanlar taslak olarak ekrana gelir, asıl transcript toplantı bitince çıkar. Konuşanlar seslerinden ayrılır, bir kez adlandırılan kişi sonraki toplantılarda tanınır.
- **Özetler.** Genel bakış, konular, kararlar, sahibi ve tarihiyle aksiyonlar, açık kalan sorular. Genel bakışı ve konuları yerel model, kalanını kullanıcının kendi Claude hesabı yazar.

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
<td align="center" width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/kayit-dark.png"><img src="assets/screenshots/kayit-light.png" alt="Kayıt sürerken ana ekran: süre, ses dalgası ve konuşulanların taslağı" width="410"></picture></td>
<td align="center" width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/transcript-dark.png"><img src="assets/screenshots/transcript-light.png" alt="Transcript sayfası: konuşanların adlarıyla sözleri ve Claude'un düzelttiği cümleler" width="410"></picture></td>
</tr>
<tr>
<td align="center"><b>Kayıt sürerken</b><br><sub>Süre, iki tarafın ses dalgası ve konuşulanların taslağı. Pencere kapatılınca kayıt bildirim alanında sürer.</sub></td>
<td align="center"><b>Kim ne dedi</b><br><sub>Tıklanan cümle videoyu o ana götürür. Sözler ve adlar yerinde düzeltilir, Claude'un değiştirdiği cümleler işaretlidir.</sub></td>
</tr>
<tr>
<td align="center" width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/hazirlik-dark.png"><img src="assets/screenshots/hazirlik-light.png" alt="Transcript hazırlanırken listede ve sayfada ilerleme çubuğu, kalan süre" width="410"></picture></td>
<td align="center" width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/ayarlar-dark.png"><img src="assets/screenshots/ayarlar-light.png" alt="Ayarlar: özetin kim tarafından yazılacağını seçen iki kart" width="410"></picture></td>
</tr>
<tr>
<td align="center"><b>Toplantı bitince</b><br><sub>Transcript hazırlanır, kalan süre ekranda görünür. Bu sırada yeni bir toplantı kaydedilebilir.</sub></td>
<td align="center"><b>Özet seçenekleri</b><br><sub>Yerel model, kullanıcının kendi Claude hesabı ya da ikisi birden.</sub></td>
</tr>
</table>

---

## Hızlı başvuru

| İşlem | Yer | Ne olur |
|---|---|---|
| **Kaydı başlatmak** | Kırmızı düğme ya da köşedeki soru | Notal toplantı başlayınca sorar. Kayıt toplantının ortasında da başlatılabilir |
| **Kimin ne dediğini görmek** | **Kayıt → Transcript** | Konuşanın adı, saati ve sözü görünür. Tıklanan satır videoyu o ana götürür |
| **Kararları ve aksiyonları görmek** | **Kayıt → Özet** | Genel bakış ve konular listelenir. Kararlar, aksiyonlar ve açık konular Claude bağlıysa gelir |
| **Transcript'i düzelttirmek** | **Kayıt → Transcript → Claude ile Düzelt ve Özetle** | Değişen cümleler işaretlenir, tek tek ya da topluca geri alınır |
| **Bir kaydı silmek** | Kayıt listesindeki çöp kutusu | Kayıt listeden hemen çıkar, birkaç saniye **Geri Al** denebilir. Sonra klasör Geri Dönüşüm Kutusu'na, Mac'te Çöp Sepeti'ne gider |
| **Ekiple paylaşmak** | **Özet → gönder simgesi** | E-posta ya da Teams mesajı metni hazırlanır, gönderimi kullanıcı yapar |
| **Eski bir kaydı yazıya dökmek** | **Dosyadan Ekle** ya da pencereye bırakma | Video ya da ses dosyası kopyalanır, aslı değişmez |
| **Yanlış yazılan bir adı düzeltmek** | Kelimeye tıklayıp **Hep böyle yaz** | Düzeltme sonraki toplantılara da uygulanır |
| **Sık geçen terimleri tanıtmak** | **Ayarlar → Transcript → Özel kelimeler** | Model bu listeyi konuşmayı dinlemeden önce okur |
| **Hızlı erişim** | Bildirim alanındaki simge, Mac'te menü çubuğundaki | Kaydı başlatma, bitirme, mikrofonu kapatma, son kaydı açma |
| **Dosyalara ulaşmak** | Kayıt klasörü | `kayıt.mp4`, `transcript.md`, `özet.md`, yazışma varsa `chat.md` |

Toplantının adı Teams'in yerel kaydından, Outlook takviminden ya da pencere başlığından alınır ve sonradan değiştirilebilir. Mac'te yalnızca pencere başlığına bakılır.

---

## Yerel çalışan modeller

Toplantılarda çoğu zaman gizli bilgi konuşulur, bu yüzden Notal sesi hiçbir sunucuya göndermez. Beş model de uygulamanın kurulu olduğu bilgisayarda çalışır:

| Model | Görevi | Çalıştığı birim | Lisans |
|---|---|---|---|
| pyannote segmentation 3.0 | Kimin ne zaman konuştuğunu bulur | CPU | MIT |
| WeSpeaker ResNet34-LM | Hangi sesin kime ait olduğunu bulur | CPU | CC-BY-4.0 |
| Whisper large-v3-turbo, [Türkçe ince ayarlı](https://huggingface.co/darkem0/whisperturbo-fp) (int8) | Transcript'i yazar | Kayıt bitince GPU | Apache-2.0 |
| [Zipformer v2, Türkçe](https://huggingface.co/oayk/zipformer-asr-turkish-v2) | Kayıt sürerken taslağı yazar, kayıt bitince sesi ikinci kez dinler | CPU | Apache-2.0 |
| Gemma 4 E2B (int4) | Genel bakışı ve konuları yazar | GPU | Apache-2.0 |

GPU hızlandırması OpenVINO ile yapılır ve [Intel GPU](https://docs.openvino.ai/2026/openvino-workflow/running-inference/inference-devices-and-modes/gpu-device.html) gerektirir (örnek: Iris Xe, Arc). Intel GPU bulunmayan bilgisayarda ve Mac'te bütün modeller CPU'da çalışır, transcript ve özet daha uzun sürer.

- **Görüşmeye yer bırakır.** Kayıt sürerken yalnız en küçük model çalışır, o da CPU'da. Ağır işler toplantı bitince başlar.
- **Kaldığı yerden sürer.** Her adım diske yazılır. Uygulama kapanırsa yarım kalan iş bir sonraki açılışta devam eder.
- **Kaydı korur.** Modeller ayrı bir süreçte çalışır. Biri takılırsa yeniden başlatılır, kayıt etkilenmez.
- **Disk dolarken uyarır.** Yer biterse görüntü kaydı durur, ses kaydı sürer.

### Hız

Süreler donanıma göre değişir. Aşağıdaki değerler şu örnek bilgisayarda ölçüldü: Intel Core i7-1185G7 CPU (4 çekirdek), Intel Iris Xe tümleşik GPU, 32 GB RAM, Windows 11.

| Ölçüm | Sonuç |
|---|---|
| Hazır bir video ya da ses dosyasını yazıya dökme | Ses süresinin yaklaşık beşte biri, 1 saatlik dosyada 11-13 dakika |
| Sesi ikinci kez dinleme | 12 dakikalık seste 43 saniye |
| Yazıya dökerken bellek kullanımı | Yaklaşık 2,3 GB |

Intel GPU bulunmayan ya da 16 GB RAM'li bir Windows bilgisayarında henüz ölçüm yapılmadı. Mac'te (Apple M4, 16 GB) yalnızca bir dakikalık kurgu bir konuşma denendi: modellerin açılması ve ikinci dinleme dahil 84 saniye sürdü, bütün kelimeler doğru çıktı. Bu ses bilgisayarda üretildi, gerçek bir toplantı daha zordur. İki kişinin okuduğu 35 saniyelik bir kayıtta özet dahil bütün işler 4 dakika sürdü.

### Doğruluk

Herkese açık ses kayıtlarıyla 24 Aralık 2026'da ölçüldü:

| Ses | Yanlış, eksik ya da fazla kelime |
|---|---|
| Metinden okunan Türkçe, 15 dakika | %6 |
| Metinden okunan İngilizce, 3 dakika | %4 |
| Karşılıklı doğal Türkçe konuşma, 31 dakika | %20 |

Bir saatlik bir konuşma kaydında sözlerin %92'si doğru kişiye yazıldı. Gürültü, uzak mikrofon ve üst üste konuşma hatayı artırır.

Claude iki metni karşılaştırıp düzeltince, bu konuşmaların dördünün ilk 4 dakikasında hata %16,8'den %13,8'e indi. Hoparlörden gelen ses mikrofona da girerse hata artar, kulaklık bunu önler. Notal yankıyı fark edince kulaklık önerir.

Doğal konuşma testindeki kişilerin bir kısmı modelin eğitiminde kullanılmış olabilir. Modelin geliştiricisinin teste ayırdığı iki konuşanda hata %19.

---

## Özet seçenekleri

Yerel model toplantının genel bakışını ve konularını yazar. Kararları, aksiyonları ve açık konuları kullanıcının kendi Claude hesabı çıkarır, çünkü yerel model bunlarda fazla hata yapıyordu. Claude ayarlar yapılırken kullanılmamış 8 kurgu toplantıda denendi (Sonnet, tek deneme):

| | Bulunan | Yazılanların doğruluğu |
|---|---|---|
| Aksiyon | %100 | %69 |
| Karar | %97 | %71 |
| Açık konu | %100 | %55 |

"Bulunan" sütunu toplantıda geçenlerin ne kadarının yakalandığını, "doğruluk" sütunu yazılanların ne kadarının gerçekten toplantıda geçtiğini gösterir. Tarihlerin %98'i doğruydu. Özet hata içerebilir, paylaşmadan önce kontrol edilmelidir.

### Transcript'in düzeltilmesi

Notal her Türkçe kaydı iki ayrı modele dinletir. Claude iki metni yan yana okur, anlama uyanı seçer ve düzeltmeyi Notal'a yollar. Notal her düzeltmeyi denetler: duyulana benzemeyen cümleyi, iki metinde de geçmeyen sayıyı ve olumluyu olumsuza çeviren değişikliği geri çevirir. Denetim her hatayı yakalayamaz. Düzeltilen cümle işaretlenir, önceki hâli görünür ve tek tıkla geri gelir. Kullanıcının elle düzelttiği cümlelere dokunulmaz.

### Claude bağlantısı

Her kullanıcı kendi Claude hesabını bağlar. Notal hesap bilgisi, şifre ya da API anahtarı istemez, Claude masaüstü uygulamasına küçük bir uzantı ekler.

1. Notal'ın ayarlarında **Claude hesabın** kartı seçilir ve **Bağla** düğmesine basılır.
2. Claude açılır ve Notal uzantısı için onay ister. Yükleme onaylanınca Notal bağlantıyı kendisi algılar.

Bundan sonra her transcript hazır olduğunda bildirim gelir. **Claude ile Düzelt ve Özetle** düğmesi Claude'u hazır bir mesajla açar. Kullanıcı mesajı gönderince düzeltmeler ve özet Notal'daki sayfaya kendiliğinden eklenir. Notal'ın yeni bir sürümü uzantıyı da değiştirdiyse **Bağla** düğmesine bir kez daha basılır.

Yükleme penceresi açılmazsa Claude'da Ayarlar → Uzantılar → gelişmiş ayarlar → **Uzantı yükle…** yolundan İndirilenler klasöründeki `Notal.mcpb` dosyası seçilir. Dosya hazırlandığı bilgisayarın klasör yollarını içerir, bu yüzden her kullanıcı onu kendi Notal'ından hazırlar.

---

## Gizlilik ve güvenlik

- **Ses ve görüntü bilgisayardan çıkmaz.** Transcript, konuşan ayrımı ve yerel özet internet olmadan da çalışır.
- **Claude seçilirse** özetlenen toplantının transcript'i ve sohbeti Claude'a gider. Uzantı kayıt klasöründeki bütün toplantıları listeleyebilir ve sorulan toplantıyı açabilir. Listede ad, tarih ve süre görünür. Kişisel planlarda metnin model eğitiminde kullanılması, hesabın gizlilik ayarına bağlıdır.
- **Tanınan sesler** yalnız uygulamanın kurulu olduğu bilgisayarda saklanır. Ayarlar'daki **Hepsini Unut** düğmesi tümünü siler.
- **Modeller sabitlenmiştir.** `npm run models` her dosyayı belli bir sürümden indirir ve SHA-256 özetini karşılaştırır. Konuşma modeli bu deponun [0.1.1 sürümünden](https://github.com/topraksv/notal/releases/tag/v0.1.1), ötekiler Hugging Face'ten gelir.
- **Arayüz kapalı bir kutudur.** Pencereler sandbox içinde, sıkı bir Content Security Policy ile çalışır ve dışarıdan hiçbir şey yüklemez.
- **Kendiliğinden ileti göndermez.** E-posta, Teams mesajı ve Claude isteği hazırlanır, gönderimi kullanıcı yapar.

Toplantı kaydetme ve metni başka bir servisle paylaşma kuralları şirkete göre değişir. Kullanmadan önce ilgili şirketin kurallarına bakılmalıdır.

---

## Tasarım

- **Logo:** ses dalgasının iki çubuğu N harfini kurar, aralarından bir yaprak çıkar. Çubuklar konuşan iki tarafı, yaprak konuşmadan büyüyen notu anlatır.
- **Cam:** paneller arkalarındaki ışığı kırar, arka plan yavaşça hareket eder. Kayıt sürerken ya da pencere arkadayken daha az kare çizer, ikisi birden olunca durur.
- **Palet:** adaçayı, amber ya da petrol, Ayarlar'dan seçilir. Açık ve koyu tema sistemi izler ya da Ayarlar'dan seçilir.
- **Hareket kapatılabilir,** arayüz Türkçe ve İngilizcedir.

---

## Kurulum

| Gereksinim | |
|---|---|
| İşletim sistemi | Windows 11 ya da macOS (Apple işlemcili bir Mac'te denendi) |
| Node.js | 24 ya da üstü |
| RAM | 16 GB ve üstü önerilir. Yazıya dökme 3 GB, yerel özet 6 GB boş bellek ister |
| GPU | İsteğe bağlı. Intel GPU varsa modeller onunla hızlanır (örnek: Iris Xe) |
| Disk | Modeller için 5 GB, GPU için derlenen kopyalar için 2 GB |

Notal'ı çalıştırmak için geliştiricinin yazılı izni gerekir, koşullar [Lisans](#lisans--license) bölümündedir. Komutlar Windows'ta ve Mac'te aynıdır.

```sh
git clone https://github.com/topraksv/notal.git
cd notal
npm ci
npm run models
npm start
```

Electron ilk `npm start` ile iner, bu yüzden ilk açılış daha uzun sürer. Yarıda kesilen model indirmesi aynı komutla kaldığı yerden sürer. Modeller her bilgisayarda GPU için bir kez derlenir, uygulama bunu ilk açılıştan sonra boştayken kendisi yapar.

Windows'ta toplantı algılama ve Zoom sohbeti PowerShell betikleriyle çalışır. Betik çalıştırmanın kapalı olduğu bilgisayarlarda bu iki özellik devre dışı kalır ve kayıt elle başlatılır. Notal bu ayarı aşmaya çalışmaz.

### Mac

İlk `npm start` proje klasöründe **Notal** adlı bir uygulama hazırlar ve onu açar. Sonraki açılışlarda bu uygulamaya çift tıklamak yeter. Diskte ek yer tutmaz.

macOS her izni ilk kullanımda bir kez sorar. Bu yüzden ilk toplantıdan önce kısa bir deneme kaydı başlatılmalıdır:

1. **Ekran ve Sistem Sesi Kaydı:** görüntü ve toplantı pencerelerinin adları için. Sistem Ayarları → Gizlilik ve Güvenlik bölümünde Notal açılır, ardından Notal kapatılıp yeniden başlatılır.
2. **Mikrofon** ve **bilgisayar sesi:** iki soruya da izin verilir. Cevap gecikirse kayıt yine başlar: o ana kadar yalnızca mikrofon kaydedilir, görüntü ve bilgisayar sesi cevaptan sonra katılır.
3. **Bildirimler:** özetin hazır olduğunu ve kayıttaki sorunları haber vermek için.
4. **İndirilenler klasörü:** yalnız Claude bağlanırken, uzantı dosyasını oraya koymak için.

`npm ci` Electron'un yeni bir sürümünü getirirse uygulama yeniden hazırlanır ve macOS izinleri bir kez daha sorar.

| | Windows | Mac |
|---|---|---|
| Kayıt, transcript, özet, düzeltme, paylaşma, Claude bağlantısı | var | var |
| Teams ve Zoom toplantısını kendiliğinden görme | var | var |
| Toplantının adı | Teams'in kaydı, Outlook takvimi ya da pencere başlığı | Pencere başlığı |
| Teams ve Zoom sohbetini kaydın yanına ekleme | var | yok, macOS bunlar için ayrı izinler ister |
| Toplantı penceresini kayıtta büyütme | var | yok, pencere elle büyütülür |
| Modellerin çalıştığı birim | Intel GPU varsa GPU | CPU |

Mac'te toplantı algılama Zoom'un yerine geçen bir deneme uygulamasıyla sınandı, gerçek bir Teams ya da Zoom görüşmesinde henüz denenmedi.

### Güncelleme

Notal bildirim alanından (Mac'te menü çubuğundan) kapatılır, ardından proje klasöründe şu komutlar çalıştırılır:

```sh
git pull
npm ci
npm run models
npm start
```

`npm run models` yalnızca değişen dosyaları indirir. Kayıtlar ve ayarlar başka klasörlerde durur, güncelleme onları değiştirmez.

### Geliştirme

```sh
npm test
npm run lint
npm run models -- --check
npm run test:models
```

İlk ikisi GitHub'a gönderilen her değişiklikte Windows'ta ve Mac'te çalışır. Üçüncü komut model dosyalarını SHA-256 özetleriyle karşılaştırır. Dördüncüsü uygulamayı gerçek modellerle açar, iki kişinin okuduğu kısa bir kaydı ekler ve çıkan transcript ile özeti denetler. GitHub'da elle başlatılan `models` iş akışı bunu iki sistemde de yapar.

| Yer | Sorumluluk |
|---|---|
| `src/main/` | Ana süreç. `main.mjs` toplantıyı görünce sorar, kaydı başlatıp bitirir. `live.mjs` taslağı, `jobs.mjs` toplantı sonrası işleri yürütür. `library.mjs` kayıt klasörlerini, `record.mjs` ile `corrections.mjs` düzeltmeleri tutar. `mac.mjs` Mac'teki uygulamayı hazırlar |
| `src/window/` | Pencereler. `recorder.mjs` ve `encoder-worker.mjs` görüntü ile sesi MP4'e yazar, `page.mjs` kaydın sayfasını, `calendar.mjs` tarih seçiciyi, `glass.mjs` camı çizer. Arka plan ve ortak parçalar `src/kit/ui/` altındadır |
| `src/shared/` | Ana sürecin ve pencerelerin ortak kullandıkları: metinler, kalite seçenekleri, logo |
| `src/transcribe/` | Modeller ve ayrı süreçleri. `transcribe.mjs` sesi pencerelere bölüp yazdırır, `people.mjs` konuşanları ayırır, `phrases.mjs` ikisini cümlelere dönüştürür, `notes.mjs` ile `gemma.mjs` özeti çıkarır |
| `src/meeting/` | Teams ve Zoom'dan okunanlar. `tracker.mjs` ile `detector.ps1` (Mac'te `detector.js`) süren toplantıyı ve penceresini bulur, `teams.mjs` sohbeti yerel cache'ten, `zoom.mjs` açık panelden alır |
| `src/claude/` | Claude masaüstü uygulamasına verilen uzantı. `heard.mjs` bir düzeltmenin sese uyup uymadığını denetler |
| `tools/` | Model indirme, logo ve ikon üretimi |

Bir toplantı kaçırılırsa sebebi `%APPDATA%\Notal\algilama.log` dosyasında yazar (Mac'te `~/Library/Application Support/Notal/algilama.log`). Her kaydın sonunda yazılan ve kaybolan kare sayısı da oradadır.

Windows'ta saniyede 60 kare iki ayara bağlıdır. Windows 11 arkada kalan pencerelerin zamanlayıcısını kabalaştırır, bu yüzden `detector.ps1` kayıt boyunca uygulama için tam zamanlayıcı ister. `main.mjs` içindeki `WebRtcAllowWgcUsingTexture` ise görüntüyü GPU'da tutar. İkincisi Chromium'da deneyseldir, Electron yükseltildiğinde kare hızı yeniden ölçülmelidir.

---

## Lisans / License

**Proprietary, all rights reserved.** © 2026 Ömer Toprak Şavlı.

Kaynak, şeffaflık ve inceleme için görünürdür, açık kaynak değildir. Yazılı izin olmadan çalıştırma, kopyalama, değiştirme, dağıtma ya da ticari kullanım hakkı vermez. Tam koşullar [LICENSE](LICENSE) içinde. Modeller ve bağımlılıklar kendi lisanslarına tabidir. Modellerin testindeki ses kaydı (`tests/models/iki ses.m4a`) Google'ın [FLEURS](https://huggingface.co/datasets/google/fleurs) kümesindendir (CC BY 4.0), cümleler kırpılıp art arda dizilmiştir.
