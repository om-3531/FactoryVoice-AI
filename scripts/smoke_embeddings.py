"""One opt-in provider call using only synthetic public sample phrases."""
import asyncio
import os

from google import genai
from google.genai import types


async def main():
    model = os.getenv('FACTORYVOICE_EMBEDDING_MODEL', 'gemini-embedding-001')
    try:
        async with genai.Client(http_options=types.HttpOptions(
                timeout=10000, retry_options=types.HttpRetryOptions(attempts=1))).aio as client:
            response = await asyncio.wait_for(client.models.embed_content(
                model=model, contents=['motor vibration', 'मोटर में कंपन है', 'मोटरमध्ये कंपन आहे'],
                config=types.EmbedContentConfig(task_type='SEMANTIC_SIMILARITY')), timeout=15)
        vectors = response.embeddings or []
        print(f'provider_success model={model} vectors={len(vectors)} dimensions={[len(v.values or []) for v in vectors]}')
    except Exception as error:
        print(f'provider_failed type={type(error).__name__} status={getattr(error, "code", "unknown")}')
        raise SystemExit(1)


if __name__ == '__main__':
    asyncio.run(main())
