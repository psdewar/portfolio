import { adminJson } from "../../../shared/admin-route";
import { ensureTallStreams } from "../../../../lib/livestream";

export function POST(request: Request) {
  return adminJson(request, async () => {
    await ensureTallStreams();
    return {};
  });
}
