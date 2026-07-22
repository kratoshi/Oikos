import { AxiosError } from "axios";
import { describe, expect, it } from "vitest";

import { getLoginErrorMessage } from "./auth";

function axiosResponseError(status: number) {
  return new AxiosError(
    "Request failed",
    "ERR_BAD_REQUEST",
    undefined,
    undefined,
    {
      data: {},
      status,
      statusText: "Request failed",
      headers: {},
      config: { headers: {} } as never,
    },
  );
}

describe("getLoginErrorMessage", () => {
  it.each([400, 401])("maps a %s response to an invalid-credentials message", (status) => {
    expect(getLoginErrorMessage(axiosResponseError(status))).toBe(
      "The username or password is incorrect.",
    );
  });

  it.each([new Error("Network Error"), axiosResponseError(500)])(
    "uses the connectivity message for non-credential failures",
    (error) => {
      expect(getLoginErrorMessage(error)).toBe(
        "Oikos could not be reached. Please try again.",
      );
    },
  );
});
