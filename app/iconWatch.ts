import type { Bookmark } from "./model";

export type IconWatch = Record<number, { url: string }>;

export const maxIconPolls = 12;

// Only public/private bookmarks expose a URL on the board, so password-locked
// items never enter the client watch list.
export function watchSavedIcon(saved: Bookmark): IconWatch[number] | null {
  return saved.icon || !saved.url ? null : { url: saved.url };
}

export function activeIconWatches(watch: IconWatch, bookmarks: Bookmark[]): IconWatch {
  const active: IconWatch = {};
  for (const [id, entry] of Object.entries(watch)) {
    const item = bookmarks.find((b) => b.id === Number(id));
    if (item && item.url === entry.url && !item.icon) active[Number(id)] = entry;
  }
  return active;
}

export function mergeIcons(
  bookmarks: Bookmark[],
  icons: Record<string, string>,
  watch: IconWatch,
): Bookmark[] | null {
  let changed = false;
  const merged = bookmarks.map((item) => {
    const icon = icons[item.id];
    if (!icon || item.icon || watch[item.id]?.url !== item.url) return item;
    changed = true;
    return { ...item, icon };
  });
  return changed ? merged : null;
}
