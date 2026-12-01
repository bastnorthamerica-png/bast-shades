"""Blind-motor pairing for BAST Shades.

- Any logged-in user (customers included) can open a short Zigbee pairing window
  from the BAST Shades screen, without needing admin rights.
- "Blinds only": a newly joined Zigbee device that does not become a shade/blind
  (no cover entity) is removed automatically, and the admin is notified.
"""

from __future__ import annotations

from functools import partial
import time
from typing import Any

import voluptuous as vol

from homeassistant.components import persistent_notification, websocket_api
from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.helpers import device_registry as dr, entity_registry as er
from homeassistant.helpers.event import async_call_later

from .const import DOMAIN

PAIR_SECONDS = 120
CHECK_DELAY = 5          # seconds between checks of a newly joined device
CHECK_ATTEMPTS = 36      # 36 x 5 s = 3 minutes before a non-blind device is removed
MAX_RESULTS = 10
NAME_PREFIX = "BAST"


def _state(hass: HomeAssistant) -> dict[str, Any]:
    return hass.data.setdefault(DOMAIN, {"pair_until": 0.0, "results": [], "ws": False})


def _record(hass: HomeAssistant, name: str, ok: bool, reason: str = "", device_id: str = "") -> None:
    results = _state(hass)["results"]
    results.append({"time": time.time(), "name": name, "ok": ok, "reason": reason, "device_id": device_id})
    del results[:-MAX_RESULTS]


def _next_bast_name(hass: HomeAssistant) -> str:
    """BAST 1, BAST 2, ... - the lowest number not used by another device."""
    used: set[int] = set()
    for dev in dr.async_get(hass).devices.values():
        name = (dev.name_by_user or "").strip()
        if name.upper().startswith(NAME_PREFIX + " "):
            num = name[len(NAME_PREFIX) + 1 :].strip()
            if num.isdigit():
                used.add(int(num))
    n = 1
    while n in used:
        n += 1
    return f"{NAME_PREFIX} {n}"


def _is_shade_device(hass: HomeAssistant, device_id: str) -> bool:
    return any(
        entry.domain == "cover"
        for entry in er.async_entries_for_device(er.async_get(hass), device_id, include_disabled_entities=True)
    )


@callback
def async_register_websocket(hass: HomeAssistant) -> None:
    """Register the pairing commands once."""
    state = _state(hass)
    if state["ws"]:
        return
    websocket_api.async_register_command(hass, ws_pair_start)
    websocket_api.async_register_command(hass, ws_pair_stop)
    websocket_api.async_register_command(hass, ws_pair_status)
    websocket_api.async_register_command(hass, ws_rename)
    state["ws"] = True


@websocket_api.websocket_command({vol.Required("type"): "bast/pair_start"})
@websocket_api.async_response
async def ws_pair_start(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    """Open the Zigbee network for blind motors (allowed for every logged-in user)."""
    if "zha" not in hass.config.components:
        connection.send_error(msg["id"], "no_zigbee", "Zigbee is not set up on this hub yet.")
        return
    # Called by the integration itself, so it works for non-admin customers too.
    await hass.services.async_call("zha", "permit", {"duration": PAIR_SECONDS}, blocking=True)
    _state(hass)["pair_until"] = time.time() + PAIR_SECONDS
    connection.send_result(msg["id"], {"seconds": PAIR_SECONDS})


@websocket_api.websocket_command({vol.Required("type"): "bast/pair_stop"})
@websocket_api.async_response
async def ws_pair_stop(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    """Close the pairing window early."""
    if "zha" in hass.config.components:
        await hass.services.async_call("zha", "permit", {"duration": 0}, blocking=True)
    _state(hass)["pair_until"] = 0.0
    connection.send_result(msg["id"], {})


@websocket_api.websocket_command({vol.Required("type"): "bast/pair_status"})
@callback
def ws_pair_status(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    """Seconds left in the pairing window and the latest results."""
    state = _state(hass)
    connection.send_result(
        msg["id"],
        {
            "remaining": max(0, int(state["pair_until"] - time.time())),
            "results": state["results"][-5:],
        },
    )


@websocket_api.websocket_command(
    {vol.Required("type"): "bast/rename", vol.Required("device_id"): str, vol.Required("name"): vol.All(str, vol.Length(min=1, max=60))}
)
@callback
def ws_rename(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    """Rename a shade motor (allowed for every user, but only for shade devices)."""
    dev_reg = dr.async_get(hass)
    device = dev_reg.async_get(msg["device_id"])
    if device is None or not _is_shade_device(hass, device.id):
        connection.send_error(msg["id"], "not_a_shade", "Only blind and shade motors can be renamed here.")
        return
    name = msg["name"].strip()
    dev_reg.async_update_device(device.id, name_by_user=name)
    for result in _state(hass)["results"]:
        if result.get("device_id") == device.id:
            result["name"] = name
    connection.send_result(msg["id"], {"name": name})


async def _close_pairing(hass: HomeAssistant) -> None:
    if _state(hass)["pair_until"] > time.time() and "zha" in hass.config.components:
        await hass.services.async_call("zha", "permit", {"duration": 0}, blocking=False)
    _state(hass)["pair_until"] = 0.0


@callback
def async_setup_blinds_only(hass: HomeAssistant, enforce: bool = True) -> callable:
    """Watch for new Zigbee devices and remove anything that is not a blind motor."""

    async def _check(device_id: str, attempt: int, _now: Any = None) -> None:
        dev_reg = dr.async_get(hass)
        device = dev_reg.async_get(device_id)
        if device is None:
            return
        ieees = [ident[1] for ident in device.identifiers if ident[0] == "zha"]
        # Only joined Zigbee devices (they sit behind the coordinator).
        if not ieees or device.via_device_id is None:
            return
        name = device.name_by_user or device.name or device.model or "Unknown device"
        if _is_shade_device(hass, device_id):
            if not device.name_by_user:
                name = _next_bast_name(hass)
                dr.async_get(hass).async_update_device(device_id, name_by_user=name)
            _record(hass, name, True, device_id=device_id)
            await _close_pairing(hass)
            return
        if attempt < CHECK_ATTEMPTS:
            async_call_later(hass, CHECK_DELAY, partial(_check, device_id, attempt + 1))
            return
        if not enforce:
            return
        await hass.services.async_call("zha", "remove", {"ieee": ieees[0]}, blocking=False)
        _record(hass, name, False, "Only blind and shade motors can be added to this hub.")
        persistent_notification.async_create(
            hass,
            f"A Zigbee device ({name}, {device.manufacturer or 'unknown maker'} {device.model or ''}) "
            "joined the hub but is not a blind or shade motor, so BAST Shades removed it.",
            title="BAST Shades: device removed",
            notification_id=f"{DOMAIN}_removed_{ieees[0]}",
        )

    @callback
    def _device_event(event: Event) -> None:
        if event.data.get("action") != "create":
            return
        async_call_later(hass, CHECK_DELAY, partial(_check, event.data["device_id"], 1))

    return hass.bus.async_listen(dr.EVENT_DEVICE_REGISTRY_UPDATED, _device_event)
