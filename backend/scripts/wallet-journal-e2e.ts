/**
 * 078 wallet journal — END-TO-END CHECK through the real Nest services against
 * the real local database, inside ONE transaction that is ROLLED BACK at the
 * end: no merchant's money moves, nothing is left behind.
 *
 *   npx ts-node -r tsconfig-paths/register scripts/wallet-journal-e2e.ts [merchantId]
 *
 * Walks a merchant's wallet through every path that moves the available
 * balance, and after EVERY step asserts:
 *   • exactly one new journal row was written, with the right event and change;
 *   • its balance_after equals the live wallet_rollup.withdrawn_base;
 *   • the chain is unbroken (each row = previous + its change).
 * Then builds the statement for the window those steps fall in and asserts
 * opening + credits + debits = closing, and renders the PDF.
 *
 * Paths: order settlement · status change (hold, approve) · withdrawal ·
 * invoice payment · order reset (reversal) · full wallet reset.
 */
import { NestFactory } from '@nestjs/core';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { AppModule } from '../src/app.module';
import { CatalogPrismaService } from '../src/prisma/catalog-prisma.service';
import { Prisma } from '../src/prisma/catalog/generated';
import { WalletWriteService } from '../src/wallet/wallet-write.service';
import { InvoicesWriteService } from '../src/invoices/invoices-write.service';
import { WalletStatementService } from '../src/wallet/wallet-statement.service';
import { AdminExportService } from '../src/admin/admin.export.service';
import { PdfDocumentService } from '../src/export/pdf-document.service';

type Tx = Prisma.TransactionClient;
const D = (v: string | number): Prisma.Decimal => new Prisma.Decimal(v);
const ROLLBACK = new Error('rollback (expected)');

let failures = 0;
function check(label: string, ok: boolean, detail = ''): void {
  if (!ok) failures += 1;
  console.log(
    `  ${ok ? 'ok  ' : 'FAIL'}  ${label}${!ok && detail ? ` — ${detail}` : ''}`,
  );
}

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error'],
  });
  const db = app.get(CatalogPrismaService);
  const write = app.get(WalletWriteService);
  const invoices = app.get(InvoicesWriteService);
  const jobs = app.get(AdminExportService);
  const pdf = app.get(PdfDocumentService);

  const merchant = BigInt(process.argv[2] ?? '34');
  const order = await db.order.findFirst({
    where: { merchantId: merchant },
    select: { id: true, epoch: true, currencyCode: true },
    orderBy: { id: 'desc' },
  });
  if (!order) throw new Error(`merchant ${merchant} has no orders to borrow`);
  const epoch = 900 + Math.floor(Math.random() * 90); // unused epoch: no clash
  const ctx = {
    id: order.id,
    epoch,
    merchantId: merchant,
    currencyCode: order.currencyCode,
  };
  const startedAt = new Date(Date.now() - 1000);

  try {
    await db.$transaction(
      async (tx: Tx) => {
        let lastId =
          (
            await tx.walletJournal.findFirst({
              where: { userId: merchant },
              orderBy: { id: 'desc' },
            })
          )?.id ?? 0n;

        /** After a step: exactly one new row, right event + change, at the live balance. */
        const expectStep = async (
          label: string,
          event: string,
          change: Prisma.Decimal | null,
        ): Promise<void> => {
          const fresh = await tx.walletJournal.findMany({
            where: { userId: merchant, id: { gt: lastId } },
            orderBy: { id: 'asc' },
          });
          const live = (
            await tx.walletRollup.findUnique({ where: { userId: merchant } })
          )?.withdrawnBase;
          if (change === null) {
            check(
              `${label}: no journal row (balance untouched)`,
              fresh.length === 0,
              `${fresh.length} rows`,
            );
            return;
          }
          const row = fresh[0];
          check(
            `${label}: one '${event}' row of ${change.toFixed(2)}`,
            fresh.length === 1 &&
              row.event === event &&
              row.deltaBase.equals(change),
            JSON.stringify(fresh.map((r) => [r.event, r.deltaBase.toFixed(2)])),
          );
          check(
            `${label}: balance_after = live balance (${live?.toFixed(2)})`,
            !!row && !!live && row.balanceAfterBase.equals(live),
            `${row?.balanceAfterBase.toFixed(2)}`,
          );
          if (row) lastId = row.id;
        };

        const chainOk = async (): Promise<boolean> => {
          const rows = await tx.walletJournal.findMany({
            where: { userId: merchant },
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          });
          // USD chain, and the local-currency chain (079) wherever it is
          // present: previous local + this local = this local, or a reset to 0.
          return rows.every(
            (r, i) =>
              i === 0 ||
              (rows[i - 1].balanceAfterBase
                .add(r.deltaBase)
                .equals(r.balanceAfterBase) &&
                (r.balanceAfterSrc == null ||
                  rows[i - 1].balanceAfterSrc == null ||
                  r.balanceAfterSrc.isZero() ||
                  rows[i - 1]
                    .balanceAfterSrc!.add(r.deltaSrc ?? 0)
                    .equals(r.balanceAfterSrc))),
          );
        };

        console.log(
          `\nmerchant #${merchant}, borrowing order #${order.id} at epoch ${epoch}`,
        );

        // 1. Order settlement: +12.34 USD (45.00 local) to the merchant.
        await tx.orderLedger.create({
          data: {
            orderId: order.id,
            epoch,
            userId: merchant,
            account: 'marketer_primary',
            amount: D('45.00'),
            baseAmount: D('12.34'),
            reason: 'settle',
          },
        });
        await write.onSettled(tx, ctx);
        await expectStep('settle', 'order_settled', D('12.34'));
        const txn = await tx.walletTxn.findFirst({
          where: { orderId: order.id, epoch, kind: 'order' },
        });

        // 1b. Same settlement again (retry): idempotent — nothing moves.
        await write.onSettled(tx, ctx);
        await expectStep('settle retried', '', null);

        // 2. Status change: hold (approved → pending) then approve again. These
        //    go through the same applyRollupDelta as setTxnStatus.
        const delta = (
          write as unknown as {
            applyRollupDelta: (
              t: Tx,
              u: bigint,
              d: { pending?: Prisma.Decimal; withdrawn?: Prisma.Decimal },
              j: object,
            ) => Promise<void>;
          }
        ).applyRollupDelta.bind(write);
        await delta(
          tx,
          merchant,
          { withdrawn: D('-12.34'), pending: D('12.34') },
          {
            event: 'status_change',
            walletTxnId: txn?.id,
            orderId: order.id,
            note: 'approved -> pending',
            deltaSrc: D('-45.00'),
            currencyCode: order.currencyCode,
          },
        );
        await expectStep('hold', 'status_change', D('-12.34'));
        await delta(
          tx,
          merchant,
          { withdrawn: D('12.34'), pending: D('-12.34') },
          {
            event: 'status_change',
            walletTxnId: txn?.id,
            orderId: order.id,
            note: 'pending -> approved',
            deltaSrc: D('45.00'),
            currencyCode: order.currencyCode,
          },
        );
        await expectStep('approve', 'status_change', D('12.34'));

        // 2b. A pending-only move must NOT journal (available balance unchanged).
        await delta(
          tx,
          merchant,
          { pending: D('1.00') },
          { event: 'status_change' },
        );
        await expectStep('pending-only move', '', null);

        // 3. Withdrawal of 5.00 USD.
        await write.applyWithdrawal(tx, {
          userId: merchant,
          amountBase: D('5.00'),
          amountSrc: D('18.75'),
          currencyCode: 'SAR',
          note: 'e2e',
        });
        await expectStep('withdrawal', 'withdrawal', D('-5.00'));

        // 4. Invoice payment of 2.50 USD.
        await write.applyInvoicePayout(tx, {
          userId: merchant,
          amountBase: D('2.50'),
          amountSrc: D('9.38'),
          currencyCode: 'SAR',
          note: 'e2e',
        });
        await expectStep('invoice payment', 'invoice_payment', D('2.50'));

        // 5. Order reset: the settlement is reversed.
        await write.onReversed(tx, ctx);
        await expectStep('order reset', 'order_reversed', D('-12.34'));

        // 5b. Reset again: idempotent.
        await write.onReversed(tx, ctx);
        await expectStep('order reset retried', '', null);

        check('chain unbroken after all steps', await chainOk());
        const localRows = await tx.walletJournal.findMany({
          where: { userId: merchant, id: { gt: 0n } },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 7,
        });
        check(
          'local (SAR) balance carried on every new row',
          localRows.every(
            (r) => r.balanceAfterSrc != null && r.currencyCode === 'SAR',
          ),
          JSON.stringify(
            localRows.map((r) => [
              r.event,
              r.currencyCode,
              r.balanceAfterSrc?.toFixed(2),
            ]),
          ),
        );

        // 6. Statement over the steps' window: must reconcile.
        const statements = new WalletStatementService(
          tx as unknown as CatalogPrismaService,
          jobs,
          pdf,
        );
        const end = new Date(Date.now() + 60_000);
        const s = await statements.compute(merchant, {
          gte: startedAt,
          lt: end,
        });
        check(
          `statement: ${s.lineCount} movements (6 expected)`,
          s.lineCount === 6,
          s.lines.map((l) => l.event).join(','),
        );
        check(
          'statement: credits 12.34+12.34+2.50 = 27.18, debits -12.34-5.00-12.34 = -29.68',
          s.credits.equals(D('27.18')) && s.debits.equals(D('-29.68')),
          `${s.credits} / ${s.debits}`,
        );
        check('statement: opening + net = closing (reconciled)', s.reconciled);
        check(
          'statement: closing = live balance',
          !!s.closing &&
            s.closing.equals(
              (await tx.walletRollup.findUnique({
                where: { userId: merchant },
              }))!.withdrawnBase,
            ),
        );
        const all = await statements.compute(merchant, {});
        check('statement (all time): reconciled', all.reconciled);
        const file = join(tmpdir(), `wallet-statement-e2e-${merchant}.pdf`);
        writeFileSync(
          file,
          await statements.build(
            merchant,
            { gte: startedAt, lt: end },
            95n,
            async () => {},
          ),
        );
        console.log(`  pdf   ${file}`);

        // 7. Full wallet reset: balance to zero, journaled.
        const before = (await tx.walletRollup.findUnique({
          where: { userId: merchant },
        }))!.withdrawnBase;
        await (
          invoices as unknown as {
            resetUserWalletInTx: (
              t: Tx,
              u: bigint,
              a: bigint,
            ) => Promise<boolean>;
          }
        ).resetUserWalletInTx(tx, merchant, 95n);
        if (before.isZero()) {
          await expectStep('wallet reset (already zero)', '', null);
        } else {
          await expectStep('wallet reset', 'reset', before.negated());
          const z = await tx.walletJournal.findFirst({
            where: { userId: merchant },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          });
          check(
            'reset: local balance back to exactly 0',
            !!z?.balanceAfterSrc?.isZero(),
            String(z?.balanceAfterSrc),
          );
        }
        check('chain unbroken after reset', await chainOk());

        throw ROLLBACK;
      },
      { timeout: 120_000, maxWait: 10_000 },
    );
  } catch (e) {
    if (e !== ROLLBACK) throw e;
    console.log('\n  rolled back — nothing persisted');
  }

  const leftover = await db.walletJournal.count({
    where: { epoch: { gte: 900 } },
  });
  check('nothing left behind', leftover === 0, `${leftover} rows`);

  await app.close();
  console.log(failures ? `\n${failures} FAILED` : '\nall passed');
  process.exit(failures ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
