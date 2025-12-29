@echo off
REM 병원 당직표 일일 데이터 갱신 스크립트
REM Windows 작업 스케줄러에서 매일 00:00에 실행

cd /d C:\Users\emr4\Desktop\NEW_oncall\backend
call venv\Scripts\activate
python manage.py shell -c "from duty_rag.ingestion.tasks import run_ingestion_sync; result = run_ingestion_sync(); print(f'Ingestion completed: {result}')"

echo [%date% %time%] Ingestion completed >> logs\ingestion.log





