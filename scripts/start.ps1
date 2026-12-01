<#
  MyTODO 启动器
  双击桌面快捷方式时执行：检查依赖 → 启动服务 → 自动打开浏览器。
  关闭窗口或按 Ctrl+C 即停止服务。
#>
param(
  [switch]$NoBrowser,
  [int]$Port = 0
)

# 控制台使用 UTF-8，避免中文乱码
chcp 65001 > $null
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch { }

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
try { $Host.UI.RawUI.WindowTitle = 'MyTODO 服务' } catch { }

if (-not $Port) { $Port = if ($env:PORT) { [int]$env:PORT } else { 3100 } }
$env:PORT = "$Port"
$url = "http://127.0.0.1:$Port"

function Test-PortOpen([int]$TargetPort) {
  $client = New-Object System.Net.Sockets.TcpClient
  try {
    $client.Connect('127.0.0.1', $TargetPort)
    return $true
  } catch {
    return $false
  } finally {
    $client.Close()
  }
}

Write-Host ''
Write-Host '  MyTODO · 待办清单（项目 / 事项）' -ForegroundColor Magenta
Write-Host '  ──────────────────────────────────' -ForegroundColor DarkMagenta
Write-Host ''

if (Test-PortOpen $Port) {
  Write-Host "  服务已在运行：$url" -ForegroundColor Green
  Write-Host '  已为你打开浏览器，本窗口会自动关闭。' -ForegroundColor DarkGray
  if (-not $NoBrowser) { Start-Process $url }
  Start-Sleep -Seconds 2
  exit 0
}

$nodeCommand = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCommand) {
  Write-Host '  未找到 Node.js，请先安装 Node 22.5 或更高版本。' -ForegroundColor Red
  Write-Host '  下载地址：https://nodejs.org/' -ForegroundColor Yellow
  Read-Host '  按回车键关闭'
  exit 1
}

if (-not (Test-Path (Join-Path $root 'node_modules\exceljs'))) {
  Write-Host '  首次运行，正在安装依赖（约 10 秒）…' -ForegroundColor Yellow
  npm install --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) {
    Write-Host '  依赖安装失败，请检查网络后重试。' -ForegroundColor Red
    Read-Host '  按回车键关闭'
    exit 1
  }
}

if (-not $NoBrowser) {
  Start-Process -FilePath 'powershell.exe' `
    -WindowStyle Hidden `
    -ArgumentList @(
      '-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass',
      '-File', (Join-Path $PSScriptRoot 'open-when-ready.ps1'), '-Port', "$Port"
    ) | Out-Null
}

Write-Host "  正在启动服务：$url" -ForegroundColor Cyan
Write-Host '  浏览器会在服务就绪后自动打开；关闭窗口或按 Ctrl+C 可停止。' -ForegroundColor DarkGray
Write-Host ''

& node --disable-warning=ExperimentalWarning server.mjs

if ($LASTEXITCODE -ne 0) {
  Write-Host ''
  Write-Host "  服务已退出（退出码 $LASTEXITCODE）。" -ForegroundColor Red
  Read-Host '  按回车键关闭'
}
