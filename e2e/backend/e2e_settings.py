"""Django settings of the end-to-end stack (docker-compose.e2e.yml).

Everything of ``config.settings.dev``, plus the three outside services
replaced so a test run needs no network and no key:

- the LLM provider is the stand-in in ``e2e/mock-ai`` (its address comes
  from ``E2E_MOCK_AI_URL``);
- email goes to Mailpit, as in development;
- text messages are printed, and the Telegram bot is not started.
"""

import os

import core.ai.client as ai_client
import core.ai.images as ai_images

from config.settings.dev import *  # noqa: F403

MOCK_AI_URL = os.environ["E2E_MOCK_AI_URL"].rstrip("/")

# The provider addresses are module constants of core/ai; point them at the stand-in.
ai_client.OPENAI_URL = f"{MOCK_AI_URL}/v1/chat/completions"
ai_images.OPENAI_IMAGES_URL = f"{MOCK_AI_URL}/v1/images/generations"

AI_PROVIDER = "openai"
# Not a secret: the stand-in accepts any key.
AI_API_KEY = "e2e-mock-key"
AI_MAX_RETRIES = 0

SMS_BACKEND = "core.sms.ConsoleSmsBackend"
TELEGRAM_BOT_TOKEN = ""
