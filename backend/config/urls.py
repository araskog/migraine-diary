from django.contrib import admin
from django.urls import path

from accounts import views
from diary.views import entries, insights
from health.views import health

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/health/", health),
    path("api/session/", views.session),
    path("api/register/", views.register),
    path("api/demo/start/", views.start_demo),
    path("api/sign-in/", views.sign_in),
    path("api/sign-out/", views.sign_out),
    path("api/account/delete/", views.delete_account),
    path("api/account/tracking-preferences/", views.tracking_preferences),
    path("api/diary/", views.diary),
    path("api/diary/entries/", entries),
    path("api/diary/insights/", insights),
]
