## An image or another binary file

| Cond. | Expected                                                                                                                  | Status and test                |
| ----- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| N     | An image is drawn with its size; any file downloads. An image is replaced by one of its type, as a draft, and taken back. | covered: `web/editor.test.tsx` |
| B     | A new version has its own address; a deleted or moved image is shown for what it is.                                      | covered: `web/editor.test.tsx` |
| I     | Another type, or more than 2 MB, is refused.                                                                              | covered: `web/editor.test.tsx` |
| C     | A draft the branch has passed offers "Keep yours" or the one of the branch.                                               | covered: `web/editor.test.tsx` |
| E     | An image the browser cannot draw says so.                                                                                 | covered: `web/editor.test.tsx` |
