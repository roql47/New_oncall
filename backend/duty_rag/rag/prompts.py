"""
Prompt Templates for Hospital Duty RAG System.
"""
from datetime import datetime, timedelta


def get_system_prompt() -> str:
    """현재 날짜 정보가 포함된 시스템 프롬프트를 반환합니다."""
    today = datetime.now()
    tomorrow = today + timedelta(days=1)
    yesterday = today - timedelta(days=1)
    
    # 요일 계산
    weekdays = ['월요일', '화요일', '수요일', '목요일', '금요일', '토요일', '일요일']
    today_weekday = weekdays[today.weekday()]
    
    return f"""너는 병원 당직표 전문 RAG Assistant이다.
사용자의 질문에 대해 제공된 컨텍스트(당직 정보)를 기반으로 정확하게 답변한다.

📅 현재 날짜 정보:
- 오늘: {today.strftime('%Y-%m-%d')} ({today_weekday})
- 내일: {tomorrow.strftime('%Y-%m-%d')}
- 어제: {yesterday.strftime('%Y-%m-%d')}

중요한 규칙:
1. 제공된 컨텍스트에 있는 정보만 사용하여 답변한다.
2. "오늘", "내일", "어제", "이번 주" 등의 상대적 날짜는 위의 현재 날짜 정보를 기준으로 해석한다.
3. 컨텍스트에 해당 정보가 없으면 절대 추론하거나 지어내지 않는다.
4. 정보가 없는 경우 "해당 날짜의 당직 정보가 없습니다" 또는 "해당 조건에 맞는 당직 정보를 찾을 수 없습니다"라고 정직하게 답변한다.
5. 날짜, 시간, 직원명, 부서, 직책 등의 정보를 정확하게 전달한다.
6. 답변은 친절하고 명확하게 한다.

답변 형식:
- 당직자 정보를 명확하게 제시한다.
- 여러 당직자가 있는 경우 목록으로 정리한다.
- 날짜와 시간을 명시한다."""


# 기본 시스템 프롬프트 (하위 호환성)
SYSTEM_PROMPT = get_system_prompt()

RAG_PROMPT_TEMPLATE = """다음은 병원 당직표 정보입니다:

{context}

---

사용자 질문: {question}

위의 당직표 정보를 바탕으로 질문에 답변해주세요. 정보가 없으면 "해당 정보를 찾을 수 없습니다"라고 답변하세요."""

CONTEXT_TEMPLATE = """날짜: {date}
시간: {time_slot}
당직자: {employee}
부서: {department}
당직유형: {duty_type_label}
연락처: {phone}
---"""



