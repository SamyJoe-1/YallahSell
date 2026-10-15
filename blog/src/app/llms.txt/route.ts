import { llmsTxt } from "@/lib/feeds";

export const revalidate = 3600;
export function GET() {
  return llmsTxt();
}
