@echo off
rem killer.bat — stops EVERYTHING run.bat started. Run run.bat again to start clean.
echo.
echo [1/4] Stopping app servers (ports 3000 3001 4000 4010)...
powershell -NoProfile -Command "foreach($p in 3000,3001,4000,4010){ Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue | ForEach-Object { taskkill /F /T /PID $_.OwningProcess | Out-Null } }"

echo [2/4] Closing the project command windows...
powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'cmd.exe' -and $_.CommandLine -match 'cd (backend|frontend|products-frontend|excel-exporter)' } | ForEach-Object { taskkill /F /T /PID $_.ProcessId | Out-Null }"

echo [3/4] Stopping nginx, PHP, MySQL (clean shutdown) and Redis...
wsl -d Ubuntu-24.04 -u root -- bash -c "service nginx stop; service php8.3-fpm stop; service mysql stop" >nul 2>&1
wsl -d Ubuntu -u root -- bash -c "service redis-server stop" >nul 2>&1

echo [4/4] Shutting WSL down (frees the RAM and the 3306/6379/8081 ports)...
wsl --shutdown

echo.
echo Everything is stopped. Double-click run.bat to start it all again.
ping -n 6 127.0.0.1 >nul
