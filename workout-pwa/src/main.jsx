import React from "react";
import { createRoot } from "react-dom/client";
import App from "../../ppl-workout-tracker.jsx";
import { startShell, __shell } from "./shell.js";
import { push } from "./push.js";
import { native } from "./native.js";

window.__pplShell = __shell; // backup status for Settings; debugging / test hook
window.__pplNative = native; // the iPhone app, or null
window.__pplPush = native ? null : push; // rest-timer alerts; the iPhone app does its own

startShell(() => {
  const rootEl = document.getElementById("root");
  rootEl.textContent = "";
  createRoot(rootEl).render(<App />);
});
