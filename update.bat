@echo off
rem Get the latest version from GitHub and copy it into XAMPP.
rem config.php (passwords) and the database are never touched.
setlocal
cd /d "%~dp0"
set "TARGET=C:\xampp\htdocs\adr-pgx"
if not "%ADR_TARGET%"=="" set "TARGET=%ADR_TARGET%"

git pull --ff-only
if errorlevel 1 goto failed
for %%F in (db cases drugs his his-visits his-sync index) do if not exist "api\%%F.php" goto missing

robocopy api "%TARGET%\api" /XF config.php /R:2 /W:1 /NJH /NJS /NDL /NP
if errorlevel 8 goto failed
robocopy release\assets "%TARGET%\assets" /R:2 /W:1 /NJH /NJS /NDL /NP
if errorlevel 8 goto failed
copy /y release\index.html "%TARGET%\index.html" >nul
if errorlevel 1 goto failed

echo.
echo Done. Open http://localhost/adr-pgx/ and press Ctrl+F5
if not exist "%TARGET%\api\config.php" echo First install: follow README.md to create the database and config.php
if "%ADR_TARGET%"=="" pause
exit /b 0

:missing
echo A file in the api folder is missing. The antivirus may have removed it: ask IT to check. Nothing was copied.
if "%ADR_TARGET%"=="" pause
exit /b 1

:failed
echo Update failed, see the message above.
if "%ADR_TARGET%"=="" pause
exit /b 1
