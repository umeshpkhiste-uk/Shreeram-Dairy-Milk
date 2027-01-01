/** Where to go after sign-in: only a page of this site, never the address of another one. */
export function safeNext(next: string | null | undefined): string {
  const here = 'http://here.invalid';
  // Parsed as a browser does, so "//other.com", "/\\other.com" and hidden tabs are caught too.
  if (!next?.startsWith('/') || !URL.canParse(next, here)) return '/';
  const url = new URL(next, here);
  return url.origin === here && !url.pathname.startsWith('//') ? url.pathname + url.search : '/';
}
