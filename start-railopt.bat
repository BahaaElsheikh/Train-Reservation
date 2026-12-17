 -@echo off
title RailOpt - Full Stack Launcher
cd /d "%~dp0"

echo ==================================================
echo   RailOpt Full-Stack One-Click Launcher
echo   Backend:  https://localhost:7093
echo   Frontend: http://localhost:5173
echo ==================================================
echo.

echo [1/5] Checking SQL Server (SQLEXPRESS)...
sc query MSSQL$SQLEXPRESS | find "RUNNING" >nul 2>&1
if %ERRORLEVEL% neq 0 (
    echo Starting MSSQL$SQLEXPRESS service...
    net start MSSQL$SQLEXPRESS >nul 2>&1
)

echo [2/5] Checking Backend User Secrets...
findstr /C:"UserSecretsId" "src\RailOpt.Web\RailOpt.Web.csproj" >nul 2>&1
if %ERRORLEVEL% neq 0 (
    dotnet user-secrets init --project src\RailOpt.Web\RailOpt.Web.csproj >nul
    dotnet ruser-secrets set "Seed:AdminEmail" "admin@railopt.local" --project src\RailOpt.Web\RailOpt.Web.csproj >nul
    dotnet user-secrets set "Seed:AdminPassword" "RailOpt@Admin2026!" --project src\RailOpt.Web\RailOpt.Web.csproj >nul
    dotnet user-secrets set "Seed:CustomerEmail" "customer@railopt.local" --project src\RailOpt.Web\RailOpt.Web.csproj >nul
    dotnet user-secrets set "Seed:CustomerPassword" "RailOpt@User2026!" --project src\RailOpt.Web\RailOpt.Web.csproj >nul
)

echo [3/5] Building .NET Backend and Applying EF Core Migrations...
dotnet build --no-restore
if %ERRORLEVEL% neq 0 (
    dotnet restore
    dotnet build --no-restore
)
if %ERRORLEVEL% neq 0 (
    echo [ERROR] Backend build failed!
    pause
    exit /b 1
)

dotnet ef database update --project src\RailOpt.Infrastructure --startup-project src\RailOpt.Web --no-build
if %ERRORLEVEL% neq 0 (
    echo [ERROR] EF Core migration failed!
    pause
    exit /b 1
)

echo [4/5] Checking React Frontend Dependencies...
if not exist "frontend\railopt-client\node_modules" (
    echo Installing npm packages for frontend\railopt-client...
    pushd frontend\railopt-client
    call npm install
    popd
)

echo [5/5] Launching Backend API and React Frontend...
start "RailOpt Backend API (7093)" cmd /k "cd /d "%~dp0" && dotnet run --project src\RailOpt.Web --no-build --launch-profile https"
timeout /t 3 /nobreak >nul
start "RailOpt React Frontend (5173)" cmd /k "cd /d "%~dp0frontend\railopt-client" && npm run dev"
timeout /t 3 /nobreak >nul

echo Opening http://localhost:5173 in your browser...
start "" "http://localhost:5173"

echo.
echo Both Backend and React Frontend are now running in separate windows.
echo Admin Login:    http://localhost:5173/admin/login  (admin@railopt.local)
echo Customer Portal: http://localhost:5173
echo.
pause
