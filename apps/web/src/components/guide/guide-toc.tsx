import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { guideLink } from "#src/components/guide/guide";
import { type GuidePage } from "#src/components/guide/guide-pages";
import { cn } from "#src/lib/utils";

export interface Heading {
  id: string;
  level: number;
  text: string;
}

/** The last heading that went past the top of the page: the section being read. */
function useReading(headings: Heading[]) {
  const [reading, setReading] = useState(headings[0]?.id);
  useEffect(() => {
    const read = () => {
      const bottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      const past = headings.filter(
        ({ id }) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) < 120,
      );
      // At the end of the page, a last section too short to reach the top is the one read.
      const current = bottom && window.scrollY > 0 ? headings.at(-1) : past.at(-1);
      setReading((current ?? headings[0])?.id);
    };
    read();
    window.addEventListener("scroll", read, { passive: true });
    return () => window.removeEventListener("scroll", read);
  }, [headings]);
  return reading;
}

/** « On this page »: the sections of the page, the one being read marked. */
export function GuideToc({ page, headings }: { page: GuidePage; headings: Heading[] }) {
  const { t } = useTranslation("shell");
  const reading = useReading(headings);
  const navigate = useNavigate();
  if (headings.length === 0) return null;
  return (
    <nav aria-label={t("help.onThisPage")} className="text-[0.8125rem]">
      <p className="pb-2 font-medium">{t("help.onThisPage")}</p>
      <ul>
        {headings.map((heading) => (
          <li key={heading.id}>
            {/* A plain link: the router's would call every one of them « page », its own page. */}
            <a
              href={`#${heading.id}`}
              onClick={(event) => {
                if (event.ctrlKey || event.metaKey || event.shiftKey) return;
                event.preventDefault();
                void navigate(guideLink(page, heading.id));
              }}
              aria-current={heading.id === reading ? "location" : undefined}
              className={cn(
                "block border-l py-1 pr-2 pl-3",
                heading.level > 2 && "pl-6",
                heading.id === reading
                  ? "border-l-2 border-primary text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {heading.text}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
