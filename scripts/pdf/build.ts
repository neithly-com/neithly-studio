/**
 * Builds the PDF manuals from their Markdown pages: `node scripts/pdf/build.ts [architecture]`, or
 * `pnpm pdf` from the root. The pages go through the Markdown reader of the console
 * (react-markdown and remark-gfm), then Chromium prints them: no other tool. The version comes from
 * the tag of the release (`PDF_VERSION` to force it). Output: `dist/pdf/`.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

import { chromium } from "@playwright/test";
import { Children, createElement as h, isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { assetPath, countPages, readManual, resolveLink, type Chapter } from "#scripts/pdf/manual";

const ROOT = resolve(import.meta.dirname, "../..");
const require = createRequire(import.meta.url);
const NAME = process.argv[2] ?? "architecture";
const FOLDER = join(ROOT, "docs/pdf", NAME);

const errors: string[] = [];

function version(): string {
  if (process.env.PDF_VERSION) {
    return process.env.PDF_VERSION;
  }
  try {
    const tag = execFileSync("git", ["describe", "--tags", "--abbrev=0"], {
      cwd: ROOT,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    return `Release ${tag.trim().replace(/^v/, "")}`;
  } catch {
    // Expected: a clone without tags (or without git) has no release to name.
    return "Development build";
  }
}

function fontFace(family: string, packageName: string, file: string): string {
  const path = require.resolve(`${packageName}/files/${file}`);
  const data = readFileSync(path).toString("base64");
  return `@font-face{font-family:"${family}";font-weight:100 900;font-style:normal;src:url(data:font/woff2;base64,${data}) format("woff2")}`;
}

function textOf(node: ReactNode): string {
  return Children.toArray(node)
    .map((child) =>
      typeof child === "string" || typeof child === "number"
        ? String(child)
        : isValidElement<{ children?: ReactNode }>(child)
          ? textOf(child.props.children)
          : "",
    )
    .join("");
}

function render(chapter: Chapter, chapters: Chapter[], counter: { figures: number }): string {
  const markdown = chapter.markdown.replace(/^# .+\n/, "");
  const tree = h(
    Markdown,
    {
      remarkPlugins: [remarkGfm],
      components: {
        h2: ({ children }) => h("h2", null, children),
        a: ({ href = "", children }) => {
          const link = resolveLink(href, chapters);
          if ("error" in link) {
            errors.push(`${chapter.file}: ${link.error}`);
            return h("span", null, children);
          }
          return h("a", { href: link.href }, children);
        },
        p: ({ node, children }) => {
          const only = node?.children.length === 1 ? node.children[0] : undefined;
          if (only?.type === "element" && only.tagName === "img") {
            return h("div", null, children);
          }
          const first = Children.toArray(children)[0];
          if (
            Children.count(children) === 1 &&
            isValidElement<{ children?: ReactNode }>(first) &&
            first.type === "em" &&
            textOf(first.props.children).startsWith("In short:")
          ) {
            const text = textOf(first.props.children).slice("In short:".length).trim();
            return h("p", { className: "intro" }, h("b", null, "In short: "), text);
          }
          return h("p", null, children);
        },
        img: ({ src = "", alt = "" }) => {
          const path = assetPath(FOLDER, src);
          if (!path) {
            errors.push(`${chapter.file}: the figure ${src} does not exist`);
            return null;
          }
          counter.figures += 1;
          const caption = h("figcaption", null, h("b", null, `Figure ${counter.figures}. `), alt);
          const content = readFileSync(path);
          const frame = src.endsWith(".svg")
            ? h("div", {
                className: "frame",
                dangerouslySetInnerHTML: { __html: content.toString("utf8") },
              })
            : h(
                "div",
                { className: "frame" },
                h("img", {
                  alt,
                  src: `data:image/${src.split(".").pop()};base64,${content.toString("base64")}`,
                }),
              );
          return h("figure", null, frame, caption);
        },
        blockquote: ({ children }) => {
          const paragraphs = Children.toArray(children).filter(
            (child) => typeof child !== "string",
          );
          const first = paragraphs[0];
          const lead = isValidElement<{ children?: ReactNode }>(first)
            ? Children.toArray(first.props.children)[0]
            : undefined;
          const kind = isValidElement<{ children?: ReactNode }>(lead)
            ? textOf(lead.props.children)
            : "";
          if (["Note", "Warning", "Tip"].includes(kind)) {
            const rest = isValidElement<{ children?: ReactNode }>(first)
              ? Children.toArray(first.props.children).slice(1)
              : [];
            return h(
              "div",
              { className: "callout" },
              h("span", { className: "k" }, kind),
              h("div", { className: "body" }, h("p", null, ...rest), ...paragraphs.slice(1)),
            );
          }
          errors.push(`${chapter.file}: a quote that is not a Note, Warning or Tip callout`);
          return h("blockquote", null, children);
        },
      },
    },
    markdown,
  );
  return renderToStaticMarkup(tree);
}

const { manifest, chapters, errors: manualErrors } = readManual(FOLDER);
errors.push(...manualErrors);

const logo = readFileSync(join(ROOT, "apps/web/public/app-icon.png")).toString("base64");
const css = readFileSync(join(import.meta.dirname, "style.css"), "utf8").replace(
  "var(--footer)",
  JSON.stringify(manifest.footer),
);
const fonts = [
  fontFace("Geist Variable", "@fontsource-variable/geist", "geist-latin-wght-normal.woff2"),
  fontFace(
    "Geist Mono Variable",
    "@fontsource-variable/geist-mono",
    "geist-mono-latin-wght-normal.woff2",
  ),
].join("\n");

const counter = { figures: 0 };
const bodies = chapters.map((chapter) => ({ chapter, html: render(chapter, chapters, counter) }));

if (errors.length > 0) {
  console.error(errors.map((error) => `- ${error}`).join("\n"));
  process.exit(1);
}

const date = new Date().toLocaleDateString("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const cover = `<section class="cover page"><img class="logo" alt="" src="data:image/png;base64,${logo}"><div class="brand">Neithly Studio</div><h1>${manifest.title}</h1><div class="rule"></div><div class="subtitle">${manifest.subtitle}</div><div class="meta"><div><b>${version()}</b><br>${date}</div><a class="url" href="https://github.com/neithly-com/neithly-studio">github.com/neithly-com/neithly-studio</a></div></section>`;

function contents(pages: Map<string, number>): string {
  const rows = chapters
    .map(
      (chapter) =>
        `<li><a href="#${chapter.id}"><span class="n">${chapter.number}</span><span class="t">${chapter.title}</span><span class="dots"></span><span class="p">${pages.get(chapter.id) ?? ""}</span></a></li>`,
    )
    .join("");
  return `<section class="page"><p class="eyebrow">Contents</p><h1 class="toc-title">${manifest.contentsTitle}</h1><p class="toc-lead">${manifest.contentsLead}</p><ol class="toc">${rows}</ol></section>`;
}

function chapterHtml({ chapter, html }: { chapter: Chapter; html: string }): string {
  return `<section class="chapter" id="${chapter.id}"><p class="eyebrow">Chapter ${Number(chapter.number)}</p><h1 class="chapter-title">${chapter.title}</h1>${html}</section>`;
}

function htmlOf(body: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Neithly Studio · ${manifest.title}</title><style>${fonts}\n${css}</style></head><body>${body}</body></html>`;
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  const page = await browser.newPage();
  async function print(html: string, outline = false): Promise<Buffer> {
    await page.setContent(html, { waitUntil: "load" });
    await page.evaluate("document.fonts.ready");
    return Buffer.from(
      await page.pdf({
        format: "A4",
        printBackground: true,
        preferCSSPageSize: true,
        outline,
        tagged: outline,
      }),
    );
  }

  // The contents give the page of each chapter. Each chapter starts a page, so its page is the sum
  // of those before it: counted by printing each alone, then checked against the whole.
  const pages = new Map<string, number>();
  let next = 3; // the cover is page 1 and the contents page 2
  for (const body of bodies) {
    pages.set(body.chapter.id, next);
    next += countPages(await print(htmlOf(chapterHtml(body))));
  }
  const pdf = await print(
    htmlOf([cover, contents(pages), ...bodies.map(chapterHtml)].join("")),
    true,
  );
  if (countPages(pdf) !== next - 1) {
    console.error(
      `The contents say ${next - 1} pages, the PDF has ${countPages(pdf)}: a chapter does not start a page.`,
    );
    process.exit(1);
  }
  const out = process.env.PDF_OUT ?? join(ROOT, "dist/pdf");
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, manifest.output), pdf);
  console.log(
    `${join(out, manifest.output)}: ${countPages(pdf)} pages, ${counter.figures} figures`,
  );
} finally {
  await browser.close();
}
