---
name: frontend-design
description: Use before writing markup or styles for any new page, screen or widget, even a small one, and for a redesign. Sets a visual direction so the result does not look like a template.
license: Apache-2.0 (LICENSE.txt)
---

<!-- Generated from .agents/skills/frontend-design/SKILL.md. Do not edit. -->

# Frontend design

If the product already has a design system, follow it and use this page only for the choices it leaves open. The user's own direction always wins, including when they ask for one of the looks below.

## 1. Plan before code

Name the subject, the audience and the one job of the screen. Then write a plan of about ten lines:

- **Idea.** One element people should remember, taken from the subject's own world: its materials, tools, signs, documents or habits. Everything else stays quiet.
- **Color.** Four to six named values and what each is for.
- **Type.** One or two families chosen for this subject, a scale with clear steps, and weights with a purpose. Check that the fonts cover the page's language and load reliably.
- **Layout.** What the eye meets first, second and third. Sketch it in words or ASCII. The most important content sets the grid, not the other way round.
- **Words.** Real or realistic content in the user's language. A button says what happens: "Save changes", not "Submit".

## 2. Test the plan

Put another product's name on it. If nothing looks wrong, it is a template, so change the weakest choice. Generated pages cluster around these defaults:

- a cream background with a high-contrast serif and a terracotta accent
- a near-black background with one neon accent
- a purple or blue gradient behind a centered heading and two buttons
- identical rounded cards, each with an icon, a heading and one line, all with the same soft shadow
- a newspaper look made of hairline rules and dense columns
- small all-caps labels above every heading, 01 / 02 / 03 numbering on things that are not a sequence, one word of a headline in italic or color, arrows after every link
- big numbers with small labels, invented statistics and testimonials, filler such as "Powerful features"
- a fade-up on every section and a lift on every card

Use one only when the subject calls for it, and say why.

## 3. Build

- Set the colors, type scale and spacing as tokens first, and use only those.
- Vary size, density and alignment by importance. Equal treatment makes equal importance.
- Use a border, a card or a divider only where it separates things that differ.
- Reserve motion for one moment or for an answer to the user's action, and respect reduced motion.
- Design the empty, loading, error and long-text states with the same care.
- Keep text contrast at 4.5:1 or more, focus visible, lines under 80 characters, and the page usable at 360 px.

## 4. Look at it

Open the result at a narrow and a wide size and take a screenshot of each. Check what the eye meets first, whether the idea from the plan is visible, and what looks accidental. Remove one decoration that does no work. Fix what you find before you report. If you cannot render the page, say so.

Adapted from [Anthropic's frontend-design](https://github.com/anthropics/skills/tree/41bbe19d1a1a7eaab5e7bb9050a417e5c6cffc8f/skills/frontend-design) for product work with existing design systems.
