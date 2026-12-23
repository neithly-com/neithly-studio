# 0038. The vocabulary of the console

Date: 20 December 2026. Status: accepted on 20 December 2026 and applied (#623). The glossary of
`docs/dev/translations.md` is the reference; this record says why its words were chosen.

## Context

The console used several words for one thing, and words that read oddly in French ("Couper",
"Baux"). A list of alternatives was weighed for each, word by word.

## Decision

| Before                                          | Now (English / French)        | Why                                                               |
| ----------------------------------------------- | ----------------------------- | ----------------------------------------------------------------- |
| personal settings                               | Preferences / Préférences     | An "Account" tab may come later                                   |
| parts of a workflow (« parties », « éléments ») | node / nœud                   | "Element" stays what a project holds                              |
| « Couper », « désactivé » (French only)         | Suspendre                     | `état:désactivé` still reads in a search; English keeps "Disable" |
| Content (« Contenu ») in test mode              | payload / charge utile        | One word everywhere                                               |
| leases (« baux »)                               | reserved runs / runs réservés | Says what it is: a run a worker holds                             |
| —                                               | action / action               | The operations a node can do                                      |

**Kept as they are**: Retry (Réessayer), Resume (Reprendre), Relaunch (Relancer), Overview (Aperçu),
Monitoring, MCD, slug, revision, and the English words run, workflow and commit, which stay in
English in French: they are the words of the developers who use the tool.

## Consequences

- A new word of the interface is checked against the glossary first, and added there if new.
- A change of a word changes the glossary, this record if it is one of the words above, and the
  English and French texts together.
