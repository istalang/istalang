---
title: Call an API or an AI model
description: 'How durable code makes a request that survives a restart: declared in the program, made with fetch in the host. A weather service first, then an AI model whose answers have a type.'
references:
  - docs/spec/17-programs-and-the-host/02-extern-declarations.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - docs/spec/17-programs-and-the-host/04-values-at-the-boundary.md
  - docs/spec/14-persistence/00-persistence.md
  - src/stdlib/futures/futures.ista
next:
  - how-to/retry
  - how-to/idempotent-calls
  - tutorials/agent
---

A program has no network of its own. It declares the request as an `extern`, a function your host provides, and hands it over as a job, whose result is saved:

```ista title="weather.ista"
from '/std/runtime' import * as runtime

struct Weather { city: String, celsius: Float }

extern live async fn fetchWeather(city: String) -> Result<Weather>

ista async fn weatherIn(city: String) -> Result<Weather>:
  await runtime.delegate fetchWeather(city)
```

- **`live async`** says that the answer takes a while and that the request lives in the host's process.
- **The `Result`** is there because a service can fail.
- **`runtime.delegate`** makes the request once the instance is saved. If the process stops before the answer is saved, the request is made again. [Outside work from durable code](/reference/jobs/) explains why durable code can't call `fetchWeather` itself.

## Make the request in your host

The host is a JavaScript module, with each function under its [key](/reference/externs/):

```js title="host.mjs"
const failed = (code, message) => ({ _type: 'Err', error: { code, message } });

export default {
  '/pkg/weather.fetchWeather(String)': async (city) => {
    try {
      const query = new URLSearchParams({ city, key: process.env.WEATHER_KEY });
      const response = await fetch(`https://weather.example/v1/now?${query}`, {
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        return failed('http', `The weather service answered ${response.status}.`);
      }
      const { name, temperature } = await response.json();
      return { _type: 'Ok', value: { city: name, celsius: temperature } };
    } catch (error) {
      return failed('network', error.message);
    }
  },
};
```

- **The secret stays here.** The program never sees `WEATHER_KEY`.
- **The request has a time limit.** Without one, a service that never answers would keep the job waiting.
- **What can fail comes back as an `Err`,** which the program can handle. It never hears of a promise that rejects: `ista run` stops with a panic, and a host of your own makes the request again [the next time it runs the instance](/reference/externs/).
- **The value has the fields that `Weather` names.** An answer that doesn't fit the type is refused when it arrives.

## Try it

Add a `main` that asks for one city:

```ista title="weather.ista"
live async fn main() -> String:
  match await runtime.run("weather") weatherIn("Bern"):
    case Ok(weather): `${weather.celsius} °C in ${weather.city}`
    case Err(error): error.message
```

The option `--host` names the module with your functions:

```sh
npx ista run weather.ista --host host.mjs
```

In production, the same function goes into [your own host](/how-to/node-host/).

:::caution[Watch out]
After a crash a request can be sent twice. For one that only reads, that is harmless. One that pays, orders or sends needs [a key by which the service knows a repeat](/how-to/idempotent-calls/).
:::

## Ask a model for typed answers

A model is one more slow service, whose answer is text. Ask it for JSON, and `json.parse<Ticket>` checks that the text has the form of a `Ticket`:

```ista title="tickets.ista"
from '/std/futures' import * as futures
from '/std/json' import * as json

enum Urgency { Low, High(reason: String) }
struct Ticket { topic: String, urgency: Urgency }

extern live async fn askModel(prompt: String) -> Result<String>

ista async fn read(email: String) -> Result<Ticket>:
  const prompt = `Read this email. Answer only with JSON:
{"topic": "…", "urgency": {"_type": "Low"}}
or, if it can't wait,
{"topic": "…", "urgency": {"_type": "High", "reason": "…"}}

${email}`
  const reply = (await runtime.delegate askModel(prompt))?
  json.parse<Ticket>(reply)

ista async fn sorted(email: String) -> Result<Ticket>:
  await futures.retry(times: 3, backoff: 1s) read(email)
```

- **`_type` names the enum's variant,** which is how [JSON holds an enum](/reference/json-values/).
- **`futures.retry` tries again after an `Err`,** up to three times. A busy model gives one, and so does a reply of the wrong shape. [Retry a failing call](/how-to/retry/) has the details.

The code after `sorted` therefore only meets a real `Ticket`, or an `Err` after three tries. An answer that is saved is never asked for again, so a restart doesn't pay for it twice.

## Show an answer as it comes

A model can send its answer piece by piece, but a job gives one result. Collect the pieces in the host's function and return the whole. Meanwhile the host can send each piece to the screen itself.

To ask several services at once, [run the calls in parallel](/how-to/parallel/).
