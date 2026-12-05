"""Keep the Django admin reachable only from listed addresses."""

import ipaddress

from django.core.exceptions import ImproperlyConfigured
from django.http import Http404

ADMIN_PATH = "/admin/"
FORWARDED_FOR_HEADER = "HTTP_X_FORWARDED_FOR"


def parse_allowed_networks(entries):
    """Turn ``["203.0.113.7", "10.0.0.0/8"]`` into network objects."""
    networks = []
    for entry in entries:
        try:
            networks.append(ipaddress.ip_network(entry, strict=False))
        except ValueError as error:
            raise ImproperlyConfigured(
                f"ADMIN_ALLOWED_IPS has an invalid address: {entry!r}."
            ) from error
    return networks


def read_client_address(request):
    """Return the caller's address, or ``None`` when it cannot be read.

    The proxy in front appends the address it saw to ``X-Forwarded-For``, so
    the last entry is the one that cannot be forged by the caller.
    """
    forwarded = request.META.get(FORWARDED_FOR_HEADER, "")
    last_forwarded = forwarded.split(",")[-1].strip()
    raw_address = last_forwarded or request.META.get("REMOTE_ADDR", "")
    try:
        return ipaddress.ip_address(raw_address)
    except ValueError:
        return None


class AdminAllowedAddressMiddleware:
    """Answer 404 to ``/admin/`` for every address that is not listed.

    An empty list allows nobody: the admin stays closed until an address is set.
    """

    def __init__(self, get_response, allowed_entries=None):
        self.get_response = get_response
        if allowed_entries is None:
            from django.conf import settings

            allowed_entries = getattr(settings, "ADMIN_ALLOWED_IPS", [])
        self.allowed_networks = parse_allowed_networks(allowed_entries)

    def __call__(self, request):
        if request.path.startswith(ADMIN_PATH) and not self._is_allowed(request):
            raise Http404
        return self.get_response(request)

    def _is_allowed(self, request):
        address = read_client_address(request)
        if address is None:
            return False
        return any(address in network for network in self.allowed_networks)
