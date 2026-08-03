from contextlib import asynccontextmanager

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

load_dotenv()

from .mcp_server import mcp as _mcp_instance  # noqa: E402
from .routers import leave  # noqa: E402

_mcp_instance.settings.streamable_http_path = "/"
_mcp_instance.settings.stateless_http = True
_mcp_asgi = _mcp_instance.streamable_http_app()


@asynccontextmanager
async def lifespan(app: FastAPI):
    async with _mcp_instance.session_manager.run():
        yield


app = FastAPI(title="Vignesh Hair & Skin Clinic API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3001", "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(leave.router)


@app.get("/health")
def health():
    return {"status": "ok"}


app.mount("/mcp", _mcp_asgi)
