import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { PropsWithChildren } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createFirstTimer } from "../api/firstTimers";
import { FirstTimerIntakePage } from "./FirstTimerIntakePage";

vi.mock("../api/firstTimers", async (importOriginal) => {
  const original = await importOriginal<typeof import("../api/firstTimers")>();
  return {
    ...original,
    createFirstTimer: vi.fn(),
  };
});

const mockedCreateFirstTimer = vi.mocked(createFirstTimer);
const successResponse = {
  message: "First-timer details submitted successfully.",
  reference: "a6f81731-2288-4e4b-8ab4-ab68bcd9c347",
};

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  function Wrapper({ children }: PropsWithChildren) {
    return (
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/first-timer-intake"]}>
          <Routes>
            <Route path="/first-timer-intake" element={children} />
            <Route path="/login" element={<h1>Member login</h1>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );
  }
  return render(<FirstTimerIntakePage />, { wrapper: Wrapper });
}

async function enterRequiredFields(
  user: ReturnType<typeof userEvent.setup>,
  name = "Ada Visitor",
  phone = "08012345678",
) {
  await user.type(screen.getByLabelText(/Full name/), name);
  await user.type(screen.getByLabelText(/Phone number/), phone);
}

function axiosFailure(status: number, data: Record<string, unknown>) {
  return { isAxiosError: true, response: { status, data } };
}

describe("FirstTimerIntakePage", () => {
  beforeEach(() => {
    mockedCreateFirstTimer.mockReset();
    mockedCreateFirstTimer.mockResolvedValue(successResponse);
  });

  it("renders the complete public intake form without requiring login", () => {
    renderPage();

    expect(
      screen.getByRole("heading", { name: "First-timer registration" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Full name/)).toBeRequired();
    expect(screen.getByLabelText(/Phone number/)).toBeRequired();
    expect(screen.getByLabelText(/Phone number/)).toHaveAttribute("type", "tel");
    expect(screen.getByLabelText(/Email address/)).toHaveAttribute("type", "email");
    expect(screen.getByLabelText(/Service date/)).toHaveAttribute("type", "date");
    expect(screen.getByLabelText(/Address/)).toBeInTheDocument();
    expect(screen.getByLabelText(/How did they hear/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Invited by/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Member login" })).toHaveAttribute(
      "href",
      "/login",
    );
  });

  it("blocks empty and whitespace-only required fields before the API call", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText(/Full name/), "   ");
    await user.type(screen.getByLabelText(/Phone number/), "   ");
    await user.click(screen.getByRole("button", { name: "Register first-timer" }));

    expect(screen.getByText("Enter the first-timer’s name.")).toBeInTheDocument();
    expect(screen.getByText("Enter a phone number.")).toBeInTheDocument();
    expect(mockedCreateFirstTimer).not.toHaveBeenCalled();
  });

  it("trims and submits only approved intake fields", async () => {
    const user = userEvent.setup();
    renderPage();
    const serviceDate = (screen.getByLabelText(/Service date/) as HTMLInputElement)
      .value;

    await enterRequiredFields(user, "  Ada Visitor  ", "  08012345678  ");
    await user.type(screen.getByLabelText(/Email address/), " ada@example.org ");
    await user.type(screen.getByLabelText(/Address/), " 1 Oikos Way ");
    await user.type(screen.getByLabelText(/How did they hear/), " A friend ");
    await user.type(screen.getByLabelText(/Invited by/), " Grace ");
    await user.click(screen.getByRole("button", { name: "Register first-timer" }));

    await waitFor(() => expect(mockedCreateFirstTimer).toHaveBeenCalledOnce());
    expect(mockedCreateFirstTimer).toHaveBeenCalledWith({
      name: "Ada Visitor",
      phone: "08012345678",
      email: "ada@example.org",
      address: "1 Oikos Way",
      service_date: serviceDate,
      how_heard: "A friend",
      invited_by: "Grace",
    });
  });

  it("disables submission while the request is in progress", async () => {
    const user = userEvent.setup();
    let resolveRequest: ((value: typeof successResponse) => void) | undefined;
    mockedCreateFirstTimer.mockReturnValue(
      new Promise((resolve) => {
        resolveRequest = resolve;
      }),
    );
    renderPage();
    await enterRequiredFields(user);

    await user.click(screen.getByRole("button", { name: "Register first-timer" }));

    expect(
      screen.getByRole("button", { name: "Submitting details…" }),
    ).toBeDisabled();
    resolveRequest?.(successResponse);
    expect(
      await screen.findByRole("heading", { name: "First-timer registered" }),
    ).toBeInTheDocument();
  });

  it("shows a generic success state and clears all submitted details", async () => {
    const user = userEvent.setup();
    renderPage();
    await enterRequiredFields(user);
    await user.type(screen.getByLabelText(/Email address/), "ada@example.org");

    await user.click(screen.getByRole("button", { name: "Register first-timer" }));

    expect(
      await screen.findByRole("heading", { name: "First-timer registered" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "The follow-up team can now continue",
    );
    expect(screen.queryByText("Ada Visitor")).not.toBeInTheDocument();
    expect(screen.queryByText("08012345678")).not.toBeInTheDocument();
    expect(screen.queryByText(successResponse.reference)).not.toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Register another first-timer" }),
    );
    expect(screen.getByLabelText(/Full name/)).toHaveValue("");
    expect(screen.getByLabelText(/Phone number/)).toHaveValue("");
    expect(screen.getByLabelText(/Email address/)).toHaveValue("");
  });

  it("allows another submission with the same phone without duplicate disclosure", async () => {
    const user = userEvent.setup();
    renderPage();
    await enterRequiredFields(user, "Ada Visitor", "08012345678");
    await user.click(screen.getByRole("button", { name: "Register first-timer" }));
    await screen.findByRole("heading", { name: "First-timer registered" });

    await user.click(
      screen.getByRole("button", { name: "Register another first-timer" }),
    );
    await enterRequiredFields(user, "Bea Visitor", "08012345678");
    await user.click(screen.getByRole("button", { name: "Register first-timer" }));

    await waitFor(() => expect(mockedCreateFirstTimer).toHaveBeenCalledTimes(2));
    expect(mockedCreateFirstTimer.mock.calls[1][0].phone).toBe("08012345678");
    expect(
      await screen.findByRole("heading", { name: "First-timer registered" }),
    ).toBeInTheDocument();
  });

  it("maps backend validation errors to their fields", async () => {
    const user = userEvent.setup();
    mockedCreateFirstTimer.mockRejectedValue(
      axiosFailure(400, {
        email: ["Enter a valid email address."],
        service_date: ["Date has wrong format."],
      }),
    );
    renderPage();
    await enterRequiredFields(user);
    await user.type(screen.getByLabelText(/Email address/), "invalid");

    await user.click(screen.getByRole("button", { name: "Register first-timer" }));

    expect(
      await screen.findByText("Enter a valid email address."),
    ).toBeInTheDocument();
    expect(screen.getByText("Date has wrong format.")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "First-timer registered" })).toBeNull();
  });

  it("shows a safe network error and preserves entered information", async () => {
    const user = userEvent.setup();
    mockedCreateFirstTimer.mockRejectedValue(new Error("Network unavailable"));
    renderPage();
    await enterRequiredFields(user);

    await user.click(screen.getByRole("button", { name: "Register first-timer" }));

    expect(
      await screen.findByRole("alert"),
    ).toHaveTextContent("We couldn’t submit these details");
    expect(screen.getByLabelText(/Full name/)).toHaveValue("Ada Visitor");
    expect(screen.getByLabelText(/Phone number/)).toHaveValue("08012345678");
  });
});
