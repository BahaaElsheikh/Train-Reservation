# RailOpt One-Click Setup & Run Script
$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $RootDir

Write-Host "=== RailOpt One-Click Setup & Launcher ===" -ForegroundColor Cyan

# 1. Check .NET 10 SDK
Write-Host "`n[1/6] Checking .NET 10 SDK..." -ForegroundColor Yellow
$ErrorActionPreference = "Continue"
$sdks = & dotnet --list-sdks 2>$null
$ErrorActionPreference = "Stop"
if (-not ($sdks -match "^10\.")) {
    Write-Host ".NET 10 SDK not found. Attempting installation via winget..." -ForegroundColor DarkYellow
    if (Get-Command winget -ErrorAction SilentlyContinue) {
        winget install Microsoft.DotNet.SDK.10 --accept-package-agreements --accept-source-agreements
    } else {
        throw ".NET 10 SDK is required. Download it from https://dotnet.microsoft.com/download/dotnet/10.0"
    }
} else {
    Write-Host "OK: .NET 10 SDK found." -ForegroundColor Green
}

# 2. Check dotnet-ef tool
Write-Host "`n[2/6] Checking dotnet-ef CLI tool..." -ForegroundColor Yellow
$ErrorActionPreference = "Continue"
$efVersion = & dotnet ef --version 2>$null
$efExit = $LASTEXITCODE
$ErrorActionPreference = "Stop"
if ($efExit -ne 0) {
    Write-Host "Installing dotnet-ef globally..." -ForegroundColor DarkYellow
    dotnet tool install --global dotnet-ef
} else {
    Write-Host "OK: dotnet-ef is installed." -ForegroundColor Green
}

# 3. Check SQL Server Express service
Write-Host "`n[3/6] Checking SQL Server (SQLEXPRESS)..." -ForegroundColor Yellow
$sqlService = Get-Service -Name "MSSQL`$SQLEXPRESS" -ErrorAction SilentlyContinue
if ($null -eq $sqlService) {
    Write-Host "Warning: MSSQL`$SQLEXPRESS service not found. Ensure SQL Server is installed or update ConnectionStrings:DefaultConnection in src/RailOpt.Web/appsettings.json." -ForegroundColor DarkYellow
} elseif ($sqlService.Status -ne "Running") {
    Write-Host "Starting MSSQL`$SQLEXPRESS service..." -ForegroundColor DarkYellow
    Start-Service -Name "MSSQL`$SQLEXPRESS"
    Write-Host "OK: MSSQL`$SQLEXPRESS started." -ForegroundColor Green
} else {
    Write-Host "OK: MSSQL`$SQLEXPRESS is running." -ForegroundColor Green
}

# 4. Configure local development User Secrets if missing
Write-Host "`n[4/6] Checking development seed credentials (User Secrets)..." -ForegroundColor Yellow
$webProj = Join-Path $RootDir "src\RailOpt.Web\RailOpt.Web.csproj"
$hasUserSecretsId = Select-String -Path $webProj -Pattern "UserSecretsId" -Quiet
if (-not $hasUserSecretsId) {
    dotnet user-secrets init --project $webProj | Out-Null
}

$ErrorActionPreference = "Continue"
$secretsList = & dotnet user-secrets list --project $webProj 2>$null
$secretsExit = $LASTEXITCODE
$ErrorActionPreference = "Stop"

if ($secretsExit -ne 0 -or -not ($secretsList -match "Seed:AdminEmail")) {
    Write-Host "Configuring local User Secrets for development Admin & Demo Customer..." -ForegroundColor DarkYellow
    $adminPass = Read-Host "Enter a development Admin password (min 8 chars, upper, lower, digit, symbol) [Press Enter for default: RailOpt@Admin2026!]"
    if ([string]::IsNullOrWhiteSpace($adminPass)) { $adminPass = "RailOpt@Admin2026!" }
    dotnet user-secrets set "Seed:AdminEmail" "admin@railopt.local" --project $webProj | Out-Null
    dotnet user-secrets set "Seed:AdminPassword" $adminPass --project $webProj | Out-Null
    dotnet user-secrets set "Seed:CustomerEmail" "customer@railopt.local" --project $webProj | Out-Null
    dotnet user-secrets set "Seed:CustomerPassword" "RailOpt@User2026!" --project $webProj | Out-Null
    Write-Host "OK: User Secrets configured (Admin: admin@railopt.local | Customer: customer@railopt.local)." -ForegroundColor Green
} else {
    Write-Host "OK: User Secrets already configured." -ForegroundColor Green
}

# 5. Restore, Build, and Apply Migrations
Write-Host "`n[5/6] Restoring packages, building solution, and updating database..." -ForegroundColor Yellow
dotnet restore
if ($LASTEXITCODE -ne 0) { throw "dotnet restore failed." }

dotnet build --no-restore
if ($LASTEXITCODE -ne 0) { throw "dotnet build failed." }

dotnet ef database update --project src/RailOpt.Infrastructure --startup-project src/RailOpt.Web --no-build
if ($LASTEXITCODE -ne 0) { throw "EF Core database migration failed." }
Write-Host "OK: Build and database migration succeeded." -ForegroundColor Green

# 6. Install React dependencies if needed & launch Frontend + Backend
$clientDir = Join-Path $RootDir "frontend\railopt-client"
if (Test-Path $clientDir) {
    if (-not (Test-Path (Join-Path $clientDir "node_modules"))) {
        Write-Host "`nInstalling React frontend dependencies..." -ForegroundColor Yellow
        Push-Location $clientDir
        npm install
        Pop-Location
    }
    Write-Host "`n[6/6] Starting React Frontend (http://localhost:5173) and ASP.NET Core Backend (https://localhost:7093)..." -ForegroundColor Cyan
    Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$clientDir'; npm run dev"
    Start-Sleep -Seconds 2
    Start-Process "http://localhost:5173"
} else {
    Write-Host "`n[6/6] Starting RailOpt Web Application..." -ForegroundColor Cyan
}

Write-Host "Press Ctrl+C to stop the backend server." -ForegroundColor Gray
dotnet run --project src/RailOpt.Web --no-build --launch-profile https
