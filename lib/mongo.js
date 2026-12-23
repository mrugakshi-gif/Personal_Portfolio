import { MongoClient } from "mongodb";

let client;
let connectionPromise;

export async function getDb() {
    if (!process.env.MONGODB_URI) {
        throw new Error("MONGODB_URI is not configured");
    }

    if (!client) {
        client = new MongoClient(process.env.MONGODB_URI, {
            authSource: "admin",
            maxPoolSize: 10,
            serverSelectionTimeoutMS: 10000
        });
    }

    if (!connectionPromise) {
        connectionPromise = client.connect().catch(error => {
            connectionPromise = undefined;
            throw error;
        });
    }

    await connectionPromise;

    return client.db(
        process.env.MONGODB_DB || "portfolio_db"
    );
}

export async function closeMongo() {
    if (client) {
        await client.close();
        client = undefined;
        connectionPromise = undefined;
    }
}
