import { devices, type PlaywrightTestProject, type TestDetails } from "@playwright/test";

const chrome = devices["Desktop Chrome"];

/** Once, on a desktop: the layouts are the other specs', and the keyboard is a desktop's. */
const DESKTOP_SPECS = [
  "**/console.spec.ts",
  "**/keyboard.spec.ts",
  "**/accounts.spec.ts",
  "**/packages.spec.ts",
  "**/extension-update.spec.ts",
  "**/routes.spec.ts",
  "**/permissions.spec.ts",
];

/**
 * Once at each end of the widths, in Chromium: axe reads the markup and the colours, which neither
 * a tablet's width nor another engine changes; its windows that show at some widths only (under
 * 1024 px, from 768 px) are all at one of these two. Run on every project, it took a third of the
 * time of the CI's e2e for no other finding.
 */
const AXE_SPEC = "**/a11y.spec.ts";

/**
 * The projects the specs run in: Chromium at four widths; WebKit (Safari, every browser of an
 * iPad) and Firefox where their engines differ: the layouts of touch, the keyboard, the layout of
 * a desktop at its own width (README).
 */
export const PROJECTS = [
  {
    name: "phone",
    testIgnore: ["**/smoke.spec.ts", ...DESKTOP_SPECS],
    use: {
      ...chrome,
      userAgent: devices["Pixel 7"].userAgent,
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    },
  },
  {
    name: "tablet-portrait",
    testIgnore: ["**/smoke.spec.ts", AXE_SPEC, ...DESKTOP_SPECS],
    use: { ...chrome, viewport: { width: 768, height: 1024 }, hasTouch: true },
  },
  {
    name: "tablet-landscape",
    testIgnore: ["**/smoke.spec.ts", AXE_SPEC, ...DESKTOP_SPECS],
    use: { ...chrome, viewport: { width: 1024, height: 768 }, hasTouch: true },
  },
  { name: "desktop", use: { ...chrome, viewport: { width: 1440, height: 900 } } },
  {
    // An iPad as Playwright measured it: WebKit, touch, its own viewport (834 × 1194), the
    // tablet layout of the console (a drawer, the runs as a table, the pane over them). The
    // specs of what the console draws and of touch; motion.spec measures with Chromium alone.
    name: "ipad",
    testMatch: ["**/layout.spec.ts", "**/mobile.spec.ts", "**/a11y.spec.ts"],
    use: { ...devices["iPad Pro 11"] },
  },
  {
    // Firefox at the width of the desktop: the keyboard, and the layout at that width alone (the
    // widths around it are Chromium's, layout.spec).
    name: "desktop-firefox",
    testMatch: ["**/keyboard.spec.ts", "**/layout.spec.ts"],
    use: { ...devices["Desktop Firefox"], viewport: { width: 1440, height: 900 } },
  },
] satisfies PlaywrightTestProject[];

/** What a test may ask of the project it runs in. */
export interface ProjectTraits {
  name: string;
  /** The width of its screen, where the test does not set its own. */
  width: number;
  hasTouch: boolean;
}

const traits: ProjectTraits[] = PROJECTS.map(({ name, use }) => ({
  name,
  width: use.viewport.width,
  hasTouch: use.hasTouch ?? false,
}));

/**
 * The details of a describe whose tests are only for the projects where `holds` does: a tag
 * `@not-<project>` for each other one, which that project leaves out (`leftOut`). Playwright never
 * schedules them there, rather than running them to skip them: a run of the specs skips nothing
 * but what a page measured. Tags add up from a describe to the ones in it: nested conditions hold
 * together.
 */
export function where(holds: (project: ProjectTraits) => boolean): TestDetails {
  return { tag: traits.filter((project) => !holds(project)).map(({ name }) => `@not-${name}`) };
}

/** The tests a project leaves out: those tagged `@not-<its name>`, not another project's. */
export const leftOut = (name: string) => new RegExp(`@not-${name}(?![\\w-])`);
