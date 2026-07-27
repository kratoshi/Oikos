from django.contrib import admin
from django.urls import include, path

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/auth/", include("accounts.urls")),
    path("api/user-invitations/", include("accounts.invitation_urls")),
    path("api/firsttimers/", include("firsttimers.urls")),
    path("api/followup/", include("followup.urls")),
    path("api/cellgroups/", include("cellgroups.urls")),
    path("api/cellmembers/", include("cellgroups.member_urls")),
    path("api/notifications/", include("cellgroups.notification_urls")),
    path("api/reports/", include("reports.urls")),
    path("api/", include("core.urls")),
]
