from django.urls import path

from .views import CellMemberStatusView

app_name = "cellmembers"

urlpatterns = [
    path(
        "<int:member_id>/status/",
        CellMemberStatusView.as_view(),
        name="status",
    ),
]
