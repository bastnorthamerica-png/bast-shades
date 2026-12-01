"""BAST Shades: a branded control screen for every shade and blind in Home Assistant."""

from __future__ import annotations

from pathlib import Path

from homeassistant.components import frontend, panel_custom
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant

from .const import (
    CONF_BLINDS_ONLY,
    CONF_EXCLUDE,
    CONF_ONLY_BAST,
    CONF_TITLE,
    DEFAULT_TITLE,
    DOMAIN,
    PANEL_COMPONENT,
    PANEL_URL_PATH,
    STATIC_URL,
    VERSION,
)

from .pairing import async_register_websocket, async_setup_blinds_only

_STATIC_REGISTERED = f"{DOMAIN}_static_registered"


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Register the BAST Shades sidebar panel."""
    if not hass.data.get(_STATIC_REGISTERED):
        await hass.http.async_register_static_paths(
            [
                StaticPathConfig(
                    STATIC_URL,
                    str(Path(__file__).parent / "frontend"),
                    cache_headers=False,
                )
            ]
        )
        hass.data[_STATIC_REGISTERED] = True

    options = {**entry.data, **entry.options}
    async_register_websocket(hass)
    if options.get(CONF_BLINDS_ONLY, True):
        entry.async_on_unload(async_setup_blinds_only(hass))
    await panel_custom.async_register_panel(
        hass,
        webcomponent_name=PANEL_COMPONENT,
        frontend_url_path=PANEL_URL_PATH,
        module_url=f"{STATIC_URL}/bast-shades-panel.js?v={VERSION}",
        sidebar_title=options.get(CONF_TITLE, DEFAULT_TITLE),
        sidebar_icon="mdi:blinds-horizontal",
        require_admin=False,
        config={
            "title": options.get(CONF_TITLE, DEFAULT_TITLE),
            "only_bast": options.get(CONF_ONLY_BAST, False),
            "exclude": options.get(CONF_EXCLUDE, []),
            "blinds_only": options.get(CONF_BLINDS_ONLY, True),
            "version": VERSION,
        },
    )
    entry.async_on_unload(entry.add_update_listener(_async_reload))
    return True


async def _async_reload(hass: HomeAssistant, entry: ConfigEntry) -> None:
    await hass.config_entries.async_reload(entry.entry_id)


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Remove the panel."""
    frontend.async_remove_panel(hass, PANEL_URL_PATH)
    return True
