import os

os.environ["DATABASE_URL"] = "sqlite:///./test_glean_agro.db"
os.environ["ALLOW_DEV_AUTH_BYPASS"] = "true"

from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402

from app.core.database import Base, get_db  # noqa: E402
from app.core.seed import seed_development_data  # noqa: E402
from app.main import app  # noqa: E402


TEST_ENGINE = create_engine(
    "sqlite:///./test_glean_agro.db",
    connect_args={"check_same_thread": False},
)
TestSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=TEST_ENGINE)


def override_get_db():
    db = TestSessionLocal()
    try:
        yield db
    finally:
        db.close()


def setup_module():
    Base.metadata.drop_all(bind=TEST_ENGINE)
    Base.metadata.create_all(bind=TEST_ENGINE)
    db = TestSessionLocal()
    try:
        seed_development_data(db)
    finally:
        db.close()
    app.dependency_overrides[get_db] = override_get_db


def teardown_module():
    app.dependency_overrides.clear()
    if os.path.exists("./test_glean_agro.db"):
        os.remove("./test_glean_agro.db")


client = TestClient(app)


def test_rbac_blocks_unauthenticated_and_unauthorized_roles():
    unauth = client.get("/api/v1/farmers")
    assert unauth.status_code == 401

    # Field officer cannot post warehouse stock transactions
    forbidden = client.post(
        "/api/v1/inventory/transactions",
        headers={"X-Dev-User-Id": "usr_field_02"},
        json={
            "idempotency_key": "idem-unauth-001",
            "warehouse_id": "wh-main-01",
            "item_id": "itm-001",
            "transaction_type": "ISSUE",
            "quantity": 10,
            "reference_doc": "SIV-TEST-1",
            "source_destination": "Test Farmer",
            "authorized_by": "Supervisor",
        },
    )
    assert forbidden.status_code == 403


def test_farmer_lga_hub_invariant_and_search():
    # Reject LGA not governed by any hub
    bad_lga = client.post(
        "/api/v1/farmers",
        headers={"X-Dev-User-Id": "usr_field_02"},
        json={
            "registration_number": "GA-NG-2026-9991",
            "full_name": "Kemi Balogun",
            "phone": "+234 803 999 1111",
            "gender": "Female",
            "date_of_birth": "1990-01-01",
            "community": "Unknown",
            "lga": "Nonexistent LGA",
            "farmer_group_id": "grp-001",
            "crops": ["Cocoa"],
        },
    )
    assert bad_lga.status_code == 422

    # Search by group code and active status
    res = client.get(
        "/api/v1/farmers?q=GRP-IDN-01&status=ACTIVE",
        headers={"X-Dev-User-Id": "usr_field_02"},
    )
    assert res.status_code == 200
    data = res.json()
    assert len(data) >= 1
    assert data[0]["registration_number"] == "GA-NG-2025-0142"


def test_inventory_ledger_idempotency_and_negative_balance_guard():
    payload = {
        "idempotency_key": "idem-issue-test-1234",
        "warehouse_id": "wh-main-01",
        "item_id": "itm-001",
        "transaction_type": "ISSUE",
        "quantity": 50,
        "reference_doc": "SIV-2026-TEST",
        "source_destination": "Idanre Highland Cocoa Group",
        "authorized_by": "Amina Yusuf",
    }
    r1 = client.post(
        "/api/v1/inventory/transactions",
        headers={"X-Dev-User-Id": "usr_wh_05"},
        json=payload,
    )
    assert r1.status_code == 201
    assert r1.json()["running_balance_after"] == 450.0

    # Retrying with identical idempotency key returns original posting without double deduction
    r2 = client.post(
        "/api/v1/inventory/transactions",
        headers={"X-Dev-User-Id": "usr_wh_05"},
        json=payload,
    )
    assert r2.status_code == 201
    assert r2.json()["id"] == r1.json()["id"]

    # Over-issuing more than 450 available bags must fail
    over_issue = client.post(
        "/api/v1/inventory/transactions",
        headers={"X-Dev-User-Id": "usr_wh_05"},
        json={**payload, "idempotency_key": "idem-issue-over-9999", "quantity": 600},
    )
    assert over_issue.status_code == 422


def test_sync_server_wins_and_supervisor_conflict_resolution():
    # 1. Server updates farmer v1 -> v2
    upd = client.patch(
        "/api/v1/farmers/frm-001",
        headers={"X-Dev-User-Id": "usr_sup_03"},
        json={"phone": "+234 803 551 0000", "base_version": 1},
    )
    assert upd.status_code == 200
    assert upd.json()["version"] == 2

    # 2. Offline mobile officer submits stale edit with base_version=1 -> Server-Wins queues conflict
    push = client.post(
        "/api/v1/sync/push",
        headers={"X-Dev-User-Id": "usr_field_02"},
        json={
            "device_id": "mobile-android-01",
            "mutations": [
                {
                    "mutation_id": "mut-conflict-farmer-001",
                    "entity_type": "farmer",
                    "operation": "UPDATE",
                    "entity_id": "frm-001",
                    "base_version": 1,
                    "payload": {
                        "phone": "+234 803 551 7777",
                        "community": "Idanre Upper Ridge",
                    },
                }
            ],
        },
    )
    assert push.status_code == 200
    result = push.json()["results"][0]
    assert result["status"] == "conflict"
    conflict_id = result["conflict_id"]

    # Server retained v2 phone
    farmer_now = client.get("/api/v1/farmers/frm-001", headers={"X-Dev-User-Id": "usr_sup_03"}).json()
    assert farmer_now["phone"] == "+234 803 551 0000"

    # 3. Field Officer cannot resolve conflict; Field Supervisor can MERGE both records
    denied = client.post(
        f"/api/v1/sync/conflicts/{conflict_id}/resolve",
        headers={"X-Dev-User-Id": "usr_field_02"},
        json={"decision": "KEEP_SERVER", "resolution_notes": "Attempt"},
    )
    assert denied.status_code == 403

    resolved = client.post(
        f"/api/v1/sync/conflicts/{conflict_id}/resolve",
        headers={"X-Dev-User-Id": "usr_sup_03"},
        json={
            "decision": "MERGE",
            "merged_fields": {
                "phone": "+234 803 551 0000",
                "community": "Idanre Upper Ridge",
            },
            "resolution_notes": "Kept verified server phone, accepted field officer updated community.",
        },
    )
    assert resolved.status_code == 200
    assert resolved.json()["status"] == "RESOLVED_MERGED"

    farmer_after = client.get("/api/v1/farmers/frm-001", headers={"X-Dev-User-Id": "usr_sup_03"}).json()
    assert farmer_after["phone"] == "+234 803 551 0000"
    assert farmer_after["community"] == "Idanre Upper Ridge"
    assert farmer_after["version"] == 3
