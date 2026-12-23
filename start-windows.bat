@echo off
chcp 65001 >nul
setlocal EnableExtensions
cd /d "%~dp0"

echo.
echo ==========================================================
echo    2026 Year-End Letter - Private Stationery Workshop
echo ==========================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [Notice] Node.js ^>= 18 was not detected on this computer.
  echo          Please download and install Node.js from:
  echo          https://nodejs.org/
  echo.
  pause
  exit /b 1
)

for /f "delims=" %%v in ('node -v') do set "NODE_VER=%%v"
echo [Env] Node.js %NODE_VER%

if not exist "node_modules" (
  echo [Setup] First launch: installing dependencies ^(npm install^)...
  call npm install
  if errorlevel 1 (
    echo [Error] npm install failed. Please check your network and retry.
    pause
    exit /b 1
  )
)

if not exist "dist\cli.js" (
  echo [Build] Compiling TypeScript ^(npm run build^)...
  call npm run build
  if errorlevel 1 (
    echo [Error] npm run build failed.
    pause
    exit /b 1
  )
)

echo [Start] Launching Workshop and opening your browser...
echo         ^(Close this window or press Ctrl+C to stop^)
echo.
node dist\cli.js --welcome
if errorlevel 1 (
  echo.
  echo [Error] Workshop exited unexpectedly. Run "npm run doctor" to inspect your environment.
  pause
  exit /b 1
)
endlocal
