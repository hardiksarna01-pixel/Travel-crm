/** The address customer links use. Netlify also serves every deploy at its own frozen address, and staff can end up working there.
 *  Previews and branch deploys return '' because they can have their own database, where the main site would not find the link. */
export function mainAddress(ctx?: { site?: { url?: string }; deploy?: { context?: string } }) {
  if (ctx?.deploy?.context !== 'production' || !ctx.site?.url) return ''
  try { return `https://${new URL(ctx.site.url).host}` } catch { return '' }
}
