"""The profile: body measurements and the water and calorie settings.

``/api/me/profile/`` belongs to the signed-in user. The profile is made
the first time it is read, with every feature off.
"""

from drf_spectacular.utils import extend_schema
from rest_framework.generics import RetrieveUpdateAPIView
from rest_framework.response import Response

from apps.accounts.models import UserProfile
from apps.accounts.serializers import ApiErrorSerializer, ProfileSerializer
from apps.accounts.views.responses import build_validation_error_response


class ProfileView(RetrieveUpdateAPIView):
    serializer_class = ProfileSerializer
    # PUT would force every field; the app only ever sends the changed ones.
    http_method_names = ["get", "patch", "head", "options"]

    def get_object(self):
        profiles = UserProfile.objects.select_related("user")
        profile, _ = profiles.get_or_create(user=self.request.user)
        return profile

    @extend_schema(
        responses=ProfileSerializer,
        summary="Read the profile; it is made on the first read",
    )
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    @extend_schema(
        request=ProfileSerializer,
        responses={200: ProfileSerializer, 400: ApiErrorSerializer},
        summary="Update measurements, water and calorie settings",
    )
    def patch(self, request, *args, **kwargs):
        serializer = self.get_serializer(
            self.get_object(),
            data=request.data,
            partial=True,
        )
        if not serializer.is_valid():
            return build_validation_error_response(serializer)
        serializer.save()
        return Response(serializer.data)
