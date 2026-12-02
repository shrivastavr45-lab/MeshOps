"""Test Django settings for MeshOps Control Plane."""

from django.core.management.utils import get_random_secret_key

from .base import *  # noqa: F403
from .base import SECRET_KEY

DEBUG = False

if not SECRET_KEY:
    SECRET_KEY = get_random_secret_key()
