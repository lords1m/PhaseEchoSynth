# Saves a picture of the screen.
param([string]$Picture)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$m = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($m)
$g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
$m.Save($Picture, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $m.Dispose()
