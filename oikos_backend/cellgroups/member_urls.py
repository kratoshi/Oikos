from django.urls import path

from .views import (
    CellMemberActivityView,
    CellMemberCareCheckInDetailView,
    CellMemberCareCheckInListCreateView,
    CellMemberStatusView,
)

app_name = "cellmembers"

urlpatterns = [
    path(
        "<int:member_id>/status/",
        CellMemberStatusView.as_view(),
        name="status",
    ),
    path(
        "<int:member_id>/activity/",
        CellMemberActivityView.as_view(),
        name="activity",
    ),
    path(
        "<int:member_id>/checkins/",
        CellMemberCareCheckInListCreateView.as_view(),
        name="checkins",
    ),
    path(
        "<int:member_id>/checkins/<int:check_in_id>/",
        CellMemberCareCheckInDetailView.as_view(),
        name="checkin-detail",
    ),
]
