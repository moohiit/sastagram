import { isAiEnabled, generateFromText } from "./gemini.js";
import { budgetFor, lruCache, takeBudget } from "./aiBudget.js";

// Soft toxicity check for comments. Fails OPEN: any AI error, a missing key or
// the daily cap means the comment is allowed — moderation must never break
// commenting. To spend fewer Gemini calls, comments with no letters (emoji,
// punctuation) are not sent, and each distinct text is checked once a day
// (the same "nice pic!" is common), up to AI_DAILY_MODERATION checks a day.
const verdicts = lruCache(1000, 24 * 60 * 60 * 1000);

export const isToxicComment = async (text) => {
  if (!isAiEnabled()) return false;
  const key = String(text).toLowerCase().replace(/\s+/g, " ").trim().slice(0, 500);
  if (!/\p{L}/u.test(key)) return false;
  const known = verdicts.get(key);
  if (known !== undefined) return known;
  if (!takeBudget("moderation", budgetFor("AI_DAILY_MODERATION", 1500))) return false;
  try {
    const verdict = await generateFromText({
      prompt:
        "You are a content moderator for a photo-sharing app. Is the following " +
        "comment toxic (harassment, hate, insult, threat, or sexually explicit)? " +
        `Reply with exactly one word: YES or NO.\n\nComment: """${key}"""`,
      maxOutputTokens: 4,
      temperature: 0,
    });
    const toxic = verdict.trim().toUpperCase().startsWith("YES");
    verdicts.set(key, toxic);
    return toxic;
  } catch (error) {
    console.error("moderation check failed (allowing comment):", error.message);
    return false;
  }
};
