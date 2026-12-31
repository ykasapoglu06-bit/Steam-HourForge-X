[Setup]
AppId=SteamHourForgeX.Desktop
AppName=Steam HourForge X
AppVersion={#ProductVersion}
AppPublisher=Joseph-06
AppPublisherURL=https://github.com/ykasapoglu06-bit/Steam-HourForge-X
DefaultDirName={localappdata}\Programs\Steam HourForge X
DisableProgramGroupPage=yes
DisableDirPage=no
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputBaseFilename=Setup
SetupIconFile={#SourceRoot}\ui\steam-hourforge-x.ico
UninstallDisplayIcon={app}\Start.exe
Compression=lzma2/fast
SolidCompression=yes
WizardStyle=modern

CloseApplications=no
RestartApplications=no
[Languages]
Name: "en"; MessagesFile: "compiler:Default.isl"
Name: "tr"; MessagesFile: "compiler:Languages\Turkish.isl"
Name: "de"; MessagesFile: "compiler:Languages\German.isl"
[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; Flags: unchecked
[Files]
Source: "{#SourceRoot}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
[Icons]
Name: "{userprograms}\Steam HourForge X"; Filename: "{app}\Start.exe"; WorkingDir: "{app}"
Name: "{userdesktop}\Steam HourForge X"; Filename: "{app}\Start.exe"; WorkingDir: "{app}"; Tasks: desktopicon
[Run]
Filename: "{app}\Start.exe"; Description: "{cm:LaunchProgram,Steam HourForge X}"; Flags: nowait postinstall skipifsilent
Filename: "{app}\Start.exe"; Flags: nowait; Check: IsUpdate
[UninstallRun]
Filename: "{app}\Start.exe"; Parameters: "--remove-startup"; Flags: runhidden waituntilterminated skipifdoesntexist; RunOnceId: "RemoveStartup"

[Code]
function IsUpdate(): Boolean;
begin
  Result := ExpandConstant('{param:HOURFORGEUPDATE|0}') = '1';
end;

function Closed(): Boolean;
var
  I: Integer;
begin
  for I := 1 to 80 do begin
    if not CheckForMutexes('Local\HourForge.Install.34') then begin
      Result := True;
      exit;
    end;
    if not IsUpdate() then break;
    Sleep(250);
  end;
  Result := False;
  MsgBox('Önce Steam HourForge X uygulamasını tepsiden kapatın. / Exit Steam HourForge X from the tray first.', mbError, MB_OK);
end;

function InitializeSetup(): Boolean;
begin
  Result := Closed();
end;

function InitializeUninstall(): Boolean;
begin
  Result := Closed();
end;
