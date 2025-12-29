"""
Celery configuration for Hospital Duty RAG System.
"""
import os
from celery import Celery
from celery.schedules import crontab

# Set the default Django settings module for the 'celery' program.
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')

app = Celery('duty_rag')

# Using a string here means the worker doesn't have to serialize
# the configuration object to child processes.
app.config_from_object('django.conf:settings', namespace='CELERY')

# Load task modules from all registered Django apps.
app.autodiscover_tasks()

# Celery Beat Schedule - 매일 00:00에 데이터 ingestion 실행
app.conf.beat_schedule = {
    'daily-duty-ingestion': {
        'task': 'duty_rag.ingestion.tasks.run_daily_ingestion',
        'schedule': crontab(hour=0, minute=0),  # 매일 00:00
        'options': {'queue': 'ingestion'},
    },
}

app.conf.task_queues = {
    'default': {},
    'ingestion': {},
}

app.conf.task_routes = {
    'duty_rag.ingestion.tasks.*': {'queue': 'ingestion'},
}


@app.task(bind=True, ignore_result=True)
def debug_task(self):
    print(f'Request: {self.request!r}')





