import { Fragment } from "react";

/**
 * A name of the code that breaks after its underscores, where it reads in words. A word longer than
 * its line still breaks inside, with `break-words` (never `break-all`, which would break anywhere
 * and ignore these places).
 */
export function breakable(name: string) {
  return name.split(/(?<=_)/).map((part, index) => (
    <Fragment key={index}>
      {index > 0 && <wbr />}
      {part}
    </Fragment>
  ));
}
