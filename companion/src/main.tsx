import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { Mini } from "./Mini";
import "./style.css";

const view = new URLSearchParams(location.search).get("view");
createRoot(document.getElementById("root")!).render(<StrictMode>{view === "mini" ? <Mini/> : <App view={view === "panel" ? "panel" : "main"}/>}</StrictMode>);
