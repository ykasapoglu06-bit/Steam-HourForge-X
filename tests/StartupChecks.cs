using System;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Threading;

// Compiled with the shipping launcher source and a separate test entry point.
internal static class StartupChecks {
    static void Check(bool ok,string message){
        if(!ok)throw new Exception(message);
    }
    static int Main(){
        Thread.CurrentThread.CurrentUICulture=CultureInfo.GetCultureInfo("tr-TR");
        var root=Directory.GetCurrentDirectory();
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
