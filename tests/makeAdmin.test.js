// The script that makes an existing user an admin (node makeAdmin.js <email>)

const AuditEvent = require("../models/AuditEvent");
const User = require("../models/User");
const { changeRole } = require("../makeAdmin");
const { connectTestDB, clearTestDB, disconnectTestDB } = require("./helpers/db");
const { createUser } = require("./helpers/factory");

beforeAll(connectTestDB);
afterEach(clearTestDB);
afterAll(disconnectTestDB);

const roleOf = async (user) => (await User.findById(user._id)).role;
const confirmed = { emailVerifiedAt: new Date() };

test("makes a user an admin, and a customer again, and records both", async () => {
    const { user } = await createUser(confirmed);
    const other = await createUser(confirmed);

    // As people type it
    await changeRole(` ${user.email.toUpperCase()} `, "admin");
    expect(await roleOf(user)).toBe("admin");
    expect(await roleOf(other.user)).toBe("customer");

    await changeRole(user.email, "customer");
    expect(await roleOf(user)).toBe("customer");

    const events = await AuditEvent.find().sort({ _id: 1 }).lean();
    expect(events).toMatchObject([
        { action: "admin_granted", user: user._id },
        { action: "admin_removed", user: user._id }
    ]);
});

// Anyone can register any address. Whoever took the owner's address first
// would become the admin.
test("refuses an address that isn't confirmed", async () => {
    const { user } = await createUser();

    await expect(changeRole(user.email, "admin")).rejects.toThrow(/hasn't confirmed/);

    expect(await roleOf(user)).toBe("customer");
    expect(await AuditEvent.countDocuments()).toBe(0);
});

test("taking the role away doesn't need a confirmed address", async () => {
    const { user } = await createUser({ role: "admin" });

    await changeRole(user.email, "customer");

    expect(await roleOf(user)).toBe("customer");
});

test("an unknown email is an error, and creates nobody", async () => {
    await expect(changeRole("nobody@example.com", "admin")).rejects.toThrow(/No user/);

    expect(await User.countDocuments()).toBe(0);
});

test("a role the user already has is no event", async () => {
    const { user } = await createUser({ ...confirmed, role: "admin" });

    await changeRole(user.email, "admin");

    expect(await AuditEvent.countDocuments()).toBe(0);
});
