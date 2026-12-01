import HostShell from "./HostShell";
import HostFAQ from "./HostFAQ";

export default function BookLayout({ children }: { children: React.ReactNode }) {
  return <HostShell footer={<HostFAQ />}>{children}</HostShell>;
}
