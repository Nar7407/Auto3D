# Builds the per-user Auto 3D World MSI.
# Run from the repo root:  powershell -ExecutionPolicy Bypass -File installer\build-installer.ps1
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$dotnet = Join-Path $root '.tools\dotnet\dotnet.exe'
$wix = Join-Path $root '.tools\wix\wix.exe'
$payload = Join-Path $PSScriptRoot 'payload'
$msi = Join-Path $PSScriptRoot 'Auto3DWorld.msi'

if (-not (Test-Path $dotnet)) { throw 'Local .NET SDK missing. See desktop\README.md bootstrap step.' }
if (-not (Test-Path $wix)) { throw 'WiX missing. Run: .tools\dotnet\dotnet.exe tool install --tool-path .tools\wix wix --version 5.0.2' }

# The web bundle is copied into the payload by the csproj.
& npm.cmd run build
if ($LASTEXITCODE -ne 0) { throw 'Web build failed.' }

& $dotnet publish (Join-Path $root 'desktop\Auto3DWorld\Auto3DWorld.csproj') `
    -c Release -r win-x64 --self-contained true -o $payload
if ($LASTEXITCODE -ne 0) { throw '.NET publish failed.' }

Push-Location $PSScriptRoot
try {
    & $wix build 'Auto3DWorld.wxs' -bindpath 'payload=payload' -arch x64 -o $msi
    if ($LASTEXITCODE -ne 0) { throw 'WiX build failed.' }
} finally {
    Pop-Location
}

Write-Host "Installer: $msi"
