param(
    [Parameter(Mandatory)] [int] $ApiProcessId,
    [Parameter(Mandatory)] [string] $DbContainer,
    [string] $DbUser = 'vehicleops',
    [string] $Database = 'vehicleops',
    [ValidateRange(1, 60)] [int] $IntervalSeconds = 10,
    [ValidateRange(0, 10000)] [int] $Samples = 0
)

$ErrorActionPreference = 'Stop'
$results = Join-Path $PSScriptRoot 'results'
New-Item -ItemType Directory -Path $results -Force | Out-Null
$csv = Join-Path $results ("resources-{0}.csv" -f (Get-Date -Format 'yyyyMMdd-HHmmss-fff'))
$sql = @'
SELECT
    (SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid()),
    count(*) FILTER (WHERE state IN ('created', 'retry') AND start_after <= now()),
    count(*) FILTER (WHERE state = 'active'),
    coalesce(round(extract(epoch FROM now() - min(start_after)
        FILTER (WHERE state IN ('created', 'retry') AND start_after <= now())))::integer, 0)
FROM pgboss.job
WHERE state IN ('created', 'retry', 'active');
'@

$processStart = (Get-Process -Id $ApiProcessId).StartTime
Write-Host "Ghi tài nguyên vào $csv"
for ($sample = 0; $Samples -eq 0 -or $sample -lt $Samples; $sample++) {
    $api = Get-Process -Id $ApiProcessId
    if ($api.StartTime -ne $processStart) { throw "Tiến trình API đã đổi." }

    $stats = docker exec $DbContainer psql -X -U $DbUser -d $Database -At -v ON_ERROR_STOP=1 -c $sql
    if ($LASTEXITCODE -ne 0) { throw "Không lấy được số liệu PostgreSQL." }
    $connections, $queued, $active, $oldestReady = $stats.Split('|')
    [pscustomobject] @{
        utc = [DateTime]::UtcNow.ToString('o')
        api_cpu_seconds = $api.TotalProcessorTime.TotalSeconds
        api_working_set_bytes = $api.WorkingSet64
        postgres_connections = [int] $connections
        jobs_ready = [int] $queued
        jobs_active = [int] $active
        oldest_ready_seconds = [int] $oldestReady
    } | Export-Csv -LiteralPath $csv -NoTypeInformation -Append

    if ($Samples -eq 0 -or $sample + 1 -lt $Samples) {
        Start-Sleep -Seconds $IntervalSeconds
    }
}
