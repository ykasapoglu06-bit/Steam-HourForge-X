using System;
using System.Diagnostics;
using System.Globalization;
using System.Drawing;
using System.Runtime.InteropServices;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Threading;

// Compiled with the shipping launcher source and a separate test entry point.
internal static class StartupChecks {
    static void Check(bool ok,string message){
        if(!ok)throw new Exception(message);
    }
    [DllImport("shell32.dll", CharSet=CharSet.Unicode)]
    static extern uint ExtractIconEx(string path,int index,out IntPtr large,out IntPtr small,uint count);
    [DllImport("user32.dll")]
    static extern bool DestroyIcon(IntPtr icon);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)]
    static extern IntPtr LoadImage(IntPtr instance,string path,uint type,int width,int height,uint flags);

    static void CheckVisible(Icon icon,string label){
        using(var bitmap=icon.ToBitmap()){
            int opaque=0,blue=0;
            for(int y=0;y<bitmap.Height;y++)for(int x=0;x<bitmap.Width;x++){
                var color=bitmap.GetPixel(x,y);
                if(color.A<128)continue;
                opaque++;
                if(color.B>color.R+40)blue++;
            }
            Check(opaque>bitmap.Width*bitmap.Height/2 && blue>opaque/10,label+" is missing its logo");
        }
    }

    static void CheckIcons(string root){
        foreach(int size in new[]{16,20,24,28,32,36,40,48,56,64,72,80,96,128}){
            using(var icon=Start.LoadAppIcon(root,new Size(size,size))){
                Check(icon.Width==size && icon.Height==size,"Missing application icon size "+size);
                CheckVisible(icon,"Frame "+size);
            }
        }
        // A 256-pixel ICO entry has a zero width byte. .NET Framework's Icon
        // constructor selects the 128px entry for this request. Use the shell
        // loader and independently check the largest embedded PNG dimensions.
        string ico=Path.Combine(root,"ui","steam-hourforge-x.ico");
        byte[] bytes=File.ReadAllBytes(ico);
        int entry=6+16*14;
        Check(BitConverter.ToUInt16(bytes,4)==15 && bytes[entry]==0 && bytes[entry+1]==0,"Missing jumbo frame");
        int pos=BitConverter.ToInt32(bytes,entry+12),length=BitConverter.ToInt32(bytes,entry+8);
        using(var stream=new MemoryStream(bytes,pos,length,false))
        using(var frame=new Bitmap(stream)){
            Check(frame.Width==256 && frame.Height==256,"Incorrect jumbo PNG size");
        }
        IntPtr jumbo=LoadImage(IntPtr.Zero,ico,1,256,256,0x10);
        Check(jumbo!=IntPtr.Zero,"Windows could not load the jumbo icon");
        try{
            using(var icon=Icon.FromHandle(jumbo)){
                Check(icon.Width==256 && icon.Height==256,"Incorrect shell size");
                CheckVisible(icon,"Jumbo shell icon");
            }
        }finally{DestroyIcon(jumbo);}
        string exe=Path.Combine(root,"Start.exe");
        IntPtr large,small;
        ExtractIconEx(exe,0,out large,out small,1);
        try{
            Check(large!=IntPtr.Zero && small!=IntPtr.Zero,"Missing embedded icons");
            using(var icon=Icon.FromHandle(large))CheckVisible(icon,"Taskbar icon");
            using(var icon=Icon.FromHandle(small))CheckVisible(icon,"Small shell icon");
        }finally{
            if(large!=IntPtr.Zero)DestroyIcon(large);
            if(small!=IntPtr.Zero)DestroyIcon(small);
        }
        using(var associated=Icon.ExtractAssociatedIcon(exe))CheckVisible(associated,"Explorer icon");
        Console.WriteLine("Verified all 15 ICO sizes and embedded Windows shell icons.");
    }
    static void CheckStartupLink(string root) {
        var dir=Directory.CreateDirectory(Path.Combine(Path.GetTempPath(),"HourForge startup "+Guid.NewGuid().ToString("N")));
        string link=Path.Combine(dir.FullName,"Steam HourForge X.lnk");
        try {
            var startup=new StartupShortcut(dir.FullName,Path.Combine(root,"Start.exe"));
            Check(startup.Read()=="off","Not opt-in");
            Check(startup.Change(true)=="on","Unable to create startup link");
            Check(startup.Change(true)=="on" && dir.GetFiles().Length==1,"Duplicate startup links");
            var second=new StartupShortcut(dir.FullName,Path.Combine(dir.FullName,"Start.exe"));
            Check(second.Read()=="conflict" && second.Change(false)=="conflict","Other install removed link");
            Check(second.Change(true)=="conflict" && startup.Read()=="on","Other install redirected link");
            Check(startup.Change(false)=="off" && !File.Exists(link),"Unable to remove own link");
            Check(startup.Change(false)=="off","Disabling twice should work");
            File.WriteAllText(link,"reserved");
            Check(startup.Change(true)!="on" && File.ReadAllText(link)=="reserved","Overwrote unrelated file");
            Check(startup.Change(false)!="off" && File.Exists(link),"Deleted unrelated file");
            Check(new StartupShortcut("",Path.Combine(root,"Start.exe")).Change(true)=="error","Missing startup folder");
        } finally {
            File.Delete(link);
            dir.Delete();
        }
        Console.WriteLine("Verified opt-in, real Windows shortcut, conflicts and removal in an isolated directory.");
    }
    [STAThread]
    static int Main(){
        Thread.CurrentThread.CurrentUICulture=CultureInfo.GetCultureInfo("tr-TR");
        var root=Directory.GetCurrentDirectory();
        CheckIcons(root);
        CheckStartupLink(root);
        var executable=Path.Combine(root,@".runtime\node-v26.15.1-win-x64\node.exe");
        var absolute="\""+executable+"\"  \""+Path.Combine(root,@"dist\index.js")+"\"";
        Check(StartupNotice.MatchesApp("node.exe",absolute,executable,root),"Legacy launcher not recognized");
        Check(StartupNotice.MatchesApp("node.exe","node.exe dist\\index.js",executable,root),"Desktop launcher not recognized");
        Check(!StartupNotice.MatchesApp("node.exe","node.exe dist\\index.js",@"C:\Other\node.exe",root),"Other Node project");
        Check(!StartupNotice.MatchesApp("node.exe","node.exe other.js",executable,root),"Other script");
        var earlier=new StartupNotice.Owner{HourForge=true};
        Check(StartupNotice.Reason(41,earlier).Contains("Programı kapat"),"Earlier instance guidance");
        Check(StartupNotice.Reason(41,null).Contains("17321"),"Unavailable listener metadata");
        Check(!StartupNotice.Reason(42,null).Contains("Başka bir program"),"Access error");
        Check(StartupNotice.Reason(43,null).Contains("config.json"),"Settings error");
        Check(!StartupNotice.Reason(1,null).Contains("17321"),"Generic error");
        using(var sock=new Socket(AddressFamily.InterNetwork,SocketType.Stream,ProtocolType.Tcp)){
            sock.Bind(new IPEndPoint(IPAddress.Loopback,0));
            sock.Listen(1);
            var endpoint=(IPEndPoint)sock.LocalEndPoint;
            var owner=StartupNotice.FindOwner(endpoint.Port,root);
            int pid=Process.GetCurrentProcess().Id;
            Check(owner.Pid==pid && !owner.HourForge,"Check local WMI access and listener identity");
            string message=StartupNotice.Reason(41,owner);
            Check(message.Contains("StartupChecks.exe") && message.Contains(pid.ToString()),"Missing process name or PID");
            Check(!message.Contains(root),"Local path must remain private");
            Check(!sock.Poll(1000,SelectMode.SelectRead),"Unrelated process received traffic");
            Console.WriteLine("Local listener identified by PID and name without contacting it.");
        }
        Console.WriteLine("Native startup checks passed.");
        return 0;
    }
}
