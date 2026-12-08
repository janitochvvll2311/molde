// Utilidad pura sobre el árbol de pestañas de un documento de Google Docs.

export function findTab(tabs, titleOrId) {
  for (const t of tabs ?? []) {
    if (t.tabProperties?.title === titleOrId || t.tabProperties?.tabId === titleOrId) return t;
    const c = findTab(t.childTabs, titleOrId);
    if (c) return c;
  }
  return null;
}
