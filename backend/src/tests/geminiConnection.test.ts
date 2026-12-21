/**
 * MANUAL LIVE EXTERNAL API SMOKE CHECK (Google Gemini)
 *
 * WARNING: Makes a real network/API call to Google Gemini using `backend/.env` (`GEMINI_API_KEY`).
 * Intentionally EXCLUDED from Vitest (`npm test`, `test:unit`, `test:integration`, `test:coverage`)
 * and `npm run test:legacy`.
 *
 * Run manually only when deliberately testing live Gemini connectivity:
 *   cd backend && CONFIRM_LIVE_GEMINI_TEST=1 npx tsx src/tests/geminiConnection.test.ts
 */
import { GoogleGenAI } from "@google/genai";

import { env } from "../infrastructure/config/env.ts";

async function testGeminiConnection() {
  if (process.env.NODE_ENV === "test" || env.GEMINI_API_KEY.startsWith("test-")) {
    console.error(
      "Refusing to run live Gemini API check in NODE_ENV=test or with placeholder test credentials."
    );
    process.exitCode = 1;
    return;
  }

  if (process.env.CONFIRM_LIVE_GEMINI_TEST !== "1") {
    console.error(
      "Live Gemini API test requires explicit opt-in. Run manually with:\n" +
        "  CONFIRM_LIVE_GEMINI_TEST=1 npx tsx src/tests/geminiConnection.test.ts"
    );
    process.exitCode = 1;
    return;
  }

  const ai = new GoogleGenAI({
    apiKey: env.GEMINI_API_KEY,
  });

  try {
    const response = await ai.models.generateContent({
      model: env.GEMINI_MODEL,
      contents: "Reply with exactly: JanAI Gemini connection successful.",
    });

    const responseText = response.text;

    if (!responseText) {
      throw new Error("Gemini returned an empty response.");
    }

    console.log("Gemini API connection successful.");
    console.log("Model:", env.GEMINI_MODEL);
    console.log("Response:", responseText);
  } catch (error) {
    console.error("Gemini API connection failed.");

    if (error instanceof Error) {
      console.error(error.message);
    }

    process.exitCode = 1;
  }
}

await testGeminiConnection();