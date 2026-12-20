import { requireAdminPage } from "../../lib/admin-page";
import { listInvites, listVerseUploads, verseSongs } from "../../lib/verse";
import { VersesAdmin } from "./VersesAdmin";

export const dynamic = "force-dynamic";

export default async function VersesAdminPage() {
  if ((await requireAdminPage("/admin/verses")) !== "owner") return null;
  const [invites, uploads] = await Promise.all([listInvites(), listVerseUploads()]);
  return (
    <VersesAdmin
      initialInvites={invites}
      uploads={uploads}
      songs={verseSongs().map((s) => ({ id: s.id, title: s.title }))}
    />
  );
}
