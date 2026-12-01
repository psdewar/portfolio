import HostShell from "./HostShell";

export default function BookLayout({ children }: { children: React.ReactNode }) {
  return <HostShell>{children}</HostShell>;
}
