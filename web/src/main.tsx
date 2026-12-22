import "@fontsource-variable/anek-devanagari"
import "maplibre-gl/dist/maplibre-gl.css"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import App from "./App"
import "./index.css"
import { applyPalette } from "./map/style"
import "./print.css"

const root = document.getElementById("root")
if (!root) throw new Error("index.html has no element with the id root.")
applyPalette(document.documentElement)
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
