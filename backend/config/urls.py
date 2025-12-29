"""
URL configuration for Hospital Duty RAG System.
"""
from django.contrib import admin
from django.urls import path, include

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/', include('duty_rag.api.urls')),
]
