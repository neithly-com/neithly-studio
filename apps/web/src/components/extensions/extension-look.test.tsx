import "#src/styles.css";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";

import { getListExtensionsQueryKey } from "#src/api/generated/api";
import type { ExtensionPreview } from "#src/api/generated/api.schemas";
import { HiddenExtension } from "#src/components/extension-screens/hidden-extension";
import { BringsPane } from "#src/components/extensions/brings/brings-pane";
import { TierBadge, UnlistedTag } from "#src/components/extensions/extension-look";
import { InstallingTag } from "#src/components/extensions/listed-install";
import type { MarketplaceItem } from "#src/components/extensions/listing";
import { ListedBadges } from "#src/components/extensions/marketplace";
import { ServiceRows } from "#src/components/extensions/services/service-rows";
import { Tag } from "#src/components/ui/tag";
import { showLanguage } from "#src/i18n/i18n";
import { trackInstall } from "#src/lib/extensions/installing";
import { emptyPreview } from "#src/test-preview";

// The small labels of an extension (who stands behind it, not listed) are the shared `Tag`: its
// height, its 7.5 px corner and its 1 px border, not a pill of their own.
describe("the labels of an extension", () => {
  async function drawn() {
    await showLanguage("en");
    return render(
      <div>
        <Tag>reference</Tag>
        <TierBadge tier="official" />
        <TierBadge tier="community" />
        <UnlistedTag />
        <ListedBadges item={{ badges: ["official", "verified"] } as MarketplaceItem} />
      </div>,
    );
  }

  it("have the height and the corner of a Tag, whoever draws them", async () => {
    const screen = await drawn();
    const of = (text: string | RegExp) => {
      const tag = screen.getByText(text).first().element().parentElement;
      if (!tag) throw new Error(`no label ${String(text)}`);
      return tag;
    };
    const reference = getComputedStyle(of("reference"));
    const heightOf = (tag: HTMLElement) => tag.getBoundingClientRect().height;
    for (const label of [/^Official$/, "Community", "Not listed", /^Verified$/]) {
      const tag = of(label);
      expect(heightOf(tag)).toBe(heightOf(of("reference")));
      expect(getComputedStyle(tag).borderTopLeftRadius).toBe(reference.borderTopLeftRadius);
      expect(getComputedStyle(tag).borderTopLeftRadius).not.toBe("9999px");
      expect(getComputedStyle(tag).borderTopWidth).toBe("1px");
      expect(getComputedStyle(tag).borderTopStyle).toBe("solid");
    }
  });
});

// The five labels that were drawn by hand as pills: the same Tag, with the tone they already had.
describe("the other labels of the extension screens", () => {
  const preview: ExtensionPreview = {
    ...emptyPreview,
    workflows: [
      {
        file: "src/thank.workflow.ts",
        label: "Thank",
        extension: null,
        event: null,
        schedule: null,
        added: true,
        drawn: null,
      },
    ],
    env: [{ name: "STRIPE_SECRET_KEY", secret: true }],
  };
  const service = {
    extension: "acme--stripe",
    extensionName: "Stripe",
    service: "mailer",
    brought: null,
    allowed: true,
    who: null,
    options: [],
    unanswered: [],
    on: true,
    fresh: true,
  };

  async function drawn() {
    await showLanguage("en");
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    client.setQueryData(getListExtensionsQueryKey(), { extensions: [] });
    let release = () => {};
    const installing = trackInstall(
      "acme/stripe#",
      () => new Promise<void>((resolve) => (release = resolve)),
    );
    const screen = await render(
      <QueryClientProvider client={client}>
        <Tag>reference</Tag>
        <InstallingTag item={{ repository: "acme/stripe", path: "" } as MarketplaceItem} />
        <ServiceRows rows={[service]} onAllow={() => {}} disabled={false} />
        <BringsPane
          preview={{ ...preview, workflows: [{ ...preview.workflows[0]!, event: "Paid" }] }}
          pick={{ group: "workflows", key: "/src/thank.workflow.ts" }}
        />
        <BringsPane preview={preview} pick={{ group: "env", key: "STRIPE_SECRET_KEY" }} />
        <HiddenExtension
          projectId="p"
          branch="dev"
          hidden={{ extension: "acme--stripe", reason: "modified", version: "1.0.0" }}
        />
      </QueryClientProvider>,
    );
    return { screen, release: () => (release(), installing) };
  }

  it("have the height, the corner and the border of a Tag, in their own tone", async () => {
    const { screen, release } = await drawn();
    const of = (text: string | RegExp) => {
      const tag = screen.getByText(text).first().element().parentElement;
      if (!tag) throw new Error(`no label ${String(text)}`);
      return tag;
    };
    const reference = of("reference");
    const labels = [
      [/^Installing/, "waiting"],
      [/^New$/, "waiting"],
      [/^On each/, "waiting"],
      [/^secret$/, null],
      [/^not official$/, "waiting"],
    ] as const;
    for (const [label, tone] of labels) {
      const tag = of(label);
      expect(tag.getBoundingClientRect().height).toBe(reference.getBoundingClientRect().height);
      const style = getComputedStyle(tag);
      expect(style.borderTopLeftRadius).toBe(getComputedStyle(reference).borderTopLeftRadius);
      expect(style.borderTopLeftRadius).not.toBe("9999px");
      expect(style.borderTopWidth).toBe("1px");
      expect(style.borderTopStyle).toBe("solid");
      if (tone) expect(tag.className).toContain(`text-status-${tone}`);
      else expect(tag.className).toContain("text-muted-foreground");
    }
    await release();
  });
});
