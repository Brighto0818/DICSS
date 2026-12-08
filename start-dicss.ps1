$ErrorActionPreference = "Stop"

$projectRoot = $PSScriptRoot
$backendDirectory = Join-Path $projectRoot "backend"
$frontendDirectory = Join-Path $projectRoot "frontend"
$logDirectory = Join-Path $projectRoot "logs"
$nodePath = (Get-Command node -ErrorAction Stop).Source
New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null

function Test-Port([int]$Port) {
    return [bool](Test-NetConnection -ComputerName "127.0.0.1" -Port $Port -InformationLevel Quiet -WarningAction SilentlyContinue)
}

function Test-Endpoint([string]$Url) {
    try {
        $response = Invoke-WebRequest -Uri $Url -TimeoutSec 2 -UseBasicParsing
        return $response.StatusCode -ge 200 -and $response.StatusCode -lt 500
    } catch {
        return $false
    }
}

function Start-NodeService([string]$Name, [string]$WorkingDirectory, [string]$EntryFile) {
    $stdout = Join-Path $logDirectory "$Name.out.log"
    $stderr = Join-Path $logDirectory "$Name.err.log"
    $entryPath = Join-Path $WorkingDirectory $EntryFile
    Start-Process -FilePath $nodePath `
        -ArgumentList ('"{0}"' -f $entryPath) `
        -WorkingDirectory $WorkingDirectory `
        -WindowStyle Hidden `
        -RedirectStandardOutput $stdout `
        -RedirectStandardError $stderr | Out-Null
}

if (-not (Test-Port 5432)) {
    Start-Service -Name "postgresql-x64-19" -ErrorAction SilentlyContinue
    $databaseDeadline = (Get-Date).AddSeconds(45)
    do {
        $databaseReady = Test-Port 5432
        if ($databaseReady) { break }
        Start-Sleep -Seconds 1
    } while ((Get-Date) -lt $databaseDeadline)
    if (-not $databaseReady) { throw "PostgreSQL did not start on port 5432." }
}

if (-not (Test-Endpoint "http://127.0.0.1:5000/api/health")) {
    Start-NodeService "dicss-backend" $backendDirectory "src/server.js"
}

if (-not (Test-Endpoint "http://127.0.0.1:5500/")) {
    Start-NodeService "dicss-frontend" $frontendDirectory "server.js"
}

$deadline = (Get-Date).AddSeconds(30)
do {
    $backendReady = Test-Endpoint "http://127.0.0.1:5000/api/health"
    $frontendReady = Test-Endpoint "http://127.0.0.1:5500/"
    if ($backendReady -and $frontendReady) { break }
    Start-Sleep -Seconds 1
} while ((Get-Date) -lt $deadline)

if (-not $backendReady -or -not $frontendReady) {
    throw "DICSS startup timed out. Check logs in $logDirectory. Backend ready: $backendReady; frontend ready: $frontendReady."
}

Write-Output "DICSS is running: http://127.0.0.1:5500 (API on http://127.0.0.1:5000)."
