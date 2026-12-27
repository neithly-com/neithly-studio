// It does without Mail: `optional`. Its callback has no type of its own, there or not.
import { optional, route } from "@neithly-com/sdk";

const mail = optional("#extensions/ada/mail");

export default route.get("/notes", { access: "public" }, async () => {
  const subjects: string[] = [];
  const sent = await mail?.sendMail({ to: "ada@example.com", subject: "Note" }, (each) =>
    subjects.push(each.subject),
  );
  return { sent: sent ?? "nobody to send it", from: mail?.sender ?? "nobody", subjects };
});
