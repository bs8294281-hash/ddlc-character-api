import express from "express";
import rateLimit from "express-rate-limit";
import crypto from "node:crypto";

import natsuki from "./characters/natsuki.js";
import sayori from "./characters/sayori.js";
import yuri from "./characters/yuri.js";
import monika from "./characters/monika.js";

const app = express();

app.set("trust proxy", 1);
app.use(express.json({ limit: "16kb" }));

const characters = {
    natsuki,
    sayori,
    yuri,
    monika
};

const MOD_TOKEN = process.env.MOD_API_TOKEN;

const limiter = rateLimit({
    windowMs: 10 * 60 * 1000,
    limit: 15
});

app.get("/", (req, res) => {
    res.json({
        name: "DDLC Character API",
        status: "online",
        characters: Object.keys(characters)
    });
});

app.post("/chat", limiter, async (req, res) => {
    try {
        if (!MOD_TOKEN) {
            return res.status(500).json({
                error: "Server configuration missing"
            });
        }

        // Проверка токена мода
        const token = req.get("x-mod-token") || "";
        const a = Buffer.from(token);
        const b = Buffer.from(MOD_TOKEN);

        if (
            a.length !== b.length ||
            !crypto.timingSafeEqual(a, b)
        ) {
            return res.status(401).json({
                error: "Unauthorized"
            });
        }

        // Индивидуальный ключ игрока
        const playerApiKey = req.get("x-openrouter-key") || "";

        if (
            playerApiKey.length < 20 ||
            playerApiKey.length > 512 ||
            /[\r\n]/.test(playerApiKey)
        ) {
            return res.status(401).json({
                error: "Invalid OpenRouter API key"
            });
        }

        const { character, messages } = req.body;

        if (!Object.hasOwn(characters, character)) {
            return res.status(400).json({
                error: "Unknown character"
            });
        }

        if (
            !Array.isArray(messages) ||
            messages.length < 1 ||
            messages.length > 45
        ) {
            return res.status(400).json({
                error: "Invalid messages"
            });
        }

        for (const msg of messages) {
            if (
                !msg ||
                !["system", "user", "assistant"].includes(msg.role) ||
                typeof msg.content !== "string" ||
                msg.content.length > 100000
            ) {
                return res.status(400).json({
                    error: "Invalid message format"
                });
            }
        }

        const response = await fetch(
            "https://openrouter.ai/api/v1/chat/completions",
            {
                method: "POST",
                headers: {
                    "Authorization": `Bearer ${playerApiKey}`,
                    "Content-Type": "application/json",
                    "X-OpenRouter-Title": "DDLC Character API"
                },
                body: JSON.stringify({
                    model: "nvidia/nemotron-3.5-lightning:free" ,
                    max_tokens: 500,
                    messages: [
                        {
                            role: "system",
                            content: characters[character]
                        },
                        ...messages
                    ]
                }),
                signal: AbortSignal.timeout(60000)
            }
        );

        const data = await response.json();

        return res.status(response.status).json(data);

    } catch (error) {
        // Не записываем API-ключи в логи
        console.error("API error:", error.name);

        return res.status(500).json({
            error: "Internal server error"
        });
    }
});

const PORT = process.env.PORT || 10000;

app.listen(PORT, "0.0.0.0", () => {
    console.log("DDLC Character API started on port " + PORT);
}); 
