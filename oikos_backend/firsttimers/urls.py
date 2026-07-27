from django.urls import path

from cellgroups.views import FirstTimerCellActivityView, IntegrateFirstTimerView

from .views import FirstTimerDetailView, FirstTimerListCreateView

app_name = "firsttimers"

urlpatterns = [
    path("", FirstTimerListCreateView.as_view(), name="list-create"),
    path(
        "<uuid:reference>/integrate/",
        IntegrateFirstTimerView.as_view(),
        name="integrate",
    ),
    path(
        "<uuid:reference>/cell-activity/",
        FirstTimerCellActivityView.as_view(),
        name="cell-activity",
    ),
    path("<uuid:reference>/", FirstTimerDetailView.as_view(), name="detail"),
]
