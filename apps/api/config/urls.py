"""Root URL configuration for MeshOps Control Plane."""

from django.contrib import admin
from django.urls import include, path

from apps.core.views import ApiRootView, HealthCheckView

urlpatterns = [
    path("admin/", admin.site.urls),
    path("health/", HealthCheckView.as_view(), name="health-check"),
    path(
        "api/v1/",
        include(
            [
                path("", ApiRootView.as_view(), name="api-v1-root"),
            ]
        ),
    ),
]
