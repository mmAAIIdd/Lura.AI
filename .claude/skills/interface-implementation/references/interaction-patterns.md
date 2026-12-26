# Dynamic interactions

- **Dialog or drawer.** Use the project's modal primitive. Set initial focus where it helps the current task, check the keyboard exit, and restore focus to the trigger or its logical successor if the trigger was removed. Test the sequence with a keyboard.
- **Async form.** Keep entered values on recoverable failure. Show the error near the failed field or action, and keep it discoverable without relying on color. If duplicate submit is harmful, prevent it while pending and coordinate with the server contract.
- **Search or filter.** When results can arrive out of order, ignore superseded responses or cancel them. Check the case where the older request returns last. Verify the selected filter, displayed results, and empty state agree.
