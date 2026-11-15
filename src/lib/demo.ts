/** Public read-only showcase mode (DEMO_MODE=1): no login, all writes refused, data is synthetic. */
export const isDemo = () => process.env.DEMO_MODE === "1";
export const DEMO_MESSAGE = "این نسخه‌ی نمایشی است و فقط‌خواندنی؛ داده‌ها ساختگی‌اند.";
