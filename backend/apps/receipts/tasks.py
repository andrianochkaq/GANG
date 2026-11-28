"""Celery tasks of the receipts app."""

from celery import shared_task

from .models import Receipt, ReceiptStatus
from .services.recognition import RecognitionUnavailableError, read_receipt_lines

RECEIPT_QUEUE = "ai"
RECOGNITION_UNAVAILABLE_MESSAGE = "Розпізнавання чеків поки що недоступне."
RECOGNITION_FAILED_MESSAGE = "Не вдалося розпізнати чек. Спробуйте ще раз."


@shared_task
def parse_receipt(receipt_id):
    """Read a receipt photo and save the result or the reason it failed."""
    receipt = Receipt.objects.filter(pk=receipt_id).first()
    if receipt is None or receipt.status != ReceiptStatus.UPLOADED:
        # Deleted meanwhile, or already taken by another run.
        return
    receipt.status = ReceiptStatus.PROCESSING
    receipt.save(update_fields=["status", "updated_at"])
    try:
        receipt.result = read_receipt_lines(receipt)
        receipt.status = ReceiptStatus.READY
        receipt.error_message = ""
    except RecognitionUnavailableError:
        receipt.status = ReceiptStatus.FAILED
        receipt.error_message = RECOGNITION_UNAVAILABLE_MESSAGE
    except Exception:
        receipt.status = ReceiptStatus.FAILED
        receipt.error_message = RECOGNITION_FAILED_MESSAGE
    receipt.save(update_fields=["status", "result", "error_message", "updated_at"])
