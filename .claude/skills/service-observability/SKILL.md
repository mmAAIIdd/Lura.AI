---
name: service-observability
description: Add or review service logs, metrics, traces, and alerts for a specific operational failure or visibility gap.
---

<!-- Generated from .agents/skills/service-observability/SKILL.md. Do not edit. -->

# Service observability

Name the failure or decision the signal must support, and add the least that answers it.

- **Logs.** Use structured events with a stable name, the outcome and a request or operation ID. Exclude secrets, tokens and personal data.
- **Metrics.** Cover rate, errors, duration and saturation of the operation. Keep labels bounded: a route template is safe, a user ID or raw URL is not.
- **Traces.** Pass context across HTTP calls, queues and background jobs, and mark failed spans.
- **Alerts.** Alert on what users feel. Each alert needs a threshold, a time window, an owner and a first action.

Trigger one success and one failure, then find both using only the new signals. Document what remains invisible, and do not claim production visibility from a local test alone.
