/** Ids travel in the web address, which is refused somewhere above 600 of them. */
export function inGroups(ids: string[], size = 200): string[][] {
  return Array.from({ length: Math.ceil(ids.length / size) }, (_, i) =>
    ids.slice(i * size, (i + 1) * size),
  );
}
