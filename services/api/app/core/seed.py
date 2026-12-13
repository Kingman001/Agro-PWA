from datetime import datetime, timezone
from sqlalchemy.orm import Session

from app.modules.auth_rbac.models import UserAccount
from app.modules.crops_seasons.models import CropDefinition
from app.modules.farmers.models import Farmer
from app.modules.farms_gis.models import FarmPlot
from app.modules.inventory.models import Warehouse, WarehouseItem, WarehouseTransaction
from app.modules.orgs_hubs.models import AgroHub, FarmerGroup
from app.modules.programmes.models import AgriculturalProgramme


def seed_development_data(db: Session) -> None:
    if db.query(AgroHub).count() > 0:
        return

    hubs = [
        AgroHub(
            id="hub-sw-01",
            hub_code="HUB-SW-IBD",
            name="South-West Agro Hub (Ibadan)",
            state="Oyo / Ondo / Osun Corridor",
            managed_lgas=["Ondo Central (Idanre)", "Oyo Oke-Ogun", "Osun East (Ife)"],
            manager_name="Chinedu Okafor",
            manager_phone="+234 803 100 4401",
        ),
        AgroHub(
            id="hub-nc-02",
            hub_code="HUB-NC-GBK",
            name="Middle Belt Agro Hub (Gboko)",
            state="Benue State",
            managed_lgas=["Benue South (Gboko)", "Benue North (Makurdi)"],
            manager_name="Amina Yusuf",
            manager_phone="+234 805 220 8812",
        ),
    ]
    db.add_all(hubs)

    groups = [
        FarmerGroup(
            id="grp-001",
            group_code="GRP-IDN-01",
            name="Idanre Highland Cocoa Group",
            lga="Ondo Central (Idanre)",
            hub_id="hub-sw-01",
            group_head_farmer_id="frm-001",
            group_head_name="Babajide Ogunleye",
            group_head_phone="+234 803 551 8920",
            cooperative="Odua Cocoa Growers Co-op",
        ),
        FarmerGroup(
            id="grp-003",
            group_code="GRP-GBK-03",
            name="Gboko Benue Legume Group",
            lga="Benue South (Gboko)",
            hub_id="hub-nc-02",
            group_head_farmer_id="frm-003",
            group_head_name="Musa Danjuma",
            group_head_phone="+234 706 882 1734",
            cooperative="Middle Belt Legume Union",
        ),
    ]
    db.add_all(groups)

    users = [
        UserAccount(
            id="usr_admin_01",
            clerk_user_id="clerk_admin_01",
            email="admin@gleanagro.ng",
            display_name="Chinedu Okafor",
            role="Administrator",
            station="Abuja HQ & Processing Hub",
            hub_id="hub-sw-01",
            active=True,
        ),
        UserAccount(
            id="usr_field_02",
            clerk_user_id="clerk_field_02",
            email="t.adebayo@gleanagro.ng",
            display_name="Tunde Adebayo",
            role="Field Officer",
            station="South-West Agro Hub (Ibadan)",
            hub_id="hub-sw-01",
            active=True,
        ),
        UserAccount(
            id="usr_sup_03",
            clerk_user_id="clerk_sup_03",
            email="a.yusuf@gleanagro.ng",
            display_name="Amina Yusuf",
            role="Field Supervisor",
            station="Middle Belt Agro Hub (Gboko)",
            hub_id="hub-nc-02",
            active=True,
        ),
        UserAccount(
            id="usr_wh_05",
            clerk_user_id="clerk_wh_05",
            email="s.abdullahi@gleanagro.ng",
            display_name="Sadiq Abdullahi",
            role="Warehouse Officer",
            station="Ibadan Central Agro Hub Depot",
            hub_id="hub-sw-01",
            active=True,
        ),
    ]
    db.add_all(users)

    crops = [
        CropDefinition(
            id="crp-cocoa",
            crop_code="CRP-COC",
            name="Cocoa",
            category="Cash Crop",
            expected_cycle_days=365,
            standard_yield_kg_per_ha=850.0,
        ),
        CropDefinition(
            id="crp-maize",
            crop_code="CRP-MZE",
            name="Yellow Maize",
            category="Cereal",
            expected_cycle_days=110,
            standard_yield_kg_per_ha=3200.0,
        ),
        CropDefinition(
            id="crp-soya",
            crop_code="CRP-SOY",
            name="Soybeans",
            category="Legume",
            expected_cycle_days=105,
            standard_yield_kg_per_ha=2100.0,
        ),
    ]
    db.add_all(crops)

    wh = Warehouse(
        id="wh-main-01",
        warehouse_code="WH-IBD-01",
        name="Ibadan Central Agro Hub Depot",
        hub_id="hub-sw-01",
        lga="Oyo Oke-Ogun",
        active=True,
    )
    db.add(wh)

    item_npk = WarehouseItem(
        id="itm-001",
        item_code="INP-FERT-NPK",
        name="NPK Fertilizer 15-15-15 (50kg)",
        category="INPUT",
        sub_category="Fertilizer & Soil Nutrition",
        unit_of_measure="Bags (50kg)",
        reorder_level=150,
        standard_cost_per_unit=42.0,
        active=True,
    )
    db.add(item_npk)

    farmer = Farmer(
        id="frm-001",
        registration_number="GA-NG-2025-0142",
        fullName="Babajide Ogunleye" if False else "Babajide Ogunleye",
        full_name="Babajide Ogunleye",
        national_id="NIN-71829304192",
        phone="+234 803 551 8920",
        gender="Male",
        date_of_birth="1979-04-12",
        community="Idanre Hills",
        lga="Ondo Central (Idanre)",
        hub_id="hub-sw-01",
        farmer_group_id="grp-001",
        cooperative="Odua Cocoa Growers Co-op",
        crops=["Cocoa", "Plantain Shade"],
        primary_crop="Cocoa",
        farm_size_estimate_ha=3.2,
        status="Active",
        registered_by="usr_admin_01",
        version=1,
    )
    db.add(farmer)

    plot = FarmPlot(
        id="plt-001",
        plot_code="PLT-ON-001A",
        farmer_id="frm-001",
        location_name="Idanre Forest Reserve Block 1",
        lga="Ondo Central (Idanre)",
        hub_id="hub-sw-01",
        latitude=7.105,
        longitude=5.108,
        area_hectares=3.2,
        perimeter_meters=740,
        gps_verified=True,
        crop_types=["Cocoa", "Plantain Shade"],
        soil_type="Ferric Luvisol",
        irrigation_type="Rain-fed",
        status="Active",
        boundary_polygon=[
            {"lat": 7.106, "lng": 5.107},
            {"lat": 7.1062, "lng": 5.1088},
            {"lat": 7.1045, "lng": 5.109},
            {"lat": 7.1043, "lng": 5.1072},
        ],
        boundary_wkt="POLYGON((5.107 7.106, 5.1088 7.1062, 5.109 7.1045, 5.1072 7.1043, 5.107 7.106))",
        health_score=92,
        mapped_by="usr_field_02",
        version=1,
    )
    db.add(plot)

    db.add(
        AgriculturalProgramme(
            id="prg-2026-cocoa",
            programme_code="PRG-SW-COC26",
            name="South-West Certified Cocoa Input & Offtake Scheme 2026",
            season="2026 Wet Season",
            sponsor="Glean Agro Export Facility",
            hub_id="hub-sw-01",
            target_crops=["Cocoa"],
            input_package_summary="4 bags NPK 15-15-15 + 2L Eco-Neem per hectare",
            expected_offtake_price_per_kg_ngn=6200.0,
            status="Active",
        )
    )

    db.add(
        WarehouseTransaction(
            id="tx-001",
            idempotency_key="seed-tx-001",
            transaction_number="TX-REC-2026-0001",
            warehouse_id="wh-main-01",
            item_id="itm-001",
            transaction_type="RECEIPT",
            quantity=500,
            unit_of_measure="Bags (50kg)",
            batch_number="LOT-INDORAMA-2026-A1",
            reference_doc="GRN-99014 (Indorama Eleme)",
            source_destination="Indorama Port Harcourt Plant",
            authorized_by="Sadiq Abdullahi",
            officer_id="usr_wh_05",
            officer_name="Sadiq Abdullahi",
            running_balance_after=500,
            timestamp=datetime.now(timezone.utc),
        )
    )
    db.commit()
