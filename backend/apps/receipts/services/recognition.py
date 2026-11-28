"""Read the lines of a receipt photo.

The vision model is connected in FC-404. Until then ``read_receipt_lines``
says it is not available, and the receipt is marked as failed.
"""


class RecognitionUnavailableError(Exception):
    """No receipt recognition is connected yet."""


def read_receipt_lines(receipt):
    """Return the parsed result of a receipt (a JSON-ready dict)."""
    raise RecognitionUnavailableError
