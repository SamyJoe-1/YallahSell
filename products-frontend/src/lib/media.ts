/**
 * The product gallery holds images AND videos (the dashboard accepts MP4/WebM
 * on the same list). Nothing marks a URL as a video except its extension, so
 * every surface that renders a gallery entry asks here before choosing between
 * `<img>` and `<video>` — an `<img>` pointed at an MP4 is the broken tile.
 */
const VIDEO_EXT = /\.(mp4|webm|mov|m4v)(\?.*)?(#.*)?$/i;

export function isVideoUrl(url: string | null | undefined): boolean {
  return !!url && VIDEO_EXT.test(url);
}
