from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import get_settings
from app.modules.auth_rbac.router import router as auth_router
from app.modules.crops_seasons.router import router as crops_router
from app.modules.farmers.router import router as farmers_router
from app.modules.farms_gis.router import router as farms_router
from app.modules.field_ops.router import router as monitoring_router
from app.modules.inventory.router import router as inventory_router
from app.modules.media.router import router as media_router
from app.modules.orgs_hubs.router import router as orgs_router
from app.modules.programmes.router import router as programmes_router
from app.modules.reporting_audit.router import router as reports_router
from app.modules.sync.router import router as sync_router

settings = get_settings()

app = FastAPI(
    title=settings.APP_NAME,
    version="1.0.0",
    description="Modular monolith REST API for Glean Agro Operations (PostgreSQL + PostGIS + Clerk RBAC + Offline Sync)",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health_check():
    return {"status": "ok", "service": "glean-agro-api"}


api_prefix = settings.API_V1_PREFIX
app.include_router(auth_router, prefix=api_prefix)
app.include_router(orgs_router, prefix=api_prefix)
app.include_router(farmers_router, prefix=api_prefix)
app.include_router(farms_router, prefix=api_prefix)
app.include_router(crops_router, prefix=api_prefix)
app.include_router(monitoring_router, prefix=api_prefix)
app.include_router(inventory_router, prefix=api_prefix)
app.include_router(programmes_router, prefix=api_prefix)
app.include_router(media_router, prefix=api_prefix)
app.include_router(reports_router, prefix=api_prefix)
app.include_router(sync_router, prefix=api_prefix)
