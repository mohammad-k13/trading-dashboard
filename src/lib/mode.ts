import "server-only";
import { cookies } from "next/headers";
import type { Mode } from "./db/schema";

export type ModeFilter = Mode | "all";
export const MODE_COOKIE = "td_mode";

export async function getModeFilter(): Promise<ModeFilter> {
  const v = (await cookies()).get(MODE_COOKIE)?.value;
  return v === "live" || v === "all" ? v : "paper";
}

/** Mode used for new records: "all" falls back to paper so nothing is mixed silently. */
export function writeMode(filter: ModeFilter): Mode {
  return filter === "live" ? "live" : "paper";
}
