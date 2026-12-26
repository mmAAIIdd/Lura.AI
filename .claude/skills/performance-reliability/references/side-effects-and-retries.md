# Side effects and retries

| Failure window | Design decision |
| --- | --- |
| Response is lost after commit | When the contract requires replay, scope the durable key to the caller and operation. Bind it to the request. Commit the key and replayable result with the mutation. Define behavior for the same key with different input. |
| Business change commits before publish | Persist the event or send intent in the same local transaction. Publish outside it and account for redelivery. |
| A worker crashes after the external effect but before recording success | Reuse a stable operation key if the provider supports deduplication. Otherwise reconcile the outcome before retrying an ambiguous operation. |

Validate the specific window by injecting failure between the two steps, retrying, and asserting the final durable state and number of effects. A lock held during one process execution cannot ensure deduplication across a crash.
