param(
    [ValidateSet('mock', 'local-whisper')]
    [string]$Voice = 'mock',
    [ValidateSet('tiny', 'base', 'small', 'medium', 'large-v3')]
    [string]$WhisperModel = 'base'
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$python = Join-Path $root 'backend\.venv312\Scripts\python.exe'
$frontend = Join-Path $root 'frontend'
if (-not (Test-Path -LiteralPath $python)) { throw 'Python 3.12 environment missing. Follow the README installation steps.' }
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { throw 'npm is missing; install Node.js and follow the README.' }
if (-not (Test-Path -LiteralPath (Join-Path $frontend 'node_modules\vite'))) { throw 'Frontend dependencies missing; run npm ci in frontend.' }
& $python -c "import fastapi, uvicorn"
if ($LASTEXITCODE -ne 0) { throw 'Backend dependencies are missing; follow the README.' }
if ($Voice -eq 'local-whisper') {
    & $python -c "import faster_whisper"
    if ($LASTEXITCODE -ne 0) { throw 'Local Whisper dependency missing; follow the voice setup guide.' }
}
foreach ($port in 8000, 5173) {
    if (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue) {
        throw "Port $port is already in use. Stop the other service or use the manual startup commands."
    }
}
$env:PYTHONPATH = Join-Path $root 'backend'
$env:FACTORYVOICE_ENV = 'development'
$env:FACTORYVOICE_DEMO_IDENTITIES = 'enabled'
$env:FACTORYVOICE_DB = Join-Path $root 'demo-synthetic.db'
$env:FACTORYVOICE_CHAT_PROVIDER = 'deterministic'
$env:FACTORYVOICE_VOICE_PROVIDER = $Voice
$env:FACTORYVOICE_WHISPER_MODEL = $WhisperModel
$env:FACTORYVOICE_WHISPER_CACHE = Join-Path $root '.model-cache'
$env:FACTORYVOICE_KNOWLEDGE_PROVIDER = 'mock'
$env:VITE_PROXY_TARGET = 'http://127.0.0.1:8000'
$env:VITE_API_BASE_URL = ''
Write-Host "Synthetic database: $env:FACTORYVOICE_DB (seed adds missing records; it does not reset existing data)"
Write-Host "Chat: deterministic; voice: $Voice; knowledge: synthetic mock. Demo identities are not authentication."
& $python -m app.seed
if ($LASTEXITCODE -ne 0) { throw 'Synthetic database initialization failed.' }
$backend = $null
try {
    $backend = Start-Process -FilePath $python -ArgumentList @('-m', 'uvicorn', 'app.main:app', '--app-dir', (Join-Path $root 'backend'), '--host', '127.0.0.1', '--port', '8000') -WorkingDirectory $root -PassThru -WindowStyle Hidden
    $ready = $false
    for ($attempt = 0; $attempt -lt 30; $attempt++) {
        if ($backend.HasExited) { throw 'Backend exited during startup.' }
        try {
            $health = Invoke-RestMethod -Uri 'http://127.0.0.1:8000/api/v1/health' -TimeoutSec 2
            if ($health.service -eq 'factoryvoice-api') { $ready = $true; break }
        } catch { Start-Sleep -Milliseconds 500 }
    }
    if (-not $ready) { throw 'Backend did not become ready on localhost:8000.' }
    Write-Host 'Open http://127.0.0.1:5173/ after Vite reports ready. Press Ctrl+C to stop the demo.'
    Push-Location $frontend
    try {
        & npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
        if ($LASTEXITCODE -ne 0) { throw "Frontend exited with code $LASTEXITCODE." }
    } finally { Pop-Location }
} finally {
    if ($backend -and -not $backend.HasExited) { Stop-Process -Id $backend.Id }
}
