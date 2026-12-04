from apps.accounts.services.codes import (
    MAX_CODE_REQUESTS_PER_HOUR,
    get_ip_request_limit,
)


def test_ip_limit_is_five_codes_an_hour_by_default(settings):
    if hasattr(settings, "CODE_IP_REQUESTS_PER_HOUR"):
        del settings.CODE_IP_REQUESTS_PER_HOUR

    assert get_ip_request_limit() == MAX_CODE_REQUESTS_PER_HOUR == 5


def test_ip_limit_can_be_raised_by_a_setting(settings):
    settings.CODE_IP_REQUESTS_PER_HOUR = 1000

    assert get_ip_request_limit() == 1000
