import { adminJson } from "../../../shared/admin-route";
import { getRefreshToken } from "../../../../lib/livestream";
import { accessToken, listPlaylists } from "../../../../lib/youtube";

export function GET(request: Request) {
  return adminJson(request, async () => ({
    playlists: await listPlaylists(await accessToken(await getRefreshToken())),
  }));
}
