import json
from pathlib import Path

DEMO = json.loads(Path("demo/layout.json").read_text())


async def test_multi_layout_create_list_save_load_rename_delete(hass, entry, hass_ws_client):
    ws = await hass_ws_client(hass)

    # Default install always lists "default"
    await ws.send_json({"id": 1, "type": "floorplan_studio/list_layouts"})
    msg = await ws.receive_json()
    assert msg["success"] is True
    assert msg["result"]["layouts"] == [{"id": "default", "name": "Main House"}]

    # Create a second house layout
    await ws.send_json({"id": 2, "type": "floorplan_studio/create_layout", "name": "Guest House"})
    msg = await ws.receive_json()
    assert msg["success"] is True
    lid = msg["result"]["id"]
    assert lid == "guest_house"
    assert len(msg["result"]["layouts"]) == 2

    # Save DEMO into guest_house without touching default
    await ws.send_json({"id": 3, "type": "floorplan_studio/save", "layout_id": lid, "layout": DEMO, "expected_rev": 1})
    msg = await ws.receive_json()
    assert msg["success"] is True
    assert msg["result"] == {"ok": True, "rev": 2, "layout_id": lid}

    # Default layout is still empty
    await ws.send_json({"id": 4, "type": "floorplan_studio/load"})
    msg = await ws.receive_json()
    assert msg["result"] == {"layout": None, "rev": 0}

    # Guest house returns DEMO at rev 2
    await ws.send_json({"id": 5, "type": "floorplan_studio/load", "layout_id": lid})
    msg = await ws.receive_json()
    assert msg["result"]["rev"] == 2
    assert msg["result"]["layout"] == DEMO

    # Rename guest_house
    await ws.send_json({"id": 6, "type": "floorplan_studio/rename_layout", "layout_id": lid, "name": "Beach Villa"})
    msg = await ws.receive_json()
    assert msg["success"] is True
    assert any(x == {"id": lid, "name": "Beach Villa"} for x in msg["result"]["layouts"])

    # Cannot delete default
    await ws.send_json({"id": 7, "type": "floorplan_studio/delete_layout", "layout_id": "default"})
    msg = await ws.receive_json()
    assert msg["success"] is False
    assert msg["error"]["code"] == "invalid_format"

    # Rejects path traversal layout_id
    await ws.send_json({"id": 8, "type": "floorplan_studio/load", "layout_id": "../secret"})
    msg = await ws.receive_json()
    assert msg["success"] is False
    assert msg["error"]["code"] == "invalid_format"

    # Delete guest_house
    await ws.send_json({"id": 9, "type": "floorplan_studio/delete_layout", "layout_id": lid})
    msg = await ws.receive_json()
    assert msg["success"] is True
    assert msg["result"]["layouts"] == [{"id": "default", "name": "Main House"}]
