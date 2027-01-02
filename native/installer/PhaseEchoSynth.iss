; Installer for Windows (Inno Setup 6): iscc /DBuild=FOLDER_OF_THE_BUILD native\installer\PhaseEchoSynth.iss
#ifndef Build
  #define Build "..\..\build"
#endif
#define Files Build + "\PhaseEchoSynth_artefacts\Release"
#define Version GetVersionNumbersString(Files + "\Standalone\PhaseEchoSynth.exe")

[Setup]
AppId={{6E0B6E4B-6E0C-4B52-9C5C-0F3C3E6B7A51}
AppName=PhaseEchoSynth
AppVersion={#Version}
AppPublisher=PhaseEchoSynth
DefaultDirName={autopf}\PhaseEchoSynth
DefaultGroupName=PhaseEchoSynth
DisableProgramGroupPage=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
PrivilegesRequired=admin
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
OutputBaseFilename=PhaseEchoSynth-Setup
UninstallDisplayIcon={app}\PhaseEchoSynth.exe

[Languages]
Name: "en"; MessagesFile: "compiler:Default.isl"
Name: "de"; MessagesFile: "compiler:Languages\German.isl"

[CustomMessages]
en.Vst3=VST3 plugin for your DAW
de.Vst3=VST3-Plugin für die DAW
en.Program=Program without a DAW
de.Program=Eigenständiges Programm ohne DAW
en.NoWebView=This computer does not have the Microsoft Edge WebView2 Runtime. The sound works without it, but the normal window does not. You can install the runtime from Microsoft at any time: developer.microsoft.com/microsoft-edge/webview2
de.NoWebView=Auf diesem Computer fehlt die Microsoft Edge WebView2 Runtime. Der Klang funktioniert auch ohne sie, die normale Oberfläche aber nicht. Sie können die Runtime jederzeit von Microsoft installieren: developer.microsoft.com/microsoft-edge/webview2

[Components]
Name: "vst3"; Description: "{cm:Vst3}"; Types: full custom
Name: "program"; Description: "{cm:Program}"; Types: full custom

[InstallDelete]
Type: filesandordirs; Name: "{commoncf64}\VST3\PhaseEchoSynth.vst3"; Components: vst3

[Files]
Source: "{#Files}\VST3\PhaseEchoSynth.vst3\*"; DestDir: "{commoncf64}\VST3\PhaseEchoSynth.vst3"; Flags: ignoreversion recursesubdirs createallsubdirs; Components: vst3
Source: "{#Files}\Standalone\PhaseEchoSynth.exe"; DestDir: "{app}"; Flags: ignoreversion; Components: program
Source: "..\THIRD-PARTY-LICENSES.txt"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\LICENSES.md"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\PhaseEchoSynth"; Filename: "{app}\PhaseEchoSynth.exe"; Components: program

[Run]
Filename: "{app}\PhaseEchoSynth.exe"; Description: "{cm:LaunchProgram,PhaseEchoSynth}"; Flags: nowait postinstall skipifsilent unchecked; Components: program

[Code]
function HasWebView: Boolean;
var V: String;
begin
  Result := (RegQueryStringValue(HKLM32, 'SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', V) or
             RegQueryStringValue(HKCU, 'Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}', 'pv', V)) and (V <> '') and (V <> '0.0.0.0');
end;
procedure CurStepChanged(Step: TSetupStep);
begin
  if (Step = ssPostInstall) and not HasWebView then
    SuppressibleMsgBox(CustomMessage('NoWebView'), mbInformation, MB_OK, IDOK);
end;
