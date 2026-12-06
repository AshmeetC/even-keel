<#
.SYNOPSIS
  Even Keel: start everything the pitch needs with one command.

.DESCRIPTION
  Starts webapp\server.py on 0.0.0.0:8770 so the phone can reach the laptop, with a fresh random live token, and
  prints the laptop's address for the phone, the token, and the three URLs the presenter needs.
  On that shared network the server is read-only for everyone else: a sync is accepted only from this laptop,
  live pushes and saves only with the token (see API.md).

  -Rehearse also runs the stand-in phone (tools\fake_phone.py, follow mode at 6 breaths a minute) against it, so
  the live view can be checked without the phone. Its beats are made up and marked SIMULATED.

  Ctrl+C stops the server (and the stand-in phone).

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File webapp\run_demo.ps1
.EXAMPLE
  powershell -ExecutionPolicy Bypass -File webapp\run_demo.ps1 -Rehearse
#>
param(
    [switch]$Rehearse,
    [int]$Port = 8770,
    [string]$ListenOn = "0.0.0.0",
    [string]$Python = "E:\sensorbio\research\venv\Scripts\python.exe"
)

$ErrorActionPreference = "Stop"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$server = Join-Path $here "server.py"
$phone = Join-Path $here "tools\fake_phone.py"

function Say([string]$text, [string]$color = "Gray") { Write-Host $text -ForegroundColor $color }

# The venv's python.exe is a launcher that runs the real interpreter as its child: stop both.
function Stop-Tree([int]$id) {
    Get-CimInstance Win32_Process -Filter "ParentProcessId = $id" -ErrorAction SilentlyContinue |
        ForEach-Object { Stop-Tree $_.ProcessId }
    Stop-Process -Id $id -Force -ErrorAction SilentlyContinue
}
function Wait-Quietly($p) { while (-not $p.HasExited) { Start-Sleep -Milliseconds 300 } }   # Ctrl+C still works

if (-not (Test-Path $Python)) { Say "Python not found at $Python. Pass -Python <path to python.exe>." Red; exit 1 }
if (-not (Test-Path $server)) { Say "server.py not found next to this script ($server)." Red; exit 1 }

# 1. the port must be free (a server already on it would answer instead of this one)
$busy = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
if ($busy) {
    $owner = ($busy | Select-Object -First 1).OwningProcess
    Say "Port $Port is already in use (process $owner). Stop that server first, or pass -Port 8771." Red
    exit 1
}

# 2. a fresh token, easy to type on a phone: 8 characters without look-alikes (no 0/o, 1/l/i)
$alphabet = "abcdefghjkmnpqrstuvwxyz23456789".ToCharArray()
$rng = New-Object System.Security.Cryptography.RNGCryptoServiceProvider
$bytes = New-Object byte[] 8
$rng.GetBytes($bytes)
$token = -join ($bytes | ForEach-Object { $alphabet[$_ % $alphabet.Length] })

# 3. the laptop's address on the wifi: the adapter that has a default gateway
$ip = $null; $alias = $null
try {
    $cfg = Get-NetIPConfiguration -ErrorAction Stop |
        Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq "Up" -and $_.IPv4Address } |
        Select-Object -First 1
    if ($cfg) { $ip = ($cfg.IPv4Address | Select-Object -First 1).IPAddress; $alias = $cfg.InterfaceAlias }
} catch { }
if (-not $ip) {
    $cand = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
        Where-Object { $_.IPAddress -notlike "127.*" -and $_.IPAddress -notlike "169.254.*" } | Select-Object -First 1
    if ($cand) { $ip = $cand.IPAddress; $alias = $cand.InterfaceAlias }
}

# 4. Windows Firewall here allows Python on Private networks and blocks it on Public ones
$category = $null
if ($alias) {
    $prof = Get-NetConnectionProfile -InterfaceAlias $alias -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($prof) { $category = [string]$prof.NetworkCategory }
}

# 5. start the server (the token travels in the environment, so it is not on the command line or in its log)
$env:EK_LIVE_TOKEN = $token
$proc = Start-Process -FilePath $Python -ArgumentList @("`"$server`"", "--host", $ListenOn, "--port", "$Port") `
    -NoNewWindow -PassThru
$env:EK_LIVE_TOKEN = $null
$fake = $null

try {
    $up = $false
    for ($i = 0; $i -lt 40 -and -not $proc.HasExited; $i++) {
        Start-Sleep -Milliseconds 500
        try {
            $h = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/health" -TimeoutSec 2
            if ($h.ok) { $up = $true; break }
        } catch { }
    }
    if (-not $up) { Say "The server did not start. Read its lines above." Red; exit 1 }
    $syncNote = if ($h.sync) { "sync ready (it warms up for about 20 s; a sync asked before that just waits)" } `
                else { "SYNC IS OFF on this laptop: the app shows the data already built, the Sync button is hidden" }

    $phoneUrl = if ($ip) { "http://${ip}:$Port" } else { "(no wifi address found: is the laptop on a network?)" }
    Say ""
    Say "==================================================================" Yellow
    Say " EVEN KEEL IS RUNNING                              Ctrl+C stops it" Yellow
    Say "==================================================================" Yellow
    Say ""
    Say " TYPE INTO THE PHONE APP" White
    Say "   Laptop address : $phoneUrl" Cyan
    Say "   Token          : $token" Cyan
    Say ""
    Say " OPEN ON THE LAPTOP" White
    Say "   1. The app             http://127.0.0.1:$Port/" Cyan
    Say "   2. Breathe, live beats http://127.0.0.1:$Port/#/breathe?source=live&rate=6" Cyan
    Say " OPEN ON THE PHONE (Safari) to prove the wifi path before the pitch" White
    Say "   3. Reachability check  $phoneUrl/api/health   (must say ok:true)" Cyan
    Say ""
    Say " $syncNote"
    Say " Shared network: everyone on this wifi can read the app; only this laptop can sync,"
    Say " and only a sender with the token can push or save beats."
    if ($category -eq "Public") {
        Say ""
        Say " WARNING: '$alias' is a PUBLIC network. Windows Firewall blocks Python on Public networks here," Red
        Say " so the phone will NOT reach the laptop. Mark this network Private (Settings > Network and" Red
        Say " Internet > this wifi > Private), or use the phone's hotspot and mark that Private." Red
    } elseif ($category) {
        Say " Network '$alias' is $category." DarkGray
    }
    Say ""

    if ($Rehearse) {
        $target = if ($ip) { "http://${ip}:$Port" } else { "http://127.0.0.1:$Port" }
        Say " REHEARSAL: the stand-in phone now sends made-up beats (follow mode, 6/min, about 3 minutes)" Magenta
        Say " to $target. They are marked SIMULATED; the live screen must say so." Magenta
        Say ""
        $fake = Start-Process -FilePath $Python -NoNewWindow -PassThru -ArgumentList @(
            "`"$phone`"", "--url", $target, "--token", $token, "--mode", "follow", "--rate", "6", "--kind", "breathe")
        Wait-Quietly $fake
        Say ""
        Say " Stand-in phone finished. The server keeps running; Ctrl+C stops it." Magenta
    }
    Wait-Quietly $proc
} finally {
    if ($fake) { Stop-Tree $fake.Id }
    if ($proc) { Stop-Tree $proc.Id }
    Say "Even Keel stopped." DarkGray
}
