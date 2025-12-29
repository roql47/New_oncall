@echo off
setlocal EnableDelayedExpansion

echo.
echo ========================================
echo   Hospital Schedule RAG System - Start
echo ========================================
echo.

REM Save current directory
set "ROOT_DIR=%cd%"

REM Check backend virtual environment
if not exist "%ROOT_DIR%\backend\venv" (
    echo [ERROR] Virtual environment not found! Run setup.bat first.
    pause
    exit /b 1
)

REM Check .env file
if not exist "%ROOT_DIR%\.env" (
    echo [WARNING] .env file not found!
    echo           GOOGLE_API_KEY is required.
    echo.
)

echo [INFO] Two terminal windows will open:
echo        - Backend Server (Django)
echo        - Frontend Server (Vite)
echo.
echo [INFO] Press Ctrl+C in each window to stop.
echo.
timeout /t 3 >nul

REM Start Backend Server (new window)
start "Backend Server" cmd /k "cd /d %ROOT_DIR%\backend && call venv\Scripts\activate.bat && python manage.py migrate && echo. && echo [Backend] Running at http://localhost:8000 && echo. && python manage.py runserver 0.0.0.0:8000"

REM Wait a bit (let backend start first)
timeout /t 2 >nul

REM Start Frontend Server (new window)
start "Frontend Server" cmd /k "cd /d %ROOT_DIR%\frontend && echo [Frontend] Running at http://localhost:5173 && echo. && npm run dev"

echo.
echo ========================================
echo   Servers Started!
echo ========================================
echo.
echo   - Backend:  http://localhost:8000
echo   - Frontend: http://localhost:5173
echo.
echo   Open http://localhost:5173 in your browser!
echo.
pause
