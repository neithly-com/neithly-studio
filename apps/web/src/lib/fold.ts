/**
 * Without its accents and in lower case, as every search of the console compares words: « Écrit »
 * is found by « ecrit ». Only the combining marks go: a `^` or a backtick typed is kept.
 */
export const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
