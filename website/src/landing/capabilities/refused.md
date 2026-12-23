Two mistakes that would show up days into a run, which the landing's capabilities show the compiler refusing.

```ista error 5025 title="settle.ista"
from '/std/time' import * as time

extern fn chargeCard(id: String) -> Result<String>

ista async fn settle(id: String) -> String:
  time.delay(1d)
  chargeCard(id)
  "paid"
```
