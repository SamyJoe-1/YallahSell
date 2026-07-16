"use client";

import { usePathname } from "next/navigation";
import { Card, CardBody, CardTitle, CardDescription } from "@/components/ui/Card";

/**
 * Placeholder for dashboard routes that exist in the sidebar but whose pages
 * haven't been built yet — keeps navigation demoable instead of 404ing.
 * Each real page replaces this by simply creating its own route folder.
 */
export default function ComingSoonPage() {
  const pathname = usePathname();
  return (
    <div className="mx-auto max-w-xl pt-10">
      <Card>
        <CardBody className="space-y-2 text-center">
          <p className="text-4xl">🚧</p>
          <CardTitle>Coming soon</CardTitle>
          <CardDescription>
            <code className="font-mono text-[12px]">{pathname}</code> is on the roadmap — this
            route is wired into the shell and ready for its page.
          </CardDescription>
        </CardBody>
      </Card>
    </div>
  );
}
