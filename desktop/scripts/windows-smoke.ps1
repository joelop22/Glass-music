$ErrorActionPreference = 'Stop'
$exe = (Resolve-Path 'src-tauri/target/release/glass-desktop.exe').Path
$out = New-Item -ItemType Directory -Force -Path 'review-native'
$process = Start-Process -FilePath $exe -PassThru
try {
    $ready = $false
    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Milliseconds 500
        $process.Refresh()
        if ($process.HasExited) { throw "GLASS exited unexpectedly with code $($process.ExitCode)" }
        if ($process.MainWindowHandle -ne 0) { $ready = $true; break }
    }
    if (-not $ready) { throw 'GLASS did not create its Windows window.' }
    Add-Type -AssemblyName UIAutomationClient
    Add-Type -AssemblyName UIAutomationTypes
    $window = [System.Windows.Automation.AutomationElement]::FromHandle($process.MainWindowHandle)
    $condition = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, 'Connect Spotify')
    $found = $null
    for ($i = 0; $i -lt 20; $i++) {
        $found = $window.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $condition)
        if ($null -ne $found) { break }
        Start-Sleep -Milliseconds 500
    }
    if ($null -eq $found) { throw 'The native WebView did not expose the Connect Spotify UI.' }
    @{ processAlive = $true; windowTitle = $process.MainWindowTitle; connectSpotifyRendered = $true; liveSpotify = $false } | ConvertTo-Json | Set-Content -Encoding utf8 (Join-Path $out.FullName 'smoke.json')
    Write-Host 'Native Windows process and WebView onboarding rendered successfully.'
} finally {
    if (-not $process.HasExited) { Stop-Process -Id $process.Id -Force }
}
