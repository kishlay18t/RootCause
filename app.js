import express from "express";
import { fileURLToPath } from "url";
import path from "path";
import authRoutes from "./routes/auth.js";
import templateRoutes from "./routes/templates.js";
import bugRoutes from "./routes/bugs.js";
import hypothesesRoutes from "./routes/hypotheses.js";
import errorHandler from "./middleware/errorHandler.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();

// Serve static frontend files from public/
app.use(express.static(path.join(__dirname, "public")));

// Parse JSON request bodies
app.use(express.json());

// API Routes
app.use("/api/auth", authRoutes);
app.use("/api/templates", templateRoutes);
app.use("/api/bugs", bugRoutes);
app.use("/api/hypotheses", hypothesesRoutes);

// Root health check endpoint
app.get("/api/health", (req, res) => {
    res.status(200).json({ status: "ok", app: "RootCause API" });
});

// Central error handler (must be registered after all routes)
app.use(errorHandler);

export default app;
