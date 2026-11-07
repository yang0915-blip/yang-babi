Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase

$stateFile = Join-Path $PSScriptRoot 'state.json'
$S = 5
$TOP = 12

$win = New-Object Windows.Window
$win.WindowStyle = 'None'
$win.AllowsTransparency = $true
$win.Background = (New-Object Windows.Media.BrushConverter).ConvertFrom('#01000000')
$win.Topmost = $true
$win.ShowInTaskbar = $false
$win.ResizeMode = 'NoResize'
$win.Title = '양바비'

$root = New-Object Windows.Controls.Canvas
$win.Content = $root

$layers = @((New-Object Windows.Controls.Canvas), (New-Object Windows.Controls.Canvas))
$layers | ForEach-Object { [void]$root.Children.Add($_) }

$bubble = New-Object Windows.Controls.Border
$bubble.Background = [Windows.Media.Brushes]::White
$bubble.BorderBrush = (New-Object Windows.Media.BrushConverter).ConvertFrom('#2a1709')
$bubble.BorderThickness = 3
$bubble.CornerRadius = 10
$bubble.Padding = '12,4,12,6'
$bubbleText = New-Object Windows.Controls.TextBlock
$bubbleText.FontFamily = 'Malgun Gothic'
$bubbleText.FontWeight = 'Bold'
$bubbleText.FontSize = 22
$bubbleText.Foreground = $bubble.BorderBrush
$bubble.Child = $bubbleText
[void]$root.Children.Add($bubble)

$tagText = New-Object Windows.Controls.TextBlock
$tagText.FontFamily = 'Malgun Gothic'
$tagText.FontWeight = 'Bold'
$tagText.Foreground = (New-Object Windows.Media.BrushConverter).ConvertFrom('#5e3416')
[void]$root.Children.Add($tagText)

$conv = New-Object Windows.Media.BrushConverter
$brushes = @{}
$script:dur = 1.0
$script:split = 0.5
$script:lastWrite = [datetime]::MinValue
$clock = [Diagnostics.Stopwatch]::StartNew()

function Load-State {
  if (-not (Test-Path $stateFile)) { return }
  $mt = (Get-Item $stateFile).LastWriteTimeUtc
  if ($mt -eq $script:lastWrite) { return }
  try { $d = [IO.File]::ReadAllText($stateFile, [Text.Encoding]::UTF8) | ConvertFrom-Json } catch { return }
  $script:lastWrite = $mt
  $win.Width = $d.w * $S
  $win.Height = ($d.h + $TOP) * $S
  $script:dur = [double]$d.dur
  $script:split = [double]$d.split
  for ($i = 0; $i -lt 2; $i++) {
    $layer = $layers[$i]
    $layer.Children.Clear()
    foreach ($r in $d.frames[$i]) {
      $c = [string]$r[3]
      if (-not $brushes.ContainsKey($c)) { $b = $conv.ConvertFrom($c); $b.Freeze(); $brushes[$c] = $b }
      $rect = New-Object Windows.Shapes.Rectangle
      $rect.Width = [int]$r[2] * $S
      $rect.Height = $S
      $rect.Fill = $brushes[$c]
      [Windows.Controls.Canvas]::SetLeft($rect, [int]$r[0] * $S)
      [Windows.Controls.Canvas]::SetTop($rect, ([int]$r[1] + $TOP) * $S)
      [void]$layer.Children.Add($rect)
    }
  }
  if ($d.tag) {
    $tagText.Text = $d.tag.text
    $tagText.FontSize = [double]$d.tag.size * $S * 0.95
    $tagText.Measure([Windows.Size]::new([double]::PositiveInfinity, [double]::PositiveInfinity))
    [Windows.Controls.Canvas]::SetLeft($tagText, [double]$d.tag.cx * $S - $tagText.DesiredSize.Width / 2)
    [Windows.Controls.Canvas]::SetTop($tagText, ([double]$d.tag.base + $TOP) * $S - $tagText.DesiredSize.Height * 0.85)
  }
  if ($d.bubble) {
    $bubbleText.Text = $d.bubble
    $bubble.Visibility = 'Visible'
    $bubble.Measure([Windows.Size]::new([double]::PositiveInfinity, [double]::PositiveInfinity))
    [Windows.Controls.Canvas]::SetLeft($bubble, ($win.Width - $bubble.DesiredSize.Width) / 2)
    [Windows.Controls.Canvas]::SetTop($bubble, 6)
  } else {
    $bubble.Visibility = 'Collapsed'
  }
}

$win.Add_MouseLeftButtonDown({
  if ($_.ClickCount -ge 2) { $win.Close(); return }
  $win.DragMove()
})
$win.Add_MouseRightButtonUp({
  $menu.PlacementTarget = $win
  $menu.IsOpen = $true
  $_.Handled = $true
})

$menu = New-Object Windows.Controls.ContextMenu
$close = New-Object Windows.Controls.MenuItem
$close.Header = '양바비 닫기'
$close.Add_Click({ $win.Close() })
[void]$menu.Items.Add($close)

$poll = New-Object Windows.Threading.DispatcherTimer
$poll.Interval = [TimeSpan]::FromMilliseconds(500)
$poll.Add_Tick({ Load-State })

$anim = New-Object Windows.Threading.DispatcherTimer
$anim.Interval = [TimeSpan]::FromMilliseconds(50)
$anim.Add_Tick({
  $t = ($clock.Elapsed.TotalSeconds % $script:dur) / $script:dur
  $second = $t -ge $script:split
  $layers[0].Visibility = if ($second) { 'Hidden' } else { 'Visible' }
  $layers[1].Visibility = if ($second) { 'Visible' } else { 'Hidden' }
})

$win.Add_Loaded({
  $wa = [Windows.SystemParameters]::WorkArea
  $win.Left = $wa.Right - $win.Width - 20
  $win.Top = $wa.Bottom - $win.Height - 10
})

Load-State
if ([double]::IsNaN($win.Width)) { $win.Width = 240; $win.Height = 260 }
$poll.Start()
$anim.Start()
[void]$win.ShowDialog()
