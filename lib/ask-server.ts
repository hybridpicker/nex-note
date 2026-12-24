/**
 * Asks a route of the app. Null when there is no server behind it: the bundled iPad app answers
 * every path without a file extension with its own page and status 200, so a success alone proves
 * nothing. No route of the app answers with a page.
 */
export async function askServer(
  path: string,
  init?: RequestInit,
  fetchImpl: (path: string, init?: RequestInit) => Promise<Response> = fetch,
): Promise<Response | null> {
  const response = await fetchImpl(path, init);
  return response.ok && /^text\/html\b/i.test(response.headers.get('content-type') ?? '') ? null : response;
}
