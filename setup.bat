@echo off
chcp 65001 >nul
setlocal EnableDelayedExpansion

echo.
echo ========================================
echo   병원 당직표 RAG 시스템 - 초기 설정
echo ========================================
echo.

REM 현재 디렉토리 저장
set "ROOT_DIR=%cd%"

REM Python 확인
echo [사전 확인] Python 설치 확인 중...
python --version >nul 2>&1
if errorlevel 1 (
    echo [오류] Python이 설치되어 있지 않습니다!
    echo        https://www.python.org/downloads/ 에서 설치해주세요.
    pause
    exit /b 1
)
echo [확인] Python 설치됨

REM Node.js 확인
echo [사전 확인] Node.js 설치 확인 중...
node --version >nul 2>&1
if errorlevel 1 (
    echo [오류] Node.js가 설치되어 있지 않습니다!
    echo        https://nodejs.org/ 에서 설치해주세요.
    pause
    exit /b 1
)
echo [확인] Node.js 설치됨
echo.

REM 백엔드 설정
echo ========================================
echo [1/4] 백엔드 가상환경 생성 중...
echo ========================================
cd "%ROOT_DIR%\backend"
if exist venv (
    echo [알림] 기존 가상환경이 존재합니다. 건너뜁니다.
) else (
    python -m venv venv
    echo [완료] 가상환경 생성됨
)
echo.

echo ========================================
echo [2/4] 백엔드 의존성 설치 중...
echo ========================================
call venv\Scripts\activate.bat
pip install --upgrade pip >nul 2>&1
pip install -r requirements.txt
if errorlevel 1 (
    echo [오류] 백엔드 의존성 설치 실패!
    pause
    exit /b 1
)
echo [완료] 백엔드 의존성 설치됨
echo.

REM 프론트엔드 설정
echo ========================================
echo [3/4] 프론트엔드 의존성 설치 중...
echo ========================================
cd "%ROOT_DIR%\frontend"
call npm install
if errorlevel 1 (
    echo [오류] 프론트엔드 의존성 설치 실패!
    pause
    exit /b 1
)
echo [완료] 프론트엔드 의존성 설치됨
echo.

REM 환경변수 파일 생성
echo ========================================
echo [4/4] 환경 변수 파일 확인 중...
echo ========================================
cd "%ROOT_DIR%"
if exist .env (
    echo [알림] .env 파일이 이미 존재합니다.
) else (
    if exist env.example (
        copy env.example .env >nul
        echo [완료] .env 파일 생성됨 (env.example 복사)
        echo [주의] .env 파일에서 GOOGLE_API_KEY를 설정해주세요!
    ) else (
        echo [알림] env.example 파일이 없습니다. .env 파일을 직접 생성해주세요.
    )
)
echo.

echo ========================================
echo   모든 설치가 완료되었습니다!
echo ========================================
echo.
echo 다음 단계:
echo   1. .env 파일에서 GOOGLE_API_KEY 설정
echo   2. start.bat 실행하여 서버 시작
echo   3. 브라우저에서 http://localhost:5173 접속
echo.
pause

