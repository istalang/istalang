An office app keeps track of devices. `devices.ista` holds their table and the roles. Write `devices-page.ista`,
exporting three async functions of durable (`ista`) code:

- `listDevices(viewer: Viewer, search: String) -> Array<Row<Device>>`: the devices whose name or holder holds
  `search`, whatever the case and the spaces around it, sorted by name. Someone without the role `Desk` gets
  none.
- `takeBack(viewer: Viewer, id: RowId)`: the device in the row `id` is held by nobody (`""`) again. It changes
  nothing for someone without the role `Desk`.
- `devicesPage(viewer: Viewer)`, a page's process: it shows someone with the role `Desk` the page below, and
  someone without it nothing at all.

The page has:

- an input `Search`, which filters the list as it is typed;
- the line `<n> found`, for the devices listed, or `Nothing found` with none;
- a table with a row for each device listed: its name, who holds it or `In stock`, and, for one that is
  held, a button `Take back`. Once pressed, the list shows it back in stock.

The list always comes from the process: a view can't read the table itself.
