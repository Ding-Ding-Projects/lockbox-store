@echo off
rem Lockbox web store host. host.bat with no option shows a menu.
rem Options: --detached, --logs, --status, --stop, --setup
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0host.ps1" %*
exit /b %errorlevel%
