param([switch]$Configure)
$ErrorActionPreference = 'Stop'
$cfg = Join-Path $env:LOCALAPPDATA 'TomoSpace-Bridge.json'
if ($Configure -or !(Test-Path -LiteralPath $cfg)) {
    $server = Read-Host 'SSH user@host or SSH alias'
    $port = Read-Host 'SSH port [22]'
    if (!$port) { $port = '22' }
} else {
    $config = Get-Content -Raw -LiteralPath $cfg | ConvertFrom-Json
    $server = $config.server
    $port = $config.port
}
if ($server -notmatch '^[a-zA-Z0-9_][a-zA-Z0-9_@.-]*$' -or $port -notmatch '^[0-9]{1,5}$' -or [int]$port -lt 1 -or [int]$port -gt 65535) { throw 'Check SSH server and port.' }
@{server=$server;port=$port} | ConvertTo-Json | Set-Content -LiteralPath $cfg -Encoding UTF8
$p = Get-Random -Minimum 20000 -Maximum 48000
$forward = "127.0.0.1:${p}:127.0.0.1:${p}"
$pattern = '^http://127\.0\.0\.1:' + $p + '/\?session=[A-Za-z0-9_-]+&launch=[0-9a-f]{32}$'
Write-Host "Connecting to $server. To change settings run TomoSpace-Bridge.cmd -Configure"
& ssh.exe -tt -x -p $port -o ExitOnForwardFailure=yes -o ServerAliveInterval=20 -o ServerAliveCountMax=3 -L $forward $server "~/.local/bin/tomospace --bridge --port $p" | ForEach-Object {
    $line = $_.Trim()
    if ($line -cmatch $pattern) {
        Start-Process -FilePath $line
    } elseif ($line -notmatch 'session=') { Write-Host $line }
}
exit $LASTEXITCODE
