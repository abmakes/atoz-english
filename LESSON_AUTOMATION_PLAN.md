# PlaytoZ lesson automation plan

Product decision memo · 14 December 2026 · Proposed work, subject to a paid pilot

**Build “Prepare my next class” first.** A teacher picks yesterday’s quiz or a page of notes, approves one teaching goal, and leaves with a printable worksheet, a game and a short homework check. The next time the teacher opens the dashboard, actual mistakes suggest a five-minute review. Measure the minutes saved from opening the source to having materials ready to teach.

Start with English teachers who teach the same unit to several mixed-level groups each week, especially at private language centres. Vietnam is a proposed first pilot market within Southeast Asia. Test a second market independently. The [interactive example](docs/lesson-dashboard-concept.html) uses fictional classroom data.

## 1. What the research changes

| Evidence | Product decision | Limit |
|---|---|---|
| [OECD TALIS 2024, Viet Nam](https://gpseducation.oecd.org/CountryProfile?primaryCountry=VNM&topic=TA) reports 11.2 hours of individual lesson planning and preparation per week. The [country note](https://www.oecd.org/en/publications/results-from-talis-2024-country-notes_e127f9e2-en/viet-nam_2a361394-en.html) reports 64% using AI in their work. | Ask teachers to bring a real unit and time their existing workflow. Compete on the remaining work after the first draft. | Self-reports from lower-secondary education. Private language centres may differ. |
| [EdTech Hub, AI in Southeast Asia, tables 2–3 and pp. 31–33](https://docs.edtechhub.org/lib/XWRW9BUJ/download/IHQMU4S8#page=24) reports materials creation at 86% and lesson planning at 75% among respondents to its AI-use question. Over half reported using personal mobile data for AI access. | Prioritize small downloads, mobile review, printed materials and easy editing. | The full sample was 260, including 67 from Vietnam and seven from Thailand. It skewed toward early adopters and public schools. Multiple responses were allowed. |
| In the [British Council survey of 1,348 English teachers](https://www.teachingenglish.org.uk/publications/case-studies-insights-and-research/artificial-intelligence-and-english-language), materials creation ranked first among AI tasks. [British Council classroom guidance](https://www.teachingenglish.org.uk/professional-development/teachers/planning-lessons-and-courses/differentiation-language-classroom) recommends models, sentence starters and extension work. | Keep the same objective across versions. Let teachers vary the support and challenge. | The survey concerns usage. The guidance offers teaching strategies. Neither establishes willingness to pay. |
| The [EEF Aila randomized trial](https://educationendowmentfoundation.org.uk/projects-and-evaluation/projects/aila-teacher-choices-trial/) found about 49 minutes less preparation per week with comparable resource quality. Use fell over ten weeks and covered roughly 7% of lessons in an average week. Many teachers adapted existing materials. | Put **Reuse last lesson** beside **Start from a page**. Track repeat use and revision time after the novelty wears off. | English primary schools, across subjects. PlaytoZ has to demonstrate its own savings. |
| [Kim and Webb’s review of 48 second-language experiments](https://onlinelibrary.wiley.com/doi/10.1111/lang.12479) found an advantage for spaced practice. A [classroom retrieval review](https://eric.ed.gov/?id=EJ1319572) found benefits across many settings, with limited coverage outside Western research contexts. | Offer a short review in the next class and a fresh check a week later. Use new examples of the same skill. | The timing is a pilot choice. Neither study validates an automated diagnosis or a PlaytoZ learning claim. |

### What teachers might buy

The strongest evidence of actual personal spending found here comes from [NZCER, table 11](https://www.nzcer.org.nz/sites/default/files/downloads/Generative%20artificial%20intelligence%20in%20Aotearoa%20New%20Zealand%20primary%20schools%E2%80%94Teacher%20and%20student%20survey%20findings.pdf#page=24). Of 154 primary teachers answering, 41 paid personally for AI tools. These were self-selected New Zealand respondents. **The local conversion rate is unknown.** Competitor offers provide starting prices and feature expectations only.

| Commercial evidence | Implication for the offer |
|---|---|
| [Azota](https://azota.vn/bao-gia/) lists individual VIP from 149,000 VND monthly or 999,000 VND annually. | A local assessment price reference. Compare the teacher’s total current spend and renewal terms. |
| [Twee](https://media.twee.com/price) lists US$6.50 Basic and US$10.50 Pro per month billed annually. Pro bundles source scanning, CEFR checks, response review, editable exports and branding. | A direct English-teaching comparison. A single generator will be easy to substitute. |
| [Teach-This](https://www.teach-this.com/membership) offers an ESL resource library and worksheet, slide and game tools for US$89.99 per year. [Wordwall](https://wordwall.net/price-plans) bundles printable and interactive activities. | Give teachers one reusable set of activities with consistent vocabulary and keys. |
| [Diffit](https://web.diffit.me/individual-teacher-subscription) offers basic differentiation and printing free. Its US$14.99 US monthly plan adds office exports, alignment and deeper reuse. [Wayground](https://help.wayground.com/support/solutions/articles/158000404957-create-and-assign-differentiated-versions-of-the-same-assessment-quiz) already supports differentiated assessments. | Test paid demand for preserving teachers’ edits across classes, editable formats and follow-up work. Basic difficulty switches alone have weak differentiation. |
| [Linguahouse for schools](https://www.linguahouse.com/en-GB/subscription-plans/schools) packages teacher licences, learner review and school branding. | Offer centre managers a shared, approved unit library and reliable handovers after individual teachers show repeat usage. |

## 2. Fix the worksheet problems that cost teachers time

PlaytoZ already has Pre-A1 to B1 setup, picture questions, one- and two-page layouts, worked examples, editable rows, answer keys, quiz-based lessons, a second AI answer check and run reports. Keep those investments. The first release should fix these observed gaps.

| Priority | Current behavior in the repository | Change and acceptance test |
|---|---|---|
| P0 · Keep the source | [The store](src/lib/lesson/worksheet-store.ts) accepts 4,000 characters. [The prompt](src/lib/lesson/worksheet-generation.ts) inserts only the first 2,000 of pasted text. | Extract objectives, vocabulary, named facts and exclusions across the accepted input. Let the teacher pin or remove them. A target appearing only near character 3,900 must be shown or explicitly flagged. Mark added examples separately from facts in the source. |
| P0 · Make checks visible | [The solver](src/lib/lesson/worksheet-generation.ts) omits some rows, ignores missing replies, and can report an error while the run is marked OK. [Standalone creation](src/app/api/tools/worksheets/route.ts) passes generated rows through the approved selection path. | Show counts for checked, needs review, unchecked and open response. A missing check must stay visible. Require acknowledgment of unresolved warnings before publishing. Let the teacher set an answer, alternatives or a marking guide and record an override. |
| P0 · Protect edits | [Single-item replacement](src/app/tools/worksheet/%5Bid%5D/page.tsx) drops the full source and grammar. [The assessment route](src/app/api/ai/assess-lesson/route.ts) skips the solver on item retries. [The paper editor](src/components/lesson/WorksheetPaper.tsx) allows wording changes independently of the key. | Keep source, skill, exercise type, image, answer format, word bank and space constraints. Recheck changed items and dependent keys. Preserve locked rows byte-for-byte. Add undo, saved status and version checks to prevent a late save overwriting new edits. |
| P1 · Repair only defects | [The generator](src/lib/lesson/worksheet-generation.ts) requests a new page when counts fall short. [Run reports](src/app/tools/worksheet-runs/page.tsx) sit outside the paper. | Retain valid rows and request only missing items. Show the issue beside the row. Include automated repairs in the original price. Offer accept, edit, replace and undo. Check for duplicates, answer leakage, ambiguous distractors and missing word-bank entries. |
| P1 · Finish the print job | Printing and optional keys exist today. | Add a low-ink A4 preview, writing-space controls and separate teacher/student files. Verify page breaks, grayscale contrast and key numbering after edits or omissions. Pilot editable DOCX before building several cloud integrations. |

**Quality benchmark.** Curate 40 teacher-permitted briefs across four bands with short and long inputs, images, incomplete notes and tricky grammar. Have two English teachers independently mark a sample of at least 200 closed items. Record wrong or ambiguous answers, missed targets, misleading checks, edits per page, elapsed preparation time, retries and provider cost. Keep a held-out subset. Block release on any answer leakage, lost teacher edits or broken print layouts in the fixed examples. Proposed target for the broader blind sample is at least 98% correct, uniquely answerable closed items. Report counts and disagreements alongside the percentage.

## 3. Make the dashboard work in teaching order

The [teacher dashboard](src/components/management_ui/ProfilePage.tsx) opens on creation tools. The [assignment hub](src/components/management_ui/AssignmentsPanel.tsx) already brings together quizzes, stories and speaking tasks. Keep old links and direct creation tools available.

| Surface | What the teacher sees | One useful action |
|---|---|---|
| **Today** | Next class, minutes available, last lesson, unfinished preparation and one reason to review a skill. An empty account gets a sample lesson or source import. | Prepare next class, resume or start teaching. |
| **Classes** | Group nickname, level, meeting days, unit, printer and projector preferences, familiar words and common sticking points. Start without names or student accounts. | Adapt an approved lesson for another group, keeping teacher edits. |
| **Lessons** | One searchable record for each unit with source, objective, worksheet versions, key, game, homework and speaking prompt. Show draft, reviewed, taught and due-for-review states. | Change a target once and preview affected materials before updating them. |
| **Review** | Missed items, common wrong choices, submission count, evidence limits and any draft waiting for approval. | Select a real error, draft three fresh examples and schedule a follow-up. |

### A 45-minute example

**A1 · Comparing animals.** The teacher chooses a previous quiz and pins *tall*, *fast*, *big* and *than*. The dashboard proposes five minutes of recall, eight minutes modelling comparisons, twelve minutes of pair practice, ten minutes of a quiz game, seven minutes of independent work and a three-minute exit check.

1. **Prepare.** Show the objective and vocabulary for approval. Offer a single page or a complete set. If the teacher has only 30 minutes, trim activities and preserve the exit check.
2. **Differentiate.** Give everyone the same facts about two animals. The supported sheet has a model and a word bank. The core sheet asks for the comparative form. The extension asks for two original comparisons and a correction. All versions share two comparable exit questions and have separate keys.
3. **Teach.** Open one screen with instructions, a timer, the game launch and a paper fallback. Avoid regenerating approved material when the teacher changes the timer or switches games.
4. **Follow up.** Reuse the approved quiz for a short multiple-choice assignment. For paper-only classes, let the teacher type item-level error counts or select a troublesome question. No scanning is required.
5. **Return.** In a fictional example, 8 of 18 first submissions selected *more big*. Show the actual question and alternatives. The teacher can mark it as a wording problem, dismiss it or draft a five-minute contrast between *bigger* and *more interesting*. Suggest a fresh check next week. Never publish or spend credits in the background by default.

### Why the report needs a change first

[Homework reporting](src/lib/homework/report.ts) groups by normalized display name and shows the best score, while item errors include repeat attempts. A persistent learner can therefore dominate the error count. Keep that report for practice. Compute a separate first-completed-attempt view using assignment-scoped identifiers, label it **submissions**, exclude challenges and show the denominator. Shared devices and duplicate names limit individual inference. Use class-level signals only until reliable roster controls exist.

Initially suggest a review only with at least eight eligible submissions and four choosing the same distractor. Treat these as adjustable pilot thresholds. For smaller samples show counts and allow teacher selection. Send the model the target, anonymized question and aggregate error pattern only. Keep student identities, recordings and contact details out of prompts.

## 4. Package and price the time saved

These are **test offers**. Existing production prices and entitlements stay unchanged.

| Offer | What to test | Price hypothesis for Vietnam |
|---|---|---|
| Try it | Free manual creation, basic games, a sample lesson and one bounded trial pack for a verified teacher. Keep answer corrections and access to saved work available. | Free. Add trial controls before moving away from the current zero-credit default. |
| Teacher | Saved classes, reuse, lesson packs, worksheets at multiple support levels, editable export and mistake-based reviews. | Test 99,000 versus 149,000 VND per month for the same 100 credits. Do not vary features during this price test. |
| Personal keys | Same individual preparation workflow with the teacher’s own keys. Explain provider bills before purchase. | Test 249,000 VND once. Validate long-term storage and support costs separately. |
| Centre | Shared approved units, brand templates, role-based editing, pooled usage, staff handover and monthly usage summaries. | Seek a paid five-seat pilot at 599,000 VND per month with 500 pooled credits. Start with a facilitated pilot and explicit service limits. |

**Show the total before generation.** At the [current rates](src/lib/billing/meter.ts), an image scan, quiz and worksheet are three separate one-credit requests. Reusing the quiz for a game and homework should add zero. A 100-credit grant covers 33 such sets with one credit left, before extras. An additional support sheet and a later AI review bring the proposed total to five, or 20 sets per grant. Quote optional story images separately. A new story with four images currently costs 21 credits. Always show the funding source, remaining balance and any added cost.

For the South African business, set local prices per target country in [Paddle](https://developer.paddle.com/build/products/offer-localized-pricing/) and confirm [ZAR payouts](https://www.paddle.com/help/manage/get-paid/can-i-be-paid-in-my-local-currency). Explicitly test [Vietnamese dong pricing](https://developer.paddle.com/changelog/2024/vietnamese-dong-vnd-supported-currency/). [Paddle’s published fee](https://www.paddle.com/pricing) includes a fixed component. Compare monthly and term billing after measuring actual checkout fees. Evaluate each offer on net receipts less inference, retries, storage, support and refunds. Include unspent rollover credits in cost scenarios. Avoid a permanent unlimited plan.

## 5. Build and validate in this order

Indicative sequencing for one product engineer with teacher reviewers. The weeks are planning estimates. Start interviews and a manually prepared paid pilot immediately so that renewal evidence can arrive during development.

| Window | Deliverable | Decision to advance |
|---|---|---|
| Weeks 1–2 | Observe 12 teachers and three centre managers preparing real classes. Time existing work. Establish the test set, check coverage and fix source loss and item replacement. | At least eight teachers independently show repeated preparation or correction work. If the pain is elsewhere, revise the first workflow. |
| Weeks 3–4 | Ship **Use this quiz for my next class** behind a feature flag. Include the class preset, one editable sheet, key, existing game and homework link with a cost preview. | In matched tasks the median preparation time falls at least 30%, including review and printing. Meet the quality benchmark. |
| Weeks 5–6 | Add duplicate-for-class, support and extension versions, a saved lesson record, review warnings and a low-ink print pack. Pilot DOCX with teachers who currently retype materials. | At least 12 of 20 activated teachers use a second lesson within 14 days. Check which features they actually used. |
| Weeks 7–8 | Add first-submission statistics, a paper tally, teacher-approved warm-ups and a delayed check. | At least half of teachers who see an eligible suggestion use or adapt it in class. Review rejected suggestions and compare fresh-item results. |
| Weeks 9–12 | Review payments and renewals for teachers enrolled by week 7. Evaluate two centre pilots. | Expand after repeat paid use and positive contribution at heavy usage. Build centre administration only with two paying centres. |

### Paid pilot and stop rules

- Recruit 40 self-paying teachers who have already taught one trial lesson. Randomly offer the same plan at the two monthly prices, 20 per group, balancing solo tutors and centre staff. Use a clearly disclosed pilot price and the same onboarding. Record actual payment, payment failure, refund, week-four use and renewal. Ask non-buyers what they used instead. Test personal keys separately with teachers who already have provider accounts.
- A proposed initial continuation signal is **at least eight paying teachers out of 40 and at least 75% renewing for month two**. Wait until each buyer has reached their first renewal date. Treat this small cohort as directional. Do not declare a price winner from a handful of purchases. If prep becomes faster but few pay, investigate reimbursement and centre purchasing before adding generators. If people pay once but rarely return, prioritize reuse and lesson history.
- Track **weekly teachers who use a pack in class and return to prepare another**. Count a print, game launch or assignment as a usage signal, then ask a sample whether the material was taught. Log source type, review duration, edits, skipped checks, cost, reuse, checkout and renewal with pseudonymous IDs. Exclude raw classroom content.

### Engineering boundaries

1. Add a teacher-owned class and a versioned lesson record with an optional source quiz, approved brief, objective IDs, revision history and links to outputs. The existing [LessonKit](prisma/schema.prisma) is tied to one quiz. Preserve it for current flows. Bring standalone worksheet tables under migrations and import existing sheets without changing links.
2. Give every row a stable ID, source reference, skill, accepted answers or rubric, check status and teacher lock. Changes invalidate dependent checks. Published assignments keep their own snapshot.
3. Use one job per requested output and a persistent idempotency key per job. Reuse the existing credit ledger and personal-key controls. A retry after a lost response must return the saved result without charging again. Show partial progress, preserve successful items and retry only failed steps.
4. Keep classroom data separate from billing administration. Require owner checks for every class, source, version and assignment. Use manual approval before sending messages or scheduling assignments. Follow the [production checklist](PRODUCTION.md) before taking payments or using real student records.

**Defer** automated essay grading, student ability labels, camera-based marking, a full school information system and automatic parent messaging. Revisit them only when observed teacher work, paid demand and a data-handling plan justify the added complexity.
