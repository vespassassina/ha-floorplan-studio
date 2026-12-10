"""Layouts stored in Home Assistant `.storage` (`floorplan_studio.layout` for default, `floorplan_studio.layout.<id>` for additional houses/buildings)."""
from __future__ import annotations

import asyncio
import re
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store

from .const import LAYOUT_VERSION, STORAGE_KEY, STORAGE_VERSION

DEFAULT_LAYOUT_ID = "default"
DEFAULT_LAYOUT_NAME = "Main House"
MAX_LAYOUTS = 32
_ID_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,47}$")


class InvalidLayout(ValueError):
    """The layout or layout identifier is invalid."""


class RevConflict(Exception):
    """The caller's expected revision is not the stored one: someone saved in between."""

    def __init__(self, current: int) -> None:
        super().__init__(f"stored revision is {current}")
        self.current = current


def normalize_layout_id(layout_id: str | None) -> str:
    """Validates and normalizes a layout id. None or empty string maps to `default`."""
    if layout_id is None or layout_id == "":
        return DEFAULT_LAYOUT_ID
    if not isinstance(layout_id, str) or not _ID_RE.match(layout_id):
        raise InvalidLayout("layout_id must match ^[a-z0-9][a-z0-9_-]{0,47}$")
    return layout_id


def _slugify(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "_", name.strip().lower()).strip("_")
    slug = slug[:40].strip("_")
    return slug or "house"


def _blank_layout(name: str) -> dict[str, Any]:
    return {
        "version": LAYOUT_VERSION,
        "unit": "cm",
        "north": 0,
        "floors": {
            "ground": {
                "title": f"{name} — Ground",
                "outline": [[0, 0], [800, 0], [800, 600], [0, 600]],
                "rooms": [],
                "walls": [],
                "stairs": [],
                "doors": [],
                "openings": [],
                "extras": [],
                "devices": [],
                "furniture": [],
                "unlinked": [],
            }
        },
        "catalog": [],
    }


class LayoutStore:
    """One or more layouts with per-layout revision counters.

    The default layout stays at `.storage/floorplan_studio.layout` for full backwards compatibility.
    Additional layouts live at `.storage/floorplan_studio.layout.<id>`, indexed in `.storage/floorplan_studio.layouts`.
    """

    def __init__(self, hass: HomeAssistant) -> None:
        self._hass = hass
        self._store: Store[dict[str, Any]] = Store(hass, STORAGE_VERSION, STORAGE_KEY)
        self._index: Store[dict[str, Any]] = Store(hass, STORAGE_VERSION, f"{STORAGE_KEY}s")
        self._extras: dict[str, Store[dict[str, Any]]] = {}
        # Check and write must not interleave, or two saves with the same expected_rev both win.
        self._lock = asyncio.Lock()

    def _store_for(self, layout_id: str) -> Store[dict[str, Any]]:
        if layout_id == DEFAULT_LAYOUT_ID:
            return self._store
        store = self._extras.get(layout_id)
        if store is None:
            store = Store(self._hass, STORAGE_VERSION, f"{STORAGE_KEY}.{layout_id}")
            self._extras[layout_id] = store
        return store

    async def _read_index(self) -> list[dict[str, str]]:
        raw = await self._index.async_load()
        items: list[dict[str, str]] = []
        seen: set[str] = set()
        if isinstance(raw, dict) and isinstance(raw.get("layouts"), list):
            for entry in raw["layouts"]:
                if not isinstance(entry, dict):
                    continue
                lid = entry.get("id")
                name = entry.get("name")
                if isinstance(lid, str) and _ID_RE.match(lid) and lid not in seen:
                    seen.add(lid)
                    clean = name.strip()[:80] if isinstance(name, str) and name.strip() else (DEFAULT_LAYOUT_NAME if lid == DEFAULT_LAYOUT_ID else lid)
                    items.append({"id": lid, "name": clean})
        if DEFAULT_LAYOUT_ID not in seen:
            items.insert(0, {"id": DEFAULT_LAYOUT_ID, "name": DEFAULT_LAYOUT_NAME})
        return items

    async def async_list(self) -> list[dict[str, str]]:
        return await self._read_index()

    async def async_load_with_rev(self, layout_id: str | None = None) -> tuple[dict[str, Any] | None, int]:
        lid = normalize_layout_id(layout_id)
        data = await self._store_for(lid).async_load()
        if isinstance(data, dict) and isinstance(data.get("layout"), dict):
            rev = data.get("rev")
            return data["layout"], rev if isinstance(rev, int) and rev >= 0 else 0
        return data, 0

    async def async_load(self, layout_id: str | None = None) -> dict[str, Any] | None:
        return (await self.async_load_with_rev(layout_id))[0]

    async def async_save(self, layout: Any, expected_rev: int | None = None, layout_id: str | None = None) -> int:
        """Writes the layout and returns the new revision. With `expected_rev`, refuses (RevConflict) when it is not the stored one."""
        lid = normalize_layout_id(layout_id)
        if not isinstance(layout, dict) or layout.get("version") != LAYOUT_VERSION:
            raise InvalidLayout(f"layout.version must be {LAYOUT_VERSION}")
        async with self._lock:
            _, current = await self.async_load_with_rev(lid)
            if expected_rev is not None and expected_rev != current:
                raise RevConflict(current)
            await self._store_for(lid).async_save({"rev": current + 1, "layout": layout})
            if lid != DEFAULT_LAYOUT_ID:
                items = await self._read_index()
                if not any(x["id"] == lid for x in items):
                    items.append({"id": lid, "name": lid})
                    await self._index.async_save({"layouts": items})
            return current + 1

    async def async_create(self, name: str, layout: Any = None) -> dict[str, Any]:
        clean = name.strip()[:80] if isinstance(name, str) else ""
        if not clean:
            raise InvalidLayout("Layout name must not be empty")
        if layout is not None and (not isinstance(layout, dict) or layout.get("version") != LAYOUT_VERSION):
            raise InvalidLayout(f"layout.version must be {LAYOUT_VERSION}")
        async with self._lock:
            items = await self._read_index()
            if len(items) >= MAX_LAYOUTS:
                raise InvalidLayout(f"At most {MAX_LAYOUTS} layouts are supported")
            existing = {x["id"] for x in items}
            base = _slugify(clean)
            lid = base if base not in existing and base != DEFAULT_LAYOUT_ID else ""
            if not lid:
                n = 2
                while f"{base}_{n}" in existing:
                    n += 1
                lid = f"{base}_{n}"
            doc = layout if layout is not None else _blank_layout(clean)
            await self._store_for(lid).async_save({"rev": 1, "layout": doc})
            items.append({"id": lid, "name": clean})
            await self._index.async_save({"layouts": items})
            return {"id": lid, "name": clean, "rev": 1, "layouts": items}

    async def async_rename(self, layout_id: str, name: str) -> list[dict[str, str]]:
        lid = normalize_layout_id(layout_id)
        clean = name.strip()[:80] if isinstance(name, str) else ""
        if not clean:
            raise InvalidLayout("Layout name must not be empty")
        async with self._lock:
            items = await self._read_index()
            found = False
            for item in items:
                if item["id"] == lid:
                    item["name"] = clean
                    found = True
                    break
            if not found:
                raise InvalidLayout(f"Unknown layout_id: {lid}")
            await self._index.async_save({"layouts": items})
            return items

    async def async_delete(self, layout_id: str) -> list[dict[str, str]]:
        lid = normalize_layout_id(layout_id)
        if lid == DEFAULT_LAYOUT_ID:
            raise InvalidLayout("Cannot delete the default layout")
        async with self._lock:
            items = await self._read_index()
            kept = [x for x in items if x["id"] != lid]
            if len(kept) == len(items):
                raise InvalidLayout(f"Unknown layout_id: {lid}")
            await self._store_for(lid).async_remove()
            self._extras.pop(lid, None)
            await self._index.async_save({"layouts": kept})
            return kept
