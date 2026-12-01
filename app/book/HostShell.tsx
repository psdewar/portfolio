import { Instrument_Sans } from "next/font/google";
import HostContainer from "./HostContainer";
import { CONTROL_RADIUS_NESTED } from "./book-tokens";

const instrumentSans = Instrument_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-instrument",
});

export default function HostShell({
  header,
  footer,
  children,
}: {
  header?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className={`${instrumentSans.variable} font-[family-name:var(--font-instrument)] [&_.fill-in]:rounded-none ${CONTROL_RADIUS_NESTED} [&_ul.shadow-lg]:shadow-none [&_ul.shadow-lg]:border-gray-300 dark:[&_ul.shadow-lg]:border-gray-600`}>
      <div className="bg-white dark:bg-neutral-950 text-neutral-900 dark:text-white">
        <HostContainer>
          {header}
          {children}
          {footer}
        </HostContainer>
      </div>
    </div>
  );
}
