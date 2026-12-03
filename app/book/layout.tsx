import HostShell from "./HostShell";
import ForceDark from "./ForceDark";

export default function BookLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <ForceDark />
      <HostShell>{children}</HostShell>
    </>
  );
}
