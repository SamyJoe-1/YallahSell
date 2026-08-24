"use client";

import * as React from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { DatePicker } from "@/components/ui/DatePicker";
import { Pill } from "@/components/table/cells";
import { useI18n } from "@/lib/i18n";
import { notify } from "@/lib/notify";
import { cn } from "@/lib/cn";
import { Avatar, Card, CardButton, RelativeTime } from "./ui";
import {
  logOrderContact,
  type ContactChannel,
  type ContactResult,
  type OrderContactRow,
  type OrderDetail,
} from "@/lib/api/orders";

/**
 * Calls.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * A SHORT SCROLLING LIST, ONE ROW PER CALL — NOT A STACK
 * ═════════════════════════════════════════════════════════════════════════════
 * An order can carry nine call attempts before it auto-cancels. An overlapping
 * "deck of cards" was tried here to save vertical space and it was a mistake:
 * the header content (icon + status pill + timestamp) is wider than the sliver
 * an overlapped card leaves visible, so resting rows collided with the one on
 * top of them. A plain list at a capped height that scrolls gets the same
 * space budget without ever drawing two rows over each other.
 *
 * The NEWEST call sorts first (`occurredAt DESC`), so it is always the top row
 * without any special-casing in this file.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHY THE RESULT BUTTONS CHANGE WITH THE CHANNEL
 * ═════════════════════════════════════════════════════════════════════════════
 * A phone call is answered or it is not. A WhatsApp message is neither — it was
 * SENT, and whether it is answered is unknown for hours. Those are different
 * facts and the database models them as different values, so the dialog offers
 * "Not answered" (red) on a call and "Sent" (amber) on a message. Amber, not
 * red, because a sent message is not a failure — it does not burn the
 * no-answer streak and does not move the order towards auto-cancellation.
 */

const CHANNELS: ContactChannel[] = ["phone", "whatsapp", "email"];

const RESULT_TONE: Record<ContactResult, "success" | "danger" | "warning"> = {
  answered: "success",
  no_answer: "danger",
  sent: "warning",
};

/** Left edge + tint per result. The colour IS the scanning cue on the stack. */
const CARD_SKIN: Record<ContactResult, string> = {
  answered: "border-s-success bg-success/[0.06]",
  no_answer: "border-s-danger bg-danger/[0.06]",
  sent: "border-s-warning bg-warning/[0.06]",
};

/**
 * The two call-count badges in the card header.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ TWO WIDGETS, AND THE SECOND ONE APPEARS ONLY ONCE THERE IS SOMETHING TO SAY
 * ═════════════════════════════════════════════════════════════════════════════
 * At zero calls there is no streak to report, so only "0 calls" shows, in a
 * neutral tone — a streak badge reading "0/9" beside it is a number with
 * nothing behind it yet. From the first call onward both badges show, and the
 * COUNT badge switches to the brand colour: it has stopped being a placeholder
 * and started being a fact about this order.
 *
 * The streak badge's colour is not a straight severity ramp — it answers "is
 * the no-answer streak actively getting worse RIGHT NOW", not just "how big is
 * it":
 *
 *   1–3   warning   normal — most orders take a few attempts.
 *   > 3   success   ...UNLESS the most recent contact logged is itself a miss,
 *         danger    in which case it is not resolved, it is still failing.
 *
 * That "unless" matters because  does not reset on a SENT
 * message — only on an answered call. An order can sit at streak=4 (four
 * missed calls) and then get a WhatsApp message sent to it; the streak number
 * does not move, but the situation is no longer "still ringing and getting
 * nowhere", it is "found another channel", and green says so. If the very
 * next contact is ALSO a miss, the streak is live and red is correct.
 */
function CallCountWidgets({ order }: { order: OrderDetail }) {
  const { t } = useI18n();

  // callAttempts === 0: nothing to say yet. One neutral pill, alone.
  if (order.callAttempts === 0) {
    return <Pill tone="neutral">{t("orders.callCount", { n: 0 })}</Pill>;
  }

  // The RAW streak, exactly as the backend reports it — "{n}/9", ALWAYS
  // rendered once there has been at least one call. Hiding this pill at
  // streak === 0 read as the widget silently vanishing the moment a streak
  // resolved, which is confusing precisely when it matters most — right after
  // an agent finally gets an answer. Showing "0/9" in a neutral tone is the
  // unambiguous version of the same fact.
  const streak = order.noAnswerStreak;
  const latest = order.contacts[0]?.result ?? null;

  const streakTone: "neutral" | "warning" | "success" | "danger" =
    streak === 0
      ? "neutral"
      : streak > 3
        ? latest === "no_answer"
          ? "danger"
          : "success"
        : "warning";

  return (
    <>
      <Pill tone="info">{t("orders.callCount", { n: order.callAttempts })}</Pill>
      <Pill tone={streakTone} title={t("orders.noAnswerStreak")}>
        {t("orders.streakCount", { n: streak })}
      </Pill>
    </>
  );
}

export function CallsCard({
  order,
  onLogged,
}: {
  order: OrderDetail;
  onLogged: () => Promise<void> | void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = React.useState(false);

  return (
    <>
      <Card
        title={t("orders.calls")}
        actions={
          <>
            <CallCountWidgets order={order} />
            {order.can.logContact && (
              <CardButton onClick={() => setOpen(true)}>
                {t("orders.addCall")}
              </CardButton>
            )}
          </>
        }
      >
        {order.contacts.length === 0 ? (
          <p className="py-8 text-center text-sm text-[var(--text-muted)]">
            {t("orders.noCalls")}
          </p>
        ) : (
          <ul className="max-h-72 space-y-1.5 overflow-y-auto">
            {order.contacts.map((c) => (
              <CallCard key={c.id} contact={c} />
            ))}
          </ul>
        )}
      </Card>

      {/* Mounted on open, so the dialog's own state is fresh every time and
          needs no reset effect. */}
      {open && (
        <AddCallDialog
          onClose={() => setOpen(false)}
          orderId={order.id}
          onLogged={onLogged}
        />
      )}
    </>
  );
}

/**
 * One call, one row. Always fully visible — no stacking, no overlap, no
 * hover-to-reveal.
 *
 * A previous version stacked these as an overlapping deck to save vertical
 * space. It did not work: at this card's width the header row alone (icon +
 * status pill + relative time) is wider than the visible sliver an overlapped
 * card leaves behind, so the resting cards' text collided with the one on top
 * of them — unreadable, not merely tight. A short scrolling list at a fixed
 * max-height (the container caps at 72 units and scrolls) gets the same
 * space-saving goal without ever asking two rows to occupy the same pixels.
 */
function CallCard({ contact }: { contact: OrderContactRow }) {
  const { t } = useI18n();

  return (
    <li
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[var(--radius-md)] border border-[var(--border)] border-s-4 px-3 py-2",
        CARD_SKIN[contact.result],
      )}
    >
      {/* Icon alone was ambiguous — the phone and WhatsApp glyphs read the same
          at 14px in a busy row. The word settles it in the same glance. */}
      <span className="flex items-center gap-1 text-xs font-medium text-[var(--text-muted)]">
        <ChannelIcon channel={contact.channel} />
        {t(`orders.channel.${contact.channel}`)}
      </span>
      <Pill tone={RESULT_TONE[contact.result]}>
        {t(`orders.result.${contact.result}`)}
      </Pill>

      {contact.note && (
        <span className="min-w-0 flex-1 truncate text-xs text-[var(--text)]" title={contact.note}>
          {contact.note}
        </span>
      )}

      <span className="ms-auto flex shrink-0 items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
        <Avatar name={contact.agentLabel} size={16} />
        {contact.agentLabel ?? t("orders.systemActor")}
        <span className="whitespace-nowrap">
          · <RelativeTime value={contact.occurredAt} />
        </span>
      </span>
    </li>
  );
}

/**
 * Log a call.
 *
 * Two big buttons and nothing else on the deciding row: this dialog is opened
 * with a phone still at the agent's ear, and the whole interaction should be
 * one glance and one click. The channel chips above it default to Phone, which
 * is what the overwhelming majority of these are.
 */
function AddCallDialog({
  onClose,
  orderId,
  onLogged,
}: {
  onClose: () => void;
  orderId: string;
  onLogged: () => Promise<void> | void;
}) {
  const { t } = useI18n();

  const [channel, setChannel] = React.useState<ContactChannel>("phone");
  /**
   * WHICH SIDE was chosen, not which value — and NULL until the agent actually
   * picks one.
   *
   * The two tiles mean "it went well" and "it did not" (phone), or "it went
   * well" and "just sent, no answer yet" (whatsapp/email), and what those map
   * to depends on the channel. Storing the SIDE and deriving the value means
   * an illegal pair (phone + sent) cannot be represented at all.
   *
   * ▲ NO DEFAULT SELECTION. The channel defaults to Phone because that is what
   * the overwhelming majority of these are — but the RESULT is never guessed:
   * an agent who opens this dialog and clicks Confirm without looking must not
   * be able to log "Answered" by accident. Confirm stays disabled until one of
   * the two tiles is actually clicked.
   */
  const [positive, setPositive] = React.useState<boolean | null>(null);
  const [note, setNote] = React.useState("");
  // Defaults to now and stays editable — an agent logging this morning's call
  // after lunch must be able to say so.
  const [when, setWhen] = React.useState<string | undefined>(() =>
    new Date().toISOString(),
  );
  const [busy, setBusy] = React.useState(false);

  // Only a PHONE call can be missed. Every other channel's negative tile is
  // "Sent" — a message that has not been answered, not a failure — and NEVER
  // burns the no-answer streak (see order-mutations.service.ts: only
  // `no_answer` on `phone` moves it).
  const negative: ContactResult = channel === "phone" ? "no_answer" : "sent";
  const result: ContactResult | null =
    positive === null ? null : positive ? "answered" : negative;

  const submit = async (): Promise<void> => {
    if (result === null) return;
    setBusy(true);
    try {
      await logOrderContact({
        orderId,
        channel,
        result,
        note: note || undefined,
        occurredAt: when,
      });
      notify.success(t("orders.contactLogged"));
      await onLogged();
      onClose();
    } catch (e) {
      notify.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      size="md"
      title={t("orders.addCall")}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button
            onClick={() => void submit()}
            loading={busy}
            disabled={result === null}
          >
            {t("common.confirm")}
          </Button>
        </div>
      }
    >
      {/* Same chip component as "Sale type" on the product form — one visual
          vocabulary for "pick one of a small closed set". */}
      <div role="radiogroup" aria-label={t("orders.channel")} className="flex flex-wrap gap-2">
        {CHANNELS.map((c) => {
          const on = channel === c;
          return (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setChannel(c)}
              className={cn(
                "inline-flex items-center gap-2 rounded-[var(--radius-md)] border px-3.5 py-2 text-sm font-medium transition-colors",
                on
                  ? "border-success bg-success/10 text-[var(--text-strong)]"
                  : "border-[var(--border)] text-[var(--text)] hover:border-[var(--color-primary)] hover:bg-[var(--surface-muted)]",
              )}
            >
              <span
                className={cn(
                  "flex h-4 w-4 items-center justify-center rounded-full border",
                  on ? "border-success bg-success text-white" : "border-[var(--border)]",
                )}
                aria-hidden="true"
              >
                {on && (
                  <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none">
                    <path
                      d="m5 13 4 4L19 7"
                      stroke="currentColor"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                )}
              </span>
              <ChannelIcon channel={c} />
              {t(`orders.channel.${c}`)}
            </button>
          );
        })}
      </div>

      {/* Every channel gets both tiles now — only PHONE's negative tile means
          "missed"; every other channel's means "sent, no answer yet". Neither
          tile starts selected; see the note on `positive` above. */}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <ResultTile
          tone="success"
          selected={result === "answered"}
          onClick={() => setPositive(true)}
          label={t("orders.result.answered")}
        />
        <ResultTile
          tone={negative === "sent" ? "warning" : "danger"}
          selected={positive === false}
          onClick={() => setPositive(false)}
          label={t(`orders.result.${negative}`)}
        />
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
            {t("orders.callWhen")}
          </span>
          <DatePicker mode="datetime" value={when} onChange={setWhen} />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-[var(--text-muted)]">
            {t("orders.noteOptional")}
          </span>
          <input
            value={note}
            maxLength={1000}
            onChange={(e) => setNote(e.target.value)}
            className="h-11 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--text)]"
          />
        </label>
      </div>
    </Modal>
  );
}

/** One of the two big decision buttons. Colour carries the meaning. */
function ResultTile({
  tone,
  selected,
  onClick,
  label,
  className,
}: {
  tone: "success" | "danger" | "warning";
  selected: boolean;
  onClick: () => void;
  label: string;
  className?: string;
}) {
  const skins: Record<string, { on: string; off: string }> = {
    success: {
      on: "border-success bg-success text-white shadow-lg shadow-success/25",
      off: "border-success/40 bg-success/10 text-success hover:bg-success/20",
    },
    danger: {
      on: "border-danger bg-danger text-white shadow-lg shadow-danger/25",
      off: "border-danger/40 bg-danger/10 text-danger hover:bg-danger/20",
    },
    warning: {
      on: "border-warning bg-warning text-white shadow-lg shadow-warning/25",
      off: "border-warning/40 bg-warning/10 text-warning hover:bg-warning/20",
    },
  };
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onClick}
      className={cn(
        "flex h-24 items-center justify-center rounded-[var(--radius-lg)] border-2 text-base font-bold transition",
        selected ? skins[tone].on : skins[tone].off,
        // Scale on selection so the choice is obvious at a glance from across a
        // call-centre desk, not just by hue.
        selected ? "scale-[1.02]" : "",
        className,
      )}
    >
      {label}
    </button>
  );
}

function ChannelIcon({ channel }: { channel: ContactChannel }) {
  const common = { className: "h-3.5 w-3.5", fill: "none", viewBox: "0 0 24 24" };
  if (channel === "whatsapp") {
    return (
      <svg {...common} aria-hidden="true">
        <path
          d="M3 21l1.6-4.6A8.4 8.4 0 1 1 8 20.3L3 21z"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (channel === "email") {
    return (
      <svg {...common} aria-hidden="true">
        <path
          d="M3 6h18v12H3zM3 7l9 6 9-6"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg {...common} aria-hidden="true">
      <path
        d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1.1 1A16 16 0 0 1 4 5.1 1 1 0 0 1 5 4z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}
