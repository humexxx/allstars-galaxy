const LOL_CDN = "https://static.lolesports.com";
const RESIZER = "https://am-a.akamaihd.net/image";
/** The same disc `espnImage` serves: sharp on a phone's screen at 32px. */
const DEFAULT_SIZE = 96;

/**
 * A LoL team's logo at the size it is drawn, through the resizer lolesports.com
 * serves its own through: the originals run to 500 KB for a disc under 40px.
 *
 * The feed publishes logos as http://, which costs a redirect each and is mixed
 * content on the https site, so any URL comes back https. One from another host
 * is otherwise untouched.
 */
export function lolImage(src: string | undefined, size = DEFAULT_SIZE): string | undefined {
  const url = src?.replace(/^http:\/\//, "https://");
  if (!url?.startsWith(`${LOL_CDN}/`)) return url;
  return `${RESIZER}?resize=${size}:&f=${encodeURIComponent(url)}`;
}
