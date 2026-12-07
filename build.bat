@echo off
rem Build and test Lockbox Store. Installs Node.js through Chocolatey when it is missing.
rem Usage: build.bat [run]
setlocal
cd /d "%~dp0"
where node >nul 2>nul && goto have_node
where choco >nul 2>nul && goto have_choco
echo Node.js and Chocolatey are missing. Installing Chocolatey; Windows will ask for administrator consent.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\install-chocolatey.ps1"
if errorlevel 1 goto fail_choco
set "PATH=%PATH%;%ProgramData%\chocolatey\bin"
:have_choco
echo Installing Node.js LTS through Chocolatey; Windows will ask for administrator consent.
powershell -NoProfile -Command "$p = Start-Process choco -Verb RunAs -Wait -PassThru -ArgumentList 'install nodejs-lts -y --no-progress'; exit $p.ExitCode"
if errorlevel 1 goto fail_node
set "PATH=%PATH%;%ProgramFiles%\nodejs"
:have_node
where node >nul 2>nul || goto fail_node
node --version
call npm install --no-audit --no-fund || exit /b 1
if not exist "node_modules\electron\dist\electron.exe" node node_modules\electron\install.js
call npm test || exit /b 1
rem Every changelog entry must link to a commit that exists in this repository.
if exist ".git" node scripts\build-changelog.js --check || exit /b 1
if /i "%~1"=="run" call npm start
echo Build finished.
exit /b 0
:fail_choco
echo Chocolatey could not be installed. Nothing else was changed.
exit /b 1
:fail_node
echo Node.js is not available. Install Node.js 22 or later and run build.bat again.
exit /b 1
