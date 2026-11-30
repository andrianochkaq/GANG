import os

from celery import Celery
from celery.signals import after_setup_logger, after_setup_task_logger

from core.log_filters import SecretRedactingFilter

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings.dev")

celery_app = Celery("config")
celery_app.config_from_object("django.conf:settings", namespace="CELERY")
celery_app.autodiscover_tasks()


@after_setup_logger.connect
@after_setup_task_logger.connect
def add_secret_redaction(logger, **kwargs):
    """Keep codes and tokens out of the worker log."""
    for handler in logger.handlers:
        handler.addFilter(SecretRedactingFilter())
