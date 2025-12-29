"""
Celery Tasks for Hospital Duty RAG System.
Handles scheduled data ingestion and index updates.
"""
import logging
from celery import shared_task
from django.utils import timezone

logger = logging.getLogger(__name__)


@shared_task(bind=True, name='duty_rag.ingestion.tasks.run_daily_ingestion')
def run_daily_ingestion(self):
    """
    매일 00:00에 실행되는 데이터 ingestion 태스크.
    DB의 당직 레코드를 청킹하고 인덱스를 업데이트합니다.
    """
    return run_ingestion_sync()


@shared_task(bind=True, name='duty_rag.ingestion.tasks.run_ingestion_now')
def run_ingestion_now(self):
    """
    수동으로 즉시 실행하는 ingestion 태스크.
    """
    return run_ingestion_sync()


def run_ingestion_sync():
    """
    동기적으로 ingestion을 실행합니다.
    DB에 저장된 당직 레코드를 청킹하고 인덱스를 생성합니다.
    """
    from duty_rag.models import IngestionLog, DutyRecord
    from duty_rag.ingestion.chunker import SmartChunker
    from duty_rag.retrieval.index_manager import IndexManager

    log = IngestionLog.objects.create(status='running')

    try:
        logger.info("Starting ingestion...")

        # 1. DB에서 레코드 수 확인
        record_count = DutyRecord.objects.count()
        logger.info(f"Found {record_count} records in database")

        if record_count == 0:
            log.status = 'completed'
            log.records_processed = 0
            log.completed_at = timezone.now()
            log.save()
            return {'status': 'completed', 'records': 0, 'message': 'No records to index'}

        # 2. 스마트 청킹 (DB에서 직접 생성)
        chunker = SmartChunker()
        chunks = chunker.create_chunks_from_db()
        texts, metadatas = chunker.chunks_to_texts_and_metadatas(chunks)
        logger.info(f"Created {len(chunks)} chunks")

        # 3. 인덱스 업데이트 (BM25 + FAISS)
        index_manager = IndexManager()
        index_manager.update_indices(texts, metadatas)
        logger.info("Indices updated successfully")

        log.status = 'completed'
        log.records_processed = record_count
        log.completed_at = timezone.now()
        log.save()

        logger.info(f"Ingestion completed: {record_count} records processed")
        return {'status': 'completed', 'records': record_count}

    except Exception as e:
        logger.error(f"Ingestion failed: {e}")
        log.status = 'failed'
        log.error_message = str(e)
        log.completed_at = timezone.now()
        log.save()
        raise
