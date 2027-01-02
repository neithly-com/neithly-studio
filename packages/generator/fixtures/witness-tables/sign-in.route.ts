import { route } from "@neithly-com/sdk";

/** The address a sign-in extension takes: the tests of the project must not count on it being free. */
export default route.post("/auth/login", { access: "public" }, () => ({ ok: true }));
