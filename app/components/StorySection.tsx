import StoryReadMore from "./StoryReadMore";
import { SECTION_LABEL } from "./section-label";
import { getTourCounts } from "../lib/shows";
import { storyParagraphs } from "../data/story";

export default async function StorySection() {
  const paragraphs = storyParagraphs(await getTourCounts());
  return (
    <section>
      <h3 className={SECTION_LABEL}>My story</h3>
      <div className="space-y-4 text-base leading-relaxed text-neutral-700 dark:text-neutral-300 max-w-prose">
        <StoryReadMore paragraphs={paragraphs} />
      </div>
    </section>
  );
}
