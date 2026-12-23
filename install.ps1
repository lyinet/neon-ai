# Year-in-AI Letter 一键安装与启动脚本（Windows PowerShell）
# 用法：irm https://raw.githubusercontent.com/lyinet/neon-ai/main/install.ps1 | iex
param(
  [string]$InstallDir = "$HOME\.year-in-ai-letter",
  [string]$Branch = "main",
  [switch]$NoStart
)

$ErrorActionPreference = "Stop"
$RepoUrl = if ($env:YEAR_LETTER_REPO) { $env:YEAR_LETTER_REPO } else { "https://github.com/lyinet/neon-ai" }

Write-Host ""
Write-Host "==========================================================" -ForegroundColor DarkYellow
Write-Host "  Year-in-AI Letter - 2026 Private Stationery Workshop"
Write-Host "  One-Line Installer for Windows PowerShell"
Write-Host "==========================================================" -ForegroundColor DarkYellow
Write-Host ""

# 检查 Node.js >= 18
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
  Write-Host "[ERROR] Node.js (>= 18) is required but not found." -ForegroundColor Red
  Write-Host "  - Winget:   winget install OpenJS.NodeJS.LTS"
  Write-Host "  - Download: https://nodejs.org/"
  exit 1
}

$nodeMajor = [int](node -p 'process.versions.node.split(".")[0]')
if ($nodeMajor -lt 18) {
  Write-Host "[ERROR] Node.js >= 18 is required (detected: $(node -v))." -ForegroundColor Red
  Write-Host "  Please upgrade from https://nodejs.org/ and re-run."
  exit 1
}
Write-Host "[OK] Node.js $(node -v)" -ForegroundColor Green

# 温和检测 Python 3
$pyCmd = Get-Command python -ErrorAction SilentlyContinue
if (-not $pyCmd) { $pyCmd = Get-Command py -ErrorAction SilentlyContinue }
if ($pyCmd) {
  Write-Host "[OK] Python detected: $($pyCmd.Source)" -ForegroundColor Green
} else {
  Write-Host "[WARN] Python 3 not found. Web UI & Skill/MCP still work; install Python 3.10+ for local scanning." -ForegroundColor Yellow
}

# 下载或更新源码（无 git 时自动走 GitHub zip 下载）
$gitCmd = Get-Command git -ErrorAction SilentlyContinue
if ((Test-Path (Join-Path $InstallDir ".git")) -and $gitCmd) {
  Write-Host "[INFO] Updating existing installation in $InstallDir ..."
  git -C $InstallDir fetch --depth 1 origin $Branch
  git -C $InstallDir pull --ff-only origin $Branch
} elseif ($gitCmd -and (-not (Test-Path $InstallDir))) {
  Write-Host "[INFO] Cloning repository to $InstallDir ..."
  git clone --depth 1 --branch $Branch "$RepoUrl.git" $InstallDir
} else {
  Write-Host "[INFO] Downloading source archive (no git required) ..."
  $tmpRoot = Join-Path ([System.IO.Path]::GetTempPath()) ("year-letter-" + [System.Guid]::NewGuid().ToString("N"))
  $zipPath = Join-Path $tmpRoot "source.zip"
  $extractPath = Join-Path $tmpRoot "extract"
  New-Item -ItemType Directory -Path $tmpRoot -Force | Out-Null
  try {
    Invoke-WebRequest -Uri "$RepoUrl/archive/refs/heads/$Branch.zip" -OutFile $zipPath
    Expand-Archive -Path $zipPath -DestinationPath $extractPath -Force
    $inner = Get-ChildItem -Path $extractPath -Directory | Select-Object -First 1
    if (-not (Test-Path $InstallDir)) {
      New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null
    }
    $skip = @("data", "reports", "imports", ".env", ".env.local", "node_modules")
    Get-ChildItem -Path $inner.FullName -Force | ForEach-Object {
      if ($skip -notcontains $_.Name) {
        Copy-Item -Path $_.FullName -Destination (Join-Path $InstallDir $_.Name) -Recurse -Force
      }
    }
  } finally {
    if (Test-Path $tmpRoot) { Remove-Item -Path $tmpRoot -Recurse -Force -ErrorAction SilentlyContinue }
  }
}

Set-Location $InstallDir

Write-Host "[INFO] Installing dependencies ..."
npm install --no-audit --no-fund
if ($LASTEXITCODE -ne 0) { throw "npm install failed." }

Write-Host "[INFO] Building TypeScript bundle ..."
npm run build
if ($LASTEXITCODE -ne 0) { throw "npm run build failed." }

# 创建快捷命令 %USERPROFILE%\.local\bin\year-letter.cmd
$binDir = Join-Path $HOME ".local\bin"
New-Item -ItemType Directory -Path $binDir -Force | Out-Null
$cmdPath = Join-Path $binDir "year-letter.cmd"
"@echo off`r`nnode `"$InstallDir\dist\cli.js`" %*`r`n" | Set-Content -Path $cmdPath -Encoding Ascii

Write-Host ""
Write-Host "[DONE] Installed cleanly at: $InstallDir" -ForegroundColor Green
Write-Host "       Shortcut command:     $cmdPath"

if ($NoStart) {
  Write-Host "Run anytime with: node `"$InstallDir\dist\cli.js`" --welcome"
  exit 0
}

Write-Host ""
Write-Host "[LAUNCH] Starting Year-in-AI Letter Workshop ..." -ForegroundColor Cyan
node (Join-Path $InstallDir "dist\cli.js") --welcome
