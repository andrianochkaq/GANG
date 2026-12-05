# End-to-end tests

Playwright drives the real app (React, Django, PostgreSQL, Redis, Celery)
in Docker. Run them with `bash scripts/e2e.sh`.

Journeys: sign-up with an email code and colour choice, adding a product,
the AI Chef with the cooked write-off, adding products from a receipt, an
invitation link with joining and approval, and a recipe of the journal
(save, edit, delete).

Nothing leaves the machine:

- the LLM provider is `mock-ai/server.py`, which answers with the recorded
  replies in `mock-ai/fixtures/`;
- email goes to Mailpit, and the tests read the codes from its API;
- text messages are printed and the Telegram bot is not started.

`backend/e2e_settings.py` is the Django settings module of the stack.
