# Saves a picture of the screen. Area (left,top,right,bottom): the window in it. Colours: the window must have as many different colours;
# an empty window and the simple controls have only few, a 3D scene has thousands.
param([string]$Picture, [string]$Area = '0,30,1240,800', [int]$Colours = 0)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$m = New-Object System.Drawing.Bitmap $b.Width, $b.Height
$g = [System.Drawing.Graphics]::FromImage($m)
$g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
$m.Save($Picture, [System.Drawing.Imaging.ImageFormat]::Png)
$a = $Area.Split(',') | ForEach-Object { [int]$_ }
$seen = @{}; $n = 0; $sum = 0
for ($y = [Math]::Max(0, $a[1]); $y -lt [Math]::Min($b.Height, $a[3]); $y += 7) { for ($x = [Math]::Max(0, $a[0]); $x -lt [Math]::Min($b.Width, $a[2]); $x += 7) { $c = $m.GetPixel($x, $y); $seen[$c.ToArgb()] = 1; $n++; $sum += $c.GetBrightness() } }
$g.Dispose(); $m.Dispose()
Write-Output "Picture $(Split-Path -Leaf $Picture): screen $($b.Width) x $($b.Height), window $Area, $($seen.Count) colours in $n points, brightness $([math]::Round($sum / [Math]::Max(1, $n), 3))"
if ($seen.Count -lt $Colours) { throw "The window has only $($seen.Count) colours: no 3D scene?" }
