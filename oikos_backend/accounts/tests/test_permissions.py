from types import SimpleNamespace

from django.contrib.auth import get_user_model
from django.contrib.auth.models import AnonymousUser
from django.test import TestCase

from accounts.permissions import (
    CanIntegrateFirstTimer,
    CanManageFirstTimerPipeline,
    CanManageInvitations,
    IsAdmin,
    IsCoordinatorOrAdmin,
    IsMembershipLeadOrAbove,
)
from accounts.roles import (
    FIRST_TIMER_ASSIGNMENT_ROLES,
    FIRST_TIMER_INTEGRATION_ROLES,
    FIRST_TIMER_PIPELINE_ROLES,
    UserRole,
)


class RolePermissionTests(TestCase):
    expected_permissions = {
        UserRole.ADMIN: (True, True, True, True, True, True),
        UserRole.COORDINATOR: (False, True, True, True, True, True),
        UserRole.MEMBERSHIP_LEAD: (False, False, True, True, True, True),
        UserRole.CALL_CENTRE_MEMBER: (False, False, False, False, True, False),
        UserRole.AREA_LEADER: (False, False, False, False, False, False),
        UserRole.CELL_LEADER: (False, False, False, False, False, False),
    }
    permission_classes = (
        IsAdmin,
        IsCoordinatorOrAdmin,
        IsMembershipLeadOrAbove,
        CanManageInvitations,
        CanManageFirstTimerPipeline,
        CanIntegrateFirstTimer,
    )

    @classmethod
    def setUpTestData(cls):
        cls.User = get_user_model()
        cls.users = {}
        for role in UserRole.values:
            username = f"permission-{role}"
            create = (
                cls.User.objects.create_superuser
                if role == UserRole.ADMIN
                else cls.User.objects.create_user
            )
            cls.users[role] = create(
                username=username,
                email=f"{username}@example.com",
                password="ValidPass123!",
                **({} if role == UserRole.ADMIN else {"role": role}),
            )

    def test_permission_matrix_for_every_role(self):
        for role, expected_results in self.expected_permissions.items():
            request = self._request_for(self.users[role])
            with self.subTest(role=role):
                actual_results = tuple(
                    permission_class().has_permission(request, view=None)
                    for permission_class in self.permission_classes
                )
                self.assertEqual(actual_results, expected_results)

    def test_permissions_reject_anonymous_users(self):
        request = self._request_for(AnonymousUser())

        for permission_class in self.permission_classes:
            with self.subTest(permission=permission_class.__name__):
                self.assertFalse(
                    permission_class().has_permission(request, view=None)
                )

    def test_permissions_reject_inactive_users(self):
        user = self.users[UserRole.ADMIN]
        user.is_active = False
        user.save(update_fields=["is_active"])
        request = self._request_for(user)

        for permission_class in self.permission_classes:
            with self.subTest(permission=permission_class.__name__):
                self.assertFalse(
                    permission_class().has_permission(request, view=None)
                )

    def test_call_centre_first_timer_capability_boundaries(self):
        self.assertIn(UserRole.CALL_CENTRE_MEMBER, FIRST_TIMER_PIPELINE_ROLES)
        self.assertIn(UserRole.CALL_CENTRE_MEMBER, FIRST_TIMER_ASSIGNMENT_ROLES)
        self.assertNotIn(UserRole.CALL_CENTRE_MEMBER, FIRST_TIMER_INTEGRATION_ROLES)
        self.assertNotIn(UserRole.CELL_LEADER, FIRST_TIMER_ASSIGNMENT_ROLES)
        self.assertNotIn(UserRole.AREA_LEADER, FIRST_TIMER_ASSIGNMENT_ROLES)

    @staticmethod
    def _request_for(user):
        return SimpleNamespace(user=user)
