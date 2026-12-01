import SingleCard from "../book/[slug]/SingleCard";
import { SECTION_LABEL } from "./section-label";

export default function LatestSingles() {
  return (
    <section>
      <h3 className={SECTION_LABEL}>Latest singles</h3>
      <SingleCard />
    </section>
  );
}
