# Yang Babi desktop window (Windows).
# ASCII only on purpose: Windows PowerShell 5.1 misreads UTF-8 files without a BOM,
# so every visible label comes from frames.json (read explicitly as UTF-8).
#
# Lives in  %USERPROFILE%\yang-babi\  next to:
#   frames.json      sprites for every state + menu labels (written by the plugin)
#   sessions\*.json  one { state, at } file per Claude session (written by the plugin)
#   briefing.json    today's to-do list (written by the plugin)
#   names.txt, folders.txt  personal lists, edited in Notepad
#   config.json      size, position, always-on-top (written here)
#   babi.ico         icon generated from the idle sprite (written here)
param([switch]$Install)

Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Drawing, System.Windows.Forms

$base = $PSScriptRoot
$framesFile = Join-Path $base 'frames.json'
$sessDir = Join-Path $base 'sessions'
$briefFile = Join-Path $base 'briefing.json'
$cfgFile = Join-Path $base 'config.json'
$icoFile = Join-Path $base 'babi.ico'
$errLog = Join-Path $base 'error.log'

trap {
  try { Add-Content -Path $errLog -Value ("[{0}] {1} {2}" -f (Get-Date), $_, $_.InvocationInfo.PositionMessage) -Encoding UTF8 } catch {}
  continue
}

function Read-Json([string]$path) {
  try { return ([IO.File]::ReadAllText($path, [Text.Encoding]::UTF8) | ConvertFrom-Json) } catch { return $null }
}

# ---------- icon + desktop shortcut ----------

function Make-Icon($d) {
  $st = $d.states.idle
  if (-not $st) { return $false }
  $size = 256
  $s = 5
  $offX = [int](($size - [int]$d.w * $s) / 2)
  $offY = [int](($size - [int]$d.h * $s) / 2)
  $bmp = New-Object Drawing.Bitmap($size, $size, [Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [Drawing.Graphics]::FromImage($bmp)
  $g.Clear([Drawing.Color]::Transparent)
  foreach ($r in $st.frames[0]) {
    $brush = New-Object Drawing.SolidBrush([Drawing.ColorTranslator]::FromHtml([string]$r[3]))
    $g.FillRectangle($brush, $offX + [int]$r[0] * $s, $offY + [int]$r[1] * $s, [int]$r[2] * $s, $s)
    $brush.Dispose()
  }
  $g.Dispose()
  $ms = New-Object IO.MemoryStream
  $bmp.Save($ms, [Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
  $png = $ms.ToArray()
  $ms.Dispose()
  $fs = [IO.File]::Create($icoFile)
  $bw = New-Object IO.BinaryWriter($fs)
  $bw.Write([uint16]0); $bw.Write([uint16]1); $bw.Write([uint16]1)
  $bw.Write([byte]0); $bw.Write([byte]0); $bw.Write([byte]0); $bw.Write([byte]0)
  $bw.Write([uint16]1); $bw.Write([uint16]32)
  $bw.Write([uint32]$png.Length); $bw.Write([uint32]22)
  $bw.Write($png)
  $bw.Dispose()
  $fs.Dispose()
  return $true
}

function Install-Shortcut($d) {
  $name = 'Yang Babi'
  if ($d -and $d.labels -and $d.labels.title) { $name = [string]$d.labels.title }
  $desktop = [Environment]::GetFolderPath('Desktop')
  $lnk = Join-Path $desktop ($name + '.lnk')
  if (Test-Path $lnk) { Remove-Item $lnk -Force }
  $ws = New-Object -ComObject WScript.Shell
  $sc = $ws.CreateShortcut($lnk)
  $sc.TargetPath = Join-Path $env:WINDIR 'System32\conhost.exe'
  $sc.Arguments = '--headless powershell.exe -NoProfile -STA -ExecutionPolicy Bypass -File "' + (Join-Path $base 'babi.ps1') + '"'
  $sc.WorkingDirectory = $base
  if (Test-Path $icoFile) { $sc.IconLocation = $icoFile + ',0' }
  $sc.Save()
}

if ($Install) {
  $d = Read-Json $framesFile
  if ($d) { [void](Make-Icon $d) }
  Install-Shortcut $d
  exit
}

# ---------- single instance ----------

$createdNew = $false
$mutex = New-Object Threading.Mutex($true, 'Local\YangBabiWindow', [ref]$createdNew)
if (-not $createdNew) { exit }

# ---------- settings ----------

$MIN_S = 2
$MAX_S = 12
$script:S = 5
$script:topmost = $true
$script:savedLeft = $null
$script:savedTop = $null
$script:briefSeen = 0.0
$cfg = Read-Json $cfgFile
if ($cfg) {
  if ($cfg.scale -ge $MIN_S -and $cfg.scale -le $MAX_S) { $script:S = [int]$cfg.scale }
  if ($cfg.topmost -is [bool]) { $script:topmost = $cfg.topmost }
  if ($cfg.briefSeen) { $script:briefSeen = [double]$cfg.briefSeen }
  if ($null -ne $cfg.left -and $null -ne $cfg.top) { $script:savedLeft = [double]$cfg.left; $script:savedTop = [double]$cfg.top }
}

function Save-Config {
  try {
    $o = @{ scale = $script:S; topmost = $script:topmost; left = $win.Left; top = $win.Top; briefSeen = $script:briefSeen }
    [IO.File]::WriteAllText($cfgFile, ($o | ConvertTo-Json), (New-Object Text.UTF8Encoding($false)))
  } catch {}
}

# ---------- window ----------

$conv = New-Object Windows.Media.BrushConverter
$win = New-Object Windows.Window
$win.WindowStyle = 'None'
$win.AllowsTransparency = $true
$win.Background = $conv.ConvertFrom('#01000000')
$win.Topmost = $script:topmost
$win.ShowInTaskbar = $false
$win.ResizeMode = 'NoResize'
$win.Title = 'Yang Babi'
$win.Width = 48 * $script:S
$win.Height = 52 * $script:S

$root = New-Object Windows.Controls.Canvas
$win.Content = $root
$layers = @((New-Object Windows.Controls.Canvas), (New-Object Windows.Controls.Canvas))
$layers | ForEach-Object { [void]$root.Children.Add($_) }

$bubble = New-Object Windows.Controls.Border
$bubble.Background = [Windows.Media.Brushes]::White
$bubble.BorderBrush = $conv.ConvertFrom('#2a1709')
$bubble.Visibility = 'Collapsed'
$bubbleText = New-Object Windows.Controls.TextBlock
$bubbleText.FontFamily = 'Malgun Gothic'
$bubbleText.FontWeight = 'Bold'
$bubbleText.Foreground = $bubble.BorderBrush
$bubble.Child = $bubbleText
[void]$root.Children.Add($bubble)

$tagText = New-Object Windows.Controls.TextBlock
$tagText.FontFamily = 'Malgun Gothic'
$tagText.FontWeight = 'Bold'
$tagText.Foreground = $conv.ConvertFrom('#5e3416')
[void]$root.Children.Add($tagText)

$brushes = @{}
$script:data = $null
$script:framesStamp = [datetime]::MinValue
$script:shown = ''
$script:lastState = 'idle'
$script:say = ''
$script:dur = 1.0
$script:split = 0.5
$clock = [Diagnostics.Stopwatch]::StartNew()

function Load-Frames {
  if (-not (Test-Path $framesFile)) { return }
  $mt = (Get-Item $framesFile).LastWriteTimeUtc
  if ($mt -eq $script:framesStamp) { return }
  $d = Read-Json $framesFile
  if (-not $d -or -not $d.states) { return }
  $script:data = $d
  $script:framesStamp = $mt
  $script:shown = ''
  if ($d.labels -and $d.labels.title) { $win.Title = [string]$d.labels.title }
  # keep the icon in step with the sprite
  try {
    if (-not (Test-Path $icoFile) -or (Get-Item $icoFile).LastWriteTimeUtc -lt $mt) { [void](Make-Icon $d) }
  } catch {}
}

# Which state to show: every session writes its own file; the most urgent one wins.
# Stale files fall back to idle so a closed or crashed session cannot pin the pet.
function Get-State {
  if (-not (Test-Path $sessDir)) { return 'idle' }
  $now = [double][DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
  $rank = @{ idle = 0; done = 1; working = 2; waiting = 3 }
  $best = 'idle'
  $said = ''
  foreach ($f in Get-ChildItem -Path $sessDir -Filter *.json -File -ErrorAction SilentlyContinue) {
    $s = Read-Json $f.FullName
    if (-not $s) { return $script:lastState }   # caught mid-write: keep what is shown
    $st = [string]$s.state
    $age = $now - [double]$s.at
    if ($st -eq 'ended' -or $age -gt 43200000) { Remove-Item $f.FullName -Force -ErrorAction SilentlyContinue; continue }
    if ($st -eq 'done' -and $age -gt 60000) { $st = 'idle' }
    if ($st -eq 'working' -and $age -gt 900000) { $st = 'idle' }
    if ($st -eq 'waiting' -and $age -gt 7200000) { $st = 'idle' }
    if ($st -eq 'waiting' -and $s.say) { $said = [string]$s.say }
    if ($rank.ContainsKey($st) -and $rank[$st] -gt $rank[$best]) { $best = $st }
  }
  $script:say = $said
  return $best
}

function Render([string]$state) {
  $d = $script:data
  if (-not $d) { return }
  $st = $d.states.$state
  if (-not $st) { return }
  $S = $script:S
  $k = $S / 5.0
  $top = [int]$d.top
  $win.Width = [int]$d.w * $S
  $win.Height = ([int]$d.h + $top) * $S
  $script:dur = [double]$st.dur
  $script:split = [double]$st.split
  for ($i = 0; $i -lt 2; $i++) {
    $layer = $layers[$i]
    $layer.Children.Clear()
    foreach ($r in $st.frames[$i]) {
      $c = [string]$r[3]
      if (-not $brushes.ContainsKey($c)) { $b = $conv.ConvertFrom($c); $b.Freeze(); $brushes[$c] = $b }
      $rect = New-Object Windows.Shapes.Rectangle
      $rect.Width = [int]$r[2] * $S
      $rect.Height = $S
      $rect.Fill = $brushes[$c]
      [Windows.Controls.Canvas]::SetLeft($rect, [int]$r[0] * $S)
      [Windows.Controls.Canvas]::SetTop($rect, ([int]$r[1] + $top) * $S)
      [void]$layer.Children.Add($rect)
    }
  }
  $inf = [Windows.Size]::new([double]::PositiveInfinity, [double]::PositiveInfinity)
  if ($d.tag) {
    $tagText.Text = [string]$d.tag.text
    $tagText.FontSize = [double]$d.tag.size * $S * 0.95
    $tagText.Measure($inf)
    [Windows.Controls.Canvas]::SetLeft($tagText, [double]$d.tag.cx * $S - $tagText.DesiredSize.Width / 2)
    [Windows.Controls.Canvas]::SetTop($tagText, ([double]$d.tag.base + $top) * $S - $tagText.DesiredSize.Height * 0.85)
  }
  $bubble.BorderThickness = New-Object Windows.Thickness([Math]::Max(1, 3 * $k))
  $bubble.CornerRadius = New-Object Windows.CornerRadius(10 * $k)
  $bubble.Padding = New-Object Windows.Thickness((12 * $k), (4 * $k), (12 * $k), (6 * $k))
  $bubbleText.FontSize = [Math]::Max(8, 22 * $k)
  if ($st.bubble) {
    $bubbleText.Text = [string]$st.bubble
    if ($state -eq 'waiting' -and $script:say) {
      $bubbleText.Text = $script:say
      $bubbleText.FontSize = [Math]::Max(8, 17 * $k)
    }
    $bubble.Visibility = 'Visible'
    $bubble.Measure($inf)
    [Windows.Controls.Canvas]::SetLeft($bubble, ($win.Width - $bubble.DesiredSize.Width) / 2)
    [Windows.Controls.Canvas]::SetTop($bubble, 6 * $k)
  } else {
    $bubble.Visibility = 'Collapsed'
  }
}

function Update-View {
  Load-Frames
  $state = Get-State
  $script:lastState = $state
  $key = '{0}|{1}|{2}|{3}' -f $state, $script:S, $script:framesStamp.Ticks, $script:say
  if ($key -eq $script:shown) { return }
  Render $state
  $script:shown = $key
}

# ---------- size, position ----------

function Test-OnScreen([double]$left, [double]$top) {
  $m = 1.0
  $src = [Windows.PresentationSource]::FromVisual($win)
  if ($src) { $m = $src.CompositionTarget.TransformToDevice.M11 }
  $cx = [int](($left + $win.Width / 2) * $m)
  $cy = [int](($top + $win.Height / 2) * $m)
  foreach ($sc in [System.Windows.Forms.Screen]::AllScreens) {
    if ($sc.Bounds.Contains($cx, $cy)) { return $true }
  }
  return $false
}

function Move-Default {
  $wa = [Windows.SystemParameters]::WorkArea
  $win.Left = $wa.Right - $win.Width - 20
  $win.Top = $wa.Bottom - $win.Height - 10
}

# Resize around the bottom-right corner so the pet stays put.
function Set-Scale([int]$n) {
  $n = [Math]::Max($MIN_S, [Math]::Min($MAX_S, $n))
  if ($n -eq $script:S) { return }
  $right = $win.Left + $win.Width
  $bottom = $win.Top + $win.Height
  $script:S = $n
  $win.Width = 48 * $n
  $win.Height = 52 * $n
  Update-View
  $win.Left = $right - $win.Width
  $win.Top = $bottom - $win.Height
  if (-not (Test-OnScreen $win.Left $win.Top)) { Move-Default }
  Save-Config
}

# ---------- morning briefing ----------

$script:briefWin = $null
$script:briefStamp = [datetime]::MinValue

function Close-Brief {
  if ($script:briefWin) { $w = $script:briefWin; $script:briefWin = $null; $w.Close() }
}

function Add-BriefLine($panel, [string]$text, [double]$size, [string]$color, [bool]$bold, [double]$gap) {
  $t = New-Object Windows.Controls.TextBlock
  $t.Text = $text
  $t.FontFamily = 'Malgun Gothic'
  $t.FontSize = $size
  $t.Foreground = $conv.ConvertFrom($color)
  if ($bold) { $t.FontWeight = 'Bold' }
  $t.TextWrapping = 'Wrap'
  $t.Margin = New-Object Windows.Thickness(0, $gap, 0, 0)
  [void]$panel.Children.Add($t)
}

# The tail of the speech bubble: a white wedge that covers the card's border,
# with only its two slanted sides drawn. $dir 1 points down, -1 points up.
function New-Tail([int]$dir) {
  $c = New-Object Windows.Controls.Canvas
  $c.Width = 22
  $c.Height = 16
  $c.HorizontalAlignment = 'Left'
  $y0 = 0; $y1 = 15
  if ($dir -lt 0) { $y0 = 16; $y1 = 1 }
  $fill = New-Object Windows.Shapes.Polygon
  $side = New-Object Windows.Shapes.Polyline
  foreach ($pt in @(@(1, $y0), @(13, $y1), @(21, $y0))) {
    $fill.Points.Add((New-Object Windows.Point($pt[0], $pt[1])))
    $side.Points.Add((New-Object Windows.Point($pt[0], $pt[1])))
  }
  $fill.Fill = [Windows.Media.Brushes]::White
  $side.Stroke = $conv.ConvertFrom('#2a1709')
  $side.StrokeThickness = 3
  $side.StrokeLineJoin = 'Round'
  [void]$c.Children.Add($fill)
  [void]$c.Children.Add($side)
  return $c
}

# Keep the bubble on the dog: tail tip at its head, or above the small
# "check this" bubble while that one is showing.
function Move-Brief {
  $w = $script:briefWin
  if (-not $w) { return }
  $m = 1.0
  $src = [Windows.PresentationSource]::FromVisual($win)
  if ($src) { $m = $src.CompositionTarget.TransformToDevice.M11 }
  $headX = $win.Left + 26 * $script:S
  $headY = $win.Top + 15 * $script:S
  if ($bubble.Visibility -eq 'Visible') { $headY = $win.Top }
  $pt = New-Object Drawing.Point([int]($headX * $m), [int](($win.Top + $win.Height / 2) * $m))
  $wa = [System.Windows.Forms.Screen]::FromPoint($pt).WorkingArea
  $x = [Math]::Max($wa.Left / $m + 4, [Math]::Min($headX - $w.ActualWidth / 2, $wa.Right / $m - $w.ActualWidth - 4))
  $above = ($headY - $w.ActualHeight) -ge ($wa.Top / $m)
  $script:tailDown.Visibility = if ($above) { 'Visible' } else { 'Collapsed' }
  $script:tailUp.Visibility = if ($above) { 'Collapsed' } else { 'Visible' }
  $tx = [Math]::Max(14, [Math]::Min($headX - $x - 13, $w.ActualWidth - 36))
  $script:tailDown.Margin = New-Object Windows.Thickness($tx, -3, 0, 0)
  $script:tailUp.Margin = New-Object Windows.Thickness($tx, 0, 0, -3)
  $w.Left = $x
  $w.Top = if ($above) { $headY - $w.ActualHeight } else { $win.Top + $win.Height }
}

function Show-Brief {
  $b = Read-Json $briefFile
  if (-not $b) { return }
  Close-Brief
  $w = New-Object Windows.Window
  $w.WindowStyle = 'None'
  $w.AllowsTransparency = $true
  $w.Background = [Windows.Media.Brushes]::Transparent
  $w.ShowInTaskbar = $false
  $w.ShowActivated = $false
  $w.ResizeMode = 'NoResize'
  $w.Topmost = $true
  $w.Title = 'Yang Babi briefing'
  $w.SizeToContent = 'WidthAndHeight'
  $w.ToolTip = $L.briefClose
  $k = [Math]::Max(0.8, [Math]::Min(1.3, $script:S / 5.0))
  $card = New-Object Windows.Controls.Border
  $card.Background = [Windows.Media.Brushes]::White
  $card.BorderBrush = $conv.ConvertFrom('#2a1709')
  $card.BorderThickness = New-Object Windows.Thickness(3)
  $card.CornerRadius = New-Object Windows.CornerRadius(14)
  $card.Padding = New-Object Windows.Thickness(16, 9, 16, 12)
  $card.MaxWidth = 320 * $k
  $panel = New-Object Windows.Controls.StackPanel
  $card.Child = $panel
  Add-BriefLine $panel ([string]$b.title) (18 * $k) '#2a1709' $true 0
  foreach ($line in $b.lines) {
    Add-BriefLine $panel ([string]$line.folder) (12 * $k) '#8a5a2b' $true 8
    Add-BriefLine $panel ([string]$line.text) (14 * $k) '#2a1709' $false 1
  }
  $script:tailUp = New-Tail -1
  $script:tailDown = New-Tail 1
  [Windows.Controls.Panel]::SetZIndex($script:tailUp, 1)
  $stack = New-Object Windows.Controls.StackPanel
  foreach ($part in @($script:tailUp, $card, $script:tailDown)) { [void]$stack.Children.Add($part) }
  $script:tailUp.Visibility = 'Collapsed'
  $w.Content = $stack
  $w.Add_MouseLeftButtonUp({ Close-Brief })
  $script:briefWin = $w
  $w.Show()
  $w.UpdateLayout()
  Move-Brief
  $script:briefSeen = [double]$b.at
}

# A new briefing opens by itself once; after that only from the menu.
function Update-Brief {
  if (-not (Test-Path $briefFile)) { return }
  $mt = (Get-Item $briefFile).LastWriteTimeUtc
  if ($mt -eq $script:briefStamp) { return }
  $b = Read-Json $briefFile
  if (-not $b) { return }
  $script:briefStamp = $mt
  if ([double]$b.at -le $script:briefSeen) { return }
  if ([string]$b.date -ne (Get-Date -Format 'yyyy-MM-dd')) { return }
  Show-Brief
  Save-Config
}

function Open-List([string]$name) {
  $p = Join-Path $base $name
  if (-not (Test-Path $p)) { [IO.File]::WriteAllText($p, '') }
  Start-Process notepad.exe -ArgumentList ('"' + $p + '"')
}

# ---------- menu ----------

$L = @{
  sizePrefix = 'Size: '; sizes = @('Small', 'Medium', 'Large', 'Extra large')
  wheel = '(mouse wheel for fine steps)'; topmost = 'Always on top'
  reset = 'Reset position'; shortcut = 'Create desktop icon'; close = 'Close'
  brief = 'Show briefing'; briefClose = 'Click to close'; names = 'Edit name list'; folders = 'Edit briefing folders'
}
$first = Read-Json $framesFile
if ($first -and $first.labels) {
  foreach ($key in @('sizePrefix', 'wheel', 'topmost', 'reset', 'shortcut', 'close', 'brief', 'briefClose', 'names', 'folders')) {
    if ($first.labels.$key) { $L[$key] = [string]$first.labels.$key }
  }
  if ($first.labels.sizes -and @($first.labels.sizes).Count -eq 4) { $L.sizes = @($first.labels.sizes) }
}

$menu = New-Object Windows.Controls.ContextMenu
$miBrief = New-Object Windows.Controls.MenuItem
$miBrief.Header = $L.brief
$miBrief.Add_Click({ Show-Brief; Save-Config })
[void]$menu.Items.Add($miBrief)
$miNames = New-Object Windows.Controls.MenuItem
$miNames.Header = $L.names
$miNames.Add_Click({ Open-List 'names.txt' })
[void]$menu.Items.Add($miNames)
$miFolders = New-Object Windows.Controls.MenuItem
$miFolders.Header = $L.folders
$miFolders.Add_Click({ Open-List 'folders.txt' })
[void]$menu.Items.Add($miFolders)
[void]$menu.Items.Add((New-Object Windows.Controls.Separator))
$sizeSteps = @(3, 5, 8, 11)
for ($i = 0; $i -lt 4; $i++) {
  $mi = New-Object Windows.Controls.MenuItem
  $mi.Header = $L.sizePrefix + [string]$L.sizes[$i]
  $mi.Tag = $sizeSteps[$i]
  $mi.Add_Click({ Set-Scale ([int]$this.Tag) })
  [void]$menu.Items.Add($mi)
}
$hint = New-Object Windows.Controls.MenuItem
$hint.Header = $L.wheel
$hint.IsEnabled = $false
[void]$menu.Items.Add($hint)
[void]$menu.Items.Add((New-Object Windows.Controls.Separator))

$miTop = New-Object Windows.Controls.MenuItem
$miTop.Header = $L.topmost
$miTop.IsCheckable = $true
$miTop.IsChecked = $script:topmost
$miTop.Add_Click({
  $script:topmost = [bool]$this.IsChecked
  $win.Topmost = $script:topmost
  Save-Config
})
[void]$menu.Items.Add($miTop)

$miReset = New-Object Windows.Controls.MenuItem
$miReset.Header = $L.reset
$miReset.Add_Click({ Move-Default; Save-Config })
[void]$menu.Items.Add($miReset)

$miIcon = New-Object Windows.Controls.MenuItem
$miIcon.Header = $L.shortcut
$miIcon.Add_Click({
  try {
    if ($script:data) { [void](Make-Icon $script:data) }
    Install-Shortcut $script:data
  } catch {}
})
[void]$menu.Items.Add($miIcon)
[void]$menu.Items.Add((New-Object Windows.Controls.Separator))

$miClose = New-Object Windows.Controls.MenuItem
$miClose.Header = $L.close
$miClose.Add_Click({ Close-Brief; $win.Close() })
[void]$menu.Items.Add($miClose)

# ---------- input ----------

# Drag to move. Closing is menu-only: a double-click used to close it by accident.
$win.Add_MouseLeftButtonDown({
  try { $win.DragMove() } catch {}
  Save-Config
})
$win.Add_MouseWheel({
  if ($_.Delta -gt 0) { Set-Scale ($script:S + 1) } else { Set-Scale ($script:S - 1) }
  $_.Handled = $true
})
$win.Add_MouseRightButtonUp({
  $menu.PlacementTarget = $win
  $menu.IsOpen = $true
  $_.Handled = $true
})

# ---------- timers ----------

$poll = New-Object Windows.Threading.DispatcherTimer
$poll.Interval = [TimeSpan]::FromMilliseconds(500)
$poll.Add_Tick({ Update-View; Update-Brief; Move-Brief })
$win.Add_LocationChanged({ Move-Brief })

$anim = New-Object Windows.Threading.DispatcherTimer
$anim.Interval = [TimeSpan]::FromMilliseconds(50)
$anim.Add_Tick({
  $t = ($clock.Elapsed.TotalSeconds % $script:dur) / $script:dur
  $second = $t -ge $script:split
  $layers[0].Visibility = if ($second) { 'Hidden' } else { 'Visible' }
  $layers[1].Visibility = if ($second) { 'Visible' } else { 'Hidden' }
})

$win.Add_Loaded({
  if ($null -ne $script:savedLeft -and (Test-OnScreen $script:savedLeft $script:savedTop)) {
    $win.Left = $script:savedLeft
    $win.Top = $script:savedTop
  } else {
    Move-Default
  }
})

Update-View
$poll.Start()
$anim.Start()
[void]$win.ShowDialog()
