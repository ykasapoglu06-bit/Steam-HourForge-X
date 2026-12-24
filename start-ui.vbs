Option Explicit
Dim shell,files,folder,entry
Set shell=CreateObject("WScript.Shell")
Set files=CreateObject("Scripting.FileSystemObject")
folder=files.GetParentFolderName(WScript.ScriptFullName)
shell.CurrentDirectory=folder
entry=folder & "\Start.exe"
If Not files.FileExists(entry) Then entry=folder & "\Start.bat"
shell.Run Chr(34) & entry & Chr(34), 1, False
