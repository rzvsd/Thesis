// Software a company builds for itself counts as investment (fields.ts, softwareBeside; linked.ts, addedUp).
import { assertEquals } from "jsr:@std/assert@1.0.13";
import { isAllSales, softwareBeside } from "./fields.ts";
import { addedUp, type Printed } from "./linked.ts";

const M = 1_000_000;
const PLANT = "PaymentsToAcquirePropertyPlantAndEquipment";
const said = (given: Record<string, number>) => (name: string) => given[name];

Deno.test("software: the line below the equipment is added to it", () => {
  // Doximity, fiscal 2026: nothing for equipment, 8.9 million for software. The amount comes back below zero, to take off.
  assertEquals(softwareBeside(0, PLANT, said({ PaymentsToDevelopSoftware: 8.9 * M })), -8.9 * M);
  // RingCentral, 2025: both kinds of line.
  const both = { PaymentsToDevelopSoftware: 63 * M, PaymentsForSoftware: 2 * M };
  assertEquals(softwareBeside(30 * M, PLANT, said(both)), -65 * M);
  // Jack Henry, fiscal 2026: software it built and software it bought, each on a line of its own.
  const built = { PaymentsToDevelopSoftware: 184.2 * M, PaymentsToAcquireSoftware: 4.1 * M };
  assertEquals(Math.round(softwareBeside(67.1 * M, PLANT, said(built)) / M * 10) / 10, -188.3);
  // The same software twice, as paid (57.1) and in a note as put on the books (62.8): only what was paid.
  const twice = { PaymentsToDevelopSoftware: 62.8 * M, PaymentsToAcquireSoftware: 57.1 * M };
  assertEquals(softwareBeside(30.1 * M, PLANT, said(twice)), -57.1 * M);
  // A total that the two lines add up to says the same.
  const total = { PaymentsToDevelopSoftware: 63 * M, PaymentsToAcquireProductiveAssets: 93 * M };
  assertEquals(softwareBeside(30 * M, PLANT, said(total)), -63 * M);
});

Deno.test("software: nothing is added where there is none, or where it is already inside", () => {
  assertEquals(softwareBeside(30 * M, PLANT, said({})), 0);
  // The equipment line alone is the report's total: the software is a part of it.
  const inside = { PaymentsToDevelopSoftware: 10 * M, PaymentsToAcquireProductiveAssets: 30 * M };
  assertEquals(softwareBeside(30 * M, PLANT, said(inside)), 0);
  // A total with something else in it too (30 + 10 + 10) does not say that the software is inside the equipment.
  const wider = { PaymentsToDevelopSoftware: 10 * M, PaymentsToAcquireProductiveAssets: 50 * M };
  assertEquals(softwareBeside(30 * M, PLANT, said(wider)), -10 * M);
  // Only the equipment's own name, only payments written above zero, and no money that came back.
  assertEquals(
    softwareBeside(30 * M, "PaymentsToAcquireProductiveAssets", said({ PaymentsToDevelopSoftware: 5 * M })),
    0,
  );
  assertEquals(softwareBeside(-30 * M, PLANT, said({ PaymentsToDevelopSoftware: 5 * M })), 0);
  assertEquals(softwareBeside(30 * M, PLANT, said({ PaymentsToDevelopSoftware: -5 * M })), 0);
});

Deno.test("software: a quarter's report is read the same way before its two quarters are compared", () => {
  const line = (name: string, start: string, end: string, value: number): Printed => ({
    name,
    start,
    end,
    value,
  });
  const printed = [
    line(PLANT, "2026-07-01", "2026-09-30", 2 * M),
    line("PaymentsToDevelopSoftware", "2026-07-01", "2026-09-30", 10 * M),
    line(PLANT, "2025-07-01", "2025-09-30", 3 * M),
    line("PaymentsToDevelopSoftware", "2025-07-01", "2025-09-30", 8 * M),
    line("Revenues", "2026-07-01", "2026-09-30", 100 * M),
  ];
  const read = addedUp(() => printed, [PLANT], softwareBeside)("a");
  assertEquals(read.map((one) => one.value / M), [12, 10, 11, 8, 100]);
  assertEquals(addedUp(() => printed, [PLANT], undefined)("a"), printed);
});

Deno.test("sales: a landlord's fees from contracts are not its sales beside its rents (Camden, 2025)", () => {
  const camden = { OperatingLeaseLeaseIncome: 1573.5 * M };
  const name = "RevenueFromContractWithCustomerExcludingAssessedTax";
  assertEquals(isAllSales(13 * M, name, said(camden)), false);
  // A company that lets a building beside its business keeps its sales.
  assertEquals(isAllSales(900 * M, name, said({ OperatingLeaseLeaseIncome: 20 * M })), true);
});
