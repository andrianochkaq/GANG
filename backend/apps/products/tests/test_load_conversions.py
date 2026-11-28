from io import StringIO

import pytest
from django.core.management import call_command
from django.core.management.base import CommandError

from apps.products.models import MeasurementConversion

pytestmark = pytest.mark.django_db


def test_command_loads_the_bundled_file():
    call_command("load_catalog", stdout=StringIO())
    output = StringIO()

    call_command("load_conversions", stdout=output)

    assert MeasurementConversion.objects.exists()
    assert "created" in output.getvalue()


def test_command_reports_a_bad_file(tmp_path):
    with pytest.raises(CommandError):
        call_command("load_conversions", file=str(tmp_path / "nothing.json"))
