# Lockbox web store host. Run it through host.bat.
#   host.bat             menu: pick a mode with the keyboard
#   host.bat --detached  start in the background, wait for health, show the links
#   host.bat --logs      start if needed, then watch live status and logs
#   host.bat --status    show whether it is running and answering
#   host.bat --stop      stop the store (the container is kept)
#   host.bat --setup     ask again for the settings in .env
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
    if ($made -and $missing.Count -eq 0) { Say "New visitor passcode: $($map['STORE_PASSCODE'])  (shown once; it is saved in .env)" 'Yellow' }
    if ($missing.Count) { Fail "Missing settings: $($missing -join ', '). Set them as environment variables or run host.bat in a console." }
    Write-EnvFile $map; return
  }
  Say ''
  Say "Set up $Title" 'Cyan'
  Say 'Press Enter to keep the value in brackets. Nothing is shown while you type a password or token.' 'DarkGray'
  while ($true) {
    $map['REGISTRY'] = Read-Plain 'Registry' ($(if ($map['REGISTRY']) { $map['REGISTRY'] } else { 'registry-1.docker.io' }))
    $map['REPOSITORY'] = Read-Plain 'Catalog repository (for example yourname/catalog)' $map['REPOSITORY']
    $map['PULL_USER'] = Read-Plain 'Registry user for a private repository (empty if public)' $map['PULL_USER']
    if ($map['PULL_USER']) { $t = Read-Hidden 'Access token' ([bool]$map['PULL_TOKEN']); if ($t) { $map['PULL_TOKEN'] = $t } }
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
    $missing = @($required | Where-Object { -not $map[$_] })
    if ($missing.Count) { Say "Still missing: $($missing -join ', ')" 'Yellow'; continue }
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
  while ($true) {
    Say ''
    Say "$Title (port $Port)" 'Cyan'
    Say '  [1] Start in the background and show the links'
    Say '  [2] Start and watch live status and logs'
    Say '  [3] Status'
    Say '  [4] Stop'
    Say '  [5] Change the settings'
    Say '  [Q] Quit'
    $k = [Console]::ReadKey($true).KeyChar
    switch -regex ($k) {
      '1' { Start-Store }
      '2' { if (-not (Test-Healthy)) { Start-Store }; Watch-Logs }
      '3' { Show-Status }
      '4' { Stop-Store }
      '5' { Invoke-Setup $true }
      '[qQ]' { return }
    }
  }
}

switch ($Mode.ToLowerInvariant()) {
  '--detached' { Start-Store; exit 0 }
  '--logs' { if (-not $Interactive) { Fail 'The log view needs a console. Use --detached instead.' }; Test-Docker; if (-not (Test-Healthy)) { Start-Store }; Watch-Logs; exit 0 }
  '--status' { Show-Status; exit 0 }
  '--stop' { Stop-Store; exit 0 }
  '--setup' { Invoke-Setup $true; exit 0 }
  '' { if (-not $Interactive) { Start-Store; exit 0 }; Show-Menu; exit 0 }
  default { Fail "Unknown option $Mode. Use --detached, --logs, --status, --stop or --setup." }
}
