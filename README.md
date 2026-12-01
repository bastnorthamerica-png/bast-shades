# BAST Shades for Home Assistant

A BAST-branded control screen for **every shade and blind in the home**: BAST Zigbee and Matter motors, plus Bond, Tuya, Somfy and any other shade Home Assistant knows about.

![BAST Shades on a tablet](docs/screenshot-tablet.png)

## What you get

- A **BAST Shades** entry in the Home Assistant sidebar (and in the mobile app).
- All shades grouped by **room**, each with Open / Stop / Close and a position slider.
- One-tap scenes for the selected room: **Open all**, **50%**, **Stop**, **Close all**.
- BAST black and orange design for phones, tablets and wall panels.
- BAST motors are marked with a **BAST** badge.
- **Pair a blind motor** for every user: opens the Zigbee network for 2 minutes with a live countdown. As soon as a motor is found, pairing stops, the motor is named **BAST 1, BAST 2, ...** automatically, and a box lets you rename it.
- **Blinds only** (on by default): any Zigbee device that is not a blind or shade motor is removed automatically and the admin is notified.
- For admins, the **+** menu also connects other blind brands: BAST Zigbee and Matter motors, Bond, Somfy, Hunter Douglas, Lutron, Motionblinds, Acmeda, Tuya, SwitchBot, Shelly, Velux, Soma and HomeKit shades.
- Works fully on the local network, no cloud needed.

## Install

1. In Home Assistant open **Marketplace → Add from link** and paste the address of this repository.
2. Install **BAST Shades**.
3. Go to **Settings → Devices & services → Add integration → BAST Shades**.
4. Open **BAST Shades** in the sidebar.

## Options

**Settings → Devices & services → BAST Shades → Configure**

- **Sidebar name**: rename the screen (for example, your company name for a dealer install).
- **Show only BAST motors**: hide shades from other brands.
- **Shades to leave out**: hide specific shades.
- **Blinds only**: turn automatic removal of non-blind Zigbee devices on or off.

## Recommended setup for customers

Give customers a **non-admin** Home Assistant user. They only see BAST Shades in the BAST app, can pair blind motors, and cannot add other devices or change settings. Keep the admin account for BAST / the installer.

Shades that are hidden in Home Assistant are also left out automatically.

---

BAST® Motorized Blinds · Designed & Serviced in Canada · 516 Champagne Dr, North York, ON · 416-898-7706 · [bastcanada.com](https://bastcanada.com)
