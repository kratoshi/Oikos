from django.contrib import admin
from django.urls import include, path

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/auth/", include("accounts.urls")),
    path("api/user-invitations/", include("accounts.invitation_urls")),
    path("api/firsttimers/", include("firsttimers.urls")),
    path("api/followup/", include("followup.urls")),
    path("api/", include("core.urls")),
]
