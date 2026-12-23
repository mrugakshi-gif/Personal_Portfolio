import { getDb } from "../lib/mongo.js";
import { rateLimit } from "../lib/security.js";

const services = [
    "ai-ml",
    "rag-nlp",
    "fullstack",
    "data-analytics",
    "consulting"
];

const budgets = [
    "under-15k",
    "15k-40k",
    "40k-80k",
    "80k-plus",
    "flexible"
];

export default async function handler(req, res) {

    res.setHeader("Cache-Control", "no-store");

    // Only allow POST requests
    if (req.method !== "POST") {
        res.setHeader("Allow", "POST");
        return res.status(405).json({
            error: "Method not allowed"
        });
    }

    // Accept JSON requests only
    if (!req.headers["content-type"]?.includes("application/json")) {
        return res.status(415).json({
            error: "Content type must be application/json"
        });
    }

    let data;

    try {
        data = req.body;
    } catch {
        return res.status(400).json({
            error: "Invalid JSON"
        });
    }

    if (!data || typeof data !== "object" || Array.isArray(data)) {
        return res.status(400).json({
            error: "Invalid request body"
        });
    }

    const clean = value =>
        typeof value === "string" ? value.trim() : "";

    const name = clean(data.name);
    const email = clean(data.email).toLowerCase();
    const phone = clean(data.phone);
    const organisation = clean(data.organisation);
    const service = clean(data.service);
    const budget = clean(data.budget);
    const deadline = clean(data.deadline);
    const description = clean(data.description);

    // Server-side validation
    if (
        !name || name.length > 100 ||
        !email || email.length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        phone.length > 25 ||
        organisation.length > 150 ||
        !services.includes(service) ||
        !budgets.includes(budget) ||
        !description || description.length > 3000 ||
        data.consent !== true
    ) {
        return res.status(400).json({
            error: "Please provide valid enquiry details"
        });
    }

    if (deadline) {
        const date = new Date(deadline);

        if (
            !/^\d{4}-\d{2}-\d{2}$/.test(deadline) ||
            Number.isNaN(date.getTime()) ||
            date.toISOString().slice(0, 10) !== deadline
        ) {
            return res.status(400).json({
                error: "Invalid deadline"
            });
        }
    }

    try {
        if (!await rateLimit(req, "enquiries", 5, 10)) {
            return res.status(429).json({
                error: "Too many enquiries. Please try again later."
            });
        }

        const db = await getDb();

        const now = new Date();

        const enquiry = {
            name,
            email,
            phone: phone || null,
            organisation: organisation || null,
            service,
            budget,
            deadline: deadline || null,
            description,
            consent: true,
            status: "New",
            created_at: now,
            updated_at: now
        };

        const result = await db
            .collection("freelance_enquiries")
            .insertOne(enquiry);

        return res.status(201).json({
            success: true,
            message: "Enquiry submitted successfully",
            enquiry: {
                id: result.insertedId.toString(),
                status: enquiry.status,
                created_at: enquiry.created_at
            }
        });

    } catch {

        console.error("Failed to insert freelance enquiry");

        return res.status(500).json({
            error: "Unable to submit enquiry. Please try again."
        });

    }
}
