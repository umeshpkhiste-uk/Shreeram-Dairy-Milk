/** What to show a worker: the browser's own words for a dead connection mean nothing to them. */
export function errorMessage(error: unknown): string {
  const message = (error as { message?: string } | null)?.message ?? String(error);
  return /failed to fetch|networkerror|load failed|timed out|timeouterror/i.test(message)
    ? 'No internet connection.'
    : message;
}
