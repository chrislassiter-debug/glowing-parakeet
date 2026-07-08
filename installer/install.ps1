# Aiuto.live installer bootstrap for Windows (PowerShell).
# Usage:  powershell -ExecutionPolicy Bypass -File installer\install.ps1
$ErrorActionPreference = "Stop"

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RootDir = Split-Path -Parent $ScriptDir

Write-Host ""
Write-Host "  Aiuto.live installer"
Write-Host "  --------------------"

$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) {
  Write-Host "  X Node.js is not installed." -ForegroundColor Red
  Write-Host "    Install Node.js 20+ from https://nodejs.org/ and run this again."
  exit 1
}

$major = [int](node -p "process.versions.node.split('.')[0]")
if ($major -lt 20) {
  Write-Host "  X Node.js 20 or newer is required (found $(node -v))." -ForegroundColor Red
  exit 1
}

Set-Location $RootDir
node installer\install.js
