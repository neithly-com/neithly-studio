// The service Mail brings (ADR 0110): it says what is asked, and Digest answers it.
import { service } from "@neithly-com/sdk";
import { z } from "zod";

export default service("Postage", {
  price: { input: { grams: z.number() }, output: { cents: z.number() } },
});
