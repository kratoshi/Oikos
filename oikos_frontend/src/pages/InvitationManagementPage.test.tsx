import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PropsWithChildren } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  createInvitation,
  listInvitations,
  resendInvitation,
  revokeInvitation,
  type UserInvitation,
} from "../api/invitations";
import { InvitationManagementPage } from "./InvitationManagementPage";

const mockedUseAuth = vi.hoisted(() => vi.fn());

vi.mock("../auth/AuthContext", () => ({ useAuth: mockedUseAuth }));
vi.mock("../api/invitations", async (importOriginal) => {
  const original = await importOriginal<typeof import("../api/invitations")>();
  return {
    ...original,
    listInvitations: vi.fn(),
    createInvitation: vi.fn(),
    resendInvitation: vi.fn(),
    revokeInvitation: vi.fn(),
  };
});

const mockedList = vi.mocked(listInvitations);
const mockedCreate = vi.mocked(createInvitation);
const mockedResend = vi.mocked(resendInvitation);
const mockedRevoke = vi.mocked(revokeInvitation);

const pendingInvitation: UserInvitation = {
  id: 7,
  email: "leader@example.org",
  role: "cell_leader",
  invited_by: { id: 1, username: "admin" },
  status: "pending",
  created_at: "2026-07-20T10:00:00Z",
  expires_at: "2026-07-27T10:00:00Z",
  accepted_at: null,
};

function wrapper({ children }: PropsWithChildren) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

function renderPage() {
  return render(<InvitationManagementPage />, { wrapper });
}

function axiosFailure(status: number, data: Record<string, unknown>) {
  return { isAxiosError: true, response: { status, data } };
}

describe("InvitationManagementPage", () => {
  beforeEach(() => {
    mockedUseAuth.mockReturnValue({
      user: {
        id: 1,
        username: "admin",
        email: "admin@example.org",
        first_name: "Ada",
        last_name: "Admin",
        role: "admin",
      },
    });
    mockedList.mockReset();
    mockedCreate.mockReset();
    mockedResend.mockReset();
    mockedRevoke.mockReset();
    mockedList.mockResolvedValue([pendingInvitation]);
  });

  it("offers every non-Admin role to an Admin", async () => {
    renderPage();
    await screen.findByText("leader@example.org");

    const roleSelect = screen.getByLabelText("Oikos role");
    expect(within(roleSelect).getAllByRole("option").map((option) => option.textContent)).toEqual([
      "Coordinator",
      "Membership Lead",
      "Call Centre Member",
      "Area Leader",
      "Cell Leader",
    ]);
    expect(within(roleSelect).queryByRole("option", { name: "Admin" })).toBeNull();
  });

  it("shows loading and list-error states safely", async () => {
    mockedList.mockReturnValue(new Promise(() => undefined));
    const firstRender = renderPage();
    expect(screen.getByRole("status")).toHaveTextContent("Loading invitations…");
    firstRender.unmount();

    mockedList.mockRejectedValue(new Error("Network Error"));
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Invitations could not be loaded.",
    );
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("limits a Coordinator to Area Leader and Cell Leader invitations", async () => {
    mockedUseAuth.mockReturnValue({
      user: {
        id: 2,
        username: "coordinator",
        email: "coordinator@example.org",
        first_name: "Cora",
        last_name: "Coordinator",
        role: "coordinator",
      },
    });
    renderPage();
    await screen.findByText("leader@example.org");

    expect(
      within(screen.getByLabelText("Oikos role"))
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Area Leader", "Cell Leader"]);
  });

  it("limits a Membership Lead to Call Centre Member invitations", async () => {
    mockedUseAuth.mockReturnValue({
      user: {
        id: 3,
        username: "membership-lead",
        email: "membership-lead@example.org",
        first_name: "Mina",
        last_name: "Lead",
        role: "membership_lead",
      },
    });
    renderPage();
    await screen.findByText("leader@example.org");

    expect(
      within(screen.getByLabelText("Oikos role"))
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["Call Centre Member"]);
  });

  it("sends an invitation and adds it to the pending list immediately", async () => {
    const user = userEvent.setup();
    const created = { ...pendingInvitation, id: 8, email: "new@example.org" };
    mockedCreate.mockResolvedValue(created);
    renderPage();
    await screen.findByText("leader@example.org");

    await user.type(screen.getByLabelText("Email address"), "new@example.org");
    await user.selectOptions(screen.getByLabelText("Oikos role"), "cell_leader");
    await user.click(screen.getByRole("button", { name: "Send invitation" }));

    expect(mockedCreate.mock.calls[0][0]).toEqual({
      email: "new@example.org",
      role: "cell_leader",
    });
    expect(await screen.findByText("Invitation sent to new@example.org.")).toBeInTheDocument();
    expect(screen.getByText("new@example.org")).toBeInTheDocument();
  });

  it.each([
    [
      { email: ["A pending invitation already exists."] },
      "A pending invitation already exists.",
    ],
    [
      { detail: "The invitation email could not be sent. No invitation was created." },
      "The invitation email could not be sent. No invitation was created.",
    ],
  ])("shows duplicate and delivery errors from invitation creation", async (payload, message) => {
    const user = userEvent.setup();
    mockedCreate.mockRejectedValue(axiosFailure(400, payload));
    renderPage();
    await screen.findByText("leader@example.org");

    await user.type(screen.getByLabelText("Email address"), "duplicate@example.org");
    await user.click(screen.getByRole("button", { name: "Send invitation" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
  });

  it("resends and revokes pending invitations with explicit feedback", async () => {
    const user = userEvent.setup();
    mockedResend.mockResolvedValue({
      ...pendingInvitation,
      expires_at: "2026-08-03T10:00:00Z",
    });
    mockedRevoke.mockResolvedValue({ ...pendingInvitation, status: "revoked" });
    renderPage();
    await screen.findByText("leader@example.org");

    await user.click(screen.getByRole("button", { name: "Resend" }));
    expect(await screen.findByText(/A new invitation was sent/)).toBeInTheDocument();
    expect(mockedResend.mock.calls[0][0]).toBe(7);

    await user.click(screen.getByRole("button", { name: "Revoke" }));
    await user.click(screen.getByRole("button", { name: "Confirm revoke" }));
    expect(await screen.findByText(/was revoked/)).toBeInTheDocument();
    expect(mockedRevoke.mock.calls[0][0]).toBe(7);
    expect(screen.getByText("No pending invitations")).toBeInTheDocument();
  });

  it("shows an email-delivery error when resend fails", async () => {
    const user = userEvent.setup();
    mockedResend.mockRejectedValue(
      axiosFailure(503, {
        detail:
          "The invitation email could not be sent. The existing invitation was not changed.",
      }),
    );
    renderPage();
    await screen.findByText("leader@example.org");

    await user.click(screen.getByRole("button", { name: "Resend" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The invitation email could not be sent. The existing invitation was not changed.",
    );
  });

  it("shows accepted invitation history through the status filter", async () => {
    const user = userEvent.setup();
    mockedList.mockResolvedValue([
      {
        ...pendingInvitation,
        status: "accepted",
        accepted_at: "2026-07-21T10:00:00Z",
      },
    ]);
    renderPage();
    await screen.findByText("No pending invitations");

    await user.selectOptions(screen.getByLabelText("Invitation status"), "accepted");
    expect(await screen.findByText("leader@example.org")).toBeInTheDocument();
    expect(screen.getByText("accepted", { selector: "span" })).toBeInTheDocument();
  });
});
