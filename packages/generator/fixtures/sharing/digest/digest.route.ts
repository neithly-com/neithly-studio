// It needs Mail: an import.
import { route } from "@neithly-com/sdk";

import { type Mail, postage, sendMail } from "#extensions/ada/mail";

const digest: Mail = { to: "ada@example.com", subject: "Digest" };

export default route.get("/digest", { access: "public" }, async () => ({
  sent: await sendMail(digest),
  ...(await postage.price({ grams: 20 })),
}));
