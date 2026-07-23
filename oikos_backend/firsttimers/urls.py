from django.urls import path

from cellgroups.views import IntegrateFirstTimerView

from .views import FirstTimerDetailView, FirstTimerListCreateView

app_name = "firsttimers"

urlpatterns = [
    path("", FirstTimerListCreateView.as_view(), name="list-create"),
    path(
        "<uuid:reference>/integrate/",
        IntegrateFirstTimerView.as_view(),
        name="integrate",
    ),
    path("<uuid:reference>/", FirstTimerDetailView.as_view(), name="detail"),
]
