import { randomBytes } from "node:crypto";
import { getDb } from "../lib/mongo.js";
import { ObjectId } from "mongodb";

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

        // Validate origin and content type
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

            // Admin login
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

                // Create MongoDB admin session
                const db = await getDb();

                await db.collection("admin_sessions").insertOne({
                    token_hash: hashToken(token),
                    expires_at: new Date(
                        Date.now() + 8 * 60 * 60 * 1000
                    )
                });

                // Set secure session cookie
                res.setHeader(
                    "Set-Cookie",
                    `portfolio_admin=${token}; HttpOnly; SameSite=Strict; Path=/api/admin; Max-Age=28800${secure}`
                );

                return res.status(200).json({
                    success: true
                });
            }

            // Admin logout
            if (action === "logout") {

                const token = getSessionToken(req);

                if (token) {

                    const db = await getDb();

                    await db.collection("admin_sessions").deleteOne({
                        token_hash: hashToken(token)
                    });
                }

                // Remove session cookie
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

        // Retrieve enquiries from MongoDB
        if (req.method === "GET") {

            const db = await getDb();

            const documents = await db
                .collection("freelance_enquiries")
                .find({})
                .sort({ created_at: -1 })
                .limit(500)
                .toArray();

            // Preserve existing frontend response format
            const enquiries = documents.map(
                ({ _id, ...data }) => ({
                    ...data,
                    id: _id.toString()
                })
            );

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

            // Validate MongoDB ObjectId and status
            if (
                typeof id !== "string" ||
                !/^[a-fA-F0-9]{24}$/.test(id) ||
                !allowed.includes(status)
            ) {
                return res.status(400).json({
                    error: "Invalid enquiry details"
                });
            }

            const db = await getDb();

            // Update the MongoDB document
            const enquiry = await db
                .collection("freelance_enquiries")
                .findOneAndUpdate(
                    {
                        _id: new ObjectId(id)
                    },
                    {
                        $set: {
                            status,
                            updated_at: new Date()
                        }
                    },
                    {
                        returnDocument: "after",
                        includeResultMetadata: false
                    }
                );

            if (!enquiry) {

                return res.status(404).json({
                    error: "Enquiry not found"
                });
            }

            return res.status(200).json({
                success: true,
                enquiry: {
                    id: enquiry._id.toString(),
                    status: enquiry.status
                }
            });
        }

        // Reject unsupported HTTP methods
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