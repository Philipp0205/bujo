import { checkPlaced, pagesOf } from "./draft.ts";
import { pageReader, type SlotReader } from "./plan.ts";
import { placeReview, type SentReview } from "./request.ts";

/** The pages a daily review's day has paper for, so the page picker follows a day the person changed. Empty for any other kind. */
function existingPages(review: SentReview, reader: SlotReader, fallbackDate: string): number[] {
  if (review.kind !== "daily") return [];
  return pagesOf(reader.entries({ horizon: "day", date: review.date ?? fallbackDate }));
}

/** The answer of a check for one page: which lines are new, edited or unchanged in their slots, and the pages the day has paper for. Writes nothing. */
export function checkAnswer(reader: SlotReader, review: SentReview, fallbackDate: string) {
  const items = checkPlaced(placeReview(review, fallbackDate), pageReader(reader, review.page));
  const extra = review.kind === "daily" ? {} : { kind: review.kind, month: review.month };
  return { date: review.date, page: review.page, pages: existingPages(review, reader, fallbackDate), items, ...extra };
}
