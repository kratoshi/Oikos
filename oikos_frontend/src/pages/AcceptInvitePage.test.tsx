import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PropsWithChildren } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { acceptInvitation, validateInvitation } from "../api/invitations";
import { LoginPage } from "./LoginPage";
import { AcceptInvitePage } from "./AcceptInvitePage";

const mockedLogin = vi.hoisted(() => vi.fn());

vi.mock("../auth/AuthContext", () => ({
  useAuth: () => ({ login: mockedLogin }),
}));
vi.mock("../api/invitations", async (importOriginal) => {
  const original = await importOriginal<typeof import("../api/invitations")>();
  return {
    ...original,
    validateInvitation: vi.fn(),
    acceptInvitation: vi.fn(),
  };
});

const mockedValidate = vi.mocked(validateInvitation);
const mockedAccept = vi.mocked(acceptInvitation);

function renderPage(path = "/accept-invite?token=valid-token") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  function Wrapper({ children }: PropsWithChildren) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  }
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/accept-invite" element={<AcceptInvitePage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/dashboard" element={<h1>Dashboard</h1>} />
      </Routes>
    </MemoryRouter>,
    { wrapper: Wrapper },
  );
}

function validInvitation() {
  return {
    valid: true as const,
    status: "pending" as const,
    email: "invitee@example.org",
    role: "cell_leader" as const,
    expires_at: "2026-07-29T10:00:00Z",
  };
}

function axiosFailure(status: number, data: Record<string, unknown>) {
  return { isAxiosError: true, response: { status, data } };
}

async function completeForm(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("First name"), "Ada");
  await user.type(screen.getByLabelText("Last name"), "Leader");
  await user.type(screen.getByLabelText("Username"), "ada-leader");
  await user.type(screen.getByLabelText("Password"), "ValidPass123!");
  await user.type(screen.getByLabelText("Confirm password"), "ValidPass123!");
}

describe("AcceptInvitePage", () => {
  beforeEach(() => {
    mockedValidate.mockReset();
    mockedAccept.mockReset();
    mockedLogin.mockReset();
    mockedValidate.mockResolvedValue(validInvitation());
  });

  it("shows a safe invalid state when the token is missing", () => {
    renderPage("/accept-invite");

    expect(
      screen.getByRole("heading", { name: "This invitation link is invalid" }),
    ).toBeInTheDocument();
    expect(mockedValidate).not.toHaveBeenCalled();
  });

  it("shows invitation validation loading and network-error states", async () => {
    mockedValidate.mockReturnValue(new Promise(() => undefined));
    const firstRender = renderPage();
    expect(screen.getByRole("status")).toHaveTextContent("Checking your invitation…");
    firstRender.unmount();

    mockedValidate.mockRejectedValue(new Error("Network Error"));
    renderPage();
    expect(
      await screen.findByRole("heading", { name: "We couldn’t check this invitation" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it.each([
    ["invalid", "This invitation link is invalid"],
    ["expired", "This invitation has expired"],
    ["revoked", "This invitation was revoked"],
    ["accepted", "This invitation has already been used"],
  ] as const)("renders the %s token state safely", async (status, heading) => {
    mockedValidate.mockResolvedValue({ valid: false, status });
    renderPage();

    expect(await screen.findByRole("heading", { name: heading })).toBeInTheDocument();
    expect(screen.queryByText("invitee@example.org")).toBeNull();
  });

  it("shows fixed email and role while collecting the invitee profile", async () => {
    renderPage();

    expect(await screen.findByDisplayValue("invitee@example.org")).toHaveAttribute(
      "readonly",
    );
    expect(screen.getByDisplayValue("Cell Leader")).toHaveAttribute("readonly");
    expect(screen.getByRole("button", { name: "Complete profile" })).toBeInTheDocument();
  });

  it("validates matching passwords before calling the API", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByDisplayValue("invitee@example.org");

    await user.type(screen.getByLabelText("First name"), "Ada");
    await user.type(screen.getByLabelText("Last name"), "Leader");
    await user.type(screen.getByLabelText("Username"), "ada-leader");
    await user.type(screen.getByLabelText("Password"), "ValidPass123!");
    await user.type(screen.getByLabelText("Confirm password"), "Different123!");
    await user.click(screen.getByRole("button", { name: "Complete profile" }));

    expect(screen.getByText("The passwords do not match.")).toBeInTheDocument();
    expect(mockedAccept).not.toHaveBeenCalled();
  });

  it("completes an account and hands the accepted username to login", async () => {
    const user = userEvent.setup();
    mockedAccept.mockResolvedValue({ detail: "Invitation accepted. You can now log in." });
    renderPage();
    await screen.findByDisplayValue("invitee@example.org");
    await completeForm(user);

    await user.click(screen.getByRole("button", { name: "Complete profile" }));
    expect(await screen.findByRole("heading", { name: "Welcome to Oikos" })).toBeInTheDocument();
    expect(mockedAccept.mock.calls[0][0]).toEqual({
      token: "valid-token",
      first_name: "Ada",
      last_name: "Leader",
      username: "ada-leader",
      password: "ValidPass123!",
      password_confirm: "ValidPass123!",
    });

    await user.click(screen.getByRole("link", { name: "Sign in to Oikos" }));
    expect(screen.getByLabelText("Username")).toHaveValue("ada-leader");
  });

  it("shows server-side username and password validation", async () => {
    const user = userEvent.setup();
    mockedAccept.mockRejectedValue(
      axiosFailure(400, {
        username: ["This username is already in use."],
        password: ["This password is too common."],
      }),
    );
    renderPage();
    await screen.findByDisplayValue("invitee@example.org");
    await completeForm(user);
    await user.click(screen.getByRole("button", { name: "Complete profile" }));

    expect(await screen.findByText("This username is already in use.")).toBeInTheDocument();
    expect(screen.getByText("This password is too common.")).toBeInTheDocument();
  });

  it("moves to a safe terminal state if the invite changes during submission", async () => {
    const user = userEvent.setup();
    mockedAccept.mockRejectedValue(
      axiosFailure(400, { detail: "Invitation is revoked.", status: "revoked" }),
    );
    renderPage();
    await screen.findByDisplayValue("invitee@example.org");
    await completeForm(user);
    await user.click(screen.getByRole("button", { name: "Complete profile" }));

    expect(
      await screen.findByRole("heading", { name: "This invitation was revoked" }),
    ).toBeInTheDocument();
  });
});
