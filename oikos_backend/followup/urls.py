from django.urls import path

from .views import FollowUpNoteCreateView, FollowUpUpdateView

app_name = "followup"

urlpatterns = [
    path("<int:follow_up_id>/", FollowUpUpdateView.as_view(), name="update"),
    path(
        "<int:follow_up_id>/notes/",
        FollowUpNoteCreateView.as_view(),
        name="note-create",
    ),
]
