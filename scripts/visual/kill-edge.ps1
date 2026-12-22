# Stops the headless Edge instances started by shot.mjs (their profile directory is named edge-cdp-*).
# taskkill /T is not enough: Edge's child processes detach from the process tree and keep eating CPU.
for($i=0;$i -lt 3;$i++){
  Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -match 'edge-cdp-' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Milliseconds 800
}
