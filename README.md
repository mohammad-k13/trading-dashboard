# داشبورد معاملات | Trading Dashboard

داشبورد فارسی (راست‌به‌چپ) برای یک معامله‌گر بورس تهران و فرابورس. همه‌ی سفارش‌ها و کارهایت را ثبت
می‌کند و یک گزارش صادقانه از عملکردت می‌دهد: چقدر سود کردی، چقدر ضرر دادی و در کل چطور بودی.

A Persian (RTL) trading journal and performance dashboard for one Tehran Stock Exchange trader. It is
built with Next.js 15, Drizzle and PostgreSQL, and deploys on Vercel with Neon.

---

## فارسی

### امکانات
- **داشبورد:** ارزش حساب، بازده، سود/زیان امروز و ماه، نرخ برد، ریسک باز، منحنی سرمایه با ناحیه‌ی
  افت، پوزیشن‌های باز، آخرین فعالیت‌ها و معاملات.
- **ثبت سفارش:** پیش‌نمایش زنده‌ی هزینه، ضرر در حد ضرر، سود در حد سود، نسبت R:R بعد از کارمزد، و
  کنترل ریسک (PASS یا BLOCK) با قوانین تنظیمات. سفارش مسدود هم در سابقه ثبت می‌شود.
- **سفارش‌ها:** جدول با فیلتر (وضعیت، نماد، منبع، بازه‌ی تاریخ شمسی) و پنل جزئیات. از همین پنل
  اجرا ثبت می‌کنی، معامله را می‌بندی، سفارش را لغو می‌کنی یا یادداشت می‌نویسی.
- **فعالیت‌ها:** تایم‌لاین روزبه‌روز و تقویم حرارتی سود و زیان.
- **عملکرد:** جمع‌ها، فاکتور سود، امید ریاضی (تومان و R)، بیشترین افت سرمایه، زنجیره‌ها، نمودارها،
  بخش انضباط، و نمره‌ی کلی «در کل چطور بودم؟». این نمره قانون‌محور است و از هوش مصنوعی استفاده
  نمی‌کند.
- **ژورنال:** احساس، اشتباه‌ها، درس و نمره‌ی هر معامله.
- **تنظیمات:** سرمایه، سقف‌های ریسک، کارمزدها، واحد پول، تغییر رمز و تعویض توکن API.
- **API ورود داده:** برای همگام‌سازی خودکار اسکریپت‌های پایتون. توضیحات در [docs/ingest.md](docs/ingest.md).
- **حالت‌ها:** آزمایشی و واقعی همیشه جدا هستند. سوییچ بالای صفحه کل برنامه را فیلتر می‌کند.

### راه‌اندازی محلی

```bash
npm install
cp .env.example .env            # مقادیر را پر کن
npm run hash-password -- "رمز-تو"   # خروجی را در ADMIN_PASSWORD_HASH بگذار
npm run db:migrate
npm run db:seed                 # داده‌ی نمونه؛ جدول‌های داده را پاک می‌کند
npm run dev
```

### متغیرهای محیطی

| متغیر | توضیح |
| --- | --- |
| `DATABASE_URL` | آدرس PostgreSQL (روی Vercel از Neon) |
| `AUTH_SECRET` | کلید امضای کوکی ورود. با `openssl rand -base64 32` بساز. |
| `ADMIN_PASSWORD_HASH` | هش رمز. با `npm run hash-password` بساز. |
| `INGEST_TOKEN` | توکن API ورود داده |

### قوانین پول و بازار
- قیمت سهم به ریال است و جمع‌ها به تومان نمایش داده می‌شوند.
- کارمزد خرید ۰٫۳۷۱۲٪ و فروش ۰٫۸۸٪ (شامل ۰٫۵٪ مالیات) است و در تنظیمات قابل تغییر است. همه‌ی
  سود و زیان‌ها خالص از کارمزد هستند.
- بازار شنبه تا چهارشنبه، ساعت ۹:۰۰ تا ۱۲:۳۰ به وقت تهران باز است. تعطیلات رسمی مدل نشده‌اند.
  معامله فقط خرید (Long) است.

---

## English

### Stack
- **App:** Next.js 15 (App Router, Server Components, Server Actions) with strict TypeScript.
- **UI:** Tailwind CSS v4 and shadcn-style Radix components, fully RTL. The Vazirmatn font is self-hosted.
- **Data:** PostgreSQL through Drizzle ORM, with migrations in `drizzle/`.
- **Libraries:** Recharts, TanStack Table, react-hook-form and zod.
- **Dates:** Jalali, computed in Asia/Tehran (UTC+03:30) and stored as UTC.
- **Auth:** single user. The password is checked with scrypt and the session is a signed HS256
  cookie (jose). Middleware protects every page and API route except `/login`, `/api/ingest`
  (which requires a bearer token) and `/api/health`.
- **Assets:** no runtime CDN requests. Fonts and assets are bundled, so the app loads well from Iran.

### Local setup

```bash
npm install
cp .env.example .env
npm run hash-password -- "your-password"   # paste the output into ADMIN_PASSWORD_HASH
npm run db:migrate                          # drizzle-kit migrate
npm run db:seed                             # realistic fake data (wipes data tables, keeps settings)
npm run dev
```

### Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` / `build` / `start` | Run, build or serve the Next.js app. |
| `npm run lint` / `typecheck` | Run ESLint or `tsc --noEmit`. |
| `npm test` | Run the Vitest unit tests for the performance math, money and fees, the risk manager, Jalali dates, market hours and digit parsing. |
| `npm run test:e2e` | Run the Playwright smoke test (log in, create an order, fill it, close it, check Performance, check ingest idempotency). It needs `E2E_DATABASE_URL` pointing at a **disposable** database, which it migrates and re-seeds, and a prior `npm run build`. |
| `npm run db:generate` | Generate a migration after a schema change. |
| `npm run db:migrate` | Apply migrations. |
| `npm run db:seed` | Load the demo data. |

### Deploy on Vercel with Neon
1. Push the repo to GitHub and import it in Vercel. The framework is detected as Next.js.
2. In the project, open **Storage**, choose **Neon** (Vercel Marketplace), create a database and
   connect it. This sets `DATABASE_URL`.
3. Add `AUTH_SECRET`, `ADMIN_PASSWORD_HASH` and `INGEST_TOKEN` under **Settings → Environment
   Variables**.
4. Run the migrations against Neon from your machine:
   `DATABASE_URL=<neon url> npm run db:migrate`.
   Optionally load the demo data with `DATABASE_URL=<neon url> npm run db:seed`.
5. Deploy. Check it with `GET /api/health`, which returns `{ "ok": true, "db": true }`.

### Demo mode (public showcase)
Set `DEMO_MODE=1` on a **separate** deployment with its own database to get a public, read-only copy:
no login, every write refused server-side, `/api/ingest` and `/api/export` closed, and a banner saying the
data is synthetic. Also set `SEED_DEMO=1` there so the first build loads the sample data into the empty
database. Never enable it on the deployment that holds your real data.

`SEED_DEMO` is `0` (or unset) on a real-account deployment, so a build never loads sample data.

### Money math
All money math runs on the server in integer Rial. Fees are stored as parts per million
(3712 = 0.3712%). Toman values are Rial ÷ 10, rounded only when stored. R uses the planned net loss
at the stop, including fees, as 1R.

### Scoring ("در کل چطور بودم؟")
The overall score is out of 100 and is a weighted sum of four components:

| Component | Weight | Scale |
| --- | --- | --- |
| Expectancy | 35% | −0.5R scores 0 and +0.5R scores 100. |
| Profit factor | 20% | 0.5 scores 0 and 2.0 scores 100. |
| Max drawdown | 20% | 0% scores 100 and 30% scores 0. |
| Discipline | 25% | The average of % of trades with a stop, % that followed the plan, and % without journaled mistakes. |

The letter grade is A from 85, B from 70, C from 55, D from 40, and F below that. Strengths and
weaknesses are chosen by rule from concrete numbers. With fewer than 20 trades, the report says the
sample is too small to judge. The code is in `src/lib/perf/` and the tests are in `tests/unit/`.
