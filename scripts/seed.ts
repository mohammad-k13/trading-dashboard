/**
 * Seeds realistic fake data so every page looks alive on first run.
 * Wipes orders, fills, trades, activities, journal and equity snapshots (keeps settings).
 * Usage: npm run db:seed   (requires DATABASE_URL)
 */
import "dotenv/config";
import { sql } from "drizzle-orm";
import { db } from "../src/lib/db";
import { activities, equitySnapshots, fills, journal, orders, settings, trades, type Mode } from "../src/lib/db/schema";
import { addDays, dayKey, fromJalali, startOfTehranDay, tehranParts } from "../src/lib/jalali";
import { holdingSessions, isTradingDay } from "../src/lib/market";
import { DEFAULT_FEES, feeRial, previewOrder, rialToToman, roundTrip } from "../src/lib/money";

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(14051);
const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!;
const between = (a: number, b: number) => a + rand() * (b - a);
const tick = (p: number) => Math.max(10, Math.round(p / 10) * 10);

const SYMBOLS = [
  ["فولاد", "فولاد مبارکه اصفهان", 5_480],
  ["فملی", "ملی صنایع مس ایران", 6_830],
  ["شپنا", "پالایش نفت اصفهان", 7_210],
  ["وبملت", "بانک ملت", 3_120],
  ["خودرو", "ایران خودرو", 2_790],
  ["خساپا", "سایپا", 2_460],
  ["کگل", "معدنی و صنعتی گل‌گهر", 5_920],
  ["فارس", "صنایع پتروشیمی خلیج فارس", 11_540],
  ["شستا", "سرمایه‌گذاری تامین اجتماعی", 1_210],
  ["اخابر", "مخابرات ایران", 4_330],
  ["شبندر", "پالایش نفت بندرعباس", 9_870],
  ["ذوب", "ذوب آهن اصفهان", 1_930],
  ["کاوه", "فولاد کاوه جنوب کیش", 14_200],
  ["وتجارت", "بانک تجارت", 2_240],
] as const;

const TAGS = ["شکست مقاومت", "پولبک", "واگرایی", "حمایت", "ورود پول هوشمند", "کف قیمتی", "صف خرید"] as const;
const SOURCES = ["scanner", "scanner", "signal", "news", "manual"] as const;
const EMOTIONS = ["calm", "calm", "calm", "fomo", "fear", "greedy", "revenge", "bored"] as const;
const LESSONS = [
  "حد ضرر را جابه‌جا نکن؛ برنامه را اجرا کن.",
  "در روزهای پرنوسان حجم را کم کن.",
  "ورود بعد از صف خرید معمولاً دیر است.",
  "خروج پله‌ای بهتر از خروج یکجا جواب داد.",
  "قبل از ورود اخبار کدال را چک کن.",
  "صبر برای پولبک ارزشش را داشت.",
];

const START_CAPITAL = 500_000_000; // Toman

async function main() {
  console.log("Wiping data tables…");
  await db.execute(sql`truncate ${journal}, ${fills}, ${trades}, ${activities}, ${equitySnapshots}, ${orders} restart identity cascade`);
  await db
    .insert(settings)
    .values({ id: 1, startCapitalToman: START_CAPITAL })
    .onConflictDoUpdate({ target: settings.id, set: { startCapitalToman: START_CAPITAL } });

  const now = new Date();
  const today = startOfTehranDay(now);
  const start = addDays(today, -240);
  let tradeCount = 0;

  for (const mode of ["paper", "live"] as Mode[]) {
    const nTrades = mode === "paper" ? 70 : 34;
    const equityByDay = new Map<string, number>();
    let realized = 0;
    const days: Date[] = [];
    for (let d = start; d <= today; d = addDays(d, 1)) if (isTradingDay(d)) days.push(d);
    const tradeDays = [...days.slice(0, -12)].filter(() => rand() < nTrades / (days.length - 12) + 0.02).slice(0, nTrades);
    const realizedByDay = new Map<string, number>();

    for (const day of tradeDays) {
      const [symbol, company, base] = pick(SYMBOLS);
      const drift = between(0.85, 1.25);
      const entry = tick(base * drift);
      const stopPct = between(0.025, 0.06);
      const stop = tick(entry * (1 - stopPct));
      const target = tick(entry * (1 + stopPct * between(1.5, 3)));
      const riskBudgetToman = START_CAPITAL * between(0.004, 0.009);
      const perShareRisk = previewOrder({ side: "buy", qty: 1000, priceRial: entry, stopRial: stop }, DEFAULT_FEES).lossAtStopRial! / 1000;
      const oversized = rand() < 0.08;
      const qty = Math.max(100, Math.round(((riskBudgetToman * 10) / perShareRisk) * (oversized ? 1.8 : 1) / 100) * 100);
      const source = pick(SOURCES);
      const tags = rand() < 0.85 ? [pick(TAGS), ...(rand() < 0.3 ? [pick(TAGS)] : [])].filter((v, i, a) => a.indexOf(v) === i) : [];
      const hold = Math.ceil(between(1, 9));
      const openedAt = fromJalali(tehranParts(day).jy, tehranParts(day).jm, tehranParts(day).jd, 9, Math.floor(between(2, 150)));
      let closeDay = day;
      for (let k = 1; k < hold; ) { closeDay = addDays(closeDay, 1); if (isTradingDay(closeDay)) k++; }
      const cp = tehranParts(closeDay);
      const closedAt = fromJalali(cp.jy, cp.jm, cp.jd, 9, Math.floor(between(10, 205)));
      if (closedAt > now) continue;

      // Outcome model: ~46% target/manual wins, losers mostly at stop, some broke plan.
      const roll = rand();
      const movedStop = roll > 0.86;
      let exit: number, exitReason: "stop" | "target" | "manual" | "time" | "other", followedPlan = true;
      if (roll < 0.3) { exit = target; exitReason = "target"; }
      else if (roll < 0.46) { exit = tick(entry * (1 + between(0.005, stopPct * 1.4))); exitReason = "manual"; if (rand() < 0.4) followedPlan = false; }
      else if (roll < 0.54) { exit = tick(entry * (1 + between(-0.008, 0.008))); exitReason = "time"; }
      else if (roll < 0.86) { exit = tick(stop * (1 - between(0, 0.006))); exitReason = "stop"; }
      else { exit = tick(stop * (1 - between(0.02, 0.05))); exitReason = "manual"; followedPlan = false; }
      const noStop = rand() < 0.06;

      const rt = roundTrip({ qty, entryRial: entry, exitRial: exit, stopRial: noStop ? null : stop }, DEFAULT_FEES);
      const pre = previewOrder({ side: "buy", qty, priceRial: entry, stopRial: stop, targetRial: target }, DEFAULT_FEES);
      const extBase = `seed-${mode}-${tradeCount}`;

      const [buy] = await db.insert(orders).values({
        createdAt: new Date(openedAt.getTime() - 4 * 60_000), mode, symbol, companyName: company, side: "buy", qty, priceRial: entry,
        stopRial: noStop ? null : stop, targetRial: target, status: "filled", source, setupTags: tags,
        riskVerdict: oversized || noStop ? "BLOCK" : "PASS",
        riskReasons: oversized ? [{ code: "max_loss", level: "block", message: "ضرر در حد ضرر از سقف ضرر هر معامله بیشتر است." }]
          : noStop ? [{ code: "no_stop", level: "block", message: "سفارش خرید بدون حد ضرر مجاز نیست." }]
          : [{ code: "rr", level: "ok", message: "نسبت سود به ریسک قابل قبول است." }],
        plannedRiskToman: pre.lossAtStopRial !== null ? rialToToman(pre.lossAtStopRial) : null,
        plannedRewardToman: pre.gainAtTargetRial !== null ? rialToToman(pre.gainAtTargetRial) : null,
        rrPlanned: pre.rr !== null ? Math.round(pre.rr * 100) / 100 : null,
        note: rand() < 0.3 ? "ورود طبق برنامه‌ی شب قبل" : null, externalId: `${extBase}-buy`,
      }).returning();
      await db.insert(fills).values({ orderId: buy!.id, filledAt: openedAt, qty, priceRial: entry, feeToman: rialToToman(feeRial(qty * entry, DEFAULT_FEES.buyFeePpm)), externalId: `${extBase}-buy-fill` });
      const [sell] = await db.insert(orders).values({
        createdAt: new Date(closedAt.getTime() - 60_000), mode, symbol, companyName: company, side: "sell", qty, priceRial: exit,
        status: "filled", source, setupTags: tags, riskVerdict: "PASS", riskReasons: [], externalId: `${extBase}-sell`,
      }).returning();
      await db.insert(fills).values({ orderId: sell!.id, filledAt: closedAt, qty, priceRial: exit, feeToman: rialToToman(feeRial(qty * exit, DEFAULT_FEES.sellFeePpm)), externalId: `${extBase}-sell-fill` });
      const [trade] = await db.insert(trades).values({
        mode, symbol, openedAt, closedAt, qty, entryAvgRial: entry, exitAvgRial: exit, feesToman: rialToToman(rt.feesRial),
        pnlToman: rialToToman(rt.pnlRial), pnlPct: rt.pnlPct, rMultiple: rt.rMultiple, exitReason,
        plannedStopRial: noStop ? null : stop, plannedTargetRial: target, followedPlan: movedStop || noStop ? false : followedPlan,
        holdingSessions: holdingSessions(openedAt, closedAt), setupTags: tags, source, entryOrderId: buy!.id, externalId: `${extBase}-trade`,
      }).returning();

      if (rand() < 0.75) {
        const mistakes: string[] = [];
        if (movedStop) mistakes.push("moved_stop");
        if (noStop) mistakes.push("no_stop");
        if (oversized) mistakes.push("oversized");
        if (exitReason === "manual" && rt.pnlRial > 0 && rand() < 0.5) mistakes.push("early_exit");
        if (rand() < 0.08) mistakes.push("chased");
        if (rand() < 0.05) mistakes.push("ignored_news");
        if (!followedPlan && rand() < 0.5) mistakes.push("broke_rules");
        const emotion = mistakes.length ? pick(["fomo", "fear", "greedy", "revenge"] as const) : pick(EMOTIONS);
        await db.insert(journal).values({
          tradeId: trade!.id, emotion, mistakes, lesson: rand() < 0.6 ? pick(LESSONS) : null,
          rating: Math.max(1, Math.min(5, Math.round((rt.pnlRial > 0 ? 3.6 : 2.4) - mistakes.length * 0.7 + between(-0.5, 0.8)))),
        });
      }

      const scanTs = new Date(openedAt.getTime() - 40 * 60_000);
      await db.insert(activities).values([
        { ts: scanTs, mode, type: source === "news" ? "news_check" : "scan", symbol, title: source === "news" ? `بررسی خبر کدال ${symbol}` : `اسکنر ${symbol} را با ستاپ «${tags[0] ?? "بدون تگ"}» پیدا کرد`, payload: { source } },
        { ts: new Date(scanTs.getTime() + 15 * 60_000), mode, type: "plan", symbol, title: `برنامه‌ی ورود ${symbol}: ورود ${entry.toLocaleString("fa-IR")}، حد ضرر ${stop.toLocaleString("fa-IR")}`, payload: { entry, stop, target } },
        { ts: new Date(openedAt.getTime() - 5 * 60_000), mode, type: "risk_check", symbol, title: oversized || noStop ? `کنترل ریسک ${symbol}: مسدود، ولی وارد شدی` : `کنترل ریسک ${symbol}: تأیید شد`, payload: { verdict: oversized || noStop ? "BLOCK" : "PASS" } },
        { ts: new Date(openedAt.getTime() - 4 * 60_000), mode, type: "order_created", symbol, title: `سفارش خرید ${qty.toLocaleString("fa-IR")} سهم ${symbol}`, payload: { orderId: buy!.id } },
        { ts: openedAt, mode, type: "fill", symbol, title: `خرید ${symbol} اجرا شد`, payload: { orderId: buy!.id } },
        ...(movedStop ? [{ ts: addDays(openedAt, 1), mode, type: "alert" as const, symbol, title: `هشدار: حد ضرر ${symbol} جابه‌جا شد`, payload: {} }] : []),
        { ts: closedAt, mode, type: "exit", symbol, title: `خروج از ${symbol} (${exitReason === "stop" ? "حد ضرر" : exitReason === "target" ? "حد سود" : "دستی"})`, payload: { tradeId: trade!.id, pnlToman: rialToToman(rt.pnlRial) } },
      ]);

      const k = dayKey(closedAt);
      realizedByDay.set(k, (realizedByDay.get(k) ?? 0) + rialToToman(rt.pnlRial));
      tradeCount++;
    }

    // Open positions and pending / blocked orders near today.
    const recent = days.slice(-4);
    for (let i = 0; i < (mode === "paper" ? 3 : 2); i++) {
      const [symbol, company, base] = SYMBOLS[(i * 5 + (mode === "live" ? 2 : 0)) % SYMBOLS.length]!;
      const entry = tick(base * between(0.95, 1.1));
      const stop = tick(entry * 0.96);
      const target = tick(entry * 1.1);
      const qty = Math.round(((START_CAPITAL * 0.006 * 10) / (entry * 0.05)) / 100) * 100;
      const d = recent[i % recent.length]!;
      const p = tehranParts(d);
      const ts = fromJalali(p.jy, p.jm, p.jd, 9, 30 + i * 20);
      const pre = previewOrder({ side: "buy", qty, priceRial: entry, stopRial: stop, targetRial: target }, DEFAULT_FEES);
      const [o] = await db.insert(orders).values({
        createdAt: ts, mode, symbol, companyName: company, side: "buy", qty, priceRial: entry, stopRial: stop, targetRial: target,
        status: "filled", source: "scanner", setupTags: ["شکست مقاومت"], riskVerdict: "PASS", riskReasons: [{ code: "rr", level: "ok", message: "نسبت سود به ریسک ۲٫۵" }],
        plannedRiskToman: rialToToman(pre.lossAtStopRial!), plannedRewardToman: rialToToman(pre.gainAtTargetRial!), rrPlanned: Math.round(pre.rr! * 100) / 100,
        externalId: `seed-${mode}-open-${i}`,
      }).returning();
      await db.insert(fills).values({ orderId: o!.id, filledAt: ts, qty, priceRial: entry, feeToman: rialToToman(pre.feeRial), externalId: `seed-${mode}-open-${i}-fill` });
      // a later mark price so unrealized P/L is visible
      await db.insert(orders).values({ createdAt: new Date(ts.getTime() + 86_400_000), mode, symbol, companyName: company, side: "sell", qty, priceRial: tick(entry * between(0.97, 1.06)), stopRial: null, status: "draft", source: "manual", riskReasons: [], note: "پیش‌نویس فروش برای قیمت فعلی", externalId: `seed-${mode}-mark-${i}` });
      await db.insert(activities).values({ ts, mode, type: "fill", symbol, title: `خرید ${symbol} اجرا شد`, payload: { orderId: o!.id } });
    }
    const [bs, bc] = SYMBOLS[mode === "paper" ? 7 : 9]!;
    await db.insert(orders).values([
      { createdAt: addDays(now, -1), mode, symbol: bs, companyName: bc, side: "buy", qty: 50_000, priceRial: 12_000, stopRial: null, targetRial: 13_500, status: "blocked", source: "signal", setupTags: ["صف خرید"], riskVerdict: "BLOCK", riskReasons: [{ code: "no_stop", level: "block", message: "سفارش خرید بدون حد ضرر مجاز نیست." }], note: "سیگنال تلگرام بدون حد ضرر", externalId: `seed-${mode}-blocked` },
      { createdAt: addDays(now, -2), mode, symbol: "وبملت", companyName: "بانک ملت", side: "buy", qty: 200_000, priceRial: 3_150, stopRial: 3_030, targetRial: 3_450, status: "cancelled", source: "scanner", setupTags: ["پولبک"], riskVerdict: "PASS", riskReasons: [], externalId: `seed-${mode}-cancelled` },
      { createdAt: new Date(now.getTime() - 3_600_000), mode, symbol: "فملی", companyName: "ملی صنایع مس ایران", side: "buy", qty: 120_000, priceRial: 6_900, stopRial: 6_650, targetRial: 7_500, status: "approved", source: "scanner", setupTags: ["حمایت"], riskVerdict: "PASS", riskReasons: [{ code: "rr", level: "ok", message: "نسبت سود به ریسک ۲٫۲" }], externalId: `seed-${mode}-approved` },
    ]);
    await db.insert(activities).values([
      { ts: addDays(now, -1), mode, type: "risk_check", symbol: bs, title: `کنترل ریسک ${bs}: مسدود (بدون حد ضرر)`, payload: { verdict: "BLOCK" } },
      { ts: addDays(now, -20), mode, type: "rule_change", title: "سقف ضرر روزانه به ۱۰ میلیون تومان تغییر کرد", payload: {} },
      { ts: addDays(now, -6), mode, type: "note", title: "هفته‌ی کم‌حجم؛ فقط ستاپ‌های A", payload: {} },
    ]);

    // Daily equity snapshots (end of session).
    for (const d of days) {
      realized += realizedByDay.get(dayKey(d)) ?? 0;
      equityByDay.set(dayKey(d), START_CAPITAL + realized);
    }
    const snaps = days.map((d) => {
      const p = tehranParts(d);
      const eq = equityByDay.get(dayKey(d))!;
      return { ts: fromJalali(p.jy, p.jm, p.jd, 12, 30), mode, equityToman: eq, cashToman: Math.round(eq * between(0.35, 0.8)) };
    });
    await db.insert(equitySnapshots).values(snaps);
  }

  console.log(`Seeded ${tradeCount} trades.`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
