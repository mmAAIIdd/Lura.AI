# Specification for a large change

Write `project-context/SPEC.md` when the work spans several tasks or sessions, or when the user has not decided how it should behave. A small known edit does not need one.

## Interview

Ask about one area at a time and stop when no open answer would change the build:

- **Outcome.** Who uses this, what do they do now, and what will they be able to do?
- **Behavior.** What happens on the main path, with no data, with wrong input, and after a failure?
- **Data and access.** What is stored, for how long, and who may see or change it?
- **Limits.** What must stay as it is? Which devices, languages or integrations matter?
- **Look.** For a screen, what should it resemble or avoid, and what must the user notice first?

Offer a recommended answer with each question. Record an answer the user leaves to you as an assumption.

## Outline

```markdown
# <Feature>

Status: draft | approved | done

## Outcome
Who gets what, in one or two sentences.

## Behavior
The main path, then empty, invalid and failure cases.

## Out of scope
What this change will not do.

## Acceptance criteria
- AC-1: observable result, and how to check it.

## Assumptions and open questions
Each assumption, and what changes if it is wrong.

## Tasks
Ordered slices, each with its paths, criteria and check.
```

Build from an approved specification in a fresh session. When a discovery contradicts it, update the file and tell the user before continuing. Set the status to done once every criterion is verified.
