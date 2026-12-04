import { Tinos } from "next/font/google";

const tinos = Tinos({
  weight: ["400", "700"],
  style: ["normal", "italic"],
  subsets: ["latin"],
  display: "swap",
  variable: "--font-tinos",
  preload: false,
});

export default function SignLayout({ children }: { children: React.ReactNode }) {
  return <div className={tinos.variable}>{children}</div>;
}
