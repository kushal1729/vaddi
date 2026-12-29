# The repayment score

A number from 0 to 100 that says how well one person has repaid **you**. It is worked out from your own records with the fixed formula below. No AI takes part, nothing is looked up, and nothing is shared.

It is not a credit bureau score. It knows nothing about the person's other debts, income or promises. Use it to decide whom to call first. Do not refuse someone because of the number alone.

The code is [score.ts](../packages/engine/src/score.ts), with tests beside it.

## The formula

| Part | Weight | What it looks at |
|---|---|---|
| Paying on time | 45 | Each month's vaddi, and how many days late it came |
| Up to date | 20 | How long the oldest unpaid vaddi has been waiting |
| Paid back so far | 15 | Everything repaid, against everything still owed |
| Returning the principal | 10 | Whether loans came back by the day you agreed |
| Length of record | 10 | How many months of on-time payments you have seen |

Each part gets 0 to 100 points, and the score is their weighted average. A part with nothing to judge, such as returning the principal when no loan has ended, passes its weight to the others.

### Points for each part

Between two values the points follow a straight line.

| Part | Points |
|---|---|
| Paying on time (days late) | 3 or fewer: 100. 15: 83. 22: 67. 30: 50. 60: 33. 90: 17. 120 or more: 0 |
| Up to date (days behind) | 3 or fewer: 100. 30: 60. 60: 30. 90 or more: 0 |
| Paid back so far (share) | None: 20. A quarter: 55. Half: 80. All: 100 |
| Returning the principal (days late) | 7 or fewer: 100. 30: 75. 90: 40. 180 or more: 0 |
| Length of record (on-time months) | None: 0. 6: 40. 12: 65. 24: 90. 36 or more: 100 |

### Rules

- **Recent months count more.** A month's weight halves every 12 months, and months older than three years are left out.
- **Bigger months count more.** Missing ₹20,000 matters more than missing ₹200.
- **Money covers the oldest month first.** Vaddi paid in advance is never late. A month counts as paid once 90% of it is in.
- **A short record cannot score high.** It starts near 60 and earns the rest.
- **Two limits.** The score is at most 40 while someone is over 90 days behind, and at most 25 once money has been lost.
- **No score at first.** It appears once three months have fallen due, or a loan has ended.

| Score | Shown as |
|---|---|
| 80 to 100 | Strong |
| 60 to 79 | Fair |
| 40 to 59 | Take care |
| 0 to 39 | Weak |

## Examples

One loan of ₹1,00,000 at ₹2 vaddi:

| What happened | Score |
|---|---|
| 3 months, all on time | 69 |
| 1 year, all on time | 83 |
| 3 years, all on time | 95 |
| 3 years, always 10 days late | 79 |
| 3 years, always 45 days late | 55 |
| Paid well for 31 months, then stopped 5 months ago | 40 |

## Where it comes from

No published formula fits private lending, so this one borrows its shape from scores that are public about their weights. The exact numbers are our own judgement, and they have not been tested against real defaults.

- **Payment history matters most.** It is 35% of [FICO](https://www.myfico.com/CreditEducation/WhatsInYourScore.aspx) and 41% of [VantageScore 4.0](https://www.capitalone.com/learn-grow/money-management/what-is-vantagescore/). The amount owed and the length of the record come next.
- **Points for days late** follow the shape of [PAYDEX](https://www.dnb.com/content/dam/web/data-and-ai/cross/content/paydex-score-factsheet/DnB_Paydex_Score_Factsheet.pdf), which scores businesses by how late they pay.
- **30, 60 and 90 days** are the points at which [Indian banks mark a loan as stressed](https://www.idbi.bank.in/pdf/Consumer-Education-on-SMA-NPA.pdf). Many other countries use the same steps.
- **Old lateness fades**, as it does in [credit reports](https://www.experian.com/blogs/ask-experian/how-long-do-late-payments-stay-on-credit-reports/).

It leaves out anything that could be unfair to judge by, such as age, religion, caste, sex, place or family.
