import { sessionUserId } from "@/lib/auth";
import { closePerp } from "@/lib/engine";
import { handle, ok, fail } from "@/lib/http";
export const POST = (req: Request) =>
  handle(async () => {
    const uid = await sessionUserId();
    if (!uid) return fail("login_required", 401);
    const { id } = await req.json();
    return ok(await closePerp(uid, Number(id)));
  });
