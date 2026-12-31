using System;
using System.IO;
using System.Management;
using System.Diagnostics;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Drawing;
using Microsoft.Win32;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Timer=System.Windows.Forms.Timer;
[assembly:System.Reflection.AssemblyTitle("Steam HourForge X - Desktop Edition")]
[assembly:System.Reflection.AssemblyProduct("Steam HourForge X")]
[assembly:System.Reflection.AssemblyCompany("Joseph-06")]
[assembly:System.Reflection.AssemblyVersion("4.0.1.0")]
[assembly:System.Reflection.AssemblyFileVersion("4.0.1.0")]

// A visible, per-user shell link. The web panel can only request on/off.
// Never replace a shortcut that belongs to another installation.
internal sealed class StartupShortcut {
    const string Title="Steam HourForge X.lnk";
    const string Flag="--startup";
    readonly string folder, exe;
    internal StartupShortcut(string directory,string program) {
        folder=directory;
        exe=Path.GetFullPath(program);
    }
    string Inspect(dynamic shell,string file){
        if(Directory.Exists(file))return "conflict";
        if(!File.Exists(file))return "off";
        if((File.GetAttributes(file)&FileAttributes.ReparsePoint)!=0)return "conflict";
        dynamic link=shell.CreateShortcut(file);
        try{
            return String.Equals((string)link.TargetPath,exe,StringComparison.OrdinalIgnoreCase)
                && (string)link.Arguments==Flag ? "on" : "conflict";
        }finally{System.Runtime.InteropServices.Marshal.FinalReleaseComObject(link);}
    }
    internal string Read(){return Apply(null);}
    internal string Change(bool enable){return Apply(enable);}
    string Apply(bool? enable){
        try{
            if(String.IsNullOrWhiteSpace(folder)||!Directory.Exists(folder))return "error";
            var file=Path.Combine(folder,Title);
            if(!File.Exists(file)&&!Directory.Exists(file)&&enable!=true)return "off";
            dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell",true));
            try {
                string state=Inspect(shell,file);
                if(!enable.HasValue||state=="conflict"||enable.Value==(state=="on"))return state;
                if(enable.Value){
                    if(!File.Exists(exe))return "error";
                    // Stage outside Startup so a failed write cannot leave a second startup entry.
                    string temp=Path.Combine(Path.GetTempPath(),"HourForge-"+Guid.NewGuid().ToString("N")+".lnk");
                    try{
                        dynamic link=shell.CreateShortcut(temp);
                        try{
                            link.TargetPath=exe;
                            link.WorkingDirectory=Path.GetDirectoryName(exe);
                            link.Arguments=Flag;
                            link.Description="Steam HourForge X - Desktop Edition";
                            link.IconLocation=exe+",0";
                            link.Save();
                        }finally{System.Runtime.InteropServices.Marshal.FinalReleaseComObject(link);}
                        if(Inspect(shell,temp)!="on")return "error";
                        File.Move(temp,file);
                    }finally{if(File.Exists(temp))File.Delete(temp);}
                }else if(state=="on")File.Delete(file);
                return Inspect(shell,file);
            }finally{System.Runtime.InteropServices.Marshal.FinalReleaseComObject(shell);}
        }catch(Exception){return "error";}
    }
}

// Inspect only local listeners for the failed bind. Never send an HTTP request
// to an unknown app or display its path, arguments or account data.
internal static class StartupNotice {
    internal const int Port=17321;
    internal sealed class Owner {
        public int Pid;
        public string Name;
        public bool HourForge;
    }
    internal static string L(string tr,string en,string de){
        var language=System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName;
        return language=="tr"?tr:language=="de"?de:en;
    }
    internal static bool MatchesApp(string name,string command,string exe,string root){
        if(!String.Equals(name,"node.exe",StringComparison.OrdinalIgnoreCase))return false;
        var entry=Path.Combine(root,"dist","index.js");
        var args=(command??"").Trim().Replace('/','\\');
        if(args.EndsWith(" \""+entry+"\"",StringComparison.OrdinalIgnoreCase)
            ||args.EndsWith(" "+entry,StringComparison.OrdinalIgnoreCase))return true;
        // Desktop builds pass a relative entry point to the bundled Node.
        return (exe??"").StartsWith(Path.Combine(root,".runtime")+@"\",StringComparison.OrdinalIgnoreCase)
            &&(args.EndsWith(@" dist\index.js",StringComparison.OrdinalIgnoreCase)
            ||args.EndsWith(" \"dist\\index.js\"",StringComparison.OrdinalIgnoreCase));
    }
    internal static Owner FindOwner(int port,string root){
        var owner=new Owner();
        try{
            using(var search=new ManagementObjectSearcher(@"root\StandardCimv2",
                "SELECT LocalAddress,OwningProcess FROM MSFT_NetTCPConnection WHERE State=2 AND LocalPort="+port))
            using(var rows=search.Get()){
                foreach(ManagementObject row in rows){
                    string address=Convert.ToString(row["LocalAddress"]);
                    if(address!="127.0.0.1" && address!="0.0.0.0")continue;
                    owner.Pid=Convert.ToInt32(row["OwningProcess"]);
                    if(address=="127.0.0.1")break;
                }
            }
            if(owner.Pid<=0)return owner;
            using(var search=new ManagementObjectSearcher("SELECT Name,CommandLine,ExecutablePath FROM Win32_Process WHERE ProcessId="+owner.Pid))
            using(var rows=search.Get()){
                foreach(ManagementObject process in rows){
                    owner.Name=Convert.ToString(process["Name"]);
                    owner.HourForge=MatchesApp(owner.Name,Convert.ToString(process["CommandLine"]),
                        Convert.ToString(process["ExecutablePath"]),root);
                    break;
                }
            }
        }catch(Exception){ /* Access denied or WMI unavailable. Keep the confirmed bind error. */ }
        return owner;
    }
    internal static string Reason(int code,Owner owner){
        if(code==41){
            if(owner!=null && owner.HourForge)return L(
                "Steam HourForge X zaten çalışıyor.\n\nAçık panelde “Programı kapat”ı seçin. Paneli bulamıyorsanız tarayıcıda http://127.0.0.1:17321 adresini açın.\n\nKapanınca “Yeniden Dene”yi seçin. Kayıtlı hesaplarınız korunur.",
                "Steam HourForge X is already running.\n\nChoose Quit app in the open panel. If you cannot find it, open http://127.0.0.1:17321 in a browser.\n\nWhen it closes, choose Retry. Saved accounts are kept.",
                "Steam HourForge X läuft bereits.\n\nWählen Sie im offenen Fenster „Beenden“. Falls es fehlt, öffnen Sie http://127.0.0.1:17321 im Browser.\n\nWählen Sie danach „Wiederholen“. Gespeicherte Konten bleiben erhalten.");
            string label="";
            if(owner!=null && owner.Pid>0){
                string name=owner.Name??"";
                if(name.Length>70)name=name.Substring(0,67)+"…";
                label="\n\n"+(name.Length>0?name+"  ·  ":"")+"PID "+owner.Pid;
            }
            return L(
                "Başka bir program 17321 numaralı bağlantı noktasını kullanıyor.",
                "Another program is using local port 17321.",
                "Ein anderes Programm verwendet den lokalen Port 17321.")+label+"\n\n"+L(
                "Programı tanıyorsanız çalışmanızı kaydedip o programı kapatın. Ardından “Yeniden Dene”yi seçin. Emin değilseniz “İptal”i seçin.",
                "If you recognize the program, save your work, close it and select Retry. If unsure, select Cancel.",
                "Wenn Sie das Programm kennen, speichern Sie Ihre Arbeit, schließen Sie es und wählen Sie „Wiederholen“. Im Zweifel wählen Sie „Abbrechen“.");
        }
        if(code==42)return L(
            "Windows, HourForge’un 17321 numaralı bağlantı noktasını kullanmasına izin vermedi.\n\nBu port Windows tarafından ayrılmış olabilir. Bilgisayar yöneticinizden port izinlerini kontrol etmesini isteyin.",
            "Windows denied access to port 17321. Ask your administrator to check whether Windows has reserved this port.",
            "Windows verweigert den Zugriff auf Port 17321. Lassen Sie prüfen, ob der Port reserviert ist.");
        if(code==43)return L(
            "Ayarlar okunamadı.\n\nconfig.json dosyasının biçimini ve hesap ayarlarını kontrol edin. Dosyayı silmeyin. Gerekirse yedek kopyanızla karşılaştırın.",
            "Check the format and account settings in config.json. Keep the file and compare it with your backup.",
            "Prüfen Sie Format und Kontoeinstellungen in config.json. Bewahren Sie die Datei auf und vergleichen Sie sie mit Ihrer Sicherung.");
        if(code==44)return L(
            "HourForge yerel dosyalara erişemedi.\n\nKlasörün yazılabilir olduğunu ve diskte boş alan bulunduğunu kontrol edin.",
            "HourForge could not access local files. Check folder permissions and free disk space.",
            "Zugriff auf lokale Dateien fehlgeschlagen. Prüfen Sie die Ordnerrechte und den freien Speicherplatz.");
        return L(
            "Yerel panel başlatılamadı. ZIP içindeki tüm dosyaların aynı klasöre çıkarıldığını kontrol edin.",
            "The local panel failed to start. Check that the entire ZIP was extracted into one folder.",
            "Die lokale Oberfläche konnte nicht starten. Entpacken Sie das gesamte ZIP in einen Ordner.")+"\n\n"+L("Hata kodu ","Exit code ","Fehlercode ")+code;
    }
    internal static async Task<string> Explain(int code,string root){
        Owner owner=null;
        if(code==41){
            var lookup=Task.Run(()=>FindOwner(Port,root));
            if(await Task.WhenAny(lookup,Task.Delay(2500))==lookup)owner=lookup.Result;
        }
        return Reason(code,owner);
    }
}

internal sealed class Start : Form {
    const string TitleText="Steam HourForge X  •  Desktop Edition";
    static readonly string Root=AppDomain.CurrentDomain.BaseDirectory;
    static bool check, demo, headless;
    static int result=1;
    static EventWaitHandle wake;
    WebView2 web;
    static bool trayBoot;
    static bool launchMini;
    [System.Runtime.InteropServices.ComImport]
    [System.Runtime.InteropServices.Guid("EA1AFB91-9E28-4B86-90E9-9E9F8A5EEFAF")]
    [System.Runtime.InteropServices.InterfaceType(System.Runtime.InteropServices.ComInterfaceType.InterfaceIsIUnknown)]
    interface IProgressBar {
        void HrInit();
        void AddTab(IntPtr hwnd);
        void DeleteTab(IntPtr hwnd);
        void ActivateTab(IntPtr hwnd);
        void SetActiveAlt(IntPtr hwnd);
        void MarkFullscreenWindow(IntPtr hwnd,int fullscreen);
        void SetProgressValue(IntPtr hwnd,ulong done,ulong total);
        void SetProgressState(IntPtr hwnd,int state);
    }
    IProgressBar progress;
    string lastCount;
    void TaskProgress(string count){
        if(check||!Visible||String.IsNullOrEmpty(count))return;
        try{
            if(progress==null){
                progress=(IProgressBar)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("56FDF344-FD6D-11D0-958A-006097C9A090")));
                progress.HrInit();
            }
            string[] parts=count.Split('/');
            ulong total=UInt64.Parse(parts[1]),done=UInt64.Parse(parts[0]);
            if(total==0||done==total){progress.SetProgressState(Handle,0);return;}
            progress.SetProgressState(Handle,2);
            progress.SetProgressValue(Handle,done,total);
        }catch(System.Runtime.InteropServices.COMException){}catch(InvalidCastException){}
    }
    static EventWaitHandle miniWake;
    string widget="M";
    readonly string delayPath=Path.Combine(Root,"data","launch-delay.txt");
    const string ShellKey=@"Software\Classes\DesktopBackground\Shell\HourForgeDesktop";
    void SystemOption(CoreWebView2 core,string message){
        try{
            if(message=="print"){core.ShowPrintUI();return;}
            if(message=="repair"||message=="rollback"){
                using(var picker=new OpenFileDialog()){
                    picker.Title=message=="repair"?"Onar / Repair · Setup.exe":"Önceki sürüm / Previous · Setup.exe";
                    picker.Filter="HourForge Setup|Setup.exe";picker.CheckFileExists=true;
                    picker.InitialDirectory=Path.Combine(Root,"artifacts");
                    if(picker.ShowDialog(this)!=DialogResult.OK)return;
                    string f=picker.FileName;
                    using(var sha=System.Security.Cryptography.SHA256.Create())
                    using(var file=File.OpenRead(f)){
                        string hash=BitConverter.ToString(sha.ComputeHash(file)).Replace("-","");
                        if(!File.Exists(f+".sha256")||!File.ReadAllText(f+".sha256").Trim().StartsWith(hash+" ",StringComparison.OrdinalIgnoreCase)){
                            Post(core,"system:SHA-256 ✗");return;
                        }
                    }
                    if(MessageBox.Show(this,f+"\nSHA-256 ✓\nGüvendiğiniz bu paketi çalıştırıp uygulamayı kapatın mı? / Run this trusted installer and exit?",TitleText,MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)return;
                    Process.Start(new ProcessStartInfo(f,"/HOURFORGEUPDATE=1 /DIR=\""+Root.TrimEnd('\\')+"\""){UseShellExecute=true});
                    Shutdown();return;
                }
            }
            if(message.StartsWith("widget:")){
                widget=message.Substring(7);
                if(mini)SetMiniSize();
            }else if(message.StartsWith("delay:")){
                Directory.CreateDirectory(Path.GetDirectoryName(delayPath));
                File.WriteAllText(delayPath,message.Substring(6));
            }else if(message.StartsWith("context:")){
                using(var old=Registry.CurrentUser.OpenSubKey(ShellKey)){
                    if(old!=null&&(string)old.GetValue("Owner")!=Application.ExecutablePath)throw new IOException();
                }
                if(message=="context:off")Registry.CurrentUser.DeleteSubKeyTree(ShellKey,false);
                else using(var key=Registry.CurrentUser.CreateSubKey(ShellKey)){
                    key.SetValue("Owner",Application.ExecutablePath);
                    key.SetValue("MUIVerb","HourForge X · Mini");
                    key.SetValue("Icon",Application.ExecutablePath);
                    using(var command=key.CreateSubKey("command"))command.SetValue("","\""+Application.ExecutablePath+"\" --mini");
                }
            }
            if(!message.StartsWith("widget:"))Post(core,"system:✓");
        }catch{Post(core,"system:⚠");}
    }
    void SetMiniSize(){ClientSize=widget=="S"?new Size(338,440):widget=="L"?new Size(490,630):new Size(400,520);}
    void PowerChanged(object sender,PowerModeChangedEventArgs e){
        if(e.Mode!=PowerModes.Resume)return;
        try{BeginInvoke(new Action(()=>{if(closing)return;try{server.StandardInput.WriteLine("resume-network");network=null;CheckNetwork();}catch{}}));}catch(InvalidOperationException){}
    }
    void TrayControl(string action){
        try{if(File.Exists(Path.Combine(Root,"data","panel-lock.json"))){Restore(false);return;}server.StandardInput.WriteLine("tray "+action);}catch{}
    }
    static string PanelFlag { get {return Path.Combine(Root,"data","show-at-startup.flag");} }
    bool? battery;
    void Power(){
        if(check||closing||web==null||web.CoreWebView2==null)return;
        bool now=SystemInformation.PowerStatus.PowerLineStatus==PowerLineStatus.Offline;
        if(now==battery)return;
        battery=now;
        Post(web.CoreWebView2,now?"battery:on":"battery:off");
    }
    void Zero(bool? enabled){
        if(check||web==null)return;
        try{
            if(enabled==true&&File.Exists(PanelFlag))File.Delete(PanelFlag);
            if(enabled==false&&!File.Exists(PanelFlag)){
                Directory.CreateDirectory(Path.GetDirectoryName(PanelFlag));
                using(File.Open(PanelFlag,FileMode.CreateNew,FileAccess.Write)){}
            }
            Post(web.CoreWebView2,File.Exists(PanelFlag)?"zero:off":"zero:on");
        }catch{Post(web.CoreWebView2,"zero:error");}
    }
    readonly NotifyIcon tray=new NotifyIcon();
    readonly ToolStripMenuItem autoStart=new ToolStripMenuItem();
    readonly StartupShortcut startup=new StartupShortcut(
        Environment.GetFolderPath(Environment.SpecialFolder.Startup),Application.ExecutablePath);
    bool? background;
    readonly Icon windowIcon, trayIcon;
    internal static Icon LoadAppIcon(string root, Size size){
        // Read the requested DPI frame without relying on Explorer's cached icon.
        try{return new Icon(Path.Combine(root,"ui","steam-hourforge-x.ico"),size);}
        catch(IOException){}
        catch(UnauthorizedAccessException){}
        catch(ArgumentException){}
        return Icon.ExtractAssociatedIcon(Application.ExecutablePath);
    }
    Process server;
    readonly Timer timer=new Timer{Interval=1500};
    TaskCompletionSource<bool> loaded=new TaskCompletionSource<bool>();
    Rectangle previous;
    string origin;
    bool mini,closing,canExit,started,tip;
    bool Local(string value){
        Uri uri;
        return Uri.TryCreate(value,UriKind.Absolute,out uri)&&uri.GetLeftPart(UriPartial.Authority)==origin&&uri.AbsolutePath=="/";
    }
    [STAThread]
    static int Main(string[] args){
        string flag=args.Length==1?args[0]:"";
        headless=flag=="--check";demo=flag=="--check-demo";
        check=headless||demo||flag=="--check-webview"||flag=="--check-zero";
        launchMini=flag=="--mini";
        trayBoot=flag=="--check-zero"||(flag=="--startup"&&!File.Exists(PanelFlag));
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Directory.SetCurrentDirectory(Root);
        if(flag=="--remove-startup"){
            try{
                bool owned=false;
                using(var old=Registry.CurrentUser.OpenSubKey(ShellKey))owned=old!=null&&(string)old.GetValue("Owner")==Application.ExecutablePath;
                if(owned)Registry.CurrentUser.DeleteSubKeyTree(ShellKey,false);
            }catch{}
            var shortcut=new StartupShortcut(Environment.GetFolderPath(Environment.SpecialFolder.Startup),Application.ExecutablePath);
            return shortcut.Change(false)=="error"?1:0;
        }
        bool first;
        using(var guard=new Mutex(false,check?null:@"Local\HourForge.Install.34"))
        using(miniWake=new EventWaitHandle(false,EventResetMode.AutoReset,check?null:@"Local\HourForge.Desktop.Mini.4"))
        using(wake=new EventWaitHandle(false,EventResetMode.AutoReset,check?null:@"Local\HourForge.Desktop.3",out first)){
            if(!first&&!check){if(launchMini)miniWake.Set();else if(flag!="--startup")wake.Set();return 0;}
            try{using(var app=new Start()) Application.Run(app);}
            catch(Exception e){Report(e);}
        }
        return result;
    }
    static void Report(Exception e){
        if(check){Console.Error.WriteLine(e.Message);return;}
        MessageBox.Show(e.Message,TitleText,MessageBoxButtons.OK,MessageBoxIcon.Warning);
    }
    Start(){
        Text=TitleText;
        windowIcon=LoadAppIcon(Root,SystemInformation.IconSize);
        trayIcon=LoadAppIcon(Root,SystemInformation.SmallIconSize);
        ShowIcon=true;
        Icon=windowIcon;
        AutoScaleMode=AutoScaleMode.Dpi; BackColor=Color.FromArgb(12,18,30);
        StartPosition=FormStartPosition.CenterScreen;
        var screen=Screen.PrimaryScreen.WorkingArea;
        ClientSize=check?new Size(1280,820):new Size(Math.Min(1280,screen.Width-24),Math.Min(820,screen.Height-60));
        MinimumSize=new Size(760,525);
        if(check||trayBoot){ShowInTaskbar=false;Opacity=0;}
        if(!trayBoot){web=new WebView2{Dock=DockStyle.Fill};Controls.Add(web);}
        FormClosing+=(s,e)=>{
            if(canExit)return;
            e.Cancel=true;
            if(e.CloseReason==CloseReason.UserClosing && !check && tray.Visible){
                Hide();
                if(eco&&started&&!loading&&web!=null){
                    var old=web;web=null;old.Dispose();
                }
                if(!tip&&sound){tray.ShowBalloonTip(2300,Text,"Arka planda çalışıyor · Running in the tray",ToolTipIcon.Info);tip=true;}
            }else Shutdown();
        };
        tray.Icon=trayIcon;tray.Text="Steam HourForge X";tray.DoubleClick+=(s,e)=>Restore(false);
        var menu=new ContextMenuStrip();
        menu.Items.Add("Aç / Open",null,(s,e)=>Restore(false));
        menu.Items.Add("Mini panel",null,(s,e)=>Restore(true));
        autoStart.Text=StartupNotice.L("Windows ile başlat","Start with Windows","Mit Windows starten");
        autoStart.Click+=(s,e)=>UpdateStartup(!autoStart.Checked);
        menu.Opening+=(s,e)=>UpdateStartup(null);
        menu.Items.Add("Tümünü duraklat / Pause all",null,(s,e)=>TrayControl("pause"));
        menu.Items.Add("Tümünü sürdür / Resume all",null,(s,e)=>TrayControl("resume"));
        menu.Items.Add(autoStart);
        if(!check)SystemEvents.PowerModeChanged+=PowerChanged;
        menu.Items.Add("Çıkış / Exit",null,(s,e)=>Shutdown());
        tray.ContextMenuStrip=menu;
        VisibleChanged+=(s,e)=>UpdateResources();
        Resize+=(s,e)=>UpdateResources();
        timer.Tick+=(s,e)=>{if(miniWake.WaitOne(0))Restore(true);else if(wake.WaitOne(0))Restore(false);SendGame();CheckNetwork();Power();};
        Shown+=Boot;
    }
    async void Boot(object sender,EventArgs e){
        if(trayBoot)Hide();
        try{
            var node=Path.Combine(Root,".runtime","node-v26.15.1-win-x64","node.exe");
            var info=new ProcessStartInfo{
                FileName=File.Exists(node)?node:"node.exe", Arguments="--optimize-for-size --max-semi-space-size=2 dist\\index.js",
                WorkingDirectory=Root,UseShellExecute=false,CreateNoWindow=true,
                RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true};
            info.EnvironmentVariables["HOURFORGE_DESKTOP"]="1";
            info.EnvironmentVariables["HOURFORGE_CHECK"]=check?(demo?"demo":"1"):"";
            info.EnvironmentVariables["DASHBOARD_HOST"]="127.0.0.1";
            if(!check&&Environment.GetCommandLineArgs().Length==2&&Environment.GetCommandLineArgs()[1]=="--startup"&&File.Exists(delayPath)){
                try{info.EnvironmentVariables["HOURFORGE_DELAY"]=File.ReadAllText(delayPath).Trim();}catch{}
            }
            while(!closing){
                var ready=new TaskCompletionSource<int>();
                var child=new Process{StartInfo=info,EnableRaisingEvents=true};
                server=child;
                child.OutputDataReceived+=(s,line)=>{
                    if(line.Data!=null&&(line.Data=="CACHE_LIMIT"||System.Text.RegularExpressions.Regex.IsMatch(line.Data,@"^LOAD:[01]:\d{1,3}:\d{1,9}:[01]$"))){
                        try{BeginInvoke(new Action(()=>{
                            if(closing||web==null||web.CoreWebView2==null)return;
                            if(line.Data=="CACHE_LIMIT")ClearCache(web.CoreWebView2);
                            else Post(web.CoreWebView2,line.Data);
                        }));}catch(InvalidOperationException){}
                    }
                    if(line.Data=="PANEL_LOCKED"){
                        try{BeginInvoke(new Action(()=>{if(web!=null)Post(web.CoreWebView2,"locked");}));}catch{}
                    }
                    if(line.Data=="UPDATE_FAILED"){
                        try{BeginInvoke(new Action(()=>{if(web!=null)Post(web.CoreWebView2,"update:failed");}));}catch{}
                    }
                    const string marker="HOURFORGE_READY:";
                    int port;
                    if(line.Data!=null&&line.Data.StartsWith(marker,StringComparison.Ordinal)
                        &&Int32.TryParse(line.Data.Substring(marker.Length),out port)&&port>0)ready.TrySetResult(port);
                };
                child.ErrorDataReceived+=(s,line)=>{};
                child.Exited+=(s,ev)=>{
                    // Dispose and retry both run on the UI thread. Read ExitCode on
                    // that same thread, only while this child is still current.
                    try{BeginInvoke(new Action(()=>{
                        if(closing||IsDisposed||server!=child)return;
                        int code=child.ExitCode;
                        ready.TrySetResult(code>0?-code:-1);
                        if(started){result=code;Shutdown();}
                    }));}catch(InvalidOperationException){/* Form already closed. */}
                };
                child.Start();child.BeginOutputReadLine();child.BeginErrorReadLine();
                if(await Task.WhenAny(ready.Task,Task.Delay(60000))!=ready.Task)
                    throw new Exception("Yerel panel 60 saniye içinde yanıt vermedi. / The local panel timed out after 60 seconds.");
                if(closing)return;
                if(ready.Task.Result>0){
                    origin="http://127.0.0.1:"+ready.Task.Result;
                    break;
                }
                int failure=-ready.Task.Result;
                string message=await StartupNotice.Explain(failure,Root);
                if(closing)return;
                if(check || failure!=41)throw new Exception(message);
                var choice=MessageBox.Show(this,message+"\n\nEvet / Yes: Alternatif port · No / Hayır: Tekrar dene / Retry",TitleText,MessageBoxButtons.YesNoCancel,
                    MessageBoxIcon.Warning,MessageBoxDefaultButton.Button1);
                if(choice==DialogResult.Cancel){Shutdown();return;}
                info.EnvironmentVariables["HOURFORGE_DYNAMIC"]=choice==DialogResult.Yes?"1":"0";
                // Only the failed child is released. Retry the real bind from scratch.
                server=null;
                child.Dispose();
            }
            if(closing)return;
            if(headless){result=0;Shutdown();return;}
            if(trayBoot&&check){
                if(Visible||web!=null||server.HasExited)throw new Exception("Zero UI startup failed");
                Restore(false);
                for(int i=0;i<300&&loading;i++)await Task.Delay(100);
                if(loading||web==null||!loaded.Task.IsCompleted||!Visible||server.HasExited)
                    throw new Exception("Zero UI restore failed");
                result=0;Shutdown();return;
            }
            if(trayBoot){FinishBoot(null);return;}
            await LoadPanel();
            if(closing)return;
            var core=web.CoreWebView2;
            FinishBoot(core);
        }catch(Exception error){FailBoot(error);}
    }
    async Task LoadPanel(){
            var profile=check ? Path.Combine(Root,".runtime","webview-check") : Path.Combine(Root,"data","desktop");
            var env=await CoreWebView2Environment.CreateAsync(null,profile);
            await web.EnsureCoreWebView2Async(env);
            var core=web.CoreWebView2;
            core.Settings.AreDevToolsEnabled=false;
            core.Settings.AreDefaultContextMenusEnabled=false;
            core.Settings.IsPasswordAutosaveEnabled=false;
            core.Settings.IsGeneralAutofillEnabled=false;
            core.Settings.AreHostObjectsAllowed=false;
            core.PermissionRequested+=(s,p)=>p.State=CoreWebView2PermissionState.Deny;
            core.NavigationStarting+=(s,p)=>{if(!Local(p.Uri))p.Cancel=true;};
            core.NewWindowRequested+=(s,p)=>{
                p.Handled=true;
                Uri uri;
                if(p.IsUserInitiated&&Uri.TryCreate(p.Uri,UriKind.Absolute,out uri)&&uri.Scheme=="https"&&string.IsNullOrEmpty(uri.UserInfo)){
                    try{Process.Start(new ProcessStartInfo(uri.AbsoluteUri){UseShellExecute=true});}catch{}
                }
            };
            core.WebMessageReceived+=(s,p)=>{
                if(!Local(p.Source))return;
                string message;
                try{message=p.TryGetWebMessageAsString();}catch{return;}
                if(message=="ready"){
                    core.PostWebMessageAsString(mini?"mini":"full");
                    if(!check){Zero(null);battery=null;Power();UpdateStartup(null);background=null;UpdateResources();core.PostWebMessageAsString(inGame?"game:on":"game:off");}
                    loaded.TrySetResult(true);
                }
                else if(!check&&(message=="startup:on"||message=="startup:off"))UpdateStartup(message=="startup:on");
                else if(message=="mini"||message=="full")Restore(message=="mini");
                else if(!check&&(message=="zero:on"||message=="zero:off"))Zero(message=="zero:on");
                else if(!check&&System.Text.RegularExpressions.Regex.IsMatch(message,@"^(print|repair|rollback|context:(on|off)|delay:(0|15|30|60|120)|widget:[SML])$"))SystemOption(core,message);
                else if(!check&&message=="resources")Measure(core);
                else if(!check&&message=="cache")ClearCache(core);
                else if(!check&&message=="backups"){
                    string folder=Path.Combine(Root,"data","automatic-backups");
                    if(Directory.Exists(folder))try{Process.Start("explorer.exe","\""+folder+"\"");}catch{}
                }
                else if(!check&&System.Text.RegularExpressions.Regex.IsMatch(message,@"^update \d{1,6}\.\d{1,6}\.\d{1,6}$")){
                    try{server.StandardInput.WriteLine(message);}catch{Post(core,"update:failed");}
                }
                else if(message=="eco:on"||message=="eco:off")eco=message=="eco:on";
                else if(message=="sound:on"||message=="sound:off")sound=message=="sound:on";
                else if(message=="glass:on"||message=="glass:off"){glass=message=="glass:on";if(!check)Opacity=mini&&glass?0.86:1;}
                else if(!check&&System.Text.RegularExpressions.Regex.IsMatch(message,@"^status:\d{1,2}/\d{1,2}$")){
                    string count=message.Substring(7);
                    Text="["+count+"] "+TitleText;tray.Text="Steam HourForge X · "+count;
                    Badge(count);lastCount=count;TaskProgress(count);
                }
                else if(sound&&message.StartsWith("notify:")&&!check&&message.Length<=240)
                    tray.ShowBalloonTip(3000,"Steam HourForge X",message.Substring(7),ToolTipIcon.Info);
            };
            core.WindowCloseRequested+=(s,p)=>Shutdown();
            core.Navigate(origin+"/");
            if(await Task.WhenAny(loaded.Task,Task.Delay(25000))!=loaded.Task)throw new Exception("Panel yanıt vermedi. Desktop UI did not finish loading.");
            if(closing)return;
            if(server.HasExited)throw new Exception("Yerel sunucu kapandı. The local server stopped.");
    }
    async void FinishBoot(CoreWebView2 core){
        try{
            started=true;result=0;
            if(check){
                if(demo){
                    await CaptureSample("dashboard");
                    core.PostWebMessageAsString("sample-insights");
                    await CaptureSample("insights");
                    core.PostWebMessageAsString("sample-library");
                    await CaptureSample("library");
                    Restore(true);await CaptureSample("mini");
                }
                Shutdown();return;
            }
            if(launchMini)Restore(true);
            tray.Visible=true;timer.Start();CheckNetwork();SendGame();server.StandardInput.WriteLine("launch");
        }catch(Exception error){FailBoot(error);}
    }
    void FailBoot(Exception error){
            result=1;
            if(error is WebView2RuntimeNotFoundException)Report(new Exception("Microsoft Edge WebView2 Runtime bulunamadı. Install WebView2 Runtime from Microsoft."));
            else Report(error);
            Shutdown();
    }
    void UpdateStartup(bool? enabled){
        if(check||closing)return;
        string status=enabled.HasValue?startup.Change(enabled.Value):startup.Read();
        autoStart.Checked=status=="on";
        autoStart.Enabled=status=="on"||status=="off";
        if(web!=null&&web.CoreWebView2!=null)web.CoreWebView2.PostWebMessageAsString("startup:"+status);
        if(enabled.HasValue&&status!=(enabled.Value?"on":"off")){
            tray.ShowBalloonTip(3000,"Steam HourForge X",StartupNotice.L(
                "Başlangıç kısayolu değiştirilemedi. Hesaplar bölümünü kontrol edin.",
                "Could not change the startup shortcut. Check Accounts for details.",
                "Autostart konnte nicht geändert werden. Bitte Konten prüfen."),ToolTipIcon.Warning);
        }
    }
    void UpdateResources(){
        if(closing||check||web==null||web.CoreWebView2==null)return;
        bool inactive=!Visible||WindowState==FormWindowState.Minimized;
        if(background==inactive)return;
        background=inactive;
        try{if(server!=null&&!server.HasExited)server.StandardInput.WriteLine(inactive?"panel-off":"panel-on");}catch(IOException){}catch(InvalidOperationException){}
        var core=web.CoreWebView2;
        core.PostWebMessageAsString(inactive?"background":"foreground");
        try{
            core.MemoryUsageTargetLevel=inactive?CoreWebView2MemoryUsageTargetLevel.Low:CoreWebView2MemoryUsageTargetLevel.Normal;
        }catch(NotImplementedException){} // Older WebView2 runtimes can still use the lighter polling path.
        catch(NotSupportedException){}
        catch(System.Runtime.InteropServices.COMException){}
    }
    async Task CaptureSample(string name){
        if(!check||!demo)return;
        await Task.Delay(850);
        using(var output=File.Create(Path.Combine(Root,".runtime","sample-"+name+".png")))
            await web.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,output);
    }
    bool eco,glass,inGame,loading,measuring;
    bool sound=true;
    bool? network;
    int ticks;
    void CheckNetwork(){
        if(++ticks%4!=1)return;
        try{
            bool up=System.Net.NetworkInformation.NetworkInterface.GetIsNetworkAvailable();
            if(network!=up){server.StandardInput.WriteLine(up?"network-up":"network-down");network=up;}
        }catch{}
    }
    Icon badge;
    [System.Runtime.InteropServices.DllImport("user32.dll")]
    static extern bool DestroyIcon(IntPtr icon);
    void Badge(string count){
        string[] pair=count.Split('/');
        using(var bmp=new Bitmap(32,32)){
            using(var g=Graphics.FromImage(bmp)){
                g.DrawIcon(windowIcon,new Rectangle(0,0,32,32));
                if(pair[1]!="0")using(var arc=new Pen(Color.DeepSkyBlue,3))g.DrawArc(arc,2,2,27,27,-90,360*Int32.Parse(pair[0])/Int32.Parse(pair[1]));
                g.FillEllipse(pair[0]=="0"?Brushes.Gray:pair[0]==pair[1]?Brushes.LimeGreen:Brushes.Orange,16,16,16,16);
            }
            var handle=bmp.GetHicon();
            try{
                var old=badge;
                using(var temporary=Icon.FromHandle(handle))badge=(Icon)temporary.Clone();
                Icon=badge;tray.Icon=badge;
                if(old!=null)old.Dispose();
            }finally{DestroyIcon(handle);}
        }
    }
    void Post(CoreWebView2 core,string value){
        try{if(!closing&&web!=null&&core!=null&&web.CoreWebView2==core)core.PostWebMessageAsString(value);}catch{}
    }
    async void ClearCache(CoreWebView2 core){
        try{await core.Profile.ClearBrowsingDataAsync(CoreWebView2BrowsingDataKinds.DiskCache);Post(core,"cache:ok");}
        catch{Post(core,"cache:error");}
    }
    async void Measure(CoreWebView2 core){
        if(measuring)return;
        measuring=true;
        try{
            int pid=Process.GetCurrentProcess().Id;
            string result=await Task.Run(()=>{
                var rows=new System.Collections.Generic.List<long[]>();
                using(var query=new ManagementObjectSearcher("SELECT IDProcess,CreatingProcessID,WorkingSetPrivate,PercentProcessorTime,IOReadBytesPersec,IOWriteBytesPersec FROM Win32_PerfFormattedData_PerfProc_Process WHERE Name LIKE 'Start%' OR Name LIKE 'node%' OR Name LIKE 'msedgewebview2%' OR Name LIKE 'HourForge%'"))
                using(var results=query.Get()){
                    foreach(ManagementObject item in results)using(item){
                        rows.Add(new long[]{Convert.ToInt64(item["IDProcess"]),Convert.ToInt64(item["CreatingProcessID"]),Convert.ToInt64(item["WorkingSetPrivate"]),Convert.ToInt64(item["PercentProcessorTime"]),Convert.ToInt64(item["IOReadBytesPersec"])+Convert.ToInt64(item["IOWriteBytesPersec"])});
                    }
                }
                var ids=new System.Collections.Generic.HashSet<long>{pid};
                int before;
                do{before=ids.Count;foreach(var row in rows)if(ids.Contains(row[1]))ids.Add(row[0]);}while(ids.Count!=before);
                long ram=0,cpu=0,io=0;
                foreach(var row in rows)if(ids.Contains(row[0])){ram+=row[2];cpu+=row[3];io+=row[4];}
                if(ram==0)return "error";
                return ram/1048576+":"+cpu/Environment.ProcessorCount+":"+io/1024;
            });
            Post(core,"resources:"+result);
        }catch{Post(core,"resources:error");}
        finally{measuring=false;}
    }
    string lastGame;
    void SendGame(){
        if(closing||check)return;
        try{
            using(var steam=Registry.CurrentUser.OpenSubKey(@"Software\Valve\Steam"))
            using(var active=Registry.CurrentUser.OpenSubKey(@"Software\Valve\Steam\ActiveProcess")){
                uint game=steam==null?0:unchecked((uint)Convert.ToInt32(steam.GetValue("RunningAppID",0)));
                uint user=active==null?0:unchecked((uint)Convert.ToInt32(active.GetValue("ActiveUser",0)));
                string message="game "+user+" "+game;
                if(lastGame==message)return;
                server.StandardInput.WriteLine(message);
                lastGame=message;
                inGame=game!=0;
                if(web!=null)Post(web.CoreWebView2,inGame?"game:on":"game:off");
            }
        }catch(Exception){/* Steam's own playingState signal is independent. */}
    }
    async void Restore(bool compact){
        if(closing)return;
        if(loading)return;
        if(web==null){
            loading=true;
            web=new WebView2{Dock=DockStyle.Fill};Controls.Add(web);
            loaded=new TaskCompletionSource<bool>();
            try{await LoadPanel();}
            catch(Exception error){if(!closing){web.Dispose();web=null;Report(error);}return;}
            finally{loading=false;}
        }
        if(closing)return;
        if(trayBoot){trayBoot=false;if(!check){Opacity=1;ShowInTaskbar=true;}}
        Show();WindowState=FormWindowState.Normal;TaskProgress(lastCount);
        if(mini!=compact){
            if(compact){previous=Bounds;MinimumSize=new Size(320,410);SetMiniSize();}
            else{MinimumSize=new Size(760,525);Bounds=previous;}
            mini=compact;TopMost=compact;if(!check)Opacity=compact&&glass?0.86:1;
        }
        if(web!=null&&web.CoreWebView2!=null)web.CoreWebView2.PostWebMessageAsString(compact?"mini":"full");
        if(!check){
            var area=Screen.FromControl(this).WorkingArea;
            if(Width>area.Width||Height>area.Height)Size=new Size(Math.Min(Width,area.Width),Math.Min(Height,area.Height));
            if(!area.Contains(Bounds))CenterToScreen();
            Activate();
        }
    }
    async void Shutdown(){
        if(closing)return;
        closing=true;timer.Stop();tray.Visible=false;
        try{
            if(server!=null&&!server.HasExited){
                server.StandardInput.WriteLine("shutdown");server.StandardInput.Close();
                await Task.Run(()=>server.WaitForExit(16000));
            }
        }catch(InvalidOperationException){}catch(IOException){}
        canExit=true;Close();
    }
    protected override void Dispose(bool disposing){
        if(disposing&&progress!=null){System.Runtime.InteropServices.Marshal.ReleaseComObject(progress);progress=null;}
        if(disposing&&!check)SystemEvents.PowerModeChanged-=PowerChanged;
        if(disposing){timer.Dispose();tray.Dispose();if(server!=null)server.Dispose();}
        base.Dispose(disposing);
        if(disposing){
            if(windowIcon!=null)windowIcon.Dispose();
            if(trayIcon!=null)trayIcon.Dispose();if(badge!=null)badge.Dispose();
        }
    }
}
