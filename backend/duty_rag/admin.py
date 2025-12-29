"""
Django Admin configuration for Hospital Duty RAG System.
"""
from django.contrib import admin
from .models import DutyRecord, IngestionLog, QueryLog, Department, TimeSlot, Doctor


@admin.register(Department)
class DepartmentAdmin(admin.ModelAdmin):
    list_display = ['name', 'is_active', 'created_at']
    list_filter = ['is_active']
    search_fields = ['name']
    ordering = ['name']


@admin.register(Doctor)
class DoctorAdmin(admin.ModelAdmin):
    list_display = ['name', 'department', 'is_active', 'created_at']
    list_filter = ['is_active', 'department']
    search_fields = ['name']
    ordering = ['name']


@admin.register(TimeSlot)
class TimeSlotAdmin(admin.ModelAdmin):
    list_display = ['__str__', 'department', 'start_time', 'end_time', 'created_at']
    ordering = ['department', 'start_time']


@admin.register(DutyRecord)
class DutyRecordAdmin(admin.ModelAdmin):
    list_display = ['date', 'department_name', 'time_slot', 'employee', 'duty_type', 'created_at']
    list_filter = ['date', 'department_name', 'duty_type']
    search_fields = ['employee', 'department_name']
    ordering = ['-date', 'department_name', 'time_slot']


@admin.register(IngestionLog)
class IngestionLogAdmin(admin.ModelAdmin):
    list_display = ['started_at', 'completed_at', 'status', 'records_processed']
    list_filter = ['status']
    ordering = ['-started_at']


@admin.register(QueryLog)
class QueryLogAdmin(admin.ModelAdmin):
    list_display = ['query', 'processing_time', 'created_at']
    ordering = ['-created_at']
