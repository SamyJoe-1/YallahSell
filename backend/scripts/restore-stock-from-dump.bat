@echo off
rem Usage: restore-stock-from-dump.bat "C:\path\to\dump.sql"   (or drag the .sql onto this file)
if "%~1"=="" (echo Pass the .sql path & exit /b 1)
node "%~dp0restore-stock-from-dump.js" "%~1"
pause
