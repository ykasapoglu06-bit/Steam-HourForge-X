<img align="right" src="ui/logo.png" alt="" width="76">

# Steam HourForge X 4.0 — Desktop Edition

[![Windows için indir](https://img.shields.io/badge/Windows_x64-İndir-154d77?style=for-the-badge&logo=windows)](https://github.com/ykasapoglu06-bit/Steam-HourForge-X/releases/latest)
![Downloads](https://img.shields.io/github/downloads/ykasapoglu06-bit/Steam-HourForge-X/total)

Üst çubuktan **Studio**’yu aç. Hesapları grupla, haftalık takvimi kaydet, oyunları filtrele ve sonuçları raporla. **Koruma** bölümünden ayarları ve geçmişi aktarabilirsin. Telefonda kontrol için güvenilir ağda QR kodunu okut, sertifika parmak izini ve onay kodunu karşılaştır.

[Yol haritası](docs/ROADMAP.md) · [Değişiklikler](docs/CHANGELOG.md) · [Tanıtım](docs/HourForge.gif)

![Studio · Haftalık program](docs/schedule-tr.png)

Windows x64 için Setup.exe dosyasını çalıştırın veya taşınabilir sürümü kullanın. Güncellemeden önce tepsi menüsünden çıkın. Sağlık bölümünde Ultra Eco, oyun modu, kısayollar, bildirimler ve sistem ölçümleri yer alır. Analiz bölümünde Steam Wrapped raporu oluşturabilirsiniz. Günlük yedekler data/automatic-backups altında tutulur. Oturumlar yedeğe dahil edilmez.

**Steam oyunlarına saat hedefi koy, kalan kart haklarını takip et ve hesaplarını bilgisayarından yönet.**

Türkçe · [English](README.md) · [Steam HourForge X sitesi ve demo](https://ykasapoglu06-bit.github.io/Steam-HourForge-X/)

[![Build and test](https://github.com/ykasapoglu06-bit/Steam-HourForge-X/actions/workflows/ci.yml/badge.svg)](https://github.com/ykasapoglu06-bit/Steam-HourForge-X/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/ykasapoglu06-bit/Steam-HourForge-X)](https://github.com/ykasapoglu06-bit/Steam-HourForge-X/releases/latest)
[![MIT license](https://img.shields.io/badge/license-MIT-58d5ff)](LICENSE)
[![Interface EN / TR / DE](https://img.shields.io/badge/interface-English%20%2F%20T%C3%BCrk%C3%A7e%20%2F%20Deutsch-007bff)](README.tr.md)

**[Windows sürümünü indir](https://github.com/ykasapoglu06-bit/Steam-HourForge-X/releases/latest)** · [Windows kurulumu](#windowsta-başla) · [Hata bildir](https://github.com/ykasapoglu06-bit/Steam-HourForge-X/issues/new?template=bug_report.yml) · [Özellik öner](https://github.com/ykasapoglu06-bit/Steam-HourForge-X/issues/new?template=feature_request.yml)

![Steam HourForge X masaüstü paneli, örnek hesaplar](docs/desktop-4-tr.png)

Portal 2’yi 2 saat 30 dakika oynadıysan 4 saatlik hedefe 90 dakika kalır. Steam toplam süreyi 4 saat olarak bildirdiğinde HourForge oyunu sıradan çıkarır.

**Kurulumsuz dene.** [Güncel kaynak ZIP’ini](https://github.com/ykasapoglu06-bit/Steam-HourForge-X/archive/refs/heads/main.zip) çıkar ve `docs/demo.html` dosyasını tarayıcıda aç. Örnek süreyi ilerleterek Steam’e giriş yapmadan hedeflerin nasıl çalıştığını görebilirsin. Windows paketinde Node.js hazır gelir.

## Neler yapabilirsin?

| Özellik | Davranış |
| --- | --- |
| Saat öncelikleri | Yıldız verdiğin oyunları her grupta tut; diğer oyunları boş yerlerde sırayla çalıştır. |
| Önce kart | Kart hakkı olan oyunları tek tek çalıştır; haklar bitince saat sırasına dön. |
| Çoklu hesap | En fazla 20 yerel hesap kaydında ayrı giriş, oturum, kütüphane ve ayarlar kullan. |
| Şifre veya QR ile giriş | Steam hesap adı ve şifrenle ya da QR koduyla bağlan. Steam isterse doğrulamayı tamamla. |
| Kütüphane ve keşif | Kütüphaneni yükle, herkese açık profilleri ara, eksik oyunu App ID veya mağaza bağlantısıyla ekle. |
| Sıra görünümü | Aktif grubu, sıradaki grubu ve tam sırayı gör. Oyun listelerini gerektiğinde genişlet. |
| Başarım düzenleyicisi | İlerlemeyi oku; Windows SAM işleminde değiştirmek istediğin eksikleri seçip açıkça onayla. |
| Profil kısayolları | Steam fotoğrafı, SteamID64, Steam2 ID ve özel profil yolunu gör; Steam ve beş hesap hizmetini aç. |
| Yerel tercihler | Hesap etiketi, öncelikler, grup süresi ve dil seçimi hatırlanır. |

## Windows ile başlatma ve kaynak kullanımı

**Hesaplar → Windows ile başlat** seçeneği, geçerli Windows kullanıcısının Başlangıç klasörüne bir kısayol ekler. Ayarı sistem tepsisindeki HourForge menüsünden de değiştirebilirsin. Yeni kurulumlarda varsayılan olarak kapalıdır. Klasörü taşımadan önce bu ayarı kapatıp yeni konumda aç. Windows başlangıç uygulamalarında devre dışı bıraktıysan oradan da etkinleştir.

Oturum açtığında panel görünür. Geçerli kayıtlı girişi olan etkin hesaplar bağlanır. Bağlantısını kestiğin hesaplar kapalı, duraklattıkların duraklatılmış kalır. Ayar yedeği Steam oturumu içermez. Farklı bir bilgisayarda her hesap kartında **Giriş yap** seçeneğini kullan.

Pencereyi küçülttüğünde veya tepsiye indirdiğinde panel düşük bellek moduna geçer. Bildirimler açıksa panel 15 saniyede bir yalnızca bildirimleri kontrol eder. Kapalıysa panelin düzenli sorguları durur. Masaüstüne döndüğünde panel hemen yenilenir.

## Kütüphane ve oyun sırası

**Büyük kütüphaneler.** Kütüphanede ve profil sonuçlarında sayfa başına 60 oyun, tam sıralamada 40 grup gösterilir. Aralık menüsüyle doğrudan bir sayfaya geçebilirsin. Arama tüm sayfaları tarar. Bir sıra sonucuna tıklayınca eşleşen ilk grup açılır.

**Neden 32 oyun?** [ArchiSteamFarm kaynak kodu](https://github.com/JustArchiNET/ArchiSteamFarm/blob/6706b43dd2315a80d2bd03169a75400803c8443f/ArchiSteamFarm/Steam/Integration/ArchiHandler.cs#L53-L56) bu sayıyı Steam ağına bağlıyor. Kaynak bağımsız bir projedir. Valve’ın herkese açık belgelerinde bu sayıyı doğrulayamadık. Uygulamadaki **Hakkında** bölümünden teknik kaynağa ve Steam kurallarına ulaşabilirsin.

[4.969 grupluk örnek](docs/desktop-large-queue.png) · [Performans ölçümleri](docs/RELEASE_CHECKS.md)

**Steam hesabı için risk.** [Steam Abonelik Sözleşmesi’nin 4. bölümü](https://store.steampowered.com/subscriber_agreement/?l=turkish#4) oyun süresini yapay olarak artıran otomasyonu yasaklar. Valve hesabını kısıtlayabilir veya kapatabilir. Grup sınırı bu riski ortadan kaldırmaz.

- **Kütüphane → Listem** bölümüne her hesap için 5.000 oyun kaydedebilirsin. Oyun kimlikleri bu cihazdaki tarayıcı profilinde tutulur. Liste yıldızlarını veya oyun bildirimlerini değiştirmez. Ayar yedeğine dahil edilmez.
- **Tam sıralama** bölümünden oyunun adını ya da AppID değerini ara. Sonuca tıkladığında oyunun ilk bulunduğu grup açılır. Doluluk çubuğu yıldızlı, diğer ve boş yerleri gösterir. Kütüphanede **Bekleyenler** filtresini kullanabilirsin.
- Her grup en fazla 32 oyundan oluşur. 32 oyunu yıldızlarsan diğerlerine yer kalmaz. Ayarlardaki sayısal `games` listesi 5.000 kimliğe kadar desteklenir. Mevcut `ALL` seçeneğinde böyle bir liste sınırı yoktur.
- [Görünüm önizlemesi](docs/desktop-themes.png) · [Sıralama önizlemesi](docs/desktop-queue.png)

- Sağ üstten **Mini panel** açıldığında pencere üstte kalır. Hesap seçebilir, sırayı duraklatabilir ve en yakın hedefi izleyebilirsin. Pencerenin çarpısı uygulamayı sistem tepsisine indirir. Tamamen kapatmak için **Programı kapat** veya tepside **Çıkış** seç.
- Paletten sistem, koyu, açık, OLED, orman, menekşe, yüksek kontrast veya özel görünümü seç. Kompakt görünümü ve hareketi azaltmayı buradan açabilirsin. Türkçe, İngilizce ve Almanca desteklenir. Uygulama Windows’un hareket azaltma tercihini izler.
- **Kütüphane** içinde oyunları sürükle veya oklarla taşı. Yıldızlılar kendi içinde sıralanır. Kart sırası ayrı çalışır. Kapaklar Steam’den yüklenir. Büyük kütüphanelerde aralık seçerek diğer sayfalara geçebilirsin.
- **Çalışma profilleri** ile tek tıkla mod değiştir. **Profili kaydet** mevcut mod, grup süresi, dengeli sıra, oyun sırası ve yıldızlıları bu hesap için kaydeder. Aynı hesapta tekrar kaydetmek önceki profili değiştirir.
- **Analiz ve hedefler** toplam süreyi, oynanan oyun sayısını, en çok oynananları ve kontrol edilen oyunların başarım oranını gösterir. Oyun kartından toplam hedefi ve günlük dakikayı gir. İstersen bitiş tarihi seçerek günlük süreyi hesaplat. Tahmin bugünü ilk gün sayar. Steam güncellemeleri, duraklatmalar ve grup değişimleri bitişi etkileyebilir.
- Zilden hedef, bağlantı ve kart sırası bildirimlerini inceleyebilir, masaüstü uyarılarını kapatabilirsin. Merkez, tüm hesapların son 100 olayı arasındaki bildirimleri gösterir.
- Steam masaüstü istemcisi oyun çalıştırınca uygulama eşleşen hesabı duraklatır. Steam’in oturum sinyalini ve Windows’taki etkin Steam hesabı ile oyun numarasını kullanır. İki sinyal de temizlenince devam eder. Elle verilen duraklatma korunur. Steam dışında başlatılan tüm programları algılamaz.

[Analiz ekranı](docs/desktop-insights.png) · [Mini panel](docs/desktop-mini.png) · Görsellerde örnek hesaplar kullanıldı.

Windows x64 sürümü için [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) gereklidir. Windows 10 ve 11 bilgisayarlarının çoğunda bulunur. Yerel panel yalnızca bu bilgisayarda çalışır. Profil ve yardım bağlantılarını seçersen varsayılan tarayıcı açılabilir.

## Açılışta bağlantı noktası uyarısı

HourForge zaten çalışıyorsa eski panelden **Programı kapat** seçeneğini kullan. Başka bir program 17321 numaralı portu kullanıyorsa Windows izin verdiğinde uyarıda programın adı ve işlem numarası (PID) görünür. Programı tanıyorsan çalışmanı kaydedip kapat ve **Yeniden Dene** seçeneğini kullan. Emin değilsen **İptal** ile çık. Başlatıcı başka uygulamaları kapatmaz.

## Windows'ta başla

Windows x64 için **win-x64.zip** ile biten dosyayı seç. Node.js ve derlenmiş uygulama bu paketin içinde.

1. [Releases](https://github.com/ykasapoglu06-bit/Steam-HourForge-X/releases/latest) sayfasından Windows x64 ZIP dosyasını ve SHA-256 özetini indir.
2. ZIP dosyasının tamamını yazma iznin olan bir klasöre çıkar. `.runtime` klasörünü uygulamanın yanında tut.
3. Logolu **Start.exe** dosyasını aç. Başlatıcı imzasızdır. İlk çalıştırmada paket indirmez.
4. Açılan masaüstü penceresinde gerekiyorsa bir hesap ekle ve Steam’e giriş yap.
5. **Kütüphane** bölümünde öncelikli oyunlarına yıldız ver. Canlı durum sayfasında **Önce saat** veya **Önce kart** seç.

**Kaynak ZIP’i** — `Start.bat` dosyasını çalıştır. Node.js 22.22.2+ (22.x), 24.15+ (24.x) veya 26+ ve npm gerekir. Eksikse başlatıcı Windows x64’te nodejs.org üzerinden Node.js 26.15.1 indirmeyi önerir. SHA-256 doğrulamasından sonra yalnızca uygulama klasörüne kurar. Derleme için internet ve .NET Framework C# derleyicisi gerekir.

**Güncelleme** — Hakkında bölümünde çalışan sürüm ve diskteki sürüm görünür. Start’ı yeniden açmadan önce panelden programı kapat. Pencerenin çarpısı programı sistem tepsisine indirir. Ayrı klasöre çıkardığın kopya kendi hesap kayıtlarıyla başlar.

### Dengeli sırayı dene

Her hesap için **Ayarlar → Dengeli sıra** seçeneğini açabilirsin. Yıldızlı oyunlar yerlerini korur. 35 uygun oyun ve sıfır yıldızla ilk üç grup 1, 33 ve 30 numaralı oyunla başlar. Seçimi açana kadar eski sıra korunur. Kütüphane kartlarında oyunun neden beklediğini görebilirsin. Dakika farkı en fazla 15 dakika arayla yapılan iki geçerli Steam okumasına dayanır. Ölçüm eksik veya eskiyse bekleme mesajı gösterilir.

### Git deposundan başlat

```sh
git clone https://github.com/ykasapoglu06-bit/Steam-HourForge-X.git
cd Steam-HourForge-X
npm ci
npm test
npm run build
npm start
```

`npm start` yerel web panelini çalıştırır. Windows masaüstü için derlemeden sonra `Start.exe` aç. İlk derleme, WebView2 SDK paketini NuGet’ten indirir ve SHA-256 ile doğrular.

İlk açılışta kişisel `.env` veya `config.json` gerekmez. Elle yapılandırma için `config.example.json` dosyasını örnek alabilirsin.

## Yalnızca seçtiğin oyunları açık tut

**Kütüphane** bölümünde istediğin oyunlara yıldız ver; canlı durum sayfasında **Yalnızca seçtiklerim** modunu seç. Tek yıldız yalnızca bir oyunu, birkaç yıldız yalnızca o oyunları açık tutar; en fazla 32 oyun seçebilirsin. Bu modda grup sırası değişmez ve kart önceliği uygulanmaz. Seçim boşsa oyun bildirilmez. Diğer sıralara dönmek için Önce saat veya Önce kart seç.

## Programı tamamen kapat

**Programı kapat** tüm yerel oturumları sonlandırır. Hesaplar, kayıtlı girişler ve tercihler korunur. Başarım işleminin bitmesini bekle. Tekrar açmak için **Start.exe** kullan.

## Giriş ve kayıtlı hesaplar

Herkese görünen profil adından farklı olabilen gerçek **Steam hesap adını** kullan. Steam Guard olmayan hesaplar yalnızca şifreyle giriş yapabilir. Steam e-posta kodu, doğrulayıcı kodu veya onay isterse ilgili adımı panelde ya da Steam uygulamasında tamamla. QR koduyla giriş de bir seçenektir.

Panelde girilen şifre yalnızca o giriş denemesinde kullanılır; yapılandırmaya veya tarayıcı deposuna kaydedilmez. Yeniden bağlanmak için giriş anahtarı yerel olarak saklanır. Yapılandırma dosyasına elle yazdığın şifrelerin sorumluluğu sende kalır.

| İşlem | Ne olur? |
| --- | --- |
| Duraklat / Sürdür | İlgili hesabın çalışmasını değiştirir. Başarım işlemi sırasında verilen son tercih korunur. |
| Bağlantıyı kes | Hesabın etkinliğini durdurur; kayıtlı girişi korur. |
| Profilden çıkış | Bağlantıyı keser; kayıtlı girişi ve yapılandırılmış şifreleri temizler. Şifre veya QR ile yeniden giriş yapabilirsin. |
| Hesabı uygulamadan kaldır | Onaydan sonra yerel kaydı, tercihleri ve kayıtlı girişi kaldırır. Steam hesabın ve kütüphanen etkilenmez. |

Son hesabı da kaldırıp daha sonra yeni bir hesap ekleyebilirsin. Yerel başarım işlemi sırasında çakışabilecek hesap düğmeleri kilitlenir. Yeni çözümlenen Steam girişi devam etmeden önce aynı aktif kimlik kontrol edilir.

## Saat ve kart sıraları

**Önce saat**, en fazla 32 oyunluk gruplar oluşturur. Öncelikli oyunlar her grupta bir yer kaplar; diğer oyunlar kalan yerlerde döner. Son grup eksik kalırsa önceki oyunlardan tamamlanır; kütüphanede en az 32 oyun olduğunda her grupta 32 farklı oyun bulunur. Daha küçük kütüphanelerde mevcut oyunların tamamı kullanılır. 32 yeri de sabitlersen diğer oyunlara yer kalmaz. Hesap ayarlarında grup süresini **5–240 dakika** arasında belirleyebilirsin.

**Önce kart**, kart hakkı bulunan tek bir oyunu çalıştırır; saat önceliklerini geçici olarak bekletir. Rozet sayfaları beş dakikada bir kontrol edilir. Panelde mevcut oyun, kalan hak ve sıradaki oyun gösterilir. Haklar bitince saat sırası önceliklerinle devam eder. Rozet sayacındaki azalma bir gözlemdir; uygunluğu ve kartın düşme zamanını Steam belirler.

Bildirim durumu, uygulamanın Steam'e oynama durumunu gönderdiğini gösterir; kazanılan saatleri bağımsız olarak doğrulamaz. Kayıtlı oynama süresini güncellemek için kütüphaneyi yenile. App ID eklemek Steam'deki oyun adını kontrol eder; sahiplik veya saat kazanımı sağlamaz.

## Kaldığı yerden devam, sağlık ve ayar yedekleri

**Kütüphane → Saat hedefleri** hedef koyduğun oyunların ilerlemesini ve kalan süreyi gösterir. **Tamamlananlar** filtresi yalnızca Steam'in bildirdiği süre hedefe ulaştığında oyunu listeler.

Elle duraklatma tercihi ve aktif grup ilerlemesi yerel olarak saklanır. Duraklatma, bağlantı kopması ve kart çalışması boyunca grup saati bekler. Düzgün kapanışta o anki durum kaydedilir; ani çıkışta son kayıttan itibaren en fazla 30 saniye kaybolabilir. Uygulama kapalıyken geçen süre rotasyona sayılmaz. Yalnızca etiket değiştirmek sırayı sıfırlamaz.

**Hesaplar → Sağlık ve geçmiş** ekranında durum ve son olaylar bulunur. **Ayarları yedekle**, taşınabilir JSON indirir. Yedek seçildiğinde değişecek kayıtları gözden geçirip onaylayabilirsin. Önce bu hesapların bağlantısını kes. Eşleşen kayıtlar güncellenir, yeniler bağlantısız eklenir; diğer kayıtlar kalır. Yedekler şifre, giriş adı, oturum anahtarı, çerez ve geçmiş içermez. Başka bilgisayarda yeniden giriş gerekir. Grup ilerlemesi yerel durum kaydında kalır; taşınabilir ayar yedeğine dahil değildir. Yedek JSON şifreli değildir; hesap etiketlerini ve yerel kayıt kimliklerini içerir. Özel olarak sakla.

Sahip olunan oyun kartındaki **Saat hedefi belirle** ile toplam Steam saatini seç. Kütüphane yenilenmesi hedefi doğrulayınca oyun tüm çalışma sıralarından çıkar, görünür kalır. Hedefi kaldırınca tekrar sıraya girebilir. Mevcut saatler hedefe dahildir; ek saat hedefi değildir. Steam saat bilgisini gecikmeli güncelleyebilir. Otomatik hedef atanmaz.

## Windows'ta başarım işlemleri

1. Steam masaüstü istemcisini panelde seçili hesapla **aynı hesapta** çevrimiçi tut. Diğer oturumlarda çalışan oyunları durdur.
2. Sahip olunan bir oyunda ilerlemeyi kontrol et veya başarım seçimini aç. Herkese açık topluluk istatistikleri okunamasa da yerel erişim çalışabilir.
3. Gerçek eksik başarım listesini incele ve değiştirmek istediklerini seç.
4. Hesabı, oyunu ve seçimi onayla. Önizleme anahtarı tek kullanımlıktır ve iki dakika sonra geçersiz olur.
5. Ayrı bir yerel okumayla doğrulanan sonucu kontrol et. Gönderim zaman aşımına uğrarsa veya sonuç belirsizse tekrar denemeden önce ilerlemeyi yeniden oku.

Yerel oturum devri için saat bağlantısı geçici olarak kesilir; ardından kayıtlı oturumla yeniden bağlanılır. Son duraklat/sürdür tercihin korunur. Kontrol veya önizleme açmak başarım yazmaz. Tamamlama denemeleri `data/achievement-actions.jsonl` dosyasına kaydedilir.

Sunucudan yönetilen veya korumalı başarımlar değişikliği reddedebilir. Hesap kurallarını, kaydedilen saatleri ve kartları Steam belirler; sonuç ve hesap güvenliği garanti edilmez. Uygulama oyun dosyalarını, sayısal oyuncu istatistiklerini veya liderlik tablolarını değiştirmez.

## Profil bağlantıları

Hesap kartında giriş yapılan profil ve kullanılabilir kimlik bilgileri gösterilir. İlk sırada **Steam profili**, ardından **VacList, CSRep, CSStats, CSWatch ve SteamIDCheck** bulunur. Her bağlantı seçili herkese açık SteamID'yi ilgili sitede açar. Uygulama toplu ban/durum taraması yapmaz ve kayıtlı giriş bilgilerini bu hizmetlere göndermez. [Simge kaynakları](docs/LOGO_SOURCES.md) dosyasına bakabilirsin.

## Platformlar ve gereksinimler

| Platform | Panel, saat ve kart | Yerel başarım düzenleyicisi |
| --- | --- | --- |
| Windows | Desteklenir; Node.js 22.22.2+ / 24.15+ / 26+ | Masaüstü Steam ve .NET Framework C# derleyicisi gerekir. |
| Linux | Desteklenir; Node.js 22.22.2+ / 24.15+ / 26+ | Yalnızca Windows; herkese açık ilerleme okuması kullanılabilir olabilir. |
| Docker / Linux | Compose örneği bulunur; canlı Docker doğrulaması kaydedilmedi. | Kullanılamaz. |

`docker compose up --build`, paneli ana makinenin yerel arayüzünde açar. Örnek `data/` klasörünü saklar; kapsayıcı yeniden oluşturulunca hesap kayıtları ve tercihlerin de kalsın istiyorsan `config.json` dosyasını ayrıca kalıcılaştır. Paneli bilgisayarına özel tut.

## Yerel veriler ve gizlilik

**Hesaplar → Kayıtlı oturum → Oturumu koru** ile seçtiğin hesabın mevcut ve sonraki oturum anahtarlarını Windows profiline bağlayabilirsin. Uygulama onayından sonra DPAPI ile korunan kaydı doğrular ve önceki dosyanın yerine koyar. Açmak için aynı Windows profili gerekir. **Korumayı kaldır** işlemi ayrı bir onayla düz metne geri döner. Ayar yedekleri oturum anahtarı içermez. Elle kaydedilen şifreler, Steam önbellekleri ve eski yedekler bu korumaya dahil değildir.

| Konum | İçerik |
| --- | --- |
| `config.json` | Hesap kayıtları ve ayarlar; elle yapılandırılmışsa şifre içerebilir. |
| `data/tokens/` | Kayıtlı Steam giriş anahtarları. |
| `data/runtime/` | Yerel grup ilerlemesi ve son olaylar. |
| `data/steam/` | Hesap başına Steam istemci önbelleği. |
| `data/achievement-actions.jsonl` | Başarım tamamlama denemeleri. |
| `data/steam-hourforge-x.log` | Masaüstü başlatıcısının çıktısı. |

Uygulamada analitik yoktur. Steam bağlantıları, görsel istekleri ve harici profil bağlantıları yine ağı kullanır. Yerel durum uç noktası şifre, ortak sır, çerez ve giriş anahtarı içermez; hesap bilgilerini ve aktif QR girişini içerebilir. Herkese açma; günlükleri ve ekran görüntülerini gizli bilgileri temizlemeden paylaşma. [SECURITY.md](SECURITY.md) dosyasını oku.

## Sorun giderme

| Belirti | Kontrol et |
| --- | --- |
| `npm` veya Node.js bulunamıyor | Windows x64 paketini ve `Start.exe` dosyasını kullan. Kaynak paketi için `Start.bat` dosyasını açıp yerel kurulumu onayla veya npm içeren Node.js kur. |
| Yerel derleme başarısız | Windows .NET Framework derleyicisi gereksinimini ve derleme çıktısını kontrol et. |
| Giriş kod istiyor | Steam'in istediği doğrulamayı tamamla; herkese açık profil adı giriş adın değildir. |
| Kütüphane veya ilerleme okunamıyor | Profil gizliliği, oyun sahipliği ve Steam bağlantısını kontrol et; kütüphane taramasını yeniden dene. |
| Kart hakkı kalmadı | Saat sırası devam eder; uygulama yeni kart hakkı oluşturamaz. |
| Başarım sonucu reddedildi veya belirsiz | Masaüstündeki hesabı ve sahipliği kontrol et; tekrar denemeden önce ilerlemeyi yeniden oku. |
| Eski sürüm görünüyor | Uygulamanın arka plan işlemini yeniden başlat; ardından paneli yenile. |

## Geliştirme ve katkı

Arka uç TypeScript, arayüz sade JavaScript/CSS kullanır. Windows ve Linux derlemeleri [GitHub Actions](https://github.com/ykasapoglu06-bit/Steam-HourForge-X/actions/workflows/ci.yml) üzerinde çalışır. Testlerin kapsamını ve sınırlamalarını [sürüm kontrollerinde](docs/RELEASE_CHECKS.md) bulabilirsin.

Hata ve özellik önerilerini **Türkçe veya İngilizce** yazabilirsin. Uygulama sürümünü, işletim sistemini ve tekrar etme adımlarını ekle. Şifre, giriş anahtarı, çerez, aktif QR kodu veya kişisel yapılandırmanı ekleme. [CONTRIBUTING.md](CONTRIBUTING.md) ve [son değişikliklere](docs/CHANGELOG.md) bakabilirsin.

Temiz bir kaynak paketi oluştur:

```sh
npm run package:source -- /absolute/path/to/a/new-output-directory
```

Paket SHA-256 kaynak manifesti içerir; yerel yapılandırmayı, oturumları, günlükleri, bağımlılıkları ve isteğe bağlı özel çalışma ortamını dışarıda bırakır. Dahil edilen bileşenlerin lisansları [üçüncü taraf bildirimlerinde](THIRD_PARTY_NOTICES.md) yer alır. Yardımcı programlar C# kaynak kodundan derlenir.

## Proje sahibi ve lisans

**Joseph-06** · [GitHub](https://github.com/ykasapoglu06-bit) · [Steam: yuu55uuf](https://steamcommunity.com/id/yuu55uuf/)

Joseph-06 tarafından yapılan özgün katkılar [MIT lisansı](LICENSE) kapsamındadır. Dağıtılan kopyalara [üçüncü taraf bildirimlerini](THIRD_PARTY_NOTICES.md) de ekle. Steam, oyun görselleri ve hizmet logoları ilgili sahiplerine aittir. Steam HourForge X, Valve ve Steam'den bağımsızdır.

Proje işine yaradıysa GitHub yıldızı vererek daha sonra kolayca bulabilirsin. Tekrar edilebilen hata bildirimleri ve belge düzeltmeleri de katkıdır.
