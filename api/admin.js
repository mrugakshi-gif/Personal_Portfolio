import { randomBytes } from "node:crypto";
import { sql } from "../lib/db.js";

import {
    hashToken,
    verifyPassword,
    getSessionToken,
    isAuthenticated,
    isLocal,
    sameOrigin,
    rateLimit
} from "../lib/security.js";

export default async function handler(req, res) {

    res.setHeader("Cache-Control", "no-store");

    const secure = isLocal(req) ? "" : "; Secure";

    try {

        if (req.method === "POST" || req.method === "PATCH") {

            if (!sameOrigin(req)) {
                return res.status(403).json({
                    error: "Forbidden origin"
                });
            }

            if (!req.headers["content-type"]?.includes("application/json")) {
                return res.status(415).json({
                    error: "JSON required"
                });
            }
        }

        // Admin login or logout
        if (req.method === "POST") {

            const { action, password } = req.body || {};

            if (action === "login") {

                if (!await rateLimit(req, "admin-login", 5, 15)) {
                    return res.status(429).json({
                        error: "Too many login attempts"
                    });
                }

                if (!verifyPassword(password)) {
                    return res.status(401).json({
                        error: "Invalid password"
                    });
                }

                const token = randomBytes(32).toString("hex");

                await sql`
                    INSERT INTO admin_sessions (
                        token_hash, expires_at
                    )
                    VALUES (
                        ${hashToken(token)},
                        NOW() + INTERVAL '8 hours'
                    )
                `;

                res.setHeader(
                    "Set-Cookie",
                    `portfolio_admin=${token}; HttpOnly; SameSite=Strict; Path=/api/admin; Max-Age=28800${secure}`
                );

                return res.status(200).json({
                    success: true
                });
            }

            if (action === "logout") {

                const token = getSessionToken(req);

                if (token) {
                    await sql`
                        DELETE FROM admin_sessions
                        WHERE token_hash = ${hashToken(token)}
                    `;
                }

                res.setHeader(
                    "Set-Cookie",
                    `portfolio_admin=; HttpOnly; SameSite=Strict; Path=/api/admin; Max-Age=0${secure}`
                );

                return res.status(200).json({
                    success: true
                });
            }

            return res.status(400).json({
                error: "Invalid action"
            });
        }

        // Protect all enquiry management operations
        if (!await isAuthenticated(req)) {

            return res.status(401).json({
                error: "Authentication required"
            });
        }

        // Retrieve enquiries
        if (req.method === "GET") {

            const enquiries = await sql`
                SELECT * FROM freelance_enquiries
                ORDER BY created_at DESC
                LIMIT 500
            `;

            return res.status(200).json({
                enquiries
            });
        }

        // Update enquiry status
        if (req.method === "PATCH") {

            const { id, status } = req.body || {};

            const allowed = [
                "New",
                "Contacted",
                "In Progress",
                "Completed",
                "Rejected"
            ];

            if (
                !/^[1-9]\d{0,18}$/.test(String(id)) ||
                !allowed.includes(status)
            ) {
                return res.status(400).json({
                    error: "Invalid enquiry details"
                });
            }

            const rows = await sql`
                UPDATE freelance_enquiries
                SET status = ${status},
                    updated_at = NOW()
                WHERE id = ${String(id)}
                RETURNING id, status
            `;

            if (!rows.length) {
                return res.status(404).json({
                    error: "Enquiry not found"
                });
            }

            return res.status(200).json({
                success: true,
                enquiry: rows[0]
            });
        }

        return res.status(405).json({
            error: "Method not allowed"
        });

    } catch {

        console.error("Admin API request failed");

        return res.status(500).json({
            error: "Server error"
        });
    }
}