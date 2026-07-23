from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.validators import UnicodeUsernameValidator
from rest_framework import serializers

from .invitation_services import normalize_invitation_email
from .models import UserInvitation
from .roles import (
    COORDINATOR_INVITABLE_ROLES,
    INVITABLE_USER_ROLE_CHOICES,
    MEMBERSHIP_LEAD_INVITABLE_ROLES,
    UserRole,
)


class InviterSerializer(serializers.Serializer):
    id = serializers.IntegerField(read_only=True)
    username = serializers.CharField(read_only=True)


class UserInvitationSerializer(serializers.ModelSerializer):
    invited_by = InviterSerializer(read_only=True)

    class Meta:
        model = UserInvitation
        fields = (
            "id",
            "email",
            "role",
            "invited_by",
            "status",
            "created_at",
            "expires_at",
            "accepted_at",
        )
        read_only_fields = fields


class CreateUserInvitationSerializer(serializers.Serializer):
    email = serializers.EmailField()
    role = serializers.ChoiceField(choices=INVITABLE_USER_ROLE_CHOICES)

    def validate_email(self, value):
        return normalize_invitation_email(value)

    def validate_role(self, value):
        user = self.context["request"].user
        if user.role == UserRole.COORDINATOR and value not in {
            role.value for role in COORDINATOR_INVITABLE_ROLES
        }:
            raise serializers.ValidationError(
                "Coordinators may invite only Area Leaders and Cell Leaders."
            )
        if user.role == UserRole.MEMBERSHIP_LEAD and value not in {
            role.value for role in MEMBERSHIP_LEAD_INVITABLE_ROLES
        }:
            raise serializers.ValidationError(
                "Membership Leads may invite only Call Centre Members."
            )
        return value


class AcceptUserInvitationSerializer(serializers.Serializer):
    token = serializers.CharField(max_length=512, write_only=True)
    first_name = serializers.CharField(max_length=150)
    last_name = serializers.CharField(max_length=150)
    username = serializers.CharField(
        max_length=150,
        validators=[UnicodeUsernameValidator()],
    )
    password = serializers.CharField(write_only=True, trim_whitespace=False)
    password_confirm = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate_username(self, value):
        User = get_user_model()
        if User.objects.filter(username=value).exists():
            raise serializers.ValidationError("This username is already in use.")
        return value

    def validate(self, attrs):
        if attrs["password"] != attrs["password_confirm"]:
            raise serializers.ValidationError(
                {"password_confirm": "The passwords do not match."}
            )

        invitation = self.context["invitation"]
        User = get_user_model()
        prospective_user = User(
            username=attrs["username"],
            email=invitation.email,
            first_name=attrs["first_name"],
            last_name=attrs["last_name"],
            role=invitation.role,
        )
        validate_password(attrs["password"], user=prospective_user)
        return attrs
