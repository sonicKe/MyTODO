<#
  在桌面创建 MyTODO 快捷方式（指向 scripts\start.ps1，使用 assets\icon.ico 图标）。
  重新运行即可刷新快捷方式；项目目录搬家后重跑一次即可。
#>
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$launcher = Join-Path $root 'scripts\start.ps1'
$icon = Join-Path $root 'assets\icon.ico'

if (-not (Test-Path $launcher)) { throw "找不到启动脚本：$launcher" }
if (-not (Test-Path $icon)) { throw "找不到图标文件：$icon（可运行 python scripts\make_icon.py 生成）" }

$desktop = [Environment]::GetFolderPath('Desktop')
if (-not $desktop -or -not (Test-Path $desktop)) { throw '无法定位桌面目录' }
$linkPath = Join-Path $desktop 'MyTODO.lnk'

$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($linkPath)
$shortcut.TargetPath = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
$shortcut.Arguments = "-NoProfile -ExecutionPolicy Bypass -File `"$launcher`""
$shortcut.WorkingDirectory = $root
$shortcut.IconLocation = "$icon,0"
$shortcut.Description = '启动 MyTODO 待办清单服务，并自动打开浏览器'
$shortcut.WindowStyle = 1
$shortcut.Save()

Write-Host "已创建快捷方式：$linkPath" -ForegroundColor Green
Write-Host "  目标：powershell.exe -File `"$launcher`"" -ForegroundColor DarkGray
Write-Host "  图标：$icon" -ForegroundColor DarkGray
