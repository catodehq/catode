---
title: Glossary
description: Definitions of the terms used in this documentation.
tableOfContents: false
---

| Term | Definition |
|---|---|
| **Area** | A rectangle within a layout that shows one output. |
| **Channel** | A web page that can be displayed. It has a name and a URL. |
| **Command** | A request to perform an action, for example `outputs:display`. |
| **Configuration** | Options that are read when the gateway starts. |
| **Event** | A message inside the gateway that reports a change, for example `outputs:displayed`. |
| **Flash** | A channel that is shown on an output for a limited time. |
| **Gateway** | The central service. It stores the state and processes commands. |
| **Label** | A word that describes a gateway, for example `lobby`. Labels select the gateways for an [MQTT message](../../automation/mqtt/#control-several-gateways). |
| **Layer** | Content that a plugin shows on top of the layouts, for example the lock screen. |
| **Layout** | An arrangement of areas on the display. |
| **Output** | A named slot that shows one channel at a time, for example `main`. |
| **Plugin** | A module that adds features to Catode. |
| **Query** | A named, read-only request for data. |
| **Renderer** | The application that displays the content on a screen. |
| **Role** | The permissions of a client: `viewer`, `operator` or `admin`. |
| **Setting** | An option that can be changed while the gateway is running. |
| **Slice** | A part of the state that belongs to one plugin. |
| **State** | The current data of the gateway, for example which channel each output shows. |
| **Variables** | Values that a channel or a command passes to the page, for example the color of a clock. See [Customizing channels](../customizing-channels/). |

## Naming rules

Names of channels, outputs, layouts and other objects can contain lowercase letters, digits and single hyphens between them, for example `restaurant-menu`.
