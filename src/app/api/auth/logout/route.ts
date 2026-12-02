import { clearSession } from "@/lib/auth";
import { ok } from "@/lib/http";
export const POST = async () => {
  await clearSession();
  return ok({ ok: true });
};
