import { field, node } from "@neithly-com/sdk";
import { z } from "zod";

// A node is a block of the workflow editor: its inputs become fields, its output feeds the next step.
export default node(
  "Count the words of a text",
  {
    description: "Gives the number of words, and the minutes it takes to read them.",
    icon: "book-open",
    input: { text: field("Text", z.string()) },
    output: { words: z.number(), minutes: z.number() },
  },
  ({ input, settings }) => {
    const words = input.text.split(/\s+/).filter(Boolean).length;
    // `settings` is what was chosen when the extension was added.
    return { words, minutes: Math.ceil(words / settings.perMinute) };
  },
);
