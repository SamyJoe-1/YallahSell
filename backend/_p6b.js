const fs=require('fs');
function ed(p,pairs){let s=fs.readFileSync(p,'utf8');const c=s.includes('\r\n');s=s.replace(/\r\n/g,'\n');for(const [a,b] of pairs){if(!s.includes(a))throw new Error('NF '+p+': '+a.slice(0,70));s=s.replace(a,()=>b);}fs.writeFileSync(p,c?s.replace(/\n/g,'\r\n'):s);}
ed('src/subscriptions/subscriptions.service.ts',[
["type ChargeRow = Prisma.AgencySubscriptionCharge extends never ? never : Prisma.AgencySubscriptionChargeGetPayload<object>;","type ChargeRow = Prisma.AgencySubscriptionChargeGetPayload<object>;"],
["  nextExpiry,\n  parseYmd,","  nextExpiry,\n  parseYmd,\n  stageFor,"],
["      const stage = stageOf(daysLeft(","      const stage = stageFor(daysLeft("],
["\nfunction stageOf(left: number): number {\n  if (left < 0) return 4;\n  if (left === 0) return 3;\n  if (left <= 3) return 2;\n  if (left <= 7) return 1;\n  return 0;\n}\n",""]]);
// notification types
ed('src/notifications/notifications.types.ts',[
["  | 'invoice.wallet_reset'\n","  | 'invoice.wallet_reset'\n  // ── Agency subscriptions (131). `submitted` is staff-facing; the rest are\n  //    addressed to the one agency. ────────────────────────────────────────\n  | 'invoice.subscription_submitted'\n  | 'invoice.subscription_approved'\n  | 'invoice.subscription_rejected'\n  | 'invoice.subscription_due'\n  | 'invoice.subscription_expired'\n"],
["  'invoice.wallet_reset': { permission: null, addressed: true },","  'invoice.wallet_reset': { permission: null, addressed: true },\n  'invoice.subscription_submitted': { permission: 'subscriptions.manage' },\n  'invoice.subscription_approved': { permission: null, addressed: true },\n  'invoice.subscription_rejected': { permission: null, addressed: true },\n  'invoice.subscription_due': { permission: null, addressed: true },\n  'invoice.subscription_expired': { permission: null, addressed: true },"]]);
ed('../frontend/src/components/shell/NotificationsPanel.tsx',[
["  \"invoice.wallet_reset\": \"refresh\",","  \"invoice.wallet_reset\": \"refresh\",\n  \"invoice.subscription_submitted\": \"wallet\",\n  \"invoice.subscription_approved\": \"check\",\n  \"invoice.subscription_rejected\": \"x\",\n  \"invoice.subscription_due\": \"bell\",\n  \"invoice.subscription_expired\": \"bell\","]]);
ed('src/activity/activity.types.ts',[
["  | 'agency.detached'\n","  | 'agency.detached'\n  | 'agency.subscription_created'\n  | 'agency.subscription_updated'\n  | 'agency.subscription_closed'\n  | 'agency.subscription_approved'\n  | 'agency.subscription_rejected'\n"]]);
