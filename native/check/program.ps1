# Starts the program, takes a picture of the screen, closes the window and looks at the exit code.
param([string]$Exe, [string]$Picture, [int]$Seconds = 8, [int]$Colours = 0)
$ErrorActionPreference = 'Stop'
$p = Start-Process -FilePath $Exe -PassThru
$null = $p.Handle # without this, the exit code is not there later
for ($i = 0; $i -lt 60 -and -not $p.HasExited; $i++) { Start-Sleep -Milliseconds 500; $p.Refresh(); if ($p.MainWindowHandle -ne 0) { break } }
if ($p.HasExited) { throw "The program ended at once, exit code $($p.ExitCode)" }
if ($p.MainWindowHandle -eq 0) { $p.Kill(); throw 'The program has no window after 30 s' }
Write-Output "Window: '$($p.MainWindowTitle)' after $($i * 0.5) s"
Start-Sleep -Seconds $Seconds
$p.Refresh()
if ($p.HasExited) { throw "The program ended by itself, exit code $($p.ExitCode)" }
if (-not $p.Responding) { $p.Kill(); throw 'The program does not answer' }
Add-Type -Namespace Pes -Name Win -MemberDefinition '[DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, int[] r);'
$r = New-Object int[] 4
$null = [Pes.Win]::GetWindowRect($p.MainWindowHandle, $r)
& "$PSScriptRoot/picture.ps1" -Picture $Picture -Area "$($r -join ',')" -Colours $Colours
Write-Output "Memory: $([math]::Round($p.WorkingSet64 / 1MB)) MB"
$null = $p.CloseMainWindow()
if (-not $p.WaitForExit(20000)) { $p.Kill(); throw 'The program does not close' }
Write-Output "Exit code $($p.ExitCode)"
if ($p.ExitCode -ne 0) { throw 'The exit code is not 0' }
