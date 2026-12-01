import HostShell from "../host/HostShell";
import HostFAQContent from "../components/HostFAQ";

export default function BookLayout({ children }: { children: React.ReactNode }) {
  return <HostShell footer={<HostFAQContent />}>{children}</HostShell>;
}
