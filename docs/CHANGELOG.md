# Changelog / Değişiklikler

## 4.0.1 · Compatibility and cleanup

### English

- Corrected dependency resolution for the Steam binary parser and Protobuf. Both clean source and Windows builds check the required versions. Updated tsx.
- Saving account groups no longer stacks dashboard timers. Leaving Studio cancels queued group actions. Restored schedules apply immediately.
- Closing the last approved phone connection now stops the remote listener. Ignore stale pairing requests and suspend device polling when hidden.

### Türkçe

- Steam veri okuyucusu ile Protobuf için uyumlu bağımlılıklar ayrıldı. Kaynak ve Windows paketleri derlenirken sürümler denetleniyor. tsx güncellendi.
- Grup ayarlarını kaydederken zamanlayıcıların birikmesi önlendi. Studio kapatıldığında sırada bekleyen grup komutları iptal ediliyor. Geri yüklenen takvim hemen uygulanıyor.
- Son telefonun erişimi kaldırıldığında servis kapanıyor. Eski eşleştirme yanıtları yok sayılıyor. Gizli panelde cihaz sorguları bekliyor.

## 4.0.0 · Next Generation

### English

- Open Studio to group accounts, change their order, schedule weekly activity, filter games and save named lists.
- Compare measured activity, view the yearly calendar, top games and achievement checks. Export CSV, Excel XML, a printable report and a custom PNG.
- New palettes, wallpaper, scaling, collapsible sidebar, privacy blur, panel PIN and verified transfers. Sign in again on a new machine.
- Optional HTTPS phone control on a private interface with QR pairing and desktop confirmation. Disabled by default.
- Windows startup delay, mini sizes, tray controls, connection progress, alternate port, file checks and local Setup repair.

### Türkçe

- Studio üzerinden hesapları grupla, sıralamayı değiştir, haftalık program oluştur ve oyunları koleksiyonlara kaydet.
- Yıllık takvimi, en çok oynanan oyunları ve başarım ölçümlerini incele. CSV, Excel XML, yazdırılabilir rapor ve özel PNG oluştur.
- Yeni renkler, duvar kâğıdı, ölçeklendirme, dar menü, gizlilik bulanıklığı, panel PIN’i ve doğrulamalı aktarım eklendi. Yeni cihazda yeniden oturum aç.
- İsteğe bağlı telefon kontrolü özel ağ arayüzünde HTTPS, QR ve bilgisayar onayıyla çalışır. Varsayılan olarak kapalıdır.
- Windows giriş gecikmesi, mini boyutlar, tepsi komutları, bağlantı ilerlemesi, alternatif port, dosya kontrolü ve yerel kurulum onarımı eklendi.

## 3.5.0 · Performance

### English

- Windows startup goes straight to the tray by default when Start with Windows is enabled. Disable Zero UI in Health to open the panel instead. Manual launch opens the panel.
- Desktop logins start 1.8 seconds apart. Closing to the tray releases unused view caches. Battery power and high system CPU load can slow down UI polling.
- Health shows backend memory growth warnings after sustained increases. While the panel is active, check the WebView HTTP cache every 15 minutes and request eviction above 128 MiB.

### Türkçe

- Windows ile başlat açıkken Zero UI varsayılan olarak doğrudan tepside başlar. Sağlık bölümünden kapatılabilir. Elle başlatınca panel açılır.
- Masaüstü girişleri 1,8 saniye arayla başlar. Gizlenen panelin kullanılmayan kütüphane önbelleği bırakılır. Pilde ve yüksek CPU yükünde panel daha seyrek güncellenebilir.
- Sağlık bölümü uzun süre artan sunucu belleğini bildirir. Panel açıkken HTTP önbelleği 15 dakikada bir denetlenir ve 128 MiB üzerinde WebView üzerinden temizlenir.

## 3.4.0 · Desktop Edition

### English

- Per-user Windows setup, daily GitHub release checks and verified installer download on request.
- Health tools, daily settings snapshots, staggered retries on network recovery and optional Ultra Eco when closing to the tray.
- Insights adds charts, account comparisons, unplayed titles, achievement progress and local Wrapped exports. Game minutes can overlap. History begins with successful paired Steam measurements.
- Custom shortcuts, animated lighting, mini panel transparency, status badges and alert controls.

### Türkçe

- Kullanıcıya özel Windows kurulumu, günlük GitHub sürüm kontrolü ve isteğe bağlı doğrulanmış kurulum indirmesi.
- Sağlık araçları, günlük ayar yedekleri, ağ geri geldiğinde kademeli deneme ve tepsiye kapatırken isteğe bağlı Ultra Eco.
- Analiz bölümüne grafikler, hesap karşılaştırma, oynanmamış oyunlar, başarım ilerlemesi ve yerel Wrapped raporları eklendi. Eşzamanlı oyun süreleri toplanır. Geçmiş iki başarılı Steam ölçümüyle başlar.
- Kısayollar, hareketli arka plan, mini panel saydamlığı, durum simgeleri ve bildirim denetimleri.

## 3.3.0 · Desktop Edition

### English

- Start HourForge at Windows sign-in from Accounts or the tray menu. The shortcut belongs to the current Windows user.
- Reduce background dashboard refreshes and memory use when minimized. Keep Steam connections and optional notifications active.
- Show **Sign in** on restored account cards without a local login. Avoid redundant file writes and clean up temporary test and packaging folders.

### Türkçe

- Hesaplar veya sistem tepsisi menüsünden **Windows ile başlat** seçeneğini açabilirsin. Kısayol geçerli Windows kullanıcısına aittir.
- Pencere küçüldüğünde panel daha az sorgu yapar ve düşük bellek moduna geçer. Steam bağlantıları ve isteğe bağlı bildirimler çalışmaya devam eder.
- Yerel oturumu olmayan hesap kartlarına **Giriş yap** eklendi. Tekrarlanan disk yazımları azaltıldı. Geçici test ve paketleme klasörleri işlem bitince temizlenir.

## 3.2.1 · Desktop Edition

### English

- Restored the logo in File Explorer, desktop shortcuts, the window title bar, the taskbar and the notification area. Windows can select from 15 icon sizes.
- Simplified the project license text in all three languages. The original library licenses remain in the distribution.

### Türkçe

- Dosya Gezgini, masaüstü kısayolları, pencere başlığı, görev çubuğu ve bildirim alanında görünmeyen logo düzeltildi. Windows artık 15 simge boyutu arasından seçim yapabiliyor.
- Proje lisansı metni üç dilde sadeleştirildi. Kullanılan kütüphanelerin özgün lisansları pakette korunuyor.

## 3.2.0 · Desktop Edition

### English

**Windows x64** · Download the `steam-hourforge-x-3.2.0-win-x64.zip` asset, extract it into a separate folder and open **Start.exe**. The portable build includes Node.js. It requires the Microsoft Edge WebView2 Runtime. The launcher is unsigned. Quit older instances from the app or system tray before starting.

- Large libraries and profile results now show 60 games per page. The queue renders up to 40 groups at once. Pick a range directly or search by title or AppID to jump to a matching group.
- Reused library indexes reduce repeated work while typing or refreshing. A 5,000-game test with 31 priorities now creates 40 group rows on the first page of 4,969 groups.
- **About → Why 32 games?** links to the [independent ArchiSteamFarm source](https://github.com/JustArchiNET/ArchiSteamFarm/blob/6706b43dd2315a80d2bd03169a75400803c8443f/ArchiSteamFarm/Steam/Integration/ArchiHandler.cs#L53-L56). This is a per-account group limit. We could not confirm the number in public Valve documentation.
- Upgrading from 2.5.0 also brings the desktop window, mini panel, eight appearance options, local bookmarks, goal planning and clearer startup diagnostics.

[Steam Subscriber Agreement, section 4](https://store.steampowered.com/subscriber_agreement/?l=english#4) prohibits automation that fakes playtime. Valve may restrict or terminate accounts. This is an independent project.

### Türkçe

**Windows x64** · `steam-hourforge-x-3.2.0-win-x64.zip` dosyasını indir, ayrı bir klasöre çıkar ve **Start.exe** ile aç. Node.js pakete dahildir. Microsoft Edge WebView2 Runtime gerekir. Başlatıcı imzasızdır. Eski sürümü önce uygulamadan veya sistem tepsisinden kapat.

- Kütüphane ve profil sonuçları sayfa başına 60 oyun, tam sıralama ise en fazla 40 grup gösterir. Aralık seçebilir, oyun adı veya AppID ile arayıp ilgili grubu açabilirsin.
- Arama ve yenileme sırasında aynı veriler yeniden işlenmez. 5.000 oyun ve 31 öncelikle yapılan testte 4.969 grubun ilk sayfası için yalnızca 40 satır oluşturuldu.
- **Hakkında → Neden 32 oyun?** bölümüne [ArchiSteamFarm kaynak kodu](https://github.com/JustArchiNET/ArchiSteamFarm/blob/6706b43dd2315a80d2bd03169a75400803c8443f/ArchiSteamFarm/Steam/Integration/ArchiHandler.cs#L53-L56) eklendi. Bu sınır hesap başına bir grup için geçerlidir. Sayıyı Valve’ın herkese açık belgelerinde doğrulayamadık.
- 2.5.0 sürümünden gelenler için masaüstü penceresi, mini panel, sekiz görünüm, Listem, hedef planlama ve daha açıklayıcı açılış uyarıları da bu sürüme dahil.

[Steam Abonelik Sözleşmesi’nin 4. bölümü](https://store.steampowered.com/subscriber_agreement/?l=english#4) oyun süresini yapay olarak artıran otomasyonu yasaklar. Valve hesapları kısıtlayabilir veya kapatabilir. Bu bağımsız bir projedir.

## 3.1.0 · Desktop Edition

### English

- Fixed low-contrast cards, controls and profile links in light and custom themes. Preview eight appearance choices, follow Windows, use compact spacing or reduce motion.
- Save up to 5,000 titles in **My list** per account on this device. Browse waiting games, inspect group capacity and find a game by name or AppID.
- Explicit numeric game lists now support 5,000 IDs. Each report and set of priorities stays capped at 32 games per account.
- Fixed an intermittent launcher crash when the local server exited during shutdown.

Steam prohibits automating fake playtime and may restrict or terminate accounts under [section 4 of the Steam Subscriber Agreement](https://store.steampowered.com/subscriber_agreement/?l=english#4).

### Türkçe

- Açık ve özel temalarda kartların, düğmelerin ve profil bağlantılarının okunabilirliği düzeltildi. Sekiz görünüm, sistem temasını izleme, kompakt düzen ve hareket azaltma seçenekleri eklendi.
- **Listem** ile cihazda hesap başına 5.000 oyun saklayabilirsin. Bekleyenleri filtrele, grup doluluğunu gör ve oyun adı ya da AppID ile sırada ara.
- Sayısal oyun listeleri 5.000 kimliğe kadar kabul ediliyor. Tek bildirimde ve yıldızlı seçimlerde hesap başına 32 sınırı korunuyor.
- Kapanışta yerel sunucunun çıkış kodu okunurken bazen oluşan başlatıcı hatası giderildi.

[Steam Abonelik Sözleşmesi’nin 4. bölümü](https://store.steampowered.com/subscriber_agreement/?l=turkish#4) oyun süresini yapay olarak artıran otomasyonu yasaklar. Hesaplar kısıtlanabilir veya kapatılabilir.

## 3.0.1 · Desktop Edition

### English

The launcher distinguishes a running copy of HourForge from another program using local port 17321. When Windows allows it, the warning shows the program name and process ID. Close a recognized conflicting program yourself, then choose **Retry**. If unsure, choose **Cancel**. No other app is stopped. Permission and configuration failures now have separate messages.

Download `steam-hourforge-x-3.0.1-win-x64.zip`, extract the whole archive and open **Start.exe**. This unsigned Windows x64 build includes Node.js. Microsoft Edge WebView2 Runtime is required.

### Türkçe

Başlatıcı, açık kalan HourForge ile 17321 numaralı bağlantı noktasını kullanan başka bir programı ayırt eder. Windows izin verirse uyarıda program adı ve işlem numarası görünür. Tanıdığınız bir programsa çalışmanızı kaydedip kapatın ve **Yeniden Dene** seçeneğini kullanın. Emin değilseniz **İptal** seçeneğini kullanın. Başlatıcı başka programları kapatmaz. İzin ve ayar hataları ayrı mesajlarla açıklanır.

`steam-hourforge-x-3.0.1-win-x64.zip` dosyasını tamamen çıkarıp **Start.exe** dosyasını açın. İmzasız Windows x64 paketi Node.js içerir. Microsoft Edge WebView2 Runtime gerekir.

## 3.0.0 · Steam HourForge X — Desktop Edition

### English

**Windows x64** — Download `steam-hourforge-x-3.0.0-win-x64.zip`, extract it fully and open **Start.exe**. Node.js 26.15.1 is bundled. Windows needs the Microsoft Edge WebView2 Runtime. The executable is unsigned. Quit older versions before opening this one. Keep a private copy of your existing folder before upgrading.

- Native desktop window, tray controls and always-on-top mini panel.
- Dark, light, OLED and custom colors. English, Turkish and German.
- Drag-and-drop library order, keyboard controls, one-click profiles and a custom slot per account.
- Automatic pause for the matching active Steam account. Manual pauses take priority.
- Library insights, animated goals and daily planning by duration or finish date.
- Goal, disconnection and card queue notifications.

The offline HTML demo only simulates hour targets. Steam controls actual playtime and card eligibility. The source ZIP is for developers. Verify downloads with the matching SHA-256 file.

### Türkçe

**Windows x64** — `steam-hourforge-x-3.0.0-win-x64.zip` dosyasını tamamen çıkar ve logolu **Start.exe** dosyasını aç. Node.js 26.15.1 pakete dahildir. Microsoft Edge WebView2 Runtime gerekir. Başlatıcı imzasızdır. Önce eski sürümü kapat ve mevcut klasörünün özel bir yedeğini al.

- Masaüstü penceresi, sistem tepsisi ve üstte kalan mini panel.
- Koyu, açık, OLED ve özel renkler. Türkçe, İngilizce ve Almanca.
- Sürükle bırak ve klavyeyle sıralama, tek tıkla profiller ve hesap başına bir özel profil.
- Steam’de oyun açıldığında eşleşen hesabı duraklatma. Elle verilen duraklatma korunur.
- Kütüphane analizi, hareketli hedef göstergeleri, günlük süre veya tarihle planlama.
- Hedef, bağlantı ve kart sırası bildirimleri.

Çevrimdışı HTML demosu yalnızca saat hedeflerini örnekler. Gerçek oyun süresi ve kart haklarını Steam belirler. Kaynak ZIP’i geliştirme içindir. İndirdiğin dosyayı yanındaki SHA-256 özetiyle doğrulayabilirsin.

## 2.6.0 · Steam HourForge X

### English

- Extract the Windows x64 ZIP and open **Start.exe**. Node.js 26.15.1 and the app are included. The source launcher can optionally install a verified local runtime.
- Choose balanced rotation per account. See why games wait and how many minutes Steam recorded between fresh readings.
- Load only the selected library when its details change. See both the running version and the version on disk.
- Optionally protect a saved session with your Windows profile. You can reverse this from Accounts.
- Includes the fixes and offline demo from 2.5.1. Keep local data private when upgrading. The Windows launcher is unsigned.

### Türkçe

- Windows x64 ZIP’ini klasöre çıkar ve **Start.exe** dosyasını aç. Node.js 26.15.1 pakete dahildir. Kaynak sürümün başlatıcısı da onayınla doğrulanmış Node.js’i yerel olarak kurabilir.
- Hesap bazında dengeli sırayı seç. Her oyunun bekleme nedenini ve Steam’in son iki güncel okumada bildirdiği dakika farkını gör.
- Yalnızca seçili hesabın değişen ayrıntılarını al. Çalışan sürümle diskteki sürümü ayrı gör.
- İstersen kayıtlı oturumu Windows profiline bağla. Hesaplar bölümünden bu işlemi geri alabilirsin.
- 2.5.1 düzeltmeleri ve çevrimdışı demo dahildir. Güncellerken kişisel verilerini paylaşma. Windows başlatıcısı imzasızdır.

## 2.5.1 (local build / yerel sürüm)

### English

- Resume reporting immediately after a short pause. Rotate at the scheduled minute and suspend the clock during disconnection, selected-only mode and active card play.
- Keep the previous session and rotation progress if replacement credentials fail or a QR attempt expires. Prevent concurrent account saves from reviving a removed record or restoring credentials after logout.
- Use separate local IDs for new environment-based accounts. Keep environment passwords, shared secrets and redirected QR codes out of generated settings and logs. Existing manual configuration files are unchanged.
- Preview backup scope, goal count, pinned games, pause and group duration. Restore legacy IDs without copying login names into new backups. Reject conflicting local IDs or labels before saving.
- Try the offline hour goal example in `docs/demo.html`. Include both MIT notices in the source and Docker distributions.
- Add progress bars, remaining time and two goal filters. Build the rotation once per update and render queue lists when expanded.
- Preserve page numbers across badge redirects. Replace Cheerio with htmlparser2 for the Steam page readers. The Node version range now reflects the requirements of the locked test dependencies.

### Türkçe

- Kısa duraklatma sonrası oyunları hemen yeniden bildir. Grupları seçilen dakikada değiştir. Bağlantı koptuğunda, yalnız seçili oyunlar çalışırken ve kart sırası etkinken grup süresini koru.
- Yeni şifre reddedildiğinde veya QR süresi dolduğunda önceki oturumu ve grup ilerlemesini koru. Eşzamanlı hesap kayıtlarının kaldırılan bir hesabı veya temizlenen giriş bilgilerini geri getirmesini önle.
- Ortam değişkenleriyle oluşturulan hesaplara ayrı yerel kimlikler ver. Ortam şifresini ve ortak anahtarı oluşturulan yapılandırmaya, QR kodunu yönlendirilmiş günlüklere yazma. Mevcut elle düzenlenmiş dosyalar değişmez.
- Geri yüklemeden önce oyun kapsamını, hedef ve yıldız sayılarını, duraklatma tercihini ve grup süresini göster. Eski kayıtların giriş adlarını yeni yedeklerde yerel kimlik olarak kullanma. Çakışan kimlik ve etiketleri kaydetmeden önce reddet.
- `docs/demo.html` ile çevrimdışı saat hedefi örneğini dene. Kaynak paketine ve Docker imajına iki MIT bildirimini de ekle.
- İlerleme çubukları, kalan süre ve iki hedef filtresi ekle. Grup sırasını her güncellemede bir kez hesapla. Oyun listesini grup açıldığında oluştur.
- Rozet yönlendirmelerinde sayfa numarasını koru. Steam sayfalarını htmlparser2 ile oku. Node sürüm aralığını kilitli test bağımlılıklarıyla uyumlu hale getir.


## v2.5.0

### English

- Remember manual pause, group position and remaining active group time across restarts. Runtime checkpoints are written locally every 30 seconds and during graceful shutdown; time while closed, paused, disconnected or waiting for the card queue does not consume the hours group clock. A forced crash can lose up to the last checkpoint interval.
- Label-only changes keep the current group and timer. Explicit config game lists remain the reporting scope while the full library stays visible.
- Save lifecycle intent before side effects and restore saved settings if a connection action fails. New regression coverage checks failed start/disconnect/sign-in persistence.
- Add Accounts → Health & history, with account status, library/runtime errors and up to 100 locally saved events per account.
- Add settings export and reviewed restore in Accounts. Backups contain labels, modes, priorities, manual games, configured game scope, goals and manual pause. They exclude passwords, login names, tokens, cookies, Steam caches and event history. Affected accounts must be disconnected; new entries are added disconnected. Existing local sign-in configuration is kept locally.
- Add a total-playtime goal to each owned game's card. After Steam library refresh confirms the target, the game leaves hours, selected-only and card queues, but remains in the library. Clear the goal to include it again. Steam's playtime updates may be delayed.
- Keep the existing 32-slot wrap behavior. No fair-rotation feature was added.
- Validation: 137 tests, Windows TypeScript/native build, zero known production dependency vulnerabilities. Demo-only browser checks cover history and saving a goal; DOM tests cover reviewed restore and goal controls. No real achievements were modified. Physical mobile testing and live restore over user accounts were not performed.

### Türkçe

- Elle duraklatma tercihi, grup ve kalan aktif grup süresi yeniden açılışta korunur. Durum 30 saniyede bir ve düzgün kapanışta yerel kayda yazılır. Uygulama kapalıyken, duraklatılmışken, bağlantısızken veya kart sırası beklenirken saat grubunun süresi tüketilmez. Ani çökmede son kayıt aralığı kadar ilerleme kaybolabilir.
- Yalnızca etiket değişince grup ve süre korunur. Dosyada belirtilen sınırlı oyun listesi çalışma kapsamı olarak kalır; tam kütüphane görünmeye devam eder.
- Bağlantı işlemlerinin niyeti yan etkilerden önce kaydedilir; işlem başarısızsa kayıtlı ayarlar geri alınır. Başlatma, bağlantı kesme ve giriş hataları için kayıt tutarlılığı testleri eklendi.
- Hesaplar → Sağlık ve geçmiş ekranı eklendi: hesap durumu, kütüphane/durum kayıt hataları ve hesap başına son 100 yerel olay.
- Hesaplar bölümüne ayar yedekleme ve önizlemeli geri yükleme eklendi. Yedek; etiket, mod, öncelik, elle eklenen oyunlar, yapılandırılmış oyun kapsamı, hedef ve duraklatma tercihini içerir. Şifre, giriş adı, anahtar, çerez, Steam önbelleği ve geçmiş içermez. Etkilenen hesaplar bağlantısız olmalıdır; yeni kayıtlar bağlantısız eklenir. Mevcut yerel giriş ayarları yerelde tutulur.
- Sahip olunan oyun kartlarına toplam saat hedefi eklendi. Steam kütüphanesi yenilendiğinde hedef doğrulanırsa oyun saat, yalnızca seçtiklerim ve kart sırasından çıkar; kütüphanede kalır. Hedef kaldırılınca tekrar sıraya girebilir. Steam saat bilgisi gecikmeli güncellenebilir.
- Mevcut 32 yeri doldurma davranışı korundu. Adil rotasyon özelliği eklenmedi.
- Doğrulama: 137 test, Windows TypeScript/yerel derlemesi başarılı; üretim bağımlılıklarında bilinen açık yok. Örnek hesaplarla tarayıcıda geçmiş ve hedef kaydetme kontrol edildi; önizlemeli geri yükleme ve hedef kontrolleri DOM testleriyle kapsandı. Gerçek başarımlar değiştirilmedi. Fiziksel mobil cihaz ve gerçek hesaplar üzerine canlı geri yükleme testi yapılmadı.

## v2.4.13

### English

Hours groups wrap around to earlier games to fill the final partial group with up to 32 distinct games. With 35 games, the second group now contains the last three plus 29 earlier games. Priorities stay pinned, every non-priority game is still covered, and the queue/next-game preview uses the same full groups. Libraries with fewer than 32 games use all available distinct games. Selected-only mode and the single-game card queue retain their existing behavior. 120 tests and the Windows build pass, including timed rotation and varied library sizes.

### Türkçe

Saat grupları, eksik kalan son grubu en fazla 32 farklı oyuna tamamlamak için listenin başına döner. 35 oyunda ikinci grup, son üç oyunla önceki 29 oyundan oluşur. Öncelikler her grupta kalır, diğer oyunların tamamı sıraya girer ve tam sıra/sıradaki oyun görünümü aynı dolu grupları kullanır. 32'den az oyun varsa mevcut farklı oyunların tamamı kullanılır. Yalnızca seçtiklerim modu ve tek oyunlu kart sırası korunur. Zamanlı geçiş ve farklı kütüphane boyutları dahil 120 test ve Windows derlemesi başarılı.

## v2.4.12

### English

The Windows launcher opens the existing dashboard when the application is already running, including an older runtime. It no longer blocks opening the panel with a restart-required dialog. It starts a new process only when the dashboard is unavailable.

### Türkçe

Windows başlatıcısı, eski sürüm de olsa arka planda çalışan uygulamanın panelini açar. Yeniden başlatma uyarısıyla panelin açılmasını engellemez. Yalnızca panel yanıt vermiyorsa yeni bir süreç başlatır.

## v2.4.11

### English

- Automatically synchronize the library when Steam ownership data changes and recheck every five minutes, including while paused.
- Merge the profile library with current Steam licenses so newly acquired, unplayed games and software can appear before the profile endpoint lists them. DLC and server/tool entries are excluded from these automatic additions; explicitly configured/manual entries are retained.
- Preserve the rotation position and timer during library refresh. Concurrent refresh callers wait for the same work; stale results from a previous session cannot replace the current list.
- If the profile endpoint fails, use available license data and preserve known playtime. Retry synchronization after transient startup errors; show sync time and library errors in both languages.
- Validation: 109 tests and Windows TypeScript/native build pass. Six new regressions cover newly licensed unplayed games, concurrent refresh, rotation preservation, periodic sync while paused, delayed ownership data and session changes. The real user account was not verified: the local dashboard was unreachable during this check.

### Türkçe

- Steam sahiplik bilgisi değişince kütüphane otomatik eşitlenir; duraklatılmış hesaplarda da beş dakikada bir kontrol edilir.
- Profil kütüphanesi Steam lisanslarıyla birleştirilir. Yeni edinilmiş, hiç oynanmamış oyunlar ve yazılımlar profil listesi güncellenmeden de bulunabilir. Bu otomatik eklemelerde DLC ve sunucu/araç kayıtları ayıklanır; yapılandırılmış veya elle eklenmiş kayıtlar korunur.
- Kütüphane yenilenirken oyun sırası ve süresi sıfırlanmaz. Aynı anda yapılan yenilemeler aynı işlemi bekler; eski oturum yanıtları yeni listeyi değiştirmez.
- Profil sorgusu başarısızsa mevcut lisans verisi kullanılır ve bilinen saatler korunur. Geçici açılış hatalarından sonra yeniden denenir; son eşitleme ve hata durumu iki dilde gösterilir.
- Doğrulama: 109 test ve Windows TypeScript/yerel derlemesi başarılı. Yeni lisanslı oyun, eşzamanlı yenileme, sıra süresinin korunması, duraklatılmış hesapta periyodik kontrol, geciken sahiplik verisi ve oturum değişikliği için altı regresyon testi eklendi. Gerçek hesap doğrulanamadı: kontrol sırasında yerel panele erişilemedi.

## v2.4.10

### English

- Ignore delayed achievement preview responses after the dialog is closed or another game is opened.
- Refresh achievement-operation status in the account sidebar; announce the current account status to assistive technology.
- Save new accounts, preferences, manual games and farming mode before applying them in memory. Report configuration write failures in both languages.
- Decode UTF-8 request bodies only after all chunks arrive; retain byte limits. Achievement completion accepts subsets up to a bounded 1 MiB request, while other routes keep the 8 KiB limit.
- Enforce the existing 31-minute backoff for Steam authentication and Guard rate-limit responses.
- Validation: 103 automated tests, Windows TypeScript/native build and zero known production dependency vulnerabilities. Six tabs were checked in a browser with three demo accounts at 1366, 390 and 320 px; English navigation, mobile settings and achievement selection were also checked. No horizontal overflow or console errors were observed. No real achievements were modified during this audit. Physical mobile devices and live Docker were not tested.

### Türkçe

- Pencere kapatıldıktan veya başka oyun açıldıktan sonra gelen eski başarım önizleme yanıtları artık gösterilmez.
- Sol hesap listesindeki başarım işlem durumu güncellenir; hesap durumu ekran okuyuculara da bildirilir.
- Yeni hesaplar, tercihler, elle eklenen oyunlar ve çalışma modu belleğe uygulanmadan önce kaydedilir. Kayıt hataları iki dilde açıklanır.
- Parçalı istekler tamamlandıktan sonra UTF-8 olarak okunur; Türkçe karakterler bozulmaz. Bayt sınırları korunur. Başarım seçimleri için sınır 1 MiB, diğer işlemler için 8 KiB olur.
- Steam giriş ve Guard denemelerinde hız sınırı yanıtı gelirse mevcut 31 dakikalık bekleme süresi uygulanır.
- Doğrulama: 103 otomatik test ve Windows TypeScript/yerel derlemesi başarılı; üretim bağımlılıklarında bilinen açık yok. Üç örnek hesapla altı sekme 1366, 390 ve 320 pikselde tarayıcıdan kontrol edildi; İngilizce gezinme, mobil ayarlar ve başarım seçimi de incelendi. Yatay taşma veya konsol hatası görülmedi. Bu incelemede gerçek başarımlar değiştirilmedi. Fiziksel mobil cihaz ve canlı Docker testi yapılmadı.

## v2.4.9

### English

Achievement buttons now update when Steam reconnects after an achievement query. Missing-achievement completion becomes available automatically without a page reload, including for paused accounts. Disconnecting disables the controls again. Added regression coverage for both paused and running accounts; all 94 tests and the Windows build pass. Tests use mocked Steam responses and do not modify real achievements.

### Türkçe

Başarım sorgusundan sonra Steam yeniden bağlandığında başarım düğmeleri artık güncellenir. Eksik başarımları tamamlama, duraklatılmış hesaplarda da sayfayı yenilemeden kullanılabilir. Bağlantı kesilirse düğmeler tekrar devre dışı kalır. Duraklatılmış ve çalışan hesaplar için regresyon testleri eklendi; 94 test ve Windows derlemesi başarılı. Testler taklit Steam yanıtları kullanır; gerçek başarımları değiştirmez.

## v2.4.8

### English

Quit app now attempts to close its own browser tab after the background server has stopped. If browser policy blocks script closing, the closed screen remains with manual-close guidance. Other tabs/windows are not targeted. 92 automated tests and Windows build pass; both successful close invocation and blocked-close fallback are covered with mocks. Real browser auto-close was not verified in this chat.

### Türkçe

Programı kapat, arka plan sunucusu durduktan sonra kendi tarayıcı sekmesini kapatmayı dener. Tarayıcı betikle kapatmayı engellerse elle kapatma açıklamalı kapandı ekranı kalır. Diğer sekmeler/pencereler hedeflenmez. 92 otomatik test ve Windows derlemesi başarılı; kapatma çağrısı ve engellenme durumundaki alternatif ekran taklitlerle kapsandı. Bu sohbette gerçek tarayıcı otomatik kapanması doğrulanmadı.

## v2.4.7

### English

- Rebuilt shared spacing and responsive rules for Activity, Library, Find games, Full queue, Accounts and About; compacted sign-in and dialogs.
- Narrow screens use bottom navigation, a compact language/header area, stacked forms/cards, readable inputs and safe-area spacing.
- Three-account desktop sidebar has a guaranteed minimum list height; account cards use content-safe grids.
- HTML/JS/CSS are snapshotted together on backend startup. Mismatched old pages show recovery guidance instead of crashing into a partial UI. Launcher warns when an older backend is still running.
- 91 automated tests pass, including all-six-view navigation with three accounts and long names, version recovery and consistent assets. Windows build passes. Visual mobile browser verification was unavailable in this chat; no claim of device-level verification is made.
- The dashboard remains localhost-only. Public hosting/remote login is not enabled.

### Türkçe

- Canlı durum, Kütüphane, Oyun bul, Tam sıralama, Hesaplar ve Hakkında için ortak boşluk ve duyarlı düzen yeniden kuruldu; giriş ve pencereler sıkılaştırıldı.
- Dar ekranda alt gezinme, küçük dil/üst bilgi alanı, alt alta form/kartlar, okunabilir girdiler ve ekran güvenli alanı boşluğu kullanılır.
- Masaüstünde üç hesap için sol listede en az yükseklik ayrıldı; hesap kartlarında içerik taşmasını önleyen sütunlar kullanılır.
- HTML/JS/CSS arka uç açılırken birlikte belleğe alınır. Eski sayfa/sürüm karışıklığında eksik arayüz yerine kurtarma açıklaması gösterilir. Başlatıcı eski arka uç açıkken uyarır.
- Üç hesap ve uzun adlarla altı sekme, sürüm kurtarma ve tutarlı dosya sunumu dahil 91 otomatik test başarılı. Windows derlemesi başarılı. Bu sohbette mobil tarayıcı görsel doğrulaması kullanılamadı; gerçek cihaz doğrulaması iddia edilmiyor.
- Panel yalnızca yerel erişimde kalır. Herkese açık sunucu veya uzaktan giriş etkinleştirilmedi.

## v2.4.6

### English

Project owner display name is Joseph-06. The existing Steam profile link is retained with the official Steam icon. The tagline is now “Your games. Your control.” Paragraph, heading and section spacing is tighter across About, sign-in and activity panels. Controls retain accessible target sizes. 87 tests and Windows build pass; no browser visual verification was available for this update.

### Türkçe

Proje sahibi görünen adı Joseph-06 olarak değiştirildi. Mevcut Steam profil bağlantısı resmî Steam logosuyla korundu. Yeni slogan: “Oyunların. Senin kontrolünde.” Hakkında, giriş ve durum panellerindeki paragraf, başlık ve bölüm aralıkları daraltıldı. Düğme hedef boyutları korundu. 87 test ve Windows derlemesi başarılı; bu güncellemede tarayıcı üzerinden görsel doğrulama yapılamadı.

## v2.4.5

### English

- Red Quit app power button beside Resume all stops accounts and the local server, exits the background app and preserves saved account data. Quit is unavailable during native achievement processing.
- Selected only mode keeps one or more starred games running without group rotation or card priority, up to 32 games. Empty selection reports no games.
- Shutdown is idempotent, rejects new work and has bounded cleanup. Owned native helpers are stopped; fatal exits use a failure code.
- 87 automated tests pass. A separate live-process shutdown/reopen probe was blocked by automatic approval review; no live-process shutdown success is claimed.

### Türkçe

- Hepsini sürdür yanındaki kırmızı güç simgeli Programı kapat düğmesi hesapları ve yerel sunucuyu durdurur, arka plandaki programdan çıkar; kayıtlı hesap verileri korunur. Yerel başarım işlemi sırasında kapatma kullanılamaz.
- Yalnızca seçtiklerim modu, en fazla 32 yıldızlı oyunu grup geçişi veya kart önceliği olmadan açık tutar. Seçim boşsa oyun bildirilmez.
- Kapatma bir kez çalışır, yeni işlemleri reddeder ve temizlik süresi sınırlıdır. Uygulamanın yerel yardımcıları durdurulur; ölümcül hatalar başarısız çıkış kodu kullanır.
- 87 otomatik test başarılı. Ayrı canlı süreç kapatma/yeniden açma denemesi otomatik onay denetimince engellendi; canlı süreç sonlandırmasının doğrulandığı iddia edilmiyor.

## v2.4.4

### English

- Keep the latest pause/resume choice across native achievement operations.
- Handle release timeouts while stop is pending and clean up timers/listeners on every exit.
- Check resolved Steam usernames before QR or saved-session logOn; display names remain separate.
- Explain busy account states and disable conflicting connect, sign-out and removal actions.
- Improve small-screen target sizes, translate navigation labels and preserve keyboard focus across sign-in tabs, including Home/End.
- Validation: 80 tests, Windows/Node 22 and Linux/Node 24 CI passed. Windows native bridge built; npm audit reported zero known vulnerabilities at release time. Browser fixture checks covered desktop, 375x812 and 812x375, English/Turkish and keyboard navigation. No real achievement writes were performed.

### Türkçe

- Yerel başarım işlemi sırasında verilen son duraklat/sürdür tercihi korunur.
- Durdurma beklerken bağlantı bırakma zaman aşımı ele alınır; tüm çıkışlarda zamanlayıcılar ve dinleyiciler temizlenir.
- QR veya kayıtlı oturum girişinden önce gerçek Steam kullanıcı adı kontrol edilir; görünen profil adı ayrı tutulur.
- Meşgul hesap durumları açıklanır; çakışabilecek bağlantı, çıkış ve kaldırma düğmeleri kilitlenir.
- Dar ekran dokunma alanları, çevrilmiş gezinme etiketleri ve Home/End dahil giriş sekmesi klavye odağı iyileştirildi.
- Doğrulama: 80 test, Windows/Node 22 ve Linux/Node 24 CI başarılı. Windows köprüsü derlendi; sürüm anındaki npm audit taramasında bilinen açık bulunmadı. Örnek verili tarayıcı kontrolleri masaüstü, 375x812, 812x375, Türkçe/İngilizce ve klavye kullanımını kapsadı. Gerçek hesaplarda başarım yazılmadı.

## v2.4.3

### English

- Serialize account sign-in/removal lifecycle changes and reserve usernames during concurrent sign-ins.
- Reject duplicate configured Steam usernames before saving invalid startup configuration.
- Lock native achievement handoff before its cooldown wait.
- Validation: 73 tests and Windows/Linux CI passed; no real achievement writes during review.

### Türkçe

- Hesaba giriş/kaldırma yaşam döngüsü değişiklikleri sıralanır; eşzamanlı girişte kullanıcı adları ayrılır.
- Geçersiz açılış yapılandırması kaydedilmeden önce yinelenen Steam kullanıcı adları reddedilir.
- Yerel başarım devri bekleme süresinden önce kilitlenir.
- Doğrulama: 73 test ve Windows/Linux CI başarılı; incelemede gerçek başarım yazılmadı.

Earlier changes / Önceki değişiklikler: [releases](https://github.com/ykasapoglu06-bit/Steam-HourForge-X/releases) · [validation history / doğrulama geçmişi](RELEASE_CHECKS.md).
