"""Development Django settings for MeshOps Control Plane."""

from django.core.management.utils import get_random_secret_key

from .base import *  # noqa: F403
from .base import REST_FRAMEWORK, SECRET_KEY

DEBUG = True

if not SECRET_KEY:
    SECRET_KEY = get_random_secret_key()

REST_FRAMEWORK["DEFAULT_RENDERER_CLASSES"] = [
    "rest_framework.renderers.JSONRenderer",
    "rest_framework.renderers.BrowsableAPIRenderer",
]
