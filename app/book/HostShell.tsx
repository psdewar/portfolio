import { Instrument_Sans } from "next/font/google";
import HostContainer from "./HostContainer";
import { CONTROL_RADIUS_NESTED } from "./book-tokens";

const instrumentSans = Instrument_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-instrument",
});

export default function HostShell({ children }: { children: React.ReactNode }) {
  return (
    <div data-scheme="dark" className={`[color-scheme:dark] ${instrumentSans.variable} font-[family-name:var(--font-instrument)] [&_.fill-in]:rounded-none ${CONTROL_RADIUS_NESTED} [&_ul.shadow-lg]:shadow-none [&_ul.shadow-lg]:border-gray-300 dark:[&_ul.shadow-lg]:border-gray-600`}>
      <div className="book-root overflow-x-clip bg-white dark:bg-ftgu-blue text-neutral-900 dark:text-white">
        <HostContainer>
          {children}
        </HostContainer>
      </div>
    </div>
  );
}
