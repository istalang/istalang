An office gives each person a training budget. `budgets.ista` holds the table and the amounts. Write
`training.ista`, exporting:

- `renewal`, a constant `Schedule` that runs `renewBudgets` every year on 1 February at 06:00;
- `renewBudgets(at: Time)`, an async function of durable (`ista`) code: everyone with the role `Staff` gets
  `yearly` euros. What they had left is kept too, but at most `carried` of it. Someone with no row in the table
  gets one, with `yearly`. Rows of people who aren't staff stay as they are. Each person renewed is sent the
  notice `Your training budget is <left> EUR.`;
- `spend(person: PersonId, euros: Int) -> Result<Int, String>`, an async function of durable code, which takes
  `euros` off what a person has left and gives what remains. It refuses, changing nothing, an amount below 1
  with `Nothing to spend.`, and one above what is left with `Only <left> EUR left.` (someone with no row has 0
  left);
- `showBudget(viewer: Viewer)`, an async function of durable code, a service's process: it shows `viewer` the
  view `Training budget`, with `<left> EUR left` and an input `Course costs` (a number). While the number is more
  than what is left, the line `<n> EUR too much` shows by how much; otherwise `<n> EUR would remain`, `<n>` being
  what is left minus it. The view stays shown once the function has ended.
