@echo off
rem Infra only: Redis (WSL Ubuntu) + MySQL/nginx/PHP/phpMyAdmin (WSL Ubuntu-24.04).
rem phpMyAdmin: http://localhost:8081 (root, empty password). MySQL: localhost:3306
rem The sleeping shells keep the WSL VM alive (WSL otherwise stops itself when idle,
rem which kills Redis and breaks exports). Stop everything with infra-killer.bat.
start "redis-wsl" /min wsl -d Ubuntu -u root -- bash -c "service redis-server start; exec sleep infinity"
start "mysql-wsl" /min wsl -d Ubuntu-24.04 -u root -- bash -c "service mysql start; service php8.3-fpm start; service nginx start; exec sleep infinity"
