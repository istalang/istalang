`library.ista` holds what a library's app does: its pages, its services and its scheduled work. Write
`app.ista`, exporting `init()`, an async function of durable (`ista`) code: the app's one process, which
registers the app below and runs it.

- Title `Library`, summary `Books, who has them, and when they are due`.
- Roles: `Role.Readers`, titled `Readers`, and `Role.Librarians`, titled `Librarians`.
- Pages: `catalog`, titled `Catalog`, for everyone, runs `catalogPage`; `desk`, titled `Desk`, for librarians,
  runs `deskPage`.
- Services: `borrow`, titled `Borrow a book`, described `Finds a book and lends it to you`, for readers and
  librarians, runs `borrowBook`; `addBook`, titled `Add a book`, described `Puts a new book in the catalog`,
  for librarians, runs `addBook`.
- Schedules: `reminders` runs `remindReaders` every day at 08:30; `stocktake` runs `takeStock` on 2 January at
  midnight, every year.

The names above (`catalog`, `reminders`, …) are those the app registers its pages, services and schedules by.
