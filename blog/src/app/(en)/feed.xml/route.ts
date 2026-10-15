import { rssFeed } from "@/lib/feeds";

export const revalidate = 3600;
export function GET() {
  return rssFeed("en");
}
