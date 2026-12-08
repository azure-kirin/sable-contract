import { ConfirmProvider, MaterialProvider, ToastProvider, Tooltip } from "@sable/ui";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { App } from "./App";

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no #root");

createRoot(root).render(
  <StrictMode>
    <MaterialProvider>
      <Tooltip.Provider>
        <ToastProvider>
          <ConfirmProvider>
            <App />
          </ConfirmProvider>
        </ToastProvider>
      </Tooltip.Provider>
    </MaterialProvider>
  </StrictMode>,
);
