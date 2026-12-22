An office app lets people book a meeting room. `booking.ista` holds the types. Write `ask-booking.ista`, exporting:

`askBooking(viewer: Viewer) -> Booking`, an async function of durable (`ista`) code, that shows `viewer` a form,
waits for them to send it, and gives what they sent. The form goes away once it is sent.

The view is titled `Book a room` and has:

- the inputs `Room` (one line of text), `People` (a number), `Date` (a date), `Catering` (a switch or a checkbox)
  and `Note` (several lines), starting at the defaults of `Booking`;
- the cost, updated as they type: `Cost: <n> EUR`, 40 for the room, and 12 more per person with catering;
- while there are more than 10 people, the line `A big group: the desk will call you.`;
- while no room is named (blank counts as none), the line `Name a room first.`;
- a button `Book`, which sends the booking as it stands then.
