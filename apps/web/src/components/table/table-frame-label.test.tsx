// The label of the arrow of a frame: « next columns » unless the table says what its columns are.
import "../../styles.css";
import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";

import { Cell, HeadCell, RowHead } from "#src/components/table/cells";
import { TableFrame } from "#src/components/table/table-frame";

function Wide({ nextLabel }: { nextLabel?: string }) {
  return (
    <div style={{ width: 500 }}>
      <TableFrame
        label="Environments"
        room="content"
        firstWidth="8rem"
        {...(nextLabel === undefined ? {} : { nextLabel })}
      >
        <thead>
          <tr>
            <HeadCell frozen>Application</HeadCell>
            {[1, 2, 3, 4, 5].map((at) => (
              <HeadCell key={at} width={200}>{`Env ${at}`}</HeadCell>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <RowHead>api</RowHead>
            {[1, 2, 3, 4, 5].map((at) => (
              <Cell key={at}>x</Cell>
            ))}
          </tr>
        </tbody>
      </TableFrame>
    </div>
  );
}

describe("the arrow of a frame", () => {
  it("is named « next columns » by default", async () => {
    await render(<Wide />);
    await expect
      .element(page.getByRole("button", { name: /Voir les colonnes suivantes|next columns/i }))
      .toBeVisible();
  });

  it("takes the label its table gives it", async () => {
    await render(<Wide nextLabel="Show the next environment" />);
    await expect
      .element(page.getByRole("button", { name: "Show the next environment" }))
      .toBeVisible();
    expect(page.getByRole("button", { name: /colonnes suivantes/i }).elements()).toHaveLength(0);
  });
});
