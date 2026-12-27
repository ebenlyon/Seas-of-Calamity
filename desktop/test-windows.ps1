# Plays through what a player does, on a real Windows computer: installs the game with the launcher,
# starts a game, gets a patch and a newer launcher, and finds the saved game still there.
# Run desktop/build.sh first. Pictures go to desktop/shots. Uses this computer's own install folder.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms, System.Drawing
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class Mouse {
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern void mouse_event(uint what, uint x, uint y, uint data, UIntPtr extra);
  public static void Click(int x, int y) { SetCursorPos(x, y); System.Threading.Thread.Sleep(100); mouse_event(2, 0, 0, 0, UIntPtr.Zero); mouse_event(4, 0, 0, 0, UIntPtr.Zero); }
}
'@
$A = [System.Windows.Automation.AutomationElement]
$root = "$env:LOCALAPPDATA\SeasOfCalamity"
$feed = 'http://localhost:8000/'
if (Test-Path $root) { throw "$root exists already. This test would overwrite it." }
New-Item -ItemType Directory -Force shots, run | Out-Null
# The test computer has no graphics card, so let the browser engine draw 3D with the processor.
$env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--enable-unsafe-swiftshader --ignore-gpu-blocklist'

function Shot($name) {
  $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $i = New-Object System.Drawing.Bitmap $b.Width, $b.Height
  $g = [System.Drawing.Graphics]::FromImage($i)
  $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
  $i.Save("$PSScriptRoot\shots\$name.png")
  $g.Dispose(); $i.Dispose()
}
function Until($what, [scriptblock]$test, $seconds = 60) {
  $end = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $end) {
    try { $r = & $test } catch { $r = $null }
    if ($r) { Write-Host "ok: $what"; return $r }
    Start-Sleep -Milliseconds 500
  }
  Shot 'failed'
  throw "Timed out waiting for: $what"
}
# Finds something on screen by the start of its text, inside one program's windows.
function Find($process, $text, [switch]$button) {
  foreach ($p in @(Get-Process $process -ErrorAction SilentlyContinue)) {
    $mine = New-Object System.Windows.Automation.PropertyCondition $A::ProcessIdProperty, $p.Id
    foreach ($w in $A::RootElement.FindAll('Children', $mine)) {
      foreach ($e in $w.FindAll('Descendants', [System.Windows.Automation.Condition]::TrueCondition)) {
        if ($e.Current.Name -like "$text*" -and (-not $button -or $e.Current.ControlType -eq [System.Windows.Automation.ControlType]::Button -or $e.Current.ClassName -like '*.BUTTON.*')) { return $e }
      }
    }
  }
}
function Press($process, $text, $seconds = 60) {
  $e = Until "$text can be pressed" { $x = Find $process $text -button; if ($x -and $x.Current.IsEnabled) { $x } } $seconds
  $how = $null
  if ($e.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$how)) { $how.Invoke(); return }
  # The launcher's buttons can only be pressed with the mouse.
  $r = $e.Current.BoundingRectangle
  [Mouse]::Click([int]($r.X + $r.Width / 2), [int]($r.Y + $r.Height / 2))
}
$launcher = 'SeasOfCalamityLauncher'; $game = 'The Seas of Calamity'
function OpenLauncher { Start-Process "$PSScriptRoot\run\$launcher.exe" -ArgumentList '--feed', $feed }
function CloseGame { Get-Process $game | ForEach-Object { $_.CloseMainWindow() | Out-Null }; Until 'the game closes' { -not (Get-Process $game -ErrorAction SilentlyContinue) } | Out-Null }

$server = Start-Process python -ArgumentList '-m', 'http.server', '8000', '--bind', '127.0.0.1', '--directory', "`"$PSScriptRoot\out`"" -PassThru -WindowStyle Hidden
try {
  $manifest = "$PSScriptRoot\out\latest\download\latest.json"
  $latest = Get-Content $manifest -Raw | ConvertFrom-Json
  Copy-Item "out\latest\download\$launcher.exe" run

  Write-Host "--- Install version $($latest.version)"
  OpenLauncher
  Until 'the launcher offers to install' { Find $launcher 'Install' -button } | Out-Null
  Until 'it says the version is ready' { Find $launcher "Version $($latest.version) is ready" } | Out-Null
  Shot '1-launcher'
  Press $launcher 'Patch Notes'
  Start-Sleep 3
  Shot '2-patch-notes'
  [System.Windows.Forms.SendKeys]::SendWait('{ESC}')
  Press $launcher 'Install'
  Until 'the title screen shows' { Find $game "Version $($latest.version)" } 120 | Out-Null
  Until 'the launcher closes' { -not (Get-Process $launcher -ErrorAction SilentlyContinue) } | Out-Null
  Start-Sleep 5
  Shot '3-title'

  Write-Host '--- Play'
  Press $game 'New game'
  Press $game 'Begin'
  Until 'a game starts' { Find $game 'Swarming Tidepool' } | Out-Null
  Start-Sleep 15
  Shot '4-game'
  # The game saves after each choice. Closing right after one checks that the save reaches the disk.
  Press $game 'Finish developing'
  Start-Sleep 2
  CloseGame

  Write-Host '--- Patch the game and the launcher'
  dotnet build -c Release launcher\Launcher.csproj -p:Version=99.0.0 -o run\newer | Out-Null
  Copy-Item "run\newer\$launcher.exe" 'out\newer.exe'
  $latest.version = '99.0.0'; $latest.launcher = 'newer.exe'; $latest.launcherVersion = '99.0.0'
  $latest.launcherSha256 = (Get-FileHash 'out\newer.exe').Hash
  $latest | ConvertTo-Json | Set-Content $manifest
  OpenLauncher
  Until 'the launcher replaces itself' { (Get-Item "run\$launcher.exe").VersionInfo.FileVersion -like '99.*' -and (Find $launcher 'Update to v99.0.0') } | Out-Null
  Until 'the old launcher is gone' { -not (Test-Path "run\$launcher.exe.old") } | Out-Null
  Shot '5-update'
  Press $launcher 'Update to'
  Until 'the saved game is still there' { Find $game 'Continue' } 120 | Out-Null
  if ((Get-Content "$root\Game\version.txt") -ne '99.0.0') { throw 'The patch was not installed.' }
  Start-Sleep 3
  Shot '6-after-patch'

  Write-Host '--- Patch while the game is open'
  $latest.version = '99.0.1'
  $latest | ConvertTo-Json | Set-Content $manifest
  OpenLauncher
  Press $launcher 'Update to'
  Until 'it asks to close the game' { Find $launcher 'Update failed: close the game first' } | Out-Null
  if ((Get-Content "$root\Game\version.txt") -ne '99.0.0') { throw 'The installed game was damaged.' }
  CloseGame

  Write-Host '--- No internet'
  Get-Process $launcher | Stop-Process
  Stop-Process $server
  OpenLauncher
  Until 'it can still play' { Find $launcher "Couldn't reach the update server. You can still play" } | Out-Null
  Press $launcher 'Play'
  Until 'the game opens' { Find $game 'Continue' } 120 | Out-Null
  CloseGame
  Write-Host 'Everything works.'
}
finally {
  Get-Process $launcher, $game, python -ErrorAction SilentlyContinue | Where-Object { $_.Id -eq $server.Id -or $_.ProcessName -ne 'python' } | Stop-Process -ErrorAction SilentlyContinue
}
