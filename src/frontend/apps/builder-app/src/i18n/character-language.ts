/**
 * A character can have its own interface language, saved with it (its story's `interfaceLanguage` field, like the
 * portrait frame: it travels with the builder's Save, character files and other servers). On that character's
 * pages (builder, sheet, play sheet, battle) its language wins over the app language; elsewhere the app language
 * is shown again.
 */
import type { QueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { normalizeLanguage, setCharacterLanguage, type Language } from "./index";

export const CHARACTER_LANGUAGE_FIELD = "interfaceLanguage";

type Story = { fields: Record<string, string> };
export const storyKey = (characterId: string) => ["builder", characterId, "story"];
export const fetchStory = (characterId: string) => apiClient.get<Story>(`/api/characters/${characterId}/story`);

const GUID = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
const CHARACTER_PAGE = new RegExp(`^/(?:characters|battle)/(${GUID})(?:/|$)`);

/** the character a page belongs to: /characters/<id>[/sheet|/play|/builder|…] and /battle/<id> */
export function characterIdOf(pathname: string): string | null {
  return CHARACTER_PAGE.exec(pathname)?.[1] ?? null;
}

export function characterLanguageOf(story: Story | undefined): Language | null {
  return normalizeLanguage(story?.fields?.[CHARACTER_LANGUAGE_FIELD]);
}

type Router = {
  state: { location: { pathname: string } };
  subscribe: (listener: (state: { location: { pathname: string } }) => void) => unknown;
};

/** follows the pages the router shows and the characters' saved stories, and sets the language to show */
export function watchCharacterLanguage(router: Router, queryClient: QueryClient) {
  let current: string | null = null;
  const fromCache = (id: string) => characterLanguageOf(queryClient.getQueryData<Story>(storyKey(id)));

  function open(pathname: string) {
    const id = characterIdOf(pathname);
    if (id === current) return;
    current = id;
    if (!id) {
      setCharacterLanguage(null);
      return;
    }
    setCharacterLanguage(fromCache(id));
    // a locked character's story can be refused: its pages then stay in the app language
    queryClient.fetchQuery({ queryKey: storyKey(id), queryFn: () => fetchStory(id) }).catch(() => {});
  }

  // the story was loaded, or saved with another language
  queryClient.getQueryCache().subscribe((event) => {
    if (!current) return;
    const key = event.query.queryKey;
    if (key[0] === "builder" && key[1] === current && key[2] === "story") setCharacterLanguage(fromCache(current));
  });

  open(router.state.location.pathname);
  router.subscribe((state) => open(state.location.pathname));
}
