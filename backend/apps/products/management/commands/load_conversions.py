from django.core.management.base import BaseCommand, CommandError

from apps.products.services.conversion_loader import (
    DEFAULT_CONVERSIONS_PATH,
    ConversionFileError,
    load_conversions_file,
)


class Command(BaseCommand):
    help = (
        "Load the verified measurement conversions (grams per spoon). "
        "Load the catalog first. Safe to run again."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--file",
            default=str(DEFAULT_CONVERSIONS_PATH),
            help="Conversions JSON file. Default: the bundled conversions.json.",
        )

    def handle(self, *args, **options):
        try:
            result = load_conversions_file(options["file"])
        except ConversionFileError as error:
            raise CommandError(str(error)) from error
        self.stdout.write(
            self.style.SUCCESS(
                f"Conversions: {result.created} created, "
                f"{result.updated} updated, {result.unchanged} unchanged."
            )
        )
