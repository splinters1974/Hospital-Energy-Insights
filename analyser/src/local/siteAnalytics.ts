/** Analytics for the public analyser. Sends fixed event names and fixed labels only, never meter data,
 *  file names, results or anything derived from a customer's files. Does nothing at all where the site's
 *  analytics script is absent (customer dashboards, offline copies, blocked by the browser) or switched off. */
type Params = Record<string, string>;
export function track(name: string, params: Params = {}): void {
  try {
    const a = (window as unknown as { siteAnalytics?: { track: (n: string, p: Params) => void } }).siteAnalytics;
    if (a) a.track(name, { tool_id: 'hh_analyser', ...params });
  } catch { /* analytics must never break the analyser */ }
}
