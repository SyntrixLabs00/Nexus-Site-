export const CATALOG = {
  bpc157: { name: "BPC-157", size: "10 mg", cents: 4900 },
  ghkcu: { name: "GHK-Cu", size: "100 mg", cents: 6900 },
  klow: { name: "KLOW", size: "80 mg", cents: 8900 },
  motsc: { name: "MOTS-C", size: "40 mg", cents: 5900 },
  reta: { name: "Retatrutide", size: "10 mg", cents: 7900 },
  sema: { name: "Semaglutide", size: "5 mg", cents: 5500 },
  tb500: { name: "TB-500", size: "10 mg", cents: 4500 },
  tesa: { name: "Tesamorelin", size: "10 mg", cents: 6500 }
};

export const CODE_ENDS = Date.parse("2026-12-16T04:59:59.000Z");
const SHIP = 1200;
const HAND = 500;
const FREE_OVER = 25000;

export function dollars(cents) {
  return (cents / 100).toFixed(2);
}

export function quote(items, code, now) {
  if (!Array.isArray(items) || items.length < 1 || items.length > 8) {
    return { ok: false, error: "bad_cart" };
  }
  const seen = new Set();
  let sub = 0;
  const lines = [];
  for (const item of items) {
    if (!item || typeof item.id !== "string" || !CATALOG[item.id] || seen.has(item.id)) {
      return { ok: false, error: "bad_cart" };
    }
    const qty = Number(item.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > 99) return { ok: false, error: "bad_cart" };
    seen.add(item.id);
    const row = CATALOG[item.id];
    const line = row.cents * qty;
    sub += line;
    lines.push({ id: item.id, name: row.name, size: row.size, qty: qty, cents: line });
  }
  const entered = String(code == null ? "" : code).trim();
  let discount = 0;
  if (entered) {
    if (entered.toUpperCase() !== "FIRST10" || now.getTime() > CODE_ENDS) {
      return { ok: false, error: "bad_code" };
    }
    discount = Math.round(sub * 10 / 100);
  }
  const free = sub > FREE_OVER;
  const ship = free ? 0 : SHIP;
  const hand = free ? 0 : HAND;
  const total = sub - discount + ship + hand;
  if (total < 100) return { ok: false, error: "bad_cart" };
  return { ok: true, lines: lines, sub: sub, discount: discount, ship: ship, hand: hand, total: total };
}
