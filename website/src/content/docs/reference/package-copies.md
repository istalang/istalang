---
title: Two copies of one package
description: Two packages may need different versions of a third. A program then holds both versions, or shares one where they are compatible, as the links in its package.ista say.
references:
  - docs/spec/13-modules-and-packages/02-packages.md
---

In many languages all parts of a program must agree on one version of a package, and an update of one part breaks another. In Ista each package gets the version it asked for. The price is that one package can then be in your program twice.

A shop uses the packages `router` and `forms`, and `router` uses `forms` as well, in an older version:

```mermaid
flowchart TD
  S["your shop"] --> F["/lib/forms, version 2.0.0"]
  S --> R["/lib/router"]
  R --> G["/lib/router:/lib/forms, version 1.4.2"]
```

The path of the second copy says how you get there: through `/lib/router`, to what that package calls `/lib/forms`. You meet such paths in messages and in `package.ista`, but can't import from them.

## Each package gets what it asked for

The two copies don't disturb each other, as long as no value goes from one to the other. Their types are different types, even where they look the same. Here `open` of the router takes a `Form`, and gets one from the wrong copy:

```text title="leave.ista"
from '/lib/forms/form' import Form
from '/lib/router/client' import open

fn leave() -> String: open(Form{title: "Leave"})
```

The message names each type with its path and version:

```text
leave.ista:4:28: error 5001: Expected /lib/router:/lib/forms/form.Form (github.com/owner/forms 1.4.2),
found /lib/forms/form.Form (github.com/owner/forms 2.0.0).
```

The way out is one copy for both: use a version of `forms` that is compatible with the router's, or a router that uses the newer `forms`.

## Sharing one copy

Where two versions are compatible, `ista add` and `ista update` let both use one copy, the one with the higher version. If yours is the lower one, nothing is shared, because you asked for that version. Had the shop asked for version 1.7.0, `ista add` would write this line among the links in `package.ista`:

```text
"/lib/router:/lib/forms": Symlink(path: "/lib/forms")
```

It says that the router's `forms` is the same copy as yours, so a `Form` fits both. The command also tells you:

```text
/lib/router:/lib/forms is shared as /lib/forms now, which renames its functions.
```

- **Compatible** means the same first number, such as 1.4.2 and 1.7.0. Below 1.0 the first two must agree, such as 0.3.1 and 0.3.5, and below 0.1 all three.
- **You can write such a line yourself,** as `Source.Symlink(path: "/lib/forms")`, and then run `ista vendor`. For versions that aren't compatible it is refused (error 6016).

## Overriding a link of a dependency

A package you use may link a version of `forms` with a bug. You can put another in its place with the same kind of path:

```text
"/lib/router:/lib/forms": Source.Git(url: "github.com/acme/forms", ref: "fix")
```

- **Only your own package can do this.** A package you use can't change what others get.
- **The link must exist.** When the router no longer uses `forms`, the line is an error (6014), so no old override stays behind unnoticed.
- **It is still a copy of its own.** Even at the same version as yours, its types are different types. Only `Source.Symlink` makes them the same.

## Names stay when versions change

A running instance and your host know a function by its path, such as `/lib/router/client.open`. The version isn't part of it, so an update renames nothing.

Moving a package to another path does rename its functions. Instances that wait inside one then need [their old build](/concepts/versions/), and your host has to provide its `extern` functions under the new [keys](/reference/externs/). Sharing moves a copy too, which is why `ista add` prints the old and the new path.
