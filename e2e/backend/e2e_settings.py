"""Django settings of the end-to-end stack (docker-compose.e2e.yml).

Everything of ``config.settings.dev``, plus the three outside services
replaced so a test run needs no network and no key:

- the LLM provider is the stand-in in ``e2e/mock-ai`` (its address comes
  from ``E2E_MOCK_AI_URL``);
- email goes to Mailpit, as in development;
- text messages are printed, and the Telegram bot is not started;
- the email-code limit per caller address is raised, so many journeys can sign up in one run.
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

# Every journey signs up its own user (the invitation journey two), so a run
# asks for more email codes from one address than the production limit of
# 5 an hour. Only the limit of the caller's address is raised, in the
# throttle and in the code service; the limit per email address stays.
CODE_IP_REQUESTS_PER_HOUR = 1000
REST_FRAMEWORK = {  # noqa: F405
    **REST_FRAMEWORK,  # noqa: F405
    "DEFAULT_THROTTLE_RATES": {
        **REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"],  # noqa: F405
        "code_ip": "1000/hour",
        "login_ip": "1000/hour",
    },
}

SMS_BACKEND = "core.sms.ConsoleSmsBackend"
TELEGRAM_BOT_TOKEN = ""
