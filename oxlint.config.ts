import { defineConfig } from "oxlint";

export default defineConfig({
  // The default plugins, plus react for the hooks rules and vitest for the tests.
  plugins: ["typescript", "unicorn", "oxc", "react", "vitest"],
  categories: {
    correctness: "error",
  },
  // Tests are the contract (AGENTS.md): none is focused or turned off in what is committed, none
  // asserts nothing, no expect lacks its matcher. A skip that depends on the machine (`skipIf`)
  // is not one of these: it says why where it is written. An assertion left unawaited
  // (`expect.poll`, `expect.element`) is a floating promise, which correctness refuses.
  rules: {
    "vitest/no-focused-tests": "error",
    "vitest/no-disabled-tests": "error",
    // supertest asserts with `.expect(status)`, and the engine's tests with `waitUntil`.
    "vitest/expect-expect": [
      "error",
      { assertFunctionNames: ["expect", "expect.*", "**.expect", "expect*", "*waitUntil*"] },
    ],
    // Vitest takes a message as the second argument of expect.
    "vitest/valid-expect": ["error", { maxArgs: 2 }],
    // no-floating-promises refuses an expect.poll left alone; this one also refuses a helper that
    // returns it from an arrow, which its callers await.
    "vitest/require-awaited-expect-poll": "off",
    // A branch per case of a table of cases, which these tests are written as.
    "vitest/no-conditional-expect": "off",
    "vitest/require-mock-type-parameters": "off",
    // A bare toThrow() passes on any error, a TypeError of a bug included: each names its own.
    "vitest/require-to-throw-message": "error",
    // any turns type checking off where it spreads: unknown, then a check. A file that keeps one
    // says why on the line it disables the rule.
    "typescript/no-explicit-any": "error",
    // The React 17+ JSX transform (`"jsx": "react-jsx"` in tooling/tsconfig/react-vite.json)
    // imports what JSX needs by itself, so React need not be in scope: this rule of the
    // suspicious category would only report noise.
    "react/react-in-jsx-scope": "off",
    // The suspicious category, turned on rule by rule (#891). These are the rules with few
    // findings on dev (#893); the larger ones follow in tasks of their own.
    "no-new": "error",
    "no-unexpected-multiline": "error",
    "no-unmodified-loop-condition": "error",
    "no-unneeded-ternary": "error",
    "no-useless-concat": "error",
    "preserve-caught-error": "error",
    // Names that a library chose: zod's internals, and the key TanStack Router gives each entry
    // of the history.
    "no-underscore-dangle": ["error", { allow: ["_zod", "__TSR_key"] }],
    "react/hooks": "error",
    // A native `title` cannot be styled and never shows on a touch screen: `Tooltip`, or `CutText` for
    // a text cut with an ellipsis (docs/dev/interface.md).
    "react/forbid-dom-props": ["error", { forbid: ["title"] }],
    // A cell of TanStack Table or a render prop is a function the parent calls, not a component
    // that React mounts, so a new one at each render remounts nothing.
    "react/no-unstable-nested-components": ["error", { allowAsProps: true }],
    "typescript/no-unnecessary-template-expression": "error",
    "typescript/no-unnecessary-type-arguments": "error",
    "typescript/no-unnecessary-type-conversion": "error",
    "typescript/no-unnecessary-type-parameters": "error",
    "typescript/require-array-sort-compare": "error",
    "unicorn/no-array-reverse": "error",
    "unicorn/prefer-add-event-listener": "error",
  },
  options: {
    typeAware: true,
  },
  // The base of the monorepos the generator writes: linted where it belongs, in such a project
  // (check-project), with its own dependencies.
  ignorePatterns: ["packages/generator/base/**"],
});
