import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";

import enquiriesHandler from "./api/enquiries.js";
import adminHandler from "./api/admin.js";
import { getDb, closeMongo } from "./lib/mongo.js";

const app = express();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = process.env.PORT || 3000;
const isRender = process.env.RENDER === "true";

// Disable Express identification header
app.disable("x-powered-by");

// Set the production origin from Render
if (!process.env.APP_ORIGIN && isRender) {
    process.env.APP_ORIGIN = process.env.RENDER_EXTERNAL_URL;
}

// Validate required environment variables
for (const key of [
    "MONGODB_URI",
    "ADMIN_PASSWORD_HASH",
    "RATE_LIMIT_SECRET"
]) {
    if (!process.env[key]) {
        throw new Error(`${key} is not configured`);
    }
}

if (isRender && !process.env.APP_ORIGIN) {
    throw new Error("APP_ORIGIN is not configured");
}

// Proxy configuration remains conservative
app.set("trust proxy", false);

// Basic security headers
app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
        "Referrer-Policy",
        "strict-origin-when-cross-origin"
    );

    next();
});

// Parse JSON requests
app.use("/api", express.json({
    limit: "16kb"
}));

// Freelance enquiry API
app.all("/api/enquiries", enquiriesHandler);

// Admin management API
app.all("/api/admin", adminHandler);

// Unknown API routes
app.use("/api", (req, res) => {
    res.status(404).json({
        error: "API endpoint not found"
    });
});

// Health check
app.get("/health", async (req, res) => {

    res.setHeader("Cache-Control", "no-store");

    try {

        const db = await getDb();
        await db.command({ ping: 1 });

        res.json({
            status: "healthy",
            database: "MongoDB",
            connection: "active"
        });

    } catch {

        res.status(503).json({
            status: "unhealthy",
            connection: "unavailable"
        });
    }
});

// Serve only built frontend files
app.use(express.static(
    path.join(__dirname, "dist"),
    {
        dotfiles: "deny"
    }
));

// Error handling
app.use((err, req, res, next) => {

    if (res.headersSent) {
        return next(err);
    }

    if (err.type === "entity.too.large") {
        return res.status(413).json({
            error: "Request body too large"
        });
    }

    if (err.type === "entity.parse.failed") {
        return res.status(400).json({
            error: "Invalid JSON"
        });
    }

    console.error("Server request failed");

    res.status(500).json({
        error: "Internal server error"
    });
});

// Start server
const server = app.listen(
    PORT,
    isRender ? "0.0.0.0" : "127.0.0.1",
    () => {
        console.log(`Server running on port ${PORT}`);
    }
);

// Graceful shutdown
function shutdown() {
    server.close(async () => {
        try {
            await closeMongo();
        } finally {
            process.exit(0);
        }
    });
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

