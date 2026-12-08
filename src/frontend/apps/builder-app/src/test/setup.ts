/**
 * Vitest setup: starts i18next for every test, in English (the source language), so components rendered in a test
 * show the same texts whatever the app's default language is.
 */
import i18n from "@/i18n";

await i18n.changeLanguage("en");
