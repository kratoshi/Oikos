from django.urls import path

from .invitation_views import (
    InvitationAcceptView,
    InvitationListCreateView,
    InvitationResendView,
    InvitationRevokeView,
    InvitationValidateView,
)

app_name = "invitations"

urlpatterns = [
    path("", InvitationListCreateView.as_view(), name="list-create"),
    path("validate/", InvitationValidateView.as_view(), name="validate"),
    path("accept/", InvitationAcceptView.as_view(), name="accept"),
    path(
        "<int:invitation_id>/resend/",
        InvitationResendView.as_view(),
        name="resend",
    ),
    path(
        "<int:invitation_id>/revoke/",
        InvitationRevokeView.as_view(),
        name="revoke",
    ),
]
