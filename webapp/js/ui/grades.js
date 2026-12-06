// GRADES: the one editorial table in the app. A grade is a judgment on the sealed numbers in evidence.json,
// written once here so every screen stamps the same thing. No numbers in these sentences: numbers come from the data.
import { h } from "./dom.js";

export const GRADE_LABEL = { held: "Held up", weak: "Weak", stopped: "Stopped", none: "Not graded" };

export const GRADES = {
  "pacer":               { grade: "held",    why: "Recognized most paced windows on people it had never seen, fewer on the final test than on validation. Nobody has yet recorded paced breathing on the band itself." },
  "breath":              { grade: "held",    why: "Held up at slow breathing rates on people it had never seen. Much less exact at normal rates." },
  "breath-learned":      { grade: "held",    why: "Its overall error on the final test was no larger than on validation. It runs only in our research code, so this app does not use it." },
  "arousal":             { grade: "weak",    why: "On the final test its range reached down to a coin flip, so the app only points to candidate heart-rate steps and never calls them stress." },
  "rhythm":              { grade: "weak",    why: "It flagged most irregular-rhythm bursts on validation and fewer on the final test, with a wide interval. On steady rhythms its mistaken flags ran above the budget it was set to. It has never been shown a real episode on the band." },
  "baseline":            { grade: "held",    why: "Tested once on nights that had not happened when it was frozen, on only a handful of people with one night each. Given the hours slept, the sleep-score part held up again. For heart measures it adds nothing to your own average." },
  "bursts":              { grade: "none",    why: "A fixed rule for cutting the data stream into readings. Nothing to test." },
  "neg-heart-whatif":    { grade: "stopped", why: "Nothing beat a person's own average, so the app does not forecast heart measures." },
  "neg-night-breathing": { grade: "stopped", why: "Stopped by its own rule, written down before the results existed. The app has no such screen." },
  "neg-life-events":     { grade: "stopped", why: "The rise showed in the band's own figure but not over a matched stretch of each night, so it could not be told from chance. Not shown." },
  "fingerprint":         { grade: "held",    why: "A privacy risk, not a feature: confirmed on the half of the people held in reserve, which is why the app treats your nightly data as identifying." },
};

/** gradeFor("baseline") -> {grade: "held"|"weak"|"stopped"|"none", label, why} */
export function gradeFor(key) {
  const g = GRADES[key] || { grade: "none", why: "No grade recorded for this entry." };
  return { ...g, label: GRADE_LABEL[g.grade] };
}
/** pendingTag("baseline") -> <span class="stamp-pending">Final pending</span> when the grade rests on validation alone, else null */
export function pendingTag(key, { onInk = false } = {}) {
  return GRADES[key] && GRADES[key].pending ? h("span", { class: "stamp-pending" + (onInk ? " stamp-pending--ink" : "") }, "Final pending") : null;
}
/** stamp("held") or stamp("baseline") -> <span class="stamp" data-grade="held">Held up</span> */
export function stamp(gradeOrKey, { small = false } = {}) {
  const grade = GRADE_LABEL[gradeOrKey] ? gradeOrKey : gradeFor(gradeOrKey).grade;
  return h("span", { class: "stamp" + (small ? " stamp--sm" : ""), dataset: { grade } }, GRADE_LABEL[grade]);
}
