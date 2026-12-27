import { adminJson } from "../../../shared/admin-route";
import { supabaseAdmin } from "../../../../../lib/supabase-admin";
import { CHANNELS } from "../../../../lib/live-network";

export function POST(request: Request) {
  return adminJson(request, async () => {
    const { platform, enabled } = await request.json();
    if (!CHANNELS.includes(platform)) throw new Error("Invalid platform");
    if (typeof enabled !== "boolean") throw new Error("Invalid enabled");
    const { error } = await supabaseAdmin.from("live_channels").upsert({ platform, enabled });
    if (error) throw error;
    return { platform, enabled };
  });
}
