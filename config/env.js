// Validates environment variables once, at startup, and turns them into a
// typed, frozen config object. A bad value stops the app at boot with a
// list of every problem, instead of failing later at the first request.
//
// parseEnv is pure (it takes the env as an argument) so tests can try any
// combination without touching process.env.

const { z } = require("zod");

// A browser's Origin header is exactly scheme://host[:port]. Anything else
// (a path, a trailing slash, "*") would never match, or match everything.
function isOrigin(value) {
    try {
        return new URL(value).origin === value;
    } catch {
        return false;
    }
}

// "SMTP_URL=" in .env gives an empty string, which means the same as no line
const optional = (rule) => z.preprocess((value) => value || undefined, rule.optional());

const schema = z
    .object({
        NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

        // Env values are always strings; coerce turns "8080" into 8080
        PORT: z.coerce.number().int().min(1).max(65535).default(3000),

        // No default here: it depends on NODE_ENV (see parseEnv)
        LOG_LEVEL: z
            .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
            .optional(),

        // Other sites allowed to call the API and open sockets, comma-separated.
        // Empty by default: the app's own pages are same-origin and need none.
        CORS_ORIGINS: z
            .string()
            .default("")
            .transform((value) =>
                value
                    .split(",")
                    .map((origin) => origin.trim())
                    .filter(Boolean)
            )
            .refine(
                (origins) => origins.every(isOrigin),
                "must be comma-separated origins like https://shop.example.com (no path, no trailing slash, no *)"
            ),

        // How many proxies (Nginx, a cloud load balancer) sit in front of the
        // app. Express then takes the client IP from X-Forwarded-For. Leave 0
        // without a proxy: anyone can send that header and fake their IP.
        // Production needs one, for https (middleware/https.js).
        TRUST_PROXY: z.coerce.number().int().min(0).default(0),

        // Requests per IP per 15 minutes. Auth counts failed attempts only.
        RATE_LIMIT_API_MAX: z.coerce.number().int().min(1).default(300),
        RATE_LIMIT_AUTH_MAX: z.coerce.number().int().min(1).default(10),

        // How long a shutdown waits for in-flight requests before cutting
        // them off. Keep it below the platform's own limit, or the platform
        // kills the process first: `docker stop` waits 10 s, Kubernetes 30 s.
        SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(8000),

        // Where users reach the shop, for links in emails. The default depends
        // on PORT (see parseEnv).
        APP_URL: optional(
            z
                .string()
                .refine(
                    isOrigin,
                    "must look like https://shop.example.com (no path, no trailing slash)"
                )
        ),

        // The mail server, with its login: smtps://user:password@host. Without
        // it, emails are saved as files in MAIL_DIR.
        SMTP_URL: optional(z.string().regex(/^smtps?:\/\//, "must start with smtp:// or smtps://")),
        MAIL_FROM: optional(
            z
                .string()
                .regex(
                    /^([^<>\r\n]+ <[^\s@<>]+@[^\s@<>]+>|[^\s@<>]+@[^\s@<>]+)$/,
                    "must be an address, like My Shop <hello@shop.example.com>"
                )
        ),
        MAIL_DIR: z.string().min(1).default("mail"),

        MONGO_URI: z
            .string({ error: "is required" })
            .regex(/^mongodb(\+srv)?:\/\//, "must start with mongodb:// or mongodb+srv://"),

        JWT_SECRET: z.string({ error: "is required" }).min(1, "is required"),

        // How long an access token works. Short, because a stolen one works
        // until then or until its user logs out; pages renew it by themselves
        // (utils/sessions.js).
        // jsonwebtoken treats a string without a unit as milliseconds.
        JWT_EXPIRES_IN: z
            .string()
            .regex(/^\d+(s|m|h|d)$/, "must be a number with a unit: s, m, h or d (e.g. 15m, 1h)")
            .default("15m")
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

        // The defaults send links to localhost and emails to a folder
        for (const name of ["APP_URL", "SMTP_URL", "MAIL_FROM"]) {
            if (env.NODE_ENV === "production" && !env[name]) {
                ctx.addIssue({
                    code: "custom",
                    path: [name],
                    message: "is required in production"
                });
            }
        }

        // Links in emails open accounts, and visitors on http are sent here
        if (env.NODE_ENV === "production" && env.APP_URL?.startsWith("http://")) {
            ctx.addIssue({
                code: "custom",
                path: ["APP_URL"],
                message: "must start with https:// in production"
            });
        }

        // The app can't tell https from http without its proxy, and would
        // redirect every visitor forever
        if (env.NODE_ENV === "production" && env.TRUST_PROXY === 0) {
            ctx.addIssue({
                code: "custom",
                path: ["TRUST_PROXY"],
                message: "must be 1 or more in production: the app needs a proxy that handles https"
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
        corsOrigins: Object.freeze(env.CORS_ORIGINS),
        trustProxy: env.TRUST_PROXY,
        rateLimit: Object.freeze({
            apiMax: env.RATE_LIMIT_API_MAX,
            authMax: env.RATE_LIMIT_AUTH_MAX
        }),
        shutdownTimeoutMs: env.SHUTDOWN_TIMEOUT_MS,
        appUrl: env.APP_URL ?? `http://localhost:${env.PORT}`,
        mail: Object.freeze({
            smtpUrl: env.SMTP_URL,
            from: env.MAIL_FROM ?? "My Shopping Store <shop@localhost>",
            dir: env.MAIL_DIR,
            requireTls: env.NODE_ENV === "production"
        }),
        mongoUri: env.MONGO_URI,
        jwt: Object.freeze({
            secret: env.JWT_SECRET,
            expiresIn: env.JWT_EXPIRES_IN
        })
    });
}

module.exports = { parseEnv };
