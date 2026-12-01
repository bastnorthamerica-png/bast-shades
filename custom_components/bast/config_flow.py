"""Config flow for BAST Shades."""

from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant.config_entries import ConfigEntry, ConfigFlow, ConfigFlowResult, OptionsFlow
from homeassistant.core import callback
from homeassistant.helpers import selector

from .const import CONF_BLINDS_ONLY, CONF_EXCLUDE, CONF_ONLY_BAST, CONF_TITLE, DEFAULT_TITLE, DOMAIN


class BastConfigFlow(ConfigFlow, domain=DOMAIN):
    """One-step setup: name the sidebar entry."""

    VERSION = 1

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        if self._async_current_entries():
            return self.async_abort(reason="single_instance_allowed")
        if user_input is not None:
            return self.async_create_entry(title=user_input[CONF_TITLE], data=user_input)
        return self.async_show_form(
            step_id="user",
            data_schema=vol.Schema(
                {
                    vol.Required(CONF_TITLE, default=DEFAULT_TITLE): str,
                    vol.Optional(CONF_ONLY_BAST, default=False): bool,
                    vol.Optional(CONF_BLINDS_ONLY, default=True): bool,
                }
            ),
        )

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: ConfigEntry) -> OptionsFlow:
        return BastOptionsFlow()


class BastOptionsFlow(OptionsFlow):
    """Change the title, BAST-only filter and hidden shades."""

    async def async_step_init(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        if user_input is not None:
            return self.async_create_entry(data=user_input)
        current = {**self.config_entry.data, **self.config_entry.options}
        return self.async_show_form(
            step_id="init",
            data_schema=vol.Schema(
                {
                    vol.Required(CONF_TITLE, default=current.get(CONF_TITLE, DEFAULT_TITLE)): str,
                    vol.Optional(CONF_ONLY_BAST, default=current.get(CONF_ONLY_BAST, False)): bool,
                    vol.Optional(CONF_BLINDS_ONLY, default=current.get(CONF_BLINDS_ONLY, True)): bool,
                    vol.Optional(CONF_EXCLUDE, default=current.get(CONF_EXCLUDE, [])): selector.EntitySelector(
                        selector.EntitySelectorConfig(domain="cover", multiple=True)
                    ),
                }
            ),
        )
