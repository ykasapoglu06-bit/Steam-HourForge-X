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
[assembly:System.Reflection.AssemblyVersion("3.2.1.0")]
[assembly:System.Reflection.AssemblyFileVersion("3.2.1.0")]

// Inspect only local listeners for the failed bind. Never send an HTTP request
// to an unknown app or display its path, arguments or account data.
internal static class StartupNotice {
    internal const int Port=17321;
    internal sealed class Owner {
        public int Pid;
        public string Name;
        public bool HourForge;
    }
    static string L(string tr,string en,string de){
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
    readonly WebView2 web=new WebView2();
    readonly NotifyIcon tray=new NotifyIcon();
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
    readonly TaskCompletionSource<bool> loaded=new TaskCompletionSource<bool>();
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
        check=headless||demo||flag=="--check-webview";
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Directory.SetCurrentDirectory(Root);
        bool first;
        using(wake=new EventWaitHandle(false,EventResetMode.AutoReset,check?null:@"Local\HourForge.Desktop.3",out first)){
            if(!first&&!check){wake.Set();return 0;}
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
        if(check){ShowInTaskbar=false;Opacity=0;}
        web.Dock=DockStyle.Fill;Controls.Add(web);
        FormClosing+=(s,e)=>{
            if(canExit)return;
            e.Cancel=true;
            if(e.CloseReason==CloseReason.UserClosing && !check && tray.Visible){
                Hide();
                if(!tip){tray.ShowBalloonTip(2300,Text,"Arka planda çalışıyor · Running in the tray",ToolTipIcon.Info);tip=true;}
            }else Shutdown();
        };
        tray.Icon=trayIcon;tray.Text="Steam HourForge X";tray.DoubleClick+=(s,e)=>Restore(false);
        var menu=new ContextMenuStrip();
        menu.Items.Add("Aç / Open",null,(s,e)=>Restore(false));
        menu.Items.Add("Mini panel",null,(s,e)=>Restore(true));
        menu.Items.Add("Çıkış / Exit",null,(s,e)=>Shutdown());
        tray.ContextMenuStrip=menu;
        timer.Tick+=(s,e)=>{if(wake.WaitOne(0))Restore(false);SendGame();};
        Shown+=Boot;
    }
    async void Boot(object sender,EventArgs e){
        try{
            var node=Path.Combine(Root,".runtime","node-v26.15.1-win-x64","node.exe");
            var info=new ProcessStartInfo{
                FileName=File.Exists(node)?node:"node.exe", Arguments="dist\\index.js",
                WorkingDirectory=Root,UseShellExecute=false,CreateNoWindow=true,
                RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true};
            info.EnvironmentVariables["HOURFORGE_DESKTOP"]="1";
            info.EnvironmentVariables["HOURFORGE_CHECK"]=check?(demo?"demo":"1"):"";
            info.EnvironmentVariables["DASHBOARD_HOST"]="127.0.0.1";
            while(!closing){
                var ready=new TaskCompletionSource<int>();
                var child=new Process{StartInfo=info,EnableRaisingEvents=true};
                server=child;
                child.OutputDataReceived+=(s,line)=>{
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
                if(MessageBox.Show(this,message,TitleText,MessageBoxButtons.RetryCancel,
                    MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)!=DialogResult.Retry){
                    Shutdown();return;
                }
                // Only the failed child is released. Retry the real bind from scratch.
                server=null;
                child.Dispose();
            }
            if(closing)return;
            if(headless){result=0;Shutdown();return;}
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
                if(message=="ready"){core.PostWebMessageAsString(mini?"mini":"full");loaded.TrySetResult(true);}
                else if(message=="mini"||message=="full")Restore(message=="mini");
                else if(message.StartsWith("notify:")&&!check&&message.Length<=240)
                    tray.ShowBalloonTip(3000,"Steam HourForge X",message.Substring(7),ToolTipIcon.Info);
            };
            core.WindowCloseRequested+=(s,p)=>Shutdown();
            core.Navigate(origin+"/");
            if(await Task.WhenAny(loaded.Task,Task.Delay(25000))!=loaded.Task)throw new Exception("Panel yanıt vermedi. Desktop UI did not finish loading.");
            if(closing)return;
            if(server.HasExited)throw new Exception("Yerel sunucu kapandı. The local server stopped.");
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
            tray.Visible=true;timer.Start();SendGame();server.StandardInput.WriteLine("launch");
        }catch(Exception error){
            result=1;
            if(error is WebView2RuntimeNotFoundException)Report(new Exception("Microsoft Edge WebView2 Runtime bulunamadı. Install WebView2 Runtime from Microsoft."));
            else Report(error);
            Shutdown();
        }
    }
    async Task CaptureSample(string name){
        if(!check||!demo)return;
        await Task.Delay(850);
        using(var output=File.Create(Path.Combine(Root,".runtime","sample-"+name+".png")))
            await web.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,output);
    }
    void SendGame(){
        if(closing||check)return;
        try{
            using(var steam=Registry.CurrentUser.OpenSubKey(@"Software\Valve\Steam"))
            using(var active=Registry.CurrentUser.OpenSubKey(@"Software\Valve\Steam\ActiveProcess")){
                uint game=steam==null?0:unchecked((uint)Convert.ToInt32(steam.GetValue("RunningAppID",0)));
                uint user=active==null?0:unchecked((uint)Convert.ToInt32(active.GetValue("ActiveUser",0)));
                server.StandardInput.WriteLine("game "+user+" "+game);
            }
        }catch(Exception){/* Steam's own playingState signal is independent. */}
    }
    void Restore(bool compact){
        if(closing)return;
        Show();WindowState=FormWindowState.Normal;
        if(mini!=compact){
            if(compact){previous=Bounds;MinimumSize=new Size(320,410);ClientSize=new Size(400,520);}
            else{MinimumSize=new Size(760,525);Bounds=previous;}
            mini=compact;TopMost=compact;
        }
        if(web.CoreWebView2!=null)web.CoreWebView2.PostWebMessageAsString(compact?"mini":"full");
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
        if(disposing){timer.Dispose();tray.Dispose();if(server!=null)server.Dispose();}
        base.Dispose(disposing);
        if(disposing){
            if(windowIcon!=null)windowIcon.Dispose();
            if(trayIcon!=null)trayIcon.Dispose();
        }
    }
}
