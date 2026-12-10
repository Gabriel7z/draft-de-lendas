import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

async function loadApp() {
  if (import.meta.env.VITE_TRANSPORT === "server" || (import.meta.env.DEV && import.meta.env.VITE_TRANSPORT !== "p2p")) {
    const { ServerApp } = await import("./serverApp");
    return ServerApp;
  }
  const { P2pApp } = await import("./p2pApp");
  return P2pApp;
}

void loadApp().then((App) => {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
