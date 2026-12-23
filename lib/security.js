import {
    createHash,
    createHmac,
    scryptSync,
    timingSafeEqual
} from "node:crypto";

import { sql } from "./db.js";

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

    const rows = await sql`
        SELECT token_hash
        FROM admin_sessions
        WHERE token_hash = ${hashToken(token)}
        AND expires_at > NOW()
    `;

    return rows.length > 0;
}

export function isLocal(req) {

    return /^(localhost|127\.0\.0\.1)(:\d+)?$/
        .test(req.headers.host || "") &&
        process.env.VERCEL_ENV !== "production";
}

export function sameOrigin(req) {

    const protocol = isLocal(req) ? "http" : "https";

    return req.headers.origin ===
        `${protocol}://${req.headers.host}`;
}

export async function rateLimit(req, scope, maximum, minutes) {

    const ip = req.headers["x-vercel-forwarded-for"] ||
        req.socket?.remoteAddress || "unknown";

    const secret = process.env.RATE_LIMIT_SECRET;

    if (!secret) {
        throw new Error("Rate limiter not configured");
    }

    const key = createHmac("sha256", secret)
        .update(`${scope}:${ip}`)
        .digest("hex");

    const rows = await sql`
        INSERT INTO rate_limits (key, attempts, expires_at)
        VALUES (
            ${key},
            1,
            NOW() + (${minutes}::int * INTERVAL '1 minute')
        )
        ON CONFLICT (key) DO UPDATE SET

            attempts = CASE
                WHEN rate_limits.expires_at <= NOW() THEN 1
                ELSE rate_limits.attempts + 1
            END,

            expires_at = CASE
                WHEN rate_limits.expires_at <= NOW()
                THEN NOW() + (${minutes}::int * INTERVAL '1 minute')
                ELSE rate_limits.expires_at
            END

        RETURNING attempts
    `;

    return Number(rows[0].attempts) <= maximum;
}