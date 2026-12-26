param([switch]$Configure,[switch]$Foreground,[switch]$Batch)
$ErrorActionPreference = 'Stop'
$cfg = Join-Path $env:LOCALAPPDATA 'TomoSpace-Bridge.json'
if ($Batch -and !(Test-Path -LiteralPath $cfg)) { throw 'Run TomoSpace-Bridge.cmd first.' }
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
$command = "if [ -x /usr/local/bin/tomospace ]; then exec /usr/local/bin/tomospace --bridge --port $p; else exec ~/.local/bin/tomospace --bridge --port $p; fi"
$login = if ($Batch) { '-o BatchMode=yes -o StrictHostKeyChecking=yes' } else { '' }
$ssh = New-Object System.Diagnostics.Process
$ssh.StartInfo.FileName = (Get-Command ssh.exe -CommandType Application | Select-Object -First 1).Source
$ssh.StartInfo.UseShellExecute = $false
$ssh.StartInfo.RedirectStandardOutput = $true
# Foreground diagnostics leave the interactive OpenSSH console untouched.
$ssh.StartInfo.RedirectStandardError = !$Foreground
$forwardError = 'SSH forwarding was denied. Ask your administrator to check AllowTcpForwarding local, PermitOpen and account restrictions.'
$denied = $false
$ssh.StartInfo.Arguments = "-tt -x $login -p $port -o ExitOnForwardFailure=yes -o ServerAliveInterval=20 -o ServerAliveCountMax=3 -L $forward $server `"$command`""
$tray = $null
$script:quit = $false
if (!$Foreground) {
    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -AssemblyName System.Drawing
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class TomoConsole {
    [DllImport("kernel32.dll")] public static extern IntPtr GetConsoleWindow();
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
}
'@
    $window = [TomoConsole]::GetConsoleWindow()
    $tray = New-Object System.Windows.Forms.NotifyIcon
    $tray.Icon = [System.Drawing.SystemIcons]::Application
    $tray.Text = 'TomoSpace - SSH connected'
    $tray.ContextMenuStrip = New-Object System.Windows.Forms.ContextMenuStrip
    $null = $tray.ContextMenuStrip.Items.Add('Show console', $null, { [void][TomoConsole]::ShowWindow($window,5) })
    $null = $tray.ContextMenuStrip.Items.Add('Hide console', $null, { [void][TomoConsole]::ShowWindow($window,0) })
    $null = $tray.ContextMenuStrip.Items.Add('Disconnect and exit', $null, { $script:quit = $true })
}
try {
    $started=$ssh.Start()
    $lineTask = $ssh.StandardOutput.ReadLineAsync()
    $errTask = $null
    if (!$Foreground) { $errTask = $ssh.StandardError.ReadLineAsync() }
    while (!$script:quit) {
        if ($tray) { [System.Windows.Forms.Application]::DoEvents() }
        while ($null -ne $errTask -and $errTask.IsCompleted) {
            $msg = $errTask.Result
            if ($null -eq $msg) { $errTask = $null; break }
            if ($msg -match 'administratively prohibited' -and !$denied) {
                $denied = $true
                [Console]::Error.WriteLine($forwardError)
                if ($tray) { $tray.ShowBalloonTip(10000,'TomoSpace - forwarding denied',$forwardError,[System.Windows.Forms.ToolTipIcon]::Error) }
            } elseif ($msg -notmatch 'session=') { [Console]::Error.WriteLine($msg) }
            $errTask = $ssh.StandardError.ReadLineAsync()
        }
        if (!$lineTask.Wait(100)) { continue }
        if ($null -eq $lineTask.Result) { break }
        $line = $lineTask.Result.Trim()
        if ($line -cmatch $pattern) {
            Start-Process -FilePath $line
        } elseif ($line -like 'TomoSpace ready.*' -and $tray) {
            $tray.Visible = $true
            $tray.ShowBalloonTip(3000,'TomoSpace','Connected. Run tomospace in SSH. Right-click here to exit.',[System.Windows.Forms.ToolTipIcon]::Info)
            [void][TomoConsole]::ShowWindow($window,0)
        } elseif ($line -notmatch 'session=') { Write-Host $line }
        $lineTask = $ssh.StandardOutput.ReadLineAsync()
    }
    if (!$script:quit -and $denied) { throw $forwardError }
    if (!$script:quit) { throw 'SSH disconnected. Reopen TomoSpace-Bridge.cmd to reconnect.' }
} catch {
    if ($Batch) {
        $problem = if ($denied) { $forwardError } else { 'Check SSH key or agent access and run TomoSpace-Bridge.cmd to reconnect.' }
        [void][System.Windows.Forms.MessageBox]::Show($problem, 'TomoSpace disconnected')
    } else { throw }
} finally {
    if ($tray) {
        $tray.Visible = $false
        $tray.Dispose()
        if (!$Batch -and !$script:quit) { [void][TomoConsole]::ShowWindow($window,5) }
    }
    if ($started -and !$ssh.HasExited) { $ssh.Kill() }
    $ssh.Dispose()
}
