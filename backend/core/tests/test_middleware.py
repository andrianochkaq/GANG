import pytest
from django.http import HttpResponse
from django.test import RequestFactory

from core.middleware import ADMIN_POLICY, API_POLICY, ContentSecurityPolicyMiddleware


def run_middleware(path, response=None):
    middleware = ContentSecurityPolicyMiddleware(
        lambda request: response or HttpResponse()
    )
    return middleware(RequestFactory().get(path))


def test_the_api_gets_the_strictest_policy():
    response = run_middleware("/api/me/")

    assert response["Content-Security-Policy"] == API_POLICY
    assert "default-src 'none'" in API_POLICY
    assert "frame-ancestors 'none'" in API_POLICY


def test_the_admin_site_may_load_its_own_files():
    response = run_middleware("/admin/login/")

    assert response["Content-Security-Policy"] == ADMIN_POLICY


def test_the_interactive_docs_get_no_policy():
    response = run_middleware("/api/docs/")

    assert "Content-Security-Policy" not in response


@pytest.mark.parametrize("path", ["/api/me/", "/admin/"])
def test_a_policy_set_by_a_view_is_kept(path):
    own = HttpResponse()
    own["Content-Security-Policy"] = "default-src 'self'"

    assert run_middleware(path, own)["Content-Security-Policy"] == "default-src 'self'"
