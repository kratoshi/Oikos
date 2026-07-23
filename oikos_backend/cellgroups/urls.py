from django.urls import path

from .views import (
    AssignFirstTimerView,
    CellGroupListCreateView,
    CellGroupMembersView,
    LeadershipOptionsView,
    TransferMembersView,
)

app_name = "cellgroups"

urlpatterns = [
    path("", CellGroupListCreateView.as_view(), name="list-create"),
    path(
        "leadership-options/",
        LeadershipOptionsView.as_view(),
        name="leadership-options",
    ),
    path(
        "<int:cell_group_id>/members/",
        CellGroupMembersView.as_view(),
        name="members",
    ),
    path(
        "<int:cell_group_id>/assign-first-timer/",
        AssignFirstTimerView.as_view(),
        name="assign-first-timer",
    ),
    path(
        "<int:cell_group_id>/transfer-members/",
        TransferMembersView.as_view(),
        name="transfer-members",
    ),
]
