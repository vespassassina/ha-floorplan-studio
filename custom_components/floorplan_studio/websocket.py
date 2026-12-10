"""WebSocket API for Floorplan Studio (load, save, subscribe, version, and multi-layout management)."""
from __future__ import annotations

from typing import Any

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.loader import async_get_integration

from .const import DOMAIN
from .storage import DEFAULT_LAYOUT_ID, InvalidLayout, LayoutStore, RevConflict, normalize_layout_id


@callback
def async_register(hass: HomeAssistant) -> None:
    websocket_api.async_register_command(hass, ws_load)
    websocket_api.async_register_command(hass, ws_save)
    websocket_api.async_register_command(hass, ws_subscribe)
    websocket_api.async_register_command(hass, ws_version)
    websocket_api.async_register_command(hass, ws_list_layouts)
    websocket_api.async_register_command(hass, ws_create_layout)
    websocket_api.async_register_command(hass, ws_rename_layout)
    websocket_api.async_register_command(hass, ws_delete_layout)


def _store(hass: HomeAssistant) -> LayoutStore | None:
    return hass.data.get(DOMAIN)


def _trace_for_card(floor: Any) -> bool:
    """True when this floor's trace image is turned on for dashboard cards too (S49)."""
    trace = floor.get("trace") if isinstance(floor, dict) else None
    return isinstance(trace, dict) and trace.get("on") is True and trace.get("card") is True


def _without_trace(layout: Any) -> Any:
    """A copy with editor-only trace images left out; floors with trace.on and trace.card true keep theirs. Stored data is untouched."""
    floors = layout.get("floors") if isinstance(layout, dict) else None
    if not isinstance(floors, dict):
        return layout
    return {**layout, "floors": {k: (f if _trace_for_card(f) or not isinstance(f, dict) else {n: v for n, v in f.items() if n != "trace"}) for k, f in floors.items()}}


@websocket_api.websocket_command({
    vol.Required("type"): "floorplan_studio/load",
    vol.Optional("with_trace", default=False): bool,
    vol.Optional("layout_id"): str,
})
@websocket_api.async_response
async def ws_load(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    store = _store(hass)
    if store is None:
        connection.send_error(msg["id"], "not_loaded", "Floorplan Studio is not set up. Add it under Settings, Devices & services.")
        return
    try:
        lid = normalize_layout_id(msg.get("layout_id"))
        layout, rev = await store.async_load_with_rev(lid)
    except InvalidLayout as err:
        connection.send_error(msg["id"], "invalid_format", str(err))
        return
    # Editor-only traces stay out of card/non-admin loads unless opted onto the card (on and card both true); Studio (admin + with_trace) sees all.
    if not (msg["with_trace"] and connection.user.is_admin):
        layout = _without_trace(layout)
    res: dict[str, Any] = {"layout": layout, "rev": rev}
    if lid != DEFAULT_LAYOUT_ID:
        res["layout_id"] = lid
    connection.send_result(msg["id"], res)


@websocket_api.websocket_command({
    vol.Required("type"): "floorplan_studio/save",
    vol.Required("layout"): dict,
    vol.Optional("expected_rev"): vol.All(int, vol.Range(min=0)),
    vol.Optional("layout_id"): str,
})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_save(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    store = _store(hass)
    if store is None:
        connection.send_error(msg["id"], "not_loaded", "Floorplan Studio is not set up. Add it under Settings, Devices & services.")
        return
    try:
        lid = normalize_layout_id(msg.get("layout_id"))
        rev = await store.async_save(msg["layout"], msg.get("expected_rev"), lid)
    except InvalidLayout as err:
        connection.send_error(msg["id"], "invalid_format", str(err))
        return
    except RevConflict as err:
        connection.send_error(msg["id"], "conflict", f"The plan was saved elsewhere (revision {err.current}, you have {msg['expected_rev']}). Reload it, or overwrite it with yours.")
        return
    hass.bus.async_fire("floorplan_studio_updated", {"rev": rev, "layout_id": lid})  # open cards reload
    res: dict[str, Any] = {"ok": True, "rev": rev}
    if lid != DEFAULT_LAYOUT_ID:
        res["layout_id"] = lid
    connection.send_result(msg["id"], res)


@websocket_api.websocket_command({vol.Required("type"): "floorplan_studio/list_layouts"})
@websocket_api.async_response
async def ws_list_layouts(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    store = _store(hass)
    if store is None:
        connection.send_error(msg["id"], "not_loaded", "Floorplan Studio is not set up. Add it under Settings, Devices & services.")
        return
    connection.send_result(msg["id"], {"layouts": await store.async_list()})


@websocket_api.websocket_command({
    vol.Required("type"): "floorplan_studio/create_layout",
    vol.Required("name"): str,
    vol.Optional("layout"): dict,
})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_create_layout(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    store = _store(hass)
    if store is None:
        connection.send_error(msg["id"], "not_loaded", "Floorplan Studio is not set up.")
        return
    try:
        res = await store.async_create(msg["name"], msg.get("layout"))
    except InvalidLayout as err:
        connection.send_error(msg["id"], "invalid_format", str(err))
        return
    connection.send_result(msg["id"], res)


@websocket_api.websocket_command({
    vol.Required("type"): "floorplan_studio/rename_layout",
    vol.Required("layout_id"): str,
    vol.Required("name"): str,
})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_rename_layout(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    store = _store(hass)
    if store is None:
        connection.send_error(msg["id"], "not_loaded", "Floorplan Studio is not set up.")
        return
    try:
        layouts = await store.async_rename(msg["layout_id"], msg["name"])
    except InvalidLayout as err:
        connection.send_error(msg["id"], "invalid_format", str(err))
        return
    connection.send_result(msg["id"], {"layouts": layouts})


@websocket_api.websocket_command({
    vol.Required("type"): "floorplan_studio/delete_layout",
    vol.Required("layout_id"): str,
})
@websocket_api.require_admin
@websocket_api.async_response
async def ws_delete_layout(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    store = _store(hass)
    if store is None:
        connection.send_error(msg["id"], "not_loaded", "Floorplan Studio is not set up.")
        return
    try:
        layouts = await store.async_delete(msg["layout_id"])
    except InvalidLayout as err:
        connection.send_error(msg["id"], "invalid_format", str(err))
        return
    connection.send_result(msg["id"], {"layouts": layouts})


@websocket_api.websocket_command({vol.Required("type"): "floorplan_studio/version"})
@websocket_api.async_response
async def ws_version(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """The installed version, so an open page that is older than it can ask for a reload."""
    connection.send_result(msg["id"], {"version": str((await async_get_integration(hass, DOMAIN)).version)})


@websocket_api.websocket_command({vol.Required("type"): "floorplan_studio/subscribe"})
@callback
def ws_subscribe(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """Pushes `{rev, layout_id}` to this connection after every save. Open to any user: the bus event itself is admin-only to subscribe to."""
    msg_id = msg["id"]

    @callback
    def forward(event: Any) -> None:
        payload: dict[str, Any] = {"rev": event.data.get("rev")}
        lid = event.data.get("layout_id")
        if lid and lid != DEFAULT_LAYOUT_ID:
            payload["layout_id"] = lid
        connection.send_message(websocket_api.event_message(msg_id, payload))

    connection.subscriptions[msg_id] = hass.bus.async_listen("floorplan_studio_updated", forward)
    connection.send_result(msg_id)
