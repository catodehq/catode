---
title: Glossary
description: Every word with a fixed meaning in catode, in one place.
tableOfContents: false
---

Each word means one thing on every page of this site.

| Word | What it means |
|---|---|
| **Area** | A rectangle in a layout. It shows one output. |
| **Channel** | A web page that can be shown. It has a name and a URL. |
| **Command** | A request to do something, such as `outputs:display`. Checked first, and can be refused. |
| **Config** | What you decide before the gateway starts, in a file or as flags. |
| **Display** | The physical screen people look at. |
| **Event** | A statement of what happened, such as `outputs:displayed`. |
| **Flash** | A channel shown on an output for a limited time, on top of its normal one. |
| **Gateway** | The catode service. It holds the state and takes commands. |
| **Host** | A machine catode runs on. |
| **Layer** | A rectangle a plugin draws above the layouts, such as the lock screen. |
| **Layout** | A set of areas that covers the display. Several can be stacked. |
| **Output** | A name that shows one channel at a time, such as `main`. |
| **Plugin** | A module of catode. Every feature is one. |
| **Query** | A named read of the state. It changes nothing. |
| **Renderer** | The program that draws on a display. It draws what the gateway sends it. |
| **Role** | What a caller may do when auth is on: `viewer`, `operator` or `admin`. |
| **Setting** | A value you can change while the gateway runs. |
| **Slice** | One named part of the state, owned by one plugin. |
| **State** | What is true now. Only events change it. |
| **Transport** | A plugin through which something outside reaches the gateway, such as `rest-api`. |

## Names

The name of a channel, an output, a layout or any other thing is made of lower-case letters and digits, joined by single dashes: `restaurant-menu`. `Menu`, `restaurant_menu` and `restaurant--menu` are refused.
