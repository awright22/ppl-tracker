import React from "react";
import { createRoot } from "react-dom/client";
import App from "../../ppl-workout-tracker.jsx";
import { startShell, __shell } from "./shell.js";
import { push } from "./push.js";

window.__pplShell = __shell; // backup status for Settings; debugging / test hook
window.__pplPush = push; // rest-timer alerts

startShell(() => {
  const rootEl = document.getElementById("root");
  rootEl.textContent = "";
  createRoot(rootEl).render(<App />);
});
