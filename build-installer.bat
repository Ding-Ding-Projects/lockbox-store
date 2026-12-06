@echo off
rem Build the Squirrel.Windows installer into out\make\squirrel.windows\x64.
setlocal
cd /d "%~dp0"
call "%~dp0build.bat" || exit /b 1
call npx electron-forge make --platform=win32 --arch=x64 || exit /b 1
dir /b out\make\squirrel.windows\x64
echo Installer finished.
