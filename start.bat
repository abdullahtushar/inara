@echo off
setlocal
cd /d "%~dp0"
set PORT=8080

echo ==================================================
echo   INARA (SQLite + Ring Size Guide)
echo ==================================================

where node >nul 2>nul
if %ERRORLEVEL%==0 (
  echo Starting with Node.js SQLite server on http://127.0.0.1:%PORT%
  start "" http://127.0.0.1:%PORT%
  node server.mjs
  goto :eof
)

where php >nul 2>nul
if %ERRORLEVEL%==0 (
  echo Starting with PHP SQLite server on http://127.0.0.1:%PORT%
  start "" http://127.0.0.1:%PORT%
  php -S 127.0.0.1:%PORT% router.php
  goto :eof
)

echo ERROR: Neither Node.js (v22+) nor PHP 8+ was found in PATH.
echo Install Node.js or PHP (XAMPP/Laragon) to run the local INARA server.
pause

