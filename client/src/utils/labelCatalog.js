// Tags (labels) shown on a chat or contact are copies of { id, name, color }. After a tag is renamed, recoloured or
// deleted in Manage Tags, refresh the copies the screen already holds from the fresh list: current name and colour,
// deleted tags dropped, order kept. The server already returns current names (database plan 5.2); this only fixes what
// is on screen until the next reload.
export function syncLabelNames(selected, catalog) {
    if (!Array.isArray(selected)) return [];
    const byId = new Map((catalog || []).map((l) => [l.id, l]));
    return selected
        .filter((l) => l && byId.has(l.id))
        .map((l) => { const c = byId.get(l.id); return { id: c.id, name: c.name, color: c.color }; });
}
