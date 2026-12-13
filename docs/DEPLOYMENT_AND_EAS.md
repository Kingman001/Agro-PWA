# External Deployment & Expo EAS Build Guide

## 1. Local / Staging Full Stack via Docker Compose

```bash
cd infra
docker compose up --build -d
# Run database migrations once Postgres is healthy:
docker compose exec api alembic upgrade head
```

Services started:
- PostgreSQL 16 + PostGIS 3.4: `localhost:5432`
- MinIO (S3/R2 local emulator): `localhost:9000` (Console `:9001`)
- Redis: `localhost:6379`
- FastAPI Backend (`services/api`): `http://localhost:8000` (Swagger docs at `/docs`)
- Next.js Web Admin (`apps/web`): `http://localhost:3001`

## 2. Production Cloud Services Configuration
Supply credentials via environment variables (never commit `.env` files):
- **PostgreSQL + PostGIS**: Managed Postgres (RDS, Neon, Supabase, or Cloud SQL with `postgis` enabled).
- **Clerk**: Create application, enable RS256 JWKS, configure `CLERK_ISSUER`, `CLERK_JWKS_URL`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, and `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY`.
- **Cloudflare R2 / Amazon S3**: Provision bucket `glean-agro-media`, enable CORS PUT for web/mobile direct uploads, and configure `S3_ENDPOINT_URL`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`.

## 3. Building Mobile Apps with Expo EAS (`apps/mobile`)

```bash
cd apps/mobile
npm install
npx eas login
npx eas build --platform android --profile preview   # Internal APK for field officers
npx eas build --platform all --profile production    # Play Store / App Store binaries
```
