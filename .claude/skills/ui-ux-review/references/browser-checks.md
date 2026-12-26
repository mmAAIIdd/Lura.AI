# Browser checks for a changed flow

| When the change affects | Try this in a rendered build | Evidence of a defect |
| --- | --- | --- |
| A sticky header, footer or overlay | Use Tab and Shift+Tab through the last controls at a narrow viewport. Record the focused element and its visible position. | Focus moves behind the footer. The action exists in the DOM but a keyboard user cannot see which action is selected. |
| A form with validation | Paste a realistic value, submit with one invalid field, correct it and submit again. Capture focus, the error association and the retained values. | The error appears below the fold while focus stays on Save, or a valid neighboring value disappears on retry. |
| A shareable filter or paginated list | Apply a filter, open a result, go Back, then reload or open the copied URL. Compare the visible control, list and position against the expected navigation contract. | The chip still says “Open” while the list shows all statuses, or the shared URL opens the wrong page. |
| Drag, swipe or hover actions | Perform the same task using a keyboard and a single tap or click. Check an icon-only control's accessible name. | A row can be reordered by dragging, but a keyboard user has no equivalent action. |
| Animated state changes | Enable reduced motion and repeat the interaction. Interrupt it with another input while it is in progress. | Removing the animation also removes the confirmation, or an interrupted transition leaves controls unusable. |

Adapted from [Vercel's Web Interface Guidelines](https://github.com/vercel-labs/web-interface-guidelines/blob/434b7f91364665f2f733b310ec54809bf8f37937/AGENTS.md). For an assistive-technology announcement, direct observation requires the relevant assistive technology.
