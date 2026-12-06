# Sets the environment variables the Even Keel account functions need on the Vercel project. For the owner to run.
#   pwsh -File webapp/vercel/set_env.ps1
# - Reads SENSORBIO_API_KEY from the repository's .env at run time (never printed). The SDK key is NOT set: door c
#   (the phone app) is switched off, so the server has no use for it, and holding it would only widen a leak.
# - Makes three random secrets: EK_SESSION_SECRET, EK_DATA_KEY, EK_CLAIM_SECRET. The claim secret is also saved to
#   C:/Users/DarkerCyan/.evenkeel_keys/claim_secret.txt for webapp/tools/claim_codes.py (reused if that file exists,
#   so codes already handed out keep working).
# - Skips any name the project already has in production: EK_DATA_KEY in particular must never change once accounts
#   exist, or every stored record becomes unreadable. To rotate one, remove it in the dashboard first.
# - Prints only the names it set or skipped, never a value.
# The Blob store is separate: create a private Blob store in the dashboard (Storage > Blob, access Private) and connect it
# to the project; that adds BLOB_READ_WRITE_TOKEN (or BLOB_STORE_ID with OIDC) by itself.
#Requires -Version 7
param(
  [string]$Scope = "ashmeets-projects-ccb54d48",
  [string]$Project = "even-keel"
)
$ErrorActionPreference = "Stop"
$repo = Resolve-Path (Join-Path $PSScriptRoot "..\..")
$envFile = Join-Path $repo ".env"
$keysDir = "C:/Users/DarkerCyan/.evenkeel_keys"
$claimFile = Join-Path $keysDir "claim_secret.txt"

function Read-DotEnv([string]$name) {
  if (-not (Test-Path $envFile)) { return $null }
  foreach ($line in Get-Content $envFile) {
    $t = $line.Trim()
    if ($t -eq "" -or $t.StartsWith("#") -or -not $t.Contains("=")) { continue }
    $k, $v = $t.Split("=", 2)
    if ($k.Trim() -eq $name) { return $v.Trim().Trim('"').Trim("'") }
  }
  return $null
}
function New-Secret { $b = New-Object byte[] 32; [System.Security.Cryptography.RandomNumberGenerator]::Fill($b); return [Convert]::ToBase64String($b) }

if (-not (Get-Command vercel -ErrorAction SilentlyContinue)) { throw "The vercel CLI is not installed (npm i -g vercel)." }

# link a scratch folder to the project, so env commands go to the right place without touching the repository
$work = Join-Path ([System.IO.Path]::GetTempPath()) ("ek-env-" + [guid]::NewGuid().ToString("N").Substring(0, 8))
New-Item -ItemType Directory -Force $work | Out-Null
Push-Location $work
try {
  vercel link --yes --project $Project --scope $Scope | Out-Null
  $existing = (vercel env ls production --scope $Scope 2>$null | Out-String)

  $values = [ordered]@{}
  $values["SENSORBIO_API_KEY"] = Read-DotEnv "SENSORBIO_API_KEY"
  $values["EK_SESSION_SECRET"] = New-Secret
  $values["EK_DATA_KEY"] = New-Secret
  if (Test-Path $claimFile) { $values["EK_CLAIM_SECRET"] = (Get-Content $claimFile -TotalCount 1).Trim() }
  else { $values["EK_CLAIM_SECRET"] = New-Secret }

  foreach ($name in $values.Keys) {
    $value = $values[$name]
    if ([string]::IsNullOrWhiteSpace($value)) { Write-Host "missing  $name (not found in .env)"; continue }
    if ($existing -match "(?m)^\s*$name\s") {
      Write-Host "skipped  $name (already set)"
      if ($name -eq "EK_CLAIM_SECRET" -and -not (Test-Path $claimFile)) { Write-Host "WARNING  no local copy of the claim secret, so claim_codes.py cannot run. Remove EK_CLAIM_SECRET in the dashboard and run this again." }
      continue
    }
    $value | vercel env add $name production --scope $Scope | Out-Null
    if ($LASTEXITCODE -ne 0) { Write-Host "FAILED   $name"; continue }
    Write-Host "set      $name"
    if ($name -eq "EK_CLAIM_SECRET" -and -not (Test-Path $claimFile)) {
      New-Item -ItemType Directory -Force $keysDir | Out-Null
      Set-Content -Path $claimFile -Value $value -NoNewline -Encoding ascii
      Write-Host "saved    claim secret to $claimFile"
    }
  }
} finally {
  Pop-Location
  Remove-Item -Recurse -Force $work -ErrorAction SilentlyContinue
}
Write-Host "Done. Redeploy for the new values to take effect."
