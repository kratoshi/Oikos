import { describe, expect, it } from "vitest";

import { apiErrorMessage, apiErrorStatus, apiFieldErrors } from "./errors";

function axiosFailure(data: Record<string, unknown>) {
  return { isAxiosError: true, response: { status: 400, data } };
}

describe("API error helpers", () => {
  it("extracts DRF detail, field errors, and invitation state", () => {
    const error = axiosFailure({
      detail: "Invitation is revoked.",
      status: "revoked",
      username: ["This username is already in use."],
    });

    expect(apiErrorMessage(error, "Fallback")).toBe("Invitation is revoked.");
    expect(apiFieldErrors(error)).toMatchObject({
      detail: "Invitation is revoked.",
      username: "This username is already in use.",
    });
    expect(apiErrorStatus(error)).toBe("revoked");
  });

  it("uses a safe fallback for network and unknown failures", () => {
    expect(apiErrorMessage(new Error("socket details"), "Please try again.")).toBe(
      "Please try again.",
    );
    expect(apiFieldErrors(new Error("socket details"))).toEqual({});
    expect(apiErrorStatus(new Error("socket details"))).toBeNull();
  });
});
