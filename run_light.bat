@echo off
rem Low-RAM run of infra + apps, budgeted for 3GB total. Slower is expected.
rem No dev servers (they alone exceed 3GB): runs production builds, so NO hot reload.
rem   run_light.bat         rebuild everything, then run. Asks nothing.
rem                         (stops the running app servers first, then applies
rem                         catalog + blog SQL updates and new permissions)
rem   run_light.bat run     start without rebuilding (builds only what has never been built)
rem Stop with killer.bat then infra-killer.bat. Do not run alongside run.bat/infra.bat.
rem
rem Heap budget (MB): backend 640, frontend 320, products 224, exporter 128.
rem WSL (MySQL+Redis) is capped only by %USERPROFILE%\.wslconfig:
rem   [wsl2]
rem   memory=2GB
rem   kernelCommandLine=sysctl.vm.min_free_kbytes=131072
rem Do not go below ~2GB: at 768MB the kernel can't allocate the vmbus ring for
rem new localhost relays (order:7 page allocation failure), WSL times out and
rem kills the whole VM, taking MySQL + Redis down seconds after the backend connects.
rem nginx/PHP/phpMyAdmin are not started here, to save RAM.
setlocal
cd /d "%~dp0"

set "MODE=%~1"
if not defined MODE set MODE=build

rem Build replaces what the running servers serve, so stop them first.
if /i "%MODE%"=="build" call "%~dp0killer.bat"

rem A leftover dev server alone can eat 3GB and holds the port, so refuse to start.
powershell -NoProfile -Command "if(Get-NetTCPConnection -State Listen -EA 0 | Where-Object LocalPort -in 3000,3001,4000,4010){exit 1}"
if errorlevel 1 (
  echo Something already listens on 3000/3001/4000/4010. Run killer.bat and stop any "npm run dev" first.
  pause
  exit /b 1
)
set NEXT_TELEMETRY_DISABLED=1
set KAFKA_BROKERS=

rem Build one at a time, before anything else is running.
set NODE_OPTIONS=--max-old-space-size=2048
call :build backend dist\src\main.js %MODE% || goto :fail
call :build frontend .next\server %MODE% || goto :fail
call :build products-frontend .next\server %MODE% || goto :fail

echo Starting MySQL and Redis...
start "redis-wsl" /min wsl -d Ubuntu -u root -- bash -c "service redis-server start; exec sleep infinity"
start "mysql-wsl" /min wsl -d Ubuntu-24.04 -u root -- bash -c "service mysql start; exec sleep infinity"
ping -n 16 127.0.0.1 >nul

rem A new screen stays hidden until its tables and permissions exist.
rem perms:sync only adds. The main DB (prisma migrate) is NOT applied here.
if /i not "%MODE%"=="build" goto :apps
echo Updating database and permissions ...
pushd backend
call npm run catalog:migrate && call npm run blog:migrate && call npm run perms:sync || (popd & goto :fail)
popd
:apps

rem node is started directly (no npm wrapper process, saves RAM per app).
rem The "cd <app>" text in each command line is what killer.bat matches on.
start "backend" /min cmd /k "cd backend && set NODE_OPTIONS=--max-old-space-size=640 --max-semi-space-size=2&& set UV_THREADPOOL_SIZE=4&& node dist/src/main"
start "frontend" /min cmd /k "cd frontend && set NODE_OPTIONS=--max-old-space-size=320 --max-semi-space-size=2&& node node_modules/next/dist/bin/next start"
start "products-frontend" /min cmd /k "cd products-frontend && set NODE_OPTIONS=--max-old-space-size=224 --max-semi-space-size=2&& node node_modules/next/dist/bin/next start -p 3001"
start "excel-exporter" /min cmd /k "cd excel-exporter && set NODE_OPTIONS=--max-old-space-size=128&& node index.js"
echo Started. App http://localhost:3000  store http://localhost:3001
exit /b 0

:build
if /i not "%3"=="build" if exist "%1\%2" exit /b 0
echo Building %1 ...
pushd %1
rem The backend build does not regenerate the Prisma clients on its own.
if "%1"=="backend" (
  call npx --no-install prisma generate && call npm run catalog:generate && call npm run blog:generate || (popd & exit /b 1)
)
call npm run build
set ERR=%errorlevel%
popd
exit /b %ERR%

:fail
echo Build failed, nothing was started.
pause
exit /b 1
