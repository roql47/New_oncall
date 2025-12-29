"""
API URL configuration for Hospital Duty RAG System.
"""
from django.urls import path
from . import views

urlpatterns = [
    # 인증 API
    path('auth/login', views.AdminLoginView.as_view(), name='admin_login'),
    path('auth/verify', views.AdminVerifyView.as_view(), name='admin_verify'),
    # 질의 API
    path('query', views.QueryView.as_view(), name='query'),
    path('query/stream', views.QueryStreamView.as_view(), name='query_stream'),
    path('status', views.StatusView.as_view(), name='status'),
    path('reload_index', views.ReloadIndexView.as_view(), name='reload_index'),
    path('history', views.QueryHistoryView.as_view(), name='query_history'),
    # 당직표 관리 API
    path('duties', views.DutyListCreateView.as_view(), name='duty_list_create'),
    path('duties/<int:pk>', views.DutyDetailView.as_view(), name='duty_detail'),
    path('duties/bulk', views.DutyBulkCreateView.as_view(), name='duty_bulk_create'),
    path('duties/bulk_delete', views.DutyBulkDeleteView.as_view(), name='duty_bulk_delete'),
    # 진료과 관리 API
    path('departments', views.DepartmentListCreateView.as_view(), name='department_list_create'),
    path('departments/<int:pk>', views.DepartmentDetailView.as_view(), name='department_detail'),
    # 시간대 관리 API
    path('timeslots', views.TimeSlotListCreateView.as_view(), name='timeslot_list_create'),
    path('timeslots/<int:pk>', views.TimeSlotDetailView.as_view(), name='timeslot_detail'),
    # 당직의사 관리 API
    path('doctors', views.DoctorListCreateView.as_view(), name='doctor_list_create'),
    path('doctors/<int:pk>', views.DoctorDetailView.as_view(), name='doctor_detail'),
    # PA 매핑 관리 API
    path('pa-mappings', views.PAMappingListCreateView.as_view(), name='pa_mapping_list_create'),
    path('pa-mappings/<int:pk>', views.PAMappingDetailView.as_view(), name='pa_mapping_detail'),
]
