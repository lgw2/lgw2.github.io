# P vs. NP betting pool

Lives at umaal.org/pvsnp/. Files starting with `_` (like this one) are not published by Jekyll.

## Adding and updating bets: `bets.json`

One line per bet, in the order they came in (that sets the stacking order on the timeline):

```json
[
  { "name": "Sam", "date": "2026-12-11", "answer": "P!=NP", "paid": false },
  { "name": "Priya", "date": "2026-12-24", "answer": "P=NP", "paid": true },
  { "name": "Robin", "date": "never", "paid": false }
]
```

- `date`: `"YYYY-MM-DD"`, or `"never"` for "not resolved by March 12, 2027" (no `answer` then).
- `answer`: `"P=NP"` or `"P!=NP"`.
- `paid`: `false` when the bet comes in (shown faded, counted as tentative), `true` once paid.
- Every line except the last needs a comma at the end. A typo in this file stops the whole
  timeline from loading, so check that the page still loads after you push.
- Don't put emails in this file: it is public.

## Setting up the Google Form

1. Create a form with these questions:
   - **Display name** (short answer, required)
   - **Date** (date question)
   - **Answer** (multiple choice, required) with exactly these choices:
     `P = NP`, `P ≠ NP`, `Not resolved by March 12, 2027`
2. Settings → Responses → **Collect email addresses** (so you get emails without a question for it).
3. ⋮ menu → **Get pre-filled link**. Fill in any date and any answer, click **Get link**, and copy it.
   It looks like
   `https://docs.google.com/forms/d/e/XXXX/viewform?usp=pp_url&entry.111=2026-12-11&entry.222=P+%3D+NP`
4. In `app.js`, fill in the `FORM` block at the top:
   - `url`: the part before `?`
   - `dateEntry`: the `entry.…` name in front of the date (`entry.111` above)
   - `answerEntry`: the `entry.…` name in front of the answer (`entry.222` above)
