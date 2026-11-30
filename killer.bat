@echo off
rem killer.bat — stops the app servers run.bat started (NOT MySQL/Redis: use infra-killer.bat).
echo.
echo [1/2] Stopping app servers (ports 3000 3001 4000 4010)...
powershell -NoProfile -Command "foreach($p in 3000,3001,4000,4010){ Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue | ForEach-Object { taskkill /F /T /PID $_.OwningProcess | Out-Null } }"

echo [2/2] Closing the project command windows...
powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'cmd.exe' -and $_.CommandLine -match 'cd (backend|frontend|products-frontend|excel-exporter)' } | ForEach-Object { taskkill /F /T /PID $_.ProcessId | Out-Null }"

echo.
echo App servers stopped. Double-click run.bat to start them again.
ping -n 4 127.0.0.1 >nul
