import { signIn } from "@neithly-com/sdk";

/** Believes the header, for a check with no password: what is checked is what the project says of the id. */
export default signIn("Client id", ({ request }) => {
  const id = request.headers["x-client-id"];
  return id ? { id } : null;
});
