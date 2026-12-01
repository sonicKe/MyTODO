<#
  辅助脚本：等待端口就绪后打开默认浏览器（由 start.ps1 以隐藏窗口调用）。
#>
param([int]$Port = 3100)

$deadline = (Get-Date).AddSeconds(45)
while ((Get-Date) -lt $deadline) {
  $client = New-Object System.Net.Sockets.TcpClient
  try {
    $client.Connect('127.0.0.1', $Port)
    $client.Close()
    Start-Process "http://127.0.0.1:$Port"
    exit 0
  } catch {
    $client.Close()
    Start-Sleep -Milliseconds 600
  }
}

exit 1
