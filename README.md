<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/brand/horizontal-dark.png">
  <img src="assets/brand/horizontal-light.png" alt="Notal" width="420">
</picture>

### Toplantı bitsin, notu hazır olsun.

**Teams ve Zoom toplantını kaydeder, kimin ne dediğini yazar,**
**özetini, kararlarını ve aksiyonlarını bilgisayarında çıkarır.**

*A desktop meeting recorder for Windows. It records Teams and Zoom calls,
writes down who said what while the meeting is still running, and turns it into
a summary with decisions and action items. Speech recognition, speaker
separation and the local summary all run on the laptop itself, in Turkish and
English.*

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

<sub>Ekranlar uygulamanın kendisi, içlerindeki toplantılar uydurma. Görseller sistem temana göre açık ya da koyu çıkar.</sub>

</div>

---

## Notal ne yapar?

Toplantıda ya konuşursun ya not alırsın. İkisini birden yapmaya çalışınca akşama elinde yarım cümleler kalır, "bunu kim üstlenmişti?" sorusu da ertesi güne. Notal not alma işini üstüne alır.

- **Kaydeder.** Toplantı başlayınca köşede sorar, bitince kendiliğinden durur. Görüntü, bilgisayarın sesi ve mikrofonun tek videoda toplanır.
- **Yazar.** Transcript toplantı sürerken oluşur. Konuşanlar sesinden ayrılır, bir kez ad verdiğin kişiyi sonraki toplantılarda da tanır.
- **Özetler.** Genel bakış, konular, kararlar, sahibi ve tarihiyle aksiyonlar, açık kalan sorular. İstersen bu bilgisayardaki model yazar, istersen kendi Claude hesabın.

Adı "not al"dan gelir. Hesap açtırmaz, abonelik istemez, toplantına bot sokmaz.

---

## İş başında

<table>
<tr>
<td align="center" colspan="2"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/aksiyonlar-dark.png"><img src="assets/screenshots/aksiyonlar-light.png" alt="Özetin devamı: kararlar, sahibi ve tarihiyle aksiyonlar, açık konular" width="840"></picture></td>
</tr>
<tr>
<td align="center" colspan="2"><b>Kararlar ve aksiyonlar</b><br><sub>Her satırın sağındaki saat, konuşmada geçtiği ana götürür. Sahibini, tarihini ve metnini yerinde değiştirirsin.</sub></td>
</tr>
<tr>
<td align="center" width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/kayit-dark.png"><img src="assets/screenshots/kayit-light.png" alt="Kayıt sürerken ana ekran: süre, ses dalgası ve hareketli arka plan" width="410"></picture></td>
<td align="center" width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/transcript-dark.png"><img src="assets/screenshots/transcript-light.png" alt="Transcript sayfası: video oynatıcı ve konuşanların adlarıyla sözleri" width="410"></picture></td>
</tr>
<tr>
<td align="center"><b>Kayıt sürerken</b><br><sub>Süre, iki tarafın ses dalgası ve o ana kadar yazılan kısım. Pencereyi kapatsan da bildirim alanında sürer.</sub></td>
<td align="center"><b>Kim ne dedi</b><br><sub>Cümleye tıkla, video o ana gitsin. Yanlış yazılanı yerinde düzelt, adı bir kez yaz.</sub></td>
</tr>
<tr>
<td align="center" width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/hazirlik-dark.png"><img src="assets/screenshots/hazirlik-light.png" alt="Transcript hazırlanırken listede ilerleme çubuğu" width="410"></picture></td>
<td align="center" width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/ayarlar-dark.png"><img src="assets/screenshots/ayarlar-light.png" alt="Ayarlar: özetin kim tarafından yazılacağını seçen iki kart" width="410"></picture></td>
</tr>
<tr>
<td align="center"><b>Toplantı bitince</b><br><sub>Kalan kısım tamamlanır, çubuk ne kadar kaldığını söyler. Bu sırada başka bir toplantıya girebilirsin.</sub></td>
<td align="center"><b>Özeti kim yazsın?</b><br><sub>Bu bilgisayardaki model ya da kendi Claude hesabın. İkisini birden de seçebilirsin.</sub></td>
</tr>
</table>

---

## Nereye bakacaksın?

| İhtiyacın | Gideceğin yer | Bulacakların |
|---|---|---|
| **Kaydı başlatmak** | Kırmızı düğme ya da köşedeki soru | Toplantı başlayınca kendisi sorar, ortasında da başlatabilirsin |
| **Kim ne dedi?** | **Kayıt → Transcript** | Konuşanın adı, saati ve sözü. Tıklayınca video o ana gider |
| **Ne kararlaştırdık?** | **Kayıt → Özet** | Genel bakış, konular, kararlar, aksiyonlar ve açık konular |
| **Ekibe yollamak** | **Özet → gönder simgesi** | E-posta ya da Teams mesajı olarak hazır metin. Göndermek sana kalır |
| **Eski bir kaydı yazdırmak** | **Dosyadan ekle** ya da pencereye bırak | Video ve ses dosyaları kopyalanır, aslına dokunulmaz |
| **Yanlış yazılan bir ad** | Kelimeye tıkla, **Hep böyle yaz** | Düzeltme sonraki toplantılara da uygulanır |
| **Ekipte sık geçen terimler** | **Ayarlar → Özel kelimeler** | Model dinlemeden önce bu listeyi okur |
| **Hızlı erişim** | Bildirim alanındaki simge | Kaydı başlat, bitir, mikrofonu kapat, son kaydı aç |
| **Dosyaların kendisi** | Kayıt klasörü | `kayıt.mp4`, `transcript.md`, `özet.md`, yazışıldıysa `chat.md` |

Toplantının adını Teams'in yerel kaydından, Outlook takviminden ya da pencere başlığından alır, beğenmezsen tıklayıp değiştirirsin.

---

## Neden cihazda?

Toplantı, şirketin en az yazılı ve en çok sır taşıyan yeridir. Notal bu yüzden sesi hiçbir sunucuya yollamaz. Dört model de bilgisayarda çalışır:

| Model | İşi | Çalıştığı yer | Lisans |
|---|---|---|---|
| pyannote segmentation 3.0 | Kim ne zaman konuşuyor | İşlemci | MIT |
| WeSpeaker ResNet34-LM | Hangi ses kime ait | İşlemci | CC-BY-4.0 |
| Whisper large-v3-turbo, [Türkçe ince ayarlı](https://huggingface.co/darkem0/whisperturbo-fp) (int8) | Konuşmayı yazıya çevirir | Kayıt sürerken işlemci, bitince Intel ekran kartı | Apache-2.0 |
| Gemma 4 E2B (int4) | Özet, konular, kararlar, aksiyonlar | Intel ekran kartı, yoksa işlemci | Apache-2.0 |

- **Toplantıyı yavaşlatmaz.** Kayıt sürerken modeller işlemcinin iki çekirdeğiyle çalışır, ekran kartı görüşmeye kalır.
- **Yarım kalmaz.** Her adım diske yazılır. Uygulama kapanırsa iş bir sonraki açılışta kaldığı yerden sürer.
- **Kaydı riske atmaz.** Modeller ayrı bir süreçte çalışır. Biri takılırsa kapatılıp yeniden açılır, kayıt etkilenmez.
- **Disk dolarken uyarır.** Yer biterse görüntüyü bırakıp sesi yazmayı sürdürür.

### Ne kadar doğru yazar?

Herkese açık kayıtlarda ölçüldü, 24 Aralık 2026:

| Ses | Yanlış, eksik ya da fazla kelime |
|---|---|
| Metinden okunan Türkçe, 15 dakika | %6 |
| Metinden okunan İngilizce, 3 dakika | %4 |
| Karşılıklı doğal Türkçe konuşma, 31 dakika | %20 |

Bir saatlik konuşmada sözlerin %92'si doğru kişiye yazıldı. Gürültü, uzak mikrofon ve üst üste konuşma hatayı artırır. Doğal konuşma testindeki kişilerin bir kısmı modelin eğitiminde kullanılmış olabilir. Modeli eğiten kişinin teste ayırdığı iki konuşanda hata %19.

---

## Özeti kim yazsın?

Bilgisayardaki model taslak çıkarır, Claude daha iyisini yazar. Ayar yapılırken kullanılmamış 8 uydurma toplantıda iki yolun sonucu şöyle (Claude tarafında Sonnet, tek deneme):

| | Bu bilgisayardaki model | Claude |
|---|---|---|
| Bulunan aksiyon | %76 | %100 |
| Yazdığı aksiyonların doğrusu | %70 | %69 |
| Bulunan karar | %61 | %97 |
| Yazdığı kararların doğrusu | %51 | %71 |
| Bulunan açık konu | %58 | %100 |
| Yazdığı açık konuların doğrusu | %50 | %55 |
| Doğru tarih | %70 | %98 |

İki yolda da özeti yapay zekâ yazar ve hata yapabilir. Göndermeden önce kontrol et.

### Claude'u bağlamak

Herkes kendi Claude hesabını kullanır. Notal hesap, şifre ya da API anahtarı istemez, Claude masaüstü uygulamasına küçük bir uzantı verir.

1. Ayarlar'da **Claude hesabın** kartını seç, **Bağla**'ya bas.
2. Claude açılıp Notal uzantısını sorunca yüklemeyi onayla. Notal bağlantıyı kendisi fark eder.

Bundan sonra transcript hazır olunca bildirim gelir. **Claude ile özetle** dediğinde Claude hazır bir mesajla açılır, mesajı sen gönderirsin, özet Notal'daki sayfaya kendiliğinden düşer.

Yükleme penceresi çıkmazsa Claude'da Ayarlar → Uzantılar → gelişmiş ayarlar → **Uzantı yükle…** ile İndirilenler klasöründeki `Notal.mcpb` dosyasını seç. Dosya o bilgisayarın yollarını taşır, herkes kendi Notal'ından hazırlar.

---

## Gizlilik ve güvenlik

- **Ses ve görüntü bilgisayardan çıkmaz.** Transcript, konuşan ayrımı ve yerel özet internet olmadan da çalışır.
- **Claude'u seçersen** okuttuğun toplantının transcript'i ve sohbeti Claude'a gider. Eklenti kayıt klasöründeki bütün toplantıları listeleyebilir ve sorduğun toplantıyı açabilir; listede ad, tarih ve süre görünür. Kişisel planlarda metnin model eğitiminde kullanılması hesabının gizlilik ayarına bağlıdır.
- **Tanınan sesler** yalnız bu bilgisayarda durur. Ayarlar'daki **Hepsini unut** düğmesi hepsini siler.
- **Modeller sabitlenmiştir.** `npm run models` her dosyayı belli bir sürümden indirir ve SHA-256 özetini karşılaştırır. Konuşma modeli bu deponun [whisper-tr-1](https://github.com/topraksv/notal/releases/tag/whisper-tr-1) sürümünden, ötekiler Hugging Face'ten gelir.
- **Arayüz kapalı bir kutudur.** Pencereler sandbox içinde, sıkı bir Content Security Policy ile çalışır ve dışarıdan hiçbir şey yüklemez.
- **Uygulama hiçbir şeyi senin adına göndermez.** E-posta, Teams mesajı ve Claude isteği hazırlanır, göndermek hep sende.

Toplantıyı kaydetmenin ve metnini başka bir servise vermenin kuralları şirkete göre değişir. Kaydetmeden önce kendi şirketininkine bak.

---

## Tasarım

- **Logo:** ses dalgasının iki çubuğu N harfini kurar, aralarından bir yaprak çıkar. Çubuklar konuşan iki tarafı, yaprak konuşmadan büyüyen notu anlatır.
- **Cam:** paneller arkalarındaki ışığı kırar, arka plan yavaşça hareket eder. Kayıt sürerken ya da pencere arkadayken daha az kare çizer, ikisi birden olunca durur.
- **Palet:** mürekkep, kiremit ve adaçayı. Açık ve koyu tema sistemi izler ya da Ayarlar'dan seçilir.
- **Hareket kapatılabilir,** arayüz Türkçe ve İngilizcedir.

---

## Kurulum

> **Windows 11** ve **Node 24 ya da üstü** gerekir. Intel işlemcili, 16 GB ve üstü bellekli bir dizüstü önerilir. Modeller diskte 5 GB, ekran kartı için derlenmiş kopyaları 2 GB tutar.

```powershell
git clone https://github.com/topraksv/notal.git
cd notal
npm ci
npm run models
npm start
```

Electron ilk `npm start` ile iner, bu yüzden ilk açılış daha uzun sürer. Yarıda kesilen model indirmesi aynı komutla kaldığı yerden sürer. Modeller ekran kartı için bilgisayar başına bir kez derlenir, uygulama bunu ilk açılıştan sonra boştayken kendisi yapar.

Toplantı algılama ve Zoom sohbeti PowerShell betikleriyle çalışır. Betiklerin kapalı olduğu bir bilgisayarda ikisi devre dışı kalır, kaydı elle başlatırsın. Notal bu ayarı aşmaya çalışmaz.

### Güncelleme

Önce Notal'ı bildirim alanından kapat, sonra klasöründe şunları çalıştır:

```powershell
git pull
npm ci
npm run models
```

`npm run models` yalnızca değişen dosyaları indirir. Kayıtların ve ayarların başka klasörlerde durduğu için güncelleme onlara dokunmaz.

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

Saniyede 60 kare iki ayara bağlıdır. Windows 11 arkada kalan pencerelerin zamanlayıcısını kabalaştırır, bu yüzden `detector.ps1` kayıt boyunca uygulama için tam zamanlayıcı ister. `main.mjs` içindeki `WebRtcAllowWgcUsingTexture` ise görüntüyü ekran kartında tutar. İkincisi Chromium'da deneyseldir, Electron yükseltilirse kare hızını yeniden ölç.

---

## Lisans / License

**Proprietary, all rights reserved.** © 2026 Ömer Toprak Şavlı.

Kaynak, şeffaflık ve inceleme için görünürdür, açık kaynak değildir. Yazılı izin olmadan çalıştırma, kopyalama, değiştirme, dağıtma ya da ticari kullanım hakkı vermez. Tam koşullar [LICENSE](LICENSE) içinde. Modeller ve bağımlılıklar kendi lisanslarına tabidir.
