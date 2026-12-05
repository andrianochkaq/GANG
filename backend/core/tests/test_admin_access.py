import pytest
from django.core.exceptions import ImproperlyConfigured
from django.http import Http404, HttpResponse
from django.test import RequestFactory

from core.admin_access import AdminAllowedAddressMiddleware


def run_middleware(path, allowed_entries, **headers):
    middleware = AdminAllowedAddressMiddleware(
        lambda request: HttpResponse("ok"), allowed_entries=allowed_entries
    )
    return middleware(RequestFactory().get(path, **headers))


def test_a_listed_address_reaches_the_admin():
    response = run_middleware(
        "/admin/login/", ["203.0.113.7"], REMOTE_ADDR="203.0.113.7"
    )

    assert response.status_code == 200


def test_an_unlisted_address_gets_not_found():
    with pytest.raises(Http404):
        run_middleware("/admin/login/", ["203.0.113.7"], REMOTE_ADDR="198.51.100.1")


def test_a_network_entry_covers_all_its_addresses():
    response = run_middleware("/admin/", ["10.0.0.0/8"], REMOTE_ADDR="10.20.30.40")

    assert response.status_code == 200


def test_an_empty_list_allows_nobody():
    with pytest.raises(Http404):
        run_middleware("/admin/", [], REMOTE_ADDR="127.0.0.1")


def test_the_api_is_not_limited():
    response = run_middleware("/api/me/", [], REMOTE_ADDR="198.51.100.1")

    assert response.status_code == 200


def test_the_proxy_address_is_the_last_forwarded_entry():
    response = run_middleware(
        "/admin/",
        ["203.0.113.7"],
        REMOTE_ADDR="172.18.0.2",
        HTTP_X_FORWARDED_FOR="203.0.113.7",
    )

    assert response.status_code == 200


def test_a_forged_forwarded_entry_does_not_open_the_admin():
    with pytest.raises(Http404):
        run_middleware(
            "/admin/",
            ["203.0.113.7"],
            REMOTE_ADDR="172.18.0.2",
            HTTP_X_FORWARDED_FOR="203.0.113.7, 198.51.100.1",
        )


def test_an_unreadable_address_gets_not_found():
    with pytest.raises(Http404):
        run_middleware("/admin/", ["203.0.113.7"], REMOTE_ADDR="not-an-address")


def test_an_invalid_entry_stops_the_start():
    with pytest.raises(ImproperlyConfigured):
        AdminAllowedAddressMiddleware(lambda request: HttpResponse(), ["nope"])
