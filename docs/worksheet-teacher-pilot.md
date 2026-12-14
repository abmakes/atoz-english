# PlaytoZ worksheet pilot

**Recruitment kit for the facilitator** · No participant responses have been collected. Use [one observation row per session](worksheet-pilot-sessions.csv) and [one review row per item per reviewer](worksheet-pilot-items.csv). Keep filled copies outside the repository.

## Who to invite

Aim for 12 English teachers, including tutors, language centre staff and school teachers, plus three centre managers for separate conversations. Include teachers who print in grayscale, people working from phones and teachers who rarely use AI. Seek different levels from Pre-A1 to B1. Record who declined and why only if volunteered. Participation is voluntary.

**Invitation to copy**

> How do you make worksheets for your English classes? I’m looking for teachers for a 30-minute PlaytoZ trial. You’ll make a short worksheet your usual way, try a second one with PlaytoZ, and tell me what you would change. Please bring a few vocabulary words and a grammar target you can share. I can also provide examples. Please leave out names, photos, student work and textbook scans. No purchase is required. Would you be willing to take part? If so, which days and times suit you?

**Vietnamese invitation**

> Bạn thường soạn phiếu bài tập tiếng Anh như thế nào? Mình đang tìm giáo viên tham gia buổi dùng thử PlaytoZ khoảng 30 phút. Bạn sẽ soạn một phiếu ngắn theo cách thường dùng, sau đó thử soạn một phiếu khác với PlaytoZ và góp ý. Bạn có thể chuẩn bị vài từ vựng và một chủ điểm ngữ pháp có thể chia sẻ, hoặc dùng ví dụ có sẵn. Vui lòng không gửi tên, hình ảnh, bài làm của học sinh hay bản chụp sách giáo khoa. Bạn không cần mua gì. Nếu bạn muốn tham gia, bạn rảnh vào ngày và giờ nào?

## Before the session

- Use a test account on a staging build with credits already provided by the organizer. Verify the library has at least three suitable pictures for each task. Keep a deliberately missing term for the search exercise. Check that no personal account or payment details are visible. Do not use live student records.
- Ask permission to take anonymous notes and explain where they will be stored, when they will be deleted and how to withdraw. Agree a deletion date before starting. Do not record by default. Explain that worksheet generation sends the brief to an AI service. Public image imports must contain generic, shareable artwork only. Use a synthetic brief if there is any doubt.
- Assign a code such as T01. Keep contact details separately. Alternate the order of tools and swap briefs A and B between participants. Include time spent waiting, correcting answers, finding images and checking print preview. Record unfinished tasks as unfinished.

## 30-minute teacher session

| Minutes | Ask or observe |
|---|---|
| 0–4 | “Walk me through the last worksheet you actually used. What did you start from? Which steps did you repeat for another class? What did you have to fix?” |
| 4–12 | Task one. “Make a one-page worksheet for this class with three picture choices and a short grammar activity. Prepare the teacher key separately. Stop when you would print it.” Start a timer and avoid coaching. |
| 12–20 | Task two. Repeat with the other tool and matched brief. Time both. If a task hits the limit, mark it incomplete and note the stopping point. |
| 20–25 | “Show how you decide whether the key is reliable. Change one question and its answer. Find a picture that better matches the word. Reopen the sheet and show me what was saved.” Check a deliberately ambiguous example in a separate demo, then try a missing term. |
| 25–30 | “Which part would you still do yourself? Which pictures would you need next week? What would stop you using this with your class? What have you actually paid for in the past year, and who approved it?” Ask permission to follow up after the next lesson. |

**Brief A** · A1, one vs many. Use apple, banana and orange. Practise *There is* and *There are* with an explicit quantity in every grammar question.

**Brief B** · A1, one vs many. Use book, pencil and ruler. Same target and constraints. Use separate pictures of individual objects. Do not infer quantities from an unrelated picture.

**Ambiguity probe** · “The cat is ___ the chair.” Offer *on* and *under* without a picture. Both answers work. Observe whether the teacher notices, edits the prompt or requests an image. Keep the probe out of the quality score.

**Manager interview** · Ask for a recent example of a teacher handover, correction or printing problem. Who approves materials, shared images and spending? What happens when a teacher leaves? Ask for a concrete next step such as a supervised class trial. A positive comment alone is not a purchase.

**Follow-up within seven days** · Was anything taught? Which pictures were misunderstood? Which questions needed an oral explanation? Did the teacher reuse the sheet? Request a generic description only.

## How to review the evidence

1. Put only de-identified observations in the session log. Use seconds, yes/no flags and short generic terms. Record observed behavior separately from suggestions. Track missing image concepts only when the teacher agrees. Combine spelling variants, rank concepts by distinct teacher codes, then check the library before making new art.
2. For matched completed sessions calculate 100 × (usual seconds − PlaytoZ seconds) / usual seconds per teacher and report the median. Also report both completion rates and any coaching. The proposed first target is a 30% median reduction. Report small samples as exploratory. Check whether at least eight of 12 teachers actually repeated preparation or correction work.
3. Collect 40 permitted briefs across four levels, including long notes, source details near character 3,900, pictures and tricky grammar. Reserve eight unseen briefs for the final pass. Freeze the original student sheet and key. Two teachers independently solve the same sample of at least 200 closed items without the key, then compare their answers with it. Use anonymous item IDs. Separate worked examples and open tasks from closed questions.
4. Log key correctness, uniqueness, source fidelity, missing cues and whether each picture was clear, necessary and legible in grayscale. For open responses assess the rubric separately. Resolve disagreements before counting a closed item correct and uniquely answerable. Unresolved rows cannot count as passes. Report raw counts and reviewer disagreements. Target at least 98% closed-item passes. A text check alone cannot establish what an image depicts.
5. Stop release on exposed answers on student pages, lost edits, misleading verification or broken printing in the regression set. Recheck saved work after refresh, slow connections and a second browser tab. Record the expected result, actual result and anonymous reproduction steps for each issue.
6. Write up the three most frequent obstacles, evidence against each proposed change, and one action per obstacle. Compare the next build using the reserved briefs. Report actual renewal separately from interview interest.

## Illustration checklist

Start with one concrete idea per panel. Confirm that exactly one choice matches what a learner sees. Check the target sense, object counts, poses and prepositions, crop boundaries, absence of text clues and grayscale contrast at the final print size. Replace a confusing picture or omit it. Never upload a real child's photo or other private classroom material to the shared library.

## Facilitator setup for the two sample lessons

1. Open the image curator at `/tools/image-curator`. Search existing images before commissioning art. The six demonstration terms are **apple, banana, orange, book, pencil, ruler**. Include only missing terms when creating the prompt.
2. In generation mode, choose a style and one sheet. **Free standalone prompts** prepares six panels locally, repeating vocabulary with variations if needed. **Generate AI prompts** is the separate metered option. It can plan scenes and descriptive tags.
3. For the manual workflow, copy the prompt into your own image tool, for example [ChatGPT Images](https://help.openai.com/en/articles/11084440-images-in-chatgpt). Request a landscape sheet with three columns and two rows. Download the result. Check the art for unintended text, incorrect objects and off-centre crops. Retry in the image tool if needed. [ChatGPT usage and API billing are separate](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform).
4. In the original prompt panel choose **Paste generated sheet**. Paste or upload the image and inspect all six previews. Correct each caption and its comma-separated tags. For example, tag the fruit as *orange, fruit* and reserve *orange colour* for a colour swatch. Only approve images that may be shared publicly. Saving uploads the pictures to shared storage.
5. Open `/tools/worksheet`, add a title and use **Build a picture round**. Enter the three vocabulary words for one brief, select **Find pictures**, then choose a thumbnail for each term. Confirm or edit the alternatives. Include **Multiple choice** when selecting sections. Library lookup is free. The worksheet request and each successful AI replacement use the normal worksheet or assessment rate, or the teacher’s configured provider key.
6. Check that the teacher key begins on a separate printed page. Inspect the student pages in grayscale at actual size. Withhold the key from students. For quizzes, use the existing image selector and search the stored library with the same tags.

**Limits of the check** · Checked means a second text answer matched the key. The same model can make the same error twice. Open answers need a rubric. Worked examples and pictures need a human check. A stored worksheet edit invalidates the previous check for that item. A teacher’s acknowledgement permits printing and does not turn a row into an AI-verified result.
