import "#src/styles.css";
import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";

import { TierBadge, UnlistedTag } from "#src/components/extensions/extension-look";
import type { MarketplaceItem } from "#src/components/extensions/listing";
import { ListedBadges } from "#src/components/extensions/marketplace";
import { Tag } from "#src/components/ui/tag";
import { showLanguage } from "#src/i18n/i18n";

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
