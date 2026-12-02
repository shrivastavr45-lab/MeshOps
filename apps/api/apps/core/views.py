"""Core health and API root views."""

from django.db import DatabaseError, connections
from rest_framework import status
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView


class HealthCheckView(APIView):
    """Verify API availability and PostgreSQL connectivity."""

    authentication_classes = []
    permission_classes = []

    def get(self, request: Request) -> Response:
        try:
            with connections["default"].cursor() as cursor:
                cursor.execute("SELECT 1;")
                cursor.fetchone()
        except DatabaseError:
            return Response(
                {"status": "degraded", "database": "unavailable"},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        return Response(
            {"status": "ok", "database": "ok"},
            status=status.HTTP_200_OK,
        )


class ApiRootView(APIView):
    """Versioned API v1 root endpoint."""

    authentication_classes = []
    permission_classes = []

    def get(self, request: Request) -> Response:
        return Response(
            {
                "service": "meshops-api",
                "version": "v1",
                "status": "ok",
            },
            status=status.HTTP_200_OK,
        )
