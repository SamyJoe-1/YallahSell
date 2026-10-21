import Link from "next/link";
import type { StoreCopy } from "@/lib/store.copy";
import { ArrowIcon } from "./icons";

/** The dark "cart → checkout → done" band above the cart and checkout pages. */
export function CheckoutSteps({ copy, step, store }: { copy: StoreCopy; step: 0 | 1 | 2; store: string }) {
  const steps = [
    { label: copy.stepCart, href: `/s/${store}/cart` },
    { label: copy.stepCheckout, href: `/s/${store}/checkout` },
    { label: copy.stepDone },
  ];
  return (
    <div className="st-steps">
      <div className="st-wrap st-steps-in">
        {steps.map((s, i) => (
          <span key={s.label} className="st-step" aria-current={i === step ? "step" : undefined}>
            {i > 0 ? <ArrowIcon size={18} className="st-step-sep" /> : null}
            {s.href && i < step ? <Link href={s.href}>{s.label}</Link> : <span>{s.label}</span>}
          </span>
        ))}
      </div>
    </div>
  );
}
