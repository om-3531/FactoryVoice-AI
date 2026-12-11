import logging
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.api.v1.health import router as health_router
from app.api.v1.factory import router as factory_router
from app.api.v1.factory import database

VERSION = '0.1.0'

@asynccontextmanager
async def lifespan(application: FastAPI):
    if os.getenv('FACTORYVOICE_ENV') == 'development':
        chat = os.getenv('FACTORYVOICE_CHAT_PROVIDER', 'gemini')
        voice = os.getenv('FACTORYVOICE_VOICE_PROVIDER', 'disabled')
        # Allowlist provider names so arbitrary environment contents never reach logs.
        chat = chat if chat in ('gemini', 'deterministic') else 'unknown'
        voice = voice if voice in ('disabled', 'mock', 'gemini', 'local-whisper') else 'unknown'
        logging.getLogger('uvicorn.error').info('FactoryVoice %s | database=%s | chat=%s | voice=%s', VERSION, database.path, chat, voice)
    yield


def create_app() -> FastAPI:
    """Create the API application without initializing external integrations."""
    application = FastAPI(
        title="FactoryVoice AI API",
        version=VERSION,
        lifespan=lifespan,
        description="Local Phase 1 API foundation. No industrial integrations are active.",
    )
    application.include_router(health_router, prefix="/api/v1")
    application.include_router(factory_router, prefix="/api/v1")
    return application


app = create_app()
