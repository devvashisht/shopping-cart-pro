
// Validates environment variables once, at startup, and turns them into a
// typed, frozen config object. A bad value stops the app at boot with a
// list of every problem, instead of failing later at the first request.
//
// parseEnv is pure (it takes the env as an argument) so tests can try any
// combination without touching process.env.

const { z } = require("zod");

const schema = z
    .object({
        NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

        // Env values are always strings; coerce turns "8080" into 8080
        PORT: z.coerce.number().int().min(1).max(65535).default(3000),

        // No default here: it depends on NODE_ENV (see parseEnv)
        LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).optional(),

        MONGO_URI: z
            .string({ error: "is required" })
            .regex(/^mongodb(\+srv)?:\/\//, "must start with mongodb:// or mongodb+srv://"),

        JWT_SECRET: z.string({ error: "is required" }).min(1, "is required"),

        // jsonwebtoken treats a string without a unit as milliseconds
        JWT_EXPIRES_IN: z
            .string()
            .regex(/^\d+(s|m|h|d)$/, "must be a number with a unit: s, m, h or d (e.g. 15m, 1h)")
            .default("1h")
    })
    .superRefine((env, ctx) => {
        // HS256 needs a long random secret to resist brute force; allow a
        // short one locally for convenience, never in production
        if (env.NODE_ENV === "production" && env.JWT_SECRET.length < 32) {
            ctx.addIssue({
                code: "custom",
                path: ["JWT_SECRET"],
                message: "must be at least 32 characters in production"
            });
        }
    });

function parseEnv(source) {
    const result = schema.safeParse(source);

    if (!result.success) {
        // Name the variable and the rule, never the value: it may be a secret
        const problems = result.error.issues
            .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
            .join("\n");

        throw new Error(`Invalid environment configuration:\n${problems}`);
    }

    const env = result.data;

    return Object.freeze({
        env: env.NODE_ENV,
        isProduction: env.NODE_ENV === "production",
        port: env.PORT,
        // Keep test output clean; set LOG_LEVEL=debug to see logs in a test run
        logLevel: env.LOG_LEVEL ?? (env.NODE_ENV === "test" ? "silent" : "info"),
        mongoUri: env.MONGO_URI,
        jwt: Object.freeze({
            secret: env.JWT_SECRET,
            expiresIn: env.JWT_EXPIRES_IN
        })
    });
}

module.exports = { parseEnv };
