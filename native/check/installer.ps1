# Installs without questions, starts the installed program, takes everything out again. For a test machine: it changes Program Files.
param([string]$Setup, [string]$Picture, [int]$Colours = 0)
$ErrorActionPreference = 'Stop'
$app = "$env:ProgramFiles\PhaseEchoSynth"
$vst = "$env:CommonProgramFiles\VST3\PhaseEchoSynth.vst3"
if ((Test-Path $app) -or (Test-Path $vst)) { throw 'PhaseEchoSynth is installed already' }
$p = Start-Process -FilePath $Setup -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART' -PassThru -Wait
if ($p.ExitCode -ne 0) { throw "Installer: exit code $($p.ExitCode)" }
foreach ($f in "$app\PhaseEchoSynth.exe", "$app\THIRD-PARTY-LICENSES.txt", "$vst\Contents\x86_64-win\PhaseEchoSynth.vst3") { if (-not (Test-Path $f)) { throw "Missing: $f" }; Write-Output "Installed: $f" }
& "$PSScriptRoot/program.ps1" -Exe "$app\PhaseEchoSynth.exe" -Picture $Picture -Seconds 40 -Colours $Colours
$p = Start-Process -FilePath "$app\unins000.exe" -ArgumentList '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART' -PassThru -Wait
if ($p.ExitCode -ne 0) { throw "Uninstaller: exit code $($p.ExitCode)" }
for ($i = 0; $i -lt 20 -and ((Test-Path "$app\PhaseEchoSynth.exe") -or (Test-Path $vst)); $i++) { Start-Sleep -Milliseconds 500 }
if ((Test-Path "$app\PhaseEchoSynth.exe") -or (Test-Path $vst)) { throw 'The uninstaller left files' }
Write-Output 'Uninstalled'
