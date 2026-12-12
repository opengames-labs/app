import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Vitest runs without globals enabled, so register Testing Library DOM cleanup explicitly.
afterEach(() => {
  cleanup();
  // Sessions, accounts and installed games live in localStorage while they are mocked.
  window.localStorage.clear();
});
