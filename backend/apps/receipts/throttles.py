"""Reading a receipt costs money (an AI call), so uploads are limited.

The rate is ``receipt_upload`` in ``REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]``.
"""

from rest_framework.throttling import SimpleRateThrottle


class ReceiptUploadThrottle(SimpleRateThrottle):
    """At most 30 receipt uploads per hour from one user."""

    scope = "receipt_upload"

    def get_cache_key(self, request, view):
        if not (request.user and request.user.is_authenticated):
            return None
        return self.cache_format % {"scope": self.scope, "ident": request.user.pk}
