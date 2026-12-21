import { beforeEach, vi } from "vitest";

// Force isolated offline unit test environment before any source module imports env.ts.
process.env.NODE_ENV = "test";
process.env.LOG_LEVEL = "silent";
process.env.PORT = "5055";
process.env.CLIENT_URL = "http://localhost:5173";
process.env.MONGODB_TEST_URI = "mongodb://127.0.0.1:27017/janfix_unit_test";
process.env.MONGO_URI = "mongodb://127.0.0.1:27017/janfix_unit_test";
process.env.MONGO_SERVER_SELECTION_TIMEOUT_MS = "1000";
process.env.REDIS_URL = "redis://127.0.0.1:6399";
process.env.REDIS_CONNECT_TIMEOUT_MS = "1000";
process.env.REDIS_MAX_CONNECT_RETRIES = "0";
process.env.JWT_ACCESS_SECRET = "unit-test-access-secret";
process.env.JWT_REFRESH_SECRET = "unit-test-refresh-secret";
process.env.JWT_RESET_SECRET = "unit-test-reset-secret";
process.env.EMAIL_USER = "unit-test@janfix.local";
process.env.EMAIL_PASS = "unit-test-pass";
process.env.GOOGLE_CLIENT_ID = "unit-test-google-client.apps.googleusercontent.com";
process.env.AWS_REGION = "ap-south-1";
process.env.AWS_BUCKET_NAME = "janfix-unit-test-bucket";
process.env.AWS_ACCESS_KEY_ID = "unit-test-aws-key";
process.env.AWS_SECRET_ACCESS_KEY = "unit-test-aws-secret";
process.env.GEMINI_API_KEY = "unit-test-gemini-key";
process.env.GEMINI_MODEL = "gemini-3.8-flash";
process.env.STRIPE_SECRET_KEY = "sk_test_unit_mock";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_unit_mock";
process.env.STRIPE_CURRENCY = "inr";

beforeEach(() => {
  vi.restoreAllMocks();
});
