import { route } from "@neithly-com/sdk";

export default route.get("/teams/me", { access: "user" }, ({ user }) => ({ id: user.id }));
