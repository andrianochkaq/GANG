"""Security headers that Django does not add on its own."""

# The API answers with JSON only: nothing on it may load or be framed.
API_POLICY = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"
# The admin site serves its own scripts, styles and icons.
ADMIN_POLICY = (
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; "
    "frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
)
ADMIN_PATH = "/admin/"
# The interactive docs load Swagger UI from a CDN; they get no policy here.
UNRESTRICTED_PATHS = ("/api/docs/",)


class ContentSecurityPolicyMiddleware:
    """Add a ``Content-Security-Policy`` header to every response."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        if "Content-Security-Policy" in response:
            return response
        if request.path.startswith(UNRESTRICTED_PATHS):
            return response
        policy = ADMIN_POLICY if request.path.startswith(ADMIN_PATH) else API_POLICY
        response["Content-Security-Policy"] = policy
        return response
