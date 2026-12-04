<#
  Deploys GAZE to Netlify with the Netlify CLI: FLIGHT, FIND and JUDGE first, then the landing page
  pointing at their URLs. Run from the repo root in your own terminal:

    .\scripts\deploy-netlify.ps1                 # first run creates the sites, later runs redeploy them
    .\scripts\deploy-netlify.ps1 -Prefix mygaze  # choose the site-name prefix (names must be unique on Netlify)

  Site ids are kept in .netlify-sites.json (gitignored) so later runs update the same sites.
  The Cesium token is read from flight/.env.local at build time and never committed.
#>
param(
  [string]$Prefix = "",
  [switch]$Preview
)

$ErrorActionPreference = "Stop"
$env:NODE_USE_SYSTEM_CA = "1"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$stateFile = Join-Path $root ".netlify-sites.json"

function Step($text) { Write-Host "`n==> $text" -ForegroundColor Cyan }

Step "Checking the Netlify CLI"
if (-not (Get-Command netlify -ErrorAction SilentlyContinue)) {
  npm install -g netlify-cli
}
netlify --version
$me = netlify api getCurrentUser 2>$null
if ($LASTEXITCODE -ne 0 -or -not $me) {
  Write-Host "Not logged in. A browser window will open." -ForegroundColor Yellow
  netlify login
}

$state = @{}
if (Test-Path $stateFile) {
  (Get-Content $stateFile -Raw | ConvertFrom-Json).PSObject.Properties | ForEach-Object { $state[$_.Name] = $_.Value }
}
if (-not $Prefix) { $Prefix = if ($state.prefix) { $state.prefix } else { "gaze-" + (Get-Random -Minimum 1000 -Maximum 9999) } }
$state.prefix = $Prefix

function Ensure-Site($app) {
  if ($state[$app]) { return $state[$app] }
  $name = "$Prefix-$app"
  Step "Creating Netlify site $name"
  $body = @{ body = @{ name = $name } } | ConvertTo-Json -Compress
  $site = netlify api createSite --data $body | ConvertFrom-Json
  if (-not $site.id) { throw "Could not create site $name. Try another -Prefix." }
  $state[$app] = $site.id
  $state | ConvertTo-Json | Set-Content $stateFile
  return $site.id
}

function Deploy($app, $filter) {
  $id = Ensure-Site $app
  Step "Building and deploying $app"
  $prodFlag = if ($Preview) { @() } else { @("--prod") }
  $out = netlify deploy --build @prodFlag --site $id --filter $filter --json
  if ($LASTEXITCODE -ne 0) { throw "Deploy of $app failed. See the log above." }
  $json = ($out -join "`n") | ConvertFrom-Json
  $url = if ($Preview) { $json.deploy_url } else { $json.url }
  if (-not $url) { $url = $json.deploy_url }
  Write-Host "$app -> $url" -ForegroundColor Green
  return $url
}

Step "Installing dependencies"
pnpm install --frozen-lockfile

if (-not (Test-Path "flight/.env.local") -or -not (Select-String -Path "flight/.env.local" -Pattern "NEXT_PUBLIC_CESIUM_ION_TOKEN=\S" -Quiet)) {
  Write-Host "No Cesium token in flight/.env.local. FLIGHT will deploy with a basic globe and no terrain." -ForegroundColor Yellow
}

$urls = [ordered]@{}
$urls.flight = Deploy "flight" "@gaze/flight"
$urls.find = Deploy "find" "@gaze/find"
$urls.judge = Deploy "judge" "@gaze/judge"

# The landing page bakes these into its build.
$env:NEXT_PUBLIC_FLIGHT_URL = $urls.flight
$env:NEXT_PUBLIC_FIND_URL = $urls.find
$env:NEXT_PUBLIC_JUDGE_URL = $urls.judge
$urls.landing = Deploy "landing" "@gaze/landing"

$state.urls = $urls
$state | ConvertTo-Json | Set-Content $stateFile

Step "Done"
$urls.GetEnumerator() | ForEach-Object { Write-Host ("{0,-8} {1}" -f $_.Key, $_.Value) }
Write-Host "`nOpen the landing page above. Camera access needs HTTPS, which Netlify provides."