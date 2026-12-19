// Character URLs: #/character/<id>. The router matches the first part ("character").
export const characterHref = (id: string) => `#/character/${encodeURIComponent(id)}`;

export function characterIdFromHash(hash: string): string | undefined {
  const m = /^#\/?character\/([^/?]+)/.exec(hash);
  return m ? decodeURIComponent(m[1]) : undefined;
}
