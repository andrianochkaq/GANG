"""The Chef costs money per message, so each user gets 30 messages an hour.

The rate is ``chef_message`` in ``REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]``.
Counters live in Redis (the default cache).
"""

from rest_framework.throttling import SimpleRateThrottle


class ChefMessageThrottle(SimpleRateThrottle):
    """At most 30 messages per hour from one user."""

    scope = "chef_message"

    def get_cache_key(self, request, view):
        if not (request.user and request.user.is_authenticated):
            return None
        return self.cache_format % {"scope": self.scope, "ident": request.user.pk}
