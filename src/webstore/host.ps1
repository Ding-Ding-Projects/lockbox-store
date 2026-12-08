# Lockbox web store host. Run it through host.bat.
#   host.bat             menu: pick a mode with the keyboard
#   host.bat --detached  start in the background, wait for health, show the links
#   host.bat --logs      start if needed, then watch live status and logs
#   host.bat --status    show whether it is running and answering
#   host.bat --stop      stop the store (the container is kept)
#   host.bat --setup     ask again for the settings in .env (arrow-key form with live checks;
#                        set LOCKBOX_PLAIN_SETUP=1 for plain line-by-line questions)
#   host.bat --validate NAME VALUE  check one setting the way setup does
# Works with Windows PowerShell 5.1 and PowerShell 7.
$Mode = ''
if ($args.Count -gt 0) { $Mode = [string]$args[0] }
$ErrorActionPreference = 'Continue'  # native tools write normal progress to stderr; results are checked by exit code
Set-Location -LiteralPath $PSScriptRoot
$EnvPath = Join-Path $PSScriptRoot '.env'
$Config = Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'config.json') | ConvertFrom-Json
$Port = [int]$Config.port
$Title = 'Lockbox web store'
try { $Title = (Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'site.json') | ConvertFrom-Json).site.title } catch { }
$Interactive = [Environment]::UserInteractive -and -not [Console]::IsInputRedirected

function Say([string]$Text, [string]$Color = 'Gray') { Write-Host $Text -ForegroundColor $Color }
function Fail([string]$Text) { Say "X $Text" 'Red'; exit 1 }

function Test-Docker {
  $null = & docker version --format '{{.Server.Version}}' 2>$null
  if ($LASTEXITCODE -ne 0) { Fail 'Docker is not running or not installed. Start Docker Desktop and try again.' }
  $null = & docker compose version 2>$null
  if ($LASTEXITCODE -ne 0) { Fail 'Docker Compose is missing. Update Docker Desktop and try again.' }
}

function Read-EnvFile {
  $map = [ordered]@{}
  if (Test-Path -LiteralPath $EnvPath) {
    foreach ($line in Get-Content -LiteralPath $EnvPath) {
      if ($line -match '^\s*([A-Z0-9_]+)\s*=\s*(.*)$') { $map[$Matches[1]] = $Matches[2] }
    }
  }
  return $map
}
function Write-EnvFile($map) {
  $lines = @('# Settings for the web store. Keep this file private.')
  foreach ($k in $map.Keys) { $lines += "$k=$(([string]$map[$k]) -replace '[\r\n]', '')" }
  # UTF-8 without a byte order mark, so Docker Compose and the server read the first line cleanly.
  [IO.File]::WriteAllLines($EnvPath, [string[]]$lines, (New-Object Text.UTF8Encoding $false))
}
function New-Secret { $b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); return (($b | ForEach-Object { $_.ToString('x2') }) -join '') }
function New-Passcode {
  $w = 'amber','birch','cedar','delta','ember','fjord','grove','harbor','iris','juniper','kite','lumen','maple','nova','orbit','pebble','quartz','river','sage','tide','umber','vale','willow','zephyr'
  $r = New-Object Random
  return "$($w[$r.Next($w.Count)])-$($w[$r.Next($w.Count)])-$($w[$r.Next($w.Count)])-$($r.Next(100, 1000))"
}
function Read-Plain([string]$Label, [string]$Default) {
  $hint = ''
  if ($Default) { $hint = " [$Default]" }
  $v = Read-Host "$Label$hint"
  if (-not $v) { return $Default }
  return $v.Trim()
}
function Read-Hidden([string]$Label, [bool]$Keep) {
  $hint = ''
  if ($Keep) { $hint = ' (Enter keeps the saved one)' }
  $s = Read-Host "$Label$hint" -AsSecureString
  $p = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))
  return $p
}

# Checks one setting against the others. Returns '' when it is fine, or what is wrong with it.
function Test-Setting([string]$Key, [string]$Value, $map) {
  switch ($Key) {
    'REGISTRY' {
      if (-not $Value) { return 'Enter the registry host, for example registry-1.docker.io.' }
      if ($Value -notmatch '^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?(:[0-9]{1,5})?$') { return 'Use a host name with an optional :port, without https:// or a path.' }
    }
    'REPOSITORY' {
      if (-not $Value) { return 'Enter the catalog repository, for example yourname/catalog.' }
      if ($Value -cnotmatch '^[a-z0-9]+([._-][a-z0-9]+)*(/[a-z0-9]+([._-][a-z0-9]+)*)+$') { return 'Use lowercase owner/name, for example yourname/catalog.' }
    }
    'PULL_USER' { if ($Value -match '\s') { return 'A user name has no spaces.' } }
    'PULL_TOKEN' { if ($map -and $map['PULL_USER'] -and -not $Value) { return 'A private repository needs an access token.' } }
    'CATALOG_PASSWORD' { if (-not $Value) { return 'Enter the catalog password.' } }
    'STORE_PASSCODE' { if ($Value.Length -lt 8) { return 'Use at least 8 characters, or choose Make a new passcode.' } }
  }
  return ''
}
function Get-SettingProblems($map) {
  $out = @()
  foreach ($k in 'REGISTRY','REPOSITORY','PULL_USER','PULL_TOKEN','CATALOG_PASSWORD','STORE_PASSCODE') {
    $e = Test-Setting $k ([string]$map[$k]) $map
    if ($e) { $out += "${k}: $e" }
  }
  return $out
}

# The arrow-key form needs a real console window; anything else gets the line-by-line questions.
function Test-Tui {
  if ($env:LOCKBOX_PLAIN_SETUP) { return $false }
  try { return ([Console]::WindowWidth -ge 50 -and [Console]::WindowHeight -ge 16) } catch { return $false }
}
function Fit([string]$s, [int]$w) { if ($s.Length -gt $w) { return $s.Substring(0, $w) }; return $s.PadRight($w) }

# Edits one row in place. Every key re-checks the value and shows the result under it.
# Returns the new value, or $null to leave the row as it was (Esc, or Enter on an empty secret).
function Read-Field([string]$Key, [string]$Label, [bool]$Hidden, $map) {
  $text = ''
  if (-not $Hidden) { $text = [string]$map[$Key] }
  $fresh = $true   # the first key typed replaces the old value; Backspace edits it instead
  Write-Host "`n"
  $top = [Console]::CursorTop - 2
  $w = [Math]::Max(20, [Console]::WindowWidth - 1)
  while ($true) {
    $probe = @{}; foreach ($k in $map.Keys) { $probe[$k] = $map[$k] }
    $keep = $Hidden -and -not $text -and [bool]$map[$Key]
    if (-not $keep) { $probe[$Key] = $text }
    $err = Test-Setting $Key ([string]$probe[$Key]) $probe
    $shown = $text
    if ($Hidden) { $shown = '*' * $text.Length }
    $l1 = "  ${Label}: $shown"
    $l2 = '  ok'; $color = 'Green'
    if ($keep) { $l2 = '  Enter keeps the saved one.' } elseif ($err) { $l2 = "  ! $err"; $color = 'Yellow' }
    [Console]::SetCursorPosition(0, $top)
    Write-Host (Fit $l1 $w)
    Write-Host (Fit $l2 $w) -ForegroundColor $color -NoNewline
    [Console]::SetCursorPosition([Math]::Min($l1.Length, $w), $top)
    $k = [Console]::ReadKey($true)
    if ($k.Key -eq 'Enter') { if ($keep) { return $null }; return $text.Trim() }
    if ($k.Key -eq 'Escape') { return $null }
    if ($k.Key -eq 'Backspace') { $fresh = $false; if ($text.Length) { $text = $text.Substring(0, $text.Length - 1) }; continue }
    if ($k.KeyChar -and -not [char]::IsControl($k.KeyChar)) { if ($fresh) { $text = '' }; $fresh = $false; $text += $k.KeyChar }
  }
}

function Invoke-SetupForm($map) {
  $sel = 0; $note = ''; $gen = $false
  while ($true) {
    $rows = @(
      @{ k = 'REGISTRY'; l = 'Registry' },
      @{ k = 'REPOSITORY'; l = 'Catalog repository' },
      @{ k = 'PULL_USER'; l = 'Registry user (empty if public)' }
    )
    if ($map['PULL_USER']) { $rows += @{ k = 'PULL_TOKEN'; l = 'Access token'; h = $true } }
    $rows += @{ k = 'CATALOG_PASSWORD'; l = 'Catalog password'; h = $true }
    $rows += @{ k = 'STORE_PASSCODE'; l = 'Visitor passcode' }
    $rows += @{ a = 'new'; l = 'Make a new passcode' }
    $rows += @{ a = 'save'; l = 'Save' }
    $rows += @{ a = 'quit'; l = 'Quit without saving' }
    if ($sel -ge $rows.Count) { $sel = $rows.Count - 1 }
    $bad = @($rows | Where-Object { $_.k -and (Test-Setting $_.k ([string]$map[$_.k]) $map) })
    Clear-Host
    Say "Set up $Title" 'Cyan'
    Say 'Up and Down (or j and k, Tab) choose a row, Enter changes it, Esc quits without saving.' 'DarkGray'
    Say ''
    for ($i = 0; $i -lt $rows.Count; $i++) {
      $r = $rows[$i]
      $mark = ' '; $color = 'Gray'
      if ($i -eq $sel) { $mark = '>'; $color = 'White' }
      if ($r.k) {
        $v = [string]$map[$r.k]
        $shown = $v
        if ($r.h) { $shown = $(if ($v) { 'saved' } else { 'not set' }) } elseif (-not $v) { $shown = '(empty)' }
        if ($r.k -eq 'STORE_PASSCODE' -and $gen) { $shown += '  (new: write it down)' }
        $err = Test-Setting $r.k $v $map
        Write-Host (" $mark {0,-33} {1}" -f $r.l, $shown) -ForegroundColor $color -NoNewline
        if ($err) { Write-Host "   ! $err" -ForegroundColor Yellow } else { Write-Host '   ok' -ForegroundColor Green }
      } else {
        if ($r.a -eq 'new') { Say '' }
        Say " $mark [$($r.l)]" $color
      }
    }
    Say ''
    if ($note) { Say $note 'Yellow' }
    $key = [Console]::ReadKey($true)
    $note = ''
    $ch = [string]$key.KeyChar
    if ($key.Key -eq 'UpArrow' -or $ch -ceq 'k' -or ($key.Key -eq 'Tab' -and ($key.Modifiers -band [ConsoleModifiers]::Shift))) { $sel = ($sel - 1 + $rows.Count) % $rows.Count; continue }
    if ($key.Key -eq 'DownArrow' -or $ch -ceq 'j' -or $key.Key -eq 'Tab') { $sel = ($sel + 1) % $rows.Count; continue }
    if ($key.Key -eq 'Escape') { Clear-Host; Fail 'Setup cancelled. Nothing was written.' }
    if ($key.Key -ne 'Enter') { continue }
    $r = $rows[$sel]
    if ($r.k) {
      Say "Change $($r.l). Typing replaces it, Backspace edits it, Enter keeps it, Esc leaves the row as it was." 'DarkGray'
      $v = Read-Field $r.k $r.l ([bool]$r.h) $map
      if ($null -ne $v) { $map[$r.k] = $v; if ($r.k -eq 'STORE_PASSCODE') { $gen = $false } }
      if ($r.k -eq 'PULL_USER' -and -not $map['PULL_USER']) { $map['PULL_TOKEN'] = '' }
    } elseif ($r.a -eq 'new') {
      $map['STORE_PASSCODE'] = New-Passcode; $gen = $true
      $note = 'Made a new visitor passcode. Write it down: after saving it is only in .env.'
    } elseif ($r.a -eq 'quit') {
      Clear-Host; Fail 'Setup cancelled. Nothing was written.'
    } elseif ($bad.Count) {
      $note = "Fix the rows marked ! first: $(($bad | ForEach-Object { $_.l }) -join ', ')."
    } else {
      Write-EnvFile $map
      Clear-Host
      Say 'Saved .env.' 'Green'
      if ($gen) { Say "Visitor passcode: $($map['STORE_PASSCODE'])  (write it down)" 'Yellow' }
      return
    }
  }
}

# Asks only for what is missing (or everything with -All), shows a review, then writes .env.
# Without a console it takes the same names from the environment, or stops and names what is missing.
function Invoke-Setup([bool]$All = $false) {
  $map = Read-EnvFile
  foreach ($k in 'REGISTRY','REPOSITORY','PULL_USER','PULL_TOKEN','CATALOG_PASSWORD','STORE_PASSCODE','SESSION_SECRET') { if (-not $map.Contains($k)) { $map[$k] = '' } }
  if (-not $map['SESSION_SECRET']) { $map['SESSION_SECRET'] = New-Secret }
  $required = 'REGISTRY','REPOSITORY','CATALOG_PASSWORD','STORE_PASSCODE'
  $missing = @($required | Where-Object { -not $map[$_] })
  if (-not $All -and $missing.Count -eq 0) { Write-EnvFile $map; return }
  if (-not $Interactive) {
    foreach ($k in @($map.Keys)) { $v = [Environment]::GetEnvironmentVariable($k); if ($v -and (-not $map[$k] -or $All)) { $map[$k] = $v } }
    $made = $false
    if (-not $map['STORE_PASSCODE']) { $map['STORE_PASSCODE'] = New-Passcode; $made = $true }
    $missing = @($required | Where-Object { -not $map[$_] })
    if ($missing.Count) { Fail "Missing settings: $($missing -join ', '). Set them as environment variables or run host.bat in a console." }
    foreach ($e in @(Get-SettingProblems $map)) { Say "! $e" 'Yellow' }
    if ($made) { Say "New visitor passcode: $($map['STORE_PASSCODE'])  (shown once; it is saved in .env)" 'Yellow' }
    Write-EnvFile $map; return
  }
  if (-not $map['REGISTRY']) { $map['REGISTRY'] = 'registry-1.docker.io' }
  if (Test-Tui) { Invoke-SetupForm $map; return }
  Say ''
  Say "Set up $Title" 'Cyan'
  Say 'Press Enter to keep the value in brackets. Nothing is shown while you type a password or token.' 'DarkGray'
  while ($true) {
    $map['REGISTRY'] = Read-Plain 'Registry' $map['REGISTRY']
    $map['REPOSITORY'] = Read-Plain 'Catalog repository (for example yourname/catalog)' $map['REPOSITORY']
    $map['PULL_USER'] = Read-Plain 'Registry user for a private repository (empty if public)' $map['PULL_USER']
    if ($map['PULL_USER']) { $t = Read-Hidden 'Access token' ([bool]$map['PULL_TOKEN']); if ($t) { $map['PULL_TOKEN'] = $t } } else { $map['PULL_TOKEN'] = '' }
    $p = Read-Hidden 'Catalog password' ([bool]$map['CATALOG_PASSWORD']); if ($p) { $map['CATALOG_PASSWORD'] = $p }
    $generated = $false
    $c = Read-Plain 'Passcode for visitors (Enter makes one)' $map['STORE_PASSCODE']
    if (-not $c) { $c = New-Passcode; $generated = $true }
    $map['STORE_PASSCODE'] = $c
    Say ''
    Say 'Review' 'Cyan'
    Say "  Registry     $($map['REGISTRY'])"
    Say "  Repository   $($map['REPOSITORY'])"
    Say "  Pull user    $(if ($map['PULL_USER']) { $map['PULL_USER'] } else { '(public)' })"
    Say "  Token        $(if ($map['PULL_TOKEN']) { 'saved' } else { 'none' })"
    Say "  Password     $(if ($map['CATALOG_PASSWORD']) { 'saved' } else { 'MISSING' })"
    Say "  Passcode     $($map['STORE_PASSCODE'])$(if ($generated) { '  (new: write it down, it is shown once)' })"
    $problems = @(Get-SettingProblems $map)
    if ($problems.Count) { foreach ($e in $problems) { Say "  ! $e" 'Yellow' }; Say 'Answer again to fix them.' 'Yellow'; continue }
    $a = Read-Host 'Save these settings? [Y]es, [B]ack to change them, [Q]uit without saving'
    if ($a -match '^[Qq]') { Fail 'Setup cancelled. Nothing was written.' }
    if ($a -match '^[Bb]') { continue }
    Write-EnvFile $map
    Say 'Saved .env.' 'Green'
    return
  }
}

function Get-LanUrls {
  $ips = @()
  try {
    $ips = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction Stop | Where-Object { $_.IPAddress -notmatch '^(127\.|169\.254\.)' -and $_.InterfaceAlias -notmatch 'vEthernet|Loopback' } | ForEach-Object { $_.IPAddress }
  } catch {
    $ips = [Net.Dns]::GetHostAddresses([Net.Dns]::GetHostName()) | Where-Object { $_.AddressFamily -eq 'InterNetwork' -and $_.ToString() -notmatch '^(127\.|169\.254\.)' } | ForEach-Object { $_.ToString() }
  }
  return @($ips | ForEach-Object { "http://${_}:$Port/" })
}
function Test-Healthy {
  try { $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 -Uri "http://127.0.0.1:$Port/healthz"; return $r.StatusCode -eq 200 } catch { return $false }
}
function Get-State {
  $id = (& docker compose ps -q store 2>$null | Select-Object -First 1)
  if (-not $id) { return 'not created' }
  $s = (& docker inspect -f '{{.State.Status}}' $id 2>$null)
  if ($s) { return $s } else { return 'unknown' }
}
function Show-Links {
  Say ''
  Say "$Title is running." 'Green'
  Say "  On this computer:  http://127.0.0.1:$Port/"
  $lan = Get-LanUrls
  if ($lan.Count) { foreach ($u in $lan) { Say "  On your network:   $u" 'Cyan' } } else { Say '  No network address found; check that this computer is on the network.' 'Yellow' }
  Say '  Keep it on your local network. Do not forward this port to the internet.' 'DarkGray'
}

function Start-Store {
  Test-Docker
  Invoke-Setup
  Say "Starting $Title on port $Port..." 'Cyan'
  & docker compose up -d --build
  if ($LASTEXITCODE -ne 0) { Fail "docker compose exited with code $LASTEXITCODE." }
  Say 'Waiting for the store to answer (up to 3 minutes)...'
  $deadline = (Get-Date).AddMinutes(3)
  while ((Get-Date) -lt $deadline) {
    if (Test-Healthy) { Show-Links; return }
    Start-Sleep -Seconds 2
  }
  Say 'The store did not answer in time. Last lines of its log:' 'Red'
  & docker compose logs --tail 20 store
  exit 1
}
function Show-Status {
  Test-Docker
  $state = Get-State
  $health = 'not answering'
  if (Test-Healthy) { $health = 'answering' }
  Say "$Title  container: $state  health: $health  port: $Port"
  if ($health -eq 'answering') { Show-Links }
}
function Stop-Store {
  Test-Docker
  & docker compose stop
  if ($LASTEXITCODE -ne 0) { Fail "docker compose stop exited with code $LASTEXITCODE." }
  Say "$Title stopped. Its container and cache are kept; start it again any time." 'Green'
}

# Live status and logs. Keys: F follow or pause, R restart, S stop the store, Q leave (the store keeps running).
function Watch-Logs {
  $follow = $true
  $lines = @()
  $note = ''
  while ($true) {
    if ($follow) { $lines = @(& docker compose logs --no-color --tail 200 store 2>&1 | ForEach-Object { "$_" }) }
    $state = Get-State
    $health = 'not answering'
    if (Test-Healthy) { $health = 'answering' }
    $h = [Math]::Max(10, [Console]::WindowHeight)
    $w = [Math]::Max(40, [Console]::WindowWidth - 1)
    Clear-Host
    Say "$Title  |  container: $state  |  health: $health  |  http://127.0.0.1:$Port/" 'Cyan'
    Say "[F] $(if ($follow) { 'pause' } else { 'follow' })   [R] restart   [S] stop the store   [Q] leave (keeps running)   service: store" 'DarkGray'
    if ($note) { Say $note 'Yellow' }
    Say ('-' * $w) 'DarkGray'
    $show = $lines | Select-Object -Last ($h - 6)
    foreach ($l in $show) { if ($l.Length -gt $w) { $l = $l.Substring(0, $w) }; Write-Host $l }
    $note = ''
    $until = (Get-Date).AddSeconds(2)
    while ((Get-Date) -lt $until) {
      if ([Console]::KeyAvailable) {
        $k = [Console]::ReadKey($true).Key
        if ($k -eq 'Q' -or $k -eq 'Escape') { Clear-Host; Say "Left the log view. $Title is still $state." 'Green'; return }
        if ($k -eq 'F') { $follow = -not $follow; break }
        if ($k -eq 'R') { & docker compose restart store *> $null; $note = 'Restarted.'; break }
        if ($k -eq 'S') { & docker compose stop *> $null; $note = 'Stopped. Press Q to leave or R to start again.'; break }
      }
      Start-Sleep -Milliseconds 100
    }
  }
}

function Show-Menu {
  $items = @(
    @{ n = '1'; l = 'Start in the background and show the links' },
    @{ n = '2'; l = 'Start and watch live status and logs' },
    @{ n = '3'; l = 'Status' },
    @{ n = '4'; l = 'Stop' },
    @{ n = '5'; l = 'Change the settings' },
    @{ n = 'Q'; l = 'Quit' }
  )
  $sel = 0
  while ($true) {
    Say ''
    Say "$Title (port $Port)" 'Cyan'
    Say 'Up and Down choose, Enter runs it, or press the number.' 'DarkGray'
    for ($i = 0; $i -lt $items.Count; $i++) {
      if ($i -eq $sel) { Say "> [$($items[$i].n)] $($items[$i].l)" 'White' } else { Say "  [$($items[$i].n)] $($items[$i].l)" }
    }
    $key = [Console]::ReadKey($true)
    $pick = [string]$key.KeyChar
    if ($key.Key -eq 'UpArrow' -or $pick -ceq 'k') { $sel = ($sel - 1 + $items.Count) % $items.Count; Clear-MenuLines ($items.Count + 3); continue }
    if ($key.Key -eq 'DownArrow' -or $pick -ceq 'j' -or $key.Key -eq 'Tab') { $sel = ($sel + 1) % $items.Count; Clear-MenuLines ($items.Count + 3); continue }
    if ($key.Key -eq 'Enter') { $pick = $items[$sel].n }
    switch -regex ($pick) {
      '1' { Start-Store }
      '2' { if (-not (Test-Healthy)) { Start-Store }; Watch-Logs }
      '3' { Show-Status }
      '4' { Stop-Store }
      '5' { Invoke-Setup $true }
      '[qQ]' { return }
      default { Clear-MenuLines ($items.Count + 3) }
    }
  }
}
# Moves back over the menu so choosing with the arrows redraws it in place.
function Clear-MenuLines([int]$n) {
  try { $top = [Math]::Max(0, [Console]::CursorTop - $n); [Console]::SetCursorPosition(0, $top) } catch { }
}

switch ($Mode.ToLowerInvariant()) {
  '--detached' { Start-Store; exit 0 }
  '--logs' { if (-not $Interactive) { Fail 'The log view needs a console. Use --detached instead.' }; Test-Docker; if (-not (Test-Healthy)) { Start-Store }; Watch-Logs; exit 0 }
  '--status' { Show-Status; exit 0 }
  '--stop' { Stop-Store; exit 0 }
  '--setup' { Invoke-Setup $true; exit 0 }
  '--validate' {
    # host.bat --validate NAME VALUE checks one setting the way setup does, without writing anything.
    $map = Read-EnvFile
    if ($args.Count -lt 2) { Fail 'Use --validate NAME VALUE, for example --validate REPOSITORY yourname/catalog.' }
    $value = ''
    if ($args.Count -gt 2) { $value = [string]$args[2] }
    $map[[string]$args[1]] = $value
    $e = Test-Setting ([string]$args[1]) $value $map
    if ($e) { Say $e 'Yellow'; exit 1 }
    Say 'ok' 'Green'; exit 0
  }
  '' { if (-not $Interactive) { Start-Store; exit 0 }; Show-Menu; exit 0 }
  default { Fail "Unknown option $Mode. Use --detached, --logs, --status, --stop, --setup or --validate." }
}
