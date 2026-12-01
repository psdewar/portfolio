"use client";

import { usePathname } from "next/navigation";

export default function HostContainer({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const wide = pathname === "/book" || pathname?.startsWith("/book/");
  return (
    <div
      className={`mx-auto px-5 sm:px-10 ${wide ? "max-w-7xl pb-5 pt-0 sm:pb-8 lg:py-7" : "max-w-[900px] py-5 sm:py-8 lg:py-7"}`}
    >
      {children}
    </div>
  );
}
