import { adminJson } from "../../shared/admin-route";
import { disconnectTwitch } from "../../../lib/twitch";

export function DELETE(request: Request) {
  return adminJson(request, async () => {
    await disconnectTwitch();
    return { ok: true };
  });
}
