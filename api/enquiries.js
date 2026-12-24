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

// Get today's date in Indian Standard Time
function todayIST() {
    const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kolkata",
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).formatToParts(new Date());

    const get = type =>
        parts.find(part => part.type === type).value;

    return `${get("year")}-${get("month")}-${get("day")}`;
}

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

    if (
        !data ||
        typeof data !== "object" ||
        Array.isArray(data)
    ) {
        return res.status(400).json({
            error: "Invalid request body"
        });
    }

    // Reject invalid optional field types
    const optionalFields = [
        "phone",
        "organisation",
        "deadline",
        "service_details"
    ];

    if (optionalFields.some(key =>
        data[key] !== undefined &&
        data[key] !== null &&
        typeof data[key] !== "string"
    )) {
        return res.status(400).json({
            error: "Invalid enquiry field type"
        });
    }

    // Clean and extract form data
    const clean = value =>
        typeof value === "string" ? value.trim() : "";

    const name = clean(data.name);
    const email = clean(data.email).toLowerCase();
    const phone = clean(data.phone);
    const organisation = clean(data.organisation);
    const service = clean(data.service);
    const serviceDetails = clean(data.service_details);
    const budget = clean(data.budget);
    const budgetDetails = clean(data.budget_details);
    const deadline = clean(data.deadline);
    const description = clean(data.description);

    if (budget === "flexible") {
        const amount = Number(budgetDetails);
        if (
            !/^\d+$/.test(budgetDetails) ||
            !Number.isInteger(amount) ||
            amount < 1000 ||
            amount > 1000000
        ) {
            return res.status(400).json({
                error: "Please enter a whole INR amount between 1000 and 1000000"
            });
        }
    }

    // Validate phone number if provided
    if (
        data.phone !== undefined &&
        data.phone !== null &&
        data.phone !== "" &&
        !/^[0-9]{10}$/.test(data.phone)
    ) {
        return res.status(400).json({
            error: "Phone number must contain exactly 10 digits"
        });
    }

    // Server-side validation
    if (
        name.length < 2 ||
        name.length > 100 ||
        !email ||
        email.length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        organisation.length > 150 ||
        !services.includes(service) ||
        !budgets.includes(budget) ||
        description.length < 30 ||
        description.length > 3000 ||
        data.consent !== true
    ) {
        return res.status(400).json({
            error: "Please provide valid enquiry details"
        });
    }

    // Validate custom service details
    if (
        service === "consulting" &&
        (
            serviceDetails.length < 3 ||
            serviceDetails.length > 150
        )
    ) {
        return res.status(400).json({
            error: "Please specify your service in 3–150 characters"
        });
    }

    // Validate optional deadline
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

        // Prevent past deadlines
        if (deadline < todayIST()) {
            return res.status(400).json({
                error: "Deadline cannot be in the past"
            });
        }
    }

    try {

        // Prevent excessive enquiry submissions
        if (!await rateLimit(req, "enquiries", 5, 10)) {
            return res.status(429).json({
                error: "Too many enquiries. Please try again later."
            });
        }

        // Connect to MongoDB
        const db = await getDb();

        const now = new Date();

        // Prepare enquiry document
        const enquiry = {
            name,
            email,
            phone: phone || null,
            organisation: organisation || null,
            service,

            service_details:
                service === "consulting"
                    ? serviceDetails
                    : null,

            budget,

            budget_details:
                budget === "flexible"
                    ? Number(budgetDetails)
                    : null,

            deadline: deadline || null,
            description,
            consent: true,
            status: "New",
            created_at: now,
            updated_at: now
        };

        // Insert enquiry into MongoDB
        const result = await db
            .collection("freelance_enquiries")
            .insertOne(enquiry);

        // Return successful response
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