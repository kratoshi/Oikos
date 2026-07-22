import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { AppFrame } from "./AppFrame";

const mockedLogout = vi.hoisted(() => vi.fn());

vi.mock("../auth/AuthContext", () => ({
  useAuth: () => ({ logout: mockedLogout }),
}));

describe("AppFrame", () => {
  it("logs out and sends the user to login", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route element={<AppFrame />}>
            <Route path="/dashboard" element={<h1>Dashboard</h1>} />
          </Route>
          <Route path="/login" element={<h1>Login destination</h1>} />
        </Routes>
      </MemoryRouter>,
    );

    await user.click(screen.getByRole("button", { name: "Log out" }));

    expect(mockedLogout).toHaveBeenCalledOnce();
    expect(
      screen.getByRole("heading", { name: "Login destination" }),
    ).toBeInTheDocument();
  });
});
