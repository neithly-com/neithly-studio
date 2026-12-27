import {
  bigserial,
  getTableConfig,
  jsonb,
  type PgColumnBuilder,
  serial,
  snakeCase,
  text,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { afterEach, describe, expect, it } from "vitest";

import { table, users } from "./index";
import { types } from "./project";
import { linked } from "./table-types";

const ID = "01a1c9f4-2e18-7a3b-9c41-6d2f8e0b1a57";
const people = users.with({});

afterEach(() => {
  delete types.users;
});

describe("a column that points at a person", () => {
  const pointing = (id: PgColumnBuilder) => {
    types.users = linked(snakeCase.table("clients", { id: id as ReturnType<typeof text> }), {
      id: "id",
    });
    const { columns, foreignKeys } = getTableConfig(
      table("passwords", { person: people.link().primaryKey() }),
    );
    return { column: columns[0]!, key: foreignKeys[0]! };
  };

  it.each([
    ["uuid", uuid(), ID, "abc"],
    ["integer", serial(), "7", "2147483648"],
    ["bigint", bigserial({ mode: "bigint" }), "2147483648", "9223372036854775808"],
    ["text", text(), "c_1", "a\0b"],
    ["varchar(36)", varchar({ length: 36 }), "c_1", "a\0b"],
  ])(
    "has the type %s of its id, goes with it, and refuses what is no id",
    (type, id, good, bad) => {
      const { column: person, key } = pointing(id.primaryKey());

      expect(person.getSQLType()).toBe(type);
      expect(key.onDelete).toBe("cascade");
      expect(key.reference().foreignColumns[0]!.name).toBe("id");
      expect(person.mapToDriverValue(good)).toBe(good);
      expect(() => person.mapToDriverValue(bad)).toThrow("This is not an identifier of clients");
    },
  );

  it("may stay and point at nothing once the person is gone", () => {
    pointing(uuid());
    const { foreignKeys } = getTableConfig(
      table("orders", { seller: people.link({ onDelete: "set null" }) }),
    );

    expect(foreignKeys[0]!.onDelete).toBe("set null");
  });

  it("refuses an id of a kind it cannot hold, naming it", () => {
    expect(() => pointing(jsonb())).toThrow("An identifier of type jsonb");
  });

  it("is read outside of a project, where no table has a type", () => {
    const { columns } = getTableConfig(table("passwords", { person: people.link() }));

    expect(columns[0]!.getSQLType()).toBe("uuid");
  });
});
