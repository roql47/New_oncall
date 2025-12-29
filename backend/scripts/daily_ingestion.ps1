# 병원 당직표 일일 데이터 갱신 스크립트 (PowerShell)
# Windows 작업 스케줄러에서 매일 00:00에 실행

$ErrorActionPreference = "Stop"

$projectPath = "C:\Users\emr4\Desktop\NEW_oncall\backend"
$logFile = "$projectPath\logs\ingestion.log"

# 로그 디렉토리 생성
if (!(Test-Path "$projectPath\logs")) {
    New-Item -ItemType Directory -Path "$projectPath\logs" -Force
}

try {
    Set-Location $projectPath
    & "$projectPath\venv\Scripts\Activate.ps1"
    
    # API 호출로 인덱스 갱신
    $response = Invoke-RestMethod -Uri "http://localhost:8000/api/reload_index" -Method POST
    
    $timestamp = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
    "$timestamp - Success: $($response.message)" | Out-File -Append $logFile
    
    Write-Host "Ingestion completed successfully"
}
catch {
    $timestamp = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
    "$timestamp - Error: $_" | Out-File -Append $logFile
    Write-Error "Ingestion failed: $_"
}





