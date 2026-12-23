import { CutText } from "#src/components/ui/cut-text";
import { usePreference } from "#src/lib/preferences";
import { absolute } from "#src/lib/time";

/**
 * A moment of the database, at the hour every other screen gives (the zone the viewer chose), where
 * Postgres writes it in UTC to the microsecond: on hover, in UTC, then as it is kept. Always a
 * date, never « il y a 2 heures »: rows are compared by it.
 */
export function InstantValue({ iso, written }: { iso: string; written: string }) {
  const timeZone = usePreference((preferences) => preferences.timeZone);
  return (
    <CutText
      as="time"
      dateTime={iso}
      title={`${absolute(iso, "utc", { milliseconds: true })} · ${written}`}
      className="block truncate"
    >
      {absolute(iso, timeZone)}
    </CutText>
  );
}
