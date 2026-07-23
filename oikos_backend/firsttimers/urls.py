from django.urls import path

from .views import FirstTimerDetailView, FirstTimerListCreateView

app_name = "firsttimers"

urlpatterns = [
    path("", FirstTimerListCreateView.as_view(), name="list-create"),
    path("<uuid:reference>/", FirstTimerDetailView.as_view(), name="detail"),
]
