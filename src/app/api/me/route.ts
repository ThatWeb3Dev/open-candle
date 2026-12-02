import { sessionUserId } from "@/lib/auth";
import { account } from "@/lib/engine";
import { handle, ok } from "@/lib/http";
export const dynamic = "force-dynamic";
export const GET = () =>
  handle(async () => {
    const id = await sessionUserId();
    if (!id) return ok({ user: null });
    try {
      return ok({ user: await account(id) });
    } catch (e) {
      if (String(e).includes("Cannot read")) return ok({ user: null });
      throw e;
    }
  });
