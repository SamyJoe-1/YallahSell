import type { Metadata } from "next";
import { HomePageBody, homeMetadata } from "@/components/home/HomePageBody";

export const metadata: Metadata = homeMetadata("en");

// ISR ceiling, not the refresh mechanism. Admin writes push to
// /api/revalidate (see StorefrontPublisherService), which marks the `catalog`
// tag stale and regenerates this page in the background within seconds of a
// Save. This number is what happens if that push never arrives — it used to be
// 60s, which meant re-rendering the homepage 1,440 times a day for a catalog
// that changes a few dozen times a week.
export const revalidate = 3600;

export default async function HomePage() {
  return <HomePageBody locale="en" />;
}
