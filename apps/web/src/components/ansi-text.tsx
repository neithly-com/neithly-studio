import { type AnsiColor, ansiSegments } from "#src/lib/ansi";
import { cn } from "#src/lib/utils";

// The colours of a terminal, as those of the console: an outcome keeps its status colour, the rest
// takes the colours of code, so that both themes stay readable.
const CLASSES: Record<AnsiColor, string> = {
  red: "text-status-failed",
  green: "text-status-completed",
  yellow: "text-status-waiting",
  blue: "text-status-running",
  magenta: "text-code-literal",
  cyan: "text-code-key",
  gray: "text-muted-foreground",
};

/**
 * What a command wrote, in the colours its terminal escapes ask for (turbo, vitest, pnpm), with
 * none of the escapes left. A text without any is drawn as it is.
 */
export function AnsiText({ text }: { text: string }) {
  return ansiSegments(text).map((segment, at) => {
    const { color, bold, dim } = segment.style;
    return color || bold || dim ? (
      <span
        key={at}
        className={cn(color && CLASSES[color], bold && "font-semibold", dim && "opacity-70")}
      >
        {segment.text}
      </span>
    ) : (
      segment.text
    );
  });
}
