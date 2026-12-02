"""Phase 1 baseline endpoint tests."""

import pytest
from django.urls import reverse
from rest_framework.test import APIClient


@pytest.mark.django_db
def test_health_endpoint_returns_ok() -> None:
    client = APIClient()
    response = client.get(reverse("health-check"))

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}


def test_api_v1_root_returns_metadata() -> None:
    client = APIClient()
    response = client.get(reverse("api-v1-root"))

    assert response.status_code == 200
    assert response.json() == {
        "service": "meshops-api",
        "version": "v1",
        "status": "ok",
    }
