import { ToggleChip } from "#src/components/ui/toggle-chip";

/**
 * The most values an enum shows as chips to choose among. More would wrap over many lines, and
 * a list is then easier to read, which a select still gives.
 */
export const MAX_CHIPS = 8;

/**
 * The values of an enum column, each a chip, the chosen one lit: the way a value among a few is
 * chosen in a row and in a filter (R53, 21 Dec feedback). With `allowNone`, the chosen chip pressed
 * again takes the choice back.
 */
export function ChoiceChips({
  label,
  value,
  choices,
  said = (choice) => choice,
  allowNone = false,
  disabled = false,
  describedBy,
  onChange,
}: {
  label: string;
  /** The chosen value; none when it is not one of `choices`. */
  value: string | undefined;
  choices: readonly string[];
  /** A value in words, when its chip says more than the value does. */
  said?: (choice: string) => string;
  allowNone?: boolean;
  disabled?: boolean;
  describedBy?: string | undefined;
  /** The value chosen, or an empty text for none. */
  onChange: (value: string) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      aria-describedby={describedBy}
      className="flex min-w-0 flex-1 flex-wrap gap-1.5"
    >
      {choices.map((choice) => (
        <ToggleChip
          key={choice}
          pressed={value === choice}
          disabled={disabled}
          className="font-mono"
          onPressedChange={(pressed) => {
            if (pressed) onChange(choice);
            else if (allowNone) onChange("");
          }}
        >
          {said(choice)}
        </ToggleChip>
      ))}
    </div>
  );
}
