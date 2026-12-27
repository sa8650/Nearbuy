import { createRoot } from "react-dom/client";
import AppRoutes from "./routes";
import "./styles.css";
const element = document.getElementById("root");
if (!element) throw new Error("Nearbuy root element is missing");
// Public pages arrive with semantic server-rendered HTML for crawlers. Replace it with the interactive app after load.
element.replaceChildren();
createRoot(element).render(<AppRoutes />);
