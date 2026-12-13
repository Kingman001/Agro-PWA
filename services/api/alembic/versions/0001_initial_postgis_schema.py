"""Initial PostgreSQL + PostGIS schema for Glean Agro Operations

Revision ID: 0001_initial_postgis
Revises:
Create Date: 2026-12-13
"""

from alembic import op
import sqlalchemy as sa

revision = "0001_initial_postgis"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Enable PostGIS extension on PostgreSQL
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("CREATE EXTENSION IF NOT EXISTS postgis;")

    op.create_table(
        "users",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("clerk_user_id", sa.String(128), nullable=False, unique=True),
        sa.Column("email", sa.String(160), nullable=False, unique=True),
        sa.Column("display_name", sa.String(120), nullable=False),
        sa.Column("role", sa.String(40), nullable=False),
        sa.Column("station", sa.String(120), nullable=False, server_default=""),
        sa.Column("hub_id", sa.String(64), nullable=True),
        sa.Column("active", sa.Boolean, nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "agro_hubs",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("hub_code", sa.String(32), nullable=False, unique=True),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("state", sa.String(80), nullable=False),
        sa.Column("managed_lgas", sa.JSON, nullable=False),
        sa.Column("manager_name", sa.String(100), nullable=False),
        sa.Column("manager_phone", sa.String(24), nullable=False),
        sa.Column("version", sa.Integer, nullable=False, server_default="1"),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "farmer_groups",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("group_code", sa.String(32), nullable=False, unique=True),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("lga", sa.String(80), nullable=False),
        sa.Column("hub_id", sa.String(64), sa.ForeignKey("agro_hubs.id"), nullable=False),
        sa.Column("group_head_farmer_id", sa.String(64), nullable=True),
        sa.Column("group_head_name", sa.String(100), nullable=False),
        sa.Column("group_head_phone", sa.String(24), nullable=False),
        sa.Column("cooperative", sa.String(120), nullable=True),
        sa.Column("version", sa.Integer, nullable=False, server_default="1"),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "farmers",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("registration_number", sa.String(32), nullable=False, unique=True),
        sa.Column("full_name", sa.String(120), nullable=False),
        sa.Column("national_id", sa.String(32), nullable=False, server_default=""),
        sa.Column("phone", sa.String(24), nullable=False),
        sa.Column("gender", sa.String(16), nullable=False),
        sa.Column("date_of_birth", sa.String(20), nullable=False),
        sa.Column("community", sa.String(80), nullable=False),
        sa.Column("lga", sa.String(80), nullable=False),
        sa.Column("hub_id", sa.String(64), sa.ForeignKey("agro_hubs.id"), nullable=False),
        sa.Column("farmer_group_id", sa.String(64), sa.ForeignKey("farmer_groups.id"), nullable=False),
        sa.Column("cooperative", sa.String(120), nullable=False, server_default=""),
        sa.Column("crops", sa.JSON, nullable=False),
        sa.Column("primary_crop", sa.String(60), nullable=False),
        sa.Column("farm_size_estimate_ha", sa.Float, nullable=False, server_default="0"),
        sa.Column("status", sa.String(32), nullable=False, server_default="Pending Verification"),
        sa.Column("photo_media_id", sa.String(64), nullable=True),
        sa.Column("national_id_photo_media_id", sa.String(64), nullable=True),
        sa.Column("gps_latitude", sa.Float, nullable=True),
        sa.Column("gps_longitude", sa.Float, nullable=True),
        sa.Column("gps_accuracy_meters", sa.Float, nullable=True),
        sa.Column("registered_by", sa.String(64), nullable=False),
        sa.Column("registered_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("version", sa.Integer, nullable=False, server_default="1"),
    )

    op.create_table(
        "farm_plots",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("plot_code", sa.String(32), nullable=False, unique=True),
        sa.Column("farmer_id", sa.String(64), sa.ForeignKey("farmers.id"), nullable=False),
        sa.Column("location_name", sa.String(120), nullable=False),
        sa.Column("lga", sa.String(80), nullable=False),
        sa.Column("hub_id", sa.String(64), sa.ForeignKey("agro_hubs.id"), nullable=False),
        sa.Column("latitude", sa.Float, nullable=False),
        sa.Column("longitude", sa.Float, nullable=False),
        sa.Column("area_hectares", sa.Float, nullable=False),
        sa.Column("perimeter_meters", sa.Integer, nullable=False, server_default="0"),
        sa.Column("gps_verified", sa.Boolean, nullable=False, server_default=sa.text("false")),
        sa.Column("crop_types", sa.JSON, nullable=False),
        sa.Column("soil_type", sa.String(80), nullable=False),
        sa.Column("irrigation_type", sa.String(80), nullable=False),
        sa.Column("status", sa.String(32), nullable=False),
        sa.Column("boundary_polygon", sa.JSON, nullable=False),
        sa.Column("boundary_wkt", sa.String(4000), nullable=False),
        sa.Column("health_score", sa.Integer, nullable=True),
        sa.Column("mapped_by", sa.String(64), nullable=False),
        sa.Column("mapped_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("version", sa.Integer, nullable=False, server_default="1"),
    )
    if bind.dialect.name == "postgresql":
        op.execute(
            "ALTER TABLE farm_plots ADD COLUMN geom geometry(Polygon, 4326) GENERATED ALWAYS AS (CASE WHEN boundary_wkt <> '' THEN ST_GeomFromText(boundary_wkt, 4326) ELSE NULL END) STORED;"
        )
        op.execute("CREATE INDEX idx_farm_plots_geom ON farm_plots USING GIST (geom);")

    op.create_table(
        "crop_definitions",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("crop_code", sa.String(24), nullable=False, unique=True),
        sa.Column("name", sa.String(80), nullable=False, unique=True),
        sa.Column("category", sa.String(40), nullable=False),
        sa.Column("expected_cycle_days", sa.Integer, nullable=False),
        sa.Column("standard_yield_kg_per_ha", sa.Float, nullable=False),
        sa.Column("active", sa.Boolean, nullable=False, server_default=sa.text("true")),
    )

    op.create_table(
        "crop_planting_cycles",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("farm_plot_id", sa.String(64), sa.ForeignKey("farm_plots.id"), nullable=False),
        sa.Column("farmer_id", sa.String(64), sa.ForeignKey("farmers.id"), nullable=False),
        sa.Column("crop_id", sa.String(64), sa.ForeignKey("crop_definitions.id"), nullable=False),
        sa.Column("crop_name", sa.String(80), nullable=False),
        sa.Column("season_name", sa.String(64), nullable=False),
        sa.Column("variety", sa.String(80), nullable=False),
        sa.Column("planted_area_ha", sa.Float, nullable=False),
        sa.Column("planting_date", sa.String(20), nullable=False),
        sa.Column("expected_harvest_date", sa.String(20), nullable=True),
        sa.Column("actual_harvest_date", sa.String(20), nullable=True),
        sa.Column("expected_yield_kg", sa.Float, nullable=False, server_default="0"),
        sa.Column("harvested_yield_kg", sa.Float, nullable=False, server_default="0"),
        sa.Column("status", sa.String(32), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "field_monitoring_logs",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("log_number", sa.String(32), nullable=False, unique=True),
        sa.Column("farm_plot_id", sa.String(64), sa.ForeignKey("farm_plots.id"), nullable=False),
        sa.Column("farmer_id", sa.String(64), sa.ForeignKey("farmers.id"), nullable=False),
        sa.Column("officer_id", sa.String(64), nullable=False),
        sa.Column("officer_name", sa.String(120), nullable=False),
        sa.Column("visit_date", sa.String(20), nullable=False),
        sa.Column("crop_stage", sa.String(80), nullable=False),
        sa.Column("pest_severity", sa.String(24), nullable=False),
        sa.Column("pest_names", sa.JSON, nullable=False),
        sa.Column("weed_pressure", sa.String(24), nullable=False),
        sa.Column("soil_moisture", sa.String(24), nullable=False),
        sa.Column("estimated_yield_bags", sa.Integer, nullable=False),
        sa.Column("issues_detected", sa.String(1000), nullable=False),
        sa.Column("recommendations", sa.String(1000), nullable=False),
        sa.Column("latitude", sa.Float, nullable=False),
        sa.Column("longitude", sa.Float, nullable=False),
        sa.Column("gps_accuracy_meters", sa.Float, nullable=True),
        sa.Column("photo_media_id", sa.String(64), nullable=True),
        sa.Column("status", sa.String(32), nullable=False),
        sa.Column("reviewed_by", sa.String(120), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "warehouses",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("warehouse_code", sa.String(32), nullable=False, unique=True),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("hub_id", sa.String(64), sa.ForeignKey("agro_hubs.id"), nullable=False),
        sa.Column("lga", sa.String(80), nullable=False),
        sa.Column("active", sa.Boolean, nullable=False, server_default=sa.text("true")),
    )

    op.create_table(
        "warehouse_items",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("item_code", sa.String(32), nullable=False, unique=True),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("category", sa.String(24), nullable=False),
        sa.Column("sub_category", sa.String(80), nullable=False),
        sa.Column("unit_of_measure", sa.String(40), nullable=False),
        sa.Column("reorder_level", sa.Float, nullable=False),
        sa.Column("standard_cost_per_unit", sa.Float, nullable=False),
        sa.Column("active", sa.Boolean, nullable=False, server_default=sa.text("true")),
    )

    op.create_table(
        "warehouse_transactions",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("idempotency_key", sa.String(128), nullable=False, unique=True),
        sa.Column("transaction_number", sa.String(40), nullable=False, unique=True),
        sa.Column("warehouse_id", sa.String(64), sa.ForeignKey("warehouses.id"), nullable=False),
        sa.Column("destination_warehouse_id", sa.String(64), nullable=True),
        sa.Column("item_id", sa.String(64), sa.ForeignKey("warehouse_items.id"), nullable=False),
        sa.Column("transaction_type", sa.String(24), nullable=False),
        sa.Column("adjustment_direction", sa.String(16), nullable=True),
        sa.Column("quantity", sa.Float, nullable=False),
        sa.Column("unit_of_measure", sa.String(40), nullable=False),
        sa.Column("batch_number", sa.String(64), nullable=True),
        sa.Column("reference_doc", sa.String(120), nullable=False),
        sa.Column("source_destination", sa.String(200), nullable=False),
        sa.Column("authorized_by", sa.String(120), nullable=False),
        sa.Column("officer_id", sa.String(64), nullable=False),
        sa.Column("officer_name", sa.String(120), nullable=False),
        sa.Column("notes", sa.String(500), nullable=True),
        sa.Column("running_balance_after", sa.Float, nullable=False),
        sa.Column("timestamp", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("quantity > 0", name="ck_warehouse_tx_quantity_positive"),
    )

    op.create_table(
        "agricultural_programmes",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("programme_code", sa.String(32), nullable=False, unique=True),
        sa.Column("name", sa.String(140), nullable=False),
        sa.Column("season", sa.String(40), nullable=False),
        sa.Column("sponsor", sa.String(120), nullable=False),
        sa.Column("hub_id", sa.String(64), sa.ForeignKey("agro_hubs.id"), nullable=True),
        sa.Column("target_crops", sa.JSON, nullable=False),
        sa.Column("input_package_summary", sa.String(500), nullable=False),
        sa.Column("expected_offtake_price_per_kg_ngn", sa.Float, nullable=True),
        sa.Column("status", sa.String(24), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "programme_enrollments",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("programme_id", sa.String(64), sa.ForeignKey("agricultural_programmes.id"), nullable=False),
        sa.Column("farmer_id", sa.String(64), sa.ForeignKey("farmers.id"), nullable=False),
        sa.Column("farmer_group_id", sa.String(64), sa.ForeignKey("farmer_groups.id"), nullable=False),
        sa.Column("allocated_hectares", sa.Float, nullable=False),
        sa.Column("input_credit_ngn", sa.Float, nullable=False),
        sa.Column("status", sa.String(32), nullable=False),
        sa.Column("enrolled_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "media_assets",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("entity_type", sa.String(40), nullable=False),
        sa.Column("entity_id", sa.String(64), nullable=False),
        sa.Column("object_key", sa.String(255), nullable=False, unique=True),
        sa.Column("content_type", sa.String(80), nullable=False),
        sa.Column("byte_size", sa.Integer, nullable=False),
        sa.Column("upload_status", sa.String(24), nullable=False),
        sa.Column("uploaded_by", sa.String(64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "audit_logs",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("timestamp", sa.DateTime(timezone=True), nullable=False),
        sa.Column("actor_uid", sa.String(64), nullable=False),
        sa.Column("actor_name", sa.String(120), nullable=False),
        sa.Column("actor_role", sa.String(40), nullable=False),
        sa.Column("action", sa.String(100), nullable=False),
        sa.Column("target_entity", sa.String(64), nullable=False),
        sa.Column("target_id", sa.String(64), nullable=False),
        sa.Column("description", sa.String(500), nullable=False),
    )

    op.create_table(
        "sync_idempotency_logs",
        sa.Column("mutation_id", sa.String(128), primary_key=True),
        sa.Column("entity_type", sa.String(40), nullable=False),
        sa.Column("entity_id", sa.String(64), nullable=False),
        sa.Column("actor_user_id", sa.String(64), nullable=False),
        sa.Column("result_status", sa.String(32), nullable=False),
        sa.Column("conflict_id", sa.String(64), nullable=True),
        sa.Column("processed_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "sync_conflicts",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("entity_type", sa.String(32), nullable=False),
        sa.Column("entity_id", sa.String(64), nullable=False),
        sa.Column("entity_label", sa.String(160), nullable=False),
        sa.Column("hub_id", sa.String(64), nullable=False),
        sa.Column("lga", sa.String(80), nullable=False),
        sa.Column("submitted_by_user_id", sa.String(64), nullable=False),
        sa.Column("submitted_by_name", sa.String(120), nullable=False),
        sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("server_version", sa.Integer, nullable=False),
        sa.Column("client_base_version", sa.Integer, nullable=False),
        sa.Column("server_snapshot", sa.JSON, nullable=False),
        sa.Column("client_snapshot", sa.JSON, nullable=False),
        sa.Column("conflicting_fields", sa.JSON, nullable=False),
        sa.Column("status", sa.String(40), nullable=False),
        sa.Column("resolution_notes", sa.String(500), nullable=True),
        sa.Column("resolved_by_user_id", sa.String(64), nullable=True),
        sa.Column("resolved_by_name", sa.String(120), nullable=True),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
    )

    op.create_table(
        "call_logs",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("actor_user_id", sa.String(64), nullable=False),
        sa.Column("recipient_name", sa.String(120), nullable=False),
        sa.Column("recipient_role", sa.String(40), nullable=False),
        sa.Column("phone", sa.String(24), nullable=False),
        sa.Column("farmer_id", sa.String(64), nullable=True),
        sa.Column("notes", sa.String(500), nullable=False),
        sa.Column("initiated_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    for tbl in (
        "call_logs",
        "sync_conflicts",
        "sync_idempotency_logs",
        "audit_logs",
        "media_assets",
        "programme_enrollments",
        "agricultural_programmes",
        "warehouse_transactions",
        "warehouse_items",
        "warehouses",
        "field_monitoring_logs",
        "crop_planting_cycles",
        "crop_definitions",
        "farm_plots",
        "farmers",
        "farmer_groups",
        "agro_hubs",
        "users",
    ):
        op.drop_table(tbl)
