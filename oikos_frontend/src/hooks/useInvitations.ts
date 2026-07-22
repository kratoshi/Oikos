import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  acceptInvitation,
  createInvitation,
  listInvitations,
  resendInvitation,
  revokeInvitation,
  validateInvitation,
  type UserInvitation,
} from "../api/invitations";

export const invitationKeys = {
  all: ["user-invitations"] as const,
  validation: (token: string) => ["user-invitations", "validation", token] as const,
};

function replaceInvitation(invitations: UserInvitation[] | undefined, updated: UserInvitation) {
  if (!invitations) return [updated];
  return invitations.map((invitation) =>
    invitation.id === updated.id ? updated : invitation,
  );
}

export function useInvitations() {
  return useQuery({
    queryKey: invitationKeys.all,
    queryFn: listInvitations,
  });
}

export function useCreateInvitation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createInvitation,
    onSuccess: (invitation) => {
      queryClient.setQueryData<UserInvitation[]>(invitationKeys.all, (current) => [
        invitation,
        ...(current ?? []).filter((item) => item.id !== invitation.id),
      ]);
    },
  });
}

export function useResendInvitation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: resendInvitation,
    onSuccess: (invitation) => {
      queryClient.setQueryData<UserInvitation[]>(invitationKeys.all, (current) =>
        replaceInvitation(current, invitation),
      );
    },
  });
}

export function useRevokeInvitation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: revokeInvitation,
    onSuccess: (invitation) => {
      queryClient.setQueryData<UserInvitation[]>(invitationKeys.all, (current) =>
        replaceInvitation(current, invitation),
      );
    },
  });
}

export function useInvitationValidation(token: string) {
  return useQuery({
    queryKey: invitationKeys.validation(token),
    queryFn: () => validateInvitation(token),
    enabled: Boolean(token),
    retry: false,
  });
}

export function useAcceptInvitation() {
  return useMutation({ mutationFn: acceptInvitation });
}
