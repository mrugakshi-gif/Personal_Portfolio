import {
    createHash,
    createHmac,
    scryptSync,
    timingSafeEqual
} from "node:crypto";

import { getDb } from "./mongo.js";

export function hashToken(token) {
    return createHash("sha256")
        .update(token)
        .digest("hex");
}

export function verifyPassword(password) {

    if (typeof password !== "string" || password.length > 256) {
        return false;
    }

    const stored = process.env.ADMIN_PASSWORD_HASH;

    if (!stored) {
        throw new Error("Admin credentials not configured");
    }

    const [salt, hash] = stored.split(":");

    const candidate = scryptSync(password, salt, 64, {
        N: 32768,
        r: 8,
        p: 3,
        maxmem: 64 * 1024 * 1024
    });

    const expected = Buffer.from(hash, "hex");

    return candidate.length === expected.length &&
        timingSafeEqual(candidate, expected);
}

export function getSessionToken(req) {

    const cookie = req.headers.cookie || "";

    return cookie.match(
        /(?:^|;\s*)portfolio_admin=([a-f0-9]{64})(?:;|$)/
    )?.[1] || null;
}

export async function isAuthenticated(req) {
    const token = getSessionToken(req);

    if (!token) return false;

    const db = await getDb();

    const session = await db
        .collection("admin_sessions")
        .findOne({
            token_hash: hashToken(token),
            expires_at: { $gt: new Date() }
        });

    return Boolean(session);
}

export function isLocal(req) {
    return /^(localhost|127\.0\.0\.1)(:\d+)?$/
        .test(req.headers.host || "") &&
        process.env.NODE_ENV !== "production";
}

export function sameOrigin(req) {
    const configuredOrigin = process.env.APP_ORIGIN;

    if (configuredOrigin) {
        return req.headers.origin === configuredOrigin;
    }

    return isLocal(req) &&
        req.headers.origin === `http://${req.headers.host}`;
}

export async function rateLimit(req, scope, maximum, minutes) {
    const ip = req.ip ||
        req.socket?.remoteAddress ||
        "unknown";

    const secret = process.env.RATE_LIMIT_SECRET;

    if (!secret) {
        throw new Error("Rate limiter not configured");
    }

    const key = createHmac("sha256", secret)
        .update(`${scope}:${ip}`)
        .digest("hex");

    const db = await getDb();
    const collection = db.collection("rate_limits");

    const expired = {
        $lte: [
            { $ifNull: ["$expires_at", new Date(0)] },
            "$$NOW"
        ]
    };

    const pipeline = [
        {
            $set: {
                attempts: {
                    $cond: [
                        expired,
                        1,
                        { $add: ["$attempts", 1] }
                    ]
                },
                expires_at: {
                    $cond: [
                        expired,
                        {
                            $dateAdd: {
                                startDate: "$$NOW",
                                unit: "minute",
                                amount: minutes
                            }
                        },
                        "$expires_at"
                    ]
                }
            }
        }
    ];

    for (let attempt = 0; attempt < 3; attempt++) {
        try {
            const result = await collection.findOneAndUpdate(
                { _id: key },
                pipeline,
                {
                    upsert: true,
                    returnDocument: "after",
                    includeResultMetadata: false
                }
            );

            return Number(result.attempts) <= maximum;

        } catch (error) {
            if (error.code !== 11000 || attempt === 2) {
                throw error;
            }
        }
    }
}