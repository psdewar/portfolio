import type { Metadata } from "next";
import HostHeader from "./HostHeader";
import HostFAQ from "./HostFAQ";
import HostShell from "./HostShell";

const title = "Host a Concert";
const description =
  "Sponsor Peyt Spencer's rap concert-conversation for all ages in your community.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/host" },
  robots: { index: false, follow: false },
};

export default function HostLayout({ children }: { children: React.ReactNode }) {
  return (
    <HostShell header={<HostHeader />} footer={<HostFAQ />}>
      {children}
    </HostShell>
  );
}
