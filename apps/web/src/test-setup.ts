import { showLanguage } from "#src/i18n/i18n";
import { resetTestPreferences, TEST_LANGUAGE } from "#src/test-language";

// Also where a test renders one component without the app. The files share the storage of the
// browser: what the one before chose, its language too, is not kept.
resetTestPreferences();
await showLanguage(TEST_LANGUAGE);

// The tests run as in the desktop application, where Local is (ADR 0054); a test of the browser
// removes the door (`delete window.desktop`).
(window as { desktop?: unknown }).desktop = {
  local: {
    folder: async () => "/home/me/boutique",
    choose: async () => "/home/me/boutique",
    status: async () => undefined,
    start: async () => undefined,
    stop: async () => undefined,
    onStatus: () => () => {},
  },
};
