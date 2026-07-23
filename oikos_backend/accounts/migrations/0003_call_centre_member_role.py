from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("accounts", "0002_userinvitation"),
    ]

    operations = [
        migrations.RemoveConstraint(
            model_name="user",
            name="accounts_user_role_valid",
        ),
        migrations.RemoveConstraint(
            model_name="userinvitation",
            name="accounts_invitation_role_valid",
        ),
        migrations.AlterField(
            model_name="user",
            name="role",
            field=models.CharField(
                choices=[
                    ("admin", "Admin"),
                    ("coordinator", "Coordinator"),
                    ("membership_lead", "Membership Lead"),
                    ("call_centre_member", "Call Centre Member"),
                    ("area_leader", "Area Leader"),
                    ("cell_leader", "Cell Leader"),
                ],
                max_length=32,
            ),
        ),
        migrations.AlterField(
            model_name="userinvitation",
            name="role",
            field=models.CharField(
                choices=[
                    ("coordinator", "Coordinator"),
                    ("membership_lead", "Membership Lead"),
                    ("call_centre_member", "Call Centre Member"),
                    ("area_leader", "Area Leader"),
                    ("cell_leader", "Cell Leader"),
                ],
                max_length=32,
            ),
        ),
        migrations.AddConstraint(
            model_name="user",
            constraint=models.CheckConstraint(
                condition=models.Q(
                    role__in=[
                        "admin",
                        "coordinator",
                        "membership_lead",
                        "call_centre_member",
                        "area_leader",
                        "cell_leader",
                    ]
                ),
                name="accounts_user_role_valid",
            ),
        ),
        migrations.AddConstraint(
            model_name="userinvitation",
            constraint=models.CheckConstraint(
                condition=models.Q(
                    role__in=[
                        "coordinator",
                        "membership_lead",
                        "call_centre_member",
                        "area_leader",
                        "cell_leader",
                    ]
                ),
                name="accounts_invitation_role_valid",
            ),
        ),
    ]
