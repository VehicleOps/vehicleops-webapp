# Khởi động toàn bộ môi trường demo VehicleOps: mock API và năm ứng dụng giao diện.
#
#   .\chay-demo.ps1              khởi động và mở trang khách hàng trong trình duyệt
#   .\chay-demo.ps1 -NoBrowser   khởi động, không mở trình duyệt
#   .\chay-demo.ps1 -Stop        tắt mọi thứ đã khởi động (theo cổng)
#
# Mỗi dịch vụ chạy trong một cửa sổ PowerShell thu nhỏ để xem nhật ký khi cần.
param(
    [switch]$NoBrowser,
    [switch]$Stop
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$shellExe = (Get-Process -Id $PID).Path   # cùng trình PowerShell đang chạy script (Windows PowerShell hoặc pwsh)
$frontend = Join-Path $root 'frontend'
$mockPort = 3000
$apps = @(
    @{ Name = 'customer'; Port = 5171; Label = 'Khách hàng' },
    @{ Name = 'ops';      Port = 5172; Label = 'Tác nghiệp (NVVH)' },
    @{ Name = 'admin';    Port = 5173; Label = 'Quản trị (ROM)' },
    @{ Name = 'policy';   Port = 5174; Label = 'Quản trị chính sách (Giám đốc)' },
    @{ Name = 'system';   Port = 5175; Label = 'Quản trị hệ thống (IT Admin)' }
)

function Test-PortListening([int]$Port) {
    return [bool](Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
}

function Stop-Port([int]$Port) {
    Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
        ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
}

if ($Stop) {
    foreach ($port in @($mockPort) + ($apps | ForEach-Object { $_.Port })) { Stop-Port $port }
    Write-Host 'Đã tắt mock API và các ứng dụng.'
    return
}

foreach ($tool in 'node', 'pnpm') {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
        throw "Chưa cài $tool. Cần Node.js 20 trở lên và pnpm 10 (xem HUONG_DAN_CHAY_VA_DEMO.md)."
    }
}

if (-not (Test-Path (Join-Path $frontend 'node_modules'))) {
    Write-Host 'Chưa có node_modules, đang cài thư viện (pnpm install)...'
    Push-Location $frontend
    try { pnpm install } finally { Pop-Location }
}

function Start-DemoService([string]$Title, [string]$WorkDir, [string]$Command, [int]$Port) {
    if (Test-PortListening $Port) {
        Write-Host "  Cổng $Port đã được dùng, bỏ qua: $Title"
        return
    }
    $inner = "`$Host.UI.RawUI.WindowTitle = '$Title'; Set-Location '$WorkDir'; $Command"
    Start-Process $shellExe -WindowStyle Minimized -ArgumentList '-NoExit', '-NoProfile', '-Command', $inner | Out-Null
    Write-Host "  Đã khởi động: $Title (cổng $Port)"
}

Write-Host 'Đang khởi động...'
Start-DemoService 'VehicleOps mock API' (Join-Path $root 'demo-api') 'node server.js' $mockPort
foreach ($app in $apps) {
    Start-DemoService "VehicleOps $($app.Name)" $frontend "pnpm --filter @vehicleops/$($app.Name) dev --mode demo" $app.Port
}

Write-Host 'Đang chờ các dịch vụ sẵn sàng (tối đa 90 giây)...'
$deadline = (Get-Date).AddSeconds(90)
$pending = @($mockPort) + ($apps | ForEach-Object { $_.Port })
while ($pending.Count -gt 0 -and (Get-Date) -lt $deadline) {
    $pending = @($pending | Where-Object { -not (Test-PortListening $_) })
    if ($pending.Count -gt 0) { Start-Sleep -Seconds 1 }
}
if ($pending.Count -gt 0) {
    throw "Các cổng chưa sẵn sàng: $($pending -join ', '). Mở cửa sổ dịch vụ tương ứng để xem lỗi."
}

Write-Host ''
Write-Host 'Sẵn sàng:'
Write-Host "  Mock API ........................ http://localhost:$mockPort/api/v1"
foreach ($app in $apps) {
    Write-Host ("  {0,-33} http://localhost:{1}" -f ($app.Label + ' '), $app.Port)
}
Write-Host ''
Write-Host 'Mật khẩu mọi tài khoản mẫu: Demo@12345 (xem HUONG_DAN_CHAY_VA_DEMO.md).'
Write-Host 'Đưa dữ liệu về ban đầu trước mỗi lần diễn:  Invoke-RestMethod -Method Post http://localhost:3000/demo/reset'
Write-Host 'Tắt tất cả:  .\chay-demo.ps1 -Stop'

if (-not $NoBrowser) { Start-Process "http://localhost:$($apps[0].Port)" }
