@echo off
rem infra-killer.bat — stops what infra.bat started and frees the WSL VM RAM.
echo [1/3] Stopping nginx, PHP, MySQL (clean shutdown)...
wsl -d Ubuntu-24.04 -u root -- bash -c "service nginx stop; service php8.3-fpm stop; service mysql stop" >nul 2>&1
echo [2/3] Stopping Redis...
wsl -d Ubuntu -u root -- bash -c "service redis-server stop" >nul 2>&1
echo [3/3] Shutting WSL down (frees RAM and ports 3306/6379/8081)...
wsl --shutdown
echo Infra stopped.
ping -n 4 127.0.0.1 >nul
