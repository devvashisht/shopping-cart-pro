// parseEnv is pure: it takes an env object and returns a frozen config,
// or throws listing every problem at once. No process.env, no database.

const { parseEnv } = require("../config/env");

const validEnv = {
    MONGO_URI: "mongodb://127.0.0.1:27017/shop",
    JWT_SECRET: "dev-secret"
};

describe("parseEnv", () => {
    test("applies defaults when optional variables are missing", () => {
        const config = parseEnv(validEnv);

        expect(config).toEqual({
            env: "development",
            isProduction: false,
            port: 3000,
            logLevel: "info",
            corsOrigins: [],
            trustProxy: 0,
            rateLimit: { apiMax: 300, authMax: 10 },
            shutdownTimeoutMs: 8000,
            mongoUri: "mongodb://127.0.0.1:27017/shop",
            jwt: { secret: "dev-secret", expiresIn: "15m" }
        });
    });

    test("turns PORT from a string into a number", () => {
        expect(parseEnv({ ...validEnv, PORT: "8080" }).port).toBe(8080);
    });

    test("accepts mongodb+srv URIs (Atlas)", () => {
        const config = parseEnv({
            ...validEnv,
            MONGO_URI: "mongodb+srv://cluster0.example.net/shop"
        });

        expect(config.mongoUri).toBe("mongodb+srv://cluster0.example.net/shop");
    });

    test("reports every missing required variable in one error", () => {
        expect(() => parseEnv({})).toThrow(/MONGO_URI[\s\S]*JWT_SECRET/);
    });

    test.each([
        ["PORT", "abc"],
        ["PORT", "70000"],
        ["MONGO_URI", "localhost:27017/shop"],
        ["NODE_ENV", "staging"],
        ["LOG_LEVEL", "loud"],
        ["CORS_ORIGINS", "*"],
        ["CORS_ORIGINS", "https://shop.example.com/"],
        ["CORS_ORIGINS", "https://shop.example.com/api"],
        ["CORS_ORIGINS", "shop.example.com"],
        ["TRUST_PROXY", "true"],
        ["TRUST_PROXY", "-1"],
        ["RATE_LIMIT_AUTH_MAX", "0"],
        ["RATE_LIMIT_API_MAX", "lots"],
        // Under a second can't finish a request; over two minutes outlives
        // any orchestrator's patience (Kubernetes kills after 30 s by default)
        ["SHUTDOWN_TIMEOUT_MS", "500"],
        ["SHUTDOWN_TIMEOUT_MS", "300000"],
        ["SHUTDOWN_TIMEOUT_MS", "10s"],
        // jsonwebtoken reads a unitless string as milliseconds: "3600" is 3.6 s
        ["JWT_EXPIRES_IN", "3600"]
    ])("rejects %s=%s", (name, value) => {
        expect(() => parseEnv({ ...validEnv, [name]: value })).toThrow(name);
    });

    test("splits CORS_ORIGINS on commas and trims spaces", () => {
        const config = parseEnv({
            ...validEnv,
            CORS_ORIGINS: "https://shop.example.com, http://localhost:5173"
        });

        expect(config.corsOrigins).toEqual(["https://shop.example.com", "http://localhost:5173"]);
        expect(Object.isFrozen(config.corsOrigins)).toBe(true);
    });

    test("reads proxy hops and rate limits as numbers", () => {
        const config = parseEnv({
            ...validEnv,
            TRUST_PROXY: "1",
            RATE_LIMIT_API_MAX: "1000",
            RATE_LIMIT_AUTH_MAX: "5"
        });

        expect(config.trustProxy).toBe(1);
        expect(config.rateLimit).toEqual({ apiMax: 1000, authMax: 5 });
    });

    test("reads SHUTDOWN_TIMEOUT_MS as a number of milliseconds", () => {
        expect(parseEnv({ ...validEnv, SHUTDOWN_TIMEOUT_MS: "25000" }).shutdownTimeoutMs).toBe(
            25000
        );
    });

    test("logs nothing under test unless LOG_LEVEL says otherwise", () => {
        expect(parseEnv({ ...validEnv, NODE_ENV: "test" }).logLevel).toBe("silent");
        expect(parseEnv({ ...validEnv, NODE_ENV: "test", LOG_LEVEL: "debug" }).logLevel).toBe(
            "debug"
        );
    });

    test("requires a 32+ character JWT_SECRET in production only", () => {
        expect(() => parseEnv({ ...validEnv, NODE_ENV: "production" })).toThrow("JWT_SECRET");

        const strong = "x".repeat(32);
        expect(
            parseEnv({ ...validEnv, NODE_ENV: "production", JWT_SECRET: strong }).isProduction
        ).toBe(true);
    });

    test("never puts the secret value in the error message", () => {
        const secret = "short-but-very-secret";

        expect(() => parseEnv({ ...validEnv, NODE_ENV: "production", JWT_SECRET: secret })).toThrow(
            expect.objectContaining({ message: expect.not.stringContaining(secret) })
        );
    });

    test("returns a frozen object so config can't be changed at runtime", () => {
        const config = parseEnv(validEnv);

        expect(Object.isFrozen(config)).toBe(true);
        expect(Object.isFrozen(config.jwt)).toBe(true);
    });
});
