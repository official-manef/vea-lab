---
name: reincarnation
description: Use when an existing website, landing page, or app needs a genuinely new design direction rather than polish, including requests such as redesign, revamp, rebrand the look, explore new concepts, make it surprising, or "rombak tampilan website" and "explore desain baru". Guides the exploration from studying the live product through distinct concepts, a working prototype, and the port into the codebase. Skip for small visual fixes, read-only UI audits, or brand-new products with no existing site.
license: MIT
metadata:
  author: "rahmanef"
  version: "0.1.0-preview.1"
  channel: "experimental"
  status: "experimental-routing-preview"
  field: "reincarnation"
---

# Reincarnation

Give an existing website a new body while its soul survives. The soul is what the product does, its facts, and the promises people rely on. The body is everything visible: layout, type, colour, imagery, motion, and the way a visitor moves through it.

This skill fixes the **process**, never the look. Two sites taken through it should not resemble each other. If the result could carry another company's logo unchanged, the exploration stopped too early.

## 1. Study the site as it is

Open the live site and the repository before having ideas. Capture desktop and mobile, use the main flow yourself, and read the project's own rules and tests.

Write a short **soul sheet**:

- **Purpose:** the one thing a visitor should be able to do or understand.
- **Visitor:** who arrives, from where, and what they already know.
- **Facts:** real names, copy, prices, links, statuses. Mark what is missing. Never fill a gap with an invented number, logo, quote, or URL.
- **Constraints:** framework, languages, accessibility, performance, security policy, owner rules.
- **Diagnosis:** two or three reasons the current design underperforms, each tied to something you saw.

## 2. Sort what lives and what may die

Make two lists. **Keeps:** purpose, facts, working URLs, accessibility, legal text, and the owner's explicit rules. **May die:** everything else, including layout, section order, palette, typefaces, and the hero.

This step matters because an old design quietly becomes the brief. When unsure whether something is soul or body, ask what would break for a visitor if it vanished. If only familiarity breaks, it may die.

## 3. Look at real references

Gather five to eight references and open each one. Judge what you saw, not its reputation.

- Mix sources: two from the same field, the rest from outside it, such as objects, print, games, tools, signage, or places.
- For each, note one **mechanism** worth learning, for example "one control changes the whole room". Borrow mechanisms, never layouts or assets.
- State an award only after confirming it at its source. Otherwise describe the work without the claim.
- If the owner names a site as the minimum bar, list what makes it work and treat that list as acceptance criteria.

## 4. Find concepts in the product's own world

Read [concept-exploration.md](references/concept-exploration.md) now. It explains how to derive, separate, and score concepts.

Produce at least three concepts that differ in metaphor **and** in what the visitor does. A new palette on the same page is one concept, not two. Describe each in five lines: idea, visitor's action, type, colour, risk.

Then drop the first idea that came to mind unless it still wins on the scorecard, because the first idea is usually the category's cliché. Also drop any concept that repeats the signature of a recent redesign for the same owner.

## 5. Choose

If the owner wants to choose, show the concepts side by side as small rough visuals and recommend one. If they said "surprise me" or gave you the decision, pick the strongest and say in one sentence why it fits this product.

Commit fully. Half a concept beside half of the old design looks like a mistake.

## 6. Prototype something that works

Build one self-contained HTML page with the real content before touching the codebase.

- The central interaction must work and must help the visitor understand or use the product. Decoration that only moves is not interaction.
- Every control does something real or is removed. Label simulated data as sample data.
- Keep one bold idea and let everything around it stay quiet.
- Include keyboard use, visible focus, reduced motion, and a mobile version designed for a thumb rather than squeezed from desktop.

## 7. Look, then fix

Render at about 320, 390, 768, 1440, and 1920 pixels, and in dark mode if the site has one. Read each screenshot as a stranger would, then operate every control.

Check for overflow, clipped or overlapping text, weak contrast, content hidden below the first screen, and console errors. Fix and look again until a full pass finds nothing. Do not claim a check that you did not run.

## 8. Present and take feedback

Show the prototype, the concept in one or two sentences, the references with links and the mechanism each contributed, and what is still simulated or undecided.

Read feedback by what it rejects:

| Feedback | Response |
| --- | --- |
| "Too similar", "surprise me", "don't anchor on the old one" | The concept failed. Return to step 4 and discard the anchor. Do not polish. |
| "I like it, but..." | The concept holds. Change the named part only. |
| "I don't understand it" | The metaphor costs too much. Make the first action obvious or choose a plainer concept. |
| Approval | Go to step 9. |

## 9. Bring it into the codebase

Build it with the project's own components, data, tokens, and rules, then compare it with the approved prototype at the same sizes.

- Update tests that described the old look so they describe the new behaviour. Never skip or weaken them.
- Update the project's design notes in the same change, including why the concept was chosen.
- Keep URLs, titles, analytics, and structured data unless the owner asked to change them.
- List unused old files instead of deleting them without permission.
- Open a pull request only with the owner's approval. Name what a visitor loses as well as what they gain.

## Done when

- Everything on the keep list is still there and still true.
- The concept can be explained in one sentence that only fits this product.
- The main action works by mouse, touch, and keyboard.
- Differences between the prototype and the shipped page are intentional and stated.
